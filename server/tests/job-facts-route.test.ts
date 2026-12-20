// @vitest-environment node
/**
 * `POST /api/job-facts/:token` (PACKAGE_E E1): the site's tap answers. The real route against the
 * fake Firestore. Every refusal writes nothing.
 */
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const router = (await import("../routes/job-facts")).default;
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { createRequestReviewToken } = await import("../utils/request-review-auth");
const { readJobFacts, parseJobFactTap } = await import("../utils/jobFacts");

let server: Server;
let baseUrl: string;
const owner = (requestId = "req-1") => createCaptureUploadToken({ requestId, captureId: `walkthrough-${requestId}`, sceneId: `site-${requestId}` });
const film = () => createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "site-req-1", scope: "film" });
const job = () => sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, any>;
const posted = () => sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(), request: {
  buyerType: "site_operator", capture_region: "us", description_authority: {
    granted: true, statement_version: "2026-12-15.v11", recorded_at_iso: "2025-01-01T00:00:00.000Z" } } });

async function tap(body: unknown, token = owner(), csrf = true) {
  const response = await fetch(`${baseUrl}/api/job-facts/${token}`, { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(csrf ? { cookie: "csrf_token=jf", "x-csrf-token": "jf" } : {}) } });
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  sharedFakeFirestoreState.docs.clear();
  sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { requestId: "req-1", request: { buyerType: "site_operator" },
    site: { name: "Keep Me Site" } });
  const app = express();
  app.use(express.json());
  app.use("/api/job-facts", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

describe("POST /api/job-facts/:token", () => {
  it("records the site save on a posted job in the same write, even when the band matches an estimate", async () => {
    const { readSiteQuestionProgress } = await import("../utils/siteQuestionProgress");
    posted();
    Object.assign(job(), { job_numbers: { perHour: 120 }, job_facts: { perHour: "60_300" } });
    expect(readSiteQuestionProgress(job())).toMatchObject({ estimate: ["perHour"], saved: [], lastSavedAtIso: null });
    const body = { key: "perHour", code: "60_300" };
    expect((await tap(body, film())).status).toBe(403);
    expect((await tap(body, owner(), false)).status).toBe(403);
    expect((await tap({ ...body, site_question_saves: {} })).status).toBe(400);
    expect(job().site_question_saves).toBeUndefined();
    const writes = sharedFakeFirestoreState.writes ?? 0;
    const response = await tap(body);
    expect(sharedFakeFirestoreState.writes).toBe(writes + 1);
    expect(response.body).toEqual({ ok: true, jobFacts: { perHour: "60_300", updatedAtIso: expect.any(String) } });
    const at = response.body.jobFacts.updatedAtIso;
    expect(job().site_question_saves).toEqual({ version: 1, at: { perHour: at } });
    expect(readSiteQuestionProgress(job())).toMatchObject({ estimate: [], confirmed: ["perHour"], lastSavedAtIso: at });
    await tap({ key: "elsewhere", code: "both" });
    await tap({ key: "elsewhereCount", code: "10" });
    await tap({ key: "elsewhere", code: "unsure" });
    await tap({ remove: "perHour" });
    expect(job().site_question_saves.at).toEqual({ elsewhere: expect.any(String) });
    expect(readSiteQuestionProgress(job())).toMatchObject({ unsure: ["elsewhere"], confirmed: [], saved: ["elsewhere"] });
  });

  it("records no progress for a job without posting authority, a withdrawn job or an internal test", async () => {
    const { readSiteQuestionProgress } = await import("../utils/siteQuestionProgress");
    const answer = { key: "hours", code: "one_shift" };
    await tap(answer);
    expect(job().site_question_saves).toBeUndefined();
    expect(readSiteQuestionProgress(job())).toBeNull();
    posted();
    job().internal_test = { label: "Test" };
    await tap(answer);
    expect(job().site_question_saves).toBeUndefined();
    expect(readSiteQuestionProgress(job())).toBeNull();
    delete job().internal_test;
    job().consent_revoked = true;
    expect((await tap(answer)).status).toBe(409);
    expect(job().site_question_saves).toBeUndefined();
    expect(readSiteQuestionProgress(job())).toBeNull();
  });

  it("saves one tap with updatedAtIso, and another tap changes it, leaving the job's other fields alone", async () => {
    const first = await tap({ key: "weight", code: "5_15kg" });
    expect(first.status).toBe(200);
    expect(first.body.jobFacts).toMatchObject({ weight: "5_15kg" });
    expect(Date.parse(job().job_facts.updatedAtIso)).not.toBeNaN();
    await tap({ key: "timing", code: "asap" });
    const changed = await tap({ key: "weight", code: "unsure" });
    expect(changed.body.jobFacts).toMatchObject({ weight: "unsure", timing: "asap" });
    expect(Object.keys(job().job_facts).sort()).toEqual(["timing", "updatedAtIso", "weight"]);
    expect(job().site).toEqual({ name: "Keep Me Site" });
    expect(readJobFacts(job())).toMatchObject({ weight: "unsure", timing: "asap" });
  });

  it("saves an exact measurement for a job-type question through the same owner route", async () => {
    expect((await tap({ key: "peakPerMinute", code: "26.5" })).status).toBe(200);
    expect((await tap({ key: "machineAccess", code: "automatic" })).status).toBe(200);
    expect((await tap({ key: "itemsPerCase", code: "3.5" })).status).toBe(400);
    expect((await tap({ key: "peakPerMinute", code: "26.5" }, film())).status).toBe(403);
    expect(readJobFacts(job())).toMatchObject({ peakPerMinute: "26.5", machineAccess: "automatic" });
  });

  it.each([
    ["an array", [{ key: "weight", code: "5_15kg" }], "job_facts_body_not_object"],
    ["an extra field", { key: "weight", code: "5_15kg", note: "it is heavy" }, "job_facts_unexpected_field"],
    ["free text as the answer", { key: "weight", code: "about 12 kilos" }, "job_facts_unknown_answer"],
    ["a typed number", { key: "weight", code: 12 }, "job_facts_unknown_answer"],
    ["another question's code", { key: "size", code: "5_15kg" }, "job_facts_unknown_answer"],
    ["an unknown question", { key: "colour", code: "unsure" }, "job_facts_unknown_question"],
    ["updatedAtIso as a question", { key: "updatedAtIso", code: "2026-01-01" }, "job_facts_unknown_question"],
    ["no answer", { key: "weight" }, "job_facts_unknown_answer"],
    ["a prototype key", { key: "__proto__", code: "unsure" }, "job_facts_unknown_question"],
  ])("refuses %s and writes nothing", async (_name, body, code) => {
    const result = await tap(body);
    expect(result.status).toBe(400);
    expect(result.body.code).toBe(code);
    expect(job().job_facts).toBeUndefined();
  });

  it("refuses a bare JSON string (the body parser refuses it before the route) and writes nothing", async () => {
    const response = await fetch(`${baseUrl}/api/job-facts/${owner()}`, { method: "POST", body: JSON.stringify("weight=5_15kg"),
      headers: { "content-type": "application/json", cookie: "csrf_token=jf", "x-csrf-token": "jf" } });
    expect(response.status).toBe(400);
    expect(job().job_facts).toBeUndefined();
  });

  it("refuses a colleague's film link, another kind of signed link, a tampered link and a missing CSRF token", async () => {
    expect((await tap({ key: "weight", code: "unsure" }, film())).status).toBe(403);
    expect((await tap({ key: "weight", code: "unsure" }, createRequestReviewToken("req-1"))).status).toBe(403);
    const [payload, signature] = owner().split(".");
    const forged = Buffer.from(Buffer.from(payload, "base64url").toString().replace("req-1", "req-2")).toString("base64url");
    expect((await tap({ key: "weight", code: "unsure" }, `${forged}.${signature}`)).status).toBe(403);
    expect((await tap({ key: "weight", code: "unsure" }, owner(), false)).status).toBe(403);
    expect(job().job_facts).toBeUndefined();
  });

  it("refuses after a withdrawal and writes nothing", async () => {
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(),
      request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: "2026-11-12T09:00:00.000Z" } } });
    const result = await tap({ key: "weight", code: "under_5kg" });
    expect(result.status).toBe(409);
    expect(job().job_facts).toBeUndefined();
  });

  it("refuses a job that does not exist", async () => {
    expect((await tap({ key: "weight", code: "under_5kg" }, owner("req-missing"))).status).toBe(404);
    expect(sharedFakeFirestoreState.docs.has("inboundRequests/req-missing")).toBe(false);
  });

  // Owner, 2026-12-02: an answer the brief read from the site's description shows as "We read"; the site changes or
  // removes it. Either way it is the site's own from then on: no longer marked as read, and a removed one keeps its words.
  it("changes or removes an answer read from the description, keeping the rest and the words removed", async () => {
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(), job_facts: { maxLoadedWeightKg: "30lb", pickupHandoff: "conveyor",
      hours: "one_shift", custom: { facing_one_way: 1 },
      fromDescription: { maxLoadedWeightKg: "each up to 30 lb", pickupHandoff: "from the end of conveyor 3" }, updatedAtIso: "2026-12-02T10:00:00.000Z" } });
    const changed = await tap({ key: "maxLoadedWeightKg", code: "35lb" });
    expect(changed.status).toBe(200);
    expect(changed.body.jobFacts).toMatchObject({ maxLoadedWeightKg: "35lb", fromDescription: { pickupHandoff: "from the end of conveyor 3" },
      custom: { facing_one_way: 1 } });
    expect(changed.body.jobFacts.fromDescription).not.toHaveProperty("maxLoadedWeightKg");
    const removed = await tap({ remove: "pickupHandoff" });
    expect(removed.status).toBe(200);
    expect(readJobFacts(job())).toEqual({ maxLoadedWeightKg: "35lb", hours: "one_shift", custom: { facing_one_way: 1 },
      removedFromDescription: { pickupHandoff: "from the end of conveyor 3" }, updatedAtIso: expect.any(String) });
    // A site's own answer can be taken off too; nothing is remembered for it.
    expect((await tap({ remove: "hours" })).status).toBe(200);
    expect(readJobFacts(job())).not.toHaveProperty("hours");
    expect(readJobFacts(job())?.removedFromDescription).toEqual({ pickupHandoff: "from the end of conveyor 3" });
    for (const body of [{ remove: "colour" }, { remove: "hours", key: "hours" }, { remove: ["hours"] }])
      expect((await tap(body)).status).toBe(400);
    expect((await tap({ remove: "maxLoadedWeightKg" }, film())).status).toBe(403);
  });
});

