// @vitest-environment node
import express from "express";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => "__FAKE_FIRESTORE_FIELD_DELETE__" } } },
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
}));
type Mail = { to: string; subject: string; text: string };
// What the provider took. While it is down it refuses, and the outbox tries again later.
const provider = vi.hoisted(() => ({ down: false, took: [] as Mail[] }));
vi.mock("../utils/email", () => ({ sendEmail: async (mail: Mail) => {
  if (provider.down) return { sent: false, provider: "resend", messageId: null, failure: "transient", outcome: "not_sent", error: new Error("429") };
  provider.took.push(mail);
  return { sent: true, provider: "resend", messageId: "local-test" };
} }));
import { createHash } from "node:crypto";
import router from "../routes/fleet";
import { deliverOutbox, enqueueOutbox, outboxRecipientMatches } from "../utils/captureOutbox";
import { createPosterJobsToken, POSTER_LISTS_COLLECTION } from "../utils/posterJobsToken";
import { posterEmailKey } from "../utils/sitePoster";
import { siteTakesReports, stationSilencePasses, sweepSilentStations } from "../utils/stationSilence";
import { logger } from "../logger";
import { fleetReport, shiftReport } from "../../client/src/lib/fleet";
import { kindTitle, siteKinds, stationKinds } from "../../client/src/lib/stationKinds";
import { watchReport } from "../../client/src/lib/stationWatch";

const MIN = 60_000;
const app = express();
// Each test calls from an address of its own: pairing is limited by address.
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/fleet", router);
const server = createServer(app);
let url = "";
let skipped = 0;
let address = 0;
const realNow = Date.now.bind(Date);
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = "http://127.0.0.1:" + (server.address() as { port: number }).port + "/api/fleet";
});
afterAll(() => { server.close(); });
beforeEach(() => {
  state.docs.clear();
  Object.assign(provider, { down: false, took: [] });
  skipped = 0;
  address += 1;
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + skipped);
});
afterEach(() => { vi.restoreAllMocks(); });

const post = (path: string, token: string, body: unknown) => fetch(url + "/" + path, {
  method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, "X-Forwarded-For": "10.0.0." + address },
  body: JSON.stringify(body),
});
const member = (email: string) => createPosterJobsToken(posterEmailKey(email)!);
const OWNER = "owner@example.com", TECH = "tech@example.com", SITE = "site@example.com";
const list = async (email: string) => (await (await post("stations", member(email), { action: "list" })).json()).stations[0];
const watching = (more: object = {}) => ({ at: Date.now() - 1000, until: Date.now() + 240 * MIN, state: "running", incidents: [] as object[],
  held: 0, cameras: [{ view: "side", state: "fine" }], round: { at: Date.now() - 5 * MIN, passed: 9, failed: 0, unknown: 1 }, ...more });
const trouble = (id: string, more: object = {}) => ({ id, kind: "robot_stopped", level: "now", opened: Date.now() - 2 * MIN, step: "open",
  again: 0, held: false, ...more });
const mails = () => provider.took;
const subjects = () => mails().map((mail) => mail.subject);
const rows = () => [...state.docs.entries()].filter(([key]) => /^captureOutbox\/[^/]+$/.test(key)).map(([, row]) => row);
/** A minute passes, so the next report is newer, and what is queued is sent. */
async function later(ms = MIN) { await deliverOutbox({ limit: 100 }); skipped += ms; }

/** One connected station that has sent only watch reports, and the people who may see it. */
async function station(people: string[] = [OWNER]) {
  const owner = member(OWNER);
  const { code } = await (await post("stations", owner, { action: "add", name: "Private / Cell" })).json();
  const { token } = await (await post("pair", code, {})).json();
  const id = token.split(".")[0];
  for (const [email, role] of [[TECH, "technician"], [SITE, "viewer"]])
    expect((await post("stations", owner, { action: "access", id, email, role })).status).toBe(204);
  const report = async (more: object = {}) => (await post("watch", token, watching(more))).status;
  const alerts = async (email: string, enabled = true) => (await post("stations", member(email), { action: "alerts", id, enabled, ...(enabled ? { email } : {}) })).status;
  expect(await report()).toBe(204);
  for (const email of people) expect(await alerts(email)).toBe(204);
  skipped += MIN;
  /** The same report every minute, with the outbox sending in between. */
  const stay = async (minutes: number, more: () => object = () => ({})) => {
    for (let n = 0; n < minutes; n += 1) { expect(await report(more())).toBe(204); await later(); }
  };
  return { id, token, owner, report, alerts, stay, doc: () => state.docs.get("siteFleetStations/" + id)! as Record<string, any> };
}

