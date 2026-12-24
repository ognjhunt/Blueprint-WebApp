// @vitest-environment node
/**
 * The internal test company (owner, 2026-11-25): ONE company Fullshift keeps to test the company side end to end on its
 * own internal test jobs (`server/utils/internalTestCompany.ts`, `server/routes/internal-test-company.ts`).
 *
 * The real routes and modules against the fake Firestore and the fake bucket: the signed internal routes, the start form's
 * own handler (through the test-job route), the company's job page and answer route, the site's token routes (status,
 * Accept, a reply), the real outbox and its real dispatch. Substituted: Firebase persistence and sign-in, Cloud Storage,
 * the email transport (counted), the network, the media probe, the privacy screen's model step and the model pass.
 *
 * What this pins:
 * - the ensure route makes the one record from the setting, once, refuses without the setting, and never takes over a
 *   real company's record;
 * - the pair works end to end: sent to the test company, its page (signed in with the inbox's account) and media, its
 *   answer through the website and through the internal route, the site's page offering Accept for it alone, the
 *   introduction with Fullshift's own test site details, every email to the configured inbox and to no one else, and the
 *   billable event a test event;
 * - a real company still cannot reach a test job on any of these surfaces, and the test company cannot reach a real job;
 * - the outbox delivers a test job's row only to the configured inbox, only of a kind the pair uses, and none with the
 *   setting unset;
 * - the signed page read answers the test company's own page of a test job as a redacted summary (no address, ticket,
 *   signature, token or inbox), with the job summary's text, starts the job's brief as a page read does, and is refused
 *   for a real job.
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { sharedUploadBucket } from "./helpers/fake-upload-bucket";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";

/** The configured inbox in these tests (the real one is a server setting, never in the repository). */
const INBOX = "internal-test-inbox@example.com";
const SETTING = "BLUEPRINT_INTERNAL_TEST_COMPANY_EMAIL";
/** Where Fullshift's own ops notices go in these tests (`CONTACT_TO`, `INTAKE_OWNER_EMAIL`). */
const OPS = "ops-inbox@example.com";

const seams = vi.hoisted(() => ({
  sendEmail: vi.fn(async (_message: { to?: unknown; subject?: unknown; text?: unknown }) =>
    ({ sent: true, provider: "resend", messageId: "accepted" })),
  slack: [] as string[],
  tokens: new Map<string, { uid: string; email: string }>(),
}));

vi.mock("../utils/selfCaptureMediaMetadata", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/selfCaptureMediaMetadata")>();
  const { fixtureCaptureMediaMetadata } = await import("./helpers/capture-media-probe");
  return { ...actual, probeCaptureVideo: vi.fn(async () => fixtureCaptureMediaMetadata()),
    probeStoredCaptureVideo: vi.fn(async () => fixtureCaptureMediaMetadata()) };
});
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  const { sharedUploadBucket: bucket } = await import("./helpers/fake-upload-bucket");
  return {
    dbAdmin: sharedFakeFirestore,
    storageAdmin: { bucket: () => bucket.bucket },
    // A bearer token names an account (`signIn`); its email is verified, as an emailed sign-in link makes it.
    authAdmin: { verifyIdToken: async (token: string) => {
      const account = seams.tokens.get(token);
      if (!account) throw new Error("token did not verify");
      return { uid: account.uid, email: account.email, email_verified: true };
    } },
    default: { firestore: { FieldValue: {
      serverTimestamp: () => new Date().toISOString(), delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items), increment: (n: number) => n,
    } } },
  };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: seams.sendEmail }));
vi.mock("../utils/capturePrivacyScreen", () => ({
  screenCaptureForPrivacy: vi.fn(async () => ({ proceed: true, outcome: "cleared", eligibility: "unscreened", detail: null, evidence: null })),
}));
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const SLACK = "https://hooks.slack.invalid/services/fixture";
const originalFetch = globalThis.fetch;
let server: Server | undefined, base = "", sequence = 0;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const TEST_COMPANY_ID = sha(INBOX);
const doc = (path: string): any => state.docs.get(path);
const rows = (jobId: string) => [...state.docs.entries()]
  .filter(([key, value]) => key.startsWith("captureOutbox/") && !key.slice("captureOutbox/".length).includes("/")
    && (value as { requestId?: string }).requestId === jobId)
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }));
/**
 * Every email sent but Fullshift's own ops notices (a test job's creation tells ops, as a site's does). A site's emails
 * carry the job only inside its signed link, so this is every email of a test that drives one test job.
 */
const outwardEmails = () => seams.sendEmail.mock.calls.map(([message]) => message).filter(message => message.to !== OPS);
const emailsTo = (address: string) => seams.sendEmail.mock.calls.map(([message]) => message).filter(message => message.to === address);

/* ----------------------------------------------------------------- a real company and a real job */

const REAL_JOB = "real-site-job-1";
const REAL_CAPTURE = `walkthrough-${REAL_JOB}`;
const SITE_EMAIL = "owner@real-site.example.com";
const NORTH = { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-north",
  name: "Person North", email: "contact@north.example.com", company: "North Robotics", website: "https://north.example.com",
  status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
  decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, source: "application" };
const NORTH_ID = sha(NORTH.email);

/** A site's job every approved company sees today: v4 granted, the listing record, the sentence and the company video. */
function seedRealJob() {
  state.docs.set(`inboundRequests/${REAL_JOB}`, { requestId: REAL_JOB, contact: { email: SITE_EMAIL },
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", consent_attestation: sharedRecordingGrant() },
    public_task_listing: sharedJobListing(), capture_privacy_screen: passedPrivacyScreen(REAL_JOB) });
  state.docs.set(`siteTaskBriefs/${REAL_JOB}`, { requestId: REAL_JOB, summary: "Stack cartons onto the pallet", confirmedAtIso: null });
  state.docs.set(`captureUploadSessions/${REAL_CAPTURE}`, { company_clip: sharedCompanyClip(REAL_CAPTURE) });
}
const seedNorth = () => state.docs.set(`robotTeamAccess/${NORTH_ID}`, NORTH);

/* ----------------------------------------------------------------- calls */