// Spec 2026-12-09, "Site facts": four more about the space where the work is, saved through the same route.
describe("the four about the space", () => {
  const SPACE = { floorSpace: "two_parking_spaces", power: "wall_outlet", network: "wifi_it", conditions: "hot_dusty_outdoor" } as const;

  it.each(Object.entries(SPACE))("saves %s with a listed code and with unsure", async (key, code) => {
    expect((await tap({ key, code })).status).toBe(200);
    expect(readJobFacts(job())).toMatchObject({ [key]: code });
    expect((await tap({ key, code: "unsure" })).status).toBe(200);
    expect(readJobFacts(job())).toMatchObject({ [key]: "unsure" });
  });

  it.each(Object.keys(SPACE))("refuses %s with an unlisted code, as any other, and writes nothing", async key => {
    for (const code of ["parking lot", "yes", "wifi_open_please"]) {
      const result = await tap({ key, code });
      expect(result.status).toBe(400);
      expect(result.body.code).toBe("job_facts_unknown_answer");
    }
    // Another of the four's code is not an answer to this one.
    expect((await tap({ key, code: key === "power" ? "wifi_open" : "none_near" })).status).toBe(400);
    expect(job().job_facts).toBeUndefined();
  });

  it("stay out of what the brief is written from, the public job page and the fit rule", async () => {
    const { KIND_JOB_FACT_KEYS, DESCRIPTION_READ_KEYS } = await import("../../client/src/lib/jobFacts");
    // The brief's catalog, input and digest are built from the kinds' catalog: unchanged by the four.
    expect(KIND_JOB_FACT_KEYS).toEqual(["weight", "size", "perHour", "hours", "timing", "peakPerMinute", "maxLoadedWeightKg",
      "palletPattern", "incomingLoads", "pickupHandoff", "packPresentation", "itemsPerCase", "machineAccess", "machineCycleSeconds",
      "inspectionTarget", "route", "routeObstacles", "variation", "areaChange"]);
    for (const key of Object.keys(SPACE)) expect(DESCRIPTION_READ_KEYS as readonly string[]).not.toContain(key);
    const { publicFactsOf } = await import("../utils/publicJobPages");
    expect(publicFactsOf({ job_facts: { ...SPACE, updatedAtIso: "2026-12-09T10:00:00.000Z" } })).toEqual([]);
    expect(publicFactsOf({ job_facts: { ...SPACE, hours: "one_shift", updatedAtIso: "2026-12-09T10:00:00.000Z" } }))
      .toEqual(publicFactsOf({ job_facts: { hours: "one_shift", updatedAtIso: "2026-12-09T10:00:00.000Z" } }));
    const { pilotOfferFit } = await import("../../client/src/lib/pilotOfferFit");
    const offer = { kinds: ["other"], limits: { maxKg: null, maxSide: null, minHours: "two_shifts", states: "all_us" }, terms: {} } as never;
    const fit = (facts: Record<string, string> | null) => pilotOfferFit(offer, { kind: null, taskFamily: "Other", facts, usState: null } as never, []);
    expect(fit({ hours: "one_shift", ...SPACE })).toEqual(fit({ hours: "one_shift" }));
    expect(fit({ ...SPACE })).toEqual(fit(null));
  });

  it("are read by an approved company in the site block, each once given; nothing for a job card or no answers", async () => {
    const { aboutTheSite } = await import("../utils/companyJobPage");
    const { SITE_IDENTITY_RULE } = await import("../../client/src/lib/companyJobPage");
    const { JOB_FACT_SHORT_LABELS } = await import("../../client/src/lib/jobFacts");
    expect(await aboutTheSite("req-1", { floorSpace: "parking_space", network: "unsure", conditions: "cold", siteKind: "lab",
      updatedAtIso: "2026-12-09T10:00:00.000Z" })).toEqual([SITE_IDENTITY_RULE,
      `${JOB_FACT_SHORT_LABELS.floorSpace}: About a parking space`, `${JOB_FACT_SHORT_LABELS.network}: Not sure`,
      `${JOB_FACT_SHORT_LABELS.conditions}: Chilled or frozen`]);
    expect(await aboutTheSite("req-1", null)).toEqual([SITE_IDENTITY_RULE]);
    expect(await aboutTheSite("req-1")).toEqual([SITE_IDENTITY_RULE]);
  });
});

