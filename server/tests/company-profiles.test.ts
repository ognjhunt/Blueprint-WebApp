// @vitest-environment node
/**
 * Spec 10 (owner, 2026-11-28), OFFLINE: a deployment company's page and the public list, against the fake Firestore with
 * the real routes (the company's offer, the site's status and its offer-profile read, the public list and pages).
 *
 * What this pins:
 * - a company under the shipped offer statement (`.1`) has no robots, no past work, is not listed, has no public page,
 *   and a site whose job fits sees its header and terms only;
 * - under `.2`: robots and past work round-trip; contact details, names and off-site links are refused at save in one
 *   sentence; twenty past jobs at most; the public payloads hold no terms, email, phone, person's name or company id;
 * - the site's profile read answers only for an offer the job's page shows now, with no company id in any URL;
 * - "On Fullshift" counts made, cancelled, retried, marked and unmarked introductions right, and shows nothing below one;
 * - the list holds only listed companies, filters and pages, and never the internal test company.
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
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { AUTO_INTRODUCE_CURRENT_VERSION, PILOT_OFFER_STATEMENT_2_VERSION, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_4,
  PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_5_VERSION, PILOT_OFFER_STATEMENT_6, PILOT_OFFER_STATEMENT_6_VERSION, PILOT_OFFER_STATEMENT_VERSION, setAutoIntroduceOfferedForTests } from "../../client/src/lib/pilotOffers";
import { FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_2_VERSION,
  FINAL_TERMS_SITE_STATEMENT_VERSION } from "../../client/src/lib/finalTerms";
import { REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_SITE_STATEMENT_VERSION } from "../../client/src/lib/deploymentRecord";
import { PROFILE_REFUSAL_SENTENCES, PAST_WORK_NOT_CHECKED, PAST_WORK_TOO_MANY, PAST_WORK_YEAR_REFUSED, ROBOTS_REFUSED } from "../../client/src/lib/companyProfiles";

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
  afterAnswer: null as null | (() => Promise<void>) }));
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
const { default: publicRouter } = await import("../routes/public-companies");
const { resetPublicCompaniesCache } = await import("../utils/companyProfileCache");
const gate = await import("../utils/jobIntroductionGate");
const { createCaptureUploadToken, verifyCaptureUploadToken } = await import("../utils/captureUploadToken");
const { payloadPriceFindings, priceFindings } = await import("../../scripts/qa/price-statements");
const { pilotRequestEmailIsCurrent, pilotRequestEmailKey } = await import("../utils/pilotOffers");
const { companyStateOf } = await import("../utils/companyJobPage");
const { savedWalkthrough } = await import("../utils/siteWalkthrough");
const { companyRecordOf } = await import("../utils/companyProfiles");
const finalTermsModule = await import("../utils/finalTerms");
const { sanitizeCompanyProfile } = await import("../../client/src/lib/companyProfiles");
const { resetFreeTextScreeningForTests, useFreeTextRedactor, PROFILE_SCREENING_PASSES_PER_COMPANY_PER_DAY } = await import("../utils/freeTextScreening");

/**
 * The model name check over a company's past-work lines (E-3, owner 2026-11-29), scripted: it points at the planted
 * businesses written in lower case, as the journey harness's pass does; `answering` false makes it give no answer.
 */
const PLANTED = ["costco", "walmart", "harbor fresh"];
const redactor = vi.hoisted(() => ({ answering: true, inputs: [] as Array<{ writer: string; text: string }> }));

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
  resetPublicCompaniesCache();
  resetFreeTextScreeningForTests();
  redactor.answering = true; redactor.inputs = [];
  useFreeTextRedactor(async ({ writer, text }) => {
    redactor.inputs.push({ writer, text });
    return redactor.answering ? PLANTED.filter(name => text.toLowerCase().includes(name)) : null;
  });
  seams.tokens.clear();
  seams.afterAnswer = null;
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
  app.use("/api/public/companies", publicRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

const V2 = { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_2_VERSION };
const ROBOTS = { kinds: ["arm", "mobile_arm"], models: ["UR10e", "Fetch Freight100"] };
const WORK = [
  { kind: "palletizing", robot: "arm", year: 2025, line: "Palletized mixed cartons at a beverage plant, two shifts.", url: "https://north.example/work/beverage" },
  { kind: "unloading", robot: "mobile_arm", year: 2024, line: "Unloaded floor-loaded trailers at a parcel hub.", url: null },
];
const PROFILE_OFFER = { ...V2, robots: ROBOTS, pastWork: WORK };
const offerDoc = (record: { email: string }) => state.docs.get(`pilotOffers/${sha(record.email)}`) as Record<string, any>;
const slugOf = (record: { email: string }) => String(offerDoc(record)?.publicSlug);
const list = async (query = "") => call("GET", `/api/public/companies${query}`);
const publicPage = (slug: string) => call("GET", `/api/public/companies/${slug}`);
async function siteProfile(offerRef: string, scope: "owner" | "film" = "owner") {
  return call("GET", `/api/site-task-brief/${token(scope)}/offer-profiles/${offerRef}`);
}
/** Nothing of a company's own that only an introduction gives, and never its id. */
function expectNoContact(raw: string, record: { email: string; name: string }) {
  for (const hidden of [record.email, record.name, sha(record.email), "bookingUrl", "calendly", "@"]) expect(raw).not.toContain(hidden);
  expect(raw).not.toMatch(/\b\d{3}[ .-]?\d{3}[ .-]?\d{4}\b/);
}
/** A company's record with nothing on it (spec 2026-12-09). */
const NO_RECORD = { meetings: 0, visits: 0, deployments: 0, reachedWorking: 0, workingPast90: 0, finishedAsAgreed: 0, stoppedEarly: 0 };
const TERM_KEYS = /"(?:terms|weeks|sitePays|siteProvides|earliestStart|afterPilot|low|high)"/;

describe("a company under the shipped offer statement (.1)", () => {
  it("keeps .1 readable, takes no robots or past work, is not listed, has no public page, and a fitting site sees header and terms only", async () => {
    expect((await putOffer(NORTH)).status).toBe(200);
    expect(offerDoc(NORTH).statementVersion).toBe(PILOT_OFFER_STATEMENT_VERSION);
    expect(offerDoc(NORTH)).not.toHaveProperty("publicSlug");
    // A form under .1 may not send what only .2 says is shown.
    const refused = await putOffer(NORTH, { ...OFFER, robots: ROBOTS });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe("The wording on this page has changed. Reload the page, read it, then save again.");
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body.offer).not.toHaveProperty("robots");
    expect((await list()).body).toEqual({ companies: [], total: 0, nextPage: null });
    expect((await publicPage(`c-${"0".repeat(20)}`)).status).toBe(404);
    const [offer] = (await sitePilot())!.offers;
    const profile = await siteProfile(offer.offerRef);
    expect(profile.status, profile.raw).toBe(200);
    expect(profile.body.profile).toEqual({ name: "North Robotics", website: "https://north.example", domainChecked: true, listed: false,
      standsBehind: {} });
    expectNoContact(profile.raw, NORTH);
  });

  // `.4` (owner, 2026-12-01, "i approve") is the shorter statement and lists the company as `.3` and `.2` do; `.5` (owner,
  // 2026-12-15) is `.4` in Fullshift's name; `.6` (owner, 2026-12-16) is `.5` with the terms shown to anyone who describes a
  // job of a kind the company takes. `.5`, `.4`, `.3` and `.2` keep listing the companies that published under them.
  it("the form shows and records .6 from now on, and a company on .1 moves to .6 when it next saves", async () => {
    await putOffer(NORTH);
    const read = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    expect(read.body.statement).toEqual({ version: PILOT_OFFER_STATEMENT_6_VERSION, text: PILOT_OFFER_STATEMENT_6 });
    expect((await putOffer(NORTH, { ...PROFILE_OFFER, statementVersion: PILOT_OFFER_STATEMENT_6_VERSION })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ statementVersion: PILOT_OFFER_STATEMENT_6_VERSION, publicSlug: expect.stringMatching(/^c-[a-f0-9]{20}$/) });
    resetPublicCompaniesCache();
    expect((await list()).body.companies.map((card: { name: string }) => card.name)).toContain("North Robotics");
    // It keeps what `.6` names for its page: its robots and past work.
    expect(offerDoc(NORTH)).toMatchObject({ robots: ROBOTS, pastWork: WORK });
  });

  it("a company that published under .5 is still listed, as before", async () => {
    expect((await putOffer(NORTH, { ...PROFILE_OFFER, statementVersion: PILOT_OFFER_STATEMENT_5_VERSION })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ statementVersion: PILOT_OFFER_STATEMENT_5_VERSION, publicSlug: expect.stringMatching(/^c-[a-f0-9]{20}$/) });
    resetPublicCompaniesCache();
    expect((await list()).body.companies.map((card: { name: string }) => card.name)).toContain("North Robotics");
    expect(offerDoc(NORTH)).toMatchObject({ robots: ROBOTS, pastWork: WORK });
  });

  it("a company that published under .4 is still listed, as before", async () => {
    expect((await putOffer(NORTH, { ...PROFILE_OFFER, statementVersion: PILOT_OFFER_STATEMENT_4_VERSION })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ statementVersion: PILOT_OFFER_STATEMENT_4_VERSION, publicSlug: expect.stringMatching(/^c-[a-f0-9]{20}$/) });
    resetPublicCompaniesCache();
    expect((await list()).body.companies.map((card: { name: string }) => card.name)).toContain("North Robotics");
    expect(offerDoc(NORTH)).toMatchObject({ robots: ROBOTS, pastWork: WORK });
  });

  it("a company that published under .3 is still listed, as before", async () => {
    expect((await putOffer(NORTH, { ...PROFILE_OFFER, statementVersion: PILOT_OFFER_STATEMENT_3_VERSION })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ statementVersion: PILOT_OFFER_STATEMENT_3_VERSION, publicSlug: expect.stringMatching(/^c-[a-f0-9]{20}$/) });
    resetPublicCompaniesCache();
    expect((await list()).body.companies.map((card: { name: string }) => card.name)).toContain("North Robotics");
  });
});