describe("POST /api/fleet/watch", () => {
  it("takes the contract's words and numbers and nothing else", async () => {
    const { report, token } = await station();
    const one = trouble("a-1");
    for (const bad of [{ note: "x" }, { at: Date.now() - 4 * MIN }, { at: Date.now() + 2 * MIN }, { at: 1.5 }, { until: "16:00" }, { state: "idle" },
      { held: -1 }, { held: 10_000_001 }, { held: undefined }, { cameras: Array(13).fill({ view: "side", state: "fine" }) },
      { cameras: [{ view: "door", state: "fine" }] }, { cameras: [{ view: "side", state: "ok" }] }, { cameras: [{ view: "side", state: "fine", name: "x" }] },
      { round: { at: 1, passed: 1, failed: 0 } }, { incidents: [one, one] }, { incidents: Array.from({ length: 21 }, (_, n) => trouble("n" + n)) },
      ...[{ id: "" }, { id: "a b" }, { id: "x".repeat(61) }, { kind: "Robot" }, { kind: "x".repeat(41) }, { level: "record" }, { step: "closed" },
        { opened: Date.now() + MIN }, { again: 1001 }, { held: "yes" }, { who: "Ana" }].map((wrong) => ({ incidents: [{ ...one, ...wrong }] }))])
      expect(await report(bad), JSON.stringify(bad).slice(0, 120)).toBe(400);
    expect(await report({ until: null, held: null, cameras: [], round: null, state: "by hand",
      incidents: Array.from({ length: 20 }, (_, n) => trouble("n" + n)) })).toBe(204);
    expect((await post("watch", token, [])).status).toBe(400);
  });

  it("refuses a forged token, a job token and a person's link", async () => {
    const { id, token, owner } = await station();
    const forged = id + "." + "A".repeat(43);
    const secret = "B".repeat(43), job = "c".repeat(64);
    state.docs.set("deploymentReportKeys/" + job, { secretHash: createHash("sha256").update(secret).digest("hex"), requestId: "job-1" });
    for (const wrong of [forged, job + "." + secret, owner, "", token.slice(1)]) expect((await post("watch", wrong, watching())).status).toBe(401);
    expect((await post("watch", forged, { junk: true })).status).toBe(400);
  });

  // The limit all of /api shares gives station routes a wide budget (`globalRateLimitPolicy.ts`), so this one is the route's.
  it("takes at most 300 a minute from one address, whoever sends them", async () => {
    const asked = await Promise.all(Array.from({ length: 301 }, () => post("watch", "", {}).then((answer) => answer.status)));
    expect(asked.filter((status) => status === 401)).toHaveLength(300);
    expect(asked.filter((status) => status === 429)).toHaveLength(1);
  });

  it("accepts and ignores a report that is not newer", async () => {
    const { report, doc } = await station();
    const at = Date.now() - 1000;
    expect(await report({ at, held: 7 })).toBe(204);
    expect(await report({ at, held: 8, incidents: [trouble("late")] })).toBe(204);
    expect(await report({ at: at - 5000, held: 9, incidents: [trouble("late")] })).toBe(204);
    expect(doc().watch).toMatchObject({ at, held: 7, incidents: [] });
    expect(rows()).toHaveLength(0);
  });

  it("keeps no word a station made up, and shows an unknown kind as other trouble", async () => {
    const { report } = await station([OWNER, SITE]);
    await report({ incidents: [trouble("Ana-Ruiz-555", { kind: "ana_ruiz_was_here" }), trouble("x", { kind: "constructor", opened: Date.now() - 3 * MIN })] });
    expect((await list(OWNER)).watch.incidents.map((i: { title: string }) => i.title)).toEqual(["Other trouble", "Other trouble"]);
    await deliverOutbox();
    expect(mails()).toHaveLength(2);
    const everything = JSON.stringify([[...state.docs.entries()], mails(), await list(OWNER), await list(SITE)]);
    expect(everything).not.toMatch(/ana_ruiz|Ana-Ruiz|constructor/i);
  });

  it("is dropped when the station is disconnected, and its waiting emails with it", async () => {
    const { id, owner, report, token, doc } = await station();
    await report({ incidents: [trouble("a")] });
    expect(rows()).toHaveLength(1);
    expect((await post("stations", owner, { action: "disconnect", id })).status).toBe(204);
    expect(doc()).toMatchObject({ watch: null, watchMail: null, subscribers: null, station_silent_due_at_ms: null });
    expect((await list(OWNER)).watch).toBeUndefined();
    expect((await post("watch", token, watching())).status).toBe(401);
    await deliverOutbox();
    expect(mails()).toHaveLength(0);
  });
});

describe("who sees what", () => {
  it("gives the owner and a technician the titles, the cameras and the checks, and a viewer the site's version", async () => {
    const { report } = await station([]);
    await report({ held: 12, incidents: [trouble("t", { kind: "disk_low", level: "today", opened: Date.now() - 90 * MIN }), trouble("n", { held: true, again: 2 }),
      trouble("s", { kind: "out_of_supplies", opened: Date.now() - 9 * MIN, step: "owned" }), trouble("d", { kind: "person_in_area", level: "danger" }),
      trouble("e", { kind: "arm_on_fire", level: "danger", opened: Date.now() - MIN })] });
    for (const email of [OWNER, TECH]) {
      const { watch, alerts } = await list(email);
      expect(alerts).toBe(false);
      expect(watch.incidents.map((i: { title: string }) => i.title)).toEqual(["Somebody is where the robot can reach them", "Other trouble",
        "The robot has stopped with a fault", "It has nothing to work on", "This computer is running out of space"]);
      expect(watch.incidents[2]).toMatchObject({ again: 2, held: true, step: "open" });
      expect(watch.detail).toMatchObject({ cameras: [{ view: "side", state: "fine" }], round: { passed: 9, failed: 0, unknown: 1 } });
    }
    const { watch } = await list(SITE);
    expect(watch).toMatchObject({ held: 12, state: "running", quiet: false });
    expect(watch.incidents.map((i: { title: string }) => i.title)).toEqual(["Somebody is where the robot can reach them", "Other trouble",
      "Equipment issue under review", "It has nothing to work on", "Equipment issue under review"]);
    expect(watch.incidents[2]).toMatchObject({ held: true, step: "open", level: "now" });
    // What the site is told by name is marked, so that the page can say that it is the site's to put right.
    expect(watch.incidents.map((i: { onSite?: true }) => !!i.onSite)).toEqual([true, true, false, true, false]);
    expect(JSON.stringify(watch)).not.toMatch(/fault|space|robot_stopped|disk_low|side|round|passed|again|"id"|kind/);
  });

  it("tells a viewer that something is wrong with the cameras or the last check, and never what", async () => {
    const { report } = await station([]);
    const cameras = (...states: string[]) => ({ cameras: states.map((state) => ({ view: "side", state })), round: null });
    for (const [more, checks] of [[cameras("fine", "trouble"), "trouble"], [cameras("cannot tell", "cannot tell"), "unknown"], [cameras("fine", "cannot tell"), undefined],
      [{ cameras: [], round: null }, undefined], [{ round: { at: Date.now() - MIN, passed: 3, failed: 1, unknown: 0 } }, "trouble"]] as const) {
      await report(more);
      const { watch } = await list(SITE);
      expect(watch.checks).toBe(checks);
      expect(watch).not.toHaveProperty("detail");
      expect((await list(OWNER)).watch).not.toHaveProperty("checks");
      skipped += MIN;
    }
  });

  it("lets each person turn alerts on for a station that never sent a camera report, and nobody else", async () => {
    const { id, owner, alerts, doc } = await station([]);
    expect(doc().camera).toBeUndefined();
    for (const email of [OWNER, TECH, SITE]) {
      expect(await alerts(email)).toBe(204);
      expect(await list(email)).toMatchObject({ alerts: true });
    }
    expect(await alerts("stranger@example.com")).toBe(403);
    expect((await post("stations", owner, { action: "alerts", id, enabled: true, email: TECH })).status).toBe(403);
    expect(await alerts(TECH, false)).toBe(204);
    expect(await list(TECH)).toMatchObject({ alerts: false });
  });

  it("holds a title for every kind, and names to a site only kinds that exist", () => {
    expect(Object.keys(stationKinds)).toHaveLength(63);
    for (const [kind, title] of Object.entries(stationKinds)) {
      expect(kind).toMatch(/^[a-z_]{1,40}$/);
      expect(kindTitle(kind)).toBe(title);
      expect(title).not.toMatch(/—|other trouble/i);
    }
    // The ten the station's contract names. Anything of level danger is named by its level.
    expect([...siteKinds].sort()).toEqual(["job_changed", "label_missing", "out_of_supplies", "output_full", "person_in_area", "power_cut",
      "records_stale", "spill", "theft_or_tampering", "wrong_items"]);
    for (const kind of siteKinds) expect(stationKinds).toHaveProperty(kind);
    for (const kind of ["unknown", "toString", "constructor", "x_y"]) expect(kindTitle(kind)).toBe("Other trouble");
  });

  it("names no other kind to a viewer below danger, on the page or by email", async () => {
    const { report } = await station([SITE]);
    const kinds = ["moved_by_nobody", "hazard_broken", "smoke_or_fire", "someone_hurt", "camera_review"];
    await report({ incidents: kinds.map((kind, n) => trouble("k" + n, { kind, level: n % 2 ? "today" : "now" })) });
    await deliverOutbox();
    expect(new Set((await list(SITE)).watch.incidents.map((i: { title: string }) => i.title))).toEqual(new Set(["Equipment issue under review"]));
    expect(subjects()).toEqual(["Equipment issue under review"]);
    expect(mails()[0].text).not.toMatch(/moved|leaking|smoke|hurt|camera|Nobody has it/i);
    expect(mails()[0].text).toContain("Your operator has the details and the timing.");
    skipped += MIN;
    await report({ incidents: [trouble("k9", { kind: "moved_by_nobody", level: "danger" })] });
    await deliverOutbox();
    expect(mails()[1].text).toMatch(/nobody knows who did it.*Nobody has it yet\. This needs somebody on site\./);
    expect(mails()[1].text).not.toContain("Your operator");
  });
});

