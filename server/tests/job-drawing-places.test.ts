// @vitest-environment node
/**
 * The drawing the job brief chose reaches every place the job's picture is drawn today (owner, 2026-12-01: "add more
 * drawings for common kinds"), through the data each place already receives: the company's Find jobs cards, its job page
 * and that page's "More from this site" cards, the site's own job page (its status read) and the site's "Your jobs" list.
 * Nothing else about the job is added: one kind from a closed list, and none at all where the brief kept none.
 *
 * The real modules and routes against the fake Firestore and bucket; substituted: the email transport (nothing leaves),
 * the model pass over the site's words (finds nothing) and the brief's model (a scripted writer).
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { sharedUploadBucket } from "./helpers/fake-upload-bucket";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  const { sharedUploadBucket: bucket } = await import("./helpers/fake-upload-bucket");
  return {
    dbAdmin: sharedFakeFirestore,
    storageAdmin: { bucket: () => bucket.bucket },
    authAdmin: { verifyIdToken: async () => { throw new Error("no sign-in here"); } },
    default: { firestore: { FieldValue: {
      serverTimestamp: () => new Date().toISOString(), delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items), increment: (n: number) => n,
    } } },
  };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const originalFetch = globalThis.fetch;
let server: Server | undefined, base = "";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const COMPANY_EMAIL = "contact@north.example.com";
const NORTH_ID = sha(COMPANY_EMAIL);
const SITE_EMAIL = "dana@harborfresh.example.com";
const PLACE = { placeId: "place-dock-street", formattedAddress: "12 Dock Street, Columbus, OH 43215, USA", lat: 39.96118, lng: -82.99879,
  city: "Columbus", state: "Ohio", country: "US" };
const UID = "uid-site-1";

/** A listed job of the one site (one account), with its sentence. */
function seedJob(id: string, sentence: string, approvedAtIso: string) {
  const capture = `walkthrough-${id}`;
  state.docs.set(`inboundRequests/${id}`, { requestId: id, contact: { email: SITE_EMAIL, company: "Harbor Fresh Foods" },
    account_owner_uid: UID, poster_account_verified: true,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", consent_attestation: sharedRecordingGrant(),
      siteName: "Harbor Fresh Foods", siteLocation: "12 Dock Street", siteLocationMetadata: PLACE },
    public_task_listing: sharedJobListing(sentence, approvedAtIso), capture_privacy_screen: passedPrivacyScreen(id) });
  state.docs.set(`siteTaskBriefs/${id}`, { requestId: id, summary: sentence, confirmedAtIso: null });
  state.docs.set(`captureUploadSessions/${capture}`, { company_clip: sharedCompanyClip(capture) });
}
const ROWS = [
  { id: "heaviest_item", label: "Heaviest item", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
  { id: "hours_a_day", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
  { id: "how_often", label: "How often", evidence: "site_answer", answer_key: "perHour" },
];
/** The scripted brief: the drawing named per job, as a model would from each description. */
const DRAWN: Record<string, string> = { "fold-1": "laundry_folding", "weld-1": "welding" };

beforeAll(async () => {
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("PIPELINE_SYNC_TOKEN", "fixture-pipeline-sync-secret");
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("OPENAI_API_KEY", ""); vi.stubEnv("ANTHROPIC_API_KEY", ""); vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.hostname !== "127.0.0.1") throw new Error(`External network forbidden here: ${url.hostname}`);
    return originalFetch(input, init);
  });
  const { default: brief } = await import("../routes/site-task-brief");
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use("/api/site-task-brief", brief);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}, 300_000);
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  (await import("../utils/jobBrief")).resetJobBriefForTests();
  vi.unstubAllEnvs(); vi.unstubAllGlobals();
});
beforeEach(async () => {
  modelPassFindsNothing();
  state.docs.clear();
  sharedUploadBucket.clear();
  state.docs.set(`robotTeamAccess/${NORTH_ID}`, { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-c",
    name: "Person", email: COMPANY_EMAIL, company: "North Robotics", website: "https://north.example.com", status: "approved",
    appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", source: "application" });
  const { resetJobBriefForTests, useJobBriefWriter } = await import("../utils/jobBrief");
  resetJobBriefForTests();
  useJobBriefWriter(async (_input, requestId) => ({ rows: ROWS, title: "A job", drawing: DRAWN[requestId], costUsd: 0.0004 }));
  seedJob("fold-1", "Fold the towels from the dryers into stacks of ten", "2026-11-20T10:00:00.000Z");
  seedJob("weld-1", "Weld the steel brackets onto the frames", "2026-11-21T10:00:00.000Z");
  seedJob("none-1", "Stack cartons onto the pallet", "2026-11-22T10:00:00.000Z");
});

async function statusDrawing(id: string) {
  const { captureUploadUrlFor } = await import("../utils/captureUploadToken");
  const token = captureUploadUrlFor(id, "owner").split("/capture-upload/")[1];
  const response = await fetch(`${base}/api/site-task-brief/${token}/status`);
  expect(response.status).toBe(200);
  return ((await response.json()) as { jobDrawing?: unknown }).jobDrawing;
}

describe("the brief's drawing reaches every place the job's picture is drawn", () => {
  it("is on the company's cards, its job page, More from this site, the site's own page and Your jobs; absent where none was kept", async () => {
    const { ensureJobBrief } = await import("../utils/jobBrief");
    // Two jobs get a brief with a drawing; the third has none yet.
    expect(await ensureJobBrief("fold-1")).toMatchObject({ drawing: "laundry_folding" });
    expect(await ensureJobBrief("weld-1")).toMatchObject({ drawing: "welding" });
    const { resetJobBriefForTests } = await import("../utils/jobBrief");
    resetJobBriefForTests();

    // Find jobs.
    const { listTaskBrowseCards } = await import("../utils/taskBrowse");
    const cards = await listTaskBrowseCards({ siteGroups: { companyId: NORTH_ID } });
    expect(Object.fromEntries(cards.map(card => [card.id, card.drawing ?? null]))).toEqual({ "fold-1": "laundry_folding",
      "weld-1": "welding", "none-1": null });
    expect(cards.find(card => card.id === "none-1")).not.toHaveProperty("drawing");

    // The company's job page and its More from this site cards.
    const { loadCompanyJobPage } = await import("../utils/companyJobPage");
    const page = await loadCompanyJobPage("fold-1", { companyId: NORTH_ID });
    expect(page?.drawing).toBe("laundry_folding");
    expect(Object.fromEntries((page?.moreFromSite?.jobs ?? []).map(card => [card.id, card.drawing ?? null])))
      .toEqual({ "weld-1": "welding", "none-1": null });
    expect(await loadCompanyJobPage("none-1", { companyId: NORTH_ID })).not.toHaveProperty("drawing");

    // The site's own job page.
    expect(await statusDrawing("weld-1")).toBe("welding");
    expect(await statusDrawing("none-1")).toBeUndefined();

    // Your jobs.
    const { posterEmailKey } = await import("../utils/sitePoster");
    const key = posterEmailKey(SITE_EMAIL)!;
    for (const id of ["fold-1", "weld-1", "none-1"]) state.docs.set(`inboundRequests/${id}`, { ...state.docs.get(`inboundRequests/${id}`) as object,
      poster_email_key: key });
    const { listPosterJobs } = await import("../utils/posterJobsList");
    const rows = await listPosterJobs(key, id => `/api/your-jobs/t/thumbnail/${id}`);
    expect(Object.fromEntries(rows.map(row => [row.id, row.drawing ?? null]))).toEqual({ "fold-1": "laundry_folding", "weld-1": "welding",
      "none-1": null });
  });

  it("goes from every place once the site's words change, until a brief is written from the new words", async () => {
    const { ensureJobBrief, resetJobBriefForTests } = await import("../utils/jobBrief");
    await ensureJobBrief("fold-1");
    resetJobBriefForTests();
    state.docs.set("siteTaskBriefs/fold-1", { requestId: "fold-1", summary: "Sort the towels by colour into three bins", confirmedAtIso: null });
    const { listTaskBrowseCards } = await import("../utils/taskBrowse");
    expect((await listTaskBrowseCards()).find(card => card.id === "fold-1")).not.toHaveProperty("drawing");
    expect(await statusDrawing("fold-1")).toBeUndefined();
  });
});
