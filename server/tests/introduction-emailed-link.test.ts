// @vitest-environment node
/**
 * Who may press what shares contact details or bills (owner, 2026-11-29; lane I of the job-workflow stress test): on a
 * site's job, "Introduce us", "Request this deployment" and "Accept this offer" are pressed only from a link that was
 * emailed to the job's address (`via: "email"`) or from the link Blueprint mints for the job's own verified account
 * (`via: "account"`). The link the start form hands the browser keeps everything else.
 *
 * Found by the stress test: a stranger who typed someone else's address kept full owner powers through the browser link
 * after the address holder opened the emailed link once, and its press sent the holder's address to a company and
 * recorded a billable event. OFFLINE: the real routes and modules against the fake Firestore; sign-in and email are fakes.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { INTRODUCTION_NEEDS_EMAILED_LINK } from "../../client/src/lib/emailedLinkNeeded";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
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
  savedWalkthrough: vi.fn(async () => ({ upload: { captureReceived: false, uploadState: "none" }, received: false, uploadState: "none" })) }));

const { useFreeTextRedactor, resetFreeTextScreeningForTests } = await import("../utils/freeTextScreening");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { posterEmailKey } = await import("../utils/sitePoster");

const ID = "req-emailed-link";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-29T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const SITE_EMAIL = "holder@site-holder.example.test";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const NORTH = { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-north", name: "Person North",
  email: "contact@north.example.test", company: "North Robotics", website: "https://north.example.test", status: "approved",
  newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" };
const NORTH_ID = sha(NORTH.email);
const OFFER = { published: true, kinds: ["palletizing", "pick_and_place"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"], earliestStart: "within_month",
    afterPilot: "per_task" }, statementVersion: PILOT_OFFER_STATEMENT_VERSION };

/** A listed described job whose poster was proven by the emailed link, as after the address holder opened it once. */
function seedJob() {
  state.docs.set(`inboundRequests/${ID}`, { requestId: ID, contact: { email: SITE_EMAIL }, contactEmail: SITE_EMAIL,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteLocation: "Austin, TX",
      siteLocationMetadata: { country: "US", state: "Texas", city: "Austin" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE_EMAIL), poster_email_proof: { key: posterEmailKey(SITE_EMAIL), proven_at_iso: AT },
    job_facts: { weight: "5_15kg", updatedAtIso: AT } });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: AT });
}
type Via = "posting" | "email" | "account" | "film";
const link = (via: Via) => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`,
  scope: via === "film" ? "film" : "owner", ...(via === "email" || via === "account" ? { via } : {}) });

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const CSRF = { "content-type": "application/json", cookie: "csrf_token=el-test", "x-csrf-token": "el-test" };
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await realFetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: (raw ? JSON.parse(raw) : null) as Record<string, any> };
}
const apply = () => call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "interested", inputs: "We palletize cartons daily.",
  statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
const introduce = (via: Via) => call("POST", `/api/site-task-brief/${encodeURIComponent(link(via))}/introductions`,
  { alias: "A", statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
const billable = () => [...state.docs.keys()].filter(key => key.startsWith("billableEvents/"));
const introductions = () => [...state.docs.keys()].filter(key => key.startsWith(`inboundRequests/${ID}/introductions/`));
const outboxRows = () => [...state.docs.keys()].filter(key => key.startsWith("captureOutbox/") && key.split("/").length === 2);

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", "off");
  seedJob();
  state.docs.set(`robotTeamAccess/${NORTH_ID}`, NORTH);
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
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("Introduce us: only from the emailed link or the job's verified account", () => {
  it("the posting link is refused with its own code: nothing written, nothing queued, no billable event", async () => {
    expect((await apply()).status).toBe(200);
    const outboxBefore = outboxRows();
    const refused = await introduce("posting");
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ ok: false, code: "introduction_needs_emailed_link", error: INTRODUCTION_NEEDS_EMAILED_LINK });
    expect(introductions()).toEqual([]);
    expect(billable()).toEqual([]);
    expect(outboxRows()).toEqual(outboxBefore);
  });

  it("a filming link is still refused as before", async () => {
    expect((await apply()).status).toBe(200);
    const refused = await introduce("film");
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("introduction_owner_required");
    expect(billable()).toEqual([]);
  });

  it("the emailed link makes the introduction once, with one billable event", async () => {
    expect((await apply()).status).toBe(200);
    expect((await introduce("email")).status).toBe(200);
    expect(billable()).toEqual([`billableEvents/introduction-${ID}-${NORTH_ID}`]);
    expect(introductions()).toEqual([`inboundRequests/${ID}/introductions/${NORTH_ID}`]);
    // A second press from either link records nothing more.
    await introduce("email");
    await introduce("posting");
    expect(billable()).toHaveLength(1);
  });

  it("the link minted for the job's own verified account may press", async () => {
    expect((await apply()).status).toBe(200);
    expect((await introduce("account")).status).toBe(200);
    expect(billable()).toHaveLength(1);
  });
});

describe("Request this deployment and Accept this offer: the same rule", () => {
  async function offerRef(via: Via) {
    state.docs.set(`pilotOffers/${NORTH_ID}`, { ...OFFER, updatedAtIso: AT });
    const status = await call("GET", `/api/site-task-brief/${encodeURIComponent(link(via))}/status`);
    expect(status.status, status.raw).toBe(200);
    return String(status.body.companyStatus?.pilotOffers?.offers?.[0]?.offerRef ?? "");
  }
  /** The revision of the terms the card shows: a press carries it (owner decision 5, 2026-11-29). */
  async function shownRevision(via: Via) {
    const status = await call("GET", `/api/site-task-brief/${encodeURIComponent(link(via))}/status`);
    return String(status.body.companyStatus?.pilotOffers?.offers?.[0]?.revision ?? "");
  }
  it("the posting link is refused and records no request; the emailed link records it, marked with the link it came from", async () => {
    const ref = await offerRef("posting");
    expect(ref).toMatch(/^p-[a-f0-9]{32}$/);
    const revision = await shownRevision("email");
    const press = (via: Via) => call("POST", `/api/site-task-brief/${encodeURIComponent(link(via))}/pilot-requests`,
      { offerRef: ref, statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: revision });
    const refused = await press("posting");
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ ok: false, code: "introduction_needs_emailed_link" });
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${NORTH_ID}`)).toBeUndefined();
    expect(outboxRows()).toEqual([]);
    const asked = await press("email");
    expect(asked.status, asked.raw).toBe(200);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${NORTH_ID}`)).toMatchObject({ state: "requested", siteLink: "email" });
  });

  it("a request recorded before the rule (no link on record) is not completed by the company's Confirm until the site asks again from the emailed link", async () => {
    const ref = await offerRef("email");
    state.docs.set(`inboundRequests/${ID}/pilotRequests/${NORTH_ID}`, { schemaVersion: 1, offerRevision: "r", offerSnapshot: OFFER,
      requestedAtIso: AT, introductionStatementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, state: "requested" });
    const confirm = () => call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`,
      { decision: "confirm", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
    const early = await confirm();
    expect(early.status).toBe(409);
    expect(billable()).toEqual([]);
    expect(introductions()).toEqual([]);
    // The site presses again from the emailed link: the request now carries it, and the company's Confirm introduces.
    const again = await call("POST", `/api/site-task-brief/${encodeURIComponent(link("email"))}/pilot-requests`,
      { offerRef: ref, statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: await shownRevision("email") });
    expect(again.status, again.raw).toBe(200);
    expect(state.docs.get(`inboundRequests/${ID}/pilotRequests/${NORTH_ID}`)).toMatchObject({ siteLink: "email" });
    const confirmed = await confirm();
    expect(confirmed.status, confirmed.raw).toBe(200);
    expect(billable()).toEqual([`billableEvents/introduction-${ID}-${NORTH_ID}`]);
  });
});

describe("the job page is told whether this link may press", () => {
  it("false for the posting link, true for the emailed and the account link, beside the applicants and the offers", async () => {
    expect((await apply()).status).toBe(200);
    state.docs.set(`pilotOffers/${NORTH_ID}`, { ...OFFER, updatedAtIso: AT });
    for (const [via, expected] of [["posting", false], ["email", true], ["account", true]] as const) {
      const status = await call("GET", `/api/site-task-brief/${encodeURIComponent(link(via))}/status`);
      expect(status.status, status.raw).toBe(200);
      expect(status.body.linkMayIntroduce, via).toBe(expected);
      expect(status.body.companyStatus?.companies?.linkMayIntroduce, via).toBe(expected);
      expect(status.body.companyStatus?.pilotOffers?.linkMayIntroduce, via).toBe(expected);
    }
  });
});
