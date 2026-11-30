// @vitest-environment node
/**
 * A job posted from its description (statement 2026-11-29.v7) reaches companies only behind a proven poster and a
 * sentence that passes the hold, whether it is listed by the described-job rule or, once a video is added, by the video
 * rule (owner, 2026-11-29, stress test lane D: adding a video skipped both). An older film-first job keeps today's rule.
 * OFFLINE: the real routes and modules against the fake Firestore; sign-in and email are fakes.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { crossRuntimeArtifactDigest } from "../utils/crossRuntimeCanonical";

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
  savedWalkthrough: vi.fn(async () => ({ received: true, uploadState: "processing_ready" })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
const { posterEmailKey } = await import("../utils/sitePoster");

const ID = "req-v7-video";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-29T10:00:00.000Z";
const SITE_EMAIL = "owner@v7-video-plant.example.test";
const SENTENCE = "Pick up the sealed carton from the end of the conveyor and place it on the cart.";
const V6_GRANT = { granted: true, statement_version: "2026-11-23.v6", recorded_at_iso: AT, recorded_by: "signed_owner_link" };
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** A job posted from its description (v7) that has since agreed to the recording statement and added a video. */
function v7JobWithVideo(extra: Record<string, unknown> = {}) {
  return {
    requestId: ID, contact: { email: `encrypted:${SITE_EMAIL}` }, contactEmail: SITE_EMAIL,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteLocation: "encrypted:Austin, Texas",
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: "2026-11-29.v7", recorded_at_iso: AT }, consent_attestation: V6_GRANT },
    public_task_listing: buildJobSharedListing({ taskStatement: SENTENCE, atIso: AT, descriptionStatementVersion: "2026-11-29.v7" }),
    poster_email_key: posterEmailKey(SITE_EMAIL), capture_owner_uid: "site-job-v7-video", simulation_on_request: true, ...extra,
  };
}
/** An older film-first job: posted with its video under the recording statement, never under v7. */
function filmFirstJob(extra: Record<string, unknown> = {}) {
  const job = v7JobWithVideo(extra);
  return { ...job, request: { ...job.request, description_authority: { granted: true, statement_version: "2026-11-23.v6", recorded_at_iso: AT } },
    public_task_listing: buildJobSharedListing({ taskStatement: SENTENCE, atIso: AT, recordingStatementVersion: "2026-11-23.v6" }) };
}
const proven = () => ({ poster_email_proof: { key: posterEmailKey(SITE_EMAIL), proven_at_iso: AT } });
function storeCompanyClip() {
  const clip: Record<string, unknown> = { schema_version: "website_company_clip.v1", capture_id: CAPTURE, clip_revision: `sha256:${"3".repeat(64)}`,
    state: "ready", format: "mp4_h264_faststart_video_only", content_type: "video/mp4", digest: `sha256:${"4".repeat(64)}`, size_bytes: 10,
    width: 1280, height: 720, fps: 30, duration_seconds: 4, has_audio: false, permission_basis: "site_sharing_statement",
    statement_version: "2026-11-23.v6", updated_at_epoch: 1_794_000_000 };
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: { ...clip, clip_digest: crossRuntimeArtifactDigest(clip, "clip_digest") } });
}
const company = (tag: string) => ({ partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-${tag}`,
  name: `Person ${tag}`, email: `contact@${tag}.example.test`, company: `${tag} Robotics`, website: `https://${tag}.example.test`,
  status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" });
const NORTH = company("north-v7");
const SOUTH = company("south-v7");
const sends = () => [...state.docs.entries()].filter(([key, value]) => key.startsWith("captureOutbox/")
  && (value as Record<string, unknown>).kind === "robot_team_new_task");

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
function asCompany(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
async function companyReads() {
  const page = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: asCompany(NORTH) });
  const list = await realFetch(`${base}/api/site-worlds/tasks`, { headers: asCompany(NORTH) });
  return { page: page.status, listed: ((await list.json()) as { items?: Array<{ id: string }> }).items?.some(item => item.id === ID) ?? false };
}
const brief = (summary: string) => state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary, confirmedAtIso: AT });

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  brief(SENTENCE);
  for (const record of [NORTH, SOUTH]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  storeCompanyClip();
  const app = express();
  app.use(express.json());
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

describe("a v7 job with a video: the poster is proven first", () => {
  it("is not listed while its poster is not proven: no send, and a company opening it gets nothing", async () => {
    state.docs.set(`inboundRequests/${ID}`, v7JobWithVideo());
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "poster_not_proven" });
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "not_listed" });
    expect(sends()).toEqual([]);
    expect(await companyReads()).toEqual({ page: 404, listed: false });
  });

  it("proven after the video: listed as a video job, and sent to each company exactly once", async () => {
    state.docs.set(`inboundRequests/${ID}`, v7JobWithVideo());
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "not_listed" });
    state.docs.set(`inboundRequests/${ID}`, v7JobWithVideo(proven()));
    const access = (await loadCompanyJobAccess(ID)).access;
    expect(access).toMatchObject({ listed: true, evaluationAvailable: false, reason: "simulation_not_ready" });
    expect("described" in access && access.described).toBeFalsy();
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true, count: 2 });
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "already_sent" });
    expect(sends().map(([, value]) => (value as Record<string, unknown>).to).sort()).toEqual([NORTH.email, SOUTH.email]);
    expect(await companyReads()).toEqual({ page: 200, listed: true });
  });
});

describe("a v7 job with a video: a held sentence stays held until the site rewords it", () => {
  it.each([
    ["a phone number", `${SENTENCE} Call 512-555-0199 with questions.`],
    ["an email address", `${SENTENCE} Questions to ops@v7-video-plant.example.test please.`],
    ["a link", `${SENTENCE} See www.v7-video-plant.example.test/jobs for the layout.`],
    ["a street address", `${SENTENCE} We are at 1200 Main Street.`],
  ])("%s: not listed, nothing sent, nothing for a company to open", async (_name, sentence) => {
    state.docs.set(`inboundRequests/${ID}`, v7JobWithVideo(proven()));
    brief(sentence);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "not_listed" });
    expect(await companyReads()).toEqual({ page: 404, listed: false });
    // Reworded: listed as a video job.
    brief(SENTENCE);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "simulation_not_ready" });
  });
});

describe("an older film-first job (never v7) keeps today's rule", () => {
  it("listed by the video rule with no poster proof, its words read through the screening as before", async () => {
    state.docs.set(`inboundRequests/${ID}`, filmFirstJob());
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "simulation_not_ready" });
    brief(`${SENTENCE} Call 512-555-0199 with questions.`);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "simulation_not_ready" });
  });
});