beforeAll(async () => {
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "10000");
  vi.stubEnv("BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT", "10000");
  vi.stubEnv("PIPELINE_SYNC_TOKEN", "fixture-pipeline-sync-secret");
  // Every signed call of this file is counted by the route's one limiter (60 a window by default).
  vi.stubEnv("PIPELINE_SYNC_RATE_LIMIT_MAX", "10000");
  vi.stubEnv("INTAKE_OWNER_EMAIL", OPS);
  vi.stubEnv("CONTACT_TO", OPS);
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("SLACK_WEBHOOK_URL", SLACK);
  vi.stubEnv("SLACK_INBOUND_WEBHOOK_URL", SLACK);
  vi.stubEnv("BLUEPRINT_WEBSITE_SCENE_SPONSORSHIP_JSON", JSON.stringify({ owner: { user_id: "blueprint", organization_id: "blueprint" },
    upstream_max_spend_usd: 1, native_max_spend_usd: 1, max_total_spend_usd: 2, max_paid_attempts: 2, ttl_seconds: 3600,
    provider_terms_reference: `sha256:${"c".repeat(64)}` }));
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.href.startsWith(SLACK)) {
      seams.slack.push(String(JSON.parse(String(init?.body ?? "{}")).text ?? ""));
      return new Response("ok", { status: 200 });
    }
    if (url.hostname !== "127.0.0.1") throw new Error(`External network forbidden here: ${url.hostname}`);
    return originalFetch(input, init);
  });
  const { default: intake } = await import("../routes/inbound-request");
  const { default: uploads } = await import("../routes/self-capture-uploads");
  const { default: brief } = await import("../routes/site-task-brief");
  const { default: testJobs } = await import("../routes/internal-test-jobs");
  const { default: testCompany } = await import("../routes/internal-test-company");
  const { default: worlds } = await import("../routes/site-worlds");
  const { default: outcomes } = await import("../routes/job-outcomes");
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "2mb" }));
  app.use("/api/job-outcomes", outcomes);
  app.use("/api/inbound-request", intake);
  app.use("/api/self-capture/uploads", uploads);
  app.use("/api/site-task-brief", brief);
  app.use("/api/internal/pipeline", testJobs);
  app.use("/api/internal/pipeline", testCompany);
  app.use("/api/site-worlds", worlds);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}, 300_000);
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
});
beforeEach(() => {
  modelPassFindsNothing();
  state.docs.clear();
  sharedUploadBucket.clear();
  seams.sendEmail.mockClear();
  seams.slack.length = 0;
  seams.tokens.clear();
  vi.stubEnv(SETTING, INBOX);
});

async function signedPost(path: string, body: unknown, options: { sign?: boolean } = {}) {
  const { buildPipelineSyncSignature } = await import("../utils/pipelineSyncSecurity");
  const raw = JSON.stringify(body);
  const timestamp = new Date().toISOString();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.sign !== false) {
    headers["X-Blueprint-Pipeline-Timestamp"] = timestamp;
    headers["X-Blueprint-Pipeline-Signature"] = `sha256=${buildPipelineSyncSignature({ secret: "fixture-pipeline-sync-secret", timestamp, body: raw })}`;
  }
  const response = await fetch(`${base}${path}`, { method: "POST", headers, body: raw });
  return { status: response.status, body: await response.json() as Record<string, any> };
}

function mp4(): Buffer {
  const header = Buffer.alloc(20);
  header.writeUInt32BE(20, 0);
  header.write("ftypisom", 4, "latin1");
  header.write("isom", 16, "latin1");
  return Buffer.concat([header, Buffer.from("internal-test-footage-bytes")]);
}

/**
 * A whole internal test job, with the company clip and simulation the Pipeline publishes for one (internal basis). With
 * `simulation: false` the simulation is left for the caller to publish later (`publishSimulation`).
 */
async function createTestJob(options: { simulation?: boolean } = {}) {
  sequence += 1;
  await sharedUploadBucket.bucket.file("internal-test-footage/pexels-854533/walkthrough.mp4").save(mp4(), { resumable: false });
  const created = await signedPost("/api/internal/pipeline/test-jobs", { idempotency_key: `company-run-${sequence}-key`,
    label: "rigid pick 1080p", footage_id: "pexels-854533", description: "Pick up the red box from the shelf and place it on the cart" });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const jobId = String(created.body.job_id), captureId = String(created.body.capture_id);
  const { crossRuntimeArtifactDigest } = await import("../utils/crossRuntimeCanonical");
  const clip: Record<string, unknown> = { schema_version: "website_company_clip.v1", capture_id: captureId,
    clip_revision: `sha256:${"3".repeat(64)}`, state: "ready", format: "mp4_h264_faststart_video_only", content_type: "video/mp4",
    digest: `sha256:${"5".repeat(64)}`, size_bytes: 36, width: 1280, height: 720, fps: 30, duration_seconds: 4.2, has_audio: false,
    permission_basis: "internal_test", statement_version: "internal_test.v1", updated_at_epoch: 1_794_000_000 };
  const simulation: Record<string, unknown> = { schema_version: "website_company_simulation.v1", capture_id: captureId,
    simulation_revision: `sha256:${"4".repeat(64)}`, state: "ready", format: "zip_usd_scene_object_success_rule",
    content_type: "application/zip", digest: `sha256:${"6".repeat(64)}`, size_bytes: 12,
    files: ["README.txt", "object.usdz", "scene.usda", "scene/room.usdc", "scene/room_collision.usdc", "success_rule.json"],
    permission_basis: "internal_test", statement_version: "internal_test.v1", updated_at_epoch: 1_794_000_000 };
  const { recordWebsiteCompanyClip } = await import("../utils/websiteCompanyClip");
  const { recordWebsiteCompanySimulation } = await import("../utils/websiteCompanySimulation");
  await recordWebsiteCompanyClip(jobId, `site-${jobId}`, captureId,
    { ...clip, clip_digest: crossRuntimeArtifactDigest(clip, "clip_digest") } as never);
  const publishSimulation = () => recordWebsiteCompanySimulation(jobId, `site-${jobId}`, captureId,
    { ...simulation, simulation_digest: crossRuntimeArtifactDigest(simulation, "simulation_digest") } as never);
  if (options.simulation !== false) await publishSimulation();
  return { jobId, captureId, publishSimulation };
}

const ensureTestCompany = () => signedPost("/api/internal/pipeline/test-company", {});

function signIn(email: string) {
  const token = `token-${email}`;
  seams.tokens.set(token, { uid: `uid-${email}`, email });
  return { Authorization: `Bearer ${token}` };
}
const csrf = { cookie: "csrf_token=itc-test", "x-csrf-token": "itc-test" };

