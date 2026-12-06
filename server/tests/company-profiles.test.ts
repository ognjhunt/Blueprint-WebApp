// @vitest-environment node
/**
 * Spec 10 (owner, 2026-11-28), OFFLINE: a deployment company's page and the public list, against the fake Firestore with
 * the real routes (the company's offer, the site's status and its offer-profile read, the public list and pages).
 *
 * What this pins:
 * - a company under the shipped offer statement (`.1`) has no robots, no past work, is not listed, has no public page,
 *   and a site whose job fits sees its header and terms only;
 * - under `.2`: robots and past work round-trip; contact details, names and off-site links are refused at save in one
 *   sentence; six past jobs at most; the public payloads hold no terms, email, phone, person's name or company id;
 * - the site's profile read answers only for an offer the job's page shows now, with no company id in any URL;
 * - "On Blueprint" counts made, cancelled, retried, marked and unmarked introductions right, and shows nothing below one;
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
  PILOT_OFFER_STATEMENT_4_VERSION, PILOT_OFFER_STATEMENT_VERSION, setAutoIntroduceOfferedForTests } from "../../client/src/lib/pilotOffers";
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
    expect(profile.body.profile).toEqual({ name: "North Robotics", website: "https://north.example", domainChecked: true, listed: false });
    expectNoContact(profile.raw, NORTH);
  });

  // `.4` (owner, 2026-12-01, "i approve") is the shorter statement and lists the company as `.3` and `.2` do; `.3` and `.2`
  // keep listing the companies that published under them (below).
  it("the form shows and records .4 from now on, and a company on .1 moves to .4 when it next saves", async () => {
    await putOffer(NORTH);
    const read = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    expect(read.body.statement).toEqual({ version: PILOT_OFFER_STATEMENT_4_VERSION, text: PILOT_OFFER_STATEMENT_4 });
    expect((await putOffer(NORTH, { ...PROFILE_OFFER, statementVersion: PILOT_OFFER_STATEMENT_4_VERSION })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ statementVersion: PILOT_OFFER_STATEMENT_4_VERSION, publicSlug: expect.stringMatching(/^c-[a-f0-9]{20}$/) });
    resetPublicCompaniesCache();
    expect((await list()).body.companies.map((card: { name: string }) => card.name)).toContain("North Robotics");
    // It keeps what `.4` names for its page: its robots and past work.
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

  it("refuses contact details in a line or a model name, a name in a line, an off-site link, a future year and a seventh past job", async () => {
    const tries: Array<[unknown, number, string]> = [
      [{ ...PROFILE_OFFER, robots: { kinds: ["arm"], models: ["Call 415 555 0199"] } }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, robots: { kinds: ["arm"], models: ["Person North"] } }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[1], line: "Email us at sales@north.example for references" }] }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[1], line: "Unloaded trailers at 12 Main Street, Austin" }] }, 400, PROFILE_REFUSAL_SENTENCES.profile_contact],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[1], line: "Palletizing for Acme Foods" }] }, 400, PROFILE_REFUSAL_SENTENCES.profile_name],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], url: "https://south.example/work" }] }, 400, PROFILE_REFUSAL_SENTENCES.past_work_link],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], url: "http://north.example/work" }] }, 400, PROFILE_REFUSAL_SENTENCES.past_work_link],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], url: "https://user:pw@north.example/work" }] }, 400, PROFILE_REFUSAL_SENTENCES.past_work_link],
      [{ ...PROFILE_OFFER, pastWork: [{ ...WORK[0], year: new Date().getUTCFullYear() + 1 }] }, 400, PAST_WORK_YEAR_REFUSED],
      [{ ...PROFILE_OFFER, pastWork: Array.from({ length: 7 }, () => WORK[1]) }, 400, PAST_WORK_TOO_MANY],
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
    expect(listed.body.companies).toEqual([{ slug: slugOf(NORTH), name: "North Robotics", kinds: OFFER.kinds, robots: ROBOTS.kinds, states: ["TX"] }]);
    const page = await publicPage(slugOf(NORTH));
    expect(page.status, page.raw).toBe(200);
    expect(page.body.profile).toEqual({ name: "North Robotics", website: "https://north.example", domainChecked: true, listed: true,
      kinds: OFFER.kinds, states: ["TX"], robots: ROBOTS, pastWork: WORK, onBlueprint: { introductions: 0, visits: 0, deployments: 0 } });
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

describe("On Blueprint", () => {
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
    for (const card of first.body.companies) expect(Object.keys(card).every(key => ["slug", "name", "kinds", "robots", "states", "markUrl", "introductions"].includes(key))).toBe(true);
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

describe("how the robot does the job (an option for the owner, 2026-12-06)", () => {
  const V4 = { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_4_VERSION };
  const AUTO = { ...V4, autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION };
  beforeEach(() => setAutoIntroduceOfferedForTests(true));

  it("stores one of the three, drops anything else without refusing the save, clears on null and keeps it when absent", async () => {
    const saved = await putOffer(NORTH, { ...V4, robotRun: "remote_help" });
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body.offer.robotRun).toBe("remote_help");
    expect(offerDoc(NORTH).robotRun).toBe("remote_help");
    // Absent: left as it was.
    expect((await putOffer(NORTH, V4)).status).toBe(200);
    expect(offerDoc(NORTH).robotRun).toBe("remote_help");
    // Anything else is dropped: the offer saves with no answer.
    for (const robotRun of ["teleop", "ON_ITS_OWN", 7, { kind: "on_its_own" }, ["on_its_own"], ""]) {
      expect((await putOffer(NORTH, { ...V4, robotRun: "on_its_own" })).status).toBe(200);
      const dropped = await putOffer(NORTH, { ...V4, robotRun });
      expect(dropped.status, JSON.stringify(robotRun)).toBe(200);
      expect(offerDoc(NORTH), JSON.stringify(robotRun)).not.toHaveProperty("robotRun");
      expect(dropped.body.offer).not.toHaveProperty("robotRun");
    }
    // Null clears it.
    expect((await putOffer(NORTH, { ...V4, robotRun: "remote_operated" })).status).toBe(200);
    expect((await putOffer(NORTH, { ...V4, robotRun: null })).status).toBe(200);
    expect(offerDoc(NORTH)).not.toHaveProperty("robotRun");
    // A stored value that is not one of the three reads as none.
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, { ...offerDoc(NORTH), robotRun: "teleop" });
    const read = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    expect(read.body.offer).not.toHaveProperty("robotRun");
    // Offers 2 and 3 hold their own; offer 1's stays as it was.
    expect((await putOffer(NORTH, { ...V4, robotRun: "on_its_own" })).status).toBe(200);
    const second = await putOffer(NORTH, { ...V4, kinds: ["cleaning"], offerIndex: 2, robotRun: "remote_operated" });
    expect(second.status, second.raw).toBe(200);
    expect(second.body.offer.robotRun).toBe("remote_operated");
    expect(offerDoc(NORTH).moreOffers[0].robotRun).toBe("remote_operated");
    expect(offerDoc(NORTH).robotRun).toBe("on_its_own");
  });

  it("leaves an offer saved before it exactly as it was, and never changes a revision or the agreement in advance", async () => {
    // An offer saved without the answer, as every offer before it was: nothing new on its record.
    const old = await putOffer(NORTH, AUTO);
    expect(old.status, old.raw).toBe(200);
    const before = { ...offerDoc(NORTH) };
    expect(before).not.toHaveProperty("robotRun");
    const [card] = (await sitePilot())!.offers;
    expect(card).not.toHaveProperty("robotRun");
    expect(card.introducesAtOnce).toBe(true);
    expect(card.revision).toBe(before.revision);
    // A save of the same offer without the answer stores the same revision and the same agreement.
    expect((await putOffer(NORTH, { ...V4 })).status).toBe(200);
    expect(offerDoc(NORTH)).toMatchObject({ revision: before.revision, autoIntroduce: true, autoIntroduceRevision: before.autoIntroduceRevision });
    expect(offerDoc(NORTH)).not.toHaveProperty("robotRun");
    // The answer, set and changed, as the robots are: the revision and the agreement stand, and the site's card still
    // says the company meets as soon as a site asks.
    for (const robotRun of ["on_its_own", "remote_operated", null]) {
      const saved = await putOffer(NORTH, { ...V4, robotRun });
      expect(saved.body.offer.revision).toBe(before.revision);
      expect(saved.body.offer.autoIntroduceActs).toBe(true);
      expect(offerDoc(NORTH)).toMatchObject({ revision: before.revision, autoIntroduceRevision: before.autoIntroduceRevision });
      const [now] = (await sitePilot())!.offers;
      expect(now).toMatchObject({ revision: before.revision, introducesAtOnce: true });
    }
  });

  it("is shown to a site whose job fits, also once it asked, and never on the public page, the list or the company's job page", async () => {
    expect((await putOffer(NORTH, { ...V4, robots: ROBOTS, robotKinds: ["arm"], robotRun: "remote_help" })).status).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.robotRun).toBe("remote_help");
    // The site asks; the answer is read from the offer that holds the terms the request holds.
    const asked = await requestPilot(offer.offerRef);
    expect(asked.status, asked.raw).toBe(200);
    const [requested] = (await sitePilot())!.offers;
    expect(requested.request.state).toBe("requested");
    expect(requested.robotRun).toBe("remote_help");
    // Not on the company's page as anyone or the site's panel sees it, the list, or the company's own job data.
    resetPublicCompaniesCache();
    for (const raw of [(await publicPage(slugOf(NORTH))).raw, (await list()).raw, (await siteProfile(offer.offerRef)).raw,
      JSON.stringify(await companyPage(NORTH))]) {
      expect(raw).not.toMatch(/robotRun|remote_help|helping remotely/);
    }
    expect(JSON.stringify(await companyPage(NORTH))).toContain("palletizing");
    // The request records the terms only.
    expect(JSON.stringify(state.docs.get(`inboundRequests/${ID}/pilotRequests/${sha(NORTH.email)}`))).not.toContain("robotRun");
  });

  it("plays no part in which offers fit which jobs", async () => {
    expect((await putOffer(NORTH, { ...V4, robotRun: "remote_operated" })).status).toBe(200);
    expect((await putOffer(SOUTH, { ...V4 })).status).toBe(200);
    const shown = (await sitePilot())!.offers;
    expect(shown).toHaveLength(2);
    expect(shown.map(row => row.robotRun ?? null).sort()).toEqual([null, "remote_operated"].sort());
  });
});

describe("what the site pays per robot-hour or per item, never on a public page (an option for the owner, 2026-12-06)", () => {
  it("keeps the figure, its minimum and its set-up for a site whose job fits, off the public page, the list and the company panel", async () => {
    const terms = { ...OFFER.terms, sitePays: { kind: "per_robot_hour", low: 14, high: 18, minMonthHours: 80, setUp: 10000 } };
    const saved = await putOffer(NORTH, { ...OFFER, statementVersion: PILOT_OFFER_STATEMENT_4_VERSION, robots: ROBOTS, terms });
    expect(saved.status, saved.raw).toBe(200);
    const [offer] = (await sitePilot())!.offers;
    expect(offer.offer.terms.sitePays).toEqual(terms.sitePays);
    resetPublicCompaniesCache();
    for (const raw of [(await publicPage(slugOf(NORTH))).raw, (await list()).raw, (await siteProfile(offer.offerRef)).raw]) {
      expect(raw).not.toMatch(TERM_KEYS);
      expect(raw).not.toMatch(/per_robot_hour|minMonthHours|setUp|robot-hour|10000/);
    }
  });
});