describe("a company under .2", () => {
  it("saves robots and past work and reads them back; the page's address is kept across saves and is not its id", async () => {
    const saved = await putOffer(NORTH, PROFILE_OFFER);
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body.offer).toMatchObject({ robots: ROBOTS, pastWork: WORK, publicSlug: slugOf(NORTH) });
    const slug = slugOf(NORTH);
    expect(slug).not.toContain(sha(NORTH.email).slice(0, 20));
    await putOffer(NORTH, { ...V2 });
    expect(slugOf(NORTH)).toBe(slug);
    // Absent fields are kept as they were.
    expect(offerDoc(NORTH)).toMatchObject({ robots: ROBOTS, pastWork: WORK });
  });

  it("refuses contact details in a line or a model name, a name in a line, an off-site link, a future year and a 21st past job", async () => {
    const tries: Array<[unknown, number, string]> = [
      [{ ...PROFILE_OFFER, robots: { kinds: ["arm"], models: ["Call 415 555 0199"] } }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, robots: { kinds: ["arm"], models: ["Person North"] } }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[1], line: "Email us at sales@north.example for references" }] }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[1], line: "Unloaded trailers at 12 Main Street, Austin" }] }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[1], line: "Palletizing for Acme Foods" }] }, 400, PROFILE_REFUSAL_SENTENCES.profile_name],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], url: "https://south.example/work" }] }, 400, PROFILE_REFUSAL_SENTENCES.past_work_link],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], url: "http://north.example/work" }] }, 400, PROFILE_REFUSAL_SENTENCES.past_work_link],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], url: "https://user:pw@north.example/work" }] }, 400, PROFILE_REFUSAL_SENTENCES.past_work_link],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], year: new Date().getUTCFullYear() + 2 }] }, 400, PAST_WORK_YEAR_REFUSED],
      // Up to 20 (owner, 2026-12-16: past deployments done outside Fullshift).
      [{ ...PROFILE_OFFER, pastWork: Array.from({ length: 21 }, () => WORK[1]) }, 400, PAST_WORK_TOO_MANY],
    ];
    for (const [offer, status, error] of tries) {
      const result = await putOffer(NORTH, offer);
      expect(result.status, JSON.stringify(offer)).toBe(status);
      expect(result.body.error).toBe(error);
    }
    expect(state.docs.get(`pilotOffers/${sha(NORTH.email)}`)).toBeUndefined();
    // Six is allowed, and a line naming the company itself or a US state is its own words.
    const six = await putOffer(NORTH, { ...PROFILE_OFFER, pastWork: Array.from({ length: 6 }, () =>
      ({ ...WORK[1], line: "North Robotics unloaded trailers in Ohio." })) });
    expect(six.status, six.raw).toBe(200);
    expect(offerDoc(NORTH).pastWork).toHaveLength(6);
  });

  it("is listed with a public page that holds no terms, no contact detail, no person's name and no company id", async () => {
    await putOffer(NORTH, { ...PROFILE_OFFER, bookingUrl: "https://calendly.com/north-robotics/intro" });
    const listed = await list();
    expect(listed.body.companies).toEqual([{ slug: slugOf(NORTH), name: "North Robotics", kinds: OFFER.kinds, robots: ROBOTS.kinds, states: ["TX"],
      standsBehind: {} }]);
    const page = await publicPage(slugOf(NORTH));
    expect(page.status, page.raw).toBe(200);
    expect(page.body.profile).toEqual({ name: "North Robotics", website: "https://north.example", domainChecked: true, listed: true,
      kinds: OFFER.kinds, states: ["TX"], robots: ROBOTS, pastWork: WORK, standsBehind: {}, onBlueprint: { introductions: 0, visits: 0, deployments: 0 },
      deployments: { count: 0, items: [] }, record: NO_RECORD });
    for (const raw of [listed.raw, page.raw]) {
      expectNoContact(raw.replace(/https:\/\/north\.example[^"]*/g, ""), NORTH);
      expect(raw).not.toMatch(TERM_KEYS);
      expect(payloadPriceFindings(JSON.parse(raw))).toEqual([]);
    }
    // Any other address: 404.
    for (const slug of [`c-${"0".repeat(20)}`, sha(NORTH.email), "north-robotics"]) expect((await publicPage(slug)).status).toBe(404);
  });

  it("shows a line that no longer passes the screening nowhere, and a link no longer on its website without the link", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    const stored = offerDoc(NORTH);
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, { ...stored, pastWork: [...stored.pastWork, { ...WORK[1], line: "Call 415 555 0199" }] });
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, website: "https://north-robotics.example" });
    resetPublicCompaniesCache();
    const page = await publicPage(slugOf(NORTH));
    expect(page.body.profile.pastWork).toEqual([{ ...WORK[0], url: null }, WORK[1]]);
  });

  it("is listed only while published, approved, under the current Terms and not the internal test company", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    await putOffer(SOUTH, { ...PROFILE_OFFER, pastWork: [] });
    expect((await list()).body.companies.map((card: any) => card.name)).toEqual(["North Robotics", "South Robotics"]);
    await putOffer(SOUTH, { ...V2, published: false });
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, termsAcceptance: null });
    resetPublicCompaniesCache();
    expect((await list()).body.companies).toEqual([]);
    expect((await publicPage(slugOf(NORTH))).status).toBe(404);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, internal_test_company: { markedAtIso: "2026-11-25T00:00:00.000Z" } });
    resetPublicCompaniesCache();
    expect((await list()).body.companies).toEqual([]);
    expect((await publicPage(slugOf(NORTH))).status).toBe(404);
  });
});