describe("emails", () => {
  it("sends one email for several new incidents, in each reader's words, with the emergency line", async () => {
    const { report } = await station([OWNER, SITE, TECH]);
    await report({ held: 1234, incidents: [trouble("a", { held: true }), trouble("b", { kind: "camera_moved" }), trouble("c", { kind: "disk_low", level: "today" })] });
    await deliverOutbox();
    expect(mails().map((mail) => mail.to).sort()).toEqual([OWNER, SITE, TECH]);
    for (const mail of mails()) {
      expect(mail.text).toMatch(/local emergency procedures/);
      expect(mail.text).toMatch(/1,234/);
      expect(mail.text).toContain("/sign-in?fleet=1");
      expect(mail.subject + mail.text).not.toMatch(/Private|Cell|robot_stopped|camera_moved|disk|space/);
    }
    const [site] = mails().filter((mail) => mail.to === SITE), [owner] = mails().filter((mail) => mail.to === OWNER);
    expect(owner.subject).toBe("Urgent · Check your station");
    expect(owner.text).toMatch(/Now · The robot has stopped with a fault\. Since .* GMT\. Nobody has it yet\. Work finished since then is held\./);
    expect(owner.text).toContain("A camera is no longer where it was approved");
    expect(site.subject).toBe("Equipment issue under review");
    expect(site.text).not.toMatch(/fault|camera|stopped/i);
  });

  it("names to the site what the site can act on, and any danger", async () => {
    const { report } = await station([SITE]);
    await report({ incidents: [trouble("a", { kind: "output_full" })] });
    await later();
    await report({ incidents: [trouble("a", { kind: "output_full" }), trouble("b", { kind: "smoke_or_fire", level: "danger" })] });
    await deliverOutbox();
    expect(mails().map((mail) => mail.subject)).toEqual(["Your robot station needs your help", "Danger reported at your robot station"]);
    expect(mails()[0].text).toContain("There is no room for finished work");
    expect(mails()[1].text).toMatch(/Follow your local emergency procedures first\.[^]*Danger · Smoke, fire or a burning smell[^]*There is no room/);
  });

  it("never emails about today's trouble, nor twice about the same", async () => {
    const { report } = await station();
    const soft = trouble("t", { kind: "camera_blurred", level: "today" });
    await report({ incidents: [soft] });
    await later();
    await report({ incidents: [{ ...soft, step: "release" }] });
    await later();
    await report({ incidents: [] });
    await later();
    expect(rows()).toHaveLength(0);
    const jam = trouble("j", { kind: "jam" });
    await report({ incidents: [jam] });
    await later();
    await report({ incidents: [{ ...jam, step: "owned" }, soft] });
    await later();
    await report({ incidents: [{ ...jam, step: "checking", held: true }] });
    await later();
    expect(mails()).toHaveLength(1);
    // It becomes urgent, or it comes back: that is new.
    await report({ incidents: [{ ...jam, again: 1 }] });
    await later();
    await report({ incidents: [{ ...jam, again: 1 }, { ...soft, level: "now" }] });
    await later();
    expect(mails()).toHaveLength(3);
    expect(mails()[2].text).toContain("A camera's picture has gone soft");
  });

  it("asks for a person's word once, and says when nothing urgent is left", async () => {
    const { report } = await station([OWNER, SITE]);
    const stop = trouble("a", { held: true });
    await report({ incidents: [stop] });
    await later();
    await report({ incidents: [{ ...stop, step: "release" }], held: 4 });
    await later();
    await report({ incidents: [{ ...stop, step: "release" }], held: 4 });
    await later();
    await report({ incidents: [trouble("t", { kind: "disk_low", level: "today" })], held: 0 });
    await later();
    await report({ incidents: [] });
    await later();
    const owner = mails().filter((mail) => mail.to === OWNER);
    expect(owner.map((mail) => mail.subject)).toEqual(["Urgent · Check your station", "A person must say that work may count again", "Nothing urgent is open at your station"]);
    expect(owner[1].text).toMatch(/A person at the station must say[^]*Waiting for a person to say work may count again/);
    expect(owner[2].text).toMatch(/1 smaller thing to look at today[^]*does not say that it is safe/);
    expect(mails().filter((mail) => mail.to === SITE)).toHaveLength(3);
  });

  it("does not ask for a word that was given before the email went", async () => {
    const { report } = await station();
    const [a, b] = [trouble("a"), trouble("b")];
    await report({ incidents: [a, b] });
    await later();
    await report({ incidents: [{ ...a, step: "release" }, b] });
    skipped += MIN;
    await report({ incidents: [b] });
    await later();
    expect(mails()).toHaveLength(1);
  });

  it("still tells of a danger when the word it was asked for with came first", async () => {
    const { report } = await station();
    const a = trouble("a"), danger = trouble("d", { kind: "smoke_or_fire", level: "danger" });
    await report({ incidents: [a] });
    await later();
    await report({ incidents: [a, danger] });
    skipped += MIN;
    await report({ incidents: [{ ...a, step: "release" }, danger] });
    skipped += MIN;
    await report({ incidents: [danger] });
    await later();
    expect(mails().map((mail) => mail.subject)).toEqual(["Urgent · Check your station", "Danger · Check your station now"]);
    expect(mails()[1].text).toContain("Smoke, fire or a burning smell");
  });

  it("says that it is over only to people an earlier alert reached", async () => {
    const { report, alerts } = await station();
    // Over before anything was sent: the alert is taken back, and there is nothing to call off.
    await report({ incidents: [trouble("a")] });
    skipped += MIN;
    await report({ incidents: [] });
    await later();
    expect(rows().map((row) => row.status)).toEqual(["cancelled"]);
    expect(mails()).toHaveLength(0);
    // The technician turned alerts on after the alert went out.
    await report({ incidents: [trouble("b")] });
    await later();
    expect(await alerts(TECH)).toBe(204);
    await report({ incidents: [] });
    await later();
    expect(mails().map((mail) => [mail.to, mail.subject])).toEqual([[OWNER, "Urgent · Check your station"], [OWNER, "Nothing urgent is open at your station"]]);
  });

  it("sends only the newest alert, and the newest carries a danger that had not gone out", async () => {
    const { report } = await station();
    const danger = trouble("d", { kind: "someone_hurt", level: "danger" });
    await report({ incidents: [danger] });
    skipped += MIN;
    await report({ incidents: [danger, trouble("n")] });
    await deliverOutbox();
    expect(rows().map((row) => row.status).sort()).toEqual(["cancelled", "sent"]);
    expect(mails()).toHaveLength(1);
    expect(mails()[0].subject).toBe("Danger · Check your station now");
    expect(mails()[0].text).toMatch(/Somebody is hurt[^]*The robot has stopped with a fault/);
  });

  it("sends at most four emails an hour for one station, but danger always goes", async () => {
    const { report } = await station();
    const open: object[] = [];
    for (let n = 0; n < 7; n += 1) {
      open.push(trouble("n" + n));
      expect(await report({ incidents: open })).toBe(204);
      await later();
    }
    expect(mails()).toHaveLength(4);
    // Asking for a person's word is one of the four; a danger and its own release are not.
    await report({ incidents: [{ ...open[0], step: "release" }, ...open.slice(1)] });
    await later();
    expect(mails()).toHaveLength(4);
    for (const id of ["d1", "d2"]) {
      open.push(trouble(id, { kind: "hazard_broken", level: "danger" }));
      await report({ incidents: open });
      await later();
    }
    expect(mails()).toHaveLength(6);
    expect((await list(OWNER)).watch.incidents).toHaveLength(9);
    // The end takes one of the four too, so it waits. An hour later there is room again.
    await report({ incidents: [] });
    await later(61 * MIN);
    expect(mails()).toHaveLength(6);
    await report({ incidents: [] });
    await later();
    expect(subjects().slice(6)).toEqual(["Nothing urgent is open at your station"]);
    await report({ incidents: [trouble("again")] });
    await later();
    expect(mails()).toHaveLength(8);
  });

  it.each([["trouble", "open", "Urgent · Check your station", /The robot has stopped with a fault/],
    ["a person's word", "release", "A person must say that work may count again", /Waiting for a person to say work may count again/]])(
    "sends %s that found no room as soon as there is some, once", async (_, step, subject, words) => {
      const { stay } = await station();
      let again = 0;
      const jam = trouble("jam", { kind: "jam", held: true });
      await stay(4, () => ({ incidents: [{ ...jam, again: again++ }] }));
      expect(mails()).toHaveLength(4);
      const last = { ...jam, again: 3 };
      const open = step === "open" ? [last, trouble("stop", { held: true })] : [{ ...last, step }];
      await stay(55, () => ({ held: 40, incidents: open }));
      expect(mails()).toHaveLength(4);
      await stay(3, () => ({ held: 40, incidents: open }));
      expect(subjects().slice(4)).toEqual([subject]);
      expect(mails()[4].text).toMatch(words);
      await stay(90, () => ({ held: 40, incidents: open }));
      expect(mails()).toHaveLength(5);
    });

  it("drops what found no room if it is over by then", async () => {
    const { stay } = await station();
    let again = 0;
    const jam = trouble("jam", { kind: "jam" });
    await stay(4, () => ({ incidents: [{ ...jam, again: again++ }] }));
    await stay(5, () => ({ incidents: [{ ...jam, again: 3 }, trouble("stop")] }));
    await stay(70, () => ({ incidents: [{ ...jam, again: 3 }] }));
    expect(mails()).toHaveLength(4);
  });

  it("does not count trouble as told while the email that names it has not gone", async () => {
    const { report, stay } = await station();
    const a = trouble("a", { kind: "jam" }), b = trouble("b", { kind: "output_full" });
    await stay(1, () => ({ incidents: [a] }));
    provider.down = true;
    await stay(1, () => ({ incidents: [a, b] }));
    await stay(1, () => ({ incidents: [{ ...a, step: "release" }, b] }));
    provider.down = false;
    await report({ incidents: [b] });
    await later();
    await stay(30, () => ({ incidents: [b] }));
    expect(subjects()).toEqual(["Urgent · Check your station", "Urgent · Check your station"]);
    expect(mails()[1].text).toContain("There is no room for finished work");
  });

  it("tells again after the reports stopped for so long that the email was given up", async () => {
    const { report, stay } = await station();
    provider.down = true;
    await report({ until: null, incidents: [trouble("a")] });
    await later(16 * MIN);
    provider.down = false;
    await later();
    expect(rows().map((row) => row.status)).toEqual(["cancelled"]);
    await stay(3, () => ({ incidents: [trouble("a")] }));
    expect(subjects()).toEqual(["Urgent · Check your station"]);
  });

  it("does not write again and again to somebody whose address or access no longer works", async () => {
    const { stay } = await station();
    state.docs.set(POSTER_LISTS_COLLECTION + "/" + posterEmailKey(OWNER), { revokedBeforeIso: new Date(Date.now()).toISOString() });
    await stay(10, () => ({ incidents: [trouble("a")] }));
    await stay(10);
    expect(mails()).toHaveLength(0);
    expect(rows().length).toBeLessThan(4);
  });

  it("lets a danger that comes and goes write a few emails an hour, and a new one always at once", async () => {
    for (const turn of [
      // It keeps coming back, it is open one minute and gone the next, or it goes up and down between danger and now.
      (n: number) => [trouble("p", { kind: "person_in_area", level: "danger", again: n })],
      (n: number) => (n % 2 ? [] : [trouble("p", { kind: "person_in_area", level: "danger" })]),
      (n: number) => [trouble("p", { kind: "person_in_area", level: n % 2 ? "now" : "danger" })]]) {
      state.docs.clear();
      provider.took = [];
      address += 1;
      const { stay } = await station();
      let n = 0;
      await stay(1, () => ({ incidents: turn(n++) }));
      expect(subjects()).toEqual(["Danger · Check your station now"]);
      await stay(14, () => ({ incidents: turn(n++) }));
      expect(mails()).toHaveLength(1);
      await stay(5, () => ({ incidents: turn(n++) }));
      expect(mails().length).toBeGreaterThan(1);
      await stay(40, () => ({ incidents: turn(n++) }));
      expect(mails().length).toBeLessThanOrEqual(8);
      const before = mails().length;
      await stay(1, () => ({ incidents: [...turn(n++), trouble("fire", { kind: "smoke_or_fire", level: "danger" })] }));
      expect(mails()).toHaveLength(before + 1);
      expect(mails().at(-1)!.text).toContain("Smoke, fire or a burning smell");
    }
  });

  it("counts the end of trouble among the four, and says the end of a danger that stays away", async () => {
    const { stay } = await station();
    let n = 0;
    await stay(60, () => ({ incidents: n++ % 2 ? [] : [trouble("n" + n)] }));
    expect(mails()).toHaveLength(4);
    await stay(61);
    provider.took = [];
    await stay(1, () => ({ incidents: [trouble("d", { kind: "spill", level: "danger" })] }));
    await stay(20);
    expect(subjects()).toEqual(["Danger · Check your station now", "Nothing urgent is open at your station"]);
  });

  it("leaves no replaced email waiting in front of anybody else's", async () => {
    const { report } = await station();
    for (let n = 0; n < 60; n += 1) {
      skipped += 10;
      expect(await report({ at: Date.now() - 100, incidents: [trouble("d" + n, { kind: "person_in_area", level: "danger" })] })).toBe(204);
    }
    await enqueueOutbox({ idempotencyKey: "zz:your_jobs", requestId: "zz", kind: "your_jobs", to: "customer@example.com", subject: "Your link", body: "x" });
    expect(rows().filter((row) => row.status === "pending")).toHaveLength(2);
    // And what was replaced gives up its address and words at once, as every cancelled email does.
    const replaced = rows().filter((row) => row.status === "cancelled");
    expect(replaced).toHaveLength(59);
    expect(JSON.stringify(replaced)).not.toMatch(/owner@example\.com|robot can reach them/);
    for (const row of replaced) expect(outboxRecipientMatches(row, OWNER)).toBe(true);
    await deliverOutbox({ limit: 50 });
    expect(mails().map((mail) => mail.to).sort()).toEqual(["customer@example.com", OWNER]);
  });

  it("says that it is over to whoever was told, however many emails in between never went", async () => {
    const { report, stay } = await station();
    await stay(1, () => ({ incidents: [trouble("a")] }));
    provider.down = true;
    await stay(1);
    await stay(1, () => ({ incidents: [trouble("b")] }));
    provider.down = false;
    await report();
    await later();
    await stay(30);
    expect(subjects()).toEqual(["Urgent · Check your station", "Nothing urgent is open at your station"]);
  });

  it("never says that nothing is open while something is", async () => {
    const { report, stay } = await station();
    let again = 0;
    await stay(3, () => ({ incidents: [trouble("a", { again: again++ })] }));
    provider.down = true;
    await stay(1);
    await report({ incidents: [trouble("b")] });
    provider.down = false;
    await later();
    await stay(5, () => ({ incidents: [trouble("b")] }));
    expect(subjects()).toEqual(Array(4).fill("Urgent · Check your station"));
  });

  it("can be turned on again after signing out everywhere, and says off until then", async () => {
    const { report, alerts } = await station();
    state.docs.set(POSTER_LISTS_COLLECTION + "/" + posterEmailKey(OWNER), { revokedBeforeIso: new Date(Date.now()).toISOString() });
    skipped += MIN;
    expect(await list(OWNER)).toMatchObject({ alerts: false });
    expect(await alerts(OWNER)).toBe(204);
    expect(await list(OWNER)).toMatchObject({ alerts: true });
    await report({ incidents: [trouble("d", { kind: "smoke_or_fire", level: "danger" })] });
    await later();
    expect(subjects()).toEqual(["Danger · Check your station now"]);
  });

  it("stops at whoever lost access, changed role, signed out everywhere or turned it off, and at an old report", async () => {
    const { id, owner, report, alerts } = await station([OWNER, TECH, SITE]);
    const grant = (email: string, role: string) => post("stations", owner, { action: "access", id, email, role });
    await report({ incidents: [trouble("a")] });
    await grant(TECH, "remove");
    await grant(SITE, "technician");
    await deliverOutbox();
    expect(mails().map((mail) => mail.to)).toEqual([OWNER]);
    skipped += MIN;
    await report({ incidents: [trouble("a"), trouble("b")] });
    state.docs.set(POSTER_LISTS_COLLECTION + "/" + posterEmailKey(OWNER), { revokedBeforeIso: new Date(Date.now()).toISOString() });
    await later();
    expect(mails()).toHaveLength(1);
    state.docs.delete(POSTER_LISTS_COLLECTION + "/" + posterEmailKey(OWNER));
    await report({ incidents: [trouble("a"), trouble("b"), trouble("c")] });
    skipped += 16 * MIN;
    await later();
    expect(mails()).toHaveLength(1);
    await report({ incidents: [trouble("d")] });
    expect(await alerts(OWNER, false)).toBe(204);
    await later();
    expect(mails()).toHaveLength(1);
  });

  it("leaves the camera's own alerts alone", async () => {
    const { report, token } = await station();
    const at = Date.now() - 1000;
    await report({ incidents: [trouble("a")] });
    expect((await post("camera", token, { at, observed: at, opened: at - 9000, state: "paused", step: "visit", attempt: 0, confirmed: 5,
      causes: ["alignment"], views: ["side"] })).status).toBe(204);
    skipped += 1000;
    await report({ incidents: [trouble("a", { step: "owned" })] });
    await deliverOutbox();
    expect(rows().map((row) => [row.kind, row.status]).sort()).toEqual([["fleet_camera", "sent"], ["fleet_watch", "sent"]]);
    expect(await list(OWNER)).toMatchObject({ camera: { stage: "response" }, watch: { state: "running" } });
  });
});