// Hours a week and where else (design 2026-12-14): taps like the others; how many others only beside an answer that asks it.
describe("hours a week and where else", () => {
  it("saves hours a week and where else as closed choices, and a whole number for how many others", async () => {
    expect((await tap({ key: "hoursPerWeek", code: "20_to_40" })).status).toBe(200);
    expect((await tap({ key: "hoursPerWeek", code: "30" })).status).toBe(400);
    expect((await tap({ key: "elsewhere", code: "other_locations" })).status).toBe(200);
    expect((await tap({ key: "elsewhereCount", code: "2.5" })).status).toBe(400);
    const counted = await tap({ key: "elsewhereCount", code: "6" });
    expect(counted.status).toBe(200);
    expect(counted.body.jobFacts).toMatchObject({ hoursPerWeek: "20_to_40", elsewhere: "other_locations", elsewhereCount: "6" });
  });

  it("takes how many others off when where else changes to an answer that needs no count", async () => {
    await tap({ key: "elsewhere", code: "both" });
    await tap({ key: "elsewhereCount", code: "4" });
    await tap({ key: "elsewhere", code: "other_stations" });
    expect(job().job_facts.elsewhereCount).toBe("4");
    const changed = await tap({ key: "elsewhere", code: "only_here" });
    expect(changed.body.jobFacts.elsewhereCount).toBeUndefined();
    expect("elsewhereCount" in job().job_facts).toBe(false);
  });

  it("refuses how many others while where else asks for no count, and writes nothing", async () => {
    const refused = await tap({ key: "elsewhereCount", code: "3" });
    expect(refused).toMatchObject({ status: 400, body: { code: "job_facts_unknown_question" } });
    expect(job().job_facts).toBeUndefined();
    await tap({ key: "elsewhere", code: "unsure" });
    expect((await tap({ key: "elsewhereCount", code: "3" })).status).toBe(400);
    expect(job().job_facts.elsewhereCount).toBeUndefined();
  });

  it("stay out of the public job page", async () => {
    const { publicFactsOf } = await import("../utils/publicJobPages");
    expect(publicFactsOf({ job_facts: { hoursPerWeek: "over_80", elsewhere: "both", elsewhereCount: "9", updatedAtIso: "2026-12-14T10:00:00.000Z" } }))
      .toEqual([]);
  });
});