describe("the site's company page", () => {
  it("answers only for an offer the job's page shows now, from the owner link, with no company id anywhere", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    await putOffer(SOUTH, { ...PROFILE_OFFER, pastWork: [], limits: { ...OFFER.limits, states: ["CA"] } });
    const [offer] = (await sitePilot())!.offers;
    const profile = await siteProfile(offer.offerRef);
    expect(profile.status, profile.raw).toBe(200);
    expect(profile.body.profile).toMatchObject({ name: "North Robotics", listed: true, robots: ROBOTS, pastWork: WORK });
    expectNoContact(profile.raw.replace(/https:\/\/north\.example[^"]*/g, ""), NORTH);
    // A film link, an offer the page does not show (South does not fit), a made-up reference: 404.
    const { pilotOfferRef } = await import("../utils/pilotOffers");
    expect((await siteProfile(offer.offerRef, "film")).status).toBe(404);
    expect((await siteProfile(pilotOfferRef(ID, sha(SOUTH.email)))).status).toBe(404);
    expect((await siteProfile(`p-${"0".repeat(32)}`)).status).toBe(404);
    expect((await siteProfile(sha(NORTH.email))).status).toBe(404);
    // Paused: the page shows it no more, so neither does this.
    await putOffer(NORTH, { ...PROFILE_OFFER, published: false });
    expect((await siteProfile(offer.offerRef)).status).toBe(404);
  });

  it("ties an applicant row that shows its name to the company's offer, and never a row that reads its alias only", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    const [offer] = (await sitePilot())!.offers;
    await sendOffer(NORTH);
    const entries = (await siteStatus()).body.companyStatus.companies.entries as Array<Record<string, any>>;
    const row = entries.find(entry => entry.kind === "answered");
    expect(row).toMatchObject({ applicant: { name: "North Robotics" }, offerRef: offer.offerRef });
    // A row that reads only its alias, or a company whose offer the page does not show, is never tied.
    const { linkApplicantsToOffers } = await import("../utils/pilotOffers");
    const aliasOnly = { ...row!, applicant: undefined };
    delete (aliasOnly as Record<string, unknown>).offerRef;
    const linked = await linkApplicantsToOffers(ID, jobDoc(), { entries: [aliasOnly as never], interested: true },
      (await sitePilot()) as never);
    expect(linked.entries[0]).not.toHaveProperty("offerRef");
    const unshown = await linkApplicantsToOffers(ID, jobDoc(), { entries: [{ ...row!, offerRef: undefined } as never], interested: true },
      { offers: [], introductionStatementVersion: "" });
    expect(unshown.entries[0].offerRef).toBeUndefined();
  });
});

const sendOffer = (record: { email: string }) => call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`,
  { decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(record));
/** The company's introduction email reached the provider: the introduction is made (its event gets `madeAtIso`). */
async function companyEmailSent(record: { email: string }, attempt = 0, jobId = ID) {
  const key = gate.introductionCompanyKey(jobId, sha(record.email), attempt);
  state.docs.set(`captureOutbox/${key}`, { ...(state.docs.get(`captureOutbox/${key}`) as Record<string, unknown>), status: "sent",
    sentAtIso: "2026-11-28T12:00:00.000Z" });
  await sharedFakeFirestore.runTransaction(async tx => {
    const end = await gate.companyIntroductionEmailEnd({ kind: gate.INTRODUCTION_COMPANY_KIND, requestId: jobId, idempotencyKey: key }, tx as never);
    end!.sent(tx as never);
  });
}
async function companyEmailFailed(record: { email: string }, attempt = 0) {
  const key = gate.introductionCompanyKey(ID, sha(record.email), attempt);
  await sharedFakeFirestore.runTransaction(async tx => {
    const end = await gate.companyIntroductionEmailEnd({ kind: gate.INTRODUCTION_COMPANY_KIND, requestId: ID, idempotencyKey: key }, tx as never);
    end!.failed(tx as never);
  });
}
const mark = (step: "visit" | "pilot", done: boolean) => call("POST", `/api/site-task-brief/${token()}/introductions/progress`,
  { alias: "A", step, done });
const counts = async () => (await publicPage(slugOf(NORTH))).body.profile.onBlueprint;

describe("On Fullshift", () => {
  it("counts made introductions and the site's marks, never a cancelled one or a voided attempt, and nothing below one", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    const [offer] = (await sitePilot())!.offers;
    expect(await counts()).toEqual({ introductions: 0, visits: 0, deployments: 0 });
    // Made, but the company's email not sent yet: not counted.
    await requestPilot(offer.offerRef);
    expect((await confirm(NORTH)).body).toMatchObject({ ok: true, introduced: true });
    expect(await counts()).toEqual({ introductions: 0, visits: 0, deployments: 0 });
    // Cancelled (the company's email failed): void, not counted.
    await companyEmailFailed(NORTH);
    expect(await counts()).toEqual({ introductions: 0, visits: 0, deployments: 0 });
    // Retried by the site's press, then sent: one, counted once.
    expect((await requestPilot(offer.offerRef)).body).toMatchObject({ ok: true, introduced: true });
    await companyEmailSent(NORTH, 1);
    expect(await counts()).toEqual({ introductions: 1, visits: 0, deployments: 0 });
    // Marked and unmarked by the site.
    expect((await mark("visit", true)).status).toBe(200);
    expect((await mark("pilot", true)).status).toBe(200);
    expect(await counts()).toEqual({ introductions: 1, visits: 1, deployments: 1 });
    // Unmarked: the route rewrites the progress map without the mark (`markIntroductionProgress`). The fake store merges
    // maps on update where Firestore replaces them, so the record is set here as Firestore leaves it.
    expect((await mark("pilot", false)).body).toMatchObject({ ok: true, progress: { visitAtIso: expect.any(String) } });
    expect((await mark("pilot", false)).body.progress).not.toHaveProperty("pilotAtIso");
    const introKey = `inboundRequests/${ID}/introductions/${sha(NORTH.email)}`;
    const intro = state.docs.get(introKey) as Record<string, any>;
    state.docs.set(introKey, { ...intro, progress: { visitAtIso: intro.progress.visitAtIso } });
    expect(await counts()).toEqual({ introductions: 1, visits: 1, deployments: 0 });
    // The card's one line only while there is anything to say; no job, place or date anywhere.
    const card = (await list()).body.companies[0];
    expect(card.introductions).toBe(1);
    expect(JSON.stringify(await publicPage(slugOf(NORTH)))).not.toMatch(new RegExp(`${ID}|Austin|2026-11-`));
  });

  it("counts other jobs' introductions, and never a test one", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    const companyId = sha(NORTH.email);
    const seed = (jobId: string, event: Record<string, unknown>, intro: Record<string, unknown> | null) => {
      state.docs.set(`billableEvents/introduction-${jobId}-${companyId}`, { kind: "introduction", requestId: jobId, companyId,
        atIso: "2026-11-20T00:00:00.000Z", priceUsd: null, status: "recorded_no_price", madeAtIso: "2026-11-20T00:01:00.000Z", ...event });
      if (intro) state.docs.set(`inboundRequests/${jobId}/introductions/${companyId}`, { schemaVersion: 1, alias: "A", ...intro });
    };
    seed("job-1", {}, { progress: { visitAtIso: "2026-11-21T00:00:00.000Z", pilotAtIso: "2026-11-22T00:00:00.000Z" } });
    seed("job-2", {}, {});
    seed("job-3", { status: "test_no_charge", testEvent: true }, {});
    seed("job-4", { status: "void" }, { cancelledAtIso: "2026-11-20T00:02:00.000Z" });
    seed("job-5", { madeAtIso: undefined }, {});
    expect(await counts()).toEqual({ introductions: 2, visits: 1, deployments: 1 });
  });
});

describe("the list", () => {
  it("filters by kind of job, robot and state, and pages", async () => {
    const companies = Array.from({ length: 27 }, (_, index) => company(`Co${String(index).padStart(2, "0")}`));
    for (const [index, record] of companies.entries()) {
      state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
      await putOffer(record, { ...PROFILE_OFFER, pastWork: [], kinds: index % 2 ? ["cleaning"] : ["palletizing"],
        robots: { kinds: index % 3 ? ["arm"] : ["humanoid"], models: [] },
        limits: { ...OFFER.limits, states: index % 5 ? "all_us" : ["OH"] } });
    }
    const first = await list();
    expect(first.body).toMatchObject({ total: 27, nextPage: 1 });
    expect(first.body.companies).toHaveLength(24);
    const second = await list("?page=1");
    expect(second.body.companies).toHaveLength(3);
    expect(second.body.nextPage).toBeNull();
    expect((await list("?kind=cleaning")).body.total).toBe(13);
    expect((await list("?robot=humanoid")).body.total).toBe(9);
    // A company that works in every state matches any state.
    expect((await list("?state=TX")).body.total).toBe(21);
    expect((await list("?state=OH&kind=palletizing&robot=humanoid")).body.companies.map((card: any) => card.name)).toEqual(["Co00 Robotics", "Co06 Robotics", "Co12 Robotics", "Co18 Robotics", "Co24 Robotics"]);
    // Unknown filters are ignored.
    expect((await list("?kind=everything&state=ZZ")).body.total).toBe(27);
    for (const card of first.body.companies) expect(Object.keys(card).every(key => ["slug", "name", "kinds", "robots", "states", "markUrl", "introductions", "standsBehind"].includes(key))).toBe(true);
  });
});

/* --------------------------------------------- the model name check over past work (E-3, owner 2026-11-29) */

describe("the model name check over a company's past-work lines", () => {
  const LOWER = { kind: "pick_and_place", robot: "arm", year: 2024, line: "picked returns for costco and walmart", url: null };
  const today = () => new Date().toISOString().slice(0, 10);
  const budgetOf = (record: { email: string }) => state.docs.get(`pilotOffers/${sha(record.email)}/freeTextScreenings/budget-day-${today()}`) as
    Record<string, any> | undefined;

  it("refuses a line naming customers in lower case, with the rule-based screening's sentence, and stores nothing", async () => {
    const refused = await putOffer(NORTH, { ...PROFILE_OFFER, pastWork: [WORK[0], LOWER] });
    expect(refused.status, refused.raw).toBe(400);
    expect(refused.body.error).toBe(PROFILE_REFUSAL_SENTENCES.profile_name);
    expect(offerDoc(NORTH)).toBeUndefined();
    expect(redactor.inputs).toContainEqual({ writer: "company", text: LOWER.line });
    expect((await list()).body.companies).toEqual([]);
  });

  it("reads the company's own name as \"the company\", so its own name is never taken for a customer's", async () => {
    const own = { ...WORK[1], line: "North Robotics unloaded trailers at a parcel hub." };
    const saved = await putOffer(NORTH, { ...PROFILE_OFFER, pastWork: [own] });
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body).not.toHaveProperty("fieldError");
    expect(redactor.inputs.map(input => input.text)).toContain("The company unloaded trailers at a parcel hub.");
    expect(JSON.stringify(redactor.inputs)).not.toContain("North Robotics");
    expect((await publicPage(slugOf(NORTH))).body.profile.pastWork).toEqual([own]);
  });

  it("passes each distinct line once: re-saving unchanged lines spends nothing", async () => {
    expect((await putOffer(NORTH, PROFILE_OFFER)).status).toBe(200);
    expect(redactor.inputs.map(input => input.text).sort()).toEqual(WORK.map(entry => entry.line).sort());
    expect(budgetOf(NORTH)).toMatchObject({ passes: 2 });
    expect((await putOffer(NORTH, PROFILE_OFFER)).status).toBe(200);
    expect((await putOffer(NORTH, { ...V2 })).status).toBe(200);
    expect((await putOffer(NORTH, { ...PROFILE_OFFER, pastWork: [WORK[1], WORK[0]] })).status).toBe(200);
    expect(redactor.inputs).toHaveLength(2);
    expect(budgetOf(NORTH)).toMatchObject({ passes: 2 });
    expect((await publicPage(slugOf(NORTH))).body.profile.pastWork).toEqual([WORK[1], WORK[0]]);
  });

  it("fails closed at the company's daily cap: the line is saved but not shown, the save says so, and everything else saves", async () => {
    state.docs.set(`pilotOffers/${sha(NORTH.email)}/freeTextScreenings/budget-day-${today()}`,
      { passes: PROFILE_SCREENING_PASSES_PER_COMPANY_PER_DAY });
    const saved = await putOffer(NORTH, PROFILE_OFFER);
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body).toMatchObject({ ok: true, fieldError: PAST_WORK_NOT_CHECKED });
    expect(redactor.inputs).toEqual([]);
    expect(budgetOf(NORTH)).toMatchObject({ passes: PROFILE_SCREENING_PASSES_PER_COMPANY_PER_DAY });
    // The company's own form reads its lines back, so its next save checks them.
    expect(saved.body.offer).toMatchObject({ robots: ROBOTS, pastWork: WORK });
    const page = await publicPage(slugOf(NORTH));
    expect(page.body.profile).toMatchObject({ robots: ROBOTS, kinds: OFFER.kinds, pastWork: [] });
    const [offer] = (await sitePilot())!.offers;
    expect((await siteProfile(offer.offerRef)).body.profile.pastWork).toEqual([]);
    // The next day's save checks them.
    state.docs.delete(`pilotOffers/${sha(NORTH.email)}/freeTextScreenings/budget-day-${today()}`);
    const later = await putOffer(NORTH, { ...V2 });
    expect(later.body).not.toHaveProperty("fieldError");
    resetPublicCompaniesCache();
    expect((await publicPage(slugOf(NORTH))).body.profile.pastWork).toEqual(WORK);
  });

  it("fails closed when the pass does not answer: the line is not shown, and the save says it could not be checked", async () => {
    redactor.answering = false;
    const saved = await putOffer(NORTH, PROFILE_OFFER);
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body.fieldError).toBe(PAST_WORK_NOT_CHECKED);
    expect((await publicPage(slugOf(NORTH))).body.profile.pastWork).toEqual([]);
    expect(budgetOf(NORTH)).toMatchObject({ passes: 2 });
  });

  it("hides a line stored before the check from the public page and from sites until a save clears it; a read never starts a pass", async () => {
    expect((await putOffer(NORTH, PROFILE_OFFER)).status).toBe(200);
    // As stored before this check existed: the lines only the rule-based screening read.
    const { pastWorkChecked: _checked, ...old } = offerDoc(NORTH);
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, old);
    state.docs.delete(`pilotOffers/${sha(NORTH.email)}/freeTextScreenings/budget-day-${today()}`);
    for (const key of [...state.docs.keys()].filter(key => key.startsWith(`pilotOffers/${sha(NORTH.email)}/freeTextScreenings/`))) state.docs.delete(key);
    resetPublicCompaniesCache();
    redactor.inputs = [];
    expect((await publicPage(slugOf(NORTH))).body.profile.pastWork).toEqual([]);
    await list();
    const [offer] = (await sitePilot())!.offers;
    expect((await siteProfile(offer.offerRef)).body.profile.pastWork).toEqual([]);
    // The site's own page screens the site's sentence, as always; nothing read a company's line.
    const companyInputs = () => redactor.inputs.filter(input => input.writer === "company");
    expect(companyInputs()).toEqual([]);
    // The company's next save, even one that does not send its past work, checks them.
    expect((await putOffer(NORTH, { ...V2 })).status).toBe(200);
    expect(companyInputs()).toHaveLength(2);
    resetPublicCompaniesCache();
    expect((await publicPage(slugOf(NORTH))).body.profile.pastWork).toEqual(WORK);
  });
});

describe("the robots each offer uses (owner, 2026-12-01)", () => {
  const V3 = { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_3_VERSION };

  it("takes each offer's robots from the closed list, new kinds included, and refuses anything else as the company's robots are", async () => {
    const saved = await putOffer(NORTH, { ...V3, robots: ROBOTS, robotKinds: ["quadruped", "humanoid_wheeled", "arm"] });
    expect(saved.status, saved.raw).toBe(200);
    // In the form's order, each once.
    expect(saved.body.offer.robotKinds).toEqual(["arm", "humanoid_wheeled", "quadruped"]);
    expect(offerDoc(NORTH)).toMatchObject({ robotKinds: ["arm", "humanoid_wheeled", "quadruped"], robots: ROBOTS });
    for (const robotKinds of [["teleporter"], ["arm", "arm"], "arm", [7], new Array(12).fill("arm")]) {
      const refused = await putOffer(NORTH, { ...V3, robotKinds });
      expect(refused.status, JSON.stringify(robotKinds)).toBe(400);
      expect(refused.body.error).toBe(ROBOTS_REFUSED);
    }
    // The company's own list takes the new kinds too, and still refuses one outside it; its models are unchanged.
    expect((await putOffer(NORTH, { ...V3, robots: { kinds: ["gantry", "forklift", "cobot"], models: ["UR10e"] } })).status).toBe(200);
    expect(offerDoc(NORTH).robots).toEqual({ kinds: ["cobot", "forklift", "gantry"], models: ["UR10e"] });
    const unknown = await putOffer(NORTH, { ...V3, robots: { kinds: ["dragon"], models: [] } });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toBe(ROBOTS_REFUSED);
    // A save without them leaves the offer's robots as they were.
    expect((await putOffer(NORTH, V3)).status).toBe(200);
    expect(offerDoc(NORTH).robotKinds).toEqual(["arm", "humanoid_wheeled", "quadruped"]);
    // Under the first statement, which lists nothing, an offer's robots are refused like the company's.
    const under1 = await putOffer(SOUTH, { ...OFFER, robotKinds: ["arm"] });
    expect(under1.status).toBe(400);
    expect(offerDoc(SOUTH)).toBeUndefined();
  });

  it("keeps each offer's own robots, reads an older offer's from the company's, and shows the published offers' together", async () => {
    // Offer 1 as saved before offers had their own robots: the company's only.
    expect((await putOffer(NORTH, { ...V3, robots: ROBOTS, pastWork: WORK })).status).toBe(200);
    expect(offerDoc(NORTH)).not.toHaveProperty("robotKinds");
    const second = await putOffer(NORTH, { ...V3, kinds: ["cleaning"], offerIndex: 2, robotKinds: ["cleaning", "mobile"] });
    expect(second.status, second.raw).toBe(200);
    expect(second.body.offer.robotKinds).toEqual(["mobile", "cleaning"]);
    expect(offerDoc(NORTH).moreOffers[0].robotKinds).toEqual(["mobile", "cleaning"]);
    const read = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    // Offer 1 reads the company's robots as saved; each offer's line carries its own, with when it was saved.
    expect(read.body.offer.robotKinds).toEqual(["arm", "mobile_arm"]);
    expect(read.body.offers).toEqual([
      expect.objectContaining({ index: 1, published: true, kinds: V3.kinds, robotKinds: ["arm", "mobile_arm"], updatedAtIso: expect.any(String),
        publishedAtIso: expect.any(String) }),
      expect.objectContaining({ index: 2, published: true, kinds: ["cleaning"], robotKinds: ["mobile", "cleaning"] })]);
    // Anyone sees the robots of its published offers together, on its page and its card, and the filter finds it by one.
    const robotsOnPage = async () => { resetPublicCompaniesCache(); return (await publicPage(slugOf(NORTH))).body.profile.robots; };
    expect(await robotsOnPage()).toEqual({ kinds: ["arm", "mobile_arm", "mobile", "cleaning"], models: ROBOTS.models });
    expect((await list()).body.companies[0].robots).toEqual(["arm", "mobile_arm", "mobile", "cleaning"]);
    expect((await list("?robot=cleaning")).body.companies.map((card: { slug: string }) => card.slug)).toEqual([slugOf(NORTH)]);
    expect((await list("?robot=quadruped")).body.companies).toEqual([]);
    // Offer 1 says its own: the company's earlier list no longer stands for it, and stays on the record, readable.
    expect((await putOffer(NORTH, { ...V3, robots: ROBOTS, robotKinds: ["cobot"] })).status).toBe(200);
    expect(await robotsOnPage()).toEqual({ kinds: ["cobot", "mobile", "cleaning"], models: ROBOTS.models });
    expect(offerDoc(NORTH).robots).toEqual(ROBOTS);
    // A paused offer's robots leave the page with its kinds.
    expect((await putOffer(NORTH, { ...V3, kinds: ["cleaning"], offerIndex: 2, published: false })).status).toBe(200);
    expect(offerDoc(NORTH).moreOffers[0].robotKinds).toEqual(["mobile", "cleaning"]);
    expect(await robotsOnPage()).toEqual({ kinds: ["cobot"], models: ROBOTS.models });
  });

  it("never changes an offer's revision, so a site's request and the company's agreement in advance stand", async () => {
    const before = await putOffer(NORTH, { ...V3, robotKinds: ["arm"] });
    const after = await putOffer(NORTH, { ...V3, robotKinds: ["humanoid", "quadruped"] });
    expect(after.status, after.raw).toBe(200);
    expect(after.body.offer.revision).toBe(before.body.offer.revision);
    const [offer] = (await sitePilot())!.offers;
    expect(offer).not.toHaveProperty("robotKinds");
    expect(JSON.stringify(offer)).not.toContain("quadruped");
  });
});

describe("the offer's robots as terms, never on a public page (an option for the owner, 2026-12-06)", () => {
  // "we dont need to reinvent the wheel here - just copy the ui/ux of how robowork does it": the robots' rates, minimum
  // booking and how each works are terms, seen only by a site whose job fits (statement deployment-offer-2026-12-01.4);
  // their names and kinds are public as the robots always were, through `robotKinds` and `robots`, which the form sends.
  const V4 = { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_4_VERSION };
  const FLEET = [{ name: "Digit", maker: "Agility Robotics", kind: "humanoid", rates: { day: 120, week: 700, month: 2500 }, minDays: 5,
    runs: ["operator", "remote_help"] }, { name: "Tote runner", maker: "Northline", kind: "mobile_arm", rates: { hour: 18.5 }, runs: ["on_its_own"] }];
  const terms = { ...OFFER.terms, sitePays: { kind: "by_robot", setUp: 10000 }, fleet: FLEET };
  const PUBLIC = { robots: { kinds: [], models: ["Digit", "Tote runner"] }, robotKinds: ["mobile_arm", "humanoid"] };
  const TERMS_WORDS = /"fleet"|"rates"|"minDays"|"runs"|by_robot|setUp|remote_help|on_its_own|Agility Robotics|Northline|2500|18\.5/;

  it("shows a site whose job fits the robots with their rates, also once it asked, and the public page, list and panel only their names and kinds", async () => {
    const saved = await putOffer(NORTH, { ...V4, ...PUBLIC, terms });
    expect(saved.status, saved.raw).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.offer.terms).toMatchObject({ sitePays: { kind: "by_robot", setUp: 10000 }, fleet: FLEET });
    resetPublicCompaniesCache();
    const page = await publicPage(slugOf(NORTH));
    expect(page.body.profile.robots).toEqual({ kinds: ["mobile_arm", "humanoid"], models: ["Digit", "Tote runner"] });
    for (const raw of [page.raw, (await list()).raw, (await siteProfile(offer.offerRef)).raw]) {
      expect(raw).not.toMatch(TERM_KEYS);
      expect(raw).not.toMatch(TERMS_WORDS);
    }
    // The site asks: its request holds the robots as they were, and the site still reads them.
    const asked = await requestPilot(offer.offerRef);
    expect(asked.status, asked.raw).toBe(200);
    const [requested] = (await sitePilot())!.offers;
    expect(requested.request.state).toBe("requested");
    expect(requested.offer.terms.fleet).toEqual(FLEET);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`)!.offerSnapshot.terms.fleet).toEqual(FLEET);
    // The company reads its own on its job page, as "Your terms".
    expect((await companyPage(NORTH)).pilotRequest.terms.fleet).toEqual(FLEET);
  });

  it("leaves an offer saved before exactly as it was: no robots in its terms, the same revision, the same agreement in advance", async () => {
    setAutoIntroduceOfferedForTests(true);
    const old = await putOffer(NORTH, { ...V4, robots: ROBOTS, robotKinds: ["arm"], autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION });
    expect(old.status, old.raw).toBe(200);
    const before = { ...offerDoc(NORTH) };
    expect(before.terms).not.toHaveProperty("fleet");
    const [card] = (await sitePilot())!.offers;
    expect(card.offer.terms).not.toHaveProperty("fleet");
    expect(card.introducesAtOnce).toBe(true);
    // Saved again as the form saves an unchanged offer: the same record.
    expect((await putOffer(NORTH, { ...V4, robots: ROBOTS, robotKinds: ["arm"] })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ revision: before.revision, autoIntroduce: true, autoIntroduceRevision: before.autoIntroduceRevision });
    expect(offerDoc(NORTH).terms).toEqual(before.terms);
  });

  it("plays no part in which offers fit which jobs", async () => {
    expect((await putOffer(NORTH, { ...V4, ...PUBLIC, terms })).status).toBe(200);
    expect((await putOffer(SOUTH, { ...V4 })).status).toBe(200);
    const shown = (await sitePilot())!.offers;
    expect(shown).toHaveLength(2);
    expect(shown.map(row => row.unknown)).toEqual([[], []]);
  });
});