describe("one camera event, told by a camera report and by a watch report", () => {
  const steps = { visit: ["alignment"], access: ["alignment"], reconcile: [], pending: [], clear: [] };
  /** A station that sends both. `camera` sends one camera report, `review` is the incident Station's watch raises for the same event. */
  async function both(people?: string[]) {
    const all = await station(people);
    const opened = Date.now() - 1000;
    const camera = async (step: keyof typeof steps, more: object = {}) => {
      const at = Date.now() - 500;
      return (await post("camera", all.token, { at, observed: at, opened: step === "pending" ? null : opened, state: "paused", step, attempt: 0, confirmed: null,
        causes: steps[step], views: [], ...more })).status;
    };
    return { ...all, camera, review: trouble("r", { kind: "camera_review", opened }) };
  }

  it("sends the camera's own emails and no second set", async () => {
    const { report, camera, review } = await both();
    for (const [step, incidents] of [["visit", [review]], ["access", [review]], ["access", [{ ...review, step: "owned", again: 1 }]],
      ["reconcile", [{ ...review, step: "release" }]], ["clear", []]] as const) {
      expect(await camera(step)).toBe(204);
      expect(await report({ incidents })).toBe(204);
      expect((await list(OWNER)).watch.incidents.map((i: { title: string }) => i.title)).toEqual(incidents.map(() => "The camera review found something"));
      await later();
    }
    await report();
    await later();
    expect(subjects()).toEqual(["Urgent · Check your station", "Site access pending", "Affected orders need review", "Station review complete"]);
    expect(rows().filter((row) => row.kind === "fleet_watch")).toHaveLength(0);
  });

  it("waits for the next camera report when the watch is the first to tell", async () => {
    const { report, camera, review, stay } = await both();
    await camera("clear", { opened: null });
    skipped += 10_000;
    const incidents = [{ ...review, opened: Date.now() - 1000 }];
    await report({ incidents });
    await deliverOutbox();
    expect(mails()).toHaveLength(0);
    skipped += 20_000;
    await camera("visit", { opened: Date.now() - 20_000 });
    await stay(2, () => ({ incidents }));
    expect(rows().map((row) => row.kind)).toEqual(["fleet_camera"]);
    expect(subjects()).toEqual(["Urgent · Check your station"]);
  });

  it.each([["says that nothing is held", true], ["stops coming", false]])("still tells of it when the camera report %s", async (_, comes) => {
    const { report, camera, review, stay } = await both();
    await camera("clear", { opened: null });
    skipped += 10_000;
    const incidents = [{ ...review, opened: Date.now() - 1000 }];
    await report({ incidents });
    skipped += 50_000;
    if (comes) await camera("clear", { opened: null });
    await stay(comes ? 1 : 4, () => ({ incidents }));
    expect(subjects()).toEqual(["Urgent · Check your station"]);
    expect(mails()[0].text).toContain("The camera review found something");
    expect(rows().map((row) => row.kind)).toEqual(["fleet_watch"]);
  });

  it("lists it when other trouble is worth an email, and never leaves a danger to the camera", async () => {
    const { report, camera, review } = await both();
    await camera("visit");
    await report({ incidents: [review] });
    await later();
    await camera("visit");
    await report({ incidents: [review, trouble("j", { kind: "jam" })] });
    await later();
    expect(mails()).toHaveLength(2);
    expect(mails()[1].text).toContain("The camera review found something");
    // Nothing urgent is open only when the camera review is over too.
    await camera("visit");
    await report({ incidents: [review] });
    await later();
    expect(mails()).toHaveLength(2);
    await camera("visit");
    await report({ incidents: [{ ...review, level: "danger" }] });
    await later();
    expect(subjects()[2]).toBe("Danger · Check your station now");
  });

  it("asks for a person's word once the camera review is over and the station still waits for it", async () => {
    const { report, camera, review } = await both();
    const waits = [{ ...review, step: "release", held: true }];
    await camera("visit");
    await report({ incidents: [review] });
    await later();
    await camera("reconcile");
    await report({ incidents: waits });
    await later();
    expect(rows().filter((row) => row.kind === "fleet_watch")).toHaveLength(0);
    await camera("clear");
    await report({ incidents: waits });
    await later();
    await report({ incidents: waits });
    await later();
    expect(subjects()).toEqual(["Urgent · Check your station", "Affected orders need review", "Station review complete", "A person must say that work may count again"]);
  });

  it("takes back a watch email about it that has not gone when the camera's own email comes", async () => {
    const { report, camera, review } = await both();
    await report({ incidents: [review] });
    skipped += 1000;
    await camera("visit");
    await report({ incidents: [review] });
    await later();
    expect(rows().map((row) => [row.kind, row.status]).sort()).toEqual([["fleet_camera", "sent"], ["fleet_watch", "cancelled"]]);
  });
});

