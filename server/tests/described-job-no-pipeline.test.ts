// @vitest-environment node
/**
 * A described job (no video) never reaches the Pipeline (stress test lane K, 2026-11-29; `describedJob.ts`: "No grant, no
 * simulation, no Pipeline call"). Its whole life runs here against the fake Firestore, with every Pipeline address
 * configured (so a Pipeline client would pass its own checks and call out, not stay quiet for want of an address): posted
 * from the start form's body, proven by its emailed link, sent to the approved companies, opened and listed with the name
 * check and the summary line on, a company's "Ask for a video" and its refused simulation request, a question and the
 * site's reply, a published deployment offer sent and the site's request confirmed (the introduction and its billable
 * event), and then one pass of every queue that talks to the Pipeline.
 *
 * What it pins: no fetch leaves this process except to the test's own server; no signed Pipeline request is made; no
 * grant is issued, re-issued or reserved against; nothing the Pipeline reads is written (a grant, a preparation
 * reservation, a scene intake, a simulation request); and the only paid lanes the job's ledger holds are the name check
 * (`free_text_redaction`), the summary line (`job_summary_line`) and the job brief written at posting from its
 * description (`job_brief`, owner 2026-11-30), no other model run starting at all.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { siteCaptureStartSubmission } from "./helpers/siteCaptureStartSubmission";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION } from "../../client/src/lib/siteSubmissionAuthority";

const trap = vi.hoisted(() => ({
  /** Every fetch to a host other than the test's own server. */
  outbound: [] as string[],
  /** Every call of a Pipeline client or grant function, by name. */
  calls: [] as string[],
  /** Every model run started through the agent runtime, by kind. */
  agentKinds: [] as string[],
  tokens: new Map<string, { uid: string; email: string }>(),
  /** Wraps each function a module exports so its calls are recorded; the real function still runs. */
  watch<T extends Record<string, unknown>>(name: string, actual: T): T {
    return Object.fromEntries(Object.entries(actual).map(([key, value]) => [key, typeof value === "function"
      ? (...args: unknown[]) => { trap.calls.push(`${name}.${key}`); return (value as (...a: unknown[]) => unknown)(...args); }
      : value])) as T;
  },
}));

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => new Date().toISOString(), delete: () => FAKE_FIELD_DELETE,
    arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items), increment: (n: number) => n } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const account = trap.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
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
  const account = trap.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../utils/slack", async importOriginal => ({ ...trap.watch("slack", await importOriginal<Record<string, unknown>>()),
  sendSlackMessage: vi.fn(async () => ({ sent: true })), notifySlackInboundRequest: vi.fn(async () => undefined) }));
vi.mock("../utils/intakeOpsNotice", async importOriginal => ({
  ...(await importOriginal<typeof import("../utils/intakeOpsNotice")>()),
  deliverIntakeOpsNoticeAtIntake: vi.fn(async () => ({ channels: { slack: "skipped" } })),
}));
// A described job has no video: the walkthrough reads as not received, whatever asks.
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));
// Any model run at all is recorded and fails: the name check and the summary line are scripted below, so a run here is
// some other paid lane starting for a described job.
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(async (task: { kind: string }) => {
  trap.agentKinds.push(task.kind);
  return { status: "failed", error: "no model run is expected for a described job" };
}) }));
// Every way the WebApp reaches the Pipeline: the signed client, the forwarders, the job-evidence and launch contracts,
// the scene intake's transport, and the grant's issue, re-issue and spend reservations.
vi.mock("../utils/websitePipelineSignedRequest", async importOriginal =>
  trap.watch("websitePipelineSignedRequest", await importOriginal<Record<string, unknown>>()));
vi.mock("../utils/captureLifecycleForwarding", async importOriginal =>
  trap.watch("captureLifecycleForwarding", await importOriginal<Record<string, unknown>>()));
vi.mock("../utils/captureUploadForwarding", async importOriginal =>
  trap.watch("captureUploadForwarding", await importOriginal<Record<string, unknown>>()));
vi.mock("../utils/reconstructionForwarding", async importOriginal =>
  trap.watch("reconstructionForwarding", await importOriginal<Record<string, unknown>>()));
