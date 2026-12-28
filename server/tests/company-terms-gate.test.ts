// @vitest-environment node
/**
 * The Terms gate (planner, 19:50Z, G1 to G7), as an independent reviewer's probes T1 to T5 found it, now pinned as the
 * corrected behaviour. The rule: a company's acceptance of the Terms exists only as a signed-in act of its own. Nothing
 * an unsigned request sends can create, replace or carry one, and nothing an unsigned request sends can change a record
 * that has already been decided.
 * OFFLINE: the real routes and modules against the fake Firestore; sign-in, email delivery and the Pipeline's signed
 * reads are fakes. (The viewer gate itself, unmocked, is pinned in `robot-team-early-access.test.ts`.)
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import express from "express";
import { CITY_STATE_PRIVACY_VERSION, COMPANY_APPLICATION_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, LAUNCH_COPY_VERSION, LIBRARY_MODEL_TERMS_VERSION,
  DEPLOYMENT_RECORD_VERSION, DESCRIBE_FIRST_VERSION, FREE_FOR_ALL_TERMS_VERSION, FULLSHIFT_NAME_VERSION, MEET_WORDS_VERSION, NO_CHARGE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, NO_TESTED_ANSWER_VERSION,
  RATES_BEFORE_POSTING_TERMS_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, WEBSITE_NOTICE_TERMS_VERSION,
  legalEffectiveAtMs }
  from "../../client/src/lib/legalAcceptance";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance, passedPrivacyScreen, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
// The fixture's site holds a name of its own and a person's, so its page shows the sentence of 2026-11-12, true for it
// (`introductionStatementVersionFor`); a job from the start form shows the current one.
import { INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION as INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { crossRuntimeArtifactDigest } from "../utils/crossRuntimeCanonical";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
// A sign-in link also starts its own send as it is queued (`outbox-delivery-order.test.ts`). Here the test drives delivery.
vi.mock("../utils/captureOutbox", async importOriginal => ({ ...await importOriginal<typeof import("../utils/captureOutbox")>(),
  deliverOutboxRow: vi.fn(async () => undefined) }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
// Fixture strings stand for encrypted fields ("encrypted:…"); a real encrypted object (an introduction's details) is
// decrypted by the real function with the test's master key.
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
const seams = vi.hoisted(() => ({
  tokens: new Map<string, { uid: string; email: string }>(),
  sendEmail: vi.fn(async (_message: Record<string, unknown>) => ({ sent: true, provider: "resend", messageId: "accepted" })),
  sceneFiles: { splat: "", settings: "" },
}));
// The signed-in viewer: a bearer token names an account; its approval is read from the store, as the real gate does.
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const token = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
    const account = seams.tokens.get(token);
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    // As the real gate (`resolveViewerAccess`): approved, and a deployment company, never a technology partner.
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    const deployment = record?.status === "approved" && record.partnerRole !== "technology";
    const allowed = companyMaySeeJobs(record);
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true, allowed, staff: false,
      ...(deployment && !allowed ? { termsRequired: true } : {}) },
      viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: seams.sendEmail }));
// The per-address limits would otherwise carry across tests from one test address.
vi.mock("express-rate-limit", async importOriginal => ({ ...await importOriginal<typeof import("express-rate-limit")>(),
  default: () => (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: true, uploadState: "processing_ready" })) }));
vi.mock("../utils/websiteScenePreview", async importOriginal => ({ ...await importOriginal<typeof import("../utils/websiteScenePreview")>(),
  websiteScenePreviewViewerFiles: vi.fn(async () => seams.sceneFiles) }));

const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: mediaRouter } = await import("../routes/company-media");
const { default: viewsRouter } = await import("../routes/website-atlas-preview-views");
const { default: accessRouter } = await import("../routes/robot-team-access");
const { sendJobToApprovedCompanies, sweepAutomaticSends } = await import("../utils/jobAutoSend");
const { requestIntroduction } = await import("../utils/jobIntroductions");
const { loadSiteCompanyActivity } = await import("../utils/jobCompanies");
const { deliverOutbox } = await import("../utils/captureOutbox");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
const { settleApplicationEmailsForTests } = await import("../utils/applicationReceipt");

const ID = "req-e2";
const CAPTURE = `walkthrough-${ID}`;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/* ----------------------------------------------------------------- planted site records */

const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Springfield", email: "owner@site-plant.example",
  phone: "+1 415 555 0134", first: "Wilhelmina", last: "Zebraplant", country: "United States" };
/** Every identifying string of the site; none may reach a company before an introduction. */
const SITE_PLANTED = [SITE.name, "ZEBRAPLANT", "QUOKKA", SITE.email, "site-plant", "415 555", SITE.first, "Wilhelmina"];
const SENTENCE = "Stack 12 kg cartons onto the pallet, 2 shifts, 24/7. Call +1 415 555 0134 or email owner@site-plant.example, see www.site-plant.example";

function job(extra: Record<string, unknown> = {}) {
  return {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}`, firstName: `encrypted:${SITE.first}`, lastName: `encrypted:${SITE.last}`,
      company: `encrypted:${SITE.name}`, phone: SITE.phone },
    contactEmail: SITE.email, contactPhone: SITE.phone, submitterName: `${SITE.first} ${SITE.last}`,
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteName: `encrypted:${SITE.name}`,
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { formattedAddress: `encrypted:${SITE.address}`, country: "encrypted:US" },
      consent_attestation: sharedRecordingGrant() },
    site_address: SITE.address,
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(ID),
    ...extra,
  };
}

function company(tag: string, extra: Record<string, unknown> = {}) {
  // Accepted signed in by the account the tests sign in as (`signIn`): the record carries that user's id.
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`, name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`,
    website: `https://${tag.toLowerCase()}.example`, robot: "arm", workWanted: "pick", region: null, status: "approved",
    newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const SOUTH = company("South");
const EAST = company("East");
const WEST = company("West");
const QUIET = company("Quiet", { newJobAlertsOptIn: false });
const MUTED = company("Muted");
const TECH = company("Tech", { partnerRole: "technology" });
const PENDING = company("Pending", { status: "applied" });

const splatPath = () => seams.sceneFiles.splat;
function scenePreview() {
  const value: Record<string, unknown> = { schema_version: "website_scene_preview.v1", capture_id: CAPTURE,
    scene_revision: `sha256:${"1".repeat(64)}`, state: "ready", source_kind: "atlas_base_scene", format: "ply_3dgs_sh0",
    coordinate_frame: "right_up_back_y_up", digest: `sha256:${"2".repeat(64)}`, size_bytes: 10, gaussian_count: 2,
    source_gaussian_count: 2, start_view: null, claim_ceiling: "development_only", updated_at_epoch: 1_794_000_000 };
  return { ...value, preview_digest: crossRuntimeArtifactDigest(value, "preview_digest") };
}
const CLIP_BYTES = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz");
const ZIP_BYTES = Buffer.from("PK-ZIP-BYTES");
const ZIP_DIGEST = `sha256:${createHash("sha256").update(ZIP_BYTES).digest("hex")}`;
function companyClip() {
  const value: Record<string, unknown> = { schema_version: "website_company_clip.v1", capture_id: CAPTURE,
    clip_revision: `sha256:${"3".repeat(64)}`, state: "ready", format: "mp4_h264_faststart_video_only", content_type: "video/mp4",
    digest: `sha256:${createHash("sha256").update(CLIP_BYTES).digest("hex")}`, size_bytes: CLIP_BYTES.length, width: 1280, height: 720,
    fps: 30, duration_seconds: 4.2, has_audio: false, permission_basis: "site_sharing_statement", statement_version: "2026-11-12.v4",
    updated_at_epoch: 1_794_000_000 };
  return { ...value, clip_digest: crossRuntimeArtifactDigest(value, "clip_digest") };
}

const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const patchJob = (patch: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...patch });
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }));
const expectNoSiteIn = (label: string, text: string) => {
  for (const planted of SITE_PLANTED) expect(text.toLowerCase(), `${label} contains ${planted}`).not.toContain(planted.toLowerCase());
};