describe("a website that takes no reports for a while", () => {
  /** `count` stations of one owner who turned alerts on, each with a second of the minute in which it reports. */
  async function many(count: number) {
    const { id, token, doc } = await station();
    const secret = token.split(".")[1];
    const ids = Array.from({ length: count }, (_, n) => n.toString(16).padStart(64, "0"));
    for (const one of ids) state.docs.set("siteFleetStations/" + one, structuredClone(doc()));
    state.docs.delete("siteFleetStations/" + id);
    const said = (one: string) => post("watch", one + "." + secret, watching()).then((answer) => expect(answer.status).toBe(204));
    let answers = true;
    const pass = stationSilencePasses(async () => answers);
    /** One minute: the silence pass, the outbox, and only then the reports, which is the worst order. */
    const minute = async (who: string[]) => {
      const passed = await pass();
      await deliverOutbox({ limit: 100 });
      skipped += MIN / 2;
      if (answers) await Promise.all(who.map(said));
      skipped += MIN / 2;
      return passed;
    };
    const minutes = async (n: number, who: string[]) => { for (let at = 0; at < n; at += 1) await minute(who); };
    const quiet = () => ids.filter((one) => state.docs.get("siteFleetStations/" + one)!.watchMail.quiet);
    return { ids, minute, minutes, quiet, website: (up: boolean) => { answers = up; } };
  }

  it("emails nobody after 25 minutes in which no station could reach it, though its own work went on", async () => {
    const { ids, minute, minutes, quiet, website } = await many(12);
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    await minutes(8, ids);
    website(false);
    for (let n = 0; n < 25; n += 1) expect(await minute(ids)).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ event: "station_silence_site_unreachable" }), expect.any(String));
    expect(quiet()).toEqual([]);
    website(true);
    await minutes(30, ids);
    expect(quiet()).toEqual([]);
    expect(mails()).toHaveLength(0);
  });

  it("emails nobody after 25 minutes in which nothing ran at all", async () => {
    const { ids, minutes, quiet } = await many(12);
    await minutes(8, ids);
    skipped += 25 * MIN;
    await minutes(30, ids);
    expect(quiet()).toEqual([]);
    expect(mails()).toHaveLength(0);
  });

  it("still notices the one station that is silent, and one that stopped while the website was out", async () => {
    const { ids, minutes, quiet, website } = await many(12);
    const [silent, stopped, ...rest] = ids;
    await minutes(8, ids);
    // A pass that finds no answer now and then is not an outage.
    for (let n = 0; n < 8; n += 1) { website(false); await minutes(1, []); website(true); await minutes(2, ids.slice(1)); }
    expect(quiet()).toEqual([silent]);
    expect(subjects()).toEqual(["Your station has gone quiet · Is anybody there?"]);
    website(false);
    await minutes(25, []);
    website(true);
    await minutes(5, rest);
    expect(mails()).toHaveLength(1);
    await minutes(2, rest);
    expect(quiet()).toEqual([silent, stopped]);
    expect(mails()).toHaveLength(2);
  });

  it("asks the website at its public address whether it answers and can read its records", async () => {
    const real = globalThis.fetch;
    const answer = vi.fn<typeof fetch>();
    vi.stubEnv("VITE_PUBLIC_APP_URL", "https://fleet.example/");
    vi.stubGlobal("fetch", answer);
    try {
      for (const status of ["fresh", "stale", "missing"]) {
        answer.mockResolvedValueOnce(Response.json({ status }, { status: status === "fresh" ? 200 : 503 }));
        expect(await siteTakesReports()).toBe(true);
      }
      expect(answer.mock.calls[0][0]).toBe("https://fleet.example/health/worker");
      for (const body of [Response.json({ status: "unavailable" }, { status: 503 }), Response.json(null), Response.json({ error: "x" }, { status: 429 }),
        new Response("<h1>502 Bad gateway</h1>", { status: 502 })]) {
        answer.mockResolvedValueOnce(body);
        expect(await siteTakesReports()).toBe(false);
      }
      answer.mockRejectedValueOnce(new TypeError("fetch failed"));
      expect(await siteTakesReports()).toBe(false);
    } finally { vi.stubGlobal("fetch", real); vi.unstubAllEnvs(); }
  });
});