describe("a company's record (spec 2026-12-09, \"A company's record\")", () => {
  const DAY = 86_400_000;
  const NOW_MS = Date.parse("2027-06-01T00:00:00.000Z");
  const ago = (days: number, ms = 0) => new Date(NOW_MS - days * DAY + ms).toISOString();
  const ZEROS = { meetings: 0, visits: 0, deployments: 0, reachedWorking: 0, workingPast90: 0, finishedAsAgreed: 0, stoppedEarly: 0 };
  type Mark = { by: "site" | "company"; state: "robot_on_site" | "robot_working" | "robot_stopped"; atIso: string; ending?: string; stoppedReason?: string };
  /** One agreement of North's, both sides' marks on its introduction; `weeks` names it in the history. */
  function seedDeployment(weeks: number, input: { terms?: ".1" | ".2"; agreedAtIso?: string; marks?: Mark[]; reviews?: unknown; test?: boolean;
    posterKeys?: string[] } = {}) {
    const requestId = `req-record-${weeks}`, companyId = sha(NORTH.email), two = input.terms !== ".1";
    state.docs.set(`deploymentAgreements/${requestId}_${companyId}`, { schemaVersion: 1, requestId, companyId, kind: "palletizing", weeks, robots: 1,
      agreedAtIso: input.agreedAtIso ?? ago(300 - weeks), termsVersion: 1, posterKeys: input.posterKeys ?? [], test: input.test ?? false,
      companyStatementVersion: two ? FINAL_TERMS_COMPANY_STATEMENT_2_VERSION : FINAL_TERMS_COMPANY_STATEMENT_VERSION,
      siteStatementVersion: two ? FINAL_TERMS_SITE_STATEMENT_2_VERSION : FINAL_TERMS_SITE_STATEMENT_VERSION });
    state.docs.set(`inboundRequests/${requestId}/introductions/${companyId}`, { schemaVersion: 1, alias: "Company A",
      outcomes: (input.marks ?? []).map(mark => ({ ...mark, source: "page" })), ...(input.reviews ? { deploymentReviews: input.reviews } : {}) });
  }
  const read = () => companyRecordOf(sha(NORTH.email), NOW_MS);
  const byWeeks = async () => Object.fromEntries((await read()).deployments!.items.map(item => [item.weeks, item]));
  const stop = (by: "site" | "company", atIso: string, ending?: string, stoppedReason?: string): Mark =>
    ({ by, state: "robot_stopped", atIso, ...(ending ? { ending } : {}), ...(stoppedReason ? { stoppedReason } : {}) });
  const answers = (successRule: "yes" | "partly" | "no", again: "yes" | "no", atIso = ago(30), company = true) => ({
    site: { successRule, again, atIso, statementVersion: REVIEW_SITE_STATEMENT_VERSION },
    ...(company ? { company: { again: "no", atIso, statementVersion: REVIEW_COMPANY_STATEMENT_VERSION } } : {}) });

  it("a company with no agreements has all zeros and no counts, and its page keeps today's fields", async () => {
    expect((await read()).record).toEqual(ZEROS);
    await putOffer(NORTH, PROFILE_OFFER);
    const page = await publicPage(slugOf(NORTH));
    expect(page.status, page.raw).toBe(200);
    expect(page.body.profile).toMatchObject({ onBlueprint: { introductions: 0, visits: 0, deployments: 0 }, deployments: { count: 0, items: [] },
      record: ZEROS });
  });

  it("gives each deployment one of the six statuses, with each side's recorded line under a stopped one", async () => {
    seedDeployment(1);
    seedDeployment(2, { marks: [{ by: "company", state: "robot_on_site", atIso: ago(100) }] });
    seedDeployment(3, { marks: [{ by: "company", state: "robot_on_site", atIso: ago(100) }, { by: "site", state: "robot_working", atIso: ago(50) }] });
    seedDeployment(4, { marks: [{ by: "site", state: "robot_working", atIso: ago(100) }, stop("site", ago(20), "agreed_length"),
      stop("company", ago(19), "agreed_length")] });
    seedDeployment(5, { marks: [stop("site", ago(20), "early", "cost"), stop("company", ago(19), "early", "safety")] });
    seedDeployment(6, { marks: [stop("site", ago(20), "agreed_length"), stop("company", ago(19), "early", "cost")] });
    const items = await byWeeks();
    expect(Object.fromEntries(Object.entries(items).map(([weeks, item]) => [weeks, [item.status, item.recorded]]))).toEqual({
      1: ["agreed", []], 2: ["robots_on_site", []], 3: ["doing_the_job", []], 4: ["finished_as_agreed", []],
      5: ["stopped_early", ["The site recorded: Cost.", "The company recorded: A safety concern."]],
      6: ["stopped", ["The site recorded: It ran its agreed length.", "The company recorded: It stopped early. Cost."]] });
    // Today's fields stay as they were.
    expect(items[2].latestMark).toEqual({ by: "company", state: "robot_on_site", atIso: ago(100) });
    expect((await read()).record).toEqual({ ...ZEROS, deployments: 6, reachedWorking: 2, finishedAsAgreed: 1, stoppedEarly: 1 });
  });

  it("reads a deployment agreed under .1 that stopped as Stopped, with no recorded line, even when its mark carries an ending", async () => {
    seedDeployment(1, { terms: ".1", marks: [stop("site", ago(20), "early", "cost"), stop("company", ago(19), "early", "cost")] });
    expect((await byWeeks())[1]).toMatchObject({ status: "stopped", recorded: [] });
    expect((await read()).record).toMatchObject({ stoppedEarly: 0, finishedAsAgreed: 0 });
  });

  it("a later Doing the job after a stop reads Doing the job", async () => {
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(60) }, stop("site", ago(40), "early", "broke_down"),
      { by: "company", state: "robot_working", atIso: ago(30) }] });
    expect((await byWeeks())[1]).toMatchObject({ status: "doing_the_job", recorded: [] });
    expect((await read()).record).toMatchObject({ reachedWorking: 1, stoppedEarly: 0 });
  });

  it("counts working past 90 days from the first Doing the job, only while it is the current mark", async () => {
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(90, 1) }] });
    expect((await read()).record.workingPast90).toBe(0);
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(90) }, { by: "company", state: "robot_working", atIso: ago(5) }] });
    expect((await read()).record.workingPast90).toBe(1);
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(120) }, stop("company", ago(5))] });
    expect((await read()).record).toMatchObject({ workingPast90: 0, reachedWorking: 1 });
  });

  it("gives the typical days to working only once three deployments have it, the middle one", async () => {
    const agreedAtIso = ago(200);
    const working = (days: number): Mark[] => [{ by: "site", state: "robot_working", atIso: ago(200 - days) },
      { by: "company", state: "robot_working", atIso: ago(200 - days - 5) }];
    seedDeployment(1, { agreedAtIso, marks: working(45) });
    seedDeployment(2, { agreedAtIso, marks: working(10) });
    expect((await read()).record).toMatchObject({ reachedWorking: 2 });
    expect((await read()).record).not.toHaveProperty("typicalDaysToWorking");
    seedDeployment(3, { agreedAtIso, marks: working(20) });
    expect((await read()).record).toMatchObject({ reachedWorking: 3, typicalDaysToWorking: 20 });
    // An even count gives the lower middle one.
    seedDeployment(4, { agreedAtIso, marks: working(30) });
    expect((await read()).record.typicalDaysToWorking).toBe(20);
  });

  it("counts the sites' revealed answers only once three have answered, and never an answer not yet revealed", async () => {
    seedDeployment(1, { reviews: answers("yes", "yes") });
    seedDeployment(2, { reviews: answers("partly", "no") });
    // Under .1 the end questions are not asked: an answer stored there is not counted.
    seedDeployment(3, { terms: ".1", reviews: answers("yes", "yes") });
    // Only the site answered, a day ago: not revealed yet.
    seedDeployment(4, { reviews: answers("yes", "yes", ago(1), false) });
    let record = (await read()).record;
    expect(record).not.toHaveProperty("successRuleMet");
    expect(record).not.toHaveProperty("wouldWorkAgain");
    // Fourteen days after the site's answer it is revealed.
    seedDeployment(4, { reviews: answers("yes", "yes", ago(14), false) });
    record = (await read()).record;
    expect(record.successRuleMet).toEqual({ n: 2, m: 3 });
    expect(record.wouldWorkAgain).toEqual({ n: 2, m: 3 });
  });

  it("counts sites, not answers: one answer per site, its earliest revealed one", async () => {
    // One site (one poster key) with three answered deployments, and no other site: no count.
    for (const weeks of [1, 2, 3]) seedDeployment(weeks, { posterKeys: ["poster-1", "poster-x"], reviews: answers("yes", "yes", ago(40 - weeks)) });
    let record = (await read()).record;
    expect(record).not.toHaveProperty("successRuleMet");
    expect(record).not.toHaveProperty("wouldWorkAgain");
    // Three sites: both counts "of 3". The first site's earliest answer (weeks 1) stands for it.
    seedDeployment(4, { posterKeys: ["poster-2"], reviews: answers("no", "no", ago(30)) });
    seedDeployment(5, { reviews: answers("partly", "yes", ago(29)) });
    record = (await read()).record;
    expect(record.successRuleMet).toEqual({ n: 1, m: 3 });
    expect(record.wouldWorkAgain).toEqual({ n: 2, m: 3 });
    // A fourth site: the success rule "of 4", working with them again still "of 3".
    seedDeployment(6, { posterKeys: ["poster-4"], reviews: answers("yes", "no", ago(20)) });
    record = (await read()).record;
    expect(record.successRuleMet).toEqual({ n: 2, m: 4 });
    expect(record.wouldWorkAgain).toEqual({ n: 2, m: 3 });
    // A site's second deployment's answer changes neither count.
    seedDeployment(7, { posterKeys: ["poster-4"], reviews: answers("no", "yes", ago(10)) });
    expect((await read()).record).toMatchObject({ successRuleMet: { n: 2, m: 4 }, wouldWorkAgain: { n: 2, m: 3 } });
  });

  it("moves Sites would work with them again only three sites at a time, oldest answers first", async () => {
    // The sites answered in this order (oldest first): yes, yes, no, then (later) no, no, yes.
    const again = ["yes", "yes", "no", "no", "no", "yes"] as const;
    // Each agreement is newer than the one before, so the page reads them newest first: the opposite of the answer order.
    const seedSite = (i: number) => seedDeployment(i + 1, { agreedAtIso: ago(200 - i), reviews: answers("yes", again[i], ago(60 - i)) });
    for (const i of [0, 1, 2]) seedSite(i);
    expect((await read()).record.wouldWorkAgain).toEqual({ n: 2, m: 3 });
    seedSite(3);
    expect((await read()).record.wouldWorkAgain).toEqual({ n: 2, m: 3 });
    seedSite(4);
    expect((await read()).record).toMatchObject({ wouldWorkAgain: { n: 2, m: 3 }, successRuleMet: { n: 5, m: 5 } });
    seedSite(5);
    expect((await read()).record.wouldWorkAgain).toEqual({ n: 3, m: 6 });
  });

  it("orders the sites by when an answer was revealed, not when the site answered", async () => {
    // Three sites, both sides answered (revealed at once): yes, yes, no.
    seedDeployment(1, { posterKeys: ["poster-a"], reviews: answers("yes", "yes", ago(30)) });
    seedDeployment(2, { posterKeys: ["poster-b"], reviews: answers("yes", "yes", ago(29)) });
    seedDeployment(3, { posterKeys: ["poster-c"], reviews: answers("yes", "no", ago(28)) });
    expect((await read()).record.wouldWorkAgain).toEqual({ n: 2, m: 3 });
    // A fourth site answered before them, alone: revealed fourteen days later, after them. The same three are counted.
    seedDeployment(4, { posterKeys: ["poster-d"], reviews: answers("no", "yes", ago(31), false) });
    expect((await read()).record).toMatchObject({ successRuleMet: { n: 3, m: 4 }, wouldWorkAgain: { n: 2, m: 3 } });
    // Six revealed: all six, in reveal order (a, b, c, d, e, f).
    seedDeployment(5, { posterKeys: ["poster-e"], reviews: answers("yes", "no", ago(10)) });
    seedDeployment(6, { posterKeys: ["poster-f"], reviews: answers("yes", "no", ago(9)) });
    expect((await read()).record.wouldWorkAgain).toEqual({ n: 3, m: 6 });
  });

  it("a site's earlier deployment revealed after its later one does not change which answer of that site counts", async () => {
    seedDeployment(1, { posterKeys: ["poster-a"], reviews: answers("yes", "yes", ago(40)) });
    seedDeployment(2, { posterKeys: ["poster-b"], reviews: answers("yes", "no", ago(39)) });
    // One site, two deployments: the earlier one answered by the site alone (revealed 14 days later), the later one by both.
    seedDeployment(3, { posterKeys: ["poster-p"], reviews: answers("no", "no", ago(30), false) });
    seedDeployment(4, { posterKeys: ["poster-p"], reviews: answers("yes", "yes", ago(25)) });
    // Twenty days ago only the later deployment's answer was revealed: it counts for the site.
    const then = (await companyRecordOf(sha(NORTH.email), NOW_MS - 20 * DAY)).record;
    expect(then).toMatchObject({ successRuleMet: { n: 3, m: 3 }, wouldWorkAgain: { n: 2, m: 3 } });
    // Now both are revealed: the site's first revealed answer still counts.
    expect((await read()).record).toMatchObject({ successRuleMet: { n: 3, m: 3 }, wouldWorkAgain: { n: 2, m: 3 } });
  });

  it("a company's late answer does not move when a site's answer was revealed, so the counts do not change", async () => {
    // The site of a answered alone 50 days ago: revealed 36 days ago, first. Then b, c and d, both sides at once.
    seedDeployment(1, { posterKeys: ["poster-a"], reviews: answers("yes", "yes", ago(50), false) });
    seedDeployment(2, { posterKeys: ["poster-b"], reviews: answers("yes", "yes", ago(30)) });
    seedDeployment(3, { posterKeys: ["poster-c"], reviews: answers("yes", "no", ago(29)) });
    seedDeployment(4, { posterKeys: ["poster-d"], reviews: answers("yes", "no", ago(28)) });
    const before = (await read()).record;
    expect(before).toMatchObject({ successRuleMet: { n: 4, m: 4 }, wouldWorkAgain: { n: 2, m: 3 } });
    // The company answers for a five days ago: a's answer was revealed long before, and stays first.
    const late = answers("yes", "yes", ago(50), false);
    seedDeployment(1, { posterKeys: ["poster-a"], reviews: { ...late,
      company: { again: "no", atIso: ago(5), statementVersion: REVIEW_COMPANY_STATEMENT_VERSION } } });
    const after = (await read()).record;
    expect(after.successRuleMet).toEqual(before.successRuleMet);
    expect(after.wouldWorkAgain).toEqual(before.wouldWorkAgain);
  });

  it("a site that answers long after the company goes to the end of the order and moves no group already shown", async () => {
    // a revealed (both sides) 40 days ago; b, c, d by the 14-day rule 24, 22 and 20 days ago. The first group: a, b, c.
    seedDeployment(1, { posterKeys: ["poster-a"], reviews: answers("yes", "yes", ago(40)) });
    seedDeployment(2, { posterKeys: ["poster-b"], reviews: answers("yes", "no", ago(38), false) });
    seedDeployment(3, { posterKeys: ["poster-c"], reviews: answers("yes", "no", ago(36), false) });
    seedDeployment(4, { posterKeys: ["poster-d"], reviews: answers("yes", "yes", ago(34), false) });
    const shown = { successRuleMet: { n: 4, m: 4 }, wouldWorkAgain: { n: 1, m: 3 } };
    expect((await read()).record).toMatchObject(shown);
    // The company of f answered 40 days ago; the site of f answers today. Its answer is revealed today, behind d: the
    // first group is still a, b, c. (Placed 14 days after the company's answer, it would have gone in after a.)
    seedDeployment(5, { posterKeys: ["poster-f"], reviews: { site: { successRule: "yes", again: "yes", atIso: ago(0),
      statementVersion: REVIEW_SITE_STATEMENT_VERSION }, company: { again: "no", atIso: ago(40), statementVersion: REVIEW_COMPANY_STATEMENT_VERSION } } });
    expect((await read()).record).toMatchObject({ successRuleMet: { n: 5, m: 5 }, wouldWorkAgain: { n: 1, m: 3 } });
  });

  it("an unlisted company's header carries no record, on the server and after the page's sanitizer", async () => {
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(100) }] });
    expect((await putOffer(NORTH)).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    const profile = await siteProfile(offer.offerRef);
    expect(profile.status, profile.raw).toBe(200);
    expect(profile.body.profile.listed).toBe(false);
    expect(profile.body.profile).not.toHaveProperty("record");
    expect(sanitizeCompanyProfile(profile.body.profile)).not.toHaveProperty("record");
    // Even a record sent beside an unlisted header is not kept.
    expect(sanitizeCompanyProfile({ ...profile.body.profile, record: ZEROS })).not.toHaveProperty("record");
  });

  it("when the deployments cannot be read, the page carries no record and no list, and On Fullshift as before", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(100) }] });
    const spy = vi.spyOn(finalTermsModule, "companyDeploymentsOf").mockRejectedValueOnce(new Error("read failed"));
    try {
      const page = await publicPage(slugOf(NORTH));
      expect(page.status, page.raw).toBe(200);
      expect(spy).toHaveBeenCalled();
      expect(page.body.profile).not.toHaveProperty("record");
      expect(page.body.profile).not.toHaveProperty("deployments");
      expect(page.body.profile.onBlueprint).toEqual({ introductions: 0, visits: 0, deployments: 0 });
    } finally { spy.mockRestore(); }
    // Read again, it is counted.
    expect((await publicPage(slugOf(NORTH))).body.profile.record).toMatchObject({ deployments: 1, reachedWorking: 1 });
  });

  it("counts days to working in whole days, and leaves out a Doing the job mark dated before the agreement", async () => {
    const agreedAtIso = ago(200);
    // Marked working before the site agreed the terms: left out, not read as 0 days.
    seedDeployment(1, { agreedAtIso, marks: [{ by: "site", state: "robot_working", atIso: ago(203) }] });
    // 10 days and 23 hours: 10.
    seedDeployment(2, { agreedAtIso, marks: [{ by: "site", state: "robot_working", atIso: ago(190, 23 * 3_600_000) }] });
    seedDeployment(3, { agreedAtIso, marks: [{ by: "site", state: "robot_working", atIso: ago(190, 23 * 3_600_000) }] });
    expect((await read()).record).not.toHaveProperty("typicalDaysToWorking");
    // The same day as the agreement: 0.
    seedDeployment(4, { agreedAtIso, marks: [{ by: "site", state: "robot_working", atIso: agreedAtIso }] });
    expect((await read()).record.typicalDaysToWorking).toBe(10);
    seedDeployment(5, { agreedAtIso, marks: [{ by: "site", state: "robot_working", atIso: ago(200, 3_600_000) }] });
    expect((await read()).record.typicalDaysToWorking).toBe(0);
  });

  it("counts Working past 90 days only from days that were on Fullshift", async () => {
    const working = (atIso: string): Mark => ({ by: "company", state: "robot_working", atIso });
    // Three honest deployments, working 10, 20 and 30 days after terms agreed 200 days ago.
    for (const [weeks, days] of [[1, 10], [2, 20], [3, 30]]) seedDeployment(weeks, { agreedAtIso: ago(200), marks: [working(ago(200 - days))] });
    expect((await read()).record).toMatchObject({ workingPast90: 3, typicalDaysToWorking: 20 });
    // Terms agreed today with a Doing the job mark dated four months ago: not past 90 days, not in the days to working.
    seedDeployment(4, { agreedAtIso: ago(0), marks: [working(ago(120))] });
    expect((await read()).record).toMatchObject({ workingPast90: 3, typicalDaysToWorking: 20, reachedWorking: 4 });
    // Stopped and resumed last week: the run since the resume is a week long.
    seedDeployment(5, { agreedAtIso: ago(200), marks: [working(ago(150)), stop("site", ago(10), "early", "broke_down"), working(ago(7))] });
    expect((await read()).record.workingPast90).toBe(3);
    // Honest: working 91 days since terms agreed 95 days ago.
    seedDeployment(6, { agreedAtIso: ago(95), marks: [working(ago(91))] });
    expect((await read()).record.workingPast90).toBe(4);
    // Working from the day of the agreement, 89 days ago: not yet.
    seedDeployment(7, { agreedAtIso: ago(89), marks: [working(ago(89))] });
    expect((await read()).record.workingPast90).toBe(4);
  });

  it("a test agreement changes nothing", async () => {
    seedDeployment(1, { marks: [{ by: "site", state: "robot_working", atIso: ago(100) }] });
    const before = await read();
    seedDeployment(2, { test: true, marks: [stop("site", ago(20), "early", "cost"), stop("company", ago(19), "early", "cost")],
      reviews: answers("yes", "yes") });
    expect(await read()).toEqual(before);
  });

  it("the public page carries the record and never an again answer, in the record or in a recorded line", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    for (const weeks of [1, 2, 3]) seedDeployment(weeks, { agreedAtIso: "2026-06-01T00:00:00.000Z",
      marks: [{ by: "site", state: "robot_working", atIso: `2026-06-${10 + weeks}T00:00:00.000Z` }, stop("site", "2026-08-01T00:00:00.000Z", "early", "other"),
        stop("company", "2026-08-02T00:00:00.000Z", "early", "needs_changed")],
      reviews: answers(weeks === 1 ? "no" : "yes", weeks === 3 ? "no" : "yes", "2026-08-05T00:00:00.000Z") });
    const page = await publicPage(slugOf(NORTH));
    expect(page.status, page.raw).toBe(200);
    expect(page.body.profile.record).toEqual({ ...ZEROS, deployments: 3, reachedWorking: 3, stoppedEarly: 3, typicalDaysToWorking: 11,
      successRuleMet: { n: 2, m: 3 }, wouldWorkAgain: { n: 2, m: 3 } });
    expect(page.body.profile.deployments.items.map((item: { status: string }) => item.status)).toEqual(["stopped_early", "stopped_early", "stopped_early"]);
    expect(page.raw).not.toContain("\"again\"");
    const recorded = JSON.stringify(page.body.profile.deployments.items.map((item: { recorded: string[] }) => item.recorded));
    expect(recorded).toContain("The site recorded: Something else.");
    expect(recorded).not.toMatch(/again|"yes"|"no"/i);
    expect(payloadPriceFindings(JSON.parse(page.raw))).toEqual([]);
  });
});