/* ----------------------------------------------------------------- calls */

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const pipelineReads: Array<{ url: string; range: string | null }> = [];

function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
async function page(record = NORTH) {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: signIn(record) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
}
async function list(record = NORTH) {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signIn(record) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
}
async function answer(record: { email: string }, body: Record<string, unknown> = {}) {
  const response = await realFetch(`${base}/api/site-worlds/tasks/${ID}/interest`, { method: "POST",
    body: JSON.stringify({ state: "interested", inputs: "We do this every day.", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, ...body }),
    headers: { ...signIn(record), "content-type": "application/json", cookie: "csrf_token=e2-test", "x-csrf-token": "e2-test" } });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
async function media(url: string, headers: Record<string, string> = {}) {
  const response = await realFetch(`${base}${url}`, { headers: { "sec-fetch-dest": "video", ...headers } });
  return { status: response.status, headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) };
}
const sceneContentUrl = (viewerUrl: string) => new URLSearchParams(viewerUrl.split("?")[1]).get("content")!;

beforeEach(async () => {
  state.docs.clear();
  seams.tokens.clear();
  seams.sendEmail.mockClear();
  pipelineReads.length = 0;
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("CAPTURE_LIFECYCLE_PIPELINE_BASE_URL", "https://pipeline.invalid");
  vi.stubEnv("CAPTURE_UPLOAD_INTAKE_FORWARD_TOKEN", "fixture-read-token");
  const dir = mkdtempSync(path.join(tmpdir(), "company-scene-"));
  seams.sceneFiles = { splat: path.join(dir, "scene.ply"), settings: path.join(dir, "settings.json") };
  writeFileSync(seams.sceneFiles.splat, "PLYBYTES"); writeFileSync(seams.sceneFiles.settings, "{}");
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://pipeline.invalid/")) return realFetch(input as never, init);
    const range = new Headers(init?.headers).get("range");
    pipelineReads.push({ url, range });
    if (url.includes("/website-company-simulations/")) {
      const zipRange = range ? /^bytes=(\d+)-(\d*)$/.exec(range) : null;
      if (zipRange) {
        const first = Number(zipRange[1]), last = zipRange[2] ? Number(zipRange[2]) : ZIP_BYTES.length - 1;
        if (first >= ZIP_BYTES.length) return new Response(JSON.stringify({ detail: "website_company_simulation_range_not_satisfiable" }),
          { status: 416, headers: { "content-range": `bytes */${ZIP_BYTES.length}` } });
        return new Response(ZIP_BYTES.subarray(first, last + 1), { status: 206, headers: { "content-type": "application/zip",
          "content-range": `bytes ${first}-${last}/${ZIP_BYTES.length}`, "content-length": String(last - first + 1), "x-blueprint-artifact-sha256": ZIP_DIGEST } });
      }
      return new Response(ZIP_BYTES, { status: 200, headers: { "content-type": "application/zip",
        "content-length": String(ZIP_BYTES.length), "x-blueprint-artifact-sha256": ZIP_DIGEST } });
    }
    const match = range ? /^bytes=(\d+)-(\d*)$/.exec(range) : null;
    if (match) {
      const first = Number(match[1]), last = match[2] ? Number(match[2]) : CLIP_BYTES.length - 1;
      return new Response(CLIP_BYTES.subarray(first, last + 1), { status: 206, headers: { "content-type": "video/mp4",
        "content-range": `bytes ${first}-${last}/${CLIP_BYTES.length}`, "content-length": String(last - first + 1),
        "x-blueprint-artifact-sha256": String(companyClip().digest) } });
    }
    return new Response(CLIP_BYTES, { status: 200, headers: { "content-type": "video/mp4", "content-length": String(CLIP_BYTES.length),
      "x-blueprint-artifact-sha256": String(companyClip().digest) } });
  }));
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: SENTENCE, confirmedAtIso: null });
  state.docs.set(`inboundRequests/${ID}`, job({ job_facts: { weight: "5_15kg", updatedAtIso: "2026-11-12T10:00:00.000Z" } }));
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { scene_preview: scenePreview(), company_clip: companyClip() });
  for (const record of [NORTH, SOUTH, EAST, WEST, QUIET, MUTED, TECH, PENDING]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  state.docs.set(`email_suppressions/${MUTED.email}`, { suppressed_scopes: ["optional_updates"] });
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  app.use("/api/company-media", mediaRouter);
  app.use("/api/website-atlas-preview-views", viewsRouter);
  app.use("/api/robot-team-access", accessRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

/* ----------------------------------------------------------------- the company's page */


const { companyClipUrl } = await import("../utils/websiteCompanyClip");
const { companySimulationUrl } = await import("../utils/websiteCompanySimulation");
const { websiteScenePreviewCompanyViewerUrl } = await import("../utils/websiteScenePreview");
const { companyMaySeeJobs, recordCompanyTermsAcceptance, serverAcceptanceMarker, syncCompanyTerms } = await import("../utils/companyTerms");
const { planWithdrawalCompanyNotices, withdrawalNoticeIsCurrent, withdrawalCompanyKey, WITHDRAWAL_COMPANY_KIND } =
  await import("../utils/withdrawalCompanyNotice");
const { JOB_OUTCOME_QUESTION_KIND, outcomeQuestionIsCurrent, outcomeQuestionKey } = await import("../utils/jobOutcomeGate");
const { sharedFakeFirestore } = await import("./helpers/fake-firestore");

const STALE: Array<[string, unknown, boolean]> = [
  ["no acceptance", undefined, true],
  ["an older version", { ...currentTermsAcceptance(), terms_version: "2026-11-02.1", privacy_version: "2026-11-02.1" }, true],
  ["the Terms without the Privacy Policy", { ...currentTermsAcceptance(), privacy_version: "2026-11-02.1" }, true],
  ["the Privacy Policy without the Terms", { ...currentTermsAcceptance(), terms_version: "2026-11-02.1" }, true],
  // Owner, 2026-11-12 (~21:45Z): 2026-11-12.1, signed in, before the limit on introductions went: asked again (2026-11-12.2).
  ["a signed-in acceptance of 2026-11-12.1", { ...currentTermsAcceptance(), terms_version: "2026-11-12.1", privacy_version: "2026-11-12.1" }, true],
  // The current versions, but not recorded by a signed-in act (no accepting user's id): the tick on the application.
  ["a current acceptance no signed-in user recorded", currentTermsAcceptance(), false],
];
const recordOf = (record: { email: string }) => state.docs.get(`robotTeamAccess/${sha(record.email)}`) as Record<string, any>;
const setTerms = (record: Record<string, unknown>, terms: unknown, keepUid = true) => {
  const next: Record<string, unknown> = { ...recordOf(record as { email: string }), termsAcceptance: terms };
  if (terms === undefined) delete next.termsAcceptance;
  if (!keepUid) delete next.termsAcceptedByUid;
  state.docs.set(`robotTeamAccess/${sha(String(record.email))}`, next);
};
async function get(url: string, headers: Record<string, string> = {}) {
  const r = await realFetch(`${base}${url}`, { headers: { "sec-fetch-dest": "empty", ...headers } });
  return { status: r.status, text: await r.text() };
}
const simPkg = () => {
  const value: Record<string, unknown> = { schema_version: "website_company_simulation.v1", capture_id: CAPTURE,
    simulation_revision: `sha256:${"4".repeat(64)}`, state: "ready", format: "zip_usd_scene_object_success_rule",
    content_type: "application/zip", digest: ZIP_DIGEST, size_bytes: ZIP_BYTES.length, files: ["scene.usda"],
    permission_basis: "site_sharing_statement", statement_version: "2026-11-12.v4", updated_at_epoch: 1_794_000_000 };
  return { ...value, simulation_digest: crossRuntimeArtifactDigest(value, "simulation_digest") };
};
const introduce = (alias: string) => requestIntroduction({ requestId: ID, alias, actor: "site",
  statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
const SHOWN = { termsVersion: NO_FACE_BLUR_VERSION, privacyVersion: NO_FACE_BLUR_VERSION };
const apply = (body: Record<string, unknown>) => realFetch(`${base}/api/robot-team-access/apply`, { method: "POST",
  headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Mallory", company: "Mallory Corp",
    website: "https://mallory.example", ...body }) }).then(async r => ({ status: r.status, body: await r.json() }));

describe("Privacy 2026-11-13.1 asks no approved company to agree again", () => {
  // The Terms keep 2026-11-12.2; Privacy 2026-11-13.1 changes only what may happen to jobs started from now on.
  const record = (privacyVersion: string, termsVersion = "2026-11-12.2") => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding Terms 2026-11-12.2 keeps seeing jobs, whatever Privacy version it recorded since 2026-11-12.2", () => {
    expect(companyMaySeeJobs(record("2026-11-12.2") as never)).toBe(true);
    expect(companyMaySeeJobs(record("2026-11-13.1") as never)).toBe(true);
  });
  it("a Terms change still asks again", () => {
    expect(companyMaySeeJobs(record("2026-11-13.1", "2026-11-12.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-02.1", "2026-11-12.2") as never)).toBe(false);
  });
});

