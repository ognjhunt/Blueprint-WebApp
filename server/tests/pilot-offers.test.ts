// @vitest-environment node
/**
 * Pilot offers (owner, 2026-11-28), OFFLINE: the real company routes (the offer, the job page, Confirm, the answer), the
 * real site routes (the status read, "Request this pilot", Accept) and the outbox's dispatch check, against the fake
 * Firestore; no email is delivered.
 *
 * What this pins:
 * - only an approved deployment company under the current Terms saves an offer, a malformed offer is refused by name,
 *   and a paused offer is never shown to a site;
 * - a site sees an offer that fits on paper with the company's name, website and terms, an opaque `offerRef` and nothing
 *   else of the company (no id, no contact details);
 * - the site's press works from the owner link only, is refused on a withdrawn job, records the introduction sentence's
 *   version, and a second press changes nothing;
 * - the company's Confirm is an Apply recorded under the response line, then the introduction, made once with one
 *   billable event; a refused introduction leaves an ordinary application the site can accept;
 * - the company's email carries no figure and the one-use job link, and its dispatch check cancels it once the request is
 *   gone or the job is not listed;
 * - the pilot sheet appears only once the introduction is made, with the site's own words and the terms as of the request.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { siteCookies } from "./helpers/siteProof";
import { shownOfferRevision } from "./helpers/pilotPress";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION, INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { COMPANY_RESPONSE_STATEMENT_2026_11_25_1_VERSION, COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { AUTO_INTRODUCE_CURRENT_VERSION, AUTO_INTRODUCE_LABEL_VERSION, AUTO_MEET_LABEL_VERSION, PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_VERSION,
  setAutoIntroduceOfferedForTests } from "../../client/src/lib/pilotOffers";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>(),
  /** Run once, right after the next answer is recorded: a press that lands while another is under way. */
  afterAnswer: null as null | (() => Promise<void>),
  /** Run once, at the next read of the job's listing: a write by another press that commits while this one is recorded. */
  atListingRead: null as null | (() => void) }));
// The real listing rule; the test may land another press's committed writes at its next read, as a transaction that
// Firestore retries after another one committed would see them.
vi.mock("../utils/teamJobAccess", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/teamJobAccess")>();
  return { ...actual, loadCompanyJobAccess: vi.fn(async (...args: Parameters<typeof actual.loadCompanyJobAccess>) => {
    const step = seams.atListingRead;
    seams.atListingRead = null;
    step?.();
    return actual.loadCompanyJobAccess(...args);
  }) };
});
// The real `recordCompanyAnswer`; the test may run one step right after it, as another press landing meanwhile would.
vi.mock("../utils/companyAnswer", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/companyAnswer")>();
  return { ...actual, recordCompanyAnswer: vi.fn(async (input: Parameters<typeof actual.recordCompanyAnswer>[0]) => {
    const outcome = await actual.recordCompanyAnswer(input);
    const step = seams.afterAnswer;
    seams.afterAnswer = null;
    if (step) await step();
    return outcome;
  }) };
});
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
const { createCaptureUploadToken, verifyCaptureUploadToken } = await import("../utils/captureUploadToken");
const { payloadPriceFindings, priceFindings } = await import("../../scripts/qa/price-statements");
const { PILOT_CONFIRM_SITE_MUST_ASK_AGAIN, pilotRequestEmailIsCurrent, pilotRequestEmailKey } = await import("../utils/pilotOffers");
const { companyStateOf } = await import("../utils/companyJobPage");
const { savedWalkthrough } = await import("../utils/siteWalkthrough");