describe("parseJobFactTap and readJobFacts", () => {
  it("accept only the closed lists", () => {
    expect(parseJobFactTap({ key: "hours", code: "around_the_clock" })).toEqual({ ok: true, tap: { key: "hours", code: "around_the_clock" } });
    expect(parseJobFactTap(null)).toEqual({ ok: false, reason: "body_not_object" });
    expect(readJobFacts({ job_facts: { weight: "5_15kg", size: "<b>", extra: "x", updatedAtIso: "2026-11-12T00:00:00.000Z" } }))
      .toEqual({ weight: "5_15kg", updatedAtIso: "2026-11-12T00:00:00.000Z" });
    expect(readJobFacts({})).toBeNull();
  });

  // Stress test, 2026-11-24: a weight typed in pounds is stored as typed, never as a converted 19.958.
  it("takes the heaviest load in pounds as typed, and nothing else with a unit", () => {
    expect(parseJobFactTap({ key: "maxLoadedWeightKg", code: "44lb" })).toEqual({ ok: true, tap: { key: "maxLoadedWeightKg", code: "44lb" } });
    expect(parseJobFactTap({ key: "maxLoadedWeightKg", code: "44 lb" })).toEqual({ ok: false, reason: "unknown_answer" });
    expect(parseJobFactTap({ key: "peakPerMinute", code: "12lb" })).toEqual({ ok: false, reason: "unknown_answer" });
    expect(readJobFacts({ job_facts: { maxLoadedWeightKg: "44lb", updatedAtIso: "2026-11-24T00:00:00.000Z" } }))
      .toEqual({ maxLoadedWeightKg: "44lb", updatedAtIso: "2026-11-24T00:00:00.000Z" });
  });
});

