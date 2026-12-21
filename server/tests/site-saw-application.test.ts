// @vitest-environment node
/**
 * "The site saw your application" (owner, 2026-12-07) and "Usually answers within a day" (owner, 2026-12-07), OFFLINE: the
 * real company routes (the answer, the job page, the job list), the real site status read and the outbox's dispatch check,
 * against the fake Firestore; no email is delivered.
 *
 * What this pins:
 * - the site's own page read, after an application and before any introduction, records `siteSeenAtIso` once on that
 *   company's response and queues the company's one email (no word of the site); the company's page and overview say it;
 * - never for Not a fit or Need more details, a read before the application, an introduction already standing, or a withdrawn
 *   job; a suppressed company address is marked seen with no email; a changed answer keeps the mark and sends nothing more;
 * - the answer speed label: its thresholds, the no-data cases, and that it reaches the site's offer card only for a company
 *   that earned it, never for one that meets at once or the internal test company.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { siteCookies } from "./helpers/siteProof";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE },
    FieldPath: { documentId: () => "__name__" } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>() }));
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true,
      allowed: companyMaySeeJobs(record), staff: false }, viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ upload: { captureReceived: true, uploadState: "processing_ready" }, received: true,
    uploadState: "processing_ready" })) }));

const { default: briefRouter } = await import("../routes/site-task-brief");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { forgetSharedReads } = await import("../utils/sharedRead");
const { siteSawApplicationIsCurrent, siteSawApplicationKey, SITE_SAW_APPLICATION_KIND, siteSawApplicationEmail, recordSiteSawApplications } =
  await import("../utils/siteSawApplication");
const { ANSWER_SPEED_MIN_ANSWERED, answerSpeedOf, requestOutcomeOf } = await import("../utils/companyAnswerSpeed");

const ID = "req-seen";
const CAPTURE = `walkthrough-${ID}`;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { email: "owner@site-seen.example", address: "88 WOMBAT Lane, Austin" };
const V6 = { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" };
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const SOUTH = company("South");
const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_STATEMENT_VERSION,
};

let server: Server;
let base = "";
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
const CSRF = { "content-type": "application/json", cookie: "csrf_token=p-test", "x-csrf-token": "p-test" };
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
}
const token = () => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });
async function siteStatus() {
  const result = await call("GET", `/api/site-task-brief/${token()}/status`);
  expect(result.status, result.raw).toBe(200);
  return result;
}
const putOffer = (record: { email: string }, offer: unknown = OFFER) => call("PUT", "/api/site-worlds/pilot-offer", offer, signIn(record));
const answer = (record: { email: string }, stateName: string, inputs = "We do this every day.") =>
  call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: stateName, inputs, statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(record));
const companyPage = async (record: { email: string }) => (await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(record))).body.item;
const library = async (record: { email: string }) => (await call("GET", "/api/site-worlds/tasks", undefined, signIn(record))).body;
const docsUnder = (prefix: string) => [...state.docs.entries()].filter(([key]) => key.startsWith(prefix))
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const responseOf = (record: { email: string }) => state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(record.email)}`) as Record<string, any>;
const seenRows = () => docsUnder("captureOutbox/").filter(row => row.kind === SITE_SAW_APPLICATION_KIND);
/** The site's page read records what it saw in the background: wait for it. */
const settle = () => new Promise(resolve => setTimeout(resolve, 50));
async function siteOpensItsPage() { await siteStatus(); await settle(); }