// Three offers (owner, 2026-11-30): listed once any published offer's statement lists the company, and shown only from
// the offers that do. An offer under `.1` says who sees it, and nothing public is built from it.
describe("listing where only some of a company's offers were published under a statement that lists it", () => {
  const second = (extra: Record<string, unknown> = {}) => ({ ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_6_VERSION, offerIndex: 2,
    kinds: ["cleaning"], limits: { ...OFFER.limits, states: ["OH"] }, robots: { kinds: ["arm", "mobile_arm"], models: [] },
    robotKinds: ["mobile_arm"], ...extra });
  const names = async () => { resetPublicCompaniesCache(); return (await list()).body.companies.map((card: { name: string }) => card.name); };

  it("lists the company with that offer's kinds, places and robots only, and gives it its page and past-deployments form", async () => {
    expect((await putOffer(NORTH)).status).toBe(200);
    expect(await names()).toEqual([]);
    expect((await putOffer(NORTH, second())).status).toBe(200);
    expect(await names()).toEqual(["North Robotics"]);
    const card = { kinds: ["cleaning"], states: ["OH"], robots: ["mobile_arm"] };
    expect((await list()).body.companies[0]).toMatchObject(card);
    expect((await list("?kind=palletizing")).body.companies).toEqual([]);
    expect((await list("?state=TX")).body.companies).toEqual([]);
    // Its own read says which offer lists it, with the page's address, so its home and that offer's form link to the page.
    const own = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    expect(own.body.offer.publicSlug).toBe(slugOf(NORTH));
    expect(own.body.offers.map((line: { lists?: boolean }) => line.lists)).toEqual([undefined, true]);
    const page = await publicPage(slugOf(NORTH));
    expect(page.status, page.raw).toBe(200);
    expect(page.body.profile).toMatchObject({ kinds: card.kinds, states: card.states, robots: { kinds: card.robots } });
    expect(page.raw).not.toMatch(/palletizing|"TX"/);
    const { companyPastDeployments } = await import("../utils/pastDeployments");
    expect(await companyPastDeployments(sha(NORTH.email), NORTH)).toMatchObject({ page: true, slug: slugOf(NORTH) });
    // Paused again, it leaves the list and has no page.
    expect((await putOffer(NORTH, second({ published: false }))).status).toBe(200);
    expect(await names()).toEqual([]);
    expect((await publicPage(slugOf(NORTH))).status).toBe(404);
  });
});