describe("the no-blur Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-11-17: the new versions drop the face blurring for jobs started under them; earlier acceptances keep
  // counting, and no deployment company loses access. Terms 2026-11-12.2 is listed as still counting for 2026-11-17.1.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding Terms 2026-11-12.2 keeps seeing jobs, with any Privacy version that counted before", () => {
    for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION])
      expect(companyMaySeeJobs(record("2026-11-12.2", privacy) as never), privacy).toBe(true);
    expect(companyMaySeeJobs(record(NO_FACE_BLUR_VERSION, NO_FACE_BLUR_VERSION) as never)).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", "2026-11-12.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-12.1", NO_FACE_BLUR_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(NO_FACE_BLUR_VERSION, "2026-11-02.1") as never)).toBe(false);
  });
});

describe("the no-early-trial Terms and Privacy ask no approved company to agree again", () => {
  // Owner: the early trial dropped on 2026-11-14; Terms and Privacy 2026-11-19.1 only narrow, so every acceptance that
  // let a company see jobs before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under 2026-11-17.1 keeps seeing jobs", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", NO_EARLY_TRIAL_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(NO_EARLY_TRIAL_VERSION, "2026-11-02.1") as never)).toBe(false);
  });
});

describe("the launch-copy Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-11-21: Terms and Privacy 2026-11-21.1 correct both documents to what the Service already does and ask
  // nothing new, so every acceptance that let a company see jobs before still does. (A company's reason reaches a site
  // under the line it answered under, `company-response-2026-11-12`, not under the Terms.)
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under 2026-11-19.1 keeps seeing jobs", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", LAUNCH_COPY_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(LAUNCH_COPY_VERSION, "2026-11-02.1") as never)).toBe(false);
  });
});

describe("the application Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-11-23 ("yes, update both"): Terms and Privacy 2026-11-23.2 say that a company applies and that a site
  // sees its name and website with each answer and accepts it. A company's name reaches a site only under the answer
  // line it answered under, `company-response-2026-11-23`, not under the Terms (as its reason does under
  // `company-response-2026-11-12`), so every acceptance that let a company see jobs before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms 2026-11-21.1 and Privacy 2026-11-23.1 keeps seeing jobs", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", COMPANY_APPLICATION_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(COMPANY_APPLICATION_VERSION, "2026-11-02.1") as never)).toBe(false);
  });
});

describe("the estimate Terms ask no approved company to agree again", () => {
  // Owner, 2026-11-23 ("yes build it this way"): Terms 2026-11-23.3 say that an estimate a company gives with its answer is
  // its own, given before a site visit, and not a quote; the Privacy Policy keeps 2026-11-23.2. An estimate reaches a site
  // only under the answer line it was given under, `company-response-2026-11-23.2`, not under the Terms (as a company's
  // name does under `company-response-2026-11-23`), so every acceptance that let a company see jobs before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms and Privacy 2026-11-23.2 keeps seeing jobs", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", COMPANY_APPLICATION_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(COMPANY_ESTIMATE_TERMS_VERSION, "2026-11-02.1") as never)).toBe(false);
  });
});

describe("the library-model Terms ask no approved company to agree again", () => {
  // Owner, 2026-11-23: Terms 2026-11-23.4 add one sentence: a model in a simulation that comes from a public library stays
  // under that library's license, named in the simulation's README; Fullshift does not own it, and the Terms do not
  // restrict it. The Privacy Policy keeps 2026-11-23.2. It only loosens what a company may do with a job, so every
  // acceptance that let a company see jobs before still does, and nothing is asked again.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms 2026-11-23.3 keeps seeing jobs", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", COMPANY_APPLICATION_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(LIBRARY_MODEL_TERMS_VERSION, "2026-11-02.1") as never)).toBe(false);
  });
});

