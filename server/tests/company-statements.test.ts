// @vitest-environment node
/**
 * A company's standing statements (spec 2026-12-09, "A company's standing statements"), OFFLINE against the fake Firestore
 * with the real routes: saved with their own press under their own statement on the company's own record, never on an
 * offer; shown on its public page and card, to a site beside its offer and its application, only under a version in force;
 * and "If it stops" handed to its final-terms form as a starting value.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { PILOT_OFFER_STATEMENT_4_VERSION } from "../../client/src/lib/pilotOffers";
import { COMPANY_STATEMENTS_STATEMENT_VERSION, COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION } from "../../client/src/lib/standsBehind";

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
const { default: publicRouter } = await import("../routes/public-companies");
const { resetPublicCompaniesCache } = await import("../utils/companyProfileCache");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { saveCompanyStatements, companyStatementsOf } = await import("../utils/companyStatements");
const { companyFinalTermsFor } = await import("../utils/finalTerms");

const ID = "req-statements";
const CAPTURE = `walkthrough-${ID}`;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { email: "owner@site-statements.example", address: "77 QUOKKA Lane, Austin" };

function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_STATEMENT_4_VERSION, robots: { kinds: ["arm"], models: [] }, pastWork: [],
};
const FULL = { insurance: { validTo: "2099-06" }, riskAssessment: "own_staff", ifItStops: { answer: "within_2_hours", onSite: "next_working_day" },
  remoteOperation: "when_stuck", footage: "not_kept" };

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
const putStatements = (record: { email: string }, statements: unknown, statementVersion = COMPANY_STATEMENTS_STATEMENT_VERSION) =>
  call("PUT", "/api/site-worlds/company-statements", { statements, statementVersion }, signIn(record));
const companyDoc = (record: { email: string }) => state.docs.get(`robotTeamAccess/${sha(record.email)}`) as Record<string, any>;
const offerDoc = (record: { email: string }) => state.docs.get(`pilotOffers/${sha(record.email)}`) as Record<string, any> | undefined;
const token = () => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });
const siteStatus = async () => (await call("GET", `/api/site-task-brief/${token()}/status`)).body;

beforeEach(async () => {
  state.docs.clear();
  resetPublicCompaniesCache();
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  seams.tokens.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: sharedCompanyClip(CAPTURE) });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: null,
    successCriteria: { successDefinition: "Every carton is on the pallet, square." } });
  state.docs.set(`inboundRequests/${ID}`, {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteLocation: `encrypted:${SITE.address}`,
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      consent_attestation: { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" } },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(ID),
    job_facts: { weight: "5_15kg", hours: "two_shifts", updatedAtIso: "2026-11-28T00:00:00.000Z" },
  });
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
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

describe("saving", () => {
  it("stores the sanitized set with its version, time and uid on the company's record, and writes no offer", async () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    const saved = await saveCompanyStatements({ companyId: sha(NORTH.email), uid: "uid-north", statements: FULL,
      statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION }, () => now);
    expect(saved).toEqual({ ok: true, standsBehind: FULL });
    expect(companyDoc(NORTH).standsBehind).toEqual({ ...FULL, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION,
      savedAtIso: "2026-12-09T12:00:00.000Z", savedByUid: "uid-north" });
    // The rest of the record is as it was.
    expect({ ...companyDoc(NORTH), standsBehind: undefined }).toEqual({ ...NORTH, standsBehind: undefined });
    expect([...state.docs.keys()].some(key => key.startsWith("pilotOffers/"))).toBe(false);
  });

  it("takes a save under .1 and under .2, each recorded under the version sent, and shows a record saved under .1", async () => {
    expect(COMPANY_STATEMENTS_STATEMENT_VERSION).toBe("company-statements-2026-12-15.2");
    for (const version of [COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION, COMPANY_STATEMENTS_STATEMENT_VERSION]) {
      const saved = await putStatements(NORTH, FULL, version);
      expect(saved.status, saved.raw).toBe(200);
      expect(companyDoc(NORTH).standsBehind).toMatchObject({ statementVersion: version });
      expect(companyStatementsOf(companyDoc(NORTH), Date.now())).toEqual(FULL);
    }
  });

  it("refuses an unknown statement version and a body it cannot read, and changes nothing", async () => {
    expect(await saveCompanyStatements({ companyId: sha(NORTH.email), uid: "u", statements: FULL, statementVersion: "company-statements-2026-01-01.0" }))
      .toEqual({ ok: false, reason: "statement" });
    expect(await saveCompanyStatements({ companyId: sha(NORTH.email), uid: "u", statements: "all of them",
      statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION })).toEqual({ ok: false, reason: "invalid" });
    expect(await saveCompanyStatements({ companyId: sha(NORTH.email), uid: "u", statements: { footage: "sold" },
      statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION })).toEqual({ ok: false, reason: "invalid" });
    expect(companyDoc(NORTH)).not.toHaveProperty("standsBehind");
    const refused = await putStatements(NORTH, FULL, "company-statements-2026-01-01.0");
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("The wording on this page has changed. Reload the page, read it, then save again.");
    expect((await putStatements(NORTH, { footage: "sold" })).status).toBe(400);
    expect((await call("PUT", "/api/site-worlds/company-statements", { statements: FULL, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION,
      extra: 1 }, signIn(NORTH))).status).toBe(400);
    expect(companyDoc(NORTH)).not.toHaveProperty("standsBehind");
  });

  it("works for a company with no offer, reads back, and takes back what it said with an empty set", async () => {
    const saved = await putStatements(NORTH, FULL);
    expect(saved.status, saved.raw).toBe(200);
    expect(saved.body).toEqual({ standsBehind: FULL });
    expect(offerDoc(NORTH)).toBeUndefined();
    const read = await call("GET", "/api/site-worlds/company-statements", undefined, signIn(NORTH));
    expect(read.body).toEqual({ standsBehind: FULL, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION });
    // The offer form's own read carries them too, for the block beside the offer.
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH))).body.standsBehind).toEqual(FULL);
    expect((await putStatements(NORTH, {})).body).toEqual({ standsBehind: {} });
    expect(companyDoc(NORTH).standsBehind).toMatchObject({ statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION });
    expect(Object.keys(companyDoc(NORTH).standsBehind).sort()).toEqual(["savedAtIso", "savedByUid", "statementVersion"]);
  });

  it("answers a save with the same view as the read: an insurance month already past is not shown as stated", async () => {
    const past = { ...FULL, insurance: { validTo: "2020-01" } };
    const saved = await putStatements(NORTH, past);
    expect(saved.status, saved.raw).toBe(200);
    const read = await call("GET", "/api/site-worlds/company-statements", undefined, signIn(NORTH));
    expect(read.body.standsBehind).not.toHaveProperty("insurance");
    expect(saved.body).toEqual({ standsBehind: read.body.standsBehind });
  });

  it("does not touch, re-send or re-hash a published offer", async () => {
    expect((await putOffer(NORTH)).status).toBe(200);
    const before = structuredClone(offerDoc(NORTH));
    expect((await putStatements(NORTH, FULL)).status).toBe(200);
    expect(offerDoc(NORTH)).toEqual(before);
  });

  it("is refused for a company that is not approved, as the offer routes refuse", async () => {
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, status: "applied" });
    expect((await putStatements(NORTH, FULL)).status).toBe(403);
    expect((await call("GET", "/api/site-worlds/company-statements", undefined, signIn(NORTH))).status).toBe(403);
  });
});

describe("where they are shown", () => {
  async function listed() {
    expect((await putOffer(NORTH)).status).toBe(200);
    resetPublicCompaniesCache();
    return String(offerDoc(NORTH)!.publicSlug);
  }

  it("the public page and card of a listed company carry them, and {} with none stored or under a version not in force", async () => {
    const slug = await listed();
    expect((await call("GET", `/api/public/companies/${slug}`)).body.profile.standsBehind).toEqual({});
    expect((await call("GET", "/api/public/companies")).body.companies[0].standsBehind).toEqual({});
    await putStatements(NORTH, FULL);
    resetPublicCompaniesCache();
    const page = await call("GET", `/api/public/companies/${slug}`);
    expect(page.body.profile.standsBehind).toEqual(FULL);
    // Never the record's bookkeeping.
    expect(page.raw).not.toMatch(/savedByUid|savedAtIso|uid-contact/);
    expect((await call("GET", "/api/public/companies")).body.companies[0].standsBehind).toEqual(FULL);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...companyDoc(NORTH),
      standsBehind: { ...companyDoc(NORTH).standsBehind, statementVersion: "company-statements-2026-01-01.0" } });
    resetPublicCompaniesCache();
    expect((await call("GET", `/api/public/companies/${slug}`)).body.profile.standsBehind).toEqual({});
    expect((await call("GET", "/api/public/companies")).body.companies[0].standsBehind).toEqual({});
  });

  it("drops an insurance month that has passed", () => {
    const stored = { standsBehind: { insurance: { validTo: "2027-06" }, footage: "not_kept", statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION } };
    expect(companyStatementsOf(stored, Date.UTC(2027, 5, 30))).toEqual({ insurance: { validTo: "2027-06" }, footage: "not_kept" });
    expect(companyStatementsOf(stored, Date.UTC(2027, 6, 1))).toEqual({ footage: "not_kept" });
    expect(companyStatementsOf(undefined, Date.UTC(2027, 6, 1))).toEqual({});
  });

  it("the site's offer profile and the applicant card carry them", async () => {
    await listed();
    await putStatements(NORTH, FULL);
    const offers = (await siteStatus()).companyStatus?.pilotOffers?.offers as Array<{ offerRef: string; standsBehind?: unknown }>;
    // The offer card's one line (spec 2026-12-09, "Company profile") reads them from the card itself.
    expect(offers[0].standsBehind).toEqual(FULL);
    const profile = await call("GET", `/api/site-task-brief/${token()}/offer-profiles/${offers[0].offerRef}`);
    expect(profile.status, profile.raw).toBe(200);
    expect(profile.body.profile.standsBehind).toEqual(FULL);
    // The company sends its offer: its application shows its name, and its statements beside it.
    const sent = await call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`,
      { decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
    expect(sent.status, sent.raw).toBe(200);
    const entries = (await siteStatus()).companyStatus.companies.entries as Array<Record<string, any>>;
    const row = entries.find(entry => entry.kind === "answered");
    expect(row).toMatchObject({ applicant: { name: "North Robotics" }, standsBehind: FULL });
  });

  it("the site's offer profile of a company that is not listed carries them beside its header", async () => {
    expect((await putOffer(NORTH, { ...OFFER, statementVersion: "deployment-offer-2026-11-28.1", robots: undefined, pastWork: undefined })).status).toBe(200);
    await putStatements(NORTH, { riskAssessment: "left_to_site" });
    const offers = (await siteStatus()).companyStatus?.pilotOffers?.offers as Array<{ offerRef: string }>;
    const profile = await call("GET", `/api/site-task-brief/${token()}/offer-profiles/${offers[0].offerRef}`);
    expect(profile.body.profile).toEqual({ name: "North Robotics", website: "https://north.example", domainChecked: true, listed: false,
      standsBehind: { riskAssessment: "left_to_site" } });
  });

  it("the company's final-terms view starts If it stops from its statements", async () => {
    const companyId = sha(NORTH.email);
    state.docs.set(`inboundRequests/${ID}/introductions/${companyId}`, { schemaVersion: 1, alias: "Company A", outcomes: [] });
    expect((await companyFinalTermsFor(ID, companyId)).finalTerms).not.toHaveProperty("ifItStopsDefault");
    await putStatements(NORTH, FULL);
    expect((await companyFinalTermsFor(ID, companyId)).finalTerms!.ifItStopsDefault).toEqual(FULL.ifItStops);
  });
});