// A company that pauses its offer leaves the cached list at once (`companyProfileCache.ts`).
describe("the public list's cache around a save", () => {
  const listedNames = async () => (await list()).body.companies.map((card: { name: string }) => card.name);

  it("keeps nothing read between a pause's write and its commit", async () => {
    await putOffer(NORTH, V2);
    expect(await listedNames()).toEqual(["North Robotics"]);
    const real = sharedFakeFirestore.runTransaction;
    const spy = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation((async (fn: (tx: unknown) => Promise<any>) =>
      real(async tx => { const value = await fn(tx); if (value?.offer) await listedNames(); return value; })) as never);
    try { expect((await putOffer(NORTH, { ...V2, published: false })).status).toBe(200); } finally { spy.mockRestore(); }
    expect(await listedNames()).toEqual([]);
  });

  it("builds the list once for visitors who arrive together, and counts a company's introductions once in ten minutes", async () => {
    await putOffer(NORTH, PROFILE_OFFER);
    state.readLog = [];
    const read = (collection: string) => state.readLog!.filter(entry => entry.startsWith(collection)).length;
    try {
      const { listPublicCompanies } = await import("../utils/companyProfiles");
      const [first, second] = await Promise.all([listPublicCompanies({}, 0), listPublicCompanies({}, 0)]);
      expect(second).toEqual(first);
      const once = { offers: read("pilotOffers"), events: read("billableEvents") };
      expect(once.events).toBeGreaterThan(0);
      resetPublicCompaniesCache();
      state.readLog.length = 0;
      await list();
      expect({ offers: read("pilotOffers"), events: read("billableEvents") }).toEqual(once);
      // The list is rebuilt after its minute, without counting again until the ten are up.
      const now = Date.now();
      const clock = vi.spyOn(Date, "now").mockReturnValue(now + 61_000);
      try {
        state.readLog.length = 0;
        await list();
        expect(read("pilotOffers")).toBeGreaterThan(0);
        expect(read("billableEvents")).toBe(0);
        clock.mockReturnValue(now + 11 * 60_000);
        state.readLog.length = 0;
        await list();
        expect(read("billableEvents")).toBe(once.events);
      } finally { clock.mockRestore(); }
    } finally { state.readLog = undefined; }
  });

  it("does not keep a load that began before the cache was emptied", async () => {
    const { cachedPublicCompanies, cachedPublicJobOffers } = await import("../utils/companyProfileCache");
    for (const cached of [cachedPublicCompanies, cachedPublicJobOffers]) {
      resetPublicCompaniesCache();
      let finish!: (value: string) => void;
      const slow = cached(() => new Promise<string>(resolve => { finish = resolve; }));
      resetPublicCompaniesCache();
      finish("before");
      expect(await slow).toBe("before");
      expect(await cached(async () => "after")).toBe("after");
    }
  });
});

describe("the latest year a past job may carry", () => {
  it("is the calendar year furthest ahead anywhere, never beyond it", async () => {
    const { pastWorkYearOk } = await import("../../client/src/lib/companyProfiles");
    expect(pastWorkYearOk(2027, new Date("2026-12-31T09:59:00.000Z"))).toBe(false);
    expect(pastWorkYearOk(2027, new Date("2026-12-31T10:00:00.000Z"))).toBe(true);
    expect(pastWorkYearOk(2028, new Date("2026-12-31T23:59:00.000Z"))).toBe(false);
  });
});