async function companyPage(email: string, jobId: string) {
  const response = await fetch(`${base}/api/site-worlds/jobs/${jobId}`, { headers: signIn(email) });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
/** The job summary PDF, with the page's own checks (`site-worlds.ts`). */
async function companySummary(email: string, jobId: string) {
  const response = await fetch(`${base}/api/site-worlds/jobs/${jobId}/summary.pdf`, { headers: signIn(email) });
  return { status: response.status, type: response.headers.get("content-type") };
}
async function answerOnWebsite(email: string, jobId: string, body: Record<string, unknown> = {}) {
  const { COMPANY_RESPONSE_STATEMENT_VERSION } = await import("../../client/src/lib/companyResponses");
  const response = await fetch(`${base}/api/site-worlds/tasks/${jobId}/interest`, { method: "POST",
    body: JSON.stringify({ state: "interested", inputs: "We do this every day.", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, ...body }),
    headers: { ...signIn(email), "content-type": "application/json", ...csrf } });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
async function siteLink(jobId: string) {
  const result = await signedPost(`/api/internal/pipeline/test-jobs/${jobId}/site-link`, {});
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  // The link only: the operator door shows no field named for a token.
  expect(Object.keys(result.body).sort()).toEqual(["job_id", "ok", "site_url"]);
  return String(result.body.site_url).split("/capture-upload/")[1];
}
async function siteStatus(token: string) {
  const response = await fetch(`${base}/api/site-task-brief/${token}/status`);
  expect(response.status).toBe(200);
  return (await response.json() as Record<string, any>).companyStatus as Record<string, any>;
}
async function deliver() {
  const { deliverOutbox } = await import("../utils/captureOutbox");
  await deliverOutbox({ limit: 100 });
  await deliverOutbox({ limit: 100 });
}

/* ----------------------------------------------------------------- the record */

describe("the internal test company's record (POST /api/internal/pipeline/test-company)", () => {
  it("is refused unsigned, and while the setting is unset", async () => {
    expect((await signedPost("/api/internal/pipeline/test-company", {}, { sign: false })).status).toBe(401);
    vi.stubEnv(SETTING, "");
    expect(await ensureTestCompany()).toEqual({ status: 503, body: { code: "internal_test_company_not_configured" } });
    expect([...state.docs.keys()].filter(key => key.startsWith("robotTeamAccess/"))).toEqual([]);
  });

  it("is made once from the setting, and a second call keeps its decision and its marker", async () => {
    const first = await ensureTestCompany();
    expect(first).toEqual({ status: 201, body: { ok: true, created: true, company_id: TEST_COMPANY_ID, company: "Fullshift internal test company" } });
    const record = doc(`robotTeamAccess/${TEST_COMPANY_ID}`);
    expect(record).toMatchObject({ email: INBOX, status: "approved", partnerRole: "deployment", company: "Fullshift internal test company",
      source: "invite", decidedBy: "pipeline_sync_signature",
      internal_test_company: { created_by: "pipeline_sync_signature", created_at_iso: expect.any(String) } });
    const { isInternalTestCompany } = await import("../utils/internalTestCompany");
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    expect(isInternalTestCompany(record)).toBe(true);
    // Never an ordinary company: no real job's path takes it, Terms or not.
    expect(companyMaySeeJobs({ ...record, termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-x" })).toBe(false);
    const second = await ensureTestCompany();
    expect(second).toMatchObject({ status: 200, body: { created: false, company_id: TEST_COMPANY_ID } });
    const again = doc(`robotTeamAccess/${TEST_COMPANY_ID}`);
    expect(again.decidedAtIso).toBe(record.decidedAtIso);
    expect(again.internal_test_company).toEqual(record.internal_test_company);
    // No approval email or anything else is queued by it.
    expect([...state.docs.keys()].filter(key => key.startsWith("captureOutbox/"))).toEqual([]);
  });

  it("never takes over a real company's record at the inbox's address", async () => {
    state.docs.set(`robotTeamAccess/${TEST_COMPANY_ID}`, { ...NORTH, email: INBOX });
    expect(await ensureTestCompany()).toEqual({ status: 409, body: { code: "internal_test_company_email_taken" } });
    expect(doc(`robotTeamAccess/${TEST_COMPANY_ID}`)).toEqual({ ...NORTH, email: INBOX });
  });
});

/* ----------------------------------------------------------------- the pair, end to end */

describe("the internal test company on an internal test job, end to end", () => {
  it("is sent the job, opens its page signed in with the inbox's account, answers, and is introduced: every email to the inbox", async () => {
    seedNorth();
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId, captureId } = await createTestJob();
    const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
    expect((await loadCompanyJobAccess(jobId, undefined, undefined, { internalTestCompany: true })).access).toMatchObject({ listed: true });
    expect((await loadCompanyJobAccess(jobId)).access.reason).toBe("internal_test_job");

    // Sent to the test company alone: its send row and its new-job email to the inbox.
    const sent = await signedPost("/api/internal/pipeline/test-company/send", { job_id: jobId });
    expect(sent).toMatchObject({ status: 200, body: { ok: true, sent: true, emailed: true } });
    expect([...state.docs.keys()].filter(key => key.startsWith(`inboundRequests/${jobId}/companySends/`)))
      .toEqual([`inboundRequests/${jobId}/companySends/system-${TEST_COMPANY_ID}`]);
    expect(await signedPost("/api/internal/pipeline/test-company/send", { job_id: jobId }))
      .toMatchObject({ status: 200, body: { sent: false, reason: "already_sent" } });
    await deliver();
    expect(rows(jobId).map(row => [row.kind, row.status])).toEqual([["robot_team_new_task", "sent"]]);
    const jobEmail = emailsTo(INBOX);
    expect(jobEmail).toHaveLength(1);
    expect(String(jobEmail[0].text)).toContain(`/jobs/${jobId}`);

    // The owner signs in with the inbox's account and opens the real company job page.
    const page = await companyPage(INBOX, jobId);
    expect(page.status, JSON.stringify(page.body)).toBe(200);
    expect(page.body.item).toMatchObject({ id: jobId, video: { state: "ready" }, simulationDownload: { state: "ready" } });
    expect(await companySummary(INBOX, jobId)).toEqual({ status: 200, type: "application/pdf" });
    const { companyMediaRefusal } = await import("../utils/companyJobPage");
    expect(await companyMediaRefusal(jobId, captureId, TEST_COMPANY_ID)).toBeNull();
    // And answers on it, as any company does.
    const website = await answerOnWebsite(INBOX, jobId);
    expect(website.status, JSON.stringify(website.body)).toBe(200);
    expect(doc(`inboundRequests/${jobId}/robotTeamInterest/${TEST_COMPANY_ID}`)).toMatchObject({ state: "interested",
      recordedBy: "company", email: INBOX, company: "Fullshift internal test company" });
    expect(doc(`inboundRequests/${jobId}`).company_aliases).toEqual({ [TEST_COMPANY_ID]: "A" });

    // An engineering session answers for it through the signed route, the same path.
    const internal = await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "interested",
      inputs: "Fullshift's own test answer, from the internal route." });
    expect(internal).toEqual({ status: 200, body: { ok: true, job_id: jobId, state: "interested" } });
    const answer = doc(`inboundRequests/${jobId}/robotTeamInterest/${TEST_COMPANY_ID}`);
    expect(answer).toMatchObject({ submittedBy: "blueprint_internal_test", recordedBy: "company", state: "interested" });

    // The site's notice of the answer goes to the inbox (a test job has no site contact).
    await deliver();
    expect(rows(jobId).filter(row => row.kind === "company_answered").map(row => row.status)).toEqual(["sent"]);

    // The session acts as the site through its owner link: the page offers Accept for the test company alone.
    const token = await siteLink(jobId);
    const status = await siteStatus(token);
    expect(status.sharing).toMatchObject({ state: "visible" });
    expect(status.sharing.noCompanyCanSee).toBeUndefined();
    const entry = status.companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
    expect(entry).toMatchObject({ alias: "Company A", state: "interested", canIntroduce: true,
      applicant: { name: "Fullshift internal test company" } });
    const accept = await fetch(`${base}/api/site-task-brief/${token}/introductions`, { method: "POST",
      headers: { "content-type": "application/json", ...csrf },
      body: JSON.stringify({ alias: "Company A", statementVersion: status.companies.introductionStatementVersion, answerAtIso: entry.atIso }) });
    expect(accept.status, await accept.clone().text()).toBe(200);

    // A test event: written as for any introduction, never billable.
    const eventPath = `billableEvents/introduction-${jobId}-${TEST_COMPANY_ID}`;
    expect(doc(eventPath)).toMatchObject({ kind: "introduction", status: "test_no_charge", testEvent: true, priceUsd: null });
    await deliver();
    const introductionRows = rows(jobId).filter(row => row.kind.startsWith("introduction_made_"));
    expect(introductionRows.map(row => [row.kind, row.status]).sort())
      .toEqual([["introduction_made_company", "sent"], ["introduction_made_site", "sent"]]);
    expect(doc(eventPath)).toMatchObject({ status: "test_no_charge", madeAtIso: expect.any(String) });
    const { isMadeBillableEvent } = await import("../utils/billableEvents");
    expect(isMadeBillableEvent(doc(eventPath))).toBe(false);
    // The company was given Fullshift's own test site, never a real site's details.
    const introduced = emailsTo(INBOX).find(message => String(message.text).includes("Fullshift internal test site"));
    expect(introduced).toBeTruthy();
    expect(JSON.stringify(outwardEmails())).not.toContain(SITE_EMAIL);

    // The site's page now shows the company it met.
    const after = (await siteStatus(token)).companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
    expect(after).toMatchObject({ introducedAtIso: expect.any(String), company: { name: "Fullshift internal test company", email: INBOX } });

    // Every email about the test job went to the configured inbox, and the real company was sent nothing.
    // The new-job email, the site's notice of the answer, and both introduction emails.
    expect(outwardEmails()).toHaveLength(4);
    expect(outwardEmails().every(message => message.to === INBOX)).toBe(true);
    expect(emailsTo(NORTH.email)).toEqual([]);
  });

  it("an engineering session presses the site's Accept through the signed route, as the site's page does", async () => {
    seedRealJob();
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    // Nothing to accept before the test company answered.
    expect(await signedPost("/api/internal/pipeline/test-company/accept", { job_id: jobId }))
      .toMatchObject({ status: 409, body: { code: "internal_test_company_not_answered" } });
    expect((await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "interested",
      inputs: "Fullshift's own test answer, from the internal route." })).status).toBe(200);
    const accepted = await signedPost("/api/internal/pipeline/test-company/accept", { job_id: jobId });
    expect(accepted, JSON.stringify(accepted.body)).toMatchObject({ status: 200,
      body: { ok: true, job_id: jobId, introduced_at_iso: expect.any(String) } });
    expect(doc(`billableEvents/introduction-${jobId}-${TEST_COMPANY_ID}`)).toMatchObject({ status: "test_no_charge",
      testEvent: true });
    // Once per company, as for a site's press; and never a real job.
    expect(await signedPost("/api/internal/pipeline/test-company/accept", { job_id: jobId }))
      .toMatchObject({ status: 409, body: { code: "internal_test_company_accept_refused", reason: "already_introduced" } });
    expect(await signedPost("/api/internal/pipeline/test-company/accept", { job_id: REAL_JOB }))
      .toMatchObject({ status: 409, body: { code: "not_an_internal_test_job" } });
    await deliver();
    expect(outwardEmails().every(message => message.to === INBOX)).toBe(true);
  });

  it("hears once at the inbox that a test job's simulation is ready, after it answered; a real company never does", async () => {
    seedNorth();
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId, publishSimulation } = await createTestJob({ simulation: false });
    expect((await signedPost("/api/internal/pipeline/test-company/send", { job_id: jobId })).status).toBe(200);
    expect((await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "interested",
      inputs: "Fullshift's own test answer, from the internal route." })).status).toBe(200);
    // A real company's view forged onto the test job: it is never a recipient.
    state.docs.set(`inboundRequests/${jobId}/companyViews/${NORTH_ID}`, { openedAtIso: "2026-11-25T10:00:00.000Z" });
    await deliver();
    seams.sendEmail.mockClear();
    await publishSimulation();
    const { queueSimulationReadyNotices, simulationReadyNoticeKey } = await import("../utils/simulationReadyNotice");
    expect(await queueSimulationReadyNotices(jobId)).toEqual({ queued: 1, closed: true });
    expect(rows(jobId).filter(row => row.kind === "company_simulation_ready").map(row => [row.key, row.to]))
      .toEqual([[simulationReadyNoticeKey(jobId, TEST_COMPANY_ID), INBOX]]);
    await deliver();
    expect(rows(jobId).filter(row => row.kind === "company_simulation_ready").map(row => row.status)).toEqual(["sent"]);
    expect(emailsTo(INBOX).map(message => message.subject)).toEqual(["The simulation of the site is ready"]);
    expect(emailsTo(NORTH.email)).toEqual([]);
  });

  it("asks both sides what happened after the introduction, at the inbox only, records a press, and bills nothing", async () => {
    seedRealJob();
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    // Nothing to ask before the introduction.
    expect(await signedPost("/api/internal/pipeline/test-company/outcome-questions", { job_id: jobId }))
      .toMatchObject({ status: 409, body: { code: "internal_test_company_not_introduced" } });
    expect((await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "interested",
      inputs: "Fullshift's own test answer, from the internal route." })).status).toBe(200);
    expect((await signedPost("/api/internal/pipeline/test-company/accept", { job_id: jobId })).status).toBe(200);
    await deliver();
    const eventPath = `billableEvents/introduction-${jobId}-${TEST_COMPANY_ID}`;
    const event = structuredClone(doc(eventPath));
    const events = () => [...state.docs.keys()].filter(key => key.startsWith("billableEvents/")).sort();
    const eventsBefore = events();
    seams.sendEmail.mockClear();

    expect((await signedPost("/api/internal/pipeline/test-company/outcome-questions", { job_id: jobId }, { sign: false })).status).toBe(401);
    expect(await signedPost("/api/internal/pipeline/test-company/outcome-questions", { job_id: REAL_JOB }))
      .toMatchObject({ status: 409, body: { code: "not_an_internal_test_job" } });
    expect((await signedPost("/api/internal/pipeline/test-company/outcome-questions", { job_id: jobId, day: 7 })).status).toBe(400);
    const asked = await signedPost("/api/internal/pipeline/test-company/outcome-questions", { job_id: jobId });
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    expect(asked.body).toMatchObject({ ok: true, day: 14, queued: [`job-outcome-question:${jobId}:${TEST_COMPANY_ID}:site:d14`,
      `job-outcome-question:${jobId}:${TEST_COMPANY_ID}:company:d14`] });
    await deliver();
    expect(rows(jobId).filter(row => row.kind === "job_outcome_question").map(row => row.status)).toEqual(["sent", "sent"]);
    expect(outwardEmails().map(message => [message.to, message.subject]).sort()).toEqual([
      [INBOX, "How did it go with Fullshift internal test company?"], [INBOX, "How did it go with Fullshift internal test site?"]]);

    // The company presses "Not going ahead", then a reason, on its confirm page: one answer, recorded on the introduction.
    const link = (asked.body.answers.company as Array<{ state: string; url: string }>).find(item => item.state === "not_going_ahead")!;
    const path = new URL(link.url).pathname;
    expect((await fetch(`${base}${path}`)).status).toBe(200);
    const pressed = await fetch(`${base}${path}?reason=timing`, { method: "POST", redirect: "manual" });
    expect(pressed.status).toBe(303);
    expect(doc(`inboundRequests/${jobId}/introductions/${TEST_COMPANY_ID}`).latestOutcomeBySide)
      .toEqual({ company: { state: "not_going_ahead", atIso: expect.any(String), reason: "timing" } });
    // Never billable: the test event is as it was, and no event was added.
    expect(doc(eventPath)).toEqual(event);
    expect(events()).toEqual(eventsBefore);
    const { isMadeBillableEvent } = await import("../utils/billableEvents");
    expect(isMadeBillableEvent(doc(eventPath))).toBe(false);
    // The next date asks the site side only: the company said "Not going ahead". (The sweep's own rule for the pair is
    // pinned in `job-outcomes.test.ts`.)
    expect(await signedPost("/api/internal/pipeline/test-company/outcome-questions", { job_id: jobId, day: 45 }))
      .toMatchObject({ status: 200, body: { queued: [`job-outcome-question:${jobId}:${TEST_COMPANY_ID}:site:d45`] } });
    await deliver();
    expect(outwardEmails().every(message => message.to === INBOX)).toBe(true);
    expect(outwardEmails()).toHaveLength(3);
  });

  // Stress test, 2026-11-27: this route recorded a "Tested it: can do" and the site was shown it with Accept; no company
  // can give a tested answer now (owner, 2026-11-25), the test company included.
  it("refuses a tested answer, as the company's own route does", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    for (const state of ["tested_can_do", "tested_cannot_yet"]) {
      const refused = await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state, inputs: "Ran it in our tools." });
      expect(refused.status, state).toBe(400);
    }
    expect(doc(`inboundRequests/${jobId}/robotTeamInterest/${TEST_COMPANY_ID}`)).toBeUndefined();
  });

  it("a site's reply to the test company's question reaches the inbox", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    expect((await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "needs_something",
      inputs: "How heavy is each box?" })).status).toBe(200);
    const questionId = doc(`inboundRequests/${jobId}/robotTeamInterest/${TEST_COMPANY_ID}`).questionId;
    expect(questionId).toMatch(/^[a-f0-9]{64}$/);
    const token = await siteLink(jobId);
    const reply = await fetch(`${base}/api/site-task-brief/${token}/clarifications`, { method: "POST",
      headers: { "content-type": "application/json", ...csrf }, body: JSON.stringify({ alias: "A", questionId, answer: "About 5 kg each." }) });
    expect(reply.status, await reply.clone().text()).toBe(200);
    await deliver();
    expect(rows(jobId).filter(row => row.kind === "job_clarification").map(row => [row.status])).toEqual([["sent"]]);
    expect(outwardEmails().map(message => message.to)).toEqual([INBOX, INBOX]);
  });
});