const ID = "req-pilot";
const CAPTURE = `walkthrough-${ID}`;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { email: "owner@site-pilot.example", address: "77 QUOKKA Lane, Austin" };
const V6 = { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" };

function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const SOUTH = company("South");
const PENDING = company("Pending", { status: "applied" });
const NO_TERMS = company("Oldterms", { termsAcceptance: null, termsAcceptedByUid: null });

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
const putOffer = (record: { email: string }, offer: unknown = OFFER) => call("PUT", "/api/site-worlds/pilot-offer", offer, signIn(record));
const token = (scope: "owner" | "film" = "owner") => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope });
async function siteStatus() {
  const result = await call("GET", `/api/site-task-brief/${token()}/status`);
  expect(result.status, result.raw).toBe(200);
  return result;
}
const sitePilot = async () => (await siteStatus()).body.companyStatus?.pilotOffers as { offers: Array<Record<string, any>>; introductionStatementVersion: string } | undefined;
/** The site's own browser, which opened a link we emailed for the job (`siteProof.ts`): its presses carry the proof. */
const siteBrowser = async () => ({ cookie: await siteCookies(CSRF.cookie, ID, SITE.email) });
async function requestPilot(offerRef: string, options: { scope?: "owner" | "film"; statementVersion?: string } = {}) {
  // With the revision of the offer as the page shows it now (`shownOfferRevision`).
  const offerRevision = await shownOfferRevision(state.docs, ID, offerRef);
  return call("POST", `/api/site-task-brief/${token(options.scope)}/pilot-requests`, { offerRef,
    statementVersion: options.statementVersion ?? INTRODUCTION_REQUEST_STATEMENT_VERSION, ...(offerRevision ? { offerRevision } : {}) },
    await siteBrowser());
}
const confirm = (record: { email: string }) => call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`,
  { decision: "confirm", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(record));
const companyPage = async (record: { email: string }) => (await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(record))).body.item;
const docsUnder = (prefix: string) => [...state.docs.entries()].filter(([key]) => key.startsWith(prefix))
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
/** The company's introduction email is sent: the introduction is made (`jobIntroductionGate.ts`). */
function markIntroductionSent(record: { email: string }) {
  const key = `captureOutbox/${ID}:introduction_made_company:${sha(record.email)}`;
  state.docs.set(key, { ...(state.docs.get(key) as Record<string, unknown>), status: "sent", sentAtIso: "2026-11-28T12:00:00.000Z" });
}

beforeEach(async () => {
  state.docs.clear();
  seams.tokens.clear();
  seams.afterAnswer = null;
  seams.atListingRead = null;
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: sharedCompanyClip(CAPTURE) });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: null,
    successCriteria: { successDefinition: "Every carton is on the pallet, square." } });
  // A job from the start form: no name of its own and no person's, so the current introduction sentence is true for it.
  state.docs.set(`inboundRequests/${ID}`, {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteLocation: `encrypted:${SITE.address}`,
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" }, consent_attestation: V6 },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(ID),
    job_facts: { weight: "5_15kg", hours: "two_shifts", updatedAtIso: "2026-11-28T00:00:00.000Z" },
  });
  for (const record of [NORTH, SOUTH, PENDING, NO_TERMS]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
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

describe("a company's pilot offer", () => {
  it("is saved and read back by an approved deployment company under the current Terms", async () => {
    const saved = await putOffer(NORTH);
    expect(saved.status, saved.raw).toBe(200);
    const stored = state.docs.get(`pilotOffers/${sha(NORTH.email)}`) as Record<string, any>;
    expect(stored).toMatchObject({ schemaVersion: 1, companyId: sha(NORTH.email), published: true, kinds: OFFER.kinds,
      statementVersion: PILOT_OFFER_STATEMENT_VERSION, acceptedByUid: `uid-${NORTH.email}` });
    // The name, website and contact details are read from the company's record when shown, never copied.
    for (const field of ["company", "website", "email", "name"]) expect(stored).not.toHaveProperty(field);
    expect(JSON.stringify(stored)).not.toMatch(/North Robotics|https:\/\/north\.example/);
    const read = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    expect(read.body.offer).toMatchObject({ published: true, terms: OFFER.terms, limits: OFFER.limits });
    // The form shows and records the fourth version from now on (owner, 2026-12-01, "i approve": the shorter one); an
    // offer saved under `.1` keeps its own.
    expect(read.body.statement.version).toBe("deployment-offer-2026-12-01.4");
    // The form's header: the company's own name and website as a site sees them, for its mark (owner, 2026-11-28).
    expect(read.body.company).toEqual({ name: NORTH.company, website: NORTH.website });
  });

  it("refuses a malformed offer by name, and any company not approved or without the current Terms", async () => {
    expect((await putOffer(NORTH, { ...OFFER, kinds: [] })).body.error).toBe("Choose at least one kind of job you take.");
    expect((await putOffer(NORTH, { ...OFFER, terms: { ...OFFER.terms, weeks: 40 } })).status).toBe(400);
    expect((await putOffer(NORTH, { ...OFFER, statementVersion: "pilot-offer-2026-11-28.1" })).status).toBe(400);
    expect((await putOffer(NORTH, { ...OFFER, contactEmail: "x@y.example" })).status).toBe(400);
    expect((await putOffer(NORTH, { ...OFFER, terms: { ...OFFER.terms, sitePays: { kind: "once", low: 9000, high: 100 } } })).status).toBe(400);
    expect((await putOffer(PENDING)).status).toBe(403);
    const terms = await putOffer(NO_TERMS);
    expect(terms.status).toBe(403);
    expect(terms.body.code).toBe("terms_acceptance_required");
    expect(docsUnder("pilotOffers/")).toEqual([]);
  });
});

describe("the offers a site sees", () => {
  it("shows an offer that fits with the company's name, website and terms, an opaque reference and nothing else", async () => {
    // A booking link is a contact detail (Part E): never with an offer, before an introduction.
    await putOffer(NORTH, { ...OFFER, bookingUrl: "https://calendly.com/north-robotics/intro" });
    const pilot = await sitePilot();
    expect(pilot?.offers).toHaveLength(1);
    const [offer] = pilot!.offers;
    expect(offer.offerRef).toMatch(/^p-[a-f0-9]{32}$/);
    expect(offer.company).toEqual({ name: "North Robotics", website: "https://north.example" });
    expect(offer.offer.terms).toEqual(OFFER.terms);
    expect(offer.unknown).toEqual([]);
    expect(pilot!.introductionStatementVersion).toBe(INTRODUCTION_REQUEST_STATEMENT_VERSION);
    const raw = JSON.stringify(pilot);
    for (const hidden of [sha(NORTH.email), NORTH.email, NORTH.name, "north.example/", "calendly", "bookingUrl"]) expect(raw).not.toContain(hidden);
    // The revision is a digest of the terms shown (finding E-6): nothing of the company beyond them.
    // The company's own standing statements, for the card's one line (spec 2026-12-09): `{}` when it stated none.
    expect(Object.keys(offer).sort()).toEqual(["company", "fitLines", "offer", "offerRef", "revision", "standsBehind", "unknown"]);
    expect(offer.standsBehind).toEqual({});
  });

  it("never shows a paused offer, one that does not fit, or one of a company that lost its approval or its Terms", async () => {
    await putOffer(NORTH, { ...OFFER, published: false });
    await putOffer(SOUTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    expect((await sitePilot())?.offers).toEqual([]);
    await putOffer(NORTH);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, termsAcceptance: null });
    expect((await sitePilot())?.offers).toEqual([]);
  });

  it("is not in the status at all while the job is not listed", async () => {
    await putOffer(NORTH);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } });
    expect((await siteStatus()).body.companyStatus ?? {}).not.toHaveProperty("pilotOffers");
  });

  it("reads the job's US state only under the statement that shares it", async () => {
    expect(await companyStateOf(jobDoc())).toBe("TX");
    expect(await companyStateOf({ ...jobDoc(), request: { ...jobDoc().request, consent_attestation: sharedRecordingGrant() } })).toBeNull();
    expect(await companyStateOf({ ...jobDoc(), request: { ...jobDoc().request, siteLocationMetadata: { country: "encrypted:CA",
      state: "encrypted:Texas" } } })).toBeNull();
  });
});

// Owner, 2026-11-28 (Part F): a site sees the offers before it has filmed. The rule that shows a job to a company is
// unchanged: a draft saved without its video is shown to no company, and nothing is asked or sent for it.
describe("a draft saved without its video", () => {
  const noVideo = { upload: { captureReceived: false, uploadState: "awaiting_upload" }, received: false, uploadState: "awaiting_upload" };
  async function asDraft<T>(work: () => Promise<T>): Promise<T> {
    const mocked = vi.mocked(savedWalkthrough);
    const original = mocked.getMockImplementation();
    mocked.mockImplementation(async () => noVideo as never);
    const session = state.docs.get(`captureUploadSessions/${CAPTURE}`);
    state.docs.set(`captureUploadSessions/${CAPTURE}`, {});
    try { return await work(); } finally {
      if (original) mocked.mockImplementation(original);
      state.docs.set(`captureUploadSessions/${CAPTURE}`, session);
    }
  }

  // A video is optional (owner, 2026-11-29): what the draft waits for is its listing (`waitingForListing`), never a video.
  it("shows the offers that fit, marked as waiting for the listing, and no company sees the job or is told", async () => {
    await putOffer(NORTH);
    await putOffer(SOUTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    const outboxBefore = docsUnder("captureOutbox/").length;
    await asDraft(async () => {
      const status = await siteStatus();
      const pilot = status.body.companyStatus?.pilotOffers;
      expect(pilot).toMatchObject({ waitingForListing: true, introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
      expect(pilot).not.toHaveProperty("needsVideo");
      expect(pilot.offers.map((offer: Record<string, any>) => offer.company.name)).toEqual(["North Robotics"]);
      expect(Object.keys(pilot.offers[0]).sort()).toEqual(["company", "fitLines", "offer", "offerRef", "revision", "standsBehind", "unknown"]);
      // The listing rule is unchanged: the job is in no company's list, its page is closed to them, and a press is refused.
      expect(JSON.stringify((await call("GET", "/api/site-worlds/tasks", undefined, signIn(NORTH))).body)).not.toContain(ID);
      expect((await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(NORTH))).status).not.toBe(200);
      const press = await requestPilot(pilot.offers[0].offerRef);
      expect(press.body).toMatchObject({ ok: false, reason: "not_listed" });
      expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    });
    // No email for the job: not to a company, not to the site.
    const rows = docsUnder("captureOutbox/").slice(outboxBefore);
    expect(rows.filter(row => String(row.requestId ?? "") === ID || String(row.key).includes(ID))).toEqual([]);
  });

  it("shows no offers on a withdrawn, held, older-statement or internal test draft", async () => {
    await putOffer(NORTH);
    const job = jobDoc();
    for (const changed of [
      { ...job, request: { ...job.request, consent_attestation: { ...V6, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } },
      { ...job, operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } },
      { ...job, request: { ...job.request, consent_attestation: { ...V6, statement_version: "2026-11-11.v3" } } },
      { ...job, internal_test: { label: "test", footage_id: "f-1" } },
    ]) {
      state.docs.set(`inboundRequests/${ID}`, changed);
      await asDraft(async () => {
        const result = await call("GET", `/api/site-task-brief/${token()}/status`);
        expect(result.body.companyStatus?.pilotOffers).toBeUndefined();
      });
    }
  });

  it("gets the cards' buttons back once the video is in and the job is listed", async () => {
    await putOffer(NORTH);
    await asDraft(async () => expect((await sitePilot())).toHaveProperty("waitingForListing", true));
    const pilot = await sitePilot();
    expect(pilot).not.toHaveProperty("waitingForListing");
    expect((await requestPilot(pilot!.offers[0].offerRef)).status).toBe(200);
  });
});

describe("the site's request", () => {
  it("works from the owner link only, records the sentence's version, queues one email, and a second press changes nothing", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect((await requestPilot(offer.offerRef, { scope: "film" })).status).toBe(403);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    const first = await requestPilot(offer.offerRef);
    expect(first.status, first.raw).toBe(200);
    const [stored] = docsUnder(`inboundRequests/${ID}/pilotRequests/`);
    expect(stored).toMatchObject({ key: `inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`, state: "requested",
      introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerSnapshot: { terms: OFFER.terms } });
    const second = await requestPilot(offer.offerRef);
    expect(second.body.requestedAtIso).toBe(first.body.requestedAtIso);
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company")).toHaveLength(1);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "requested", requestedAtIso: first.body.requestedAtIso });
  });

  it("refuses a sentence that says less than this job gives, an unknown offer, and a withdrawn job", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    // A job that also gives a name: the 2026-11-24 sentence (email and place) says less, so a press under it is refused
    // with the true sentence (owner, 2026-12-02; `INTRODUCTION_STATEMENTS_IN_FORCE`).
    const unnamed = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...unnamed, request: { ...unnamed.request, siteName: "encrypted:Quokka Bakery" } });
    const stale = await requestPilot(offer.offerRef, { statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(stale.body).toMatchObject({ reason: "statement_not_current", statementVersion: INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION });
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    state.docs.set(`inboundRequests/${ID}`, unnamed);
    expect((await requestPilot(`p-${"0".repeat(32)}`)).body.reason).toBe("offer_unavailable");
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { ...jobDoc().request,
      consent_attestation: { ...V6, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } });
    const withdrawn = await requestPilot(offer.offerRef);
    expect(withdrawn.status).toBe(409);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    expect(docsUnder("captureOutbox/")).toEqual([]);
  });

  // Owner, 2026-12-02 (versions in force): a page under the 2026-11-12 sentence ("your name, address and contact
  // details") covers a job that gives its email and the place it gave: the press goes ahead, recorded as pressed.
  it("takes a press under an earlier sentence that covers what the job gives, and records the version pressed", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect((await sitePilot())!.introductionStatementVersion).toBe(INTRODUCTION_REQUEST_STATEMENT_VERSION);
    const pressed = await requestPilot(offer.offerRef, { statementVersion: INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION });
    expect(pressed.status, pressed.raw).toBe(200);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`))
      .toMatchObject({ state: "requested", introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION });
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    expect(state.docs.get(`inboundRequests/${ID}/introductions/${sha(NORTH.email)}`))
      .toMatchObject({ statementVersion: INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION });
  });

  // Stress test lane E (2026-11-29; finding E-7): a stale press on a withdrawn job was refused by the job link's guard in
  // words about "your video", with no reason, so the card said "Try again shortly". It is said for good, about the job.
  it.each([
    ["its video's permission withdrawn", () => ({ request: { ...jobDoc().request, consent_attestation: { ...V6, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } })],
    ["the job withdrawn", () => ({ capture_withdrawal: { requestedAtIso: "2026-11-28T01:00:00.000Z", state: "requested" } })],
  ])("refuses a press on a job with %s in words about the job, with its reason, and Accept the same way", async (_name, withdrawal) => {
    await putOffer(NORTH);
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(SOUTH))).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...withdrawal() });
    const pressed = await requestPilot(offer.offerRef);
    expect(pressed.status, pressed.raw).toBe(409);
    expect(pressed.body).toMatchObject({ ok: false, code: "pilot_request_refused", reason: "withdrawn",
      error: "You withdrew this job, so you cannot ask to meet a company." });
    const accepted = await call("POST", `/api/site-task-brief/${token()}/introductions`, { alias: "A",
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION }, await siteBrowser());
    expect(accepted.status, accepted.raw).toBe(409);
    expect(accepted.body).toMatchObject({ ok: false, reason: "withdrawn", error: "You withdrew this job, so you cannot accept a company." });
    expect(`${pressed.raw}${accepted.raw}`).not.toMatch(/video/i);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
  });

  it("emails the company the one-use job link and no figure; the dispatch check cancels it once the request is gone or the job is not listed", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    const [row] = docsUnder("captureOutbox/").filter(entry => entry.kind === "pilot_requested_company");
    // C2-8 (owner-approved 2026-11-30): the subject names the job by its one title for companies, and the first line says
    // which job and which offer; nothing of the site.
    expect(row).toMatchObject({ to: NORTH.email, subject: "A site asked for your offer: Palletize cartons", status: "pending",
      idempotencyKey: pilotRequestEmailKey(ID, sha(NORTH.email)) });
    expect(row.body.split("\n")[0]).toBe("Job: Palletize cartons. Your offer: Palletizing, Pick and place.");
    expect(row.body).toContain(`/jobs/${ID}?link=`);
    // It lands on the company's response, where Confirm is (owner, 2026-11-30; X-8).
    expect(row.body).toMatch(new RegExp(`/jobs/${ID}\\?link=[^\\s#]+#your-response$`, "m"));
    expect(priceFindings(`${row.subject}\n${row.body}`)).toEqual([]);
    expect(row.body).not.toMatch(/5,000|8,000|\d+ weeks|Austin|Texas|owner@/);
    const current = () => sharedFakeFirestore.runTransaction(tx => pilotRequestEmailIsCurrent(row as never, tx as never));
    expect(await current()).toBe(true);
    const job = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...job, operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } });
    expect(await current()).toBe(false);
    state.docs.set(`inboundRequests/${ID}`, job);
    state.docs.delete(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`);
    expect(await current()).toBe(false);
  });
});

// X-5 (owner-approved 2026-11-30): a request the company never answers gets one reminder to the company at 3 days, with its
// one-use sign-in link to the job, and ends at 14 days: the site's card says the company did not answer, and the company is
// told nothing more.
describe("a request the company does not answer (X-5)", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const waitKey = (record: { email: string }) => `pilotRequestWaits/${ID}__${sha(record.email)}`;
  const reminders = () => docsUnder("captureOutbox/").filter(row => row.kind === "pilot_request_reminder");

  it("reminds the company once at 3 days with its one-use job link, then ends the request at 14 days", async () => {
    const { sweepPilotRequestWaits, pilotRequestWaitIsCurrent } = await import("../utils/pilotRequestWaits");
    await putOffer(NORTH);
    const first = await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect(first.status, first.raw).toBe(200);
    const asked = Date.parse(first.body.requestedAtIso);
    expect(state.docs.get(waitKey(NORTH))).toMatchObject({ state: "open", requestedAtIso: first.body.requestedAtIso,
      remindAtIso: new Date(asked + 3 * DAY_MS).toISOString(), endAtIso: new Date(asked + 14 * DAY_MS).toISOString() });
    expect(await sweepPilotRequestWaits(asked + 3 * DAY_MS - 1)).toEqual({ reminded: 0, ended: 0 });
    expect(await sweepPilotRequestWaits(asked + 3 * DAY_MS)).toEqual({ reminded: 1, ended: 0 });
    expect(await sweepPilotRequestWaits(asked + 4 * DAY_MS)).toEqual({ reminded: 0, ended: 0 });
    expect(reminders()).toHaveLength(1);
    const [row] = reminders();
    expect(row).toMatchObject({ to: NORTH.email, subject: "A site is waiting to hear from you: Palletize cartons", status: "pending" });
    expect(row.body.split("\n")[0]).toBe("Job: Palletize cartons. Your offer: Palletizing, Pick and place.");
    expect(row.body).toContain("A site asked for your deployment offer on ");
    expect(row.body).toContain("Open the job to confirm, ask a question or say it is not a fit.");
    expect(row.body).toMatch(new RegExp(`Open the job:\\nhttps?://\\S+/jobs/${ID}\\?link=\\S+`));
    expect(priceFindings(`${row.subject}\n${row.body}`)).toEqual([]);
    expect(row.body).not.toMatch(/5,000|8,000|\d+ weeks|Austin|Texas|owner@/);
    expect(row.body.replace(/https?:\/\/\S+/g, "")).not.toMatch(/\bpilot/i);
    const current = () => sharedFakeFirestore.runTransaction(tx => pilotRequestEmailIsCurrent(row as never, tx as never));
    expect(await current()).toBe(true);
    // Fourteen days on, still unanswered: the request ends. The site's card says so, with no button; the company's page
    // reads no request, its Confirm finds none, and no email goes to anyone.
    const before = docsUnder("captureOutbox/").length;
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS)).toEqual({ reminded: 0, ended: 1 });
    expect(await sweepPilotRequestWaits(asked + 15 * DAY_MS)).toEqual({ reminded: 0, ended: 0 });
    expect(docsUnder("captureOutbox/")).toHaveLength(before);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)).toMatchObject({ state: "ended" });
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "ended", requestedAtIso: first.body.requestedAtIso });
    expect(await current()).toBe(false);
    expect(await sharedFakeFirestore.runTransaction(tx => pilotRequestWaitIsCurrent(row as never, tx as never))).toBe(false);
    expect((await companyPage(NORTH)).pilotRequest).toBeUndefined();
    expect((await confirm(NORTH)).body.error).toBe("The site has not asked for your deployment offer on this job. Use the form to apply.");
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
  });

  // X2-8 (owner-approved 2026-11-30): when the request ends, the site is told once, by email, when another company's offer
  // fits its job; never when none does, and never once the job is withdrawn.
  const endedNotices = () => docsUnder("captureOutbox/").filter(row => row.kind === "pilot_request_ended_site");
  const offerOf = (offers: Array<Record<string, any>>, name: string) => offers.find(offer => offer.company.name === name)!.offerRef;

  it("tells the site once that the company did not answer, when another offer fits, and links to its offers", async () => {
    const { sweepPilotRequestWaits } = await import("../utils/pilotRequestWaits");
    const { deliverOutbox } = await import("../utils/captureOutbox");
    await putOffer(NORTH);
    await putOffer(SOUTH);
    const north = await requestPilot(offerOf((await sitePilot())!.offers, "North Robotics"));
    expect(north.status, north.raw).toBe(200);
    const asked = Date.parse(north.body.requestedAtIso);
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS - 1)).toEqual({ reminded: 1, ended: 0 });
    expect(endedNotices()).toEqual([]);
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS)).toEqual({ reminded: 0, ended: 1 });
    expect(endedNotices()).toHaveLength(1);
    const [row] = endedNotices();
    // It names no company, as no site email does before an introduction; the job page shows which.
    expect(row).toMatchObject({ to: SITE.email, subject: "A company did not answer your request", status: "pending" });
    expect(row.body).not.toContain("North Robotics");
    expect(row.body.startsWith("The deployment company you asked to meet did not answer. Other deployment offers fit your job: "
      + "open it to ask another company.\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen your job:\n")).toBe(true);
    // Its owner link, as the site's other emails carry it, to the offers that fit (`#offers`).
    const link = /Open your job:\n(\S+)$/.exec(row.body)?.[1] ?? "";
    expect(link).toMatch(/\/capture-upload\/[^/?#\s]+#offers$/);
    expect(verifyCaptureUploadToken(/\/capture-upload\/([^#]+)#offers$/.exec(link)![1])).toMatchObject({ requestId: ID, scope: "owner", via: "email" });
    // Nothing of South, no figure, no price, never "pilot".
    expect(priceFindings(`${row.subject}\n${row.body}`)).toEqual([]);
    expect(`${row.subject}\n${row.body}`.replace(/https?:\/\/\S+/g, "")).not.toMatch(/South|5,000|8,000|\d+ weeks|\bpilot|contact@/i);
    // Once per request.
    expect(await sweepPilotRequestWaits(asked + 15 * DAY_MS)).toEqual({ reminded: 0, ended: 0 });
    expect(endedNotices()).toHaveLength(1);
    const current = () => sharedFakeFirestore.runTransaction(tx => pilotRequestEmailIsCurrent(row as never, tx as never));
    expect(await current()).toBe(true);
    // Withdrawn before it goes: cancelled at dispatch, never sent.
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), capture_withdrawal: { withdrawn_at_iso: new Date(asked + 14 * DAY_MS).toISOString() } });
    expect(await current()).toBe(false);
    await deliverOutbox({ limit: 50 });
    expect(endedNotices()[0]).toMatchObject({ status: "cancelled" });
  });

  it("sends the site nothing when no other offer fits, or the only other one was asked for already", async () => {
    const { sweepPilotRequestWaits } = await import("../utils/pilotRequestWaits");
    await putOffer(NORTH);
    await putOffer(SOUTH);
    const offers = (await sitePilot())!.offers;
    const north = await requestPilot(offerOf(offers, "North Robotics"));
    expect((await requestPilot(offerOf(offers, "South Robotics"))).status).toBe(200);
    const asked = Date.parse(north.body.requestedAtIso);
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS + 60_000)).toEqual({ reminded: 0, ended: 2 });
    expect(endedNotices()).toEqual([]);
  });

  // A review of PR #1491: a company that said Not a fit cannot be asked (S2-5), so it is no other offer to ask.
  it("sends the site nothing when the only other fitting company said Not a fit, at the sweep and at dispatch", async () => {
    const { sweepPilotRequestWaits } = await import("../utils/pilotRequestWaits");
    await putOffer(NORTH);
    await putOffer(SOUTH);
    const north = await requestPilot(offerOf((await sitePilot())!.offers, "North Robotics"));
    expect(north.status, north.raw).toBe(200);
    const asked = Date.parse(north.body.requestedAtIso);
    const southAnswer = `inboundRequests/${ID}/robotTeamInterest/${sha(SOUTH.email)}`;
    state.docs.set(southAnswer, { state: "declined", updatedAtIso: new Date(asked).toISOString() });
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS)).toEqual({ reminded: 0, ended: 1 });
    expect(endedNotices()).toEqual([]);
  });

  it("cancels the email at dispatch when the only other fitting company says Not a fit after it was queued", async () => {
    const { sweepPilotRequestWaits } = await import("../utils/pilotRequestWaits");
    await putOffer(NORTH);
    await putOffer(SOUTH);
    const north = await requestPilot(offerOf((await sitePilot())!.offers, "North Robotics"));
    const asked = Date.parse(north.body.requestedAtIso);
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS)).toEqual({ reminded: 0, ended: 1 });
    const [row] = endedNotices();
    const current = () => sharedFakeFirestore.runTransaction(tx => pilotRequestEmailIsCurrent(row as never, tx as never));
    expect(await current()).toBe(true);
    state.docs.set(`inboundRequests/${ID}/robotTeamInterest/${sha(SOUTH.email)}`, { state: "declined", updatedAtIso: new Date(asked).toISOString() });
    expect(await current()).toBe(false);
  });

  it("sends nothing and ends nothing once the company answered, and stops for a held job", async () => {
    const { sweepPilotRequestWaits } = await import("../utils/pilotRequestWaits");
    await putOffer(NORTH);
    await putOffer(SOUTH);
    const offers = (await sitePilot())!.offers;
    const byName = (name: string) => offers.find(offer => offer.company.name === name)!.offerRef;
    const north = await requestPilot(byName("North Robotics"));
    await requestPilot(byName("South Robotics"));
    const asked = Date.parse(north.body.requestedAtIso);
    // North asks a question: it answered. South's job is then held when its date comes.
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "needs_something", inputs: "How tall is the pallet?",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH))).status).toBe(200);
    const job = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...job, operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } });
    expect(await sweepPilotRequestWaits(asked + 3 * DAY_MS + 60_000)).toEqual({ reminded: 0, ended: 0 });
    for (const record of [NORTH, SOUTH]) expect(state.docs.get(waitKey(record))).toMatchObject({ state: "closed" });
    state.docs.set(`inboundRequests/${ID}`, job);
    expect(await sweepPilotRequestWaits(asked + 14 * DAY_MS + 60_000)).toEqual({ reminded: 0, ended: 0 });
    expect(reminders()).toEqual([]);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)).toMatchObject({ state: "requested" });
  });
});