// Owner, 2026-11-25: the site answers its job brief's own questions on its page (`client/src/lib/jobBrief.ts`).
describe("a tap on a question of the job's brief", () => {
  const SENTENCE = "Move the lamp from the round bedside table to the glass shelf on the wall.";
  const ROWS = [
    { id: "lamp_size", label: "Lamp size", evidence: "video_estimate", estimate_fields: ["object_largest_side_m"] },
    { id: "how_often_moved", label: "How often it is moved", evidence: "ask_site", question: "How often is the lamp moved?",
      choices: ["Once a day", "A few times a day", "Once a week or less"] },
    { id: "hours", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
  ];
  /** The version of the brief the site's page shows (`siteJobBriefPayload`), as the page sends it with each tap. */
  const shown = () => String((job() as any).job_brief.inputDigest).slice(0, 16);
  const STALE = "0000000000000000";
  async function withBrief() {
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(), walkthrough_job_estimates: { capture_id: "walkthrough-req-1",
      job_estimates: { job_kind: "pick_and_place", object: "bedside lamp", object_largest_side_m: 0.45 } } });
    sharedFakeFirestoreState.docs.set("siteTaskBriefs/req-1", { summary: SENTENCE });
    const { ensureJobBrief, resetJobBriefForTests, useJobBriefWriter } = await import("../utils/jobBrief");
    useJobBriefWriter(async () => ROWS);
    expect(await ensureJobBrief("req-1")).not.toBeNull();
    resetJobBriefForTests();
  }

  it("saves the index of the choice tapped, or unsure, beside the catalog answers, and a catalog tap keeps it", async () => {
    posted();
    await withBrief();
    const first = await tap({ custom: "how_often_moved", code: 1, version: shown() });
    expect(first.status).toBe(200);
    expect(first.body.jobFacts).toMatchObject({ custom: { how_often_moved: 1 } });
    expect((await tap({ key: "hours", code: "two_shifts" })).body.jobFacts).toMatchObject({ hours: "two_shifts", custom: { how_often_moved: 1 } });
    expect((await tap({ custom: "how_often_moved", code: "unsure", version: shown() })).body.jobFacts).toMatchObject({ hours: "two_shifts",
      custom: { how_often_moved: "unsure" } });
    expect(job().job_facts).toEqual({ hours: "two_shifts", custom: { how_often_moved: "unsure" }, updatedAtIso: expect.any(String) });
    expect(job().site_question_saves.at).toEqual({ hours: expect.any(String), custom: expect.any(String) });
    expect(job().site).toEqual({ name: "Keep Me Site" });
  });

  it("refuses a question the brief shown now does not ask, a choice it does not offer and any other shape, writing nothing", async () => {
    // No brief yet: no question of its own is asked.
    expect(await tap({ custom: "how_often_moved", code: 0, version: STALE })).toMatchObject({ status: 400, body: { code: "job_facts_unknown_question" } });
    await withBrief();
    const version = shown();
    for (const [body, code] of [
      [{ custom: "how_often_moved", code: 3, version }, "job_facts_unknown_answer"],
      [{ custom: "how_often_moved", code: "1", version }, "job_facts_unknown_answer"],
      [{ custom: "how_often_moved", code: "A few times a day", version }, "job_facts_unknown_answer"],
      [{ custom: "hours", code: 0, version }, "job_facts_unknown_question"],
      [{ custom: "lamp_size", code: 0, version }, "job_facts_unknown_question"],
      [{ custom: "How_Often", code: 0, version }, "job_facts_unknown_question"],
      [{ custom: "how_often_moved", code: 0, version, key: "hours" }, "job_facts_unexpected_field"],
      // Without the version of the brief the page showed, or with one in another shape.
      [{ custom: "how_often_moved", code: 0 }, "job_facts_unknown_question"],
      [{ custom: "how_often_moved", code: 0, version: "not-a-version" }, "job_facts_unknown_question"],
    ] as const) expect(await tap(body), JSON.stringify(body)).toMatchObject({ status: 400, body: { code } });
    // A changed sentence: the stored brief is no longer the one the site's page shows, so its question is not asked.
    sharedFakeFirestoreState.docs.set("siteTaskBriefs/req-1", { summary: "Move the lamp to the desk." });
    expect(await tap({ custom: "how_often_moved", code: 0, version })).toMatchObject({ status: 400, body: { code: "job_facts_unknown_question" } });
    expect(job().job_facts).toBeUndefined();
  });

  it("refuses after a withdrawal and writes nothing", async () => {
    await withBrief();
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(),
      request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: "2026-11-25T09:00:00.000Z" } } });
    expect((await tap({ custom: "how_often_moved", code: 0, version: STALE })).status).toBe(409);
    expect(job().job_facts).toBeUndefined();
  });

  // Codex review, 2026-11-25: a brief written again while the site's page was open may keep a row's id and move its
  // choices, so the same index would name another answer. A tap names the brief it was made on; another is refused.
  it("refuses a tap made on a brief that has since been written again, and records nothing the site did not choose", async () => {
    await withBrief();
    const before = shown();
    // The brief is written again (the reading changed), with the same question and its choices in another order.
    const { ensureJobBrief, resetJobBriefForTests, useJobBriefWriter } = await import("../utils/jobBrief");
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(), walkthrough_job_estimates: { capture_id: "walkthrough-req-1",
      job_estimates: { job_kind: "pick_and_place", object: "bedside lamp", object_largest_side_m: 0.5 } } });
    useJobBriefWriter(async () => ROWS.map(row => row.evidence === "ask_site" ? { ...row, choices: [...row.choices!].reverse() } : row));
    expect(await ensureJobBrief("req-1")).not.toBeNull();
    resetJobBriefForTests();
    expect(shown()).not.toBe(before);
    expect(await tap({ custom: "how_often_moved", code: 0, version: before }))
      .toMatchObject({ status: 409, body: { code: "job_facts_brief_changed" } });
    expect(job().job_facts).toBeUndefined();
    // On the brief shown now, the same tap is saved.
    expect((await tap({ custom: "how_often_moved", code: 0, version: shown() })).status).toBe(200);
  });
});