describe("a station that goes silent", () => {
  const QUIET = "Your station has gone quiet · Is anybody there?";

  it("is noticed once, 20 minutes after its last report, and said to be back once", async () => {
    const { report, doc } = await station([OWNER, SITE]);
    const at = Date.now() - 1000;
    await report({ at });
    expect(doc().station_silent_due_at_ms).toBe(at + 20 * MIN);
    skipped += 19 * MIN;
    expect(await sweepSilentStations()).toBe(0);
    skipped += 2 * MIN;
    expect(await Promise.all([sweepSilentStations(), sweepSilentStations()])).toEqual(expect.arrayContaining([1, 0]));
    skipped += 5 * MIN;
    expect(await sweepSilentStations()).toBe(0);
    await deliverOutbox();
    expect(mails().map((mail) => mail.subject)).toEqual([QUIET, QUIET]);
    for (const { text } of mails()) {
      expect(text).toMatch(/may be off, offline or unplugged\. The robot may still be running\. Is anybody there\?/);
      expect(text).toMatch(/local emergency procedures/);
    }
    expect((await list(SITE)).watch).toMatchObject({ quiet: true, at });
    await report();
    await later();
    await report();
    await later();
    expect((await list(SITE)).watch).toMatchObject({ quiet: false });
    expect(mails().filter((mail) => mail.to === OWNER).map((mail) => mail.subject)).toEqual([QUIET, "Your station is reporting again"]);
    // The next silence is a new one.
    skipped += 21 * MIN;
    expect(await sweepSilentStations()).toBe(1);
  });

  it("never fires after the shift, for a disconnected station, or for one that never said when its shift ends", async () => {
    const { id, owner, report, doc } = await station();
    await report({ until: null });
    expect(doc().station_silent_due_at_ms).toBeNull();
    skipped += MIN;
    // The shift ends before 20 minutes are over.
    await report({ until: Date.now() + 15 * MIN });
    expect(doc().station_silent_due_at_ms).toBeNull();
    skipped += MIN;
    // Silent during the shift, but nobody looked until after it.
    await report({ until: Date.now() + 40 * MIN });
    expect(doc().station_silent_due_at_ms).toBeGreaterThan(Date.now());
    skipped += 50 * MIN;
    expect(await sweepSilentStations()).toBe(0);
    expect(doc().station_silent_due_at_ms).toBeNull();
    // Ended in good order after a report that had a time.
    await report();
    skipped += MIN;
    await report({ until: null });
    skipped += 60 * MIN;
    expect(await sweepSilentStations()).toBe(0);
    await report();
    await post("stations", owner, { action: "disconnect", id });
    skipped += 60 * MIN;
    expect(await sweepSilentStations()).toBe(0);
    expect(rows()).toHaveLength(0);
  });

  it("says it is back only after the email about the silence went out", async () => {
    const { report } = await station();
    await report();
    skipped += 21 * MIN;
    expect(await sweepSilentStations()).toBe(1);
    await report();
    await deliverOutbox();
    expect(mails()).toHaveLength(0);
  });

  it("tells of new trouble first when it comes back with some, and once that it is over", async () => {
    const { report } = await station();
    await report({ incidents: [trouble("a")] });
    await later(21 * MIN);
    expect(await sweepSilentStations()).toBe(1);
    await later();
    await report({ incidents: [trouble("a"), trouble("p", { kind: "power_cut" })] });
    await later();
    await report();
    await later();
    await report();
    await later();
    expect(mails().map((mail) => mail.subject)).toEqual(["Urgent · Check your station", QUIET, "Urgent · Check your station", "Nothing urgent is open at your station"]);
    expect(mails()[2].text).toMatch(/went quiet and is reporting again[^]*The power went/);
  });

  it("counts any report as a sign of life, and any later silence from the last of them", async () => {
    const { report, token, doc } = await station();
    await report();
    let last = 0;
    for (let n = 0; n < 45; n += 1) {
      skipped += MIN;
      // Its clock has drifted, so only the watch report is refused.
      expect(await report({ at: Date.now() - 4 * MIN })).toBe(400);
      expect((await post("live", token, { state: "running", current: null })).status).toBe(204);
      last = Date.now();
      expect(await sweepSilentStations()).toBe(0);
    }
    await deliverOutbox();
    expect(mails()).toHaveLength(0);
    expect((await list(OWNER)).watch.quiet).toBe(false);
    skipped += 21 * MIN;
    expect(await sweepSilentStations()).toBe(1);
    await deliverOutbox();
    expect(subjects()).toEqual([QUIET]);
    expect(mails()[0].text).toContain("No report since " + new Date(last).toUTCString());
    expect((await list(OWNER)).watch.quiet).toBe(true);
    skipped += MIN;
    expect((await post("live", token, { state: "running", current: null })).status).toBe(204);
    expect((await list(OWNER)).watch.quiet).toBe(false);
    // The last sign of life was so late that the shift is over before 20 minutes are.
    await report({ until: Date.now() + 30 * MIN });
    skipped += 15 * MIN;
    await post("live", token, { state: "running", current: null });
    skipped += 6 * MIN;
    expect(await sweepSilentStations()).toBe(0);
    expect(doc().station_silent_due_at_ms).toBeNull();
  });

  it("tells of a second silence, also when only its other reports had come back in between", async () => {
    const { report, token } = await station();
    const live = async () => expect((await post("live", token, { state: "running", current: null })).status).toBe(204);
    await report();
    for (let n = 0; n < 90; n += 1) { await later(); await sweepSilentStations(); }
    expect(subjects()).toEqual([QUIET]);
    // The watch stays broken. Everything else is back for half an hour, and then there is nothing at all.
    for (let n = 0; n < 30; n += 1) { await live(); await later(); await sweepSilentStations(); }
    expect((await list(OWNER)).watch.quiet).toBe(false);
    expect(subjects()).toEqual([QUIET]);
    const last = Date.now();
    await live();
    for (let n = 0; n < 60; n += 1) { await later(); await sweepSilentStations(); }
    expect(subjects()).toEqual([QUIET, QUIET]);
    expect(mails()[1].text).toContain("No report since " + new Date(Math.floor(last / 1000) * 1000).toUTCString());
    expect((await list(OWNER)).watch.quiet).toBe(true);
  });

  it("sends no email about a silence that ended before it went out, whichever report ended it", async () => {
    const { report, token } = await station();
    provider.down = true;
    await report();
    skipped += 21 * MIN;
    expect(await sweepSilentStations()).toBe(1);
    await later();
    await post("live", token, { state: "running", current: null });
    provider.down = false;
    for (let n = 0; n < 20; n += 1) await later();
    expect(mails()).toHaveLength(0);
  });

  it("carries an unsent danger into the email about the silence, and goes when mail works again", async () => {
    const { report } = await station([OWNER, SITE]);
    provider.down = true;
    await report({ incidents: [trouble("d", { kind: "smoke_or_fire", level: "danger" }), trouble("n")] });
    for (let n = 0; n < 45; n += 1) { await later(); await sweepSilentStations(); }
    provider.down = false;
    // The wait between tries is random and grows to an hour at most (`retryDelayMs`). After this outage it can pass 30 minutes.
    for (let n = 0; n < 60; n += 1) await later();
    expect(subjects()).toEqual([QUIET, QUIET]);
    for (const { text } of mails())
      expect(text).toMatch(/^The last report showed danger\. Follow your local emergency procedures first\.[^]*In the last report[^]*Smoke, fire or a burning smell/);
  });

  it("says once that a station is back, also when it came back with trouble that never went out", async () => {
    const { report, stay } = await station();
    await report();
    skipped += 21 * MIN;
    expect(await sweepSilentStations()).toBe(1);
    await later();
    provider.down = true;
    await stay(1, () => ({ incidents: [trouble("a")] }));
    provider.down = false;
    await stay(30);
    expect(subjects()).toEqual([QUIET, "Your station is reporting again"]);
  });

  it("notices every station of a wide outage in one pass, and says so when a pass is too short", async () => {
    const many = (count: number) => {
      for (let n = 0; n < count; n += 1) state.docs.set("siteFleetStations/" + n.toString(16).padStart(64, "0"),
        { secretHash: "x", station_silent_due_at_ms: Date.now() - 1000, watch: { at: Date.now() - 20 * MIN, until: Date.now() + 3 * MIN, incidents: [] } });
    };
    many(230);
    expect(await sweepSilentStations()).toBe(230);
    many(120);
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    expect(await sweepSilentStations({ passMs: 0 })).toBe(50);
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ event: "station_silence_pass_full", quiet: 50 }), expect.any(String));
    expect(await sweepSilentStations()).toBe(70);
  });

  it("marks a station quiet for the page when nobody turned on email", async () => {
    const { report } = await station([]);
    await report();
    skipped += 21 * MIN;
    expect(await sweepSilentStations()).toBe(1);
    expect((await list(OWNER)).watch.quiet).toBe(true);
    await report();
    expect((await list(OWNER)).watch.quiet).toBe(false);
    expect(rows()).toHaveLength(0);
  });

  it("reads by one field, which needs no index of its own", () => {
    const manifest = JSON.parse(readFileSync(new URL("../../firestore.indexes.json", import.meta.url), "utf8"));
    expect(manifest.fieldOverrides.filter((entry: { collectionGroup: string }) => entry.collectionGroup === "siteFleetStations")).toEqual([]);
  });

  it("runs only on the instance that holds the lease, never in a preview, and stops", async () => {
    const { startStationSilenceWorker } = await import("../utils/stationSilence");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let leader = false;
      const lease = { instanceId: "i", isLeader: () => leader, tick: async () => leader, start: vi.fn(), stop: vi.fn(async () => undefined) };
      state.docs.set("siteFleetStations/" + "f".repeat(64), { secretHash: "x", station_silent_due_at_ms: 1, watch: { at: 1, until: realNow() + 9e6, incidents: [] } });
      const due = () => state.docs.get("siteFleetStations/" + "f".repeat(64))!.station_silent_due_at_ms;
      const quiet = () => state.docs.get("siteFleetStations/" + "f".repeat(64))!.watchMail?.quiet;
      vi.stubEnv("IS_PULL_REQUEST", "true");
      startStationSilenceWorker({ lease })();
      expect(lease.start).not.toHaveBeenCalled();
      vi.stubEnv("IS_PULL_REQUEST", "");
      const takesReports = vi.fn(async () => true);
      const stop = startStationSilenceWorker({ lease, takesReports });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(takesReports).not.toHaveBeenCalled();
      expect(due()).toBe(1);
      leader = true;
      // The first five minutes only show that the website takes reports.
      const minute = async () => { await vi.advanceTimersByTimeAsync(60_000); skipped += MIN; };
      for (let n = 0; n < 5; n += 1) { await minute(); expect(due()).toBe(1); }
      await minute();
      expect(quiet()).toBeGreaterThan(1);
      stop();
      expect(lease.stop).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); vi.unstubAllEnvs(); }
  });
});