// Owner, 2026-11-28 (Part A): a company that published an offer may give its agreement once, in advance, for every
// site that asks for it. The site's one press is then the introduction.
describe("Agree to meet as soon as a site asks (\"Introduce me as soon as a site asks\" until 2026-12-01)", () => {
  const AUTO = { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION };
  const offerKey = (record: { email: string }) => `pilotOffers/${sha(record.email)}`;
  const requestKey = (record: { email: string }) => `inboundRequests/${ID}/pilotRequests/${sha(record.email)}`;
  const requestEmails = () => docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company");
  // The switch is offered (`autoIntroduceIsOffered`); one test pins what happens when it is not.
  afterEach(() => setAutoIntroduceOfferedForTests(true));

  it("when it is not offered, a save records no choice and a choice on record introduces no one", async () => {
    setAutoIntroduceOfferedForTests(false);
    expect((await putOffer(NORTH, AUTO)).status).toBe(200);
    expect(state.docs.get(offerKey(NORTH))).toMatchObject({ autoIntroduce: false });
    expect(state.docs.get(offerKey(NORTH))).not.toHaveProperty("autoIntroduceByUid");
    // A choice saved while it was offered is not acted on once it is held again.
    setAutoIntroduceOfferedForTests(true);
    expect((await putOffer(NORTH, AUTO)).status).toBe(200);
    setAutoIntroduceOfferedForTests(false);
    expect(state.docs.get(offerKey(NORTH))).toMatchObject({ autoIntroduce: true });
    setAutoIntroduceOfferedForTests(false);
    const [offer] = (await sitePilot())!.offers;
    expect(offer).not.toHaveProperty("introducesAtOnce");
    const press = await requestPilot(offer.offerRef);
    expect(press.body, press.raw).toMatchObject({ ok: true });
    expect(press.body).not.toHaveProperty("introduced");
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "requested" });
    expect(docsUnder("billableEvents/")).toEqual([]);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(requestEmails()).toHaveLength(1);
  });

  it("saves and reads back the switch, refuses a stale response line, and turning it off clears nothing but the flag", async () => {
    expect((await putOffer(NORTH)).status).toBe(200);
    expect(state.docs.get(offerKey(NORTH))).toMatchObject({ autoIntroduce: false });
    const saved = await putOffer(NORTH, AUTO);
    expect(saved.status, saved.raw).toBe(200);
    const on = state.docs.get(offerKey(NORTH)) as Record<string, any>;
    expect(on).toMatchObject({ autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION,
      autoIntroduceByUid: `uid-${NORTH.email}`, autoIntroduceRevision: on.revision });
    expect(Date.parse(on.autoIntroduceAtIso)).not.toBeNaN();
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body.offer.autoIntroduce).toBe(true);
    for (const stale of [{ ...AUTO, autoIntroduceStatementVersion: "company-response-2026-11-23.2" }, { ...OFFER, autoIntroduce: true }]) {
      const refused = await putOffer(NORTH, stale);
      expect(refused.status).toBe(400);
      expect(refused.body.error).toBe("The wording on this page has changed. Reload the page, read it, then save again.");
    }
    expect((await putOffer(NORTH, { ...OFFER, autoIntroduce: false })).status).toBe(200);
    const off = state.docs.get(offerKey(NORTH)) as Record<string, any>;
    expect(off).toMatchObject({ autoIntroduce: false, autoIntroduceStatementVersion: on.autoIntroduceStatementVersion,
      autoIntroduceAtIso: on.autoIntroduceAtIso, autoIntroduceByUid: on.autoIntroduceByUid });
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body.offer.autoIntroduce).toBe(false);
  });

  // Owner, 2026-12-02 (remove friction): the form asks "Keep agreeing" when the offer changes while the switch is on, and
  // the same save records the switch again for the changed offer, under the same version: nothing stops silently.
  it("a changed offer saved with the switch kept on still meets at once; the form reads whether the agreement on record acts", async () => {
    await putOffer(NORTH, AUTO);
    const read = async () => (await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body.offer;
    expect(await read()).toMatchObject({ autoIntroduce: true, autoIntroduceActs: true });
    const changed = { ...AUTO, terms: { ...AUTO.terms, weeks: 8 } };
    expect((await putOffer(NORTH, changed)).status).toBe(200);
    const stored = state.docs.get(offerKey(NORTH)) as Record<string, any>;
    expect(stored).toMatchObject({ autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION,
      autoIntroduceRevision: stored.revision });
    expect(await read()).toMatchObject({ autoIntroduce: true, autoIntroduceActs: true });
    const [offer] = (await sitePilot())!.offers;
    expect(offer.introducesAtOnce).toBe(true);
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    // An agreement on record for another revision of the offer (saved without the switch's choice) reads as not acting.
    state.docs.set(offerKey(NORTH), { ...stored, autoIntroduceRevision: "0".repeat(64) });
    expect(await read()).toMatchObject({ autoIntroduce: true, autoIntroduceActs: false });
    // Off: nothing to say.
    expect((await putOffer(NORTH, { ...changed, autoIntroduce: false, autoIntroduceStatementVersion: undefined })).status).toBe(200);
    expect(await read()).not.toHaveProperty("autoIntroduceActs");
  });

  it("shows the site only a boolean for the tag, and only for an offer whose company introduces at once", async () => {
    await putOffer(NORTH, AUTO);
    await putOffer(SOUTH);
    const offers = (await sitePilot())!.offers;
    const north = offers.find(offer => offer.company.name === "North Robotics")!;
    const south = offers.find(offer => offer.company.name === "South Robotics")!;
    expect(north.introducesAtOnce).toBe(true);
    expect(south).not.toHaveProperty("introducesAtOnce");
    expect(Object.keys(north).sort()).toEqual(["company", "fitLines", "introducesAtOnce", "offer", "offerRef", "revision", "standsBehind", "unknown"]);
    expect(JSON.stringify(offers)).not.toMatch(/uid-|autoIntroduce|company-response/);
  });

  it("makes the site's press the introduction: one introduction, one billable event, the Apply under the company's own line and uid, no request email", async () => {
    await putOffer(NORTH, AUTO);
    const [offer] = (await sitePilot())!.offers;
    const press = await requestPilot(offer.offerRef);
    expect(press.body, press.raw).toMatchObject({ ok: true, introduced: true });
    expect(Date.parse(press.body.introducedAtIso)).not.toBeNaN();
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toMatchObject({ state: "interested",
      recordedBy: "company", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, submittedBy: `uid-${NORTH.email}`,
      details: { startWindow: "within_month", chargeModel: "per_task" } });
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)[0]).toMatchObject({ by: "site", statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "confirmed", auto: true,
      introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(requestEmails()).toEqual([]);
    // The introduction's own two emails are queued.
    expect(docsUnder("captureOutbox/").map(row => row.kind)).toEqual(expect.arrayContaining(["introduction_made_company", "introduction_made_site"]));
    // A second press changes nothing.
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toHaveLength(1);
  });

  // The first label, "Introduce me as soon as a site asks", was recorded under the response line's own version (owner,
  // 2026-12-01: a record, kept), and the "meet" label over that same 2026-11-25 line under its own: a company that switched
  // either on before still meets at once, and a form loaded before may still save it. The Apply goes under the line the
  // company read under the switch, the 2026-11-25 line, which the shorter line of 2026-12-01 did not replace for it
  // (owner, 2026-12-01: nobody is asked to agree again).
  it.each([
    { label: "the first label's version", version: AUTO_INTRODUCE_LABEL_VERSION },
    { label: "the meet label's first version", version: AUTO_MEET_LABEL_VERSION },
  ])("acts on a switch recorded under $label, with its Apply under the 2026-11-25 line", async ({ version }) => {
    expect(AUTO_INTRODUCE_LABEL_VERSION).toBe(COMPANY_RESPONSE_STATEMENT_2026_11_25_1_VERSION);
    expect(AUTO_INTRODUCE_CURRENT_VERSION).not.toBe(version);
    expect(COMPANY_RESPONSE_STATEMENT_VERSION).not.toBe(COMPANY_RESPONSE_STATEMENT_2026_11_25_1_VERSION);
    const saved = await putOffer(NORTH, { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: version });
    expect(saved.status, saved.raw).toBe(200);
    expect(state.docs.get(offerKey(NORTH))).toMatchObject({ autoIntroduce: true, autoIntroduceStatementVersion: version });
    const [offer] = (await sitePilot())!.offers;
    expect(offer.introducesAtOnce).toBe(true);
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toMatchObject({ state: "interested",
      statementVersion: COMPANY_RESPONSE_STATEMENT_2026_11_25_1_VERSION, submittedBy: `uid-${NORTH.email}` });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
  });

  it("refuses a switch version it does not know", async () => {
    const refused = await putOffer(NORTH, { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: "agree-to-meet-switch-2026-12-01.9" });
    expect(refused.status).toBe(400);
    expect(state.docs.get(offerKey(NORTH))).toBeUndefined();
  });

  it("with the switch off, is exactly today's request: it waits for the company, which is emailed once", async () => {
    await putOffer(NORTH, AUTO);
    await putOffer(NORTH, { ...OFFER, autoIntroduce: false });
    const press = await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect(press.body).toEqual({ ok: true, requestedAtIso: press.body.requestedAtIso });
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "requested" });
    expect(state.docs.get(requestKey(NORTH))).not.toHaveProperty("auto");
    expect(requestEmails()).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
    expect(docsUnder(`inboundRequests/${ID}/robotTeamInterest/`)).toEqual([]);
  });

  it("leaves a request the company can confirm, emailed as today, when the introduction is refused", async () => {
    await putOffer(NORTH, AUTO);
    const { billableEventId } = await import("../utils/billableEvents");
    // An event already on record for this attempt: the introduction is refused (`already_introduced`).
    const blocking = `billableEvents/${billableEventId(ID, sha(NORTH.email), 0)}`;
    state.docs.set(blocking, { requestId: ID, companyId: sha(NORTH.email), status: "void" });
    const press = await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect(press.body).toEqual({ ok: true, requestedAtIso: press.body.requestedAtIso });
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "requested", autoRefusal: "already_introduced" });
    expect(requestEmails()).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "requested" });
    // Once the cause is gone, the company confirms by hand.
    state.docs.delete(blocking);
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toHaveLength(1);
  });

  it("falls back to waiting when the switch is off, the offer changed since it was turned on, or the line is not current", async () => {
    const stored = async (change: (offer: Record<string, any>) => Record<string, any>) => {
      state.docs.delete(requestKey(NORTH));
      for (const [key] of docsUnder("captureOutbox/").map(row => [row.key])) state.docs.delete(key);
      await putOffer(NORTH, AUTO);
      state.docs.set(offerKey(NORTH), change(state.docs.get(offerKey(NORTH)) as Record<string, any>));
      const offers = (await sitePilot())!.offers;
      expect(offers[0]).not.toHaveProperty("introducesAtOnce");
      const press = await requestPilot(offers[0].offerRef);
      expect(press.body).toEqual({ ok: true, requestedAtIso: press.body.requestedAtIso });
      expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "requested" });
      expect(requestEmails()).toHaveLength(1);
    };
    await stored(offer => ({ ...offer, autoIntroduce: false }));
    await stored(offer => ({ ...offer, autoIntroduceRevision: "0".repeat(64) }));
    await stored(offer => ({ ...offer, autoIntroduceStatementVersion: "company-response-2026-11-23.2" }));
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
    // A paused offer is refused as today.
    await putOffer(NORTH, { ...AUTO, published: false });
    state.docs.delete(requestKey(NORTH));
    expect((await sitePilot())!.offers).toEqual([]);
  });
});

// Owner, 2026-11-28 (Part E): the company's own booking link, a contact detail, given to the site only by an introduction.
// Owner, 2026-11-30 (finding E-9): "whoever presses second, the introduction is made". A company that already applied
// (an introducible answer under its response line) has given its agreement; the site's "Ask to meet" is then
// the introduction, made by requestIntroduction exactly as Accept makes it, recorded as asked.
describe("Ask to meet on a company that already applied", () => {
  const applies = (state: string) => call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state, inputs: "We do this every day.",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));

  it("is the introduction: one introduction (as Accept makes it), one billable event, the introduction's two emails, no request email", async () => {
    await putOffer(NORTH);
    expect((await applies("interested")).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    const pressed = await requestPilot(offer.offerRef);
    expect(pressed.body, pressed.raw).toMatchObject({ ok: true, introduced: true, requestedAtIso: expect.any(String) });
    expect(Date.parse(pressed.body.introducedAtIso)).not.toBeNaN();
    const introductions = docsUnder(`inboundRequests/${ID}/introductions/`);
    expect(introductions).toHaveLength(1);
    // The company applied and the site's press accepted it: recorded as Accept records it (no path), so both emails say
    // "applied … accepted", never that the company confirmed a request it never saw (lead's review of E-9, 2026-11-30).
    expect(introductions[0]).toMatchObject({ by: "site", statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(introductions[0]).not.toHaveProperty("path");
    const companyMail = docsUnder("captureOutbox/").find(row => row.kind === "introduction_made_company");
    expect(String(companyMail?.body ?? "")).not.toMatch(/you confirmed/i);
    expect(docsUnder("billableEvents/")).toEqual([expect.objectContaining({ kind: "introduction", requestId: ID, companyId: sha(NORTH.email),
      priceUsd: null, status: "recorded_no_price" })]);
    const kinds = docsUnder("captureOutbox/").map(row => row.kind);
    expect(kinds).toEqual(expect.arrayContaining(["introduction_made_company", "introduction_made_site"]));
    expect(kinds).not.toContain("pilot_requested_company");
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)).toMatchObject({ state: "confirmed",
      introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerSnapshot: { terms: OFFER.terms } });
    // A second press, and Accept under Applicants, make nothing more.
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toHaveLength(1);
  });

  // A Not a fit refuses the press (owner, 2026-11-30; friction audit S2-5): pinned in "an offer from a company that
  // said Not a fit" below.
  it("waits for the company's Confirm, as before, when its answer is needs_something", async () => {
    await putOffer(NORTH);
    expect((await applies("needs_something")).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    const pressed = await requestPilot(offer.offerRef);
    expect(pressed.status, pressed.raw).toBe(200);
    expect(pressed.body).not.toHaveProperty("introduced");
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company")).toHaveLength(1);
  });
});