describe("the 2026-11-25.2 Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-11-25 ("approve terms"): Terms and Privacy 2026-11-25.2 say our first look stays with the site and a company
  // answers Apply, Not a fit or Need more details; a stored "Tested it: can do" can still be accepted, and the company's
  // sentence still names it. It only narrows what a company receives and is offered, and asks nothing new of it, so every
  // acceptance that let a company see jobs before still does, and nothing is asked again.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms 2026-11-23.4 and Privacy 2026-11-23.2 keeps seeing jobs", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked, and an acceptance of the version published ahead still asks", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", NO_TESTED_ANSWER_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(NO_TESTED_ANSWER_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("the 2026-11-29.1 Terms and Privacy ask no approved company to agree again by default", () => {
  // Owner, 2026-11-29 ("update the terms and privacy to match what's live"; a draft for the owner): Terms and Privacy
  // 2026-11-29.1 say what is live. They do not change what a company may do with a job, and by default ask nothing again
  // (`LEGAL_VERSIONS_THAT_ASK_AGAIN` is empty), so every acceptance that let a company see jobs before still does. Whether
  // to ask again is the owner's decision.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms and Privacy 2026-11-25.2 keeps seeing jobs, and one under 2026-11-29.1 sees them", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", DESCRIBE_FIRST_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(DESCRIBE_FIRST_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("the 2026-12-01.1 Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-12-01 ("go with recs"): Terms and Privacy 2026-12-01.1 say "agree to meet" for an introduction, with the
  // same meaning, and the Privacy Policy names reading the public website of the company a site's work email names. They
  // do not change what a company may do with a job and ask nothing again (`LEGAL_VERSIONS_THAT_ASK_AGAIN` is empty), so
  // every acceptance that let a company see jobs before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms and Privacy 2026-11-29.1 keeps seeing jobs, and one under 2026-12-01.1 sees them", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", MEET_WORDS_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(MEET_WORDS_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("the 2026-12-01.2 Terms ask no approved company to agree again", () => {
  // Owner, 2026-12-01 ("i approve"): Terms 2026-12-01.2 say "Fullshift does not charge companies today, and no price has
  // been set." in place of the billable-event sentence, and change nothing else; the Privacy Policy keeps 2026-12-01.1.
  // They do not change what a company may do with a job and ask nothing again (`LEGAL_VERSIONS_THAT_ASK_AGAIN` is empty),
  // so every acceptance that let a company see jobs before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms 2026-12-01.1 keeps seeing jobs, and one under Terms 2026-12-01.2 sees them", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION,
      NO_CHARGE_TERMS_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", MEET_WORDS_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(NO_CHARGE_TERMS_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("the 2026-12-08.1 Terms ask no approved company to agree again", () => {
  // Owner, 2026-12-08 ("yes update the terms too"): Terms 2026-12-08.1 say "Free for sites and for deployment companies."
  // in place of "Free for sites." and change nothing else; the Privacy Policy keeps 2026-12-01.1. They do not change what a
  // company may do with a job and ask nothing again (`LEGAL_VERSIONS_THAT_ASK_AGAIN` is empty), so every acceptance that
  // let a company see jobs before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding any acceptance that counted under Terms 2026-12-01.2 keeps seeing jobs, and one under Terms 2026-12-08.1 sees them", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION,
      NO_CHARGE_TERMS_VERSION, FREE_FOR_ALL_TERMS_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", MEET_WORDS_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(FREE_FOR_ALL_TERMS_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("the 2026-12-09.1 Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-12-09: Terms and Privacy 2026-12-09.1 carry the words for a site's record, a company's record and its own
  // statements, and a deployment followed on Fullshift. They change nothing a company may
  // do with a job (`COMPANY_USE_SENTENCE` stays word for word), and everything new shown about a company rests on a press
  // it makes afterwards, so `LEGAL_VERSIONS_THAT_ASK_AGAIN` stays empty and every acceptance that let a company see jobs
  // before still does.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding Terms 2026-12-08.1 with Privacy 2026-12-01.1 keeps seeing jobs", () => {
    expect(companyMaySeeJobs(record("2026-12-08.1", "2026-12-01.1") as never)).toBe(true);
  });
  it("a company holding any acceptance that counted under Terms 2026-12-08.1 keeps seeing jobs, and one under 2026-12-09.1 sees them", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION,
      NO_CHARGE_TERMS_VERSION, FREE_FOR_ALL_TERMS_VERSION, DEPLOYMENT_RECORD_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION, DEPLOYMENT_RECORD_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", DEPLOYMENT_RECORD_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(DEPLOYMENT_RECORD_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("the 2026-12-15.1 Terms and Privacy ask no approved company to agree again", () => {
  // Owner, 2026-12-15: Terms and Privacy 2026-12-15.1 call the company Fullshift, "doing business as Fullshift", and name the
  // website "at tryblueprint.io or any address we move it to". They change nothing a company may do with a job
  // (`COMPANY_USE_SENTENCE` stays word for word), so `LEGAL_VERSIONS_THAT_ASK_AGAIN` stays empty and every acceptance that
  // let a company see jobs before still does, the 2026-12-09.1 pair included.
  const record = (termsVersion: string, privacyVersion: string) => ({ status: "approved", partnerRole: "deployment",
    termsAcceptedByUid: "uid-company", termsAcceptance: { ...currentTermsAcceptance(), terms_version: termsVersion, privacy_version: privacyVersion } });
  it("a company holding Terms 2026-12-09.1 with Privacy 2026-12-09.1 keeps seeing jobs", () => {
    expect(companyMaySeeJobs(record(DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION) as never)).toBe(true);
  });
  it("a company holding any acceptance that counted under 2026-12-09.1 keeps seeing jobs, and one under 2026-12-15.1 sees them", () => {
    for (const terms of ["2026-11-12.2", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, COMPANY_APPLICATION_VERSION,
      COMPANY_ESTIMATE_TERMS_VERSION, LIBRARY_MODEL_TERMS_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION,
      NO_CHARGE_TERMS_VERSION, FREE_FOR_ALL_TERMS_VERSION, DEPLOYMENT_RECORD_VERSION, FULLSHIFT_NAME_VERSION])
      for (const privacy of ["2026-11-12.2", "2026-11-13.1", NO_FACE_BLUR_VERSION, NO_EARLY_TRIAL_VERSION, LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION,
        COMPANY_APPLICATION_VERSION, NO_TESTED_ANSWER_VERSION, DESCRIBE_FIRST_VERSION, MEET_WORDS_VERSION, DEPLOYMENT_RECORD_VERSION, FULLSHIFT_NAME_VERSION])
        expect(companyMaySeeJobs(record(terms, privacy) as never), `${terms} ${privacy}`).toBe(true);
  });
  it("a company that was already asked again is still asked", () => {
    expect(companyMaySeeJobs(record("2026-11-12.1", FULLSHIFT_NAME_VERSION) as never)).toBe(false);
    expect(companyMaySeeJobs(record(FULLSHIFT_NAME_VERSION, "2026-11-02.1") as never)).toBe(false);
    expect(companyMaySeeJobs(record("2026-11-25.1", "2026-11-25.1") as never)).toBe(false);
  });
});

describe("T1 every company surface refuses without a current signed-in acceptance, and says nothing of any job", () => {
  it.each(STALE)("%s", async (_label, terms, keepUid) => {
    state.docs.set(`captureUploadSessions/${CAPTURE}`, { ...state.docs.get(`captureUploadSessions/${CAPTURE}`), company_simulation: simPkg() });
    await answer(NORTH);
    setTerms(NORTH, terms, keepUid);
    const north = sha(NORTH.email), auth = signIn(NORTH);
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(false);
    const listing = await get("/api/site-worlds/tasks", auth);
    const card = await get(`/api/site-worlds/tasks/${ID}`, auth), cardMissing = await get("/api/site-worlds/tasks/no-such-job", auth);
    const jobPage = await get(`/api/site-worlds/jobs/${ID}`, auth), jobMissing = await get("/api/site-worlds/jobs/no-such-job", auth);
    // G5: the thumbnail answers the same 403 as every other surface, for a listed job and for one that does not exist.
    const thumb = await get(`/api/site-worlds/tasks/${ID}/thumbnail`, auth), thumbMissing = await get("/api/site-worlds/tasks/no-such-job/thumbnail", auth);
    for (const r of [listing, card, cardMissing, jobPage, jobMissing, thumb, thumbMissing]) {
      expect(r.status).toBe(403);
      expect(r.text).toContain("terms_acceptance_required");
    }
    expect(card.text).toBe(cardMissing.text);
    expect(jobPage.text).toBe(jobMissing.text);
    expect(thumb.text).toBe(thumbMissing.text);
    expect(listing.text).not.toMatch(/items|req-e2|count/);
    const video = await get(companyClipUrl(ID, CAPTURE, north)!), videoRange = await get(companyClipUrl(ID, CAPTURE, north)!, { range: "bytes=2-5" });
    const zip = await get(companySimulationUrl(ID, CAPTURE, north)!);
    const viewer = websiteScenePreviewCompanyViewerUrl(ID, CAPTURE, north)!;
    const scene = await get(new URLSearchParams(viewer.split("?")[1]).get("content")!);
    for (const r of [video, videoRange, zip, scene]) { expect(r.status).toBe(403); expect(r.text).toContain("terms_acceptance_required"); }
    expect(pipelineReads).toEqual([]);
    expect((await answer(NORTH, { state: "declined" })).status).toBe(403);
    expect(await introduce("A")).toEqual({ ok: false, reason: "company_not_approved" });
    // A media ticket for a job that is NOT listed answers the same 403: the refusal says nothing of the job.
    patchJob({ operator_listing_hold: { held: true } });
    expect((await get(companyClipUrl(ID, CAPTURE, north)!)).text).toBe(video.text);
  });
});

