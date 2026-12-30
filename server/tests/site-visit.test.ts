// @vitest-environment node
/**
 * The site visit between meeting and final terms (owner, 2026-12-08): propose, pick, suggest, record a time agreed off
 * Fullshift, change, cancel, the site's rules (visible only after meeting, only with a confirmed visit), the reminder the
 * day before and the question the day after, the yes/no answers and their outcome records, and the calendar invite. The real
 * transactions against the fake Firestore.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { withoutLinkTokens } from "./helpers/readableText";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from tests"); }) }));
vi.mock("../utils/teamJobAccess", () => {
  const teamJobAccess = (record: Record<string, unknown> | null) => ({ listed: Boolean(record) });
  return { teamJobAccess,
    loadCompanyJobAccess: async (_id: string, record: Record<string, unknown> | null) => ({ record, access: teamJobAccess(record) }) };
});

const sv = await import("../utils/siteVisit");
const cal = await import("../utils/siteVisitCalendar");
const tokens = await import("../utils/siteVisitToken");
const lib = await import("../../client/src/lib/siteVisit");
const { latestOutcome } = await import("../utils/jobOutcomes");
const { outboxEmailParts } = await import("../utils/captureOutbox");

const state = sharedFakeFirestoreState;
const CO = "co-1", REQ = "req-1";
const SITE_EMAIL = "site-secret@siteside.example", CO_EMAIL = "company@robo.example";
const NOW = new Date("2026-12-10T10:00:00.000Z");
const at = (ms: number) => () => new Date(NOW.getTime() + ms);
const DAY = 86_400_000;
// 10:00 Central on Wed 6 Jan 2027, and two other times.
const T1 = "2027-01-06T16:00:00.000Z", T2 = "2027-01-07T16:00:00.000Z", T3 = "2027-01-08T20:00:00.000Z";
const PROPOSAL = { zone: "America/Chicago", times: [T1, T2], lengthMinutes: 120, people: 2, names: ["Ana Ruiz", "Bo Lee"],
  check: "Floor flatness at dock 4", bring: ["tools", "demo"] };
const JOB_KEY = `inboundRequests/${REQ}`, INTRO_KEY = `inboundRequests/${REQ}/introductions/${CO}`, WAIT_KEY = `siteVisitWaits/${REQ}__${CO}`;

function seed() {
  state.docs.set(JOB_KEY, { requestId: REQ, contact: { email: SITE_EMAIL }, company_aliases: { [CO]: "A" },
    request: { siteLocationMetadata: { state: "Texas", lat: 30.2, lng: -97.7 } },
    site_visit_rules: { choices: ["safety_shoes", "photo_id"], arrive: "Dock 4, ask for the shift lead" } });
  state.docs.set(INTRO_KEY, { schemaVersion: 1, alias: "Company A", outcomes: [], siteShared: { location: "12 Testfield Road, Austin, TX" } });
  state.docs.set(`robotTeamAccess/${CO}`, { company: "Robo Co", email: CO_EMAIL });
}
const intro = () => state.docs.get(INTRO_KEY) as Record<string, any>;
const visit = () => sv.storedVisitOf(intro())!;
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/")).map(([key, row]) => ({ id: key, ...(row as any) }));
const mail = (kind: string, to?: string) => outbox().filter(row => row.kind === kind && (!to || row.to === to));
const base = { requestId: REQ, companyId: CO };
const propose = (proposal: unknown = PROPOSAL, now = at(0)) => sv.proposeVisit({ ...base, proposal, now });
const pick = (startIso = T1, now = at(0)) => sv.pickVisitTime({ ...base, startIso, now });
const record = (side: "site" | "company", agreed: unknown, now = at(0)) => sv.recordAgreedVisit({ ...base, side, agreed, now });
const AGREED = { zone: "America/Chicago", start: T1, lengthMinutes: 60 };
const ics = (row: any) => Buffer.from(row.attachments[0].contentBase64, "base64").toString("utf8");

beforeEach(() => {
  state.docs.clear();
  vi.stubEnv("APP_URL", "https://app.example");
  vi.stubEnv("VITE_PUBLIC_APP_URL", "");
  vi.stubEnv("IS_PULL_REQUEST", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("only after meeting, and while the job stands", () => {
  it("refuses without an introduction, with a cancelled one, and for a withdrawn job", async () => {
    seed();
    state.docs.delete(INTRO_KEY);
    expect(await propose()).toEqual({ ok: false, reason: "not_met" });
    seed();
    state.docs.set(INTRO_KEY, { ...intro(), cancelledAtIso: NOW.toISOString() });
    expect(await propose()).toEqual({ ok: false, reason: "not_met" });
    seed();
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), capture_withdrawal: { at: NOW.toISOString() } });
    expect(await propose()).toEqual({ ok: false, reason: "withdrawn" });
    expect(outbox()).toHaveLength(0);
  });

  it("gates nothing: final terms need no visit", async () => {
    seed();
    const ft = await import("../utils/finalTerms");
    expect((await ft.sendFinalTerms({ requestId: REQ, companyId: CO, statementVersion: (await import("../../client/src/lib/finalTerms")).FINAL_TERMS_COMPANY_STATEMENT_VERSION,
      terms: { startDate: "2026-12-14", weeks: 4, robots: { count: 1, which: "Arm" }, work: "Fold", successRule: "Ten", siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" } }, at(0))).ok).toBe(true);
  });
});

describe("the company proposes, the site picks", () => {
  it("proposes up to three times with details and emails the site 'wants to visit. Pick a time.'", async () => {
    seed();
    expect(await propose()).toMatchObject({ ok: true, rev: 1 });
    expect(visit()).toMatchObject({ state: "proposed", options: [T1, T2], zone: "America/Chicago", details: { lengthMinutes: 120, people: 2, bring: ["tools", "demo"] } });
    const [row] = mail("site_visit_site");
    expect(row).toMatchObject({ to: SITE_EMAIL, subject: "Robo Co wants to visit. Pick a time." });
    expect(row.body).toContain("Wed 6 Jan, 10:00");
    expect(row.attachments).toBeUndefined();
    expect(mail("site_visit_company")).toHaveLength(0);
    expect(row.body).toMatch(/\/capture-upload\/[^\s#]+(?:\?[^\s#]*)?#site-visit/);
  });

  it("refuses four times, no time, a past time, no people count, too many names, an odd length", async () => {
    seed();
    expect(await propose({ ...PROPOSAL, times: [T1, T2, T3, "2027-01-09T16:00:00.000Z"] })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, times: [] })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, times: ["2026-12-01T16:00:00.000Z"] })).toEqual({ ok: false, reason: "past" });
    expect(await propose({ ...PROPOSAL, people: undefined })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, people: 11 })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, people: 6, names: ["a", "b", "c", "d", "e", "f"] })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, names: ["x".repeat(81)] })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, check: "x".repeat(1001) })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, lengthMinutes: 90 })).toEqual({ ok: false, reason: "invalid" });
    expect(await propose({ ...PROPOSAL, zone: "Europe/Paris" })).toEqual({ ok: false, reason: "invalid" });
    expect(outbox()).toHaveLength(0);
  });

  it("the site's pick confirms: both emailed with an invite, both sides' outcome is 'Site visit booked or done', reminder and question scheduled", async () => {
    seed(); await propose();
    expect(await pick(T2)).toMatchObject({ ok: true });
    expect(await pick(T3)).toEqual({ ok: false, reason: "wrong_state" });
    expect(visit()).toMatchObject({ state: "confirmed", start: T2, how: "picked" });
    const [site] = mail("site_visit_site").filter(row => row.subject.startsWith("Site visit"));
    const [company] = mail("site_visit_company");
    expect(site.subject).toBe("Site visit confirmed: Thu 7 Jan, 10:00–12:00 Central Time");
    expect(company.to).toBe(CO_EMAIL);
    for (const row of [site, company]) {
      expect(row.attachments[0]).toMatchObject({ filename: "site-visit.ics", contentType: expect.stringContaining("method=REQUEST") });
      expect(ics(row)).toContain("METHOD:REQUEST");
      expect(ics(row)).toContain("LOCATION:12 Testfield Road\\, Austin\\, TX");
      expect(ics(row)).toContain("Where to arrive: Dock 4\\, ask for the shift lead");
    }
    expect(latestOutcome(intro()).site?.state).toBe("site_visit");
    expect(latestOutcome(intro()).company?.state).toBe("site_visit");
    const wait = state.docs.get(WAIT_KEY) as any;
    expect(wait).toMatchObject({ state: "open", rev: 2 });
    expect(wait.remindAtIso).toBe("2027-01-06T16:00:00.000Z");
    expect(wait.followUpAtIso).toBe("2027-01-09T16:00:00.000Z".replace("09", "08"));
    // Each calendar file is searched as the words it holds, not as its base64.
    const readable = outbox().map(row => ({ ...row, attachments: row.attachments?.map((file: any) =>
      ({ ...file, contentBase64: Buffer.from(file.contentBase64, "base64").toString("utf8") })) }));
    expect(withoutLinkTokens(JSON.stringify(readable))).not.toMatch(/pilot|\$\d|price/i);
  });

  it("a pick must be one of the proposed times, and still ahead", async () => {
    seed(); await propose();
    expect(await pick(T3)).toEqual({ ok: false, reason: "not_offered" });
    expect(await pick(T1, at(30 * DAY))).toEqual({ ok: false, reason: "past" });
  });

  it("tells both pages which offered times have passed", async () => {
    seed(); await propose();
    const view = async (nowIso: string) => (await sv.companySiteVisitFor(REQ, CO, Date.parse(nowIso))).siteVisit!.visit;
    expect(await view("2027-01-06T15:00:00.000Z")).not.toHaveProperty("past");
    expect((await view(T1)).past).toEqual([T1]);
    expect(sv.siteVisitForSite(intro(), { zone: "America/Chicago", rules: null, nowMs: Date.parse(T2) }).past).toEqual([T1, T2]);
  });

  it("'None of these work': the site suggests up to three, the company picks one of those; a proposal can be made again", async () => {
    seed(); await propose();
    expect(await sv.suggestVisitTimes({ ...base, times: [T1, T2, T3, "2027-01-12T16:00:00.000Z"], now: at(0) })).toEqual({ ok: false, reason: "invalid" });
    expect(await sv.suggestVisitTimes({ ...base, times: [T3], now: at(0) })).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "suggested", suggested: [T3] });
    expect(mail("site_visit_company")[0].subject).toBe("The site suggested other times for the visit");
    expect(await sv.pickSuggestedTime({ ...base, startIso: T1, now: at(0) })).toEqual({ ok: false, reason: "not_offered" });
    expect(await sv.pickSuggestedTime({ ...base, startIso: T3, now: at(0) })).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "confirmed", start: T3, how: "company_picked" });
    // proposing again replaces whatever stands
    state.docs.clear(); seed(); await propose(); await sv.suggestVisitTimes({ ...base, times: [T3], now: at(0) });
    expect(await propose({ ...PROPOSAL, times: [T2] })).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "proposed", options: [T2] });
  });

  it("a site cannot suggest when nothing is proposed", async () => {
    seed();
    expect(await sv.suggestVisitTimes({ ...base, times: [T1], now: at(0) })).toEqual({ ok: false, reason: "wrong_state" });
  });
});

describe("'We already agreed a time': one entry by one side, nothing from the other", () => {
  it("the site records a time: confirmed at once; the company is emailed with 'Wrong? Change it'; the site's own copy has none", async () => {
    seed();
    expect(await record("site", AGREED)).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "confirmed", how: "recorded", recordedBy: "site", start: T1, details: { lengthMinutes: 60 } });
    const company = mail("site_visit_company")[0], site = mail("site_visit_site")[0];
    expect(company.body).toContain("Wrong? Change it:");
    expect(company.body).toContain("recorded this time as agreed with you outside Fullshift");
    expect(site.body).not.toContain("Wrong? Change it");
    expect(site.body).toContain("You recorded this time.");
    expect(ics(company)).toContain("SEQUENCE:1");
    expect(latestOutcome(intro()).company?.state).toBe("site_visit");
  });

  it("the company records one the same way, with optional who is coming and what they check", async () => {
    seed();
    await record("company", { ...AGREED, people: 1, check: "Aisle widths" });
    expect(visit()).toMatchObject({ recordedBy: "company", details: { people: 1, check: "Aisle widths" } });
    expect(mail("site_visit_site")[0].body).toContain("Wrong? Change it:");
    expect(mail("site_visit_site")[0].body).toContain("What they will check: Aisle widths");
  });

  it("refuses a time more than 30 days back or a year ahead, a bad length, and an unknown field", async () => {
    seed();
    expect(await record("site", { ...AGREED, start: "2026-10-01T16:00:00.000Z" })).toEqual({ ok: false, reason: "invalid" });
    expect(await record("site", { ...AGREED, start: "2028-06-01T16:00:00.000Z" })).toEqual({ ok: false, reason: "invalid" });
    expect(await record("site", { ...AGREED, lengthMinutes: 30 })).toEqual({ ok: false, reason: "invalid" });
    expect(await record("site", { ...AGREED, extra: 1 })).toEqual({ ok: false, reason: "invalid" });
    expect(outbox()).toHaveLength(0);
  });
});

describe("change and cancel", () => {
  it("a change keeps the UID and raises SEQUENCE; the email says changed", async () => {
    seed(); await record("site", AGREED);
    const first = ics(mail("site_visit_company")[0]);
    const uid = first.match(/UID:(\S+)/)![1];
    await record("company", { ...AGREED, start: T2 });
    const second = mail("site_visit_company").find(row => row.subject.startsWith("Site visit changed"))!;
    expect(second.subject).toBe("Site visit changed: Thu 7 Jan, 10:00–11:00 Central Time");
    expect(ics(second)).toContain(`UID:${uid}`);
    expect(ics(second)).toContain("SEQUENCE:2");
    expect(first).toContain("SEQUENCE:1");
  });

  it("'Change time' back to proposing: a proposal from a confirmed visit, then the pick is a change of the same visit", async () => {
    seed(); await record("site", AGREED);
    const uid = visit().uid;
    await propose();
    expect(visit()).toMatchObject({ state: "proposed", uid, everConfirmed: true });
    expect((state.docs.get(WAIT_KEY) as any).state).toBe("closed");
    await pick(T2);
    expect(visit().uid).toBe(uid);
    expect(mail("site_visit_site").some(row => row.subject.startsWith("Site visit changed"))).toBe(true);
  });

  it("cancelling a confirmed visit sends METHOD:CANCEL to both and closes the wait; a visit after it has a new UID", async () => {
    seed(); await record("site", AGREED);
    const uid = visit().uid;
    expect(await sv.cancelVisit({ ...base, side: "company", now: at(0) })).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "cancelled", cancelledBy: "company" });
    const cancels = outbox().filter(row => row.subject === "Site visit cancelled");
    expect(cancels).toHaveLength(2);
    for (const row of cancels) { expect(ics(row)).toContain("METHOD:CANCEL"); expect(ics(row)).toContain(`UID:${uid}`); expect(ics(row)).toContain("STATUS:CANCELLED"); expect(ics(row)).toContain("SEQUENCE:2"); }
    expect((state.docs.get(WAIT_KEY) as any).state).toBe("closed");
    expect(await sv.cancelVisit({ ...base, side: "site", now: at(0) })).toEqual({ ok: false, reason: "wrong_state" });
    await record("site", { ...AGREED, start: T2 });
    expect(visit().uid).not.toBe(uid);
    expect(visit().no).toBe(2);
  });

  it("cancelling an unconfirmed proposal tells only the other side, with no invite", async () => {
    seed(); await propose();
    await sv.cancelVisit({ ...base, side: "company", now: at(0) });
    const row = outbox().find(item => item.subject === "Site visit cancelled")!;
    expect(row.to).toBe(SITE_EMAIL);
    expect(row.attachments).toBeUndefined();
    expect(outbox().filter(item => item.subject === "Site visit cancelled")).toHaveLength(1);
  });

  it("keeps a history of who did what, with times", async () => {
    seed(); await propose(); await pick(); await sv.cancelVisit({ ...base, side: "site", now: at(1000) });
    expect(visit().history.map(item => [item.by, item.event])).toEqual([["company", "proposed"], ["site", "picked"], ["site", "cancelled"]]);
    expect(visit().history[2].atIso).toBe(new Date(NOW.getTime() + 1000).toISOString());
  });
});

describe("emails: suppression, preview, no amount", () => {
  it("sends none to a suppressed address, and none in a preview, but records the visit", async () => {
    seed();
    state.docs.set(`email_suppressions/${SITE_EMAIL}`, { global_suppressed: true });
    await propose();
    expect(outbox()).toHaveLength(0);
    expect(visit().state).toBe("proposed");
    state.docs.delete(`email_suppressions/${SITE_EMAIL}`);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    await record("site", AGREED);
    expect(outbox()).toHaveLength(0);
  });

  it("the dispatch check refuses a stale revision, a cancelled visit and a withdrawn job", async () => {
    seed(); await propose(); await pick();
    const row = mail("site_visit_site").find(item => item.subject.startsWith("Site visit confirmed"))!;
    const check = (entry: any) => (sharedFakeFirestore as any).runTransaction((tx: any) => sv.siteVisitEmailIsCurrent(entry, tx));
    expect(await check({ kind: row.kind, requestId: REQ, idempotencyKey: row.idempotencyKey })).toBe(true);
    const proposal = mail("site_visit_site").find(item => item.subject.includes("wants to visit"))!;
    expect(await check({ kind: proposal.kind, requestId: REQ, idempotencyKey: proposal.idempotencyKey })).toBe(false);
    expect(await check({ kind: "final_terms_site", requestId: REQ, idempotencyKey: "x" })).toBe(true);
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), capture_withdrawal: { at: "x" } });
    expect(await check({ kind: row.kind, requestId: REQ, idempotencyKey: row.idempotencyKey })).toBe(false);
  });
});

describe("the site's rules for visitors", () => {
  it("are saved by the site, empty removes them, and show to a company that met the site, visit or none", async () => {
    seed();
    expect(sv.visitRulesOf(state.docs.get(JOB_KEY) as any)).toEqual({ choices: ["safety_shoes", "photo_id"], arrive: "Dock 4, ask for the shift lead" });
    expect(await sv.saveVisitRules(REQ, { choices: ["hi_vis", "nda_first"], arrive: "Gate B" })).toEqual({ choices: ["hi_vis", "nda_first"], arrive: "Gate B" });
    expect((state.docs.get(JOB_KEY) as any).site_visit_rules).toEqual({ choices: ["hi_vis", "nda_first"], arrive: "Gate B" });
    const before = await sv.companySiteVisitFor(REQ, CO, NOW.getTime());
    expect(before.siteVisit?.visit.state).toBe("none");
    expect(before.siteVisit?.rules).toEqual({ choices: ["hi_vis", "nda_first"], arrive: "Gate B" });
    expect(before.siteVisit?.visit.rules).toBeUndefined();
    await propose();
    expect((await sv.companySiteVisitFor(REQ, CO, NOW.getTime())).siteVisit?.rules).toEqual({ choices: ["hi_vis", "nda_first"], arrive: "Gate B" });
    await pick();
    expect((await sv.companySiteVisitFor(REQ, CO, NOW.getTime())).siteVisit!.visit.rules).toEqual({ choices: ["hi_vis", "nda_first"], arrive: "Gate B" });
    await sv.saveVisitRules(REQ, { choices: [], arrive: "" });
    expect((state.docs.get(JOB_KEY) as any).site_visit_rules).toBeUndefined();
  });

  it("a company that has not met the site reads nothing, and a withdrawn job takes no change", async () => {
    seed();
    state.docs.delete(INTRO_KEY);
    expect(await sv.companySiteVisitFor(REQ, CO, NOW.getTime())).toEqual({});
    expect(JSON.stringify(await sv.companySiteVisitFor(REQ, CO, NOW.getTime()))).not.toMatch(/Dock 4|safety_shoes/);
    seed();
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), capture_withdrawal: { at: "x" } });
    await expect(sv.saveVisitRules(REQ, { choices: ["hi_vis"], arrive: "" })).rejects.toThrow("consent_withdrawn");
  });

  it("are validated: six choices, each once, one line of at most 200", () => {
    expect(lib.sanitizeVisitRules({ choices: ["hi_vis"], arrive: "x".repeat(201) })).toBeNull();
    expect(lib.sanitizeVisitRules({ choices: ["hi_vis", "hi_vis"], arrive: "" })).toBeNull();
    expect(lib.sanitizeVisitRules({ choices: ["selfie"], arrive: "" })).toBeNull();
    expect(lib.sanitizeVisitRules({ choices: ["no_photos"], arrive: " Dock  4 " })).toEqual({ choices: ["no_photos"], arrive: "Dock 4" });
  });

  it("are read by this module and the routes that save and show them, and by no public page, jobs.json or Pipeline file", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name === "tests") continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && /site_visit_rules|SITE_VISIT_RULES_FIELD/.test(readFileSync(path, "utf8"))) hits.push(path);
      }
    };
    walk(join(__dirname, ".."));
    expect(hits.map(path => path.split("/server/")[1]).sort()).toEqual(["utils/siteVisit.ts"]);
  });
});

describe("the reminder the day before and the question the day after", () => {
  async function confirmed() { seed(); await propose(); await pick(T1); }
  const REMIND = Date.parse("2027-01-05T16:00:00.000Z"), FOLLOW = Date.parse("2027-01-07T16:00:00.000Z");

  it("schedules 10:00 in the site's zone the day before and the day after; none when the reminder time has passed", () => {
    expect(sv.visitSchedule(T1, "America/Chicago", NOW.getTime())).toEqual({ remindAtIso: "2027-01-05T16:00:00.000Z", followUpAtIso: "2027-01-07T16:00:00.000Z" });
    expect(sv.visitSchedule("2026-12-10T20:00:00.000Z", "America/Chicago", NOW.getTime()).remindAtIso).toBeNull();
  });

  it("queues one reminder per side with time, arrival line and rules, once", async () => {
    await confirmed();
    expect(await sv.sweepSiteVisitWaits(REMIND - 1000)).toBe(0);
    expect(await sv.sweepSiteVisitWaits(REMIND + 1000)).toBe(2);
    expect(await sv.sweepSiteVisitWaits(REMIND + 2000)).toBe(0);
    const rows = mail("site_visit_reminder");
    expect(rows.map(row => row.to).sort()).toEqual([CO_EMAIL, SITE_EMAIL].sort());
    for (const row of rows) {
      expect(row.subject).toBe("Site visit tomorrow: Wed 6 Jan, 10:00–12:00 Central Time");
      expect(row.body).toContain("Where to arrive: Dock 4, ask for the shift lead");
      expect(row.body).toContain("Safety shoes");
      expect(row.body).toContain("Photo ID at the front desk");
    }
  });

  it("calls it today when the reminder is only queued on the day, and sends none once the visit has started", async () => {
    await confirmed();
    expect(await sv.sweepSiteVisitWaits(Date.parse("2027-01-06T13:00:00.000Z"))).toBe(2);
    const [row] = mail("site_visit_reminder");
    expect(row.subject).toBe("Site visit today: Wed 6 Jan, 10:00–12:00 Central Time");
    const current = (nowIso: string) => (sharedFakeFirestore as any).runTransaction((tx: any) =>
      sv.siteVisitEmailIsCurrent(row, tx, () => Date.parse(nowIso))) as Promise<boolean>;
    expect(await current("2027-01-06T15:59:00.000Z")).toBe(true);
    expect(await current(T1)).toBe(false);
    expect(await current("2027-01-07T16:00:00.000Z")).toBe(false);
  });

  it("queues one question per side the day after, with signed yes and no links, and finishes the wait", async () => {
    await confirmed();
    await sv.sweepSiteVisitWaits(REMIND + 1000);
    expect(await sv.sweepSiteVisitWaits(FOLLOW + 1000)).toBe(2);
    expect(await sv.sweepSiteVisitWaits(FOLLOW + 5000)).toBe(0);
    const rows = mail("site_visit_followup");
    expect(rows).toHaveLength(2);
    const site = rows.find(row => row.to === SITE_EMAIL)!;
    expect(site.subject).toBe("Did the visit happen?");
    const yes = site.body.match(/Yes:\n(\S+)/)![1], no = site.body.match(/No:\n(\S+)/)![1];
    expect(yes).toMatch(/^https:\/\/app\.example\/api\/site-visit\//);
    expect(tokens.verifySiteVisitToken(yes.split("/").pop()!, FOLLOW + 5000)).toMatchObject({ r: REQ, c: CO, by: "site", a: "yes", v: 2 });
    expect(tokens.verifySiteVisitToken(no.split("/").pop()!, FOLLOW + 5000)).toMatchObject({ a: "no" });
    expect(tokens.verifySiteVisitToken(`${yes.split("/").pop()}x`, FOLLOW)).toBeNull();
    expect((state.docs.get(WAIT_KEY) as any).state).toBe("done");
  });

  it("asks nobody about a visit that changed or was cancelled, and not a side that already answered", async () => {
    await confirmed();
    await record("site", { ...AGREED, start: T2 });
    expect(await sv.sweepSiteVisitWaits(FOLLOW + 1000)).toBe(0);
    expect(mail("site_visit_followup")).toHaveLength(0);
    // answered on the page before the question went: only the other side is asked
    state.docs.clear(); await confirmed();
    await sv.answerVisitHappened({ ...base, side: "site", answer: "yes", now: () => new Date(FOLLOW - DAY / 2) });
    await sv.sweepSiteVisitWaits(FOLLOW + 1000);
    expect(mail("site_visit_followup").map(row => row.to)).toEqual([CO_EMAIL]);
  });

  it("does not stall behind waits whose reminder already went: a pass reaches the visit still owed one", async () => {
    await confirmed();
    const rev = (state.docs.get(WAIT_KEY) as any).rev;
    // Twenty-one earlier waits, each reminded and not yet at its question: more than one pass takes.
    for (let i = 0; i < 21; i += 1) state.docs.set(`siteVisitWaits/a-${String(i).padStart(2, "0")}`, {
      state: "open", jobId: REQ, companyId: CO, rev, remindAtIso: new Date(REMIND - DAY).toISOString(),
      remindedAtIso: new Date(REMIND - DAY).toISOString(), followUpAtIso: new Date(FOLLOW).toISOString() });
    expect(await sv.sweepSiteVisitWaits(REMIND + 1000)).toBe(2);
    expect(mail("site_visit_reminder")).toHaveLength(2);
  });

  it("sends nothing for a withdrawn job, a suppressed address or a preview", async () => {
    await confirmed();
    state.docs.set(`email_suppressions/${CO_EMAIL}`, { global_suppressed: true });
    expect(await sv.sweepSiteVisitWaits(REMIND + 1000)).toBe(1);
    expect(mail("site_visit_reminder").map(row => row.to)).toEqual([SITE_EMAIL]);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    expect(await sv.sweepSiteVisitWaits(FOLLOW + 1000)).toBe(0);
  });
});

describe("'Did the visit happen?'", () => {
  const AFTER = (ms = 0) => () => new Date(Date.parse(T1) + 3 * 3_600_000 + ms);
  async function confirmed() { seed(); await propose(); await pick(T1); }
  const answer = (side: "site" | "company", value: "yes" | "no", extra: object = {}) => sv.answerVisitHappened({ ...base, side, answer: value, now: AFTER(), ...extra });

  it("is not asked before the visit starts", async () => {
    await confirmed();
    expect(await sv.answerVisitHappened({ ...base, side: "site", answer: "yes", now: at(0) })).toEqual({ ok: false, reason: "past" });
  });

  it("the site's yes records the 'Site visit' mark with the visit's date and its outcome answer; the company's page then leads with final terms", async () => {
    await confirmed();
    expect(await answer("site", "yes")).toMatchObject({ ok: true });
    expect(intro().progress.visitAtIso).toBe(T1);
    expect(latestOutcome(intro()).site).toMatchObject({ state: "site_visit", atIso: T1 });
    expect(visit()).toMatchObject({ state: "confirmed", happened: { by: "site" } });
    expect(await answer("site", "yes")).toMatchObject({ ok: true, already: true });
    const view = (await sv.companySiteVisitFor(REQ, CO, AFTER()().getTime())).siteVisit!.visit;
    expect(view.happened?.by).toBe("site");
    expect(view.askHappened).toBe(true);
  });

  it("the company's yes records its outcome answer in the existing state, dated by the visit", async () => {
    await confirmed();
    await answer("company", "yes");
    expect(latestOutcome(intro()).company).toMatchObject({ state: "site_visit", atIso: T1 });
    expect(intro().progress?.visitAtIso).toBeUndefined();
    const view = (await sv.companySiteVisitFor(REQ, CO, AFTER()().getTime())).siteVisit!.visit;
    expect(view.mine).toBe("yes");
    expect(view.askHappened).toBeUndefined();
  });

  it("no ends that visit, offers a new time, and a later proposal starts a new visit", async () => {
    await confirmed();
    expect(await answer("company", "no")).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "cancelled", didNotHappen: true });
    expect(await answer("site", "yes")).toEqual({ ok: false, reason: "wrong_state" });
    expect(mail("site_visit_site").filter(row => row.subject === "Site visit cancelled")).toHaveLength(0);
    expect((state.docs.get(WAIT_KEY) as any).state).toBe("closed");
    expect(await propose(PROPOSAL, AFTER())).toMatchObject({ ok: false, reason: "past" });
    expect(await propose({ ...PROPOSAL, times: ["2027-02-03T16:00:00.000Z"] }, AFTER())).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "proposed", no: 2 });
  });

  it("a no from the other side does not undo a yes: the visit stays, and the no is recorded", async () => {
    for (const [first, second] of [["site", "company"], ["company", "site"]] as const) {
      state.docs.clear(); await confirmed();
      expect(await answer(first, "yes")).toMatchObject({ ok: true });
      const { rev } = visit();
      expect(await answer(second, "no", { rev })).toMatchObject({ ok: true, stands: true });
      // The emailed link pressed again says the same: the visit still stands, so it must not say it did not happen.
      expect(await answer(second, "no", { rev })).toMatchObject({ ok: true, already: true, stands: true });
      expect(visit()).toMatchObject({ state: "confirmed", rev, happened: { by: first }, answers: { [first]: { a: "yes" }, [second]: { a: "no" } } });
      expect(visit()).not.toHaveProperty("didNotHappen");
    }
  });

  it("the side that alone said yes may still take it back", async () => {
    await confirmed();
    await answer("site", "yes");
    expect(await answer("site", "no")).toMatchObject({ ok: true });
    expect(visit()).toMatchObject({ state: "cancelled", didNotHappen: true });
  });

  it("a link for an earlier revision of the visit is stale", async () => {
    await confirmed();
    expect(await answer("site", "yes", { rev: 1 })).toEqual({ ok: false, reason: "stale" });
    expect(await answer("site", "yes", { rev: 2 })).toMatchObject({ ok: true });
  });

  it("records no outcome for a side that already said it is not going ahead", async () => {
    seed();
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: [{ by: "site", state: "not_going_ahead", atIso: NOW.toISOString() }] });
    await propose(); await pick(T1);
    expect(intro().outcomes.filter((o: any) => o.by === "site" && o.state === "site_visit")).toHaveLength(0);
    expect(intro().outcomes.filter((o: any) => o.by === "company" && o.state === "site_visit")).toHaveLength(1);
  });
});

describe("the calendar invite", () => {
  const input = { method: "REQUEST" as const, uid: cal.visitUid("req-1", "co-1", 1), sequence: 3, startIso: T1, lengthMinutes: 120, summary: "Site visit with Robo Co",
    location: "12 Testfield Road, Austin, TX", lines: ["Where to arrive: Dock 4", "2 people coming: Ana, Bo"], attendee: "a@b.example", nowIso: NOW.toISOString() };

  it("holds the time, length, address, lines, a stable UID and the SEQUENCE, with CRLF line ends and folded lines", () => {
    const text = cal.buildVisitInvite(input);
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text).toContain("PRODID:-//Fullshift//Site visit//EN\r\n");
    expect(text).toContain("METHOD:REQUEST\r\n");
    expect(text).toContain("DTSTART:20270106T160000Z\r\n");
    expect(text).toContain("DTEND:20270106T180000Z\r\n");
    expect(text).toContain("SEQUENCE:3\r\n");
    expect(text).toContain("LOCATION:12 Testfield Road\\, Austin\\, TX\r\n");
    expect(text).toContain("DESCRIPTION:Where to arrive: Dock 4\\n2 people coming: Ana\\, Bo\r\n");
    expect(text).toContain("STATUS:CONFIRMED");
    expect(text.replace(/\r\n /g, "")).toContain("ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:a@b.example");
    expect(cal.visitUid("req-1", "co-1", 1)).toBe(input.uid);
    expect(input.uid).toMatch(/@fullshift\.us$/);
    expect(text).toContain("ORGANIZER;CN=Fullshift:mailto:hello@fullshift.us");
    expect(text).not.toContain("tryblueprint.io");
    const priorUid = input.uid.replace("@fullshift.us", "@tryblueprint.io");
    for (const method of ["REQUEST", "CANCEL"] as const) {
      const earlier = cal.buildVisitInvite({ ...input, method, uid: priorUid });
      expect(earlier).toContain(`UID:${priorUid}`);
      expect(earlier).toContain("ORGANIZER;CN=Fullshift:mailto:hello@tryblueprint.io");
    }
    expect(cal.visitUid("req-1", "co-1", 2)).not.toBe(input.uid);
    for (const line of text.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(cal.buildVisitInvite({ ...input, lines: ["x".repeat(200)] })).toMatch(/\r\n [x]+/);
  });

  it("a cancel carries METHOD:CANCEL and STATUS:CANCELLED with the same UID", () => {
    const text = cal.buildVisitInvite({ ...input, method: "CANCEL", sequence: 4 });
    expect(text).toContain("METHOD:CANCEL");
    expect(text).toContain("STATUS:CANCELLED");
    expect(text).toContain(`UID:${input.uid}`);
    expect(cal.visitInviteAttachment(text, "CANCEL").contentType).toContain("method=CANCEL");
  });

  it("the outbox row's HTML and text parts still build with an attachment (the attachment is its own field)", async () => {
    seed(); await propose(); await pick();
    const row = mail("site_visit_site").find(item => item.attachments)!;
    expect(outboxEmailParts(row).text).toContain("Site visit:");
  });
});

describe("the time zone of the job's place", () => {
  it("reads the state, else the ZIP code, and uses coordinates where a state is split", async () => {
    const zone = (request: object) => sv.jobVisitZone({ request });
    expect(await zone({ siteLocationMetadata: { state: "Texas", lat: 30.2, lng: -97.7 } })).toBe("America/Chicago");
    expect(await zone({ siteLocationMetadata: { state: "TX", lat: 31.76, lng: -106.48 } })).toBe("America/Denver");
    expect(await zone({ siteLocationMetadata: { state: "Texas" } })).toBe("America/Chicago");
    expect(await zone({ siteLocationMetadata: { state: "Arizona" } })).toBe("America/Phoenix");
    expect(await zone({ siteLocationMetadata: { postalCode: "98101" } })).toBe("America/Los_Angeles");
    expect(await zone({ siteLocation: "1 Main Street, Columbus, Ohio 43215" })).toBe("America/New_York");
    expect(await zone({ siteLocationMetadata: { state: "Narnia" } })).toBeNull();
    expect(await zone({})).toBeNull();
  });

  // A job as the start form stores it: city and state, no coordinates, and the ZIP code only in the typed address.
  const typed = (state: string, zip: string) => ({ siteLocationMetadata: { state }, siteLocation: `1 Test Street, Testville, ${state} ${zip}` });
  const [E, C, M, P] = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles"];

  it("reads the ZIP code in a split state, on the server, for the main places of each part", async () => {
    const places: Array<[string, string, string]> = [["KY", "40202", E], ["KY", "40507", E], ["KY", "42101", C], ["KY", "42001", C],
      ["IN", "46204", E], ["IN", "46402", C], ["IN", "47708", C], ["IN", "46802", E], ["TN", "37203", C], ["TN", "38103", C], ["TN", "37902", E],
      ["TN", "37402", E], ["FL", "33101", E], ["FL", "32202", E], ["FL", "32501", C], ["FL", "32301", E], ["MI", "48226", E], ["MI", "49503", E],
      ["MI", "49801", C], ["MI", "49858", C], ["MI", "49931", E], ["MI", "49855", E], ["TX", "75201", C], ["TX", "77002", C], ["TX", "79901", M],
      ["TX", "79936", M], ["KS", "67202", C], ["KS", "67735", M], ["NE", "68102", C], ["NE", "69101", C], ["NE", "69361", M], ["ND", "58102", C],
      ["ND", "58501", C], ["ND", "58701", C], ["ND", "58801", C], ["ND", "58601", M], ["SD", "57104", C], ["SD", "57501", C], ["SD", "57701", M],
      ["ID", "83702", M], ["ID", "83814", P], ["ID", "83501", P], ["OR", "97205", P], ["OR", "97914", M], ["NV", "89101", P], ["NV", "89501", P],
      ["NV", "89801", P], ["NV", "89883", M]];
    for (const [state, zip, zone] of places)
      expect([state, zip, await sv.jobZoneReading({ request: typed(state, zip) })]).toEqual([state, zip, { zone }]);
    expect(await sv.jobZoneReading({ request: { siteLocationMetadata: { state: "Tennessee", postalCode: "37902-1204" } } })).toEqual({ zone: E });
  });

  it("reads a lone ZIP code on the other side of its area's line, and states none for one the maps disagree on", async () => {
    expect(await sv.jobZoneReading({ request: typed("IN", "46968") })).toEqual({ zone: "America/Chicago" });
    expect(await sv.jobZoneReading({ request: typed("ND", "58838") })).toEqual({ zone: null, zoneGuess: C });
  });

  it("states no zone where the ZIP code's area has both, or none is held, and offers the state's main one to check", async () => {
    expect(await sv.jobZoneReading({ request: typed("KY", "40165") })).toEqual({ zone: null, zoneGuess: E });
    expect(await sv.jobZoneReading({ request: { siteLocationMetadata: { state: "Tennessee" }, siteLocation: "Knoxville, TN" } }))
      .toEqual({ zone: null, zoneGuess: C });
    // A ZIP code of another state says nothing about this one.
    expect(await sv.jobZoneReading({ request: typed("TN", "10001") })).toEqual({ zone: null, zoneGuess: C });
    expect(await sv.jobZoneReading({ request: typed("IL", "60601") })).toEqual({ zone: C });
    expect(await sv.jobZoneReading({})).toEqual({ zone: null });
  });

  it("uses coordinates right for places the rough lines had wrong", () => {
    const places: Array<[string, number, number, string]> = [["KY", 38.25, -85.76, E], ["KY", 37.69, -85.86, E], ["KY", 37.99, -85.72, E],
      ["KY", 36.99, -86.44, C], ["KY", 37.77, -87.11, C], ["IN", 41.59, -87.35, C], ["IN", 37.97, -87.57, C], ["IN", 39.77, -86.16, E],
      ["ND", 48.23, -101.3, C], ["ND", 48.15, -103.62, C], ["ND", 46.88, -102.79, M], ["MI", 47.12, -88.57, E], ["MI", 45.11, -87.61, C],
      ["MI", 45.82, -88.07, C], ["TN", 35.95, -85.03, C], ["TN", 35.05, -85.31, E], ["TN", 35.96, -83.92, E], ["TN", 36.16, -85.5, C],
      ["TX", 31.04, -104.83, C], ["TX", 31.76, -106.49, M], ["NV", 40.74, -114.07, M], ["NV", 39.53, -119.81, P], ["FL", 30.16, -85.66, C],
      ["FL", 30.44, -84.28, E]];
    for (const [state, lat, lng, zone] of places)
      expect([state, lat, lng, lib.visitZoneForPlace({ state, lat, lng })]).toEqual([state, lat, lng, zone]);
  });

  it("gives a page the zone only, never the ZIP code or the address, and takes the site's own zone with its suggested times", async () => {
    seed();
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), request: typed("Tennessee", "37902") });
    const page = await sv.companySiteVisitFor(REQ, CO, NOW.getTime());
    expect(page.siteVisit!.visit.zone).toBe(E);
    expect(JSON.stringify(page)).not.toMatch(/37902|Test Street/);
    await propose();
    expect(await sv.suggestVisitTimes({ ...base, times: [T3], zone: "Europe/Paris", now: at(0) })).toEqual({ ok: false, reason: "invalid" });
    expect(await sv.suggestVisitTimes({ ...base, times: [T3], zone: E, now: at(0) })).toMatchObject({ ok: true });
    expect(visit().zone).toBe(E);
    expect(mail("site_visit_company")[0].body).toContain("Eastern Time");
  });

  it("converts a time typed in a zone to UTC across daylight saving, and refuses a time the clocks skip", () => {
    expect(lib.visitZonedToUtcIso("2027-01-06", "10:00", "America/Chicago")).toBe("2027-01-06T16:00:00.000Z");
    expect(lib.visitZonedToUtcIso("2027-07-06", "10:00", "America/Chicago")).toBe("2027-07-06T15:00:00.000Z");
    expect(lib.visitZonedToUtcIso("2027-03-14", "02:30", "America/Chicago")).toBeNull();
    expect(lib.visitZonedToUtcIso("2027-03-14", "10:00", "America/Phoenix")).toBe("2027-03-14T17:00:00.000Z");
    expect(lib.visitWhen(T1, 120, "America/Chicago")).toBe("Wed 6 Jan, 10:00–12:00 Central Time");
    expect(lib.visitLine(lib.visitWhen(T1, 240, "America/Chicago"))).toBe("Site visit: Wed 6 Jan, 10:00–14:00 Central Time (site's time zone)");
  });
});

const check = (row: any) => (sharedFakeFirestore as any).runTransaction((tx: any) => sv.siteVisitEmailIsCurrent(row, tx)) as Promise<boolean>;
const uidOf = (row: any) => ics(row).match(/UID:(\S+)/)![1];
const sequenceOf = (row: any) => Number(ics(row).match(/SEQUENCE:(\d+)/)![1]);
const cancels = () => outbox().filter(row => row.subject === "Site visit cancelled");

describe("a calendar keeps an event only until it is told the event is off", () => {
  it("a confirmed visit changed to new times and then cancelled is removed from both calendars", async () => {
    seed(); await record("site", AGREED);
    const uid = visit().uid;
    await propose({ ...PROPOSAL, times: [T2], lengthMinutes: 240 });
    const proposed = mail("site_visit_site").find(row => row.subject.includes("wants to visit"))!;
    expect(proposed.body).toContain("This replaces the visit planned for Wed 6 Jan, 10:00–11:00 Central Time");
    expect((await sv.companySiteVisitFor(REQ, CO, NOW.getTime())).siteVisit!.visit.replaces).toEqual({ start: T1, lengthMinutes: 60 });
    expect(await sv.cancelVisit({ ...base, side: "site", now: at(0) })).toMatchObject({ ok: true });
    expect(cancels().map(row => row.to).sort()).toEqual([CO_EMAIL, SITE_EMAIL].sort());
    for (const row of cancels()) {
      expect(row.body).toContain("planned for Wed 6 Jan, 10:00–11:00 Central Time. The attached calendar message");
      expect(ics(row)).toContain("METHOD:CANCEL");
      expect(ics(row)).toContain("DTSTART:20270106T160000Z");
      expect(uidOf(row)).toBe(uid);
      expect(sequenceOf(row)).toBeGreaterThan(1);
    }
    expect(visit()).not.toHaveProperty("inCalendars");
  });

  it("the same after the site suggests other times", async () => {
    seed(); await record("site", AGREED); await propose();
    await sv.suggestVisitTimes({ ...base, times: [T3], now: at(0) });
    await sv.cancelVisit({ ...base, side: "company", now: at(0) });
    expect(cancels()).toHaveLength(2);
    for (const row of cancels()) expect(ics(row)).toContain("METHOD:CANCEL");
  });

  it("reads the time calendars hold from the history of a record stored without it", async () => {
    seed(); await record("site", AGREED); await propose({ ...PROPOSAL, times: [T2] });
    const { inCalendars: _gone, ...old } = intro().siteVisit;
    state.docs.set(INTRO_KEY, { ...intro(), siteVisit: old });
    await sv.cancelVisit({ ...base, side: "site", now: at(0) });
    expect(cancels()).toHaveLength(2);
    for (const row of cancels()) expect(ics(row)).toContain("DTSTART:20270106T160000Z");
  });

  it("a cancel of times never agreed names no planned time and no attachment", async () => {
    seed(); await propose();
    await sv.cancelVisit({ ...base, side: "company", now: at(0) });
    expect(cancels()[0].body).not.toMatch(/attached|planned for/);
  });

  it("a cancellation is still sent after the next visit is recorded, and only the cancellation", async () => {
    seed(); await record("site", AGREED);
    const confirmations = outbox();
    await sv.cancelVisit({ ...base, side: "site", now: at(0) });
    await record("site", { ...AGREED, start: T2 });
    for (const row of cancels()) expect(await check(row)).toBe(true);
    for (const row of confirmations) expect(await check(row)).toBe(false);
    expect(cancels()).toHaveLength(2);
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), capture_withdrawal: { at: "x" } });
    for (const row of cancels()) expect(await check(row)).toBe(true);
  });
});

describe("withdrawing a job cancels its planned visit", () => {
  const withdraw = async () => {
    const { recordWebsiteCaptureWithdrawal } = await import("../utils/websiteCaptureWithdrawal");
    return recordWebsiteCaptureWithdrawal({ requestId: REQ, requestedBy: "owner", authorize: () => undefined });
  };
  const job = () => state.docs.get(JOB_KEY) as Record<string, any>;

  it("tells both sides with a calendar cancellation that carries no address, and leaves nothing to confirm", async () => {
    seed(); await record("site", AGREED);
    const uid = visit().uid;
    state.docs.forEach((_row, key) => { if (key.startsWith("captureOutbox/")) state.docs.delete(key); });
    expect((await withdraw()).created).toBe(true);
    await vi.waitFor(() => expect(job().siteVisitCancelPending).toBeUndefined());
    expect(visit()).toMatchObject({ state: "cancelled", cancelledBy: "site" });
    expect((state.docs.get(WAIT_KEY) as any).state).toBe("closed");
    expect(cancels().map(row => row.to).sort()).toEqual([CO_EMAIL, SITE_EMAIL].sort());
    for (const row of cancels()) {
      expect(row.body).toContain("withdrew this job, so the site visit");
      expect(row.body).not.toMatch(/Testfield|propose or record|https:/);
      expect(ics(row)).not.toMatch(/Testfield|LOCATION|DESCRIPTION/);
      expect(ics(row)).toContain("METHOD:CANCEL");
      expect(uidOf(row)).toBe(uid);
      expect(await check(row)).toBe(true);
    }
    expect(await propose()).toEqual({ ok: false, reason: "withdrawn" });
    expect((await withdraw()).created).toBe(false);
    await sv.cancelPendingWithdrawnVisits(at(0));
    expect(cancels()).toHaveLength(2);
  });

  it("is retried by the worker when it could not be done at the time, for any number of companies", async () => {
    seed(); await record("site", AGREED);
    state.docs.set(`${JOB_KEY}/introductions/co-2`, { ...intro() });
    state.docs.set(JOB_KEY, { ...job(), consent_revoked: true, capture_withdrawal: { at: "x" }, siteVisitCancelPending: true });
    await sv.cancelPendingWithdrawnVisits(at(0));
    expect(intro().siteVisit.state).toBe("cancelled");
    expect((state.docs.get(`${JOB_KEY}/introductions/co-2`) as any).siteVisit.state).toBe("cancelled");
    expect(job().siteVisitCancelPending).toBeUndefined();
  });

  it("the sweep hands a job withdrawn without that note to the same step", async () => {
    seed(); await record("site", AGREED);
    state.docs.set(JOB_KEY, { ...job(), consent_revoked: true, capture_withdrawal: { at: "x" } });
    await sv.sweepSiteVisitWaits(Date.parse("2027-01-05T16:00:01.000Z"));
    await sv.cancelPendingWithdrawnVisits(() => new Date("2027-01-05T16:01:00.000Z"));
    expect(visit().state).toBe("cancelled");
    expect(cancels()).toHaveLength(2);
  });

  it("leaves a visit already past as it is, and a job with no visit withdraws with nothing about a visit", async () => {
    seed(); await record("site", AGREED);
    state.docs.set(JOB_KEY, { ...job(), consent_revoked: true, capture_withdrawal: { at: "x" }, siteVisitCancelPending: true });
    await sv.cancelPendingWithdrawnVisits(() => new Date("2027-02-01T00:00:00.000Z"));
    expect(visit().state).toBe("confirmed");
    expect(cancels()).toHaveLength(0);
    state.docs.clear(); seed();
    await withdraw();
    await vi.waitFor(() => expect(job().siteVisitCancelPending).toBeUndefined());
    expect(cancels()).toHaveLength(0);
  });
});

describe("the words", () => {
  it("says a picked time is confirmed, not recorded, to the side that picked it", async () => {
    seed(); await propose(); await pick();
    for (const row of outbox().filter(item => item.subject.startsWith("Site visit confirmed"))) {
      expect(row.body).toContain("The time is confirmed.");
      expect(row.body).not.toContain("recorded");
    }
    await propose({ ...PROPOSAL, times: [T2] }); await pick(T2);
    for (const row of outbox().filter(item => item.subject.startsWith("Site visit changed"))) expect(row.body).toContain("The time changed.");
  });

});

describe("the invite's text", () => {
  it("escapes semicolons in every text value of the invite", () => {
    const file = cal.buildVisitInvite({ method: "REQUEST", uid: "u", sequence: 1, startIso: T1, lengthMinutes: 60, summary: "a; b",
      location: "c; d", lines: ["e; f\\g, h", "i"], attendee: "a@b.example", nowIso: T1 });
    expect(file).toContain("SUMMARY:a\\; b");
    expect(file).toContain("LOCATION:c\\; d");
    expect(file).toContain("DESCRIPTION:e\\; f\\\\g\\, h\\ni");
  });
});