/* ----------------------------------------------------------------- the page, read without a browser */

describe("the test company's page, read through the signed route (POST /api/internal/pipeline/test-company/page)", () => {
  const PAGE = "/api/internal/pipeline/test-company/page";
  /** Every field name in an answer, however deep. */
  const fieldNames = (value: unknown): string[] => Array.isArray(value) ? value.flatMap(fieldNames)
    : value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => [key, ...fieldNames(item)]) : [];
  /** The rows the brief's scripted writer returns: the box's size, the site's own words and a catalog question. */
  const BRIEF_ROWS = [
    { id: "box_size", label: "Box size", evidence: "video_estimate", estimate_fields: ["object_largest_side_m"] },
    { id: "shelf_to_cart", label: "From shelf to cart", evidence: "site_sentence", quote: "from the shelf and place it on the cart" },
    { id: "hours", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
  ];

  it("is refused unsigned, without the test company, and for a real job, which it reads nothing of", async () => {
    seedRealJob();
    expect(await signedPost(PAGE, { job_id: REAL_JOB })).toEqual({ status: 409, body: { code: "internal_test_company_missing" } });
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    expect((await signedPost(PAGE, { job_id: jobId }, { sign: false })).status).toBe(401);
    expect(await signedPost(PAGE, { job_id: REAL_JOB })).toEqual({ status: 409, body: { code: "not_an_internal_test_job", job_id: REAL_JOB } });
    expect(doc(`inboundRequests/${REAL_JOB}/companyViews/${TEST_COMPANY_ID}`)).toBeUndefined();
    expect(await signedPost(PAGE, { job_id: "itest-missing" }))
      .toEqual({ status: 404, body: { code: "internal_test_job_not_found", job_id: "itest-missing" } });
    expect((await signedPost(PAGE, { job_id: jobId, company_id: NORTH_ID })).status).toBe(400);
    expect((await signedPost(PAGE, { job_id: "../x" })).status).toBe(400);
  });

  it("answers the page as the test company reads it, with the job summary's text and no address, ticket, signature or token", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    expect((await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "interested",
      inputs: "Fullshift's own test answer, from the internal route." })).status).toBe(200);
    const read = await signedPost(PAGE, { job_id: jobId });
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    const raw = JSON.stringify(read.body);
    // Nothing a browser loads, nothing that signs or opens anything, and never the inbox.
    expect(raw).not.toMatch(/https?:|www\.|\/api\/|\/capture-upload\/|signature|ticket|token|expires=|viewer=|secret|password/i);
    expect(raw).not.toContain(INBOX);
    expect(raw).not.toContain("@");
    expect(fieldNames(read.body).filter(name => /token|secret|signature|password|passwd|url|email/i.test(name))).toEqual([]);
    // Under what the Pipeline's signed call reads (20,000 bytes).
    expect(Buffer.byteLength(raw, "utf8")).toBeLessThanOrEqual(18_000);
    expect(read.body).toMatchObject({ ok: true, job_id: jobId,
      // The fixture publishes the simulation package, not the scene preview the viewer opens.
      page: { video: { state: "ready", width: 1280, height: 720, duration_seconds: 4.2 }, simulation: { state: "not_finished" },
        simulation_download: { state: "ready", size_bytes: 12, file_name: expect.stringMatching(/^simulation-[A-Za-z0-9._-]+\.zip$/) },
        simulation_status: null, my_answer: { state: "interested", updated_at_iso: expect.any(String) }, fit_summary_from: "catalog",
        about_site: [expect.stringContaining("when you both agree to meet")], packet_facts: { present: false, pending: false } },
      // Since 2026-11-30 (owner) a job with no video reading wants its brief from its description; with no model configured
      // here, none runs.
      job_brief: { requested: true, current: false, run: null }, view: { opened_at_iso: expect.any(String) }, introduction: null,
      summary_pdf: { pages: expect.any(Number), headings: expect.arrayContaining(["At a glance", "What a visit must confirm"]),
        truncated: false } });
    expect(read.body.outbox.map((row: Record<string, unknown>) => row.kind)).toContain("company_answered");
    expect(Object.keys(read.body.outbox[0]).sort()).toEqual(["created_at_iso", "error", "kind", "sent_at_iso", "status"]);
    // The page read recorded the test company's open, as its own page read does.
    expect(doc(`inboundRequests/${jobId}/companyViews/${TEST_COMPANY_ID}`)).toMatchObject({ openedAtIso: expect.any(String) });

    // The same rows the company's own page shows, without the page's tickets.
    const page = (await companyPage(INBOX, jobId)).body.item;
    expect(page.simulationDownload.url).toEqual(expect.any(String));
    expect(read.body.page.headline).toBe(page.headline);
    expect(read.body.page.fit_summary).toEqual(page.fitSummary.map((row: Record<string, unknown>) => ({ key: row.key, label: row.label,
      value: row.value, state: row.state, source: row.source ?? null, ...(row.estimateBelow ? { estimate_below: true } : {}) })));
    expect(read.body.page.visit_must_confirm_count).toBe(page.visitMustConfirm.length);
    // A test job is never listed: its page is dated from its creation, as the site's own page dates it.
    const created = doc(`inboundRequests/${jobId}`)?.internal_test?.created_at_iso;
    expect(created).toEqual(expect.any(String));
    expect(page.publishedAtIso).toBe(created);
    expect(read.body.page.published_at_iso).toBe(created);
    // The text is the very PDF a company downloads, its link to the job's page said in words.
    const response = await fetch(`${base}/api/site-worlds/jobs/${jobId}/summary.pdf`, { headers: signIn(INBOX) });
    const { pdfTextLines } = await import("./helpers/pdfText");
    const lines = pdfTextLines(Buffer.from(await response.arrayBuffer()));
    expect(lines.some(line => line.startsWith("https://"))).toBe(true);
    expect(read.body.summary_text).toBe(lines.map(line => line.startsWith("https://") ? "[link to the job's page]" : line).join("\n"));
    expect(read.body.summary_pdf.lines).toBe(lines.length);
    expect(read.body.summary_text).toContain("At a glance");
  });

  it("starts the job's brief as the page read does, waits for it, and the next read shows the brief's rows", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId, captureId } = await createTestJob();
    state.docs.set(`inboundRequests/${jobId}`, { ...doc(`inboundRequests/${jobId}`), walkthrough_job_estimates: { capture_id: captureId,
      job_estimates: { job_kind: "pick_and_place", object: "red box", object_largest_side_m: 0.4 } } });
    const { resetJobBriefForTests, useJobBriefWriter } = await import("../utils/jobBrief");
    const asked: unknown[] = [];
    useJobBriefWriter(async input => { asked.push(input); return { rows: BRIEF_ROWS, costUsd: 0.0004 }; });
    try {
      const first = await signedPost(PAGE, { job_id: jobId });
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      // This read asked for the brief, once; its page was built before the brief existed: the catalog's rows.
      expect(asked).toHaveLength(1);
      expect(first.body.job_brief).toEqual({ requested: true, run_ended_in_wait: true, current: true,
        run: { status: "done", attempts: 1, total: 1, reason: null, limit: null, claimed_at_iso: expect.any(String),
          ended_at_iso: expect.any(String), drawing_disagreement: null } });
      expect(first.body.page.fit_summary_from).toBe("catalog");
      // The run's claim and its hold stay on the record, never in the answer.
      expect(doc(`inboundRequests/${jobId}`).job_brief_run).toMatchObject({ claimToken: expect.any(String), reservationId: expect.any(String) });
      expect(JSON.stringify(first.body)).not.toMatch(/claim_?token|reservation/i);

      const second = await signedPost(PAGE, { job_id: jobId });
      expect(second.body.job_brief).toMatchObject({ requested: false, current: true, run: { status: "done", attempts: 1 } });
      expect(second.body.job_brief).not.toHaveProperty("run_ended_in_wait");
      expect(second.body.page.fit_summary_from).toBe("job_brief");
      expect(second.body.page.fit_summary.map((row: Record<string, unknown>) => row.label))
        .toEqual(expect.arrayContaining(["Box size", "From shelf to cart"]));
      expect(second.body.summary_text).toContain("Box size");
      expect(asked).toHaveLength(1);
    } finally { resetJobBriefForTests(); }
  });

  it("an open recorded by the read makes the test company hear that the simulation is ready, and says so", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId, publishSimulation } = await createTestJob({ simulation: false });
    const before = await signedPost(PAGE, { job_id: jobId });
    expect(before.body.page).toMatchObject({ simulation_download: { state: "not_finished" }, simulation_status: expect.any(String) });
    expect(before.body.simulation_ready_notice).toBeNull();
    await publishSimulation();
    const { queueSimulationReadyNotices } = await import("../utils/simulationReadyNotice");
    expect(await queueSimulationReadyNotices(jobId)).toEqual({ queued: 1, closed: true });
    await deliver();
    const after = await signedPost(PAGE, { job_id: jobId });
    expect(after.body.page).toMatchObject({ simulation_download: { state: "ready", size_bytes: 12 }, simulation_status: null });
    expect(after.body.simulation_ready_notice).toMatchObject({ owed: false, queued: 1, queued_at_iso: expect.any(String) });
    expect(after.body.outbox.filter((row: Record<string, unknown>) => row.kind === "company_simulation_ready"))
      .toEqual([expect.objectContaining({ status: "sent", sent_at_iso: expect.any(String) })]);
    expect(emailsTo(INBOX).map(message => message.subject)).toEqual(["The simulation of the site is ready"]);
  });
});