// Owner, 2026-11-30 (friction audit S2-5): a company whose answer on the job is Not a fit keeps its card among the offers
// that fit, but the card has no "Ask to meet": it says "Said not a fit", with the company's reason only once
// the site may read it, and the server refuses a press from a page read before, emailing no one. A changed answer brings
// the button back; Accept this offer on an offer the company sent is unchanged (pinned in "the site's Accept on a sent
// offer").
describe("an offer from a company that said Not a fit (S2-5)", () => {
  const REASON = "We do not work in Texas this year.";
  const answers = (state: string, inputs = "") => call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state, inputs,
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
  /** The model pass over the company's words succeeded: the site may read them (`companyWordsForSite`). */
  const cleared = async (text: string) => {
    const { screeningKey } = await import("../utils/freeTextScreening");
    state.docs.set(`inboundRequests/${ID}/freeTextScreenings/${screeningKey("company", text)}`, { status: "done", text,
      endedAtIso: "2026-11-30T10:00:00.000Z" });
  };

  it("shows the card with no request, its reason only once cleared, and refuses a press from a stale page, emailing no one", async () => {
    await putOffer(NORTH);
    const [shown] = (await sitePilot())!.offers;
    expect(shown).not.toHaveProperty("notAFit");
    expect((await answers("declined", REASON)).status).toBe(200);
    // The words are not cleared yet: the card says Not a fit and no reason.
    const [before] = (await sitePilot())!.offers;
    expect(before).toMatchObject({ offerRef: shown.offerRef, notAFit: {} });
    expect(before).not.toHaveProperty("request");
    expect(JSON.stringify(before)).not.toContain("Texas this year");
    await cleared(REASON);
    expect((await sitePilot())!.offers[0].notAFit).toEqual({ reason: REASON });
    // A press from the page read before the answer: refused, nothing recorded, no email to the company.
    const pressed = await requestPilot(shown.offerRef);
    expect(pressed.status, pressed.raw).toBe(409);
    expect(pressed.body).toMatchObject({ ok: false, code: "pilot_request_refused", reason: "not_a_fit" });
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company")).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
  });

  it("brings the button back when the company changes its answer", async () => {
    await putOffer(NORTH);
    expect((await answers("declined", REASON)).status).toBe(200);
    expect((await sitePilot())!.offers[0].notAFit).toBeDefined();
    expect((await answers("needs_something", "Which pallet size?")).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    expect(offer).not.toHaveProperty("notAFit");
    const pressed = await requestPilot(offer.offerRef);
    expect(pressed.status, pressed.raw).toBe(200);
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company")).toHaveLength(1);
  });

  it("drops the Agrees to meet at once tag of a company that said Not a fit", async () => {
    await putOffer(NORTH, { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION });
    expect((await sitePilot())!.offers[0].introducesAtOnce).toBe(true);
    expect((await answers("declined")).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.notAFit).toEqual({});
    expect(offer).not.toHaveProperty("introducesAtOnce");
    expect((await requestPilot(offer.offerRef)).body.reason).toBe("not_a_fit");
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
  });
});

// Owner, 2026-11-30 (finding E-6): the site's press carries the revision of the offer its page showed, as Accept carries
// the time of the answer it was beside. A press from a page read before the company changed its terms is refused, writing
// nothing, and the card reloads the job; the press from the page as it is now goes ahead as before.
describe("a press from a page read before the company changed its offer", () => {
  const CHANGED = { ...OFFER, terms: { ...OFFER.terms, sitePays: { kind: "monthly", low: 4000, high: 6000 } } };
  const AUTO = { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION };
  const changedRefusal = { ok: false, code: "pilot_request_refused", reason: "offer_changed",
    error: "This offer changed. Reload the page to see its terms." };
  const pressWith = (offerRef: string, revision: string | undefined) => call("POST", `/api/site-task-brief/${token()}/pilot-requests`,
    { offerRef, statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, ...(revision === undefined ? {} : { offerRevision: revision }) },
    { cookie: `${CSRF.cookie}; ${siteProof}` });
  let siteProof = "";
  beforeEach(async () => { siteProof = (await siteBrowser()).cookie.split("; ").slice(1).join("; "); });
  afterEach(() => setAutoIntroduceOfferedForTests(true));
  const nothingWritten = () => {
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`).filter(row => row.origin !== "company")).toEqual([]);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company" || String(row.kind).startsWith("introduction_"))).toEqual([]);
  };

  it("gives the site's page each offer's revision, a digest of the terms it shows", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.revision).toMatch(/^[a-f0-9]{64}$/);
    await putOffer(NORTH, CHANGED);
    expect((await sitePilot())!.offers[0].revision).not.toBe(offer.revision);
    await putOffer(NORTH);
    expect((await sitePilot())!.offers[0].revision).toBe(offer.revision);
  });

  it("refuses Ask to meet at the old revision, writing nothing; at the page's new revision it is made", async () => {
    await putOffer(NORTH);
    const [seen] = (await sitePilot())!.offers;
    await putOffer(NORTH, CHANGED);
    const stale = await pressWith(seen.offerRef, seen.revision);
    expect(stale.status, stale.raw).toBe(409);
    expect(stale.body).toEqual(changedRefusal);
    nothingWritten();
    const [now] = (await sitePilot())!.offers;
    const made = await pressWith(now.offerRef, now.revision);
    expect(made.status, made.raw).toBe(200);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)).toMatchObject({ state: "requested",
      offerSnapshot: { terms: CHANGED.terms } });
  });

  it("refuses a press with no revision (a page from before this change) the same way", async () => {
    await putOffer(NORTH);
    const [seen] = (await sitePilot())!.offers;
    const old = await pressWith(seen.offerRef, undefined);
    expect(old.status, old.raw).toBe(409);
    expect(old.body).toEqual(changedRefusal);
    nothingWritten();
  });

  it("with Introduce me as soon as a site asks: no introduction and no billable event at terms the site never saw", async () => {
    await putOffer(NORTH, AUTO);
    const [seen] = (await sitePilot())!.offers;
    await putOffer(NORTH, { ...AUTO, terms: CHANGED.terms });
    const stale = await pressWith(seen.offerRef, seen.revision);
    expect(stale.body, stale.raw).toEqual(changedRefusal);
    nothingWritten();
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toBeUndefined();
    // The page as it is now: the introduction, with its one billable event, exactly as before.
    const [now] = (await sitePilot())!.offers;
    const made = await pressWith(now.offerRef, now.revision);
    expect(made.body, made.raw).toMatchObject({ ok: true, introduced: true });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
  });

  it("refuses Accept this offer when the company sent other terms than the page showed, and accepts the sent offer as shown", async () => {
    await putOffer(NORTH);
    const [seen] = (await sitePilot())!.offers;
    await putOffer(NORTH, CHANGED);
    expect((await call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`, { decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION },
      signIn(NORTH))).status).toBe(200);
    const stale = await pressWith(seen.offerRef, seen.revision);
    expect(stale.body, stale.raw).toEqual(changedRefusal);
    nothingWritten();
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)).toMatchObject({ origin: "company", state: "offered" });
    const [sent] = (await sitePilot())!.offers;
    expect(sent.request).toMatchObject({ state: "offered" });
    const accepted = await pressWith(sent.offerRef, sent.revision);
    expect(accepted.body, accepted.raw).toMatchObject({ ok: true, introduced: true });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
  });
});

describe("the company's booking link", () => {
  const LINK = "https://calendly.com/north-robotics/intro";
  const statusRaw = async () => (await siteStatus()).raw;

  it("is saved on the offer only when the rule accepts it, and refused in one sentence otherwise", async () => {
    expect((await putOffer(NORTH, { ...OFFER, bookingUrl: LINK })).status).toBe(200);
    expect(state.docs.get(`pilotOffers/${sha(NORTH.email)}`)).toMatchObject({ bookingUrl: LINK });
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body).toMatchObject({
      offer: { bookingUrl: LINK }, website: NORTH.website });
    // The company's own website host is accepted too; another host is not, and nothing is saved.
    expect((await putOffer(NORTH, { ...OFFER, bookingUrl: "https://www.north.example/meet" })).status).toBe(200);
    const refused = await putOffer(NORTH, { ...OFFER, bookingUrl: "https://south.example/meet" });
    expect(refused).toMatchObject({ status: 400, body: { error: "Use an https link on your website or a calendar service." } });
    expect(state.docs.get(`pilotOffers/${sha(NORTH.email)}`)).toMatchObject({ bookingUrl: "https://www.north.example/meet" });
    // Absent leaves it; null removes it.
    expect((await putOffer(NORTH, OFFER)).status).toBe(200);
    expect(state.docs.get(`pilotOffers/${sha(NORTH.email)}`)).toMatchObject({ bookingUrl: "https://www.north.example/meet" });
    expect((await putOffer(NORTH, { ...OFFER, bookingUrl: null })).status).toBe(200);
    expect(state.docs.get(`pilotOffers/${sha(NORTH.email)}`)).toMatchObject({ bookingUrl: null });
  });

  it("reaches the site only through the introduction: its email and the introduced company's row, never before", async () => {
    await putOffer(NORTH, { ...OFFER, bookingUrl: LINK });
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    // Asked, not introduced: nowhere on the site's page, nor on another company's page.
    expect(await statusRaw()).not.toContain("calendly");
    await putOffer(SOUTH);
    expect(JSON.stringify(await companyPage(SOUTH))).not.toContain("calendly");
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    const [siteEmail] = docsUnder("captureOutbox/").filter(row => row.kind === "introduction_made_site");
    expect(siteEmail.body).toContain(`Book a call with North Robotics: ${LINK}`);
    const [companyEmail] = docsUnder("captureOutbox/").filter(row => row.kind === "introduction_made_company");
    expect(companyEmail.body).not.toContain("calendly");
    // Sealed with the company's other details on the introduction record, as every contact detail is.
    expect(JSON.stringify(docsUnder(`inboundRequests/${ID}/introductions/`))).not.toContain("calendly");
    markIntroductionSent(NORTH);
    const entry = (await siteStatus()).body.companyStatus.companies.entries.find((row: Record<string, any>) => row.company);
    expect(entry.company).toMatchObject({ name: "North Robotics", email: NORTH.email, bookingUrl: LINK });
  });

  it("changes nothing for a company with no link", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    await confirm(NORTH);
    const [siteEmail] = docsUnder("captureOutbox/").filter(row => row.kind === "introduction_made_site");
    expect(siteEmail.body).not.toContain("Book a call");
    markIntroductionSent(NORTH);
    const entry = (await siteStatus()).body.companyStatus.companies.entries.find((row: Record<string, any>) => row.company);
    expect(entry.company).not.toHaveProperty("bookingUrl");
  });
});