// Owner, 2026-11-30: the quick taps after posting wait a few seconds for the job's brief, reading its questions quickly.
describe("GET /api/job-facts/:token/questions", () => {
  async function questions(token = owner()) {
    const response = await fetch(`${baseUrl}/api/job-facts/${token}/questions`);
    return { status: response.status, body: await response.json() as Record<string, any> };
  }
  const SENTENCE = "Palletize the cartons from the packing line onto wooden pallets.";
  const ROWS = [
    { id: "heaviest_carton", label: "Heaviest carton", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
    { id: "facing_one_way", label: "Which way cartons face", evidence: "ask_site", question: "Do the cartons face one way?",
      choices: ["Yes", "No"], why: "Facing one way needs a robot that can find the label." },
    { id: "hours_a_day", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
  ];

  it("says a brief may land while one can be written, then gives its questions, and reads nothing for another link", async () => {
    sharedFakeFirestoreState.docs.set("siteTaskBriefs/req-1", { summary: SENTENCE });
    const { resetJobBriefForTests, useJobBriefWriter, ensureJobBrief } = await import("../utils/jobBrief");
    resetJobBriefForTests();
    // No model and no scripted writer: none can come, so the taps ask today's questions at once.
    expect(await questions()).toMatchObject({ status: 200, body: { ok: true, jobBrief: null, jobBriefPending: false } });
    let release: () => void = () => undefined;
    const held = new Promise<void>(resolve => { release = resolve; });
    useJobBriefWriter(async () => { await held; return { rows: ROWS, kind: "palletizing", object: "cartons" }; });
    expect(await questions()).toMatchObject({ status: 200, body: { ok: true, jobBrief: null, jobBriefPending: true } });
    release();
    await ensureJobBrief("req-1");
    const read = await questions();
    expect(read).toMatchObject({ status: 200, body: { ok: true, jobBriefPending: false, jobBrief: {
      reading: { kind: "palletizing", object: "cartons", others: [] },
      questions: [{ kind: "catalog", key: "maxLoadedWeightKg" }, { kind: "custom", id: "facing_one_way",
        why: "Facing one way needs a robot that can find the label." }, { kind: "catalog", key: "hours" }] } } });
    expect(JSON.stringify(read.body)).not.toMatch(/Keep Me Site/);
    expect((await questions(film())).status).toBe(403);
    resetJobBriefForTests();
  });
});

// The kinds of robot the site wants, from Job settings (owner, 2026-12-01; `client/src/lib/robotPreference.ts`).
describe("POST /api/job-facts/:token/robot-kinds", () => {
  async function save(body: unknown, token = owner(), csrf = true) {
    const response = await fetch(`${baseUrl}/api/job-facts/${token}/robot-kinds`, { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", ...(csrf ? { cookie: "csrf_token=jf", "x-csrf-token": "jf" } : {}) } });
    return { status: response.status, body: await response.json() };
  }

  it("stores the kinds in the form's order, each once, and an empty list goes back to any kind; nothing else changes", async () => {
    const saved = await save({ robotKinds: ["humanoid", "arm"] });
    expect(saved).toEqual({ status: 200, body: { ok: true, robotKinds: ["arm", "humanoid"] } });
    expect(job().robot_kinds_wanted).toEqual(["arm", "humanoid"]);
    expect(job().site).toEqual({ name: "Keep Me Site" });
    expect(await save({ robotKinds: [] })).toEqual({ status: 200, body: { ok: true, robotKinds: [] } });
    expect("robot_kinds_wanted" in job()).toBe(false);
  });

  it.each([
    ["a kind not in the list", { robotKinds: ["bipedal"] }],
    ["a kind twice", { robotKinds: ["arm", "arm"] }],
    ["a word, not a list", { robotKinds: "arm" }],
    ["no list", {}],
    ["an extra field", { robotKinds: ["arm"], note: "a wheeled one" }],
    ["an array body", [["arm"]]],
  ])("refuses %s and writes nothing", async (_case, body) => {
    await save({ robotKinds: ["cobot"] });
    const refused = await save(body);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ ok: false, code: "robot_kinds_invalid" });
    expect(job().robot_kinds_wanted).toEqual(["cobot"]);
  });

  it("takes only the owner link and a CSRF token, and refuses a withdrawn job", async () => {
    expect((await save({ robotKinds: ["arm"] }, film())).status).toBe(403);
    expect((await save({ robotKinds: ["arm"] }, owner(), false)).status).toBe(403);
    expect((await save({ robotKinds: ["arm"] }, owner("req-missing"))).status).toBe(404);
    expect(job().robot_kinds_wanted).toBeUndefined();
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(),
      request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: "2026-11-12T09:00:00.000Z" } } });
    expect((await save({ robotKinds: ["arm"] })).status).toBe(409);
    expect(job().robot_kinds_wanted).toBeUndefined();
  });
});

