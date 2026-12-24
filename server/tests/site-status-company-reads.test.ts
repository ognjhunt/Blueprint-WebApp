// @vitest-environment node
/**
 * What one read of the site's job page costs in Firestore reads, against how many deployment companies Fullshift has
 * approved (the efficiency audit of 2026-12-02, finding E2). The page reads its status every few seconds while it is
 * open, so a read that grows with the approved companies grows with every company Fullshift approves, on every open
 * page. This pins that it does not: with 1, 50 or 500 approved companies, all sent the job and all with a published
 * offer, the same job with the same answers and offers costs the same reads.
 *
 * OFFLINE: the real routes and modules against the fake Firestore, which counts each document read as Firestore bills it
 * (`readLog`); sign-in and email are fakes, and the name check's model pass is a script that finds nothing.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";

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
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true, allowed: companyMaySeeJobs(record), staff: false },
      viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { posterEmailKey } = await import("../utils/sitePoster");
const { forgetSharedReads } = await import("../utils/sharedRead");

const ID = "req-status-reads";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-29T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const SITE_EMAIL = "owner@site-reads.example";
/**
 * Measured 2026-12-02 (`BLUEPRINT_PRINT_STATUS_READS=1` prints them by collection): one status read of this job, once the
 * page has read it before, beside its send rows. Before, it also read every approved company's record twice and every
 * published offer: 244 reads with 50 approved companies, 2,044 with 500. A change that adds a read here says so by
 * changing this number; one that grows with the companies fails the 50-against-500 check whatever this says.
 */
// 46 from 2026-12-08: one query of the deployments agreed on Fullshift for each of the five cards the page shows (two applicants, three offers), however many companies are approved.
// 42 from 2026-12-24: the job's screened words are read with one query, not one per status (two empty queries fewer for each of its two reads of them).
// 37 from 2026-12-24: each shown company's agreed count is kept a few minutes (`sharedReadByKey`): five counts fewer.
const STATUS_READS_BESIDE_SENDS = 37;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

function company(tag: string) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag}.example`,
    name: `Person ${tag}`, email: `contact@${tag}.example`, company: `${tag} Robotics`, website: `https://${tag}.example`,
    status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z",
    decidedBy: "ops" };
}
/** An offer that fits the job (palletizing in Texas), and one that does not (machine tending in California). */
const FITS = { published: true, kinds: ["palletizing", "pick_and_place"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" }, statementVersion: PILOT_OFFER_STATEMENT_VERSION };
const ELSEWHERE = { ...FITS, kinds: ["machine_tending"], limits: { ...FITS.limits, states: ["CA"] } };

let server: Server;
let base = "";
const CSRF = { "content-type": "application/json", cookie: "csrf_token=r-test", "x-csrf-token": "r-test" };
function signIn(email: string) {
  const token = `token-${email}`;
  seams.tokens.set(token, { uid: `uid-${email}`, email });
  return { Authorization: `Bearer ${token}` };
}
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
}
const ownerToken = () => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });
const siteStatus = () => call("GET", `/api/site-task-brief/${ownerToken()}/status`);

/**
 * The job, its approved companies and what they did: `count` companies, every one sent the job and with a published offer;
 * three of the offers fit the job (the first three companies'); two companies applied; three companies opened it (fewer
 * when there are fewer companies).
 */
async function seed(count: number) {
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack 12 kg cartons onto the pallet at the end of the line.",
    confirmedAtIso: AT });
  state.docs.set(`inboundRequests/${ID}`, {
    requestId: ID, contact: { email: `encrypted:${SITE_EMAIL}` }, contactEmail: SITE_EMAIL,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us",
      siteLocation: "encrypted:77 Long Lane, Austin", siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE_EMAIL), poster_email_proof: { key: posterEmailKey(SITE_EMAIL), proven_at_iso: AT },
    job_facts: { weight: "5_15kg", funding: "approved", updatedAtIso: AT },
  });
  const emails: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const record = company(`c${String(index).padStart(4, "0")}`);
    emails.push(record.email);
    state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  }
  // Each company's offer, saved through the real route for the first, the rest stored as it stores them.
  const saved = await call("PUT", "/api/site-worlds/pilot-offer", FITS, signIn(emails[0]));
  expect(saved.status, saved.raw).toBe(200);
  const stored = state.docs.get(`pilotOffers/${sha(emails[0])}`) as Record<string, unknown>;
  emails.slice(1).forEach((email, index) => state.docs.set(`pilotOffers/${sha(email)}`, { ...stored, companyId: sha(email),
    ...(index < 2 ? {} : { kinds: ELSEWHERE.kinds, limits: ELSEWHERE.limits }) }));
  expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true, count });
  // Two applications, and three companies that opened the job's page.
  for (const email of emails.slice(0, 2)) {
    const answered = await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "We do this every day.",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(email));
    expect(answered.status, answered.raw).toBe(200);
  }
  for (const email of emails.slice(0, 3)) expect((await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(email))).status).toBe(200);
}