describe("T2 the unsigned application form cannot create, replace or carry an acceptance, or change a decided record", () => {
  it("leaves an approved company that never accepted without one, and answers exactly as for a new application", async () => {
    setTerms(NORTH, undefined, false);
    const before = recordOf(NORTH);
    expect((await page()).status).toBe(403);
    const fresh = await apply({ email: "new-company@new.example" });
    const r = await apply({ email: NORTH.email, partnerRole: "deployment" });
    expect(r).toEqual(fresh);
    expect(recordOf(NORTH)).toEqual(before);
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(false);
    expect((await page()).status).toBe(403);
    // Only its own inbox hears of it: its sign-in link (owner, 2026-12-02), never an acceptance or a change.
    await settleApplicationEmailsForTests();
    expect(outbox().filter(row => row.to === NORTH.email).map(row => row.kind)).toEqual(["robot_team_sign_in_link"]);
  });

  it("leaves a technology partner a technology partner", async () => {
    const before = recordOf(TECH);
    const pageBefore = await page(TECH);
    expect((await apply({ email: TECH.email, partnerRole: "deployment" })).status).toBe(202);
    expect(recordOf(TECH)).toEqual(before);
    expect((await page(TECH)).status).toBe(pageBefore.status);
    expect(pageBefore.status).not.toBe(200);
  });

  it("stores no acceptance from the form (nothing is agreed there); it never satisfies the gate", async () => {
    expect((await apply({ email: "new-company@new.example" })).status).toBe(202);
    const record = recordOf({ email: "new-company@new.example" });
    expect(record).not.toHaveProperty("applicationTermsAcceptance");
    expect(record).not.toHaveProperty("termsAcceptance");
    // Even if it were approved as it stands, nothing from the form would let it see a job.
    expect(companyMaySeeJobs({ ...record, status: "approved" } as never)).toBe(false);
  });
});

describe("T3 the accept route", () => {
  const post = (record: { email: string } | null, body: unknown) => realFetch(`${base}/api/robot-team-access/accept-terms`, { method: "POST",
    headers: { ...(record ? signIn(record) : {}), "content-type": "application/json" }, body: JSON.stringify(body) })
    .then(async r => ({ status: r.status, body: await r.json() as Record<string, any> }));
  const good = { acceptedTerms: true, ...SHOWN };
  it("refuses crafted bodies and the wrong callers; records the server's versions and the accepting user", async () => {
    setTerms(NORTH, undefined, false);
    // Crafted bodies through the route; the wrong callers through the function it calls.
    expect((await post(NORTH, { ...good, termsVersion: "2026-11-02.1" })).status).toBe(400);
    expect((await post(NORTH, { ...good, extra: 1 })).status).toBe(400);
    expect((await post(null, good)).status).toBe(403);
    expect(await recordCompanyTermsAcceptance({ uid: "u-p", email: PENDING.email }, sha(PENDING.email))).toBe(false);
    expect(await recordCompanyTermsAcceptance({ uid: "u-t", email: TECH.email }, sha(TECH.email))).toBe(false);
    expect(await recordCompanyTermsAcceptance({ uid: "u-s", email: "site@elsewhere.example" }, sha("site@elsewhere.example"))).toBe(false);
    expect(await recordCompanyTermsAcceptance({ uid: "u-x", email: SOUTH.email }, sha(NORTH.email))).toBe(false);
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(false);
    expect((await post(NORTH, good)).status).toBe(200);
    const rec = recordOf(NORTH);
    // The stored acceptance records the versions the prompt showed (here the current ones), checked as still current.
    expect(rec.termsAcceptance).toMatchObject({ accepted_terms: true, terms_version: NO_FACE_BLUR_VERSION, privacy_version: NO_FACE_BLUR_VERSION,
      terms_url: "/terms", privacy_url: "/privacy" });
    expect(Object.keys(rec.termsAcceptance)).not.toContain("extra");
    expect(rec.termsAcceptedByUid).toBe(`uid-${NORTH.email}`);
    expect((await page()).status).toBe(200);
  });

  // D2b: a prompt opened before Privacy 2026-11-13.1 records exactly what it showed; an older or unknown version is refused.
  it("records the versions a prompt opened before the Privacy change showed, and refuses older ones", async () => {
    setTerms(NORTH, undefined, false);
    expect((await post(NORTH, { ...good, privacyVersion: "2026-11-02.1" })).status).toBe(400);
    expect((await post(NORTH, { ...good, termsVersion: "2026-11-12.1" })).status).toBe(400);
    expect(recordOf(NORTH).termsAcceptance).toBeUndefined();
    expect(await post(NORTH, { ...good, termsVersion: "2026-11-12.2", privacyVersion: "2026-11-12.2" })).toMatchObject({ status: 200,
      body: { termsVersion: "2026-11-12.2", privacyVersion: "2026-11-12.2" } });
    expect(recordOf(NORTH).termsAcceptance).toMatchObject({ terms_version: "2026-11-12.2", privacy_version: "2026-11-12.2" });
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(true);
    expect((await page()).status).toBe(200);
  });

  it("syncCompanyTerms copies only a current acceptance, given signed in on the same account", async () => {
    const id = sha(NORTH.email);
    setTerms(NORTH, undefined, false);
    state.docs.set("users/u-north", { termsAcceptance: { ...currentTermsAcceptance(), terms_version: "2026-11-02.1", privacy_version: "2026-11-02.1" } });
    expect(companyMaySeeJobs(await syncCompanyTerms({ uid: "u-north" }, id, recordOf(NORTH) as never) as never)).toBe(false);
    // An account acceptance carried from a site's unsigned intake form is not this company's signed-in act.
    state.docs.set("users/u-north", { termsAcceptance: currentTermsAcceptance(), termsAcceptanceSource: { kind: "site_capture_intake", requestId: "x" } });
    await syncCompanyTerms({ uid: "u-north" }, id, recordOf(NORTH) as never);
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(false);
    // An account acceptance without the server's mark may be the account's own client write (stress test round 2,
    // 2026-11-24: any date, any versions): never copied.
    state.docs.set("users/u-north", { termsAcceptance: { ...currentTermsAcceptance(), accepted_at: "2019-01-01T00:00:00.000Z" },
      acceptedTerms: true, termsAcceptanceSource: { kind: "deployment_company", companyId: id } });
    await syncCompanyTerms({ uid: "u-north" }, id, recordOf(NORTH) as never);
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(false);
    // A mark that names other versions than the acceptance is not the server's for it.
    state.docs.set("users/u-north", { termsAcceptance: currentTermsAcceptance(),
      termsAcceptanceByServer: { ...serverAcceptanceMarker(currentTermsAcceptance(), "workspace_setup"), terms_version: "2026-11-02.1" } });
    await syncCompanyTerms({ uid: "u-north" }, id, recordOf(NORTH) as never);
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(false);
    state.docs.set("users/u-north", { termsAcceptance: currentTermsAcceptance(),
      termsAcceptanceByServer: serverAcceptanceMarker(currentTermsAcceptance(), "workspace_setup") });
    await syncCompanyTerms({ uid: "u-north" }, id, recordOf(NORTH) as never);
    expect(recordOf(NORTH).termsAcceptedByUid).toBe("u-north");
    expect(companyMaySeeJobs(recordOf(NORTH) as never)).toBe(true);
    // A record's acceptance by one user is never copied to another user's account.
    await syncCompanyTerms({ uid: "u-other" }, id, recordOf(NORTH) as never);
    expect(state.docs.get("users/u-other")).toBeUndefined();
  });
});