describe("the company's Confirm", () => {
  it("records an Apply under the response line, then makes the introduction once, with one billable event", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    const page = await companyPage(NORTH);
    expect(page.pilotRequest).toMatchObject({ state: "requested", terms: OFFER.terms });
    expect(JSON.stringify(page.pilotRequest)).not.toMatch(/Austin|QUOKKA|owner@/);
    const result = await confirm(NORTH);
    expect(result.body, result.raw).toMatchObject({ ok: true, introduced: true });
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toMatchObject({ state: "interested",
      recordedBy: "company", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION,
      details: { startWindow: "within_month", chargeModel: "per_task" } });
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toHaveLength(1);
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)[0]).toMatchObject({ statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, by: "site" });
    // A second press: nothing new.
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)[0]).toMatchObject({ state: "confirmed" });
  });

  it("is refused when the site did not ask: the company applies through the form instead", async () => {
    await putOffer(NORTH);
    const result = await confirm(NORTH);
    expect(result.status).toBe(409);
    expect(docsUnder(`inboundRequests/${ID}/robotTeamInterest/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
  });

  it("leaves an ordinary application the site can accept when the introduction is refused", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    // The site's details changed after its press: the job now also gives a name, which the sentence it agreed to (its
    // email and the place it gave) does not cover.
    const key = `inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`;
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { ...jobDoc().request, siteName: "encrypted:Quokka Bakery" } });
    const result = await confirm(NORTH);
    expect(result.body).toMatchObject({ ok: true, introduced: false, refusal: "statement_not_current" });
    expect(state.docs.get(key)).toMatchObject({ state: "refused", refusal: "statement_not_current" });
    expect(docsUnder("billableEvents/")).toEqual([]);
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toMatchObject({ state: "interested" });
    const status = (await siteStatus()).body;
    const entry = status.companyStatus.companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
    expect(entry).toMatchObject({ state: "interested", canIntroduce: true, applicant: { name: "North Robotics" } });
    expect(status.companyStatus.pilotOffers.offers[0].request.state).toBe("refused");
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "refused", refusal: "statement_not_current" });
  });

  it("reads Need more details and Not a fit, given through the ordinary form, as the request's question and decline", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    const answer = (state: string, inputs: string) => call("POST", `/api/site-worlds/tasks/${ID}/interest`,
      { state, inputs, statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
    expect((await answer("needs_something", "Which pallet size?")).status).toBe(200);
    expect((await sitePilot())!.offers[0].request.state).toBe("question");
    expect((await answer("declined", "")).status).toBe(200);
    expect((await sitePilot())!.offers[0].request.state).toBe("declined");
    expect((await companyPage(NORTH)).pilotRequest.state).toBe("declined");
  });
});

describe("the pilot sheet", () => {
  it("appears on both pages only once the introduction is made, with the site's own words and the terms as of the request", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    // The company changes its offer after the site asked: the sheet keeps the terms the site asked for.
    await putOffer(NORTH, { ...OFFER, terms: { ...OFFER.terms, weeks: 12 } });
    await confirm(NORTH);
    expect((await sitePilot())!.offers[0].request).not.toHaveProperty("sheet");
    expect(await companyPage(NORTH)).not.toHaveProperty("pilotSheet");
    markIntroductionSent(NORTH);
    const sheet = (await sitePilot())!.offers[0].request.sheet;
    expect(sheet).toMatchObject({ sentence: "Stack cartons onto the pallet", done: "Every carton is on the pallet, square.",
      terms: { ...OFFER.terms, weeks: 6 } });
    const companySheet = (await companyPage(NORTH)).pilotSheet;
    expect(companySheet).toMatchObject({ terms: { weeks: 6 } });
  });

  it("adds no price-shaped key or billable word to either side's payload", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    await confirm(NORTH);
    markIntroductionSent(NORTH);
    // The one key allowed is the application's own `details.chargeModel`, which an Apply has carried since 2026-11-23 (the
    // Confirm's Apply fills it from the offer's "after a pilot"); every key the pilot offer adds passes the guard.
    const APPLICATIONS_OWN_KEY = /\.entries\[\d+\]\.details\.chargeModel$|\.myAnswer\.details\.chargeModel$/;
    for (const [label, payload] of [["site", (await siteStatus()).body], ["company", await companyPage(NORTH)]] as const) {
      expect(payloadPriceFindings(payload).filter(finding => !APPLICATIONS_OWN_KEY.test(finding)), label).toEqual([]);
      expect(JSON.stringify(payload), label).not.toMatch(/billable|recorded_no_price/i);
    }
  });
});

/* ------------------------------------------------------------------ Part 1: the company sends its offer first */

const sendOffer = (record: { email: string }, statementVersion: string = COMPANY_RESPONSE_STATEMENT_VERSION) =>
  call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`, { decision: "offer", statementVersion }, signIn(record));
const requestKey = (record: { email: string }) => `inboundRequests/${ID}/pilotRequests/${sha(record.email)}`;
const siteAnsweredEmails = () => docsUnder("captureOutbox/").filter(row => row.kind === "company_answered");

describe("the company's Send my offer", () => {
  it("is shown on the company's page only while its published offer fits and nothing has passed, with its own terms", async () => {
    expect((await companyPage(NORTH)).pilotOfferFit).toBeUndefined();
    await putOffer(NORTH);
    const page = await companyPage(NORTH);
    expect(page.pilotOfferFit).toEqual({ terms: OFFER.terms });
    expect(page).not.toHaveProperty("pilotRequest");
    await putOffer(SOUTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    expect((await companyPage(SOUTH)).pilotOfferFit).toBeUndefined();
    await putOffer(NORTH, { ...OFFER, published: false });
    expect((await companyPage(NORTH)).pilotOfferFit).toBeUndefined();
  });

  it("records an Apply under the response line and the offer as sent; the site hears once; no introduction; a second press changes nothing", async () => {
    await putOffer(NORTH);
    const first = await sendOffer(NORTH);
    expect(first.status, first.raw).toBe(200);
    expect(first.body).toMatchObject({ ok: true, offeredAtIso: expect.any(String) });
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toMatchObject({ state: "interested",
      recordedBy: "company", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION,
      details: { startWindow: "within_month", chargeModel: "per_task" } });
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ schemaVersion: 1, origin: "company", state: "offered",
      offeredAtIso: first.body.offeredAtIso, offerSnapshot: { terms: OFFER.terms } });
    expect(state.docs.get(requestKey(NORTH))).not.toHaveProperty("requestedAtIso");
    const second = await sendOffer(NORTH);
    expect(second.body).toMatchObject({ ok: true, offeredAtIso: first.body.offeredAtIso, already: true });
    expect(siteAnsweredEmails()).toHaveLength(1);
    // The site's email lands on Applicants, where the application is (owner, 2026-11-30; X-8), with that company's card
    // first (owner, 2026-12-02: `?company=` its letter).
    expect(siteAnsweredEmails()[0].body).toMatch(/\/capture-upload\/[^/?#\s]+\?company=A#responses$/);
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company")).toEqual([]);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(docsUnder("billableEvents/")).toEqual([]);
    const page = await companyPage(NORTH);
    expect(page.pilotRequest).toMatchObject({ state: "offered", origin: "company", offeredAtIso: first.body.offeredAtIso, terms: OFFER.terms });
    expect(page).not.toHaveProperty("pilotOfferFit");
    expect(JSON.stringify(page.pilotRequest)).not.toMatch(/Austin|QUOKKA|owner@/);
  });

  it("tells the site to press \"Accept this offer\", the card's own press, when its email names the company (stress test 2026-12-03, M-02)", async () => {
    // A proven poster: the email names the company, and the site's card for it carries the offer with "Accept this offer".
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "site-owner-uid", poster_account_verified: true });
    await putOffer(NORTH);
    expect((await sendOffer(NORTH)).body).toMatchObject({ ok: true });
    const [email] = siteAnsweredEmails();
    expect(email.subject).toMatch(/applied to your job$/);
    expect(email.body).toContain("To meet them, press \"Accept this offer\" on your job page.");
    expect(email.body).not.toContain("press Accept on your job page");
    // The card the email points at names the company and carries that press, not a plain Accept.
    const page = (await siteStatus()).body;
    const applicant = page.companyStatus.companies.entries.find((entry: Record<string, unknown>) => entry.kind === "answered");
    expect(applicant).toMatchObject({ offerRef: expect.any(String) });
    expect(page.companyStatus.pilotOffers.offers.find((offer: { offerRef: string }) => offer.offerRef === applicant.offerRef))
      .toMatchObject({ request: { origin: "company" } });
  });

  it("tells a site whose email names no company to press Accept, as its card shows, and a plain Apply to press Accept", async () => {
    await putOffer(NORTH);
    expect((await sendOffer(NORTH)).body).toMatchObject({ ok: true });
    const [email] = siteAnsweredEmails();
    expect(email.body).toMatch(/^A deployment company applied to your job\. To meet them, press Accept on your job page\./);
    // A plain Apply with no offer sent: Accept, whoever is named.
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "site-owner-uid", poster_account_verified: true });
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(SOUTH))).status).toBe(200);
    const plain = siteAnsweredEmails().find(row => row !== email)!;
    expect(`${plain.subject}\n${plain.body}`).toContain("To meet them, press Accept on your job page.");
  });

  it("is refused for a company not approved, an offer not published or not fitting, and a job not listed, withdrawn or for tests", async () => {
    expect((await sendOffer(NORTH)).body.reason).toBe("no_offer");
    await putOffer(NORTH, { ...OFFER, published: false });
    expect((await sendOffer(NORTH)).body.reason).toBe("no_offer");
    await putOffer(NORTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    expect((await sendOffer(NORTH)).body).toMatchObject({ reason: "offer_does_not_fit", error: "This job does not fit your deployment offer." });
    expect((await sendOffer(PENDING)).status).toBe(403);
    expect((await sendOffer(NO_TERMS)).status).toBe(403);
    await putOffer(NORTH);
    const job = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...job, operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } });
    expect((await sendOffer(NORTH)).body.reason).toBe("not_listed");
    state.docs.set(`inboundRequests/${ID}`, { ...job, request: { ...job.request,
      consent_attestation: { ...V6, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } });
    expect((await sendOffer(NORTH)).status).toBe(409);
    state.docs.set(`inboundRequests/${ID}`, { ...job, internal_test: { label: "test", created_at_iso: "2026-11-28T00:00:00.000Z" } });
    expect((await sendOffer(NORTH)).status).toBe(409);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`)).toEqual([]);
    expect(docsUnder(`inboundRequests/${ID}/robotTeamInterest/`)).toEqual([]);
    expect(docsUnder("captureOutbox/")).toEqual([]);
  });

  it("is the company's Confirm when the site asked first: both agreements, one introduction", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    const result = await sendOffer(NORTH);
    expect(result.body, result.raw).toMatchObject({ ok: true, introduced: true });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "confirmed" });
    expect(state.docs.get(requestKey(NORTH))).not.toHaveProperty("origin");
  });
});

describe("the site's Accept on a sent offer", () => {
  it("shows the offer as offered to the site, with nothing of the company beyond its name, website and terms", async () => {
    await putOffer(NORTH);
    const sent = await sendOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.request).toEqual({ state: "offered", offeredAtIso: sent.body.offeredAtIso, origin: "company" });
    expect(offer.offer.terms).toEqual(OFFER.terms);
    const raw = JSON.stringify(offer);
    for (const hidden of [sha(NORTH.email), NORTH.email, NORTH.name]) expect(raw).not.toContain(hidden);
  });

  it("makes exactly one introduction and one billable event, and records the site's sentence", async () => {
    await putOffer(NORTH);
    await sendOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    const accepted = await requestPilot(offer.offerRef);
    expect(accepted.body, accepted.raw).toMatchObject({ ok: true, introduced: true, requestedAtIso: expect.any(String) });
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toHaveLength(1);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)[0]).toMatchObject({ statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, by: "site" });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ origin: "company", state: "confirmed",
      requestedAtIso: accepted.body.requestedAtIso, introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    // No company email for the press: only the introduction's own.
    expect(docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company")).toEqual([]);
    expect((await requestPilot(offer.offerRef)).body).toEqual({ ok: true, requestedAtIso: accepted.body.requestedAtIso });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    markIntroductionSent(NORTH);
    const shown = (await sitePilot())!.offers[0].request;
    expect(shown).toMatchObject({ state: "confirmed", introducedAtIso: expect.any(String), sheet: { terms: OFFER.terms } });
    expect((await companyPage(NORTH)).pilotSheet).toMatchObject({ terms: OFFER.terms });
  });

  it("refuses a sentence that is not this job's, and leaves the application standing when the introduction is refused", async () => {
    await putOffer(NORTH);
    await sendOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    // A job that also gives a name: a press under the sentence that names only the email and place is refused.
    const unnamed = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...unnamed, request: { ...unnamed.request, siteName: "encrypted:Quokka Bakery" } });
    const stale = await requestPilot(offer.offerRef, { statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(stale.body).toMatchObject({ reason: "statement_not_current" });
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "offered" });
    state.docs.set(`inboundRequests/${ID}`, unnamed);
    // The company loses its Terms after it sent the offer: the introduction is refused, its application stays.
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, termsAcceptance: null });
    const refused = await requestPilot(offer.offerRef);
    expect(refused.body).toMatchObject({ ok: true, introduced: false, refusal: "company_not_approved",
      error: "This company can no longer be accepted." });
    expect(docsUnder("billableEvents/")).toEqual([]);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "refused", refusal: "company_not_approved" });
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toMatchObject({ state: "interested" });
  });

  it("reads as introduced, with the sheet, when the site accepted the company under Applicants instead", async () => {
    await putOffer(NORTH);
    await sendOffer(NORTH);
    const entry = (await siteStatus()).body.companyStatus.companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
    const accept = await call("POST", `/api/site-task-brief/${token()}/introductions`, { alias: entry.alias,
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, answerAtIso: entry.atIso }, await siteBrowser());
    expect(accept.status, accept.raw).toBe(200);
    markIntroductionSent(NORTH);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "confirmed", sheet: { terms: OFFER.terms } });
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "confirmed", introducedAtIso: expect.any(String) });
    expect((await companyPage(NORTH)).pilotSheet).toMatchObject({ terms: OFFER.terms });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
  });

  it("reads the company's later Not a fit as declined, and the site cannot accept it then", async () => {
    await putOffer(NORTH);
    await sendOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    await new Promise(resolve => setTimeout(resolve, 5));
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "declined", inputs: "",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH))).status).toBe(200);
    expect((await sitePilot())!.offers[0].request.state).toBe("declined");
    expect((await companyPage(NORTH)).pilotRequest.state).toBe("declined");
    expect((await requestPilot(offer.offerRef)).body.reason).toBe("offer_unavailable");
    expect(docsUnder("billableEvents/")).toEqual([]);
  });
});

describe("a request the site met under Applicants instead (stress test 2026-11-29, lane E)", () => {
  // The site asked for the offer; the company applied through its form instead of pressing Confirm; the site pressed
  // Accept under Applicants. The introduction stands: both pages read it as made, not "Waiting for the company".
  it("reads as introduced on both pages, with the sheet, and a late Confirm records nothing more", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect((await requestPilot(offer.offerRef)).status).toBe(200);
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH))).status).toBe(200);
    const entry = (await siteStatus()).body.companyStatus.companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
    const accept = await call("POST", `/api/site-task-brief/${token()}/introductions`, { alias: entry.alias,
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, answerAtIso: entry.atIso }, await siteBrowser());
    expect(accept.status, accept.raw).toBe(200);
    markIntroductionSent(NORTH);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "confirmed", sheet: { terms: OFFER.terms } });
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "confirmed", introducedAtIso: expect.any(String) });
    // The company's Confirm after it: the introduction already stands, and the request still reads as made.
    expect((await confirm(NORTH)).status).toBe(200);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "confirmed" });
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "confirmed" });
    expect(docsUnder("billableEvents/")).toHaveLength(1);
  });
});

describe("the company's job list marks", () => {
  const library = async (record: { email: string }) => (await call("GET", "/api/site-worlds/tasks", undefined, signIn(record))).body;
  it("marks a job that fits a published offer, then what passed on it, and nothing for a company with no offer", async () => {
    expect(await library(SOUTH)).not.toHaveProperty("offerPublished");
    expect((await library(SOUTH)).items[0]).not.toHaveProperty("offerFit");
    await putOffer(NORTH);
    const listed = await library(NORTH);
    expect(listed.offerPublished).toBe(true);
    // The card's one tag (C-13, 2026-11-30): the fit, then the offer the company sent, then the introduction.
    expect(listed.items[0]).toMatchObject({ id: ID, offerFit: "fits", tag: "fits" });
    expect(listed.items[0]).not.toHaveProperty("offerState");
    // A fit is no step of the company's: no time (owner, 2026-12-01: the home's timeline reads `tagAtIso`).
    expect(listed.items[0]).not.toHaveProperty("tagAtIso");
    await sendOffer(NORTH);
    const sent = (await library(NORTH)).items[0];
    expect(sent).toMatchObject({ offerFit: "fits", offerState: "sent", tag: "sent" });
    // When it sent its offer, from its own record.
    const offerDocument = docsUnder(`inboundRequests/${ID}/pilotRequests/`)[0];
    expect(sent.tagAtIso).toBe(offerDocument.offeredAtIso);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    markIntroductionSent(NORTH);
    const introduced = (await library(NORTH)).items[0];
    expect(introduced).toMatchObject({ offerState: "introduced", tag: "introduced" });
    expect(Number.isFinite(Date.parse(introduced.tagAtIso))).toBe(true);
    // Nothing of the site: the card carries what a company with no offer reads, and the marks.
    const marked = (await library(NORTH)).items[0], plain = (await library(SOUTH)).items[0];
    expect(Object.keys(marked).sort()).toEqual([...Object.keys(plain), "offerFit", "offerState", "tag", "tagAtIso", "standing"].sort());
    expect(JSON.stringify(marked)).not.toMatch(/QUOKKA|owner@/);
  });

  it("marks a job whose site asked for the offer", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect((await library(NORTH)).items[0]).toMatchObject({ offerState: "asked" });
  });

  // C2-5 and C2-4 (owner-approved, 2026-11-30): the home counted jobs already answered and never said what waits on the
  // company. Each card now carries the company's standing on it, and the home's counts come from those same cards.
  it("says where the company stands on each job, and counts the home's rows from the same cards", async () => {
    const zero = { waiting: 0, firstWaitingJobId: null, newFits: 0, introduced: 0, fitsUnanswered: 0, fits: 0 };
    expect(await library(NORTH)).toMatchObject({ home: zero });
    expect((await library(NORTH)).items[0]).not.toHaveProperty("standing");
    await putOffer(NORTH);
    // Fits, nothing passed: new.
    let listed = await library(NORTH);
    expect(listed.items[0]).toMatchObject({ offerFit: "fits", tag: "fits", standing: "new" });
    expect(listed.home).toEqual({ ...zero, newFits: 1, fitsUnanswered: 1, fits: 1 });
    // The site asks for the offer: waiting on the company's Confirm, and still not answered.
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    listed = await library(NORTH);
    expect(listed.items[0]).toMatchObject({ offerState: "asked", standing: "waiting" });
    expect(listed.home).toEqual({ ...zero, waiting: 1, firstWaitingJobId: ID, fitsUnanswered: 1, fits: 1 });
    // The company asks a question: it answered, so nothing waits on it and the job is not counted as unanswered.
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "needs_something", inputs: "Which pallet size?",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH))).status).toBe(200);
    listed = await library(NORTH);
    expect(listed.items[0]).not.toHaveProperty("standing");
    expect(listed.home).toEqual({ ...zero, fits: 1 });
    // Confirm, and the introduction email has gone: introduced.
    expect((await confirm(NORTH)).status).toBe(200);
    markIntroductionSent(NORTH);
    listed = await library(NORTH);
    expect(listed.items[0]).toMatchObject({ tag: "introduced", standing: "introduced" });
    expect(listed.home).toEqual({ ...zero, introduced: 1, fits: 1 });
    // Another company with no offer: its own standing only, nothing of North's.
    expect(await library(SOUTH)).toMatchObject({ home: zero });
  });

  it("counts a site's request as waiting only while the company may still confirm it", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    // Asked, and unanswered for 14 days: the request has ended and no longer waits on the company.
    const key = `inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`;
    state.docs.set(key, { ...(state.docs.get(key) as Record<string, unknown>), state: "ended", endedAtIso: "2026-11-30T00:00:00.000Z" });
    const listed = await library(NORTH);
    expect(listed.items[0].standing).not.toBe("waiting");
    expect(listed.home.waiting).toBe(0);
  });
});

/* ------------------------------------------------------------------ review after merge (spec 7, 2026-11-28) */

const gate = await import("../utils/jobIntroductionGate");
const introductionDocs = () => docsUnder(`inboundRequests/${ID}/introductions/`);
const billable = () => docsUnder("billableEvents/");
const pilotRequestEmails = () => docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company");
const listTag = async (record: { email: string }) =>
  (await call("GET", "/api/site-worlds/tasks", undefined, signIn(record))).body.items[0]?.offerState;
const companyRow = (record: { email: string }, attempt = 0) => ({ kind: gate.INTRODUCTION_COMPANY_KIND, requestId: ID,
  idempotencyKey: gate.introductionCompanyKey(ID, sha(record.email), attempt) });
/** Blueprint's email to the company definitely failed: the gate cancels the introduction, `company_email_failed` (retryable). */
async function companyEmailFailed(record: { email: string }) {
  await sharedFakeFirestore.runTransaction(async tx => {
    const end = await gate.companyIntroductionEmailEnd(companyRow(record), tx as never);
    end!.failed(tx as never);
  });
}
/**
 * The company is not approved when its email is checked: the gate cancels, `company_not_approved` (not retryable). Its
 * approval ended (a Terms version that stopped counting no longer cancels a pressed introduction: owner, 2026-12-02).
 */
async function companyNotApprovedAtDispatch(record: { email: string }) {
  const key = `robotTeamAccess/${sha(record.email)}`;
  const before = state.docs.get(key) as Record<string, unknown>;
  state.docs.set(key, { ...before, status: "declined" });
  await sharedFakeFirestore.runTransaction(async tx => {
    const check = await gate.introductionEmailCheck(companyRow(record), tx as never);
    expect(check.current).toBe(false);
    check.cancel!(tx as never);
  });
  // Approved again afterwards: the cancelled introduction stays cancelled for its reason.
  state.docs.set(key, before);
}
/** The company's introduction email of this attempt is sent: the introduction is made. */
function markAttemptSent(record: { email: string }, attempt: number) {
  const key = `captureOutbox/${gate.introductionCompanyKey(ID, sha(record.email), attempt)}`;
  state.docs.set(key, { ...(state.docs.get(key) as Record<string, unknown>), status: "sent", sentAtIso: "2026-11-28T13:00:00.000Z" });
}

describe("a site's request that lands while the company sends its offer (fault A)", () => {
  it("is the introduction (the company's Apply is on record): one introduction, one billable event, the request confirmed, and the Apply not changed again", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    const interestKey = `inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`;
    let press: Awaited<ReturnType<typeof requestPilot>> | null = null;
    let applied: unknown = null;
    // The site's press lands after the company's Apply is recorded and before its offer is written.
    seams.afterAnswer = async () => {
      applied = structuredClone(state.docs.get(interestKey));
      press = await requestPilot(offer.offerRef);
    };
    const sent = await sendOffer(NORTH);
    // The company's Apply is on record when the press lands, so the press is the introduction (finding E-9); the Send
    // then finds it made, and says so.
    expect(press!.body, press!.raw).toEqual({ ok: true, requestedAtIso: expect.any(String), introduced: true, introducedAtIso: expect.any(String) });
    expect(sent.body, sent.raw).toEqual({ reason: "already_introduced", error: "You and the site already agreed to meet." });
    expect(introductionDocs()).toHaveLength(1);
    expect(introductionDocs()[0]).toMatchObject({ key: `inboundRequests/${ID}/introductions/${sha(NORTH.email)}`, by: "site",
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(billable()).toHaveLength(1);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "confirmed", requestedAtIso: press!.body.requestedAtIso });
    expect(state.docs.get(requestKey(NORTH))).not.toHaveProperty("origin");
    // The Confirm's Apply repeated the Send's with the same state and details: `recordCompanyAnswer` wrote nothing, and
    // the site heard about the application once.
    expect(state.docs.get(interestKey)).toEqual(applied);
    expect(siteAnsweredEmails()).toHaveLength(1);
    // No request email: the press made the introduction, whose own two emails go.
    expect(pilotRequestEmails()).toEqual([]);
    expect(await listTag(NORTH)).toBe("introduced");
  });
});

describe("a company's Send that commits while the site's press is being recorded (fault A, the other order)", () => {
  // Stress test 2026-11-29, lane E: the site's press read no offer sent, then the company's Send committed (its Apply and
  // its offer as sent) before the press's transaction read the request; the press wrote "requested" over the sent offer.
  it("is the site's Accept: one introduction, one billable event, never a request written over the sent offer", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    const before = new Map([...state.docs].map(([key, value]) => [key, structuredClone(value)]));
    const sent = await sendOffer(NORTH);
    expect(sent.body, sent.raw).toEqual({ ok: true, offeredAtIso: expect.any(String) });
    const committed = new Map([...state.docs].map(([key, value]) => [key, structuredClone(value)]));
    // The store as the press found it first (no offer sent), then the company's Send lands inside the press.
    state.docs.clear();
    for (const [key, value] of before) state.docs.set(key, value);
    seams.atListingRead = () => { state.docs.clear(); for (const [key, value] of committed) state.docs.set(key, structuredClone(value)); };
    const press = await requestPilot(offer.offerRef);
    expect(press.body, press.raw).toMatchObject({ ok: true, introduced: true });
    expect(introductionDocs()).toHaveLength(1);
    expect(billable()).toHaveLength(1);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ origin: "company", state: "confirmed" });
    expect(await listTag(NORTH)).toBe("introduced");
  });
});

// Decision 1 (owner, 2026-11-29; finding I-2): main refuses a press from a browser that never opened an emailed link, but a
// request recorded before that rule was completed by the company's Confirm, giving the company the site's details on a
// press that may have been a stranger's. Such a request now waits, with nothing written, until the site asks again from a
// browser that opened an emailed link; that press records it afresh.
describe("a request recorded before the emailed-link rule", () => {
  /** A request as a press before the rule recorded it: no mark that the press passed the rule, and no revision. */
  async function recordedBeforeTheRule() {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect((await requestPilot(offer.offerRef)).status).toBe(200);
    const { siteProofHeld, offerRevision: _revision, ...before } = state.docs.get(requestKey(NORTH)) as Record<string, any>;
    expect(siteProofHeld).toBe(true);
    state.docs.set(requestKey(NORTH), before);
    return offer;
  }

  it("is not completed by the company's Confirm or Send: nothing written, no introduction, no billable event", async () => {
    await recordedBeforeTheRule();
    const confirmed = await confirm(NORTH);
    expect(confirmed.status, confirmed.raw).toBe(409);
    expect(confirmed.body.error).toBe(PILOT_CONFIRM_SITE_MUST_ASK_AGAIN);
    const sent = await sendOffer(NORTH);
    expect(sent.status, sent.raw).toBe(409);
    expect(sent.body.error).toBe(PILOT_CONFIRM_SITE_MUST_ASK_AGAIN);
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)).toEqual([]);
    expect(billable()).toEqual([]);
    expect(state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`)).toBeUndefined();
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "requested" });
  });

  it("the site's press from a browser that opened an emailed link records it afresh, and the company's Confirm then introduces", async () => {
    const offer = await recordedBeforeTheRule();
    // The site's card reads it as no request, so its button is there to ask again.
    const [card] = (await sitePilot())!.offers;
    expect(card.offerRef).toBe(offer.offerRef);
    expect(card).not.toHaveProperty("request");
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true });
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "requested", siteProofHeld: true, offerRevision: offer.revision });
    // The company was emailed about the first press; the second sends no second email.
    expect(pilotRequestEmails()).toHaveLength(1);
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    expect(billable()).toHaveLength(1);
  });

  it("a press from a browser without the proof still records nothing over it", async () => {
    const offer = await recordedBeforeTheRule();
    const stranger = await call("POST", `/api/site-task-brief/${token()}/pilot-requests`, { offerRef: offer.offerRef,
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: offer.revision });
    expect(stranger.status, stranger.raw).toBe(403);
    expect(state.docs.get(requestKey(NORTH))).not.toHaveProperty("siteProofHeld");
    expect((await confirm(NORTH)).status).toBe(409);
    expect(billable()).toEqual([]);
  });
});