vi.mock("../utils/jobEvidenceContract", async importOriginal => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, forwardJobEvidence: trap.watch("jobEvidenceContract", { forwardJobEvidence: actual.forwardJobEvidence }).forwardJobEvidence };
});
vi.mock("../utils/websiteSceneSponsorship", async importOriginal => {
  const actual = await importOriginal<Record<string, unknown>>();
  const watched = trap.watch("websiteSceneSponsorship", { loadWebsiteSceneSponsorship: actual.loadWebsiteSceneSponsorship,
    reissueWebsiteSceneSponsorshipForSimulationRequest: actual.reissueWebsiteSceneSponsorshipForSimulationRequest,
    reserveWebsitePreparationSpend: actual.reserveWebsitePreparationSpend, observeWebsitePreparationSpend: actual.observeWebsitePreparationSpend,
    settleWebsitePreparationSpend: actual.settleWebsitePreparationSpend, loadWebsiteAtlasConfiguration: actual.loadWebsiteAtlasConfiguration });
  return { ...actual, ...watched };
});

const PIPELINE = "https://pipeline.invalid";
const SITE = { email: "owner@described-site.example", place: "Austin, TX" };
const SENTENCE = "Stack 12 kg cartons from harbor fresh onto the pallet at the end of the line.";
const LOWER_CASE_NAME = "harbor fresh";
const ID = "described-no-pipeline";
const CAPTURE = `walkthrough-${ID}`;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
function company(tag: string) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-${tag}`, name: `Person ${tag}`,
    email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z" };
}
const NORTH = company("North");
const SOUTH = company("South");
const OFFER = { published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_STATEMENT_VERSION };

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const CSRF = { "content-type": "application/json", cookie: "csrf_token=np-test", "x-csrf-token": "np-test" };
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  trap.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await realFetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: (raw ? JSON.parse(raw) : {}) as Record<string, any> };
}
const docsUnder = (prefix: string) => [...state.docs.entries()].filter(([key]) => key.startsWith(prefix))
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));
const job = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;

beforeAll(async () => {
  state.docs.clear();
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "10000");
  vi.stubEnv("BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT", "10000");
  // The name check and the summary line on (their defaults), each scripted below.
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "");
  vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", "");
  // Every Pipeline address and token, so no Pipeline client is quiet for want of one.
  for (const [key, value] of Object.entries({
    CAPTURE_LIFECYCLE_PIPELINE_BASE_URL: PIPELINE, CAPTURE_UPLOAD_INTAKE_FORWARD_URL: `${PIPELINE}/capture-upload-intakes`,
    CAPTURE_UPLOAD_INTAKE_FORWARD_TOKEN: "synthetic-forward-token", RECONSTRUCTION_PIPELINE_BASE_URL: PIPELINE,
    RECONSTRUCTION_FORWARD_TOKEN: "synthetic-reconstruction-token", ROBOT_EVAL_JOB_REQUEST_FORWARD_URL: `${PIPELINE}/robot-eval`,
    ROBOT_EVAL_JOB_REQUEST_FORWARD_TOKEN: "synthetic-robot-eval-token", TASK_EVALUATION_LAUNCH_URL: `${PIPELINE}/launch`,
    TASK_EVALUATION_RUN_PLAN_URL: `${PIPELINE}/run-plan`, JOB_EVIDENCE_PIPELINE_URL: `${PIPELINE}/job-evidence`,
    BLUEPRINT_WEBSITE_SCENE_SPONSORSHIP_JSON: JSON.stringify({ owner: { user_id: "blueprint", organization_id: "blueprint" },
      upstream_max_spend_usd: 1, native_max_spend_usd: 1, max_total_spend_usd: 2, max_paid_attempts: 2, ttl_seconds: 7 * 86400,
      provider_terms_reference: `sha256:${"c".repeat(64)}` }),
  })) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.hostname === "127.0.0.1") return realFetch(input, init);
    trap.outbound.push(url.origin + url.pathname);
    return Promise.resolve(new Response(JSON.stringify({ detail: "unreachable_in_test" }), { status: 503 }));
  });
  const { useFreeTextRedactor, resetFreeTextScreeningForTests } = await import("../utils/freeTextScreening");
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async ({ text }) => text.toLowerCase().includes(LOWER_CASE_NAME) ? [LOWER_CASE_NAME] : []);
  const { useSummaryLinePicker } = await import("../utils/jobSummaryLine");
  useSummaryLinePicker(async () => ({ action: "stack", item: "cartons", from: "end of the line", to: "pallet" }));
  // The job brief, written at posting from the description (owner, 2026-11-30), scripted.
  const { useJobBriefWriter } = await import("../utils/jobBrief");
  useJobBriefWriter(async () => ({ rows: [{ id: "heaviest_carton", label: "Heaviest carton", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
    { id: "label_out", label: "Which way cartons face", evidence: "ask_site", question: "Do the cartons face one way?", choices: ["Yes", "No"] },
    { id: "hours_a_day", label: "Hours a day", evidence: "site_answer", answer_key: "hours" }], kind: "palletizing", object: "cartons",
    title: "Stack cartons on the pallet", costUsd: 0.0004 }));
  for (const record of [NORTH, SOUTH]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  const [{ default: intake }, { default: brief }, { default: worlds }] = await Promise.all([
    import("../routes/inbound-request"), import("../routes/site-task-brief"), import("../routes/site-worlds")]);
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "2mb" }));
  app.use("/api/inbound-request", intake);
  app.use("/api/site-task-brief", brief);
  app.use("/api/site-worlds", worlds);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}, 300_000);
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a described job's whole life", () => {
  it("never calls the Pipeline, issues or reserves against no grant, and spends only on the name check, the summary and its brief", async () => {
    // 1. Posted from the start form's body: a sentence, the place, an email; no video, description statement v7.
    const posted = await realFetch(`${base}/api/inbound-request`, { method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ ...siteCaptureStartSubmission({ requestId: ID, retryToken: `r${ID}`.padEnd(64, "x"),
        sourcePageUrl: "https://tryblueprint.io/post-a-job", email: SITE.email, task: SENTENCE }),
      siteName: SITE.place, siteLocation: SITE.place, hasExistingFootage: false, descriptionOnly: true, consentAttestation: null,
      descriptionAuthority: { granted: true, statementVersion: DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION } }) });
    expect(posted.status, await posted.clone().text()).toBe(201);
    expect(job().request.description_authority).toMatchObject({ statement_version: DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION });
    // Its brief is started at posting, without the post waiting for it, and held against the job's one cap.
    await vi.waitFor(() => expect(job().job_brief).toMatchObject({ sentenceReading: { kind: "palletizing", object: "cartons" },
      title: "Stack cartons on the pallet" }));
    // The job's place as the place picker gives it (the start form sends the provider's parts; this body has none).
    state.docs.set(`inboundRequests/${ID}`, { ...job(), request: { ...job().request, siteLocationMetadata: {
      formattedAddress: SITE.place, country: "US", state: "Texas", city: "Austin" } } });

    // 2. Proven: its poster opens the link that went only to its email. The first proof sends it to the companies.
    const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
    const emailed = createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner", via: "email" });
    expect((await call("GET", `/api/site-task-brief/${emailed}/status`)).status).toBe(200);
    await vi.waitFor(() => expect(job().poster_email_proof).toBeTruthy());
    const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
    await vi.waitFor(async () => expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true }));
    const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
    await sendJobToApprovedCompanies(ID);

    // 3. Both companies publish a deployment offer; each lists and opens the job (the name check and the summary run).
    for (const record of [NORTH, SOUTH]) expect((await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(record))).status).toBe(200);
    const listed = await call("GET", "/api/site-worlds/tasks", undefined, signIn(NORTH));
    expect(listed.body.items).toHaveLength(1);
    await vi.waitFor(async () => {
      const page = await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(NORTH));
      expect(page.body.item.sentence).toBe("Stack 12 kg cartons from [removed] onto the pallet at the end of the line.");
    });
    const opened = await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(SOUTH));
    expect(opened.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    expect(opened.body.item).toMatchObject({ described: true, video: { state: "none" } });

    // 4. "Ask for a video", and a simulation request, which a job with no video cannot make.
    expect((await call("POST", `/api/site-worlds/jobs/${ID}/video-ask`, {}, signIn(NORTH))).status).toBe(200);
    expect((await call("POST", `/api/site-worlds/jobs/${ID}/simulation-request`, {}, signIn(NORTH))).status).toBe(409);

    // 5. North asks a question; the site replies from its page.
    expect((await call("POST", `/api/site-worlds/tasks/${ID}/interest`, { state: "needs_something",
      inputs: "Which pallet size do you use?", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH))).status).toBe(200);
    const owner = createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });
    const row = state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`) as Record<string, any>;
    const alias = (job().company_aliases ?? {})[sha(NORTH.email)] ?? "A";
    expect((await call("POST", `/api/site-task-brief/${owner}/clarifications`, { alias, questionId: row.questionId,
      answer: "Pallets are 120 cm." })).status).toBe(200);

    // 6. South sends its offer (an Apply with its terms); the site asks for North's offer and North confirms: the
    // introduction and its billable event, with no price.
    expect((await call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`, { decision: "offer",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(SOUTH))).body).toMatchObject({ ok: true });
    const status = await call("GET", `/api/site-task-brief/${owner}/status`);
    const offers = status.body.companyStatus?.pilotOffers?.offers as Array<Record<string, any>>;
    expect(offers?.length).toBeGreaterThan(0);
    const north = offers.find(offer => offer.company?.name === NORTH.company) ?? offers[0];
    // From the browser that opened the emailed link (step 2): the press that shares the site's details needs it (I-2).
    const { siteCookies } = await import("./helpers/siteProof");
    expect((await call("POST", `/api/site-task-brief/${owner}/pilot-requests`, { offerRef: north.offerRef,
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: north.revision },
      { cookie: await siteCookies("csrf_token=np-test", ID, SITE.email) })).status).toBe(200);
    const confirmed = await call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`, { decision: "confirm",
      statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
    expect(confirmed.body, confirmed.raw).toMatchObject({ ok: true, introduced: true });
    expect(docsUnder("billableEvents/")).toEqual([expect.objectContaining({ kind: "introduction", priceUsd: null })]);

    // 7. One pass of every queue that talks to the Pipeline, and of the sweeps and the outbox.
    const [{ processSimulationRequestPushQueue }, { processSceneIntakeQueue }, { processJobEvidenceForwardQueue },
      { processTaskEvaluationLaunchForwardQueue }, { sweepWebsiteJobWindows }, { recoverCaptureReviews }, { deliverOutbox },
      { notifyVideoAskersIfVideoIn }] = await Promise.all([import("../utils/simulationRequest"), import("../utils/taskEvaluationSceneIntake"),
      import("../utils/jobEvidenceForwardWorker"), import("../utils/taskEvaluationLaunchForwardWorker"), import("../utils/websiteJobWindowSweep"),
      import("../utils/captureReviewRecovery"), import("../utils/captureOutbox"), import("../utils/videoAsks")]);
    await processSimulationRequestPushQueue();
    await processSceneIntakeQueue();
    await processJobEvidenceForwardQueue();
    await processTaskEvaluationLaunchForwardQueue();
    await sweepWebsiteJobWindows();
    await recoverCaptureReviews();
    await deliverOutbox();
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 0 });
    await new Promise(resolve => setTimeout(resolve, 50));

    // Nothing reached the Pipeline, or tried to.
    expect(trap.outbound).toEqual([]);
    expect(trap.calls.filter(name => !name.startsWith("slack."))).toEqual([]);
    // Nothing the Pipeline reads was written: no grant, no reservation, no scene intake, no simulation request.
    const record = job();
    for (const field of ["website_scene_sponsorship", "website_scene_sponsorship_history", "website_scene_sponsorship_reissue",
      "website_preparation_reservations", "simulation_request", "simulation_request_push"]) expect(record[field], field).toBeUndefined();
    for (const collection of ["taskEvaluationSceneIntakes/", "captureUploadSessions/", "taskEvaluationPolicyRuns/",
      "captureCoverageReviews/", `inboundRequests/${ID}/simulationRequests/`]) expect(docsUnder(collection), collection).toEqual([]);
    // The job's paid lanes: the name check and the summary line, each held against the job's one cap; no other model run.
    const lanes = new Set(docsUnder(`inboundRequests/${ID}/modelLaneReservations/`).map(row => row.lane));
    expect(lanes.has("free_text_redaction")).toBe(true);
    expect(lanes.has("job_brief")).toBe(true);
    expect([...lanes].every(lane => lane === "free_text_redaction" || lane === "job_summary_line" || lane === "job_brief"),
      [...lanes].join(",")).toBe(true);
    expect(trap.agentKinds).toEqual([]);
  });
});