// What the site would be open to (design 2026-12-14; `client/src/lib/openTo.ts`): several answers, its own field and save.
describe("POST /api/job-facts/:token/open-to", () => {
  async function save(body: unknown, token = owner(), csrf = true) {
    const response = await fetch(`${baseUrl}/api/job-facts/${token}/open-to`, { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", ...(csrf ? { cookie: "csrf_token=jf", "x-csrf-token": "jf" } : {}) } });
    return { status: response.status, body: await response.json() };
  }

  it("stores the answers in the form's order, each once, and an empty list takes the answer off; nothing else changes", async () => {
    posted();
    expect(await save({ openTo: ["site_visit", "conversation"] })).toEqual({ status: 200, body: { ok: true, openTo: ["conversation", "site_visit"] } });
    expect(job().open_to).toEqual(["conversation", "site_visit"]);
    expect(job().site_question_saves.at).toEqual({ openTo: expect.any(String) });
    expect(job().site).toEqual({ name: "Keep Me Site" });
    expect(job().job_facts).toBeUndefined();
    expect(await save({ openTo: [] })).toEqual({ status: 200, body: { ok: true, openTo: [] } });
    expect("open_to" in job()).toBe(false);
    expect(job().site_question_saves.at).toEqual({});
  });

  it.each([
    ["an answer not in the list", { openTo: ["a phone call"] }],
    ["an answer twice", { openTo: ["trial", "trial"] }],
    ["just exploring beside another", { openTo: ["exploring", "trial"] }],
    ["a word, not a list", { openTo: "trial" }],
    ["no list", {}],
    ["an extra field", { openTo: ["trial"], note: "next month" }],
    ["an array body", [["trial"]]],
  ])("refuses %s and writes nothing", async (_case, body) => {
    await save({ openTo: ["demonstration"] });
    const refused = await save(body);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ ok: false, code: "open_to_invalid" });
    expect(job().open_to).toEqual(["demonstration"]);
  });

  it("takes only the owner link and a CSRF token, and refuses a withdrawn job", async () => {
    expect((await save({ openTo: ["trial"] }, film())).status).toBe(403);
    expect((await save({ openTo: ["trial"] }, owner(), false)).status).toBe(403);
    expect((await save({ openTo: ["trial"] }, owner("req-missing"))).status).toBe(404);
    expect(job().open_to).toBeUndefined();
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(),
      request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: "2026-11-12T09:00:00.000Z" } } });
    expect((await save({ openTo: ["trial"] })).status).toBe(409);
    expect(job().open_to).toBeUndefined();
  });

  it("stays out of the public job page", async () => {
    const { publicFactsOf } = await import("../utils/publicJobPages");
    expect(publicFactsOf({ open_to: ["trial"], job_facts: { updatedAtIso: "2026-12-14T10:00:00.000Z" } })).toEqual([]);
  });
});