/** The reads one status read of the site's page makes, by collection, once the page has been read before (as a poll is). */
async function readsOfOneStatusRead() {
  expect((await siteStatus()).status).toBe(200);
  state.readLog = [];
  try {
    const { status, body } = await siteStatus();
    expect(status).toBe(200);
    const byCollection: Record<string, number> = {};
    for (const collection of state.readLog) byCollection[collection] = (byCollection[collection] ?? 0) + 1;
    return { total: state.readLog.length, byCollection, body };
  } finally { state.readLog = undefined; }
}

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  forgetSharedReads();
  state.docs.clear();
  state.readLog = undefined;
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  app.use("/api/site-task-brief", briefRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  state.readLog = undefined;
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

/**
 * The job's own send rows. Since 2026-12-24 the automatic send's rows are counted, not read one per company
 * (`siteSendsOf`): the row count, the automatic ones, any voided one and the first send.
 */
const SENDS = "inboundRequests/*/companySends";

describe("one status read of the site's job page", () => {
  it("costs the same reads with 50 or 500 approved companies, all of them sent the job", async () => {
    const reads: Record<number, Awaited<ReturnType<typeof readsOfOneStatusRead>>> = {};
    for (const count of [1, 50, 500]) {
      state.docs.clear();
      forgetSharedReads();
      await seed(count);
      reads[count] = await readsOfOneStatusRead();
      // The page shows what it showed before: the applications, the offers that fit, the views and the job sent to all.
      const { companies, pilotOffers } = reads[count].body.companyStatus;
      expect(companies.sent.count).toBe(count);
      expect(companies.entries.filter((entry: { kind: string }) => entry.kind === "answered")).toHaveLength(Math.min(2, count));
      expect(companies.views).toBe(Math.min(3, count));
      expect(pilotOffers.offers).toHaveLength(Math.min(3, count));
    }
    if (process.env.BLUEPRINT_PRINT_STATUS_READS === "1") console.log(JSON.stringify(Object.fromEntries(Object.entries(reads)
      .map(([count, read]) => [count, { total: read.total, byCollection: read.byCollection }])), null, 1));
    // Nothing grows with the approved companies: not them, not their offers, not their records, and not the job's send
    // rows, one for each company it was sent to.
    for (const count of [50, 500]) expect(reads[count].byCollection[SENDS]).toBe(4);
    expect(reads[500].total).toBe(reads[50].total);
    expect(reads[500].total - reads[500].byCollection[SENDS]).toBe(STATUS_READS_BESIDE_SENDS);
    expect(reads[500].byCollection.deploymentAgreements ?? 0).toBe(0);
    expect(reads[500].byCollection.robotTeamAccess).toBeLessThanOrEqual(5);
    expect(reads[500].byCollection.pilotOffers ?? 0).toBe(0);
  }, 120_000);

  it("reads the approved companies and the published offers once a minute, however many pages read the status", async () => {
    await seed(20);
    expect((await siteStatus()).status).toBe(200);
    state.readLog = [];
    const readsOf = (collection: string) => state.readLog!.filter(read => read === collection).length;
    try {
      const statuses = await Promise.all([siteStatus(), siteStatus(), siteStatus()]);
      for (const { status } of statuses) expect(status).toBe(200);
      // Each read reads only the records of the two companies that applied and the three whose offers fit.
      expect(readsOf("robotTeamAccess")).toBe(3 * (2 + 3));
      expect(readsOf("pilotOffers")).toBe(0);
      // Forgotten (as a decision or a save in this process does): the three reads share one read of each.
      forgetSharedReads();
      state.readLog = [];
      await Promise.all([siteStatus(), siteStatus(), siteStatus()]);
      expect(readsOf("robotTeamAccess")).toBe(3 * (2 + 3) + 20);
      // The twenty records with offer 1 published, and the query for offers 2 and 3 that finds none.
      expect(readsOf("pilotOffers")).toBe(20 + 1);
    } finally { state.readLog = undefined; }
  });
});