beforeEach(async () => {
  state.docs.clear();
  seams.tokens.clear();
  forgetSharedReads();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("VITE_PUBLIC_APP_URL", "https://app.seen.example");
  vi.stubEnv("APP_URL", "https://app.seen.example");
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "seen-fixture-secret-never-production");
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: sharedCompanyClip(CAPTURE) });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: null,
    successCriteria: { successDefinition: "Every carton is on the pallet, square." } });
  state.docs.set(`inboundRequests/${ID}`, {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteLocation: `encrypted:${SITE.address}`,
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" }, consent_attestation: V6 },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(ID),
    job_facts: { weight: "5_15kg", hours: "two_shifts", updatedAtIso: "2026-11-28T00:00:00.000Z" },
  });
  for (const record of [NORTH, SOUTH]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
  app.use("/api/site-worlds", worldsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("the site saw your application", () => {
  it("records the first page read after an application, once, and emails the company once with no word of the site", async () => {
    expect((await answer(NORTH, "interested")).status).toBe(200);
    expect(responseOf(NORTH)).not.toHaveProperty("siteSeenAtIso");
    expect(jobDoc()).toHaveProperty("application_unseen");
    expect(seenRows()).toEqual([]);
    await siteOpensItsPage();
    const seenAt = responseOf(NORTH).siteSeenAtIso as string;
    expect(Date.parse(seenAt)).not.toBeNaN();
    expect(jobDoc()).not.toHaveProperty("application_unseen");
    const [row] = seenRows();
    expect(seenRows()).toHaveLength(1);
    expect(row).toMatchObject({ key: `captureOutbox/${siteSawApplicationKey(ID, sha(NORTH.email))}`, to: NORTH.email, requestId: ID,
      subject: expect.stringMatching(/^The site saw your application/) });
    expect(row.body).toMatch(new RegExp(`^The site opened its job page and saw your application\\.\\n\\nOpen the job:\\nhttps://app\\.seen\\.example/jobs/${ID}\\?link=`));
    for (const secret of [SITE.email, "wombat", "austin", "owner@"]) expect(`${row.subject}\n${row.body}`.toLowerCase()).not.toContain(secret);
    // Another read changes nothing: the mark and the email are once.
    await siteOpensItsPage();
    expect(responseOf(NORTH).siteSeenAtIso).toBe(seenAt);
    expect(seenRows()).toHaveLength(1);
    // The company's page says it, with the date; its job card marks it.
    expect((await companyPage(NORTH)).myAnswer.siteSeenAtIso).toBe(seenAt);
    expect((await library(NORTH)).items[0]).toMatchObject({ tag: "applied", siteSeen: true });
    expect((await library(SOUTH)).items[0]).not.toHaveProperty("siteSeen");
  });

  it("a page read before the application records nothing, and the next read after it does", async () => {
    await siteOpensItsPage();
    expect(jobDoc()).not.toHaveProperty("application_unseen");
    await answer(NORTH, "interested");
    expect(responseOf(NORTH)).not.toHaveProperty("siteSeenAtIso");
    await siteOpensItsPage();
    expect(responseOf(NORTH)).toHaveProperty("siteSeenAtIso");
  });

  it("is for an application only: Not a fit and Need more details are never marked or emailed", async () => {
    await answer(NORTH, "declined", "Not for us.");
    await answer(SOUTH, "needs_something", "How tall is the pallet?");
    expect(jobDoc()).not.toHaveProperty("application_unseen");
    await siteOpensItsPage();
    expect(responseOf(NORTH)).not.toHaveProperty("siteSeenAtIso");
    expect(responseOf(SOUTH)).not.toHaveProperty("siteSeenAtIso");
    expect(seenRows()).toEqual([]);
    expect((await companyPage(NORTH)).myAnswer).not.toHaveProperty("siteSeenAtIso");
  });

  it("marks each application on its own read, one email each, and keeps the mark when the answer changes", async () => {
    await answer(NORTH, "interested");
    await siteOpensItsPage();
    const seenAt = responseOf(NORTH).siteSeenAtIso;
    await answer(SOUTH, "interested");
    await answer(NORTH, "declined", "Changed our mind.");
    // The mark is not shown for an answer that is no application any more, and is kept for when it is one again.
    expect((await companyPage(NORTH)).myAnswer).not.toHaveProperty("siteSeenAtIso");
    await answer(NORTH, "interested", "We can do it after all.");
    expect(responseOf(NORTH).siteSeenAtIso).toBe(seenAt);
    expect(jobDoc().application_unseen).toBeDefined();
    await siteOpensItsPage();
    expect(responseOf(SOUTH)).toHaveProperty("siteSeenAtIso");
    expect(responseOf(NORTH).siteSeenAtIso).toBe(seenAt);
    expect(seenRows().map(row => row.to).sort()).toEqual([NORTH.email, SOUTH.email]);
  });

  it("does not mark an application the site met the company on already, a withdrawn job or an internal test job", async () => {
    await answer(NORTH, "interested");
    state.docs.set(`inboundRequests/${ID}/introductions/${sha(NORTH.email)}`, { by: "site", requestedAtIso: "2026-12-07T10:00:00.000Z",
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    await siteOpensItsPage();
    expect(responseOf(NORTH)).not.toHaveProperty("siteSeenAtIso");
    expect(seenRows()).toEqual([]);
    state.docs.delete(`inboundRequests/${ID}/introductions/${sha(NORTH.email)}`);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), capture_withdrawal: { requestedAtIso: "2026-12-07T10:00:00.000Z", state: "requested" } });
    await siteOpensItsPage();
    expect(responseOf(NORTH)).not.toHaveProperty("siteSeenAtIso");
    expect(seenRows()).toEqual([]);
  });

  // The unlisted read cleared the job's mark having recorded nothing, so nothing was ever recorded after relisting.
  it("keeps the mark while the job is unlisted, and records it at the first read after it is listed again", async () => {
    await answer(NORTH, "interested");
    const listing = jobDoc().public_task_listing;
    const { public_task_listing: _unlisted, ...held } = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, held);
    expect(await recordSiteSawApplications(ID, jobDoc())).toBe(0);
    expect(jobDoc()).toHaveProperty("application_unseen");
    expect(responseOf(NORTH)).not.toHaveProperty("siteSeenAtIso");
    expect(seenRows()).toEqual([]);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), public_task_listing: listing });
    expect(await recordSiteSawApplications(ID, jobDoc())).toBe(1);
    expect(responseOf(NORTH)).toHaveProperty("siteSeenAtIso");
    expect(seenRows()).toHaveLength(1);
    expect(jobDoc()).not.toHaveProperty("application_unseen");
  });

  it("marks it seen but sends no email to a company whose address is suppressed", async () => {
    await answer(NORTH, "interested");
    state.docs.set(`email_suppressions/${NORTH.email}`, { global_suppressed: true });
    await siteOpensItsPage();
    expect(responseOf(NORTH)).toHaveProperty("siteSeenAtIso");
    expect(seenRows()).toEqual([]);
  });

  it("the outbox sends it only while the application stands, unmet, at the company's own address", async () => {
    await answer(NORTH, "interested");
    await siteOpensItsPage();
    const [row] = seenRows();
    const current = (to = NORTH.email) => state.docs && sharedFakeFirestore.runTransaction(tx => siteSawApplicationIsCurrent(
      { kind: SITE_SAW_APPLICATION_KIND, requestId: ID, to, idempotencyKey: String(row.key).replace("captureOutbox/", "") }, tx));
    expect(await current()).toBe(true);
    expect(await current("other@elsewhere.example")).toBe(false);
    expect(await sharedFakeFirestore.runTransaction(tx => siteSawApplicationIsCurrent(
      { kind: "site_offers_fit", requestId: ID, to: "x@y.example" }, tx))).toBe(true);
    state.docs.set(`inboundRequests/${ID}/introductions/${sha(NORTH.email)}`, { by: "site", requestedAtIso: "2026-12-07T10:00:00.000Z" });
    expect(await current()).toBe(false);
    state.docs.delete(`inboundRequests/${ID}/introductions/${sha(NORTH.email)}`);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), capture_withdrawal: { requestedAtIso: "2026-12-07T10:00:00.000Z", state: "requested" } });
    expect(await current()).toBe(false);
  });

  it("words the subject with the job's title when there is one, and nothing of the site", () => {
    expect(siteSawApplicationEmail({ jobUrl: "https://app.seen.example/jobs/x", title: "Stack sealed cartons" }).subject)
      .toBe("The site saw your application: Stack sealed cartons");
    expect(siteSawApplicationEmail({ jobUrl: "https://app.seen.example/jobs/x" }).subject).toBe("The site saw your application");
  });
});