/* ----------------------------------------------------------------- apart */

describe("a real company never reaches a test job, and the test company never reaches a real job", () => {
  async function both() {
    seedNorth();
    seedRealJob();
    expect((await ensureTestCompany()).status).toBe(201);
    const test = await createTestJob();
    expect((await signedPost("/api/internal/pipeline/test-company/send", { job_id: test.jobId })).status).toBe(200);
    return test;
  }

  it("the job page and its media", async () => {
    const test = await both();
    const { loadCompanyJobPage, companyMediaRefusal } = await import("../utils/companyJobPage");
    // The real job is listed for a real company: the baseline.
    expect(await loadCompanyJobPage(REAL_JOB, { companyId: NORTH_ID })).not.toBeNull();
    expect(await companyMediaRefusal(REAL_JOB, REAL_CAPTURE, NORTH_ID)).toBeNull();
    // The test company: not the real job, through the route signed in with the inbox, nor its media or its summary.
    expect((await companyPage(INBOX, REAL_JOB)).status).toBe(404);
    expect((await companySummary(INBOX, REAL_JOB)).status).toBe(404);
    expect((await companySummary(NORTH.email, REAL_JOB)).status).toBe(200);
    expect(await loadCompanyJobPage(REAL_JOB, { companyId: TEST_COMPANY_ID })).toBeNull();
    expect(await companyMediaRefusal(REAL_JOB, REAL_CAPTURE, TEST_COMPANY_ID)).toBe("unavailable");
    // A real company: not the test job, nor its media or its summary.
    expect(await loadCompanyJobPage(test.jobId, { companyId: NORTH_ID })).toBeNull();
    expect((await companySummary(NORTH.email, test.jobId)).status).toBe(404);
    expect(await companyMediaRefusal(test.jobId, test.captureId, NORTH_ID)).toBe("unavailable");
    // The test company has no library of real jobs.
    const library = await fetch(`${base}/api/site-worlds/tasks`, { headers: signIn(INBOX) });
    expect(await library.json()).toMatchObject({ items: [], access: { allowed: false } });
  });

  it("the answer, on the website and through the internal route", async () => {
    const test = await both();
    // The test company on the real job: refused, nothing recorded.
    expect((await answerOnWebsite(INBOX, REAL_JOB)).status).toBe(409);
    expect(await signedPost("/api/internal/pipeline/test-company/answer", { job_id: REAL_JOB, state: "interested", inputs: "Yes we can" }))
      .toEqual({ status: 409, body: { code: "not_an_internal_test_job", job_id: REAL_JOB } });
    expect(doc(`inboundRequests/${REAL_JOB}/robotTeamInterest/${TEST_COMPANY_ID}`)).toBeUndefined();
    // A real company on the test job: refused, nothing recorded.
    expect((await answerOnWebsite(NORTH.email, test.jobId)).status).toBe(409);
    expect(doc(`inboundRequests/${test.jobId}/robotTeamInterest/${NORTH_ID}`)).toBeUndefined();
    // The real company still answers the real job.
    expect((await answerOnWebsite(NORTH.email, REAL_JOB)).status).toBe(200);
  });

  it("the send, the site link, the automatic send and the site's own count of companies", async () => {
    await both();
    expect(await signedPost("/api/internal/pipeline/test-company/send", { job_id: REAL_JOB }))
      .toEqual({ status: 409, body: { code: "not_an_internal_test_job", job_id: REAL_JOB } });
    expect(await signedPost(`/api/internal/pipeline/test-jobs/${REAL_JOB}/site-link`, {}))
      .toEqual({ status: 404, body: { code: "internal_test_job_not_found", job_id: REAL_JOB } });
    const { sendJobToApprovedCompanies, anyCompanyMaySeeJobs, resetAnyCompanyMaySeeJobsCache } = await import("../utils/jobAutoSend");
    expect(await sendJobToApprovedCompanies(REAL_JOB)).toMatchObject({ sent: true, count: 1 });
    expect([...state.docs.keys()].filter(key => key.startsWith(`inboundRequests/${REAL_JOB}/companySends/`)))
      .toEqual([`inboundRequests/${REAL_JOB}/companySends/system-${NORTH_ID}`]);
    expect(rows(REAL_JOB).map(row => row.to)).toEqual([NORTH.email]);
    // "Posted" needs an ordinary company: the test company alone is none.
    resetAnyCompanyMaySeeJobsCache();
    expect(await anyCompanyMaySeeJobs()).toBe(true);
    state.docs.delete(`robotTeamAccess/${NORTH_ID}`);
    resetAnyCompanyMaySeeJobsCache();
    expect(await anyCompanyMaySeeJobs()).toBe(false);
    resetAnyCompanyMaySeeJobsCache();
  });

  it("introductions and their emails", async () => {
    const test = await both();
    const { requestIntroduction } = await import("../utils/jobIntroductions");
    const { introductionMayProceed } = await import("../utils/jobIntroductionGate");
    const { COMPANY_RESPONSE_STATEMENT_VERSION } = await import("../../client/src/lib/companyResponses");
    const { INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION, INTRODUCTION_REQUEST_STATEMENT_VERSION }
      = await import("../../client/src/lib/siteIntroductions");
    const standing = (email: string) => ({ state: "interested", inputs: "We can", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION,
      recordedBy: "company", email, updatedAtIso: "2026-11-25T10:00:00.000Z", firstAnsweredAtIso: "2026-11-25T10:00:00.000Z" });
    const siteEmail = () => ({ subject: "Meet the company", body: "company details" });
    // A real company forged onto the test job: not introduced, and its email would not go.
    state.docs.set(`inboundRequests/${test.jobId}`, { ...doc(`inboundRequests/${test.jobId}`), company_aliases: { [NORTH_ID]: "B" } });
    state.docs.set(`inboundRequests/${test.jobId}/robotTeamInterest/${NORTH_ID}`, standing(NORTH.email));
    for (const version of [INTRODUCTION_REQUEST_STATEMENT_VERSION, INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION])
      expect(await requestIntroduction({ requestId: test.jobId, alias: "B", actor: "site", statementVersion: version }, { siteEmail }))
        .toMatchObject({ ok: false, reason: "not_listed" });
    state.docs.set(`inboundRequests/${test.jobId}/introductions/${NORTH_ID}`, { requestedAtIso: "2026-11-25T10:00:00.000Z" });
    expect(await introductionMayProceed(test.jobId, NORTH_ID)).toMatchObject({ ok: false, reason: "job_not_shared" });
    // The test company forged onto the real job: not introduced, and its email would not go.
    state.docs.set(`inboundRequests/${REAL_JOB}`, { ...doc(`inboundRequests/${REAL_JOB}`), company_aliases: { [TEST_COMPANY_ID]: "A" } });
    state.docs.set(`inboundRequests/${REAL_JOB}/robotTeamInterest/${TEST_COMPANY_ID}`, standing(INBOX));
    for (const version of [INTRODUCTION_REQUEST_STATEMENT_VERSION, INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION])
      expect(await requestIntroduction({ requestId: REAL_JOB, alias: "A", actor: "site", statementVersion: version }, { siteEmail }))
        .not.toMatchObject({ ok: true });
    expect(doc(`inboundRequests/${REAL_JOB}/introductions/${TEST_COMPANY_ID}`)).toBeUndefined();
    expect(doc(`billableEvents/introduction-${REAL_JOB}-${TEST_COMPANY_ID}`)).toBeUndefined();
    state.docs.set(`inboundRequests/${REAL_JOB}/introductions/${TEST_COMPANY_ID}`, { requestedAtIso: "2026-11-25T10:00:00.000Z" });
    expect(await introductionMayProceed(REAL_JOB, TEST_COMPANY_ID)).toMatchObject({ ok: false, reason: "company_not_approved" });
    // The site's page of the real job offers nothing for the test company.
    const { loadSiteCompanyActivity } = await import("../utils/jobCompanies");
    const activity = await loadSiteCompanyActivity(REAL_JOB);
    expect(activity.entries.filter(entry => entry.kind === "answered" && entry.canIntroduce)).toEqual([]);
  });

  it("a new-job email of the test company about a real job is not current", async () => {
    await both();
    const { jobAlertIsCurrent, NEW_JOB_ALERT_SCHEMA } = await import("../utils/newJobAlerts");
    const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
    const alert = (jobId: string, companyId: string, to: string) => ({ kind: "robot_team_new_task" as const, to,
      jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId, companyId } });
    const current = (entry: ReturnType<typeof alert>) => sharedFakeFirestore.runTransaction(tx => jobAlertIsCurrent(entry as never, tx as never));
    expect(await current(alert(REAL_JOB, NORTH_ID, NORTH.email))).toBe(true);
    expect(await current(alert(REAL_JOB, TEST_COMPANY_ID, INBOX))).toBe(false);
  });

  it("the viewer gate: the inbox's account gets no library, no team and no Terms prompt", async () => {
    await both();
    const { resolveViewerAccess } = await import("../utils/robotTeamEarlyAccess");
    expect(await resolveViewerAccess({ uid: "uid-inbox", email: INBOX, emailVerified: true, isOps: false }))
      .toEqual({ status: "approved", signedIn: true, emailVerified: true, allowed: false, staff: false, notDeploymentCompany: true });
    expect([...state.docs.keys()].filter(key => key.startsWith("robotTeams/"))).toEqual([]);
  });
});