// The job's dates, from Job settings (owner, 2026-12-08; `client/src/lib/jobDates.ts`).
describe("POST /api/job-facts/:token/dates", () => {
  async function save(body: unknown, token = owner(), csrf = true) {
    const response = await fetch(`${baseUrl}/api/job-facts/${token}/dates`, { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", ...(csrf ? { cookie: "csrf_token=jf", "x-csrf-token": "jf" } : {}) } });
    return { status: response.status, body: await response.json() };
  }

  it("stores a start and an end date as ISO dates, leaving the job's other fields alone", async () => {
    const saved = await save({ start: "2027-01-05", end: "2027-02-02" });
    expect(saved).toEqual({ status: 200, body: { ok: true, dates: { start: "2027-01-05", end: "2027-02-02" } } });
    expect(job().job_start_date).toBe("2027-01-05");
    expect(job().job_end_date).toBe("2027-02-02");
    expect(job().site).toEqual({ name: "Keep Me Site" });
  });

  it("takes a date off with an empty value, and both off with none", async () => {
    await save({ start: "2027-01-05", end: "2027-02-02" });
    expect(await save({ start: "2027-01-05", end: "" })).toEqual({ status: 200, body: { ok: true, dates: { start: "2027-01-05", end: null } } });
    expect(job().job_start_date).toBe("2027-01-05");
    expect("job_end_date" in job()).toBe(false);
    expect(await save({})).toEqual({ status: 200, body: { ok: true, dates: { start: null, end: null } } });
    expect("job_start_date" in job()).toBe(false);
  });

  it.each([
    ["a date that is not ISO", { start: "5 Jan 2027" }],
    ["a date that does not exist", { start: "2027-02-30" }],
    ["an end before the start", { start: "2027-02-02", end: "2027-01-05" }],
    ["an extra field", { start: "2027-01-05", budget: "10k" }],
    ["a number", { start: 20270105 }],
    ["an array body", [["2027-01-05"]]],
  ])("refuses %s and writes nothing", async (_case, body) => {
    await save({ start: "2027-03-01", end: "2027-04-01" });
    const refused = await save(body);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ ok: false, code: "job_dates_invalid" });
    expect(job().job_start_date).toBe("2027-03-01");
    expect(job().job_end_date).toBe("2027-04-01");
  });

  it("takes only the owner link and a CSRF token, and refuses a withdrawn job", async () => {
    expect((await save({ start: "2027-01-05" }, film())).status).toBe(403);
    expect((await save({ start: "2027-01-05" }, owner(), false)).status).toBe(403);
    expect((await save({ start: "2027-01-05" }, owner("req-missing"))).status).toBe(404);
    expect(job().job_start_date).toBeUndefined();
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...job(),
      request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: "2026-11-12T09:00:00.000Z" } } });
    expect((await save({ start: "2027-01-05" })).status).toBe(409);
    expect(job().job_start_date).toBeUndefined();
  });
});