describe("T4 the automatic path", () => {
  it("leaves out a company that has not accepted; it sees the job after accepting signed in; the site's count stays the number sent", async () => {
    setTerms(SOUTH, undefined, false);
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true, count: 5 });
    expect(state.docs.has(`inboundRequests/${ID}/companySends/system-${sha(SOUTH.email)}`)).toBe(false);
    expect(outbox().some(r => r.to === SOUTH.email)).toBe(false);
    expect((await loadSiteCompanyActivity(ID)).sent?.count).toBe(5);
    expect(await recordCompanyTermsAcceptance({ uid: `uid-${SOUTH.email}`, email: SOUTH.email }, sha(SOUTH.email))).toBe(true);
    expect((await page(SOUTH)).status).toBe(200);
  });
});

/** G3: one predicate for both introduction emails, and a whole cancellation when it fails at dispatch. */
describe("an introduction that may no longer go ahead at dispatch is cancelled as a whole (G3)", () => {
  const north = () => sha(NORTH.email);
  const rows = () => ({ company: outbox().find(r => r.kind === "introduction_made_company" && r.key.endsWith(north())),
    site: outbox().find(r => r.kind === "introduction_made_site" && r.key.endsWith(north())) });

  async function expectCancelled(reason: string) {
    await deliverOutbox({ limit: 50 });
    const { company, site } = rows();
    expect(company).toMatchObject({ status: "cancelled", subject: "", body: "", replyTo: null });
    expect(site).toMatchObject({ status: "cancelled", subject: "", body: "", replyTo: null });
    // Neither side was given the other's details.
    const sentTo = seams.sendEmail.mock.calls.map(([message]) => String(message.to));
    expect(sentTo).not.toContain(NORTH.email);
    // The site may get its other job emails (a company answered); none names the company.
    for (const [message] of seams.sendEmail.mock.calls) {
      // A company's email carries nothing of the site; the site's own emails go to it and name no company.
      const { to, ...rest } = message as Record<string, unknown>;
      if (to !== SITE.email) expectNoSiteIn("an email", JSON.stringify(message));
      expect(JSON.stringify(rest)).not.toMatch(/North Robotics|contact@north|Person North|north\.example/);
    }
    const intro = state.docs.get(`inboundRequests/${ID}/introductions/${north()}`) as Record<string, any>;
    expect(intro).toMatchObject({ cancelReason: reason, siteShared: null, companyShared: null });
    expect(intro.cancelledAtIso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // The billable event is kept and marked void: never counted.
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "void", voidReason: reason });
  }

  it("T4b: an acceptance that goes stale between the press and the dispatch cancels nothing (owner, 2026-12-02); a new press still needs it", async () => {
    await answer(NORTH); await answer(SOUTH); await answer(EAST); await answer(WEST);
    expect(await introduce("A")).toMatchObject({ ok: true });
    // The company's Terms version stops counting after the site pressed: the introduction both sides agreed to goes ahead.
    setTerms(NORTH, { ...currentTermsAcceptance(), terms_version: "2026-11-02.1" });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    await deliverOutbox({ limit: 50 });
    const { company, site } = rows();
    expect(company).toMatchObject({ status: "sent" });
    expect(site).toMatchObject({ status: "sent" });
    const sentTo = seams.sendEmail.mock.calls.map(([message]) => String(message.to));
    expect(sentTo).toContain(NORTH.email);
    const intro = state.docs.get(`inboundRequests/${ID}/introductions/${north()}`) as Record<string, any>;
    expect(intro).not.toHaveProperty("cancelledAtIso");
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "recorded_no_price" });
    // A new press on another company whose Terms stopped counting is still refused, as every press is.
    setTerms(SOUTH, { ...currentTermsAcceptance(), terms_version: "2026-11-02.1" });
    expect(await introduce("B")).toEqual({ ok: false, reason: "company_not_approved" });
    for (const alias of ["C", "D"]) expect(await introduce(alias)).toMatchObject({ ok: true });
    expect((await loadSiteCompanyActivity(ID)).introductions.used).toBe(3);
  });

  it("a company suspended before the dispatch: both emails cancelled", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    state.docs.set(`robotTeamAccess/${north()}`, { ...recordOf(NORTH), status: "declined" });
    await expectCancelled("company_not_approved");
  });

  it("a job withdrawn before the dispatch: both emails cancelled", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    patchJob({ consent_revoked: true });
    await expectCancelled("job_withdrawn");
  });

  it("a job no longer shared (an operator hold) before the dispatch: both emails cancelled", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    patchJob({ operator_listing_hold: { held: true } });
    await expectCancelled("job_not_shared");
  });

});