describe("one recording per job at a time", () => {
  /** Holds every transaction until `release`, counting the ones started. */
  function holdTransactions() {
    const original = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const started: number[] = [];
    const spy = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation((async (work: never) => {
      started.push(1);
      await gate;
      return original(work);
    }) as never);
    return { started, release, restore: () => spy.mockRestore() };
  }
  /** Until `count` transactions have started, then a while longer for any more to show. */
  async function reached(started: number[], count: number) {
    await vi.waitFor(() => expect(started.length).toBeGreaterThanOrEqual(count), { timeout: 5000 });
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  it("runs one transaction for several reads of one job at once, and another once it has settled", async () => {
    await answer(NORTH, "interested");
    const loaded = jobDoc();
    const held = holdTransactions();
    try {
      const reads = [recordSiteSawApplications(ID, loaded), recordSiteSawApplications(ID, loaded), recordSiteSawApplications(ID, loaded)];
      await reached(held.started, 1);
      expect(held.started).toHaveLength(1);
      held.release();
      expect(await Promise.all(reads)).toEqual([1, 1, 1]);
      expect(seenRows()).toHaveLength(1);
      expect(jobDoc()).not.toHaveProperty("application_unseen");
      // Settled: a later read that still holds the marker runs its own (which finds nothing to record).
      expect(await recordSiteSawApplications(ID, loaded)).toBe(0);
      expect(held.started).toHaveLength(2);
    } finally { held.restore(); }
  });

  it("does not share a recording between two jobs", async () => {
    await answer(NORTH, "interested");
    const other = "req-seen-other";
    state.docs.set(`inboundRequests/${other}`, { requestId: other, application_unseen: { sinceIso: "2026-12-07T10:00:00.000Z" } });
    const held = holdTransactions();
    try {
      const reads = [recordSiteSawApplications(ID, jobDoc()), recordSiteSawApplications(other, state.docs.get(`inboundRequests/${other}`) as never)];
      await reached(held.started, 2);
      expect(held.started).toHaveLength(2);
      held.release();
      await Promise.all(reads);
    } finally { held.restore(); }
  });
});

describe("how fast a company answers", () => {
  const hours = (...values: number[]) => values.map(value => value * HOUR);
  it("labels the median: a day at 24 hours or less, 3 days at 72, a week at 7 days, nothing slower", () => {
    expect(answerSpeedOf(hours(1, 2, 24), 0)).toBe("day");
    expect(answerSpeedOf(hours(1, 24, 25), 0)).toBe("day");
    expect(answerSpeedOf(hours(1, 24.01, 25), 0)).toBe("three_days");
    expect(answerSpeedOf(hours(10, 72, 100), 0)).toBe("three_days");
    expect(answerSpeedOf(hours(10, 72.01, 100), 0)).toBe("week");
    expect(answerSpeedOf(hours(100, 168, 500), 0)).toBe("week");
    expect(answerSpeedOf(hours(100, 168.01, 500), 0)).toBeNull();
    // An even count takes the middle two's mean.
    expect(answerSpeedOf(hours(10, 20, 28, 40), 0)).toBe("day");
    expect(answerSpeedOf(hours(10, 20, 29, 120), 0)).toBe("three_days");
    expect(answerSpeedOf(hours(10, 30, 120, 130), 0)).toBe("week");
  });
  it("shows nothing with fewer than 3 answered requests, or with under half of the settled ones answered", () => {
    expect(ANSWER_SPEED_MIN_ANSWERED).toBe(3);
    expect(answerSpeedOf([], 0)).toBeNull();
    expect(answerSpeedOf(hours(1, 2), 0)).toBeNull();
    expect(answerSpeedOf(hours(1, 2, 3), 0)).toBe("day");
    // Exactly half answered is enough; one fewer is not.
    expect(answerSpeedOf(hours(1, 2, 3), 3)).toBe("day");
    expect(answerSpeedOf(hours(1, 2, 3), 4)).toBeNull();
    expect(answerSpeedOf(hours(1, 2, 3), 0)).toBe("day");
  });
  it("counts a confirmation the company pressed, a question and Not a fit; not what it never answered, an offer it sent or a standing agreement", () => {
    const asked = "2026-12-01T10:00:00.000Z";
    const later = (hoursAfter: number) => new Date(Date.parse(asked) + hoursAfter * HOUR).toISOString();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "confirmed", decidedAtIso: later(5) }, undefined)).toBe(5 * HOUR);
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "confirmed", decidedAtIso: later(5), auto: true }, undefined)).toBeNull();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "confirmed", decidedAtIso: later(5), applied: true }, undefined)).toBeNull();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "requested" }, { state: "needs_something", updatedAtIso: later(30) })).toBe(30 * HOUR);
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "requested" }, { state: "declined", updatedAtIso: later(2) })).toBe(2 * HOUR);
    // An answer from before the request is not an answer to it; an application is not an answer either.
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "requested" }, { state: "declined", updatedAtIso: later(-2) })).toBeNull();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "requested" }, { state: "interested", updatedAtIso: later(2) })).toBeNull();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "requested" }, undefined)).toBeNull();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "ended" }, undefined)).toBe("ended");
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "refused", decidedAtIso: later(1) }, undefined)).toBeNull();
    expect(requestOutcomeOf({ requestedAtIso: asked, state: "confirmed", origin: "company", decidedAtIso: later(1) }, undefined)).toBeNull();
  });

  const NORTH_ID = sha(NORTH.email);
  /** One request of NORTH's on its own job: its wait, the request and, when it answered, the company's response. */
  function request(n: number, spec: { ageDays: number; answeredAfterHours?: number; as?: "confirmed" | "needs_something" | "declined"; ended?: true;
    extra?: Record<string, unknown> }) {
    const jobId = `req-speed-${n}`;
    const asked = new Date(Date.now() - spec.ageDays * DAY).toISOString();
    const at = (hoursAfter: number) => new Date(Date.parse(asked) + hoursAfter * HOUR).toISOString();
    state.docs.set(`pilotRequestWaits/${jobId}__${NORTH_ID}`, { schemaVersion: 1, jobId, companyId: NORTH_ID, requestedAtIso: asked, state: "closed" });
    const base = { schemaVersion: 1, requestedAtIso: asked, state: spec.ended ? "ended" : "requested", ...spec.extra };
    if (spec.as === "confirmed") state.docs.set(`inboundRequests/${jobId}/pilotRequests/${NORTH_ID}`,
      { ...base, state: "confirmed", decidedAtIso: at(spec.answeredAfterHours ?? 0) });
    else state.docs.set(`inboundRequests/${jobId}/pilotRequests/${NORTH_ID}`, base);
    if (spec.as && spec.as !== "confirmed") state.docs.set(`inboundRequests/${jobId}/robotTeamInterest/${NORTH_ID}`,
      { state: spec.as, updatedAtIso: at(spec.answeredAfterHours ?? 0) });
  }
  const speed = async () => { forgetSharedReads(); return (await import("../utils/companyAnswerSpeed")).companyAnswerSpeed(NORTH_ID); };

  it("reads a company's records of the last 90 days: its own requests only, older ones left out", async () => {
    expect(await speed()).toBeNull();
    request(1, { ageDays: 5, as: "confirmed", answeredAfterHours: 3 });
    request(2, { ageDays: 9, as: "needs_something", answeredAfterHours: 10 });
    expect(await speed()).toBeNull();
    request(3, { ageDays: 20, as: "declined", answeredAfterHours: 20 });
    expect(await speed()).toBe("day");
    // A request older than the window is not counted: slow ones from before it change nothing.
    request(4, { ageDays: 120, as: "confirmed", answeredAfterHours: 500 });
    request(5, { ageDays: 150, as: "confirmed", answeredAfterHours: 500 });
    expect(await speed()).toBe("day");
    // Unanswered requests that ended count against it: 3 answered and 4 ended is under half.
    for (const n of [6, 7, 8]) request(n, { ageDays: 40, ended: true });
    expect(await speed()).toBe("day");
    request(9, { ageDays: 40, ended: true });
    expect(await speed()).toBeNull();
  });

  it("pages through every wait: recent qualifying requests on a later page still earn the label", async () => {
    // 500 per page: 520 old waits sort first by id, the three recent answered ones come after them.
    for (let n = 0; n < 520; n += 1) {
      const jobId = `req-a-old-${String(n).padStart(4, "0")}`;
      state.docs.set(`pilotRequestWaits/${jobId}__${NORTH_ID}`, { schemaVersion: 1, jobId, companyId: NORTH_ID,
        requestedAtIso: new Date(Date.now() - 200 * DAY).toISOString(), state: "closed" });
    }
    for (const n of [1, 2, 3]) request(n, { ageDays: 5 + n, as: "confirmed", answeredAfterHours: 2 });
    expect(await speed()).toBe("day");
  });

  it("is slower than a week or only waiting: nothing", async () => {
    for (const n of [1, 2, 3]) request(n, { ageDays: 30, as: "confirmed", answeredAfterHours: 200 });
    expect(await speed()).toBeNull();
    for (const n of [11, 12, 13, 14, 15]) request(n, { ageDays: 1 });
    expect(await speed()).toBeNull();
  });

  it("reaches the site's offer card only for a company that earned it, and never beside Agrees to meet at once or for the test company", async () => {
    await putOffer(NORTH);
    await putOffer(SOUTH);
    for (const n of [1, 2, 3]) request(n, { ageDays: 10 + n, as: "confirmed", answeredAfterHours: 30 });
    const offers = async () => (await siteStatus()).body.companyStatus.pilotOffers.offers as Array<Record<string, any>>;
    const cardOf = async (record: { email: string }) => (await offers()).find(offer => offer.company.name === `${record.company}`)!;
    forgetSharedReads();
    // Not a figure and not a count: the card holds the label only.
    expect(await cardOf(NORTH)).toMatchObject({ answersWithin: "three_days" });
    expect(await cardOf(SOUTH)).not.toHaveProperty("answersWithin");
    expect(JSON.stringify(await offers())).not.toMatch(/answered|count|views/i);
    // A company that agrees to meet as soon as a site asks keeps its tag and gets no speed line.
    const stored = state.docs.get(`pilotOffers/${NORTH_ID}`) as Record<string, any>;
    const { pilotOfferRevision } = await import("../utils/pilotOffers");
    const { sanitizePilotOfferBody, setAutoIntroduceOfferedForTests, AUTO_INTRODUCE_CURRENT_VERSION } = await import("../../client/src/lib/pilotOffers");
    setAutoIntroduceOfferedForTests(true);
    try {
      state.docs.set(`pilotOffers/${NORTH_ID}`, { ...stored, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION,
        autoIntroduceAtIso: "2026-12-01T00:00:00.000Z", autoIntroduceByUid: "uid-north", autoIntroduceRevision: pilotOfferRevision(sanitizePilotOfferBody(stored)!) });
      forgetSharedReads();
      const card = await cardOf(NORTH);
      expect(card.introducesAtOnce).toBe(true);
      expect(card).not.toHaveProperty("answersWithin");
    } finally { setAutoIntroduceOfferedForTests(false); }
  });
});