/* ----------------------------------------------------------------- the outbox */

describe("the outbox delivers a test job's row only to the configured inbox", () => {
  it("cancels a row of a kind the pair does not use, or to anyone else, as for every test job", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    const { enqueueOutbox } = await import("../utils/captureOutbox");
    const entries = [
      { idempotencyKey: `${jobId}:fixture-kind`, requestId: jobId, kind: "scene_ready" as const, to: INBOX, subject: "s", body: "b" },
      { idempotencyKey: `${jobId}:company_answered:A-interested`, requestId: jobId, kind: "company_answered" as const,
        to: "someone@example.com", subject: "s", body: "b" },
      { idempotencyKey: `${jobId}:fixture-task`, requestId: jobId, kind: "task_received" as const, to: INBOX, subject: "s", body: "b" },
    ];
    for (const entry of entries) expect(await enqueueOutbox(entry)).toEqual({ enqueued: true });
    await deliver();
    for (const entry of entries) expect(doc(`captureOutbox/${entry.idempotencyKey}`)).toMatchObject({ status: "cancelled", lastError: "internal_test_job" });
    expect(seams.sendEmail.mock.calls.filter(([message]) => message.to === "someone@example.com" || message.to === INBOX)).toEqual([]);
  });

  it("cancels the pair's own rows once the setting is unset, as for every test job", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    expect((await signedPost("/api/internal/pipeline/test-company/send", { job_id: jobId })).body).toMatchObject({ emailed: true });
    vi.stubEnv(SETTING, "");
    await deliver();
    expect(rows(jobId).map(row => [row.kind, row.status, row.lastError])).toEqual([["robot_team_new_task", "cancelled", "internal_test_job"]]);
    expect(emailsTo(INBOX)).toEqual([]);
    // With no setting nothing is the test company: its routes refuse, and its page is closed.
    expect(await signedPost("/api/internal/pipeline/test-company/answer", { job_id: jobId, state: "interested", inputs: "Yes we can" }))
      .toEqual({ status: 503, body: { code: "internal_test_company_not_configured" } });
    expect((await companyPage(INBOX, jobId)).status).toBe(404);
  });

  it("cancels the pair's row when the inbox's record is no longer the test company", async () => {
    expect((await ensureTestCompany()).status).toBe(201);
    const { jobId } = await createTestJob();
    expect((await signedPost("/api/internal/pipeline/test-company/send", { job_id: jobId })).body).toMatchObject({ emailed: true });
    // Declined in the console: the marker stays, the record is not the test company, and its email does not go.
    state.docs.set(`robotTeamAccess/${TEST_COMPANY_ID}`, { ...doc(`robotTeamAccess/${TEST_COMPANY_ID}`), status: "declined" });
    await deliver();
    expect(rows(jobId).map(row => [row.kind, row.status])).toEqual([["robot_team_new_task", "cancelled"]]);
    expect(emailsTo(INBOX)).toEqual([]);
  });
});