// Owner decision 5, rule 2 (2026-11-29; stress test lane E, E-06): an introduction made from an offer records the offer's
// terms the site pressed beside, as its request holds them, and never an earlier application's estimate; one made from an
// application (Apply, then Accept) keeps the estimate the site read beside Accept. The billable event has no figure.
describe("what an introduction made from an offer records (owner decision 5, 2026-11-29)", () => {
  const AUTO = { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION };
  const ESTIMATE = { chargeModel: "subscription", estimate: { lowUsd: 4000, highUsd: 6000 } };
  const apply = (record: { email: string }) => call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, details: ESTIMATE }, signIn(record));
  const introOf = (record: { email: string }) => state.docs.get(`inboundRequests/${ID}/introductions/${sha(record.email)}`) as Record<string, any>;

  it("records, for an introduction made from an offer, the terms the site pressed beside and never an earlier estimate", async () => {
    // The site presses beside the offer of a company that applied with an estimate first (main's E-9: the press is the
    // introduction; a later Confirm makes nothing more).
    expect((await apply(NORTH)).status).toBe(200);
    await putOffer(NORTH);
    expect((await requestPilot((await sitePilot())!.offers[0].offerRef)).body).toMatchObject({ ok: true });
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    expect(introOf(NORTH)).toMatchObject({ offerTermsAtAccept: OFFER.terms });
    expect(introOf(NORTH)).not.toHaveProperty("estimateAtAccept");
    // Company sends, site accepts: South applied with an estimate first, then sent other terms.
    const southTerms = { ...OFFER.terms, weeks: 3, sitePays: { kind: "nothing" } };
    expect((await apply(SOUTH)).status).toBe(200);
    await putOffer(SOUTH, { ...OFFER, terms: southTerms });
    expect((await sendOffer(SOUTH)).body).toMatchObject({ ok: true });
    const south = (await sitePilot())!.offers.find(offer => offer.company.name === "South Robotics")!;
    expect((await requestPilot(south.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    expect(introOf(SOUTH)).toMatchObject({ offerTermsAtAccept: southTerms });
    expect(introOf(SOUTH)).not.toHaveProperty("estimateAtAccept");
    // The events themselves are unchanged: no figure.
    expect(billable()).toHaveLength(2);
    for (const event of billable()) expect(event.priceUsd).toBeNull();
  });

  it("records the terms for an automatic introduction too", async () => {
    expect((await apply(NORTH)).status).toBe(200);
    await putOffer(NORTH, AUTO);
    expect((await requestPilot((await sitePilot())!.offers[0].offerRef)).body).toMatchObject({ ok: true, introduced: true });
    expect(introOf(NORTH)).toMatchObject({ offerTermsAtAccept: OFFER.terms });
    expect(introOf(NORTH)).not.toHaveProperty("estimateAtAccept");
  });

  it("records the terms for a request the company confirms", async () => {
    await putOffer(NORTH);
    expect((await requestPilot((await sitePilot())!.offers[0].offerRef)).body).toMatchObject({ ok: true });
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    expect(introOf(NORTH)).toMatchObject({ offerTermsAtAccept: OFFER.terms });
    expect(introOf(NORTH)).not.toHaveProperty("estimateAtAccept");
  });

  it("keeps today's record for an introduction made from an application: the estimate the site read beside Accept", async () => {
    expect((await apply(NORTH)).status).toBe(200);
    const answerAtIso = (state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`) as Record<string, any>).updatedAtIso;
    const accept = await call("POST", `/api/site-task-brief/${token()}/introductions`, { alias: "A",
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, answerAtIso }, await siteBrowser());
    expect(accept.body, accept.raw).toMatchObject({ ok: true });
    expect(introOf(NORTH)).toMatchObject({ estimateAtAccept: ESTIMATE });
    expect(introOf(NORTH)).not.toHaveProperty("offerTermsAtAccept");
  });
});

describe("a confirmed request whose introduction was cancelled (fault B)", () => {
  it("for a reason it may be made again after: refused on both pages, the site's button again, one new attempt on its press", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    await requestPilot(offer.offerRef);
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    await companyEmailFailed(NORTH);
    expect(introductionDocs()[0]).toMatchObject({ cancelReason: "company_email_failed", cancelledAtIso: expect.any(String) });
    const card = (await sitePilot())!.offers[0].request;
    expect(card).toMatchObject({ state: "refused", refusal: "company_email_failed", retry: true });
    expect(card).not.toHaveProperty("introducedAtIso");
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "refused", refusal: "company_email_failed" });
    // The site can press again, so the company's line may say the site can still accept.
    expect((await companyPage(NORTH)).pilotRequest).not.toHaveProperty("final");
    expect(await listTag(NORTH)).toBeUndefined();
    // The company's Confirm and Send report the cancelled introduction, and make nothing.
    for (const pressed of [await confirm(NORTH), await sendOffer(NORTH)])
      expect(pressed.body, pressed.raw).toEqual({ ok: true, introduced: false, refusal: "company_email_failed" });
    expect(introductionDocs()).toHaveLength(1);
    expect(billable()).toHaveLength(1);
    // The site's press: one new attempt through `requestIntroduction`. The existing rule: the new attempt has its own
    // billable event; the earlier one stays on record, void. One event counts.
    const again = await requestPilot(offer.offerRef);
    expect(again.body, again.raw).toMatchObject({ ok: true, introduced: true });
    expect(introductionDocs()).toHaveLength(1);
    expect(introductionDocs()[0]).toMatchObject({ attempt: 1 });
    expect(introductionDocs()[0]).not.toHaveProperty("cancelledAtIso");
    expect(billable()).toHaveLength(2);
    expect(billable().filter(event => event.status === "void")).toEqual([expect.objectContaining({ voidReason: "company_email_failed" })]);
    expect(billable().filter(event => event.status !== "void")).toEqual([expect.objectContaining({ attempt: 1, status: "recorded_no_price" })]);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "confirmed", requestedAtIso: again.body.requestedAtIso });
    // A second press changes nothing.
    await requestPilot(offer.offerRef);
    expect(billable()).toHaveLength(2);
    // Being emailed, then introduced with its sheet once the new attempt's company email is sent.
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "confirmed" });
    expect((await sitePilot())!.offers[0].request).not.toHaveProperty("retry");
    markAttemptSent(NORTH, 1);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "confirmed", introducedAtIso: expect.any(String),
      sheet: { terms: OFFER.terms } });
    expect(await listTag(NORTH)).toBe("introduced");
  });

  it("on a sent offer the site accepted: refused, its Accept again, and the press makes one new attempt", async () => {
    await putOffer(NORTH);
    await sendOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    await companyEmailFailed(NORTH);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "refused", origin: "company", refusal: "company_email_failed", retry: true });
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "refused", origin: "company", refusal: "company_email_failed" });
    expect((await sendOffer(NORTH)).body).toEqual({ ok: true, introduced: false, refusal: "company_email_failed" });
    expect(await listTag(NORTH)).not.toBe("introduced");
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    expect(introductionDocs()[0]).toMatchObject({ attempt: 1 });
    expect(billable().filter(event => event.status !== "void")).toHaveLength(1);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ origin: "company", state: "confirmed" });
  });

  it("for a reason it is not made again after: refused on both pages, no button, and no press makes an introduction", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    await requestPilot(offer.offerRef);
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    await companyNotApprovedAtDispatch(NORTH);
    const card = (await sitePilot())!.offers[0].request;
    expect(card).toMatchObject({ state: "refused", refusal: "company_not_approved" });
    expect(card).not.toHaveProperty("retry");
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "refused", refusal: "company_not_approved" });
    expect(await listTag(NORTH)).toBeUndefined();
    for (const pressed of [await confirm(NORTH), await sendOffer(NORTH)])
      expect(pressed.body, pressed.raw).toEqual({ ok: true, introduced: false, refusal: "company_not_approved" });
    // The site's press (a page from before) says it was not made, in the sentence Accept already uses for that reason.
    const press = await requestPilot(offer.offerRef);
    expect(press.body).toEqual({ ok: true, requestedAtIso: expect.any(String), introduced: false, refusal: "company_not_approved",
      error: "This company can no longer be accepted." });
    // A reason with no sentence of its own carries none, and the card reads its own line for an introduction not made.
    const intro = `inboundRequests/${ID}/introductions/${sha(NORTH.email)}`;
    state.docs.set(intro, { ...(state.docs.get(intro) as Record<string, unknown>), cancelReason: "job_not_shared" });
    expect((await requestPilot(offer.offerRef)).body).toEqual({ ok: true, requestedAtIso: expect.any(String), introduced: false,
      refusal: "job_not_shared" });
    state.docs.set(intro, { ...(state.docs.get(intro) as Record<string, unknown>), cancelReason: "company_not_approved" });
    // The site has no button, so the company's page is told the refusal is final and does not say the site can accept.
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "refused", refusal: "company_not_approved", final: true });
    expect(introductionDocs()).toHaveLength(1);
    expect(introductionDocs()[0]).toMatchObject({ cancelReason: "company_not_approved" });
    expect(introductionDocs()[0]).not.toHaveProperty("attempt");
    expect(billable()).toEqual([expect.objectContaining({ status: "void" })]);
    expect(state.docs.get(requestKey(NORTH))).toMatchObject({ state: "confirmed" });
  });

  it("made at once by the company's switch follows the same rule", async () => {
    await putOffer(NORTH, { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION });
    const [offer] = (await sitePilot())!.offers;
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    await companyEmailFailed(NORTH);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "refused", refusal: "company_email_failed", retry: true });
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "refused", refusal: "company_email_failed" });
    expect((await confirm(NORTH)).body).toEqual({ ok: true, introduced: false, refusal: "company_email_failed" });
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    expect(introductionDocs()[0]).toMatchObject({ attempt: 1 });
    expect(billable().filter(event => event.status !== "void")).toHaveLength(1);
  });

  it("while its introduction stands, is unchanged: being emailed until the company's email is sent, then introduced with its sheet", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    await confirm(NORTH);
    const pending = (await sitePilot())!.offers[0].request;
    expect(pending).toMatchObject({ state: "confirmed" });
    for (const field of ["introducedAtIso", "sheet", "refusal", "retry"]) expect(pending).not.toHaveProperty(field);
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "confirmed" });
    expect((await companyPage(NORTH)).pilotRequest).not.toHaveProperty("introducedAtIso");
    expect((await confirm(NORTH)).body).toEqual({ ok: true, introduced: true });
    expect(await listTag(NORTH)).toBe("introduced");
    markIntroductionSent(NORTH);
    expect((await sitePilot())!.offers[0].request).toMatchObject({ state: "confirmed", introducedAtIso: expect.any(String),
      sheet: { terms: OFFER.terms } });
    expect((await companyPage(NORTH)).pilotRequest).toMatchObject({ state: "confirmed", introducedAtIso: expect.any(String) });
    expect(billable()).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ Part 2: the site is told an offer fits */

const notice = await import("../utils/siteOfferNotice");
const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
const offerNotices = () => docsUnder("captureOutbox/").filter(row => row.kind === "site_offers_fit");
const noticeCurrent = (row: Record<string, any>) => sharedFakeFirestore.runTransaction(tx => notice.siteOfferNoticeIsCurrent(row as never, tx as never));

describe("the site's one email when a deployment offer fits its job", () => {
  it("is queued once per job, to the site, naming no company and holding no figure", async () => {
    await putOffer(NORTH);
    expect(await notice.queueSiteOfferNotice(ID)).toMatchObject({ queued: true });
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "already_queued" });
    const rows = offerNotices();
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row).toMatchObject({ key: `captureOutbox/site_offers_fit:${ID}`, idempotencyKey: `site_offers_fit:${ID}`, to: SITE.email,
      status: "pending", subject: "A deployment offer fits your job" });
    expect(row.body).toContain("At least one deployment company we approved has an offer for a job like yours. The match is on paper. "
      + "See its terms and ask for it on your job page.");
    expect(row.body).toContain("This link opens your job without a password, so please don't forward it.\n\nOpen your job:\n");
    // The job's private owner link, built as the reply reminder builds it, and nothing after it.
    const link = row.body.split("\n").pop()!;
    expect(row.body).toBe(notice.siteOfferNoticeCopy(link).body);
    expect(verifyCaptureUploadToken(decodeURIComponent(link.split("/").pop()!.split(/[?#]/)[0]))).toMatchObject({ requestId: ID, scope: "owner" });
    // It lands on the offers that fit (owner, 2026-11-30; X-8).
    expect(link).toMatch(/\/capture-upload\/[^/?#\s]+#offers$/);
    expect(row.body).not.toMatch(/North|Robotics|north\.example|\$|\d+ weeks|5,000|8,000|\bpilot\b/i);
    expect(priceFindings(`${row.subject}\n${row.body}`)).toEqual([]);
    expect(jobDoc().site_offer_notice).toMatchObject({ schemaVersion: 1, queuedAtIso: expect.any(String) });
  });

  it("is queued right after the job is first sent to companies when an offer already fits", async () => {
    await putOffer(NORTH);
    const sent = await sendJobToApprovedCompanies(ID);
    expect(sent.sent).toBe(true);
    expect(offerNotices()).toHaveLength(1);
  });

  it("is not queued when no offer fits, the site acted on offers, or met a company", async () => {
    await putOffer(SOUTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "no_offer_fits" });
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "offers_acted_on" });
    state.docs.delete(requestKey(NORTH));
    await sendOffer(NORTH);
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "offers_acted_on" });
    state.docs.delete(requestKey(NORTH));
    state.docs.set(`inboundRequests/${ID}/introductions/${sha(SOUTH.email)}`, { alias: "B", requestedAtIso: "2026-11-28T00:00:00.000Z" });
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "introduced" });
    expect(offerNotices()).toEqual([]);
    expect(jobDoc()).not.toHaveProperty("site_offer_notice");
  });

  it("is not queued for a withdrawn job, an internal test job, or a site with no usable address or a suppressed one", async () => {
    await putOffer(NORTH);
    const job = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...job, request: { ...job.request, consent_attestation: { ...V6, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } });
    expect((await notice.queueSiteOfferNotice(ID)).queued).toBe(false);
    state.docs.set(`inboundRequests/${ID}`, { ...job, internal_test: { label: "test", created_at_iso: "2026-11-28T00:00:00.000Z" } });
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "internal_test_job" });
    state.docs.set(`inboundRequests/${ID}`, { ...job, contact: { email: "encrypted:not-an-address" } });
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "no_site_email" });
    state.docs.set(`inboundRequests/${ID}`, job);
    state.docs.set(`email_suppressions/${SITE.email}`, { global_suppressed: true });
    expect(await notice.queueSiteOfferNotice(ID)).toEqual({ queued: false, reason: "suppressed" });
    expect(offerNotices()).toEqual([]);
    expect(jobDoc()).not.toHaveProperty("site_offer_notice");
  });

  // X-4 (owner-approved 2026-11-30): the site's page lists the offers that fit; once the site opened it after the fit was
  // found, the email would tell it what it saw, so it is not delivered (checked at dispatch, as other notices are).
  it("is not delivered once the site opened its job page after the fit was found, and waits before its first try", async () => {
    await putOffer(NORTH);
    // A page read before the fit was found records nothing.
    await siteStatus();
    expect(jobDoc()).not.toHaveProperty("site_offer_notice");
    const queued = await notice.queueSiteOfferNotice(ID);
    expect(queued).toMatchObject({ queued: true });
    const [row] = offerNotices();
    expect(row.nextAttemptAtMs).toBe(Date.parse((queued as { queuedAtIso: string }).queuedAtIso) + notice.SITE_OFFER_NOTICE_HOLD_MS);
    expect(await noticeCurrent(row)).toBe(true);
    // A film-only link is not the site's job page.
    expect((await call("GET", `/api/site-task-brief/${token("film")}/status`)).status).toBe(200);
    await vi.waitFor(async () => expect(await noticeCurrent(row)).toBe(true));
    expect(jobDoc().site_offer_notice).not.toHaveProperty("seenAtIso");
    // The site opens its page: the offers are in front of it, and the email is not sent.
    const page = await siteStatus();
    expect(page.body.companyStatus.pilotOffers.offers).toHaveLength(1);
    await vi.waitFor(() => expect(jobDoc().site_offer_notice).toMatchObject({ seenAtIso: expect.any(String) }));
    expect(await noticeCurrent(row)).toBe(false);
    const { deliverOutbox } = await import("../utils/captureOutbox");
    state.docs.set(row.key, { ...(state.docs.get(row.key) as Record<string, unknown>), nextAttemptAtMs: 0 });
    await deliverOutbox({ limit: 50 });
    expect(offerNotices()[0]).toMatchObject({ status: "cancelled" });
  });

  it("is cancelled at dispatch once it stops being true", async () => {
    await putOffer(NORTH);
    await notice.queueSiteOfferNotice(ID);
    const [row] = offerNotices();
    expect(await noticeCurrent(row)).toBe(true);
    expect(await noticeCurrent({ ...row, to: "someone@else.example" })).toBe(false);
    expect(await noticeCurrent({ ...row, idempotencyKey: "site_offers_fit:other" })).toBe(false);
    const job = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, { ...job, operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } });
    expect(await noticeCurrent(row)).toBe(false);
    state.docs.set(`inboundRequests/${ID}`, job);
    await sendOffer(NORTH);
    expect(await noticeCurrent(row)).toBe(false);
    state.docs.delete(requestKey(NORTH));
    expect(await noticeCurrent(row)).toBe(true);
    await putOffer(NORTH, { ...OFFER, published: false });
    expect(await noticeCurrent(row)).toBe(false);
    // Any other kind is not this check's to decide.
    expect(await noticeCurrent({ ...row, kind: "company_answered" })).toBe(true);
  });

  it("marks the sweep due when a company publishes or changes a published offer, never for a paused one", async () => {
    await putOffer(NORTH, { ...OFFER, published: false });
    expect(state.docs.get("automationState/siteOfferNotices")).toBeUndefined();
    await putOffer(NORTH);
    expect(state.docs.get("automationState/siteOfferNotices")).toMatchObject({ dueAtIso: expect.any(String) });
  });

  it("walks the shared jobs a page a pass with its cursor, skips marked jobs, clears the due mark on wrap, and costs one read idle", async () => {
    const OTHER = "req-a-marked";
    state.docs.set(`inboundRequests/${OTHER}`, { ...jobDoc(), requestId: OTHER, site_offer_notice: { schemaVersion: 1, queuedAtIso: "2026-11-27T00:00:00.000Z" } });
    await putOffer(NORTH);
    const clock = { now: new Date("2026-11-28T12:00:00.000Z") };
    const now = () => clock.now;
    expect(await notice.sweepSiteOfferNotices(1, now)).toMatchObject({ walked: true, examined: 0, wrapped: false });
    expect(state.docs.get("automationState/siteOfferNotices")).toMatchObject({ after: OTHER });
    expect(await notice.sweepSiteOfferNotices(1, now)).toMatchObject({ walked: true, examined: 1, queued: 1, wrapped: false });
    expect(offerNotices()).toHaveLength(1);
    // A company changes its offer during the walk: that later change is kept for the next walk.
    state.docs.set("automationState/siteOfferNotices", { ...(state.docs.get("automationState/siteOfferNotices") as Record<string, unknown>),
      dueAtIso: "2026-11-28T12:30:00.000Z" });
    expect(await notice.sweepSiteOfferNotices(1, now)).toMatchObject({ walked: true, examined: 0, wrapped: true });
    expect(state.docs.get("automationState/siteOfferNotices")).toMatchObject({ after: null, dueAtIso: "2026-11-28T12:30:00.000Z",
      lastWalkEndedAtIso: "2026-11-28T12:00:00.000Z" });
    // The next walk answers it and clears it on wrap.
    clock.now = new Date("2026-11-28T13:00:00.000Z");
    for (let pass = 0; pass < 3; pass += 1) await notice.sweepSiteOfferNotices(1, now);
    expect(state.docs.get("automationState/siteOfferNotices")).not.toHaveProperty("dueAtIso");
    expect(offerNotices()).toHaveLength(1);
    // Idle: one read, nothing else.
    const docSpy = vi.spyOn(sharedFakeFirestore, "doc");
    const collectionSpy = vi.spyOn(sharedFakeFirestore, "collection");
    const txSpy = vi.spyOn(sharedFakeFirestore, "runTransaction");
    try {
      expect(await notice.sweepSiteOfferNotices(1, now)).toMatchObject({ walked: false });
      expect(docSpy).toHaveBeenCalledTimes(1);
      expect(collectionSpy).not.toHaveBeenCalled();
      expect(txSpy).not.toHaveBeenCalled();
    } finally { docSpy.mockRestore(); collectionSpy.mockRestore(); txSpy.mockRestore(); }
    // Six hours after the last walk ended, it walks again.
    clock.now = new Date("2026-11-28T19:30:00.000Z");
    expect((await notice.sweepSiteOfferNotices(1, now)).walked).toBe(true);
  });

  it("does nothing in a pull request preview", async () => {
    await putOffer(NORTH);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    expect(await notice.sweepSiteOfferNotices()).toMatchObject({ walked: false, examined: 0 });
    expect(await notice.queueSiteOfferNoticeSoon(ID)).toBeNull();
    expect(offerNotices()).toEqual([]);
    expect(state.docs.get("automationState/siteOfferNotices")).toMatchObject({ dueAtIso: expect.any(String) });
  });
});

/**
 * Stress test 2026-11-29 (J-17, E-8): an introduction is made three ways, and both emails and the Applicants line said
 * "applied ... you accepted" on every one. Each now says what happened, in one sentence; who receives what, the details
 * and the one billable event are as before.
 */
describe("the introduction's words, by how it was made", () => {
  const AUTO_OFFER = { ...OFFER, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION };
  const rows = () => ({ company: docsUnder("captureOutbox/").find(row => row.kind === "introduction_made_company")!,
    site: docsUnder("captureOutbox/").find(row => row.kind === "introduction_made_site")! });
  async function introducedEntry() {
    markIntroductionSent(NORTH);
    return (await siteStatus()).body.companyStatus.companies.entries.find((row: Record<string, any>) => row.company) as Record<string, any>;
  }
  async function expectOneIntroduction() {
    const { company, site } = rows();
    expect(company.to).toBe(NORTH.email);
    expect(site.to).toBe(SITE.email);
    expect(site.body).toContain(`Email: ${NORTH.email}`);
    expect(company.body).toContain(`Email: ${SITE.email}`);
    expect(docsUnder("billableEvents/")).toHaveLength(1);
    // The fixture's job id and address say "pilot"; the words never do.
    expect(`${company.subject}\n${company.body}\n${site.body}`.split("\n").filter(line => !/https?:|@/.test(line)).join(" ")).not.toMatch(/pilot/i);
  }

  it("the site accepted the company's application: applied, and accepted", async () => {
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH))).status).toBe(200);
    const answered = (await siteStatus()).body.companyStatus.companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
    expect((await call("POST", `/api/site-task-brief/${token()}/introductions`, { alias: answered.alias,
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, answerAtIso: answered.atIso }, await siteBrowser())).status).toBe(200);
    const { company, site } = rows();
    expect(company.subject).toBe("A site accepted your application");
    expect(company.body).toContain("You applied to a job on Blueprint, and the site accepted your application. Here are its details:");
    expect(site.body.split("\n")[0]).toBe("North Robotics applied to your job, and you accepted them.");
    await expectOneIntroduction();
    expect(await introducedEntry()).not.toHaveProperty("introductionPath");
  });

  it("the site asked for the offer and the company confirmed: asked, and confirmed", async () => {
    await putOffer(NORTH);
    await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    const { company, site } = rows();
    expect(company.subject).toBe("You agreed to meet a site that asked for your offer");
    expect(company.body).toContain("A site asked for your deployment offer on Blueprint, and you confirmed. Here are its details:");
    expect(company.body).not.toMatch(/accepted your application/);
    expect(site.body.split("\n")[0]).toBe("You asked North Robotics for their deployment offer, and they confirmed.");
    expect(site.body).not.toMatch(/applied to your job|you accepted/);
    await expectOneIntroduction();
    expect(docsUnder(`inboundRequests/${ID}/introductions/`)[0]).toMatchObject({ path: "asked" });
    expect((await introducedEntry()).introductionPath).toBe("asked");
  });

  it("the company sent its offer and the site accepted it: sent, and accepted", async () => {
    await putOffer(NORTH);
    expect((await sendOffer(NORTH)).status).toBe(200);
    expect((await requestPilot((await sitePilot())!.offers[0].offerRef)).body).toMatchObject({ ok: true, introduced: true });
    const { company, site } = rows();
    expect(company.subject).toBe("A site accepted your deployment offer");
    expect(company.body).toContain("You sent your deployment offer to a job on Blueprint, and the site accepted it. Here are its details:");
    expect(site.body.split("\n")[0]).toBe("North Robotics sent you their deployment offer, and you accepted it.");
    await expectOneIntroduction();
    expect((await introducedEntry()).introductionPath).toBe("sent");
  });

  it("the site asked and the company had said to introduce it at once: asked, and agreed in advance", async () => {
    await putOffer(NORTH, AUTO_OFFER);
    expect((await requestPilot((await sitePilot())!.offers[0].offerRef)).body).toMatchObject({ ok: true, introduced: true });
    const { company, site } = rows();
    expect(company.subject).toBe("You agreed to meet a site that asked for your offer");
    expect(company.body).toContain("A site asked for your deployment offer on Blueprint, and you had already agreed to meet when a site asks. Here are its details:");
    expect(site.body.split("\n")[0]).toBe("You asked North Robotics for their deployment offer, and they had already agreed to meet when a site asks.");
    expect(site.body).not.toMatch(/applied to your job|you accepted/);
    await expectOneIntroduction();
    expect((await introducedEntry()).introductionPath).toBe("auto");
  });
});

// Owner, 2026-12-06: what the site pays in the units AI-robot companies charge in (per robot-hour, per item, a minimum of
// robot-hours a month, a one-time set-up). A change to any of them is a change of terms, as a change of `sitePays` always
// was; an offer and a request saved before read and hash exactly as they did.
describe("what the site pays and the offer's robots (an option for the owner, 2026-12-06)", () => {
  // "we dont need to reinvent the wheel here - just copy the ui/ux of how robowork does it": the robots each with their
  // own rates (`by_robot`, read from `terms.fleet`), and per item and a one-time set-up beside the first three ways.
  const DIGIT = { name: "Digit", maker: "Agility Robotics", kind: "humanoid", rates: { day: 120, week: 700, month: 2500 }, minDays: 5,
    runs: ["operator", "remote_help"] };
  const TOTE = { name: "Tote runner", kind: "mobile_arm", rates: { hour: 18.5 }, runs: ["on_its_own"] };
  const FLEET = [DIGIT, TOTE];
  const BY_ROBOT = { kind: "by_robot" };
  const offerKey = (record: { email: string }) => `pilotOffers/${sha(record.email)}`;
  const withPays = (sitePays: unknown, extra: Record<string, unknown> = {}, fleet?: unknown) => ({ ...OFFER, ...extra,
    terms: { ...OFFER.terms, sitePays, ...(fleet === undefined ? {} : { fleet }) } });
  const AUTO = { autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION };
  const SITE_PAYS_REFUSED = "Enter what the site pays in US dollars, with at most two decimals and the lower amount first, or choose Nothing.";
  const FLEET_REFUSED = "Check your robots: up to 5, each named in up to 40 characters, its rates in US dollars with at most two decimals, "
    + "a minimum booking in whole days from 1 to 365, and rates only when you charge by your robots' rates.";
  const UNREAD = "Your deployment offer could not be read. Reload the page and send it again.";
  // The digests of offers saved before this change, computed with the code at 510f359 (before it) and pinned.
  const BEFORE = {
    once: "d5ddc6793356c0ccf26e90d4278e0958d5e254351b99ed92bbf8ebb2e5cb057a",
    monthly: "4776b9d3044ed509a32d7efa4e8feb28ee1e55dba7a0397497fb63f9b017abfd",
    nothing: "86548e467483eadf01b5c47952c4ab4276b51b147e5a7f62f8fc037f7bcf6918",
  };
  afterEach(() => setAutoIntroduceOfferedForTests(true));

  it("saves the robots with their own rates, a per-item range in cents, and a set-up, and reads them back in one key order", async () => {
    const robots = await putOffer(NORTH, withPays({ ...BY_ROBOT, setUp: 10000 }, {}, [{ runs: ["remote_help", "operator"], minDays: 5,
      rates: { month: 2500, week: 700, day: 120 }, kind: "humanoid", maker: "Agility  Robotics", name: " Digit " }, TOTE]));
    expect(robots.status, robots.raw).toBe(200);
    expect(robots.body.offer.terms.sitePays).toEqual({ kind: "by_robot", setUp: 10000 });
    expect(JSON.stringify(state.docs.get(offerKey(NORTH))!.terms.fleet)).toBe(JSON.stringify(FLEET));
    expect((await sitePilot())!.offers[0].offer.terms.fleet).toEqual(FLEET);
    const pick = await putOffer(NORTH, withPays({ kind: "per_item", low: 0.05, high: 0.12 }));
    expect(pick.status, pick.raw).toBe(200);
    expect(state.docs.get(offerKey(NORTH))!.terms).not.toHaveProperty("fleet");
    expect(state.docs.get(offerKey(NORTH))!.terms.sitePays).toEqual({ kind: "per_item", low: 0.05, high: 0.12 });
    // Robots without rates beside another way: their names, kinds and how they work.
    const monthly = await putOffer(NORTH, withPays({ kind: "monthly", low: 2500, high: 2500, setUp: 15000 }, {}, [{ name: "Digit", kind: "humanoid",
      runs: ["operator"] }]));
    expect(monthly.status, monthly.raw).toBe(200);
    expect((await sitePilot())!.offers[0].offer.terms).toMatchObject({ sitePays: { kind: "monthly", low: 2500, high: 2500, setUp: 15000 },
      fleet: [{ name: "Digit", kind: "humanoid", runs: ["operator"] }] });
  });

  it("refuses an unknown way, a figure out of bounds, a set-up with nothing, and robots not well formed or priced beside another way", async () => {
    for (const sitePays of [{ kind: "per_hour", low: 14, high: 18 }, { kind: "per_robot_hour", low: 14, high: 18 },
      { kind: "per_item", low: 0.001, high: 0.12 }, { kind: "once", low: 5000, high: 8000, setUp: 10000001 }, { kind: "nothing", setUp: 10000 },
      { kind: "per_item", low: 0.05, high: 0.12, minMonthHours: 80 }, { kind: "monthly", low: 900, high: 900, deposit: 8000 }]) {
      const refused = await putOffer(NORTH, withPays(sitePays));
      expect(refused.status, JSON.stringify(sitePays)).toBe(400);
      expect([SITE_PAYS_REFUSED, UNREAD], JSON.stringify(sitePays)).toContain(refused.body.error);
    }
    for (const [sitePays, fleet] of [[BY_ROBOT, undefined], [BY_ROBOT, []], [BY_ROBOT, [{ kind: "arm" }]],
      [{ kind: "once", low: 5000, high: 8000 }, [TOTE]], [{ kind: "nothing" }, [{ kind: "arm", minDays: 3 }]],
      [BY_ROBOT, Array.from({ length: 6 }, () => TOTE)], [BY_ROBOT, [{ ...TOTE, kind: "drone" }]], [BY_ROBOT, [{ ...TOTE, name: "x".repeat(41) }]],
      [BY_ROBOT, [{ ...TOTE, name: "<b>Arm</b>" }]], [BY_ROBOT, [{ ...TOTE, rates: { hour: 10000.01 } }]], [BY_ROBOT, [{ ...TOTE, rates: { hour: 1.005 } }]],
      [BY_ROBOT, [{ ...TOTE, rates: { year: 10 } }]], [BY_ROBOT, [{ ...TOTE, minDays: 366 }]], [BY_ROBOT, [{ ...TOTE, runs: ["teleport"] }]],
      [BY_ROBOT, [{ ...TOTE, price: 5 }]]] as const) {
      const refused = await putOffer(NORTH, withPays(sitePays, {}, fleet));
      expect(refused.status, JSON.stringify([sitePays, fleet])).toBe(400);
      expect([FLEET_REFUSED, UNREAD, SITE_PAYS_REFUSED], JSON.stringify([sitePays, fleet])).toContain(refused.body.error);
    }
    expect(state.docs.get(offerKey(NORTH))).toBeUndefined();
    expect((await putOffer(NORTH, withPays(BY_ROBOT, {}, [{ ...TOTE, rates: { hour: 10000.01 } }]))).body.error).toBe(FLEET_REFUSED);
  });

  it("screens each robot's name and maker as a model name is, and refuses contact details in them", async () => {
    for (const robot of [{ ...TOTE, name: "sales@north.example" }, { ...TOTE, maker: "Call 512 555 0142" }, { ...TOTE, name: "north.example/arm" }]) {
      const refused = await putOffer(NORTH, withPays(BY_ROBOT, {}, [robot]));
      expect(refused.status, JSON.stringify(robot)).toBe(400);
      expect(refused.body.error).toBe("Leave out email addresses, phone numbers, links and people's names: a site gets your contact details only once you both agree to meet.");
    }
    expect(state.docs.get(offerKey(NORTH))).toBeUndefined();
  });

  it("reads and hashes an offer saved before exactly as before, and keeps a request's snapshot of it as it was", async () => {
    for (const [name, sitePays] of [["once", OFFER.terms.sitePays], ["monthly", { kind: "monthly", low: 900, high: 900 }],
      ["nothing", { kind: "nothing" }]] as const) {
      const saved = await putOffer(NORTH, withPays(sitePays));
      expect(saved.body.offer.revision, name).toBe(BEFORE[name]);
      expect(state.docs.get(offerKey(NORTH))!.terms.sitePays, name).toEqual(sitePays);
      expect((await sitePilot())!.offers[0].revision, name).toBe(BEFORE[name]);
    }
    // The offer as it was saved before this change: the same record, the same revision on the site's card and the form.
    expect((await putOffer(NORTH)).status).toBe(200);
    expect(state.docs.get(offerKey(NORTH))).toMatchObject({ terms: OFFER.terms, revision: BEFORE.once });
    expect((await sitePilot())!.offers[0].revision).toBe(BEFORE.once);
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body.offer.revision).toBe(BEFORE.once);
    // The site asks: the request's snapshot is the old terms with no new key, under the same revision.
    const asked = await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect(asked.status, asked.raw).toBe(200);
    const request = state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)!;
    expect(request.offerRevision).toBe(BEFORE.once);
    expect(JSON.stringify(request.offerSnapshot.terms.sitePays)).toBe('{"kind":"once","low":5000,"high":8000}');
    expect((await companyPage(NORTH)).pilotRequest.terms.sitePays).toEqual(OFFER.terms.sitePays);
    expect((await sitePilot())!.offers[0].revision).toBe(BEFORE.once);
  });

  it("treats a change of any robot's rate, minimum, name or way of working, and of the set-up, as a change of terms", async () => {
    setAutoIntroduceOfferedForTests(true);
    const first = await putOffer(NORTH, withPays(BY_ROBOT, AUTO, FLEET));
    expect(first.status, first.raw).toBe(200);
    expect(first.body.offer.autoIntroduceActs).toBe(true);
    const [seen] = (await sitePilot())!.offers;
    expect(seen.introducesAtOnce).toBe(true);
    for (const [sitePays, fleet] of [[BY_ROBOT, [{ ...DIGIT, rates: { ...DIGIT.rates, day: 130 } }, TOTE]], [BY_ROBOT, [{ ...DIGIT, minDays: 7 }, TOTE]],
      [BY_ROBOT, [DIGIT, { ...TOTE, runs: ["operator"] }]], [BY_ROBOT, [DIGIT, { ...TOTE, name: "Tote runner 2" }]], [BY_ROBOT, [DIGIT]],
      [{ ...BY_ROBOT, setUp: 12000 }, FLEET], [{ kind: "monthly", low: 900, high: 900 }, [{ name: "Digit", kind: "humanoid" }]]] as const) {
      const saved = await putOffer(NORTH, withPays(sitePays, {}, fleet));
      expect(saved.status, saved.raw).toBe(200);
      expect(saved.body.offer.revision, JSON.stringify(fleet)).not.toBe(first.body.offer.revision);
      // The agreement in advance was given for the offer as it was: it waits for the company's Confirm, as for any change.
      expect(saved.body.offer.autoIntroduceActs, JSON.stringify(fleet)).toBe(false);
      expect((await sitePilot())!.offers[0]).not.toHaveProperty("introducesAtOnce");
      // A press from the page read before is refused, writing nothing.
      const stale = await call("POST", `/api/site-task-brief/${token()}/pilot-requests`, { offerRef: seen.offerRef,
        statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: seen.revision }, await siteBrowser());
      expect(stale.status, stale.raw).toBe(409);
      expect(stale.body.reason).toBe("offer_changed");
    }
    // Back to the terms as they were: the same revision, and the agreement acts again.
    const back = await putOffer(NORTH, withPays(BY_ROBOT, {}, FLEET));
    expect(back.body.offer.revision).toBe(first.body.offer.revision);
    expect(back.body.offer.autoIntroduceActs).toBe(true);
  });

  it("keeps a site's request snapshot of the robots as they were when it asked", async () => {
    expect((await putOffer(NORTH, withPays(BY_ROBOT, {}, FLEET))).status).toBe(200);
    const asked = await requestPilot((await sitePilot())!.offers[0].offerRef);
    expect(asked.status, asked.raw).toBe(200);
    expect((await putOffer(NORTH, withPays(BY_ROBOT, {}, [{ ...DIGIT, rates: { day: 999 } }]))).status).toBe(200);
    const request = state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)!;
    expect(request.offerSnapshot.terms.fleet).toEqual(FLEET);
    expect((await companyPage(NORTH)).pilotRequest.terms.fleet).toEqual(FLEET);
  });

  it("does not change which offers fit which jobs", async () => {
    for (const [sitePays, fleet] of [[BY_ROBOT, FLEET], [{ kind: "per_item", low: 0.05, high: 0.12 }, undefined], [{ kind: "nothing" }, [{ kind: "cleaning" }]]] as const) {
      expect((await putOffer(NORTH, withPays(sitePays, {}, fleet))).status).toBe(200);
      expect((await sitePilot())!.offers.map(offer => offer.unknown), JSON.stringify(sitePays)).toEqual([[]]);
    }
  });
});

/* ------------------------------------------------------------------ why it fits, and what to check on the visit */

// Spec 2026-12-09, "AI in the middle", part D: plain code from the fit rule's own checks, no model.
describe("why an offer fits, and what to check on the visit", () => {
  const SITE_CHECKS = ["Floor space: they ask you to provide it.", "Power: they ask you to provide it."];
  const COMPANY_CHECKS = ["Floor space: your offer asks the site for it, and the site has not said it has it.",
    "Power: your offer asks the site for it, and the site has not said it has it."];

  it("goes with the site's offer that fits, built from the checks that passed, with the site's answers", async () => {
    await putOffer(NORTH);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.fitLines.why).toEqual(expect.arrayContaining(["They take up to 25 kg. You answered: 5 to 15 kg (11 to 33 lb).",
      "They work in Texas, where your job is."]));
    expect(offer.fitLines.checks).toEqual(SITE_CHECKS);
    // Under `.1` the company's past work is not public: no past-work line.
    expect(offer.fitLines).not.toHaveProperty("pastWork");
  });

  it("goes with the offer an applicant's card carries, a request on record included", async () => {
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "site-owner-uid", poster_account_verified: true });
    await putOffer(NORTH);
    expect((await sendOffer(NORTH)).body).toMatchObject({ ok: true });
    const page = (await siteStatus()).body;
    const applicant = page.companyStatus.companies.entries.find((entry: Record<string, unknown>) => entry.kind === "answered");
    const offer = page.companyStatus.pilotOffers.offers.find((entry: { offerRef: string }) => entry.offerRef === applicant.offerRef);
    expect(offer).toMatchObject({ request: { origin: "company" }, fitLines: { checks: SITE_CHECKS } });
    expect(offer.fitLines.why).toContain("They work in Texas, where your job is.");
  });

  it("goes beside the company's own offer on its job page, before and after a request, and leaves pilotOfferFit as it was", async () => {
    await putOffer(NORTH);
    const page = await companyPage(NORTH);
    expect(page.pilotOfferFit).toEqual({ terms: OFFER.terms });
    expect(page.fitLines.why).toEqual(expect.arrayContaining(["Your offer takes up to 25 kg. The site answered: 5 to 15 kg (11 to 33 lb).",
      "Your offer covers Texas, where this job is."]));
    expect(page.fitLines.checks).toEqual(COMPANY_CHECKS);
    expect(JSON.stringify(page.fitLines)).not.toMatch(/You |They |claim/);
    expect((await sendOffer(NORTH)).body).toMatchObject({ ok: true });
    const after = await companyPage(NORTH);
    expect(after).not.toHaveProperty("pilotOfferFit");
    expect(after.fitLines.checks).toEqual(COMPANY_CHECKS);
    // Another company's page, whose offer does not fit: no lines.
    await putOffer(SOUTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    expect(await companyPage(SOUTH)).not.toHaveProperty("fitLines");
  });

  it("describes the company's current offer, not an ended request's old terms", async () => {
    await putOffer(NORTH);
    expect((await requestPilot((await sitePilot())!.offers[0].offerRef)).body).toMatchObject({ ok: true });
    expect((await companyPage(NORTH)).fitLines.why).toContain("Your offer takes up to 25 kg. The site answered: 5 to 15 kg (11 to 33 lb).");
    // The request ends unanswered; the company then raises its limit and drops what it asked the site for.
    state.docs.set(requestKey(NORTH), { ...(state.docs.get(requestKey(NORTH)) as Record<string, unknown>), state: "ended",
      endedAtIso: "2026-12-01T00:00:00.000Z" });
    expect((await putOffer(NORTH, { ...OFFER, limits: { ...OFFER.limits, maxKg: 40 },
      terms: { ...OFFER.terms, siteProvides: [] } })).status).toBe(200);
    const page = await companyPage(NORTH);
    expect(page.pilotOfferFit.terms.siteProvides).toEqual([]);
    expect(page.fitLines.why).toContain("Your offer takes up to 40 kg. The site answered: 5 to 15 kg (11 to 33 lb).");
    expect(JSON.stringify(page.fitLines)).not.toMatch(/25 kg|Floor space|Power/);
  });

  it("gives the site the company's past work only while its public page exists", async () => {
    const { modelPassFindsNothing, resetFreeTextScreeningForTests } = await import("./helpers/freeTextScreening");
    modelPassFindsNothing();
    try {
      const work = [{ kind: "palletizing", robot: "arm", year: 2025, line: "Palletized mixed cartons at a beverage plant.", url: null },
        { kind: "pick_and_place", robot: "arm", year: 2025, line: "Picked parts into kits at a plant.", url: null }];
      expect((await putOffer(NORTH, { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_2_VERSION, pastWork: work })).status).toBe(200);
      expect((await sendOffer(NORTH)).body).toMatchObject({ ok: true });
      const card = async () => (await sitePilot())!.offers.find(offer => offer.company.name === "North Robotics")!;
      expect((await card()).fitLines.pastWork).toMatch(/^They say they have done this before: “.+” \(2025\)\. Their own claim; Blueprint has not checked it\.$/);
      // Blueprint withdraws the company's approval: its public page is gone, and so is the past-work line on the card.
      state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, status: "applied" });
      const after = await card();
      expect(after).toMatchObject({ request: { origin: "company" } });
      expect(after.fitLines ?? {}).not.toHaveProperty("pastWork");
    } finally { resetFreeTextScreeningForTests(); }
  });

  it("quotes the site to a company only where the screened description it is sent holds the words", async () => {
    // The raw description names the site's business; the screening takes the name out of what the company reads.
    state.docs.set(`siteTaskBriefs/${ID}`, { ...(state.docs.get(`siteTaskBriefs/${ID}`) as Record<string, unknown>),
      summary: "Wombat Bakery stacks crates up to 20 kg onto the pallet" });
    const job = jobDoc();
    const withQuote = (words: string) => state.docs.set(`inboundRequests/${ID}`, { ...job,
      contact: { ...job.contact, company: "encrypted:Wombat Bakery" },
      job_facts: { ...job.job_facts, maxLoadedWeightKg: "20", fromDescription: { maxLoadedWeightKg: words } } });
    // The model pass finds nothing more than the deterministic one, which takes the site's own name out.
    const { modelPassFindsNothing, resetFreeTextScreeningForTests } = await import("./helpers/freeTextScreening");
    modelPassFindsNothing();
    try {
      await putOffer(NORTH);
      withQuote("Wombat Bakery stacks crates up to 20 kg");
      const page = await companyPage(NORTH);
      expect(page.sentence).toContain("stacks crates up to 20 kg onto the pallet");
      expect(page.sentence).not.toContain("Wombat");
      expect(page.fitLines.why).toContain("Your offer takes up to 25 kg. The site answered: 20 kg.");
      expect(JSON.stringify(page.fitLines)).not.toMatch(/Wombat|“/);
      // The site reads its own words.
      expect((await sitePilot())!.offers[0].fitLines.why).toContain("They take up to 25 kg. You said: “Wombat Bakery stacks crates up to 20 kg”");
      withQuote("crates up to 20 kg");
      expect((await companyPage(NORTH)).fitLines.why).toContain("Your offer takes up to 25 kg. The site said: “crates up to 20 kg”");
    } finally { resetFreeTextScreeningForTests(); }
  });
});