/** Planner, 20:35Z, H2: one commit point for an introduction, so no sentence either side receives can be false. */
describe("one commit point: the company's email first, then the site's, which then always goes (H2)", () => {
  const north = () => sha(NORTH.email);
  const rows = () => ({ company: outbox().find(r => r.kind === "introduction_made_company" && r.key.endsWith(north())),
    site: outbox().find(r => r.kind === "introduction_made_site" && r.key.endsWith(north())) });
  const order = () => seams.sendEmail.mock.calls.map(([message]) => message.to === NORTH.email ? "company"
    : message.to === SITE.email && /Meet/.test(String(message.subject)) ? "site" : "other").filter(kind => kind !== "other");
  const due = () => { for (const row of outbox()) state.docs.set(`captureOutbox/${row.key}`, { ...state.docs.get(`captureOutbox/${row.key}`) as object, nextAttemptAtMs: 0 }); };
  const transientFor = (to: string) => seams.sendEmail.mockImplementation(async (message: Record<string, unknown>) => message.to === to
    ? { sent: false, provider: "resend", messageId: null, failure: "transient", error: new Error("rate limited") } as never
    : { sent: true, provider: "resend", messageId: "accepted" });
  afterEach(() => { seams.sendEmail.mockImplementation(async () => ({ sent: true, provider: "resend", messageId: "accepted" })); });

  it("holds the site's email until the company's is sent, then sends it in the same pass", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    expect(rows().site).toMatchObject({ status: "held" });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    expect(order()).toEqual(["company", "site"]);
    expect(rows().company).toMatchObject({ status: "sent" });
    expect(rows().site).toMatchObject({ status: "sent" });
  });

  it("a company row that fails transiently keeps the site's row waiting; both go on the retry, the company's first", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    transientFor(NORTH.email);
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    expect(rows().company).toMatchObject({ status: "pending" });
    expect(rows().site).toMatchObject({ status: "held" });
    expect(order()).toEqual(["company"]);
    seams.sendEmail.mockImplementation(async () => ({ sent: true, provider: "resend", messageId: "accepted" }));
    seams.sendEmail.mockClear();
    due();
    await deliverOutbox({ limit: 50 });
    expect(order()).toEqual(["company", "site"]);
    expect(rows().site).toMatchObject({ status: "sent" });
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "recorded_no_price" });
  });

  it.each([
    ["the company is suspended", () => state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...recordOf(NORTH), status: "declined" }), true],
    ["the company's acceptance goes stale", () => setTerms(NORTH, { ...currentTermsAcceptance(), terms_version: "2026-11-02.1" }), true],
    ["the job is withdrawn", () => patchJob({ consent_revoked: true }), false],
    ["the job is held", () => patchJob({ operator_listing_hold: { held: true } }), true],
  ])("once the company's email is sent and then %s: the site's email still goes, the event stands", async (_label, stop, pageShown) => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    // The company's email is sent; the site's then fails once, so it is still owed when the stop happens.
    transientFor(SITE.email);
    await deliverOutbox({ limit: 50 });
    expect(rows().company).toMatchObject({ status: "sent" });
    expect(rows().site).toMatchObject({ status: "pending" });
    stop();
    seams.sendEmail.mockImplementation(async () => ({ sent: true, provider: "resend", messageId: "accepted" }));
    seams.sendEmail.mockClear();
    due();
    await deliverOutbox({ limit: 50 });
    expect(rows().site).toMatchObject({ status: "sent" });
    const meet = seams.sendEmail.mock.calls.find(([message]) => message.to === SITE.email && /Meet/.test(String(message.subject)));
    expect(String(meet?.[0].text)).toContain(NORTH.email);
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "recorded_no_price" });
    const intro = state.docs.get(`inboundRequests/${ID}/introductions/${north()}`) as Record<string, any>;
    expect(intro).not.toHaveProperty("cancelledAtIso");
    if (pageShown) {
      const a = (await loadSiteCompanyActivity(ID)).entries.find(entry => entry.kind === "answered" && entry.alias === "Company A") as Record<string, any>;
      expect(a.company).toMatchObject({ email: NORTH.email });
      expect(a).not.toHaveProperty("introductionCancelled");
    }
  });

  // Planner, 20:55Z, J1: a held row is decided from the facts every pass, never only from the company row's own step.
  async function expectWholeCancellation(reason: string) {
    expect(rows().site).toMatchObject({ status: "cancelled", subject: "", body: "", replyTo: null });
    expect(state.docs.get(`inboundRequests/${ID}/introductions/${north()}`)).toMatchObject({ cancelReason: reason, siteShared: null, companyShared: null });
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "void" });
    expect(order()).not.toContain("site");
    const activity = await loadSiteCompanyActivity(ID);
    const a = activity.entries.find(entry => entry.kind === "answered" && entry.alias === "Company A") as Record<string, any>;
    // Cancelled because Fullshift's own email failed or never went: the site may press Introduce us again (F-03).
    expect(a).toMatchObject({ introductionCancelled: true,
      canIntroduce: reason === "company_email_failed" || reason === "company_email_not_sent" });
    expect(a).not.toHaveProperty("company");
    // The applicant's name and website show with its answer (owner, 2026-11-23); its contact details never before Accept.
    expect(JSON.stringify(activity)).not.toMatch(/contact@north|Person North/);
    expect(activity.introductions.used).toBe(0);
  }

  it("J1: a company row cancelled by another path: the next pass cancels the introduction as a whole", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    const key = `captureOutbox/${rows().company!.key}`;
    state.docs.set(key, { ...state.docs.get(key) as object, status: "cancelled", lastError: "some_other_check" });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    await deliverOutbox({ limit: 50 });
    await expectWholeCancellation("company_email_failed");
  });

  it("J1: a company row missing altogether: the next pass cancels the introduction as a whole", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    state.docs.delete(`captureOutbox/${rows().company!.key}`);
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    await expectWholeCancellation("company_email_missing");
  });

  it("J1: a company row that ages out through the deferral path (its check keeps throwing) cancels the introduction", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    const key = `captureOutbox/${rows().company!.key}`;
    state.docs.set(key, { ...state.docs.get(key) as object, createdAtIso: "2020-01-01T00:00:00.000Z", createdAtMs: 1 });
    // The dispatch check cannot be evaluated: reading the company's record throws (the store briefly unreachable).
    const record = recordOf(NORTH);
    state.docs.set(`robotTeamAccess/${north()}`, { get status(): string { throw new Error("store_unavailable"); } });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    state.docs.set(`robotTeamAccess/${north()}`, record);
    expect(rows().company).toMatchObject({ status: "failed" });
    expect(String(rows().company!.lastError)).toMatch(/delivery_retry_age_exceeded/);
    await expectWholeCancellation("company_email_failed");
  });

  it("J1: a held row past the outbox's maximum age, its company row still unsent, is cancelled the same way", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    const siteKey = `captureOutbox/${rows().site!.key}`, companyKey = `captureOutbox/${rows().company!.key}`;
    state.docs.set(siteKey, { ...state.docs.get(siteKey) as object, createdAtIso: "2020-01-01T00:00:00.000Z" });
    // The company's row is not due (a long backoff), so only the held-row decision can end it.
    state.docs.set(companyKey, { ...state.docs.get(companyKey) as object, nextAttemptAtMs: Date.now() + 60 * 60 * 1000 });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    expect(rows().company).toMatchObject({ status: "cancelled" });
    await expectWholeCancellation("company_email_not_sent");
  });

  it("J1: a held row whose company row may have reached the company (outcome unknown) keeps holding, even when old", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    const siteKey = `captureOutbox/${rows().site!.key}`, companyKey = `captureOutbox/${rows().company!.key}`;
    state.docs.set(siteKey, { ...state.docs.get(siteKey) as object, createdAtIso: "2020-01-01T00:00:00.000Z" });
    state.docs.set(companyKey, { ...state.docs.get(companyKey) as object, status: "unknown", deliveryRetryEnded: "window_closed", nextAttemptAtMs: null });
    await deliverOutbox({ limit: 50 });
    expect(rows().site).toMatchObject({ status: "held" });
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "recorded_no_price" });
  });

  it("J1: a company row marked sent by another path releases the held row on the next pass", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    const key = `captureOutbox/${rows().company!.key}`;
    state.docs.set(key, { ...state.docs.get(key) as object, status: "sent", subject: "", body: "", replyTo: null });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    expect(rows().site).toMatchObject({ status: "sent" });
    expect(order()).toEqual(["site"]);
  });

  it("three dispatchers racing still send each email once, the company's first", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    seams.sendEmail.mockClear();
    await Promise.all([deliverOutbox({ limit: 50 }), deliverOutbox({ limit: 50 }), deliverOutbox({ limit: 50 })]);
    await deliverOutbox({ limit: 50 });
    expect(order()).toEqual(["company", "site"]);
  });

  it("a company email that definitely fails cancels the introduction as a whole; the site's page says so", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    seams.sendEmail.mockImplementation(async (message: Record<string, unknown>) => message.to === NORTH.email
      ? { sent: false, provider: "resend", messageId: null, failure: "permanent", error: new Error("address rejected") } as never
      : { sent: true, provider: "resend", messageId: "accepted" });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    expect(rows().company).toMatchObject({ status: "failed" });
    expect(rows().site).toMatchObject({ status: "cancelled", subject: "", body: "", replyTo: null });
    expect(order()).toEqual(["company"]);
    expect(state.docs.get(`inboundRequests/${ID}/introductions/${north()}`)).toMatchObject({ cancelReason: "company_email_failed" });
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "void" });
    const a = (await loadSiteCompanyActivity(ID)).entries.find(entry => entry.kind === "answered" && entry.alias === "Company A") as Record<string, any>;
    expect(a).toMatchObject({ introductionCancelled: true, canIntroduce: true });
    expect(a).not.toHaveProperty("company");
    // The site presses again once email works: a second attempt with its own emails and event; the void one is kept.
    seams.sendEmail.mockImplementation(async () => ({ sent: true, provider: "resend", messageId: "accepted" }) as never);
    expect(await introduce("A")).toMatchObject({ ok: true });
    seams.sendEmail.mockClear();
    await deliverOutbox({ limit: 50 });
    await deliverOutbox({ limit: 50 });
    expect(order()).toEqual(["company", "site"]);
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}`)).toMatchObject({ status: "void" });
    expect(state.docs.get(`billableEvents/introduction-${ID}-${north()}-a1`))
      .toMatchObject({ status: "recorded_no_price", attempt: 1, madeAtIso: expect.any(String) });
    const after = (await loadSiteCompanyActivity(ID)).entries.find(entry => entry.kind === "answered" && entry.alias === "Company A") as Record<string, any>;
    expect(after.company).toMatchObject({ email: NORTH.email });
    expect(after).not.toHaveProperty("introductionCancelled");
  });
});

describe("G4 outcome questions to a company go only while it is still an approved deployment company", () => {
  it("a stale Terms acceptance does not stop them; a suspension does; the site's questions are unaffected", async () => {
    await answer(NORTH);
    expect(await introduce("A")).toMatchObject({ ok: true });
    const entry = (side: "site" | "company") => ({ kind: JOB_OUTCOME_QUESTION_KIND, requestId: ID,
      idempotencyKey: outcomeQuestionKey(ID, sha(NORTH.email), side, 14) });
    expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(true);
    setTerms(NORTH, undefined, false);
    expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(true);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...recordOf(NORTH), status: "declined" });
    expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(false);
    expect(await outcomeQuestionIsCurrent(entry("site"))).toBe(true);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...recordOf(NORTH), status: "approved", partnerRole: "technology" });
    expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(false);
  });
});

describe("T5 the withdrawal notice goes to every company the job was sent to, whatever its state", () => {
  it("reaches a company that has not accepted and one suspended since; never one the job was not sent to", async () => {
    await sendJobToApprovedCompanies(ID);
    setTerms(NORTH, undefined, false);
    state.docs.set(`robotTeamAccess/${sha(SOUTH.email)}`, { ...recordOf(SOUTH), status: "declined" });
    const planned = await sharedFakeFirestore.runTransaction(async (tx: any) => planWithdrawalCompanyNotices(tx, ID, jobDoc()));
    const to = planned.map(p => String(p.data.to)).sort();
    expect(to).toEqual([NORTH, SOUTH, EAST, WEST, QUIET, MUTED].map(record => record.email).sort());
    expect(String(planned[0].data.body)).toMatch(/^A site has withdrawn a job you were sent on [A-Z][a-z]+ \d{1,2}, \d{4}: [A-Za-z ]+\. It is no longer listed in Find jobs\. If you saved any copy of it, such as its job summary or its video, delete your copy now\.$/);
    const notice = (record: { email: string }) => ({ kind: WITHDRAWAL_COMPANY_KIND, requestId: ID,
      idempotencyKey: withdrawalCompanyKey(ID, sha(record.email)) });
    expect(await withdrawalNoticeIsCurrent(notice(NORTH))).toBe(true);
    expect(await withdrawalNoticeIsCurrent(notice(SOUTH))).toBe(true);
    expect(await withdrawalNoticeIsCurrent(notice(TECH))).toBe(false);
    expect(await withdrawalNoticeIsCurrent(notice(PENDING))).toBe(false);
  });
});

describe("Privacy 2026-12-23.1 asks no approved company to agree again", () => {
  // Owner, 2026-12-22: website analytics and Meta advertising measurement start on in the United States. Nothing a company may
  // do with a job changes, so the pair it accepted before still counts.
  it.each([[RATES_BEFORE_POSTING_TERMS_VERSION, FULLSHIFT_NAME_VERSION], [RATES_BEFORE_POSTING_TERMS_VERSION, US_MEASUREMENT_PRIVACY_VERSION],
    [DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION]])("Terms %s with Privacy %s keeps seeing jobs", (terms, privacy) => {
    expect(companyMaySeeJobs({ status: "approved", partnerRole: "deployment", termsAcceptedByUid: "uid-company",
      termsAcceptance: { ...currentTermsAcceptance(), terms_version: terms, privacy_version: privacy } } as never)).toBe(true);
  });
});

describe("Terms and Privacy 2026-12-23.2 ask no approved company to agree again", () => {
  // Owner, 2026-12-23: the company is legally renamed Fullshift Robotics, Inc. It is the same company, and nothing a company may
  // do with a job changes, so the pair it accepted before still counts.
  it.each([[RATES_BEFORE_POSTING_TERMS_VERSION, US_MEASUREMENT_PRIVACY_VERSION], [REGISTERED_NAME_VERSION, REGISTERED_NAME_VERSION],
    [NO_FACE_BLUR_VERSION, NO_FACE_BLUR_VERSION]])("Terms %s with Privacy %s keeps seeing jobs", (terms, privacy) => {
    expect(companyMaySeeJobs({ status: "approved", partnerRole: "deployment", termsAcceptedByUid: "uid-company",
      termsAcceptance: { ...currentTermsAcceptance(), terms_version: terms, privacy_version: privacy } } as never)).toBe(true);
  });
});

describe("Terms 2027-01-02.1 and Privacy 2027-01-02.1, 2027-01-02.2 and 2026-12-28.1 ask no approved company to agree again", () => {
  // Owner, 2026-12-24: a visit's approximate place, and a notice on the website in place of an email. Nothing a company may do
  // with a job changes, so the pair it accepted before still counts, while they are announced and once they are in force.
  afterEach(() => { vi.useRealTimers(); });
  const IN_FORCE = legalEffectiveAtMs(VISIT_LOCATION_PRIVACY_VERSION);
  it.each([IN_FORCE - 9 * 86_400_000, IN_FORCE - 1, IN_FORCE].flatMap(now => [[REGISTERED_NAME_VERSION, REGISTERED_NAME_VERSION],
    [WEBSITE_NOTICE_TERMS_VERSION, VISIT_LOCATION_PRIVACY_VERSION], [WEBSITE_NOTICE_TERMS_VERSION, POSTED_VIDEO_PRIVACY_VERSION],
    [WEBSITE_NOTICE_TERMS_VERSION, PERSONAL_LINKS_PRIVACY_VERSION],
    [NO_FACE_BLUR_VERSION, NO_FACE_BLUR_VERSION]]
    .map(([terms, privacy]) => [terms, privacy, now] as const)))("Terms %s with Privacy %s keeps seeing jobs at %s", (terms, privacy, now) => {
    vi.useFakeTimers({ toFake: ["Date"], now });
    expect(companyMaySeeJobs({ status: "approved", partnerRole: "deployment", termsAcceptedByUid: "uid-company",
      termsAcceptance: { ...currentTermsAcceptance(), terms_version: terms, privacy_version: privacy } } as never)).toBe(true);
  });
});