describe("the shift's own facts", () => {
  const report = { day: "2026-12-24", hours: "08:00-16:00", minutes: 480, delivered: 12, failed: 1, pending: 0, causes: { grip: 1 },
    operations: null, checks: null, checked: null };
  const facts = { needed: 40, alone: 9, by_person: 2, held: 3, help: { here: 1, afar: 2, unsaid: 0, seconds: 90 },
    time: { working: 20000, site: 100, idle: 100, stopped: 100, by_hand: 100, planned: 100, unknown: 100 }, back: { middle: 60, longest: 240, times: 3 } };

  it("travel with a shift and with the shift that is on, and never with a job's report", async () => {
    const { token } = await station();
    const more = { ...report, watch: facts };
    expect((await post("shifts", token, more)).status).toBe(204);
    expect((await post("live", token, { state: "running", current: more })).status).toBe(204);
    expect(await list(OWNER)).toMatchObject({ reports: [{ watch: facts }], live: { current: { watch: facts } } });
    expect((await list(SITE)).reports[0].watch).toEqual(facts);
    expect(shiftReport.safeParse(more).success).toBe(false);
    expect((await post("submit", token, more)).status).toBe(400);
  });

  it("are never checked against the other totals, only against the longest shift", () => {
    const fits = (watch: object) => fleetReport.safeParse({ ...report, watch: { ...facts, ...watch } }).success;
    expect(fits({ alone: 5000, by_person: 9000, held: 700 })).toBe(true);
    expect(fits({ needed: null, alone: null, help: null, time: null, back: null })).toBe(true);
    const time = { working: 0, site: 0, idle: 0, stopped: 0, by_hand: 0, planned: 0, unknown: 0 };
    expect(fits({ time: { ...time, working: 1560 * 60 } })).toBe(true);
    for (const bad of [{ time: { ...time, working: 1560 * 60, idle: 1 } }, { time: { working: 1 } }, { alone: -1 }, { alone: 1.5 }, { held: null }, { by_person: null },
      { help: { here: 1 } }, { back: { ...facts.back, names: [] } }, { note: "x" }, { needed: undefined }]) expect(fits(bad), JSON.stringify(bad)).toBe(false);
    expect(fleetReport.safeParse(report).success).toBe(true);
    expect(watchReport.safeParse({}).success).toBe(false);
  });
});
