// @vitest-environment node
/**
 * The account-free status page, past "assessing".
 *
 * The ladder deliberately stopped where the Pipeline gap began, so a site
 * whose scene was being screened by three teams still read "we are preparing
 * it". These pin the two rungs that now follow, and the one moment an account
 * is offered: when there is something behind it to see and nobody owns the
 * site yet.
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createHash } from "node:crypto";
import { RECORDING_CONSENT_VERSION } from "../utils/recordingConsent";
import { buildBrowserDelivery } from "../utils/websiteCaptureDelivery";
import { createServer } from "node:http";
import type { Server } from "node:http";

import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { listedTaskCard } from "./helpers/listedTaskCard";
import { processingFailure } from '../utils/taskPreparationOutcome';

import destinationPicturesRouter from "../routes/website-destination-pictures";
const preparation = vi.hoisted(() => ({ read: vi.fn(async (): Promise<Record<string, unknown>> => ({
  state: "failed_retryable", correlationId: "bp-prep-1234567890abcdef",
})), question: vi.fn(async (): Promise<unknown> => null) }));
vi.mock("../utils/websitePreparationStatus", () => ({ loadCurrentWebsitePreparationStatus: preparation.read,
  loadCurrentTaskTargetChoiceQuestion: preparation.question }));

const storage = vi.hoisted(() => ({
  objects: new Map<string, { generation: string; size: string; crc32c: string; bytes?: Buffer }>(),
  failure: null as Error | null,
  write: vi.fn(() => { throw new Error("Unexpected storage mutation"); }),
}));

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return {
    default: {
      firestore: {
        FieldValue: {
          serverTimestamp: () => "SERVER_TIMESTAMP",
          delete: () => FAKE_FIELD_DELETE,
        },
      },
    },
    dbAdmin: sharedFakeFirestore,
    storageAdmin: { bucket: () => ({ file: (name: string) => ({
      getMetadata: async () => {
        if (storage.failure) throw storage.failure;
        const metadata = storage.objects.get(name);
        if (!metadata) throw Object.assign(new Error("missing"), { code: 404 });
        return [{ name, ...metadata }];
      },
      exists: async () => {
        if (storage.failure) throw storage.failure;
        return [storage.objects.has(name)];
      },
      download: async () => [storage.objects.get(name)?.bytes ?? Buffer.alloc(0)],
      save: storage.write, delete: storage.write,
    }) }) },
  };
});

vi.mock("../logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("../utils/captureOutbox", () => ({
  enqueueOutbox: vi.fn(async () => ({ enqueued: true })),
  deliverOutbox: vi.fn(async () => ({ examined: 0, sent: 0, failed: 0, exhausted: 0 })),
}));

const briefRouter = (await import("../routes/site-task-brief")).default;
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { draftBrief, saveBrief } = await import("../utils/siteTaskBrief");
const { deliverOutbox, enqueueOutbox } = await import("../utils/captureOutbox");

let server: Server;
let baseUrl: string;

const token = () =>
  createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1" });

beforeEach(async () => {
  vi.clearAllMocks();
  storage.objects.clear();
  storage.failure = null;
  sharedFakeFirestoreState.docs.clear();
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
  app.use("/api/website-destination-pictures", destinationPicturesRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

  // A confirmed brief and a covered capture: everything the ladder needs
  // before a run could exist against the scene.
  sharedFakeFirestoreState.docs.set("inboundRequests/req-1", {
    requestId: "req-1",
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteTaskGates: {} },
    contact: { email: "ops@acme.example", firstName: "Dana" },
    site_task_brief_confirmed_at: "2026-09-18T00:00:00.000Z",
    capture_coverage: { covers_scene: true, missing_coverage: [], supplement_would_finish: false },
    // The start form's default: the anonymized card robot teams see.
    public_task_listing: listedTaskCard(),
  });
  await saveBrief({
    ...draftBrief({ requestId: "req-1", summary: "Cartons onto a pallet", captureMode: "self_capture", proposed: [] }),
    confirmedAtIso: "2026-09-18T00:00:00.000Z",
    confirmedBy: "Dana",
  });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

async function status(credential = token()) {
  const response = await fetch(`${baseUrl}/api/site-task-brief/${credential}/status`);
  return { code: response.status, body: await response.json() };
}

describe("GET /api/site-task-brief/:token/status", () => {
  // Rule 2 (review, 2026-11-11): emails come from recorded events, never from a page read. A job whose ending is
  // recorded, read again and again, queues nothing.
  it("queues and sends nothing however often the page reads a job whose ending is recorded", async () => {
    const answers = await import("../utils/siteAnswer");
    const spy = vi.spyOn(answers, "loadSiteAnswer").mockResolvedValue({ schemaVersion: "site_answer.v1", state: "ready", reason: null,
      headline: "Most likely to fit: Universal Robots UR10e.", pick: { name: "UR10e", manufacturer: "Universal Robots" } } as never);
    try {
      const { sealWebsiteJobNoGrantEnding, WEBSITE_JOB_NO_GRANT_ENDING_FIELD } = await import("../utils/websiteJobWindowEnding");
      const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
      sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...record, request: { ...(record.request as object), buyerType: "site_operator" },
        [WEBSITE_JOB_NO_GRANT_ENDING_FIELD]: sealWebsiteJobNoGrantEnding({ request_id: "req-1", waiting_on: "blueprint",
          waiting_since_epoch: 1_700_000_000, ended_at_epoch: 1_700_100_000, recorded_at_iso: "2026-11-11T00:00:00.000Z", notice: "queued" }) });
      const before = structuredClone([...sharedFakeFirestoreState.docs]);
      for (let read = 0; read < 3; read += 1) expect((await status()).body.outlook).toMatchObject({ phase: "no_test", reason: "no_grant" });
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(enqueueOutbox).not.toHaveBeenCalled();
      expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    } finally { spy.mockRestore(); }
  });

  // The four-conditions screen gates nothing for a job filmed after 2026-11-11 (owner decision): its status follows the
  // outlook like any other job's. An older job, without the marker, keeps the screen's own text.
  it.each(["not_now", "needs_conversation"])("follows the outlook, not the screen's %s, for a job carrying the 2026-11-11 marker", async disposition => {
    const { sceneScreenGateEndedMarker } = await import("../utils/sceneScreenGate");
    const answers = await import("../utils/siteAnswer");
    const spy = vi.spyOn(answers, "loadSiteAnswer").mockResolvedValue({ schemaVersion: "site_answer.v1", state: "ready", reason: null } as never);
    try {
      const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
      sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...record, site_task_triage: { disposition } });
      const older = (await status()).body;
      expect(older.status.decision).toBe(disposition === "not_now" ? "not_now" : "call_needed");
      // Rewritten (review, 2026-11-11): the screen's refusal is not a recorded ending, so even an older job is still
      // being worked on until its no-grant wait ends.
      expect(older.outlook).toEqual({ phase: "building", reason: null, sentence: null });
      sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...record, site_task_triage: { disposition },
        scene_screen_gate_ended: sceneScreenGateEndedMarker("req-1", "2026-11-11T12:00:00.000Z") });
      const marked = (await status()).body;
      expect(marked.status.decision).not.toMatch(/^(not_now|call_needed)$/);
      expect(marked.status.headline).not.toMatch(/aren't building|operating details/i);
      expect(marked.outlook).toEqual({ phase: "building", reason: null, sentence: null });
    } finally { spy.mockRestore(); }
  });

  it("closes an owner's run idempotently without confirming the brief or withdrawing the video", async () => {
    const owner = savedRecording("published").token;
    const before = structuredClone(sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!);
    const post = (body: unknown, credential = owner) => fetch(`${baseUrl}/api/site-task-brief/${credential}/run-closure`, {
      method: "POST", headers: { "content-type": "application/json", cookie: "csrf_token=closure-test", "x-csrf-token": "closure-test" }, body: JSON.stringify(body),
    });
    expect((await fetch(`${baseUrl}/api/site-task-brief/${owner}/run-closure`, { method: "POST",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ decision: "conservative_abstention", confirmed: true }) })).status).toBe(403);
    expect((await post({ decision: "conservative_abstention" })).status).toBe(400);
    const first = await post({ decision: "conservative_abstention", confirmed: true });
    expect(first.status).toBe(200);
    const accepted = await first.json();
    expect(accepted).toMatchObject({ accepted: true, closure: { decision: "conservative_abstention", new_execution_authorized: false,
      explicit_resume_required: true, physical_validation: false } });
    expect(await (await post({ decision: "conservative_abstention", confirmed: true })).json()).toEqual(accepted);
    const status = await (await fetch(`${baseUrl}/api/site-task-brief/${owner}/status`)).json();
    expect(status.status).toMatchObject({ decision: "insufficient_evidence", headline: "Run closed with a conservative abstention",
      operatorAction: null, outcome: { actionOwner: "blueprint", basis: "missing_evidence" } });
    const after = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    expect(after.request).toEqual(before.request);
    expect(after.site_task_brief_confirmed_at).toBe(before.site_task_brief_confirmed_at);
    expect(enqueueOutbox).not.toHaveBeenCalled();
    const film = createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "site-req-1", scope: "film" });
    const filmStatus = await (await fetch(`${baseUrl}/api/site-task-brief/${film}/status`)).json();
    expect(JSON.stringify(filmStatus)).not.toMatch(/bp-close-|Run closed with a conservative abstention/);
  });

  it("refuses a film-only closure before changing any run", async () => {
    const film = createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "site-req-1", scope: "film" });
    const response = await fetch(`${baseUrl}/api/site-task-brief/${film}/run-closure`, { method: "POST",
      headers: { "content-type": "application/json", cookie: "csrf_token=closure-test", "x-csrf-token": "closure-test" }, body: JSON.stringify({ decision: "conservative_abstention", confirmed: true }) });
    expect(response.status).toBe(403);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-1")).not.toHaveProperty("website_run_closures");
  });

  /** A read answer for the job, so the outlook is decided past `reading`. */
  const withReadAnswer = async () => vi.spyOn(await import("../utils/siteAnswer"), "loadSiteAnswer")
    .mockResolvedValue({ schemaVersion: "site_answer.v1", state: "ready", reason: null } as never);
  it("PREP-UI-001 shows verified preparation failure through the customer handler", async () => {
    const answer = await withReadAnswer();
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation: { selector: {} } });
    // The shared outlook loader reads the job's own walkthrough capture.
    sharedFakeFirestoreState.docs.set("captureUploadSessions/walkthrough-req-1", { website_preparation: { selector: {} } });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { code, body } = await status();
    expect(code).toBe(200);
    expect(preparation.read).toHaveBeenCalledWith("req-1", "cap-1");
    expect(body.status).toMatchObject({ decision: "processing_failure", stage: null, operatorAction: null });
    expect(body.status.outcome.actionOwner).toBe("blueprint");
    expect(body.status.outcome.reference).toBe("bp-prep-1234567890abcdef");
    // A retryable failure is not an ending: the outlook stays building and says a step failed (review 2026-11-11).
    // Rewritten from the retired `simulationBuilding: false`, which the outlook decision replaced.
    expect(body.outlook).toEqual({ phase: "building", reason: "step_failed",
      sentence: "A step on our side failed. Nothing is needed from you." });
    answer.mockRestore();
    expect(body.status.headline).not.toMatch(/are preparing|results are in/i);
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(enqueueOutbox).not.toHaveBeenCalled();
  });
  // Rewritten (review, 2026-11-12): a capacity_blocked ending has its own card, said as ours (`capacityEnded`).
  it("PREP-UI-004 a capacity ending reaches the site as ours, with its reason and no write", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation: { selector: {} } });
    preparation.read.mockResolvedValueOnce({ state: "failed_terminal", correlationId: "bp-prep-1234567890abcdef",
      terminalReason: "capacity_blocked" } as never);
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { code, body } = await status();
    expect(code).toBe(200);
    expect(body.status).toMatchObject({ decision: "processing_failure", stage: null, operatorAction: null });
    expect(body.status.headline).toBe("We could not prepare your job in time");
    expect(body.status.headline).not.toContain("our team has been told");
    expect(body.status.outcome.reason).toBe("We couldn't finish preparing your job. The problem was on our side, not yours.");
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(enqueueOutbox).not.toHaveBeenCalled();
  });
  it("PREP-UI-005 an upload with no status past the watch bound is not shown as being prepared", async () => {
    const answer = await withReadAnswer();
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation_watch: {
      schema_version: "website_preparation_watch.v1", request_id: "req-1", capture_id: "walkthrough-req-1",
      kind: "awaiting_first_status", state: null, terminal_reason: null, attempt_count: null,
      since_iso: "2026-10-01T00:00:00.000Z", due_at_ms: null, alerted_at_iso: "2026-10-01T02:00:00.000Z" } });
    const { body } = await status();
    expect(preparation.read).not.toHaveBeenCalled();
    expect(body.status.headline).toBe("Your video is saved. Preparing it is taking longer than usual. You don't need to send it again.");
    expect(body.status.headline).not.toContain("our team has been told");
    expect(body.status.headline).not.toContain("We're preparing your job");
    // No status from the Pipeline yet. The outlook decision counts the time before the first status as building
    // (the job window bounds it), while the status line still says it needs review. Rewritten from the retired
    // `simulationBuilding: false`, which the outlook decision replaced.
    expect(body.outlook).toEqual({ phase: "building", reason: null, sentence: null });
    answer.mockRestore();
    const film = createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film" });
    const filmed = await (await fetch(`${baseUrl}/api/site-task-brief/${film}/status`)).json();
    expect(JSON.stringify(filmed)).not.toContain("taking longer");
  });
  it("PREP-UI-006 a scene that stopped after hand-off is read from its intake and said plainly", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation: { selector: {} } });
    sharedFakeFirestoreState.docs.set("taskEvaluationSceneIntakes/scene-1", { website_request_id: "req-1",
      source_session_id: "cap-1", state: "accepted", created_at_iso: "2026-10-10T00:00:00.000Z",
      pipeline_status: { status: "blocked", phase: "policy_canary_blocked", blockers: ["PRIVATE_detail"] } });
    preparation.read.mockResolvedValueOnce({ state: "handed_off", correlationId: "bp-prep-1234567890abcdef" } as never);
    const { body } = await status();
    expect(body.status.decision).toBe("processing_failure");
    expect(body.status.outcome.actionOwner).toBe("blueprint");
    expect(JSON.stringify(body)).not.toContain("PRIVATE_detail");
    // Rewritten (review, 2026-11-11): a failed scene configuration is one attempt the Pipeline retries, not a stop.
    sharedFakeFirestoreState.docs.set("taskEvaluationSceneIntakes/scene-1", { ...sharedFakeFirestoreState.docs.get("taskEvaluationSceneIntakes/scene-1"),
      pipeline_status: { status: "blocked", phase: "scene_configuration_failed", blockers: ["PRIVATE_detail"] } });
    preparation.read.mockResolvedValueOnce({ state: "handed_off", correlationId: "bp-prep-1234567890abcdef" } as never);
    expect((await status()).body.status.decision).not.toBe("processing_failure");
  });
  // Review, 2026-11-12: the optional place question, beside the object question, never in place of the job's status,
  // and only with its picture: the status mints the picture's link, and the link opens through its own guarded route.
  it("PREP-UI-008 shows the place question to the owner with its private picture, and an answer leaves the job's page as it was", async () => {
    vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
    vi.stubEnv("CAPTURE_LIFECYCLE_PIPELINE_BASE_URL", "https://pipeline.invalid");
    vi.stubEnv("CAPTURE_UPLOAD_INTAKE_FORWARD_TOKEN", "isolated-read-token");
    const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("frame")]);
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => String(url).startsWith("https://pipeline.invalid/")
      ? new Response(PNG) : realFetch(url, init)));
    const { createHash } = await import("node:crypto");
    const capture = "walkthrough-req-1";
    const owner = createCaptureUploadToken({ requestId: "req-1", captureId: capture, sceneId: "scene-1" });
    const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, any>;
    // A job whose rights allow derived scenes: only then is the picture offered at all.
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...record, account_owner_uid: "owner1",
      request: { ...record.request, consent_attestation: { granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-09-29T00:00:00.000Z" } } });
    const selector = { request_id: "req-1", scene_id: "site-req-1", capture_id: capture, completion_marker_generation: "17",
      producer_delivery_key: `sha256:${"a".repeat(64)}`, source_payload_sha256: "b".repeat(64),
      task_context_digest: `sha256:${"c".repeat(64)}` };
    const place = { kind: "task_destination_choice", question_digest: `sha256:${"3".repeat(64)}`, target_id: "destination.place",
      semantic_label: "Tote", sentence: "We will test moving the tote from here to here.",
      candidate_set_digest: `sha256:${"4".repeat(64)}`, guessed_candidate_id: "p0123456789abcdef", candidates: [
        { candidate_id: "p0123456789abcdef", label: "The place your job names", reference_time_ms: 2000 },
        { candidate_id: "pfedcba9876543210", label: "Some later label", reference_time_ms: 2000 }],
      picture: { png_sha256: `sha256:${createHash("sha256").update(PNG).digest("hex")}`, frame_id: "frame_1" } };
    sharedFakeFirestoreState.docs.set(`captureUploadSessions/${capture}`, { website_preparation: { selector } });
    const original = preparation.read.getMockImplementation();
    preparation.read.mockImplementation(async () => ({ state: "preparing", correlationId: "bp-prep-1234567890abcdef", question: place }));
    preparation.question.mockImplementation(async () => ({ selector, question: place }));
    const readAnswer = await withReadAnswer();
    try {
      const plain = await status(owner);
      expect(plain.body.status.decision).toBe("assessing");
      expect(plain.body.targetChoice ?? null).toBeNull();
      expect(plain.body.destinationChoice).toMatchObject({ questionDigest: place.question_digest, objectLabel: "Tote",
        guessedCandidateId: "p0123456789abcdef",
        candidates: [{ id: "p0123456789abcdef", place: "named_place" }, { id: "pfedcba9876543210", place: "other" }] });
      expect(JSON.stringify(plain.body.destinationChoice)).not.toMatch(/from here to here|Some later label|The place your job names/);
      const picture = plain.body.destinationChoice.pictureUrl as string;
      expect(picture).toMatch(/^\/api\/website-destination-pictures\/req-1\/walkthrough-req-1\/place\.png\?digest=sha256%3A[a-f0-9]{64}&expires=\d+&signature=[a-f0-9]{64}$/);
      const opened = await realFetch(`${baseUrl}${picture}`);
      expect(opened.status).toBe(200);
      expect(Buffer.from(await opened.arrayBuffer()).equals(PNG)).toBe(true);
      const film = createCaptureUploadToken({ requestId: "req-1", captureId: capture, sceneId: "scene-1", scope: "film" });
      expect((await status(film)).body.destinationChoice ?? null).toBeNull();
      // No picture, no question: it cannot be answered blind, and the job goes on.
      const { picture: _picture, ...blind } = place;
      preparation.read.mockImplementationOnce(async () => ({ state: "preparing", correlationId: "bp-prep-1234567890abcdef", question: blind }));
      expect((await status(owner)).body.destinationChoice ?? null).toBeNull();
      const answer = (body: unknown) => realFetch(`${baseUrl}/api/site-task-brief/${owner}/task-target-choice`, {
        method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json",
          cookie: "csrf_token=choice-test", "x-csrf-token": "choice-test" } });
      expect((await answer({ questionDigest: place.question_digest, choice: { kind: "none_of_these" } })).status).toBe(409);
      const saved = await answer({ questionDigest: place.question_digest, choice: { kind: "other_candidate", candidate_id: "pfedcba9876543210" } });
      expect(saved.status).toBe(200);
      const after = await status(owner);
      expect(after.body.destinationChoice ?? null).toBeNull();
      expect(after.body.destinationAnswered).toBe(true);
      // A place answer changes nothing else the page says: no superseded results, no "updating".
      expect(after.body.status).toEqual(plain.body.status);
      expect(after.body.outlook).toEqual(plain.body.outlook);
      expect(enqueueOutbox).not.toHaveBeenCalled();
    } finally {
      readAnswer.mockRestore();
      preparation.read.mockImplementation(original!);
      preparation.question.mockImplementation(async () => null);
      vi.unstubAllGlobals();
    }
  });
  it.each(['other_candidate', 'confirm_guess'] as const)("PREP-UI-007 retires the rejected guess and permits same-job %s without requiring recording", async recoveryKind => {
    const selector = { request_id: "req-1", scene_id: "site-req-1", capture_id: "cap-1", completion_marker_generation: "17",
      producer_delivery_key: `sha256:${"a".repeat(64)}`, source_payload_sha256: "b".repeat(64),
      task_context_digest: `sha256:${"c".repeat(64)}` };
    const question = { kind: "task_target_choice", question_digest: `sha256:${"1".repeat(64)}`, target_id: "target-1",
      semantic_label: "Tote", candidate_set_digest: `sha256:${"2".repeat(64)}`, guessed_candidate_id: "c0123456789abcdef", candidates: [
        { candidate_id: "c0123456789abcdef", label: "Tote 1: left side, center of the view", reference_time_ms: 4000 },
        { candidate_id: "cfedcba9876543210", label: "Tote 2: right side, center of the view", reference_time_ms: null }] };
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation: { selector } });
    const original = preparation.read.getMockImplementation();
    preparation.read.mockImplementation(async () => ({ state: "preparing", correlationId: "bp-prep-1234567890abcdef", question }));
    preparation.question.mockImplementation(async () => ({ selector, question }));
    const readAnswer = await withReadAnswer();
    try {
      const asked = await status();
      // The job keeps its own status; the question rides alongside it.
      expect(asked.body.status.decision).toBe("assessing");
      // Preparation in progress: the simulation of the site is being built, so the answer screen says "Getting ready".
      expect(asked.body.outlook).toEqual({ phase: "building", reason: null, sentence: null });
      // The outlook is the owner's: a film link gets none.
      expect((await status(createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film" }))).body.outlook).toBeNull();
      expect(asked.body.targetChoice).toEqual({ questionDigest: question.question_digest, semanticLabel: "Tote",
        guessedCandidateId: "c0123456789abcdef", candidates: [
          { id: "c0123456789abcdef", label: "Tote 1: left side, center of the view", referenceTimeMs: 4000 },
          { id: "cfedcba9876543210", label: "Tote 2: right side, center of the view", referenceTimeMs: null }] });
      const film = createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film" });
      expect((await status(film)).body.targetChoice ?? null).toBeNull();
      const answer = (body: unknown, credential = token(), csrf = true) => fetch(`${baseUrl}/api/site-task-brief/${credential}/task-target-choice`, {
        method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json",
          ...(csrf ? { cookie: "csrf_token=choice-test", "x-csrf-token": "choice-test" } : {}) } });
      const none = { questionDigest: question.question_digest, choice: { kind: "none_of_these" } };
      expect((await answer(none, token(), false)).status).toBe(403);
      expect((await answer(none, film)).status).toBe(403);
      expect((await answer({ ...none, questionDigest: `sha256:${"9".repeat(64)}` })).status).toBe(409);
      expect((await answer({ ...none, choice: { kind: "other_candidate", candidate_id: "c0123456789abcdef" } })).status).toBe(409);
      expect(sharedFakeFirestoreState.docs.get("captureUploadSessions/cap-1")!.website_task_target_choice).toBeUndefined();
      const saved = await answer(none);
      expect(saved.status).toBe(200); expect(await saved.json()).toEqual({ ok: true, choice: "none_of_these" });
      expect(sharedFakeFirestoreState.docs.get("captureUploadSessions/cap-1")!.website_task_target_choice).toMatchObject({
        ...selector, question_digest: question.question_digest, candidate_set_digest: question.candidate_set_digest,
        guessed_candidate_id: "c0123456789abcdef", choice: { kind: "none_of_these" } });
      const after = await status();
      expect(after.body.targetChoice).toMatchObject({questionDigest: question.question_digest, rejected: true});
      expect(after.body.status.decision).toBe("insufficient_evidence");
      expect(after.body.status.resultSuperseded).toBe(true);
      expect(after.body.status.operatorAction).toBeNull();
      expect(after.body.status.outcome.actionOwner).toBe('blueprint');
      expect(after.body.status.outcome.nextStep).not.toMatch(/record|walkthrough|upload/i);
      expect(after.body.sceneViewUrl).toBeNull();
      const negative = sharedFakeFirestoreState.docs.get('captureUploadSessions/cap-1')!.website_task_target_choice;
      preparation.read.mockImplementation(async () => ({state: 'awaiting_inputs', question,
        outcome: {category: 'insufficient_evidence', basis: 'missing_evidence', title: 'Evidence limit',
          reason: 'The prior selection was rejected.', scope: 'The retained objects', nextStep: 'Send another walkthrough.',
          actionOwner: 'site', evidence: []}}));
      expect((await answer({...none, choice: recoveryKind === 'confirm_guess'
        ? {kind: 'confirm_guess'} : {kind: 'other_candidate', candidate_id: 'cfedcba9876543210'}})).status).toBe(200);
      const clarified = await status();
      expect(clarified.body.status).toMatchObject({decision: 'assessing', resultSuperseded: true});
      expect(clarified.body.status.operatorAction).toBeNull();
      expect(clarified.body.status.headline).toContain('saved video');
      expect(sharedFakeFirestoreState.docs.get(`captureUploadSessions/cap-1/taskTargetChoiceHistory/${negative.answer_digest.slice(7)}`)).toEqual(negative);
      preparation.read.mockImplementation(async () => ({state: 'awaiting_inputs', question: null, outcome: processingFailure()}));
      expect((await status()).body.status.decision).toBe('processing_failure');
      expect(enqueueOutbox).not.toHaveBeenCalled();
    } finally {
      preparation.read.mockImplementation(original!);
      preparation.question.mockImplementation(async () => null);
      readAnswer.mockRestore();
    }
  });

  it("PREP-UI-002 keeps preparation readback outside film-link scope", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation: { selector: {} } });
    const film = createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film" });
    expect((await fetch(`${baseUrl}/api/site-task-brief/${film}/status`)).status).toBe(200);
    expect(preparation.read).not.toHaveBeenCalled();
  });
  function savedRecording(kind: "stored" | "held" | "published", scope: "owner" | "film" = "owner") {
    const identity = { requestId: "req-1", sceneId: "site-req-1", captureId: "walkthrough-req-1" };
    const objectName = `scenes/${identity.sceneId}/captures/${identity.captureId}/raw/walkthrough.mp4`;
    const video = { object_name: objectName, generation: "17", size_bytes: 5, crc32c: "AAAAAA==" };
    storage.objects.set(objectName, { generation: "17", size: "5", crc32c: "AAAAAA==" });
    const manifest = JSON.stringify({ request_id: identity.requestId, scene_id: identity.sceneId,
      capture_id: identity.captureId, video_uri: objectName,
      capture_rights: { derived_scene_generation_allowed: true, consent_status: "granted", consent_revoked: false } });
    const completed_at_iso = "2026-10-07T00:00:00.000Z";
    const common = { request_id: identity.requestId, scene_id: identity.sceneId,
      capture_id: identity.captureId, completed_at_iso, video };
    sharedFakeFirestoreState.docs.set(`captureUploadSessions/${identity.captureId}`, kind === "stored" ? {
      browser_stored_upload: { ...common, schema_version: "website_browser_stored_upload.v1",
        manifest_json: manifest, manifest_sha256: `sha256:${createHash("sha256").update(manifest).digest("hex")}` },
    } : {
      browser_pending_delivery: { ...common, schema_version: "website_browser_pending.v1", state: kind,
        manifest: { object_name: objectName.replace("walkthrough.mp4", "manifest.json"), generation: "18",
          size_bytes: 20, crc32c: "AAAAAA==", sha256: `sha256:${"a".repeat(64)}` } },
    });
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, capture_coverage: null,
      request: { ...(request.request as Record<string, unknown>), consent_attestation: {
        granted: true, statement_version: RECORDING_CONSENT_VERSION, recorded_at_iso: completed_at_iso,
      } },
    });
    return { token: createCaptureUploadToken({ ...identity, scope }), objectName };
  }

  it("shows a signed Atlas processing stop before brief confirmation, without writes or a film-link disclosure", async () => {
    const saved = savedRecording("published");
    const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    delete record.site_task_brief_confirmed_at;
    const { crossRuntimeArtifactDigest } = await import("../utils/crossRuntimeCanonical");
    const preview = { schema_version: "website_atlas_preview.v1", capture_id: "walkthrough-req-1", revision: 2,
      state: "failed", reason: "atlas_scene_planner_requires_reconciliation", updated_at_epoch: 1793109960,
      bundle: null, splat_available: false, mesh_available: false, claim_ceiling: "development_only",
      scale_status: "unscaled_provider_world_units" };
    record.website_atlas_previews = { "walkthrough-req-1": { ...preview,
      preview_digest: crossRuntimeArtifactDigest(preview, "preview_digest") } };
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const body = await (await fetch(`${baseUrl}/api/site-task-brief/${saved.token}/status`)).json();
    expect(body.status).toMatchObject({decision: "processing_failure", operatorAction: null,
      outcome: {category: "processing_failure", actionOwner: "blueprint"}});
    expect(body.status.outcome.nextStep).toBe("Nothing is needed from you. Your video is saved; you don't need to send it again.");
    const film = createCaptureUploadToken({requestId: "req-1", sceneId: "site-req-1", captureId: "walkthrough-req-1", scope: "film"});
    const filmed = await (await fetch(`${baseUrl}/api/site-task-brief/${film}/status`)).json();
    expect(filmed.status.outcome).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("requires_reconciliation");
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(storage.write).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
  });

  it("publishes only the current source-bound advisory through the owner status handler and suppresses it after withdrawal", async () => {
    const saved = savedRecording("published");
    const requestId = "req-1", captureId = "walkthrough-req-1";
    const session = sharedFakeFirestoreState.docs.get(`captureUploadSessions/${captureId}`)!;
    const pending = session.browser_pending_delivery;
    const bytes = Buffer.from(JSON.stringify({ request_id: requestId, scene_id: "site-req-1", capture_id: captureId,
      video_uri: pending.video.object_name, duration_seconds: 10,
      capture_rights: { derived_scene_generation_allowed: true, consent_status: "granted", consent_revoked: false } }));
    pending.manifest = { ...pending.manifest, size_bytes: bytes.length, sha256: `sha256:${createHash("sha256").update(bytes).digest("hex")}` };
    storage.objects.set(pending.manifest.object_name, { generation: "18", size: String(bytes.length), crc32c: "AAAAAA==", bytes });
    const { buildBrowserDelivery } = await import("../utils/websiteCaptureDelivery");
    const delivery = buildBrowserDelivery({ requestId, sceneId: pending.scene_id, captureId,
      rawPrefix: pending.video.object_name.slice(0, pending.video.object_name.lastIndexOf("/")), video: pending.video,
      manifest: pending.manifest, completedAtIso: pending.completed_at_iso });
    for (const [name, content] of [[`${delivery.record.raw_prefix}/capture_upload_complete.json`, delivery.markerBytes],
      [delivery.objectName, delivery.recordBytes]] as const) storage.objects.set(name, { generation: "19", size: String(content.length), crc32c: "AAAAAA==", bytes: content });
    const { browserPendingDecisionKey } = await import("../utils/websiteBrowserPending");
    const { advisoryContextDigest, advisoryJobId } = await import("../utils/siteAssessmentContext");
    const raw = sharedFakeFirestoreState.docs.get(`inboundRequests/${requestId}`)!;
    const brief = sharedFakeFirestoreState.docs.get(`siteTaskBriefs/${requestId}`) ?? null;
    const sourceKey = browserPendingDecisionKey(pending), context = advisoryContextDigest(raw, brief), jobId = advisoryJobId(requestId, sourceKey, context);
    raw.site_advisory = { job_id: jobId, source_key: sourceKey, context_digest: context, state: "completed" };
    raw.capture_privacy_source_bound_decision = { proceeded: true, eligibility: "approved", capture_id: captureId, producer_source: {kind: "browser_pending", key: sourceKey} };
    const videoRef = `gs://${process.env.BLUEPRINT_CAPTURE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET || "blueprint-8c1ca.appspot.com"}/${pending.video.object_name}#generation=${pending.video.generation}`;
    const packet = { schema_version: "site_assessment.v2", request_id: requestId, sources: [{ source_id: "video:synthetic", kind: "video", canonical_ref: videoRef, sha256: "a".repeat(64),
      content: { evidence: {summary: "Carton movement", observations: [{category: "motion", finding: "A carton moves", basis: "observed", start_seconds: 1, end_seconds: 3, uncertainty: "Hands partly occluded"}], not_observable: ["weight"]} } }],
      raw_model_assessment: { status: "assessment", job: [{text: "PRIVATE fabricated robot success", basis: "observed", evidence: [{source_id: "video:synthetic", at_seconds: 2, selector: {kind: "video_observation", observation_index: 0, field_path: null}}]}],
        objects_motions_conditions_variations: [], operator_success: [], known: [], estimates: [], missing: [], approaches: [], questions: [], next_action: {kind: "measure", action: "PRIVATE dispatch robot", why: {text: "Unknown weight", basis: "unknown", evidence: []}} } };
    sharedFakeFirestoreState.docs.set(`siteAssessmentJobs/${jobId}`, { schema_version: "site_assessment_job.v1", request_id: requestId, source_key: sourceKey, context_digest: context, state: "completed", run_id: "synthetic-advisory-run", packet_sha256: createHash("sha256").update(JSON.stringify(packet)).digest("hex") });
    sharedFakeFirestoreState.docs.set("agentRuns/synthetic-advisory-run", {task_kind: "site_assessment", status: "completed", artifacts: {site_assessment_packet: packet,
      source_admission: {schema_version: "site_assessment_source.v1", request_id: requestId, capture_id: captureId, source_key: sourceKey, context_digest: context, advisory_job_id: jobId,
        video_ref: videoRef, video_sha256: "a".repeat(64), video_bytes: pending.video.size_bytes, manifest: pending.manifest, duration_seconds: 10} } });
    const read = () => fetch(`${baseUrl}/api/site-task-brief/${saved.token}/status`);
    const response = await read(); expect(response.status).toBe(200);
    const body = await response.json(); expect(body.siteAdvisory?.state).toBe("ready");
    expect(body.siteAdvisory.sections).toEqual([]);expect(JSON.stringify(body.siteAdvisory)).not.toContain("A carton moves");
    expect(JSON.stringify(body.siteAdvisory)).not.toMatch(/PRIVATE|gs:\/\/|raw_model_assessment|robot success/);
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { SiteAdvisoryReport } = await import("../../client/src/components/site/SiteAdvisoryReport");
    const html = renderToStaticMarkup(createElement(SiteAdvisoryReport, {advisory: body.siteAdvisory}));
    expect(html).not.toContain("Video at 2 s"); expect(html).not.toContain("Full assessment and evidence");
    expect(html).not.toMatch(/PRIVATE|robot success|gs:\/\//);
    const { loadCurrentSiteAssessmentView } = await import("../utils/siteAssessmentPublic");
    const view = await loadCurrentSiteAssessmentView(requestId, captureId);
    expect(view.customerAdvisory).toEqual(body.siteAdvisory);
    expect(JSON.stringify(view.decisionAssessment)).toContain("A carton moves");
    expect(Object.keys(body.siteAdvisory).sort()).toEqual(["schemaVersion", "state", "correlationId", "sections", "unknowns", "nextAction"].sort());
    const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
    const transact = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
    for (const key of [`inboundRequests/${requestId}`, `siteTaskBriefs/${requestId}`, `captureUploadSessions/${captureId}`,
      `siteAssessmentJobs/${jobId}`, "agentRuns/synthetic-advisory-run"]) {
      const current = structuredClone(sharedFakeFirestoreState.docs.get(key)!);
      const transaction = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementationOnce(callback => {
        sharedFakeFirestoreState.docs.set(key, { ...current, changedDuringRead: true });
        return transact(callback);
      });
      const changed = await loadCurrentSiteAssessmentView(requestId, captureId);
      expect(changed.customerAdvisory?.state, key).toBe("unavailable");
      expect(changed.decisionAssessment?.sections).toEqual([]);
      expect(changed.compatibleDecisionAssessments).toEqual([]);
      transaction.mockRestore(); sharedFakeFirestoreState.docs.set(key, current);
    }
    const wrongOwner = await loadCurrentSiteAssessmentView(requestId, captureId, { expectedOwnerUid: "another-owner" });
    expect(wrongOwner.customerAdvisory?.state).toBe("unavailable");
    expect(wrongOwner.compatibleDecisionAssessments).toEqual([]);
    sharedFakeFirestoreState.docs.get(`inboundRequests/${requestId}`)!.consent_revoked = true;
    const withdrawn = await (await read()).json(); expect(withdrawn.siteAdvisory.state).toBe("authority_ended");
    expect(withdrawn.siteAdvisory.sections).toEqual([]); expect(withdrawn.status.headline).toContain("withdrawn");
    expect((await loadCurrentSiteAssessmentView(requestId, captureId)).compatibleDecisionAssessments).toEqual([]);
  });

  it.each([["stored", true], ["held", true], ["published", true], ["stored", false], ["held", false], ["published", false],
  ] as const)("acknowledges %s browser bytes without a processing marker (simulation on: %s)", async (kind, on) => {
    setSimulationOnForTests(on);
    const saved = savedRecording(kind);
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const response = await fetch(`${baseUrl}/api/site-task-brief/${saved.token}/status`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ captureReceived: true,
      status: { decision: "footage_received", operatorAction: null } });
    expect(body.status.headline).toContain("Your video is saved.");
    expect(body.status.headline).not.toMatch(/are checking|are preparing|film the work area/i);
    expect(storage.write).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
  });

  it.each(["owner", "film"] as const)("keeps %s receipt polling read-only after withdrawal", async (scope) => {
    const saved = savedRecording("stored", scope);
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1");
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, consent_revoked: true });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const response = await fetch(`${baseUrl}/api/site-task-brief/${saved.token}/status`);
    expect(await response.json()).toMatchObject({ captureReceived: true,
      processingHold: { code: "capture_processing_not_authorized" },
      status: { headline: "Permission to use your video was withdrawn. Companies can no longer see your job.", operatorAction: null } });
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(storage.write).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
  });

  it("does not claim active review when a verified published handoff's consent is withdrawn", async () => {
    const saved = savedRecording("stored");
    const session = sharedFakeFirestoreState.docs.get("captureUploadSessions/walkthrough-req-1")!;
    const source = session.browser_stored_upload;
    const bytes = Buffer.from(source.manifest_json);
    const manifest = { object_name: saved.objectName.replace("walkthrough.mp4", "manifest.json"),
      generation: "18", size_bytes: bytes.length, crc32c: "AAAAAA==", sha256: source.manifest_sha256 };
    storage.objects.set(manifest.object_name, { generation: "18", size: String(bytes.length), crc32c: "AAAAAA==", bytes });
    const pending = { ...source, schema_version: "website_browser_pending.v1", state: "published", manifest };
    sharedFakeFirestoreState.docs.set("captureUploadSessions/walkthrough-req-1", { browser_pending_delivery: pending });
    const delivery = buildBrowserDelivery({ requestId: "req-1", sceneId: "site-req-1", captureId: "walkthrough-req-1",
      rawPrefix: saved.objectName.slice(0, saved.objectName.lastIndexOf("/")), video: pending.video,
      manifest, completedAtIso: pending.completed_at_iso });
    for (const [name, content] of [[delivery.objectName, delivery.recordBytes],
      [`${delivery.record.raw_prefix}/capture_upload_complete.json`, delivery.markerBytes]] as const) {
      storage.objects.set(name, { generation: "19", size: String(content.length), crc32c: "AAAAAA==", bytes: content });
    }
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1");
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, consent_revoked: true });
    const response = await fetch(`${baseUrl}/api/site-task-brief/${saved.token}/status`);
    expect(await response.json()).toMatchObject({ captureReceived: true, uploadState: "processing_ready",
      processingHold: { code: "capture_processing_not_authorized" },
      status: { headline: "Permission to use your video was withdrawn. Companies can no longer see your job.", operatorAction: null } });
    expect(storage.write).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
  });

  it.each(["generation", "size", "crc32c", "missing"])("does not claim a saved receipt whose %s differs", async (field) => {
    const saved = savedRecording("stored");
    // A stale marker from an earlier write must not override the receipt's
    // contradictory generation/size/checksum (or vanished video).
    storage.objects.set(saved.objectName.replace("walkthrough.mp4", "capture_upload_complete.json"),
      { generation: "3", size: "2", crc32c: "AAAAAA==" });
    if (field === "missing") storage.objects.delete(saved.objectName);
    else Object.assign(storage.objects.get(saved.objectName)!, { [field]: field === "crc32c" ? "AQAAAA==" : "99" });
    const response = await fetch(`${baseUrl}/api/site-task-brief/${saved.token}/status`);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "task_status_unavailable" });
    expect(storage.write).not.toHaveBeenCalled();
  });

  it("retains the completion-marker fallback for app bundles without a browser walkthrough", async () => {
    storage.objects.set("scenes/scene-1/captures/cap-1/raw/capture_upload_complete.json",
      { generation: "1", size: "2", crc32c: "AAAAAA==" });
    expect((await status()).body).toMatchObject({ captureReceived: true, uploadState: "retained" });
  });

  it("keeps a signed app capture's source when the request also selects a website revision", async () => {
    const childId = `supplement-${"a".repeat(40)}`;
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, active_capture_id: childId });
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: { state: "failed", blocker: "provider_failed" },
    });
    sharedFakeFirestoreState.docs.set(`captureUploadSessions/${childId}`, {
      world_reconstruction: { state: "ready", assets: { launchUrl: "https://viewer.example/website-revision" } },
    });
    storage.objects.set("scenes/scene-1/captures/cap-1/raw/capture_upload_complete.json",
      { generation: "1", size: "2", crc32c: "AAAAAA==" });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { code, body } = await status();
    expect(code).toBe(200);
    expect(body).toMatchObject({ captureReceived: true, uploadState: "retained", sceneViewUrl: null,
      status: { decision: "processing_failure", operatorAction: null } });
    expect(JSON.stringify(body)).not.toContain("website-revision");
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(storage.write).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
  });

  it("follows an explicit website revision while preserving film scope and withdrawal", async () => {
    const childId = `supplement-${"b".repeat(40)}`;
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, active_capture_id: childId });
    sharedFakeFirestoreState.docs.set("captureUploadSessions/walkthrough-req-1", {
      world_reconstruction: { state: "failed", blocker: "provider_failed" },
    });
    sharedFakeFirestoreState.docs.set(`captureUploadSessions/${childId}`, {
      world_reconstruction: { state: "ready", assets: { launchUrl: "https://viewer.example/current-revision" } },
    });
    storage.objects.set(`scenes/site-req-1/captures/${childId}/raw/capture_upload_complete.json`,
      { generation: "2", size: "2", crc32c: "AAAAAA==" });
    const credentials = (scope: "owner" | "film") => createCaptureUploadToken({ requestId: "req-1",
      captureId: "walkthrough-req-1", sceneId: "site-req-1", scope });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    expect((await status(credentials("owner"))).body).toMatchObject({ captureReceived: true, uploadState: "retained",
      sceneViewUrl: "https://viewer.example/current-revision", status: { decision: "assessing" } });
    expect((await status(credentials("film"))).body).toMatchObject({ captureReceived: true,
      sceneViewUrl: null, claimUrl: null });
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);

    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, active_capture_id: childId, consent_revoked: true });
    const withdrawn = structuredClone([...sharedFakeFirestoreState.docs]);
    const { body } = await status(credentials("owner"));
    expect(body.sceneViewUrl).toBeNull();
    expect(body.status.headline).toMatch(/withdrawn/i);
    expect(body.status.operatorAction).toBeNull();
    expect([...sharedFakeFirestoreState.docs]).toEqual(withdrawn);
    expect(storage.write).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
  });

  it("refuses a saved receipt belonging to a different scene", async () => {
    savedRecording("held");
    const wrongSceneToken = createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "wrong-scene" });
    const response = await fetch(`${baseUrl}/api/site-task-brief/${wrongSceneToken}/status`);
    expect(response.status).toBe(503);
    expect(storage.write).not.toHaveBeenCalled();
  });

  it("does not convert a storage outage into instructions to film again", async () => {
    storage.failure = new Error("storage unavailable");
    const { code, body } = await status();
    expect(code).toBe(503);
    expect(body.code).toBe("task_status_unavailable");
    expect(body.captureReceived).toBeUndefined();
    expect(body.status).toBeUndefined();
  });

  it("keeps repeated owner and film status reads free of outbox delivery and writes", async () => {
    sharedFakeFirestoreState.docs.set("captureOutbox/unrelated-pending", {
      requestId: "another-site", state: "pending", attempts: 0,
    });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const filmToken = createCaptureUploadToken({
      requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film",
    });

    expect((await status()).code).toBe(200);
    expect((await status()).code).toBe(200);
    expect((await fetch(`${baseUrl}/api/site-task-brief/${filmToken}/status`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/site-task-brief/invalid-token/status`)).status).toBe(404);

    expect(deliverOutbox).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
  });

  it("does not advance cleanup, restore consent or deliver messages when an existing link is polled after withdrawal", async () => {
    const existingToken = token();
    const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", {
      ...record, consent_revoked: true, future_processing_allowed: false,
      request: { ...(record.request as Record<string, unknown>), consent_attestation: { granted: false } },
      capture_withdrawal: { state: "uploads_stopped_cleanup_pending", deletionConfirmed: false },
      captureWithdrawalPending: true,
    });
    sharedFakeFirestoreState.docs.set("captureOutbox/withdrawal-pending", {
      requestId: "req-1", state: "pending", attempts: 0,
    });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);

    for (let read = 0; read < 3; read++) {
      expect((await fetch(`${baseUrl}/api/site-task-brief/${existingToken}/status`)).status).toBe(200);
    }

    expect(deliverOutbox).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
  });

  it("isolates each site's status on replay and rejects a token changed to another request", async () => {
    sharedFakeFirestoreState.docs.set("inboundRequests/req-2", {
      requestId: "req-2", request: { buyerType: "site_operator", capture_mode: "self_capture" },
      account_owner_uid: "owner-2", site_task_brief_confirmed_at: "2026-09-18T00:00:00.000Z",
    });
    await saveBrief(draftBrief({ requestId: "req-2", summary: "Second site's private task", captureMode: "self_capture", proposed: [] }));
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-2", {
      world_reconstruction: { state: "ready", assets: { launchUrl: "https://viewer.example/second-site" } },
    });
    const ownToken = token();
    const secondToken = createCaptureUploadToken({ requestId: "req-2", captureId: "cap-2", sceneId: "scene-2" });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);

    for (const signedToken of [ownToken, secondToken, ownToken, secondToken]) {
      const response = await fetch(`${baseUrl}/api/site-task-brief/${signedToken}/status`);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.summary).toBe(signedToken === ownToken ? "Cartons onto a pallet" : "Second site's private task");
      expect(body.sceneViewUrl).toBe(signedToken === ownToken ? null : "https://viewer.example/second-site");
    }
    const [encoded, signature] = ownToken.split(".");
    const changedPayload = { ...JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")), requestId: "req-2" };
    const changedToken = `${Buffer.from(JSON.stringify(changedPayload)).toString("base64url")}.${signature}`;
    const rejected = await fetch(`${baseUrl}/api/site-task-brief/${changedToken}/status`);
    expect(rejected.status).toBe(404);
    expect(await rejected.json()).toMatchObject({ code: "capture_token_invalid" });
    const expiredToken = createCaptureUploadToken({ requestId: "req-2", captureId: "cap-2", sceneId: "scene-2", ttlSeconds: -1 });
    expect((await fetch(`${baseUrl}/api/site-task-brief/${expiredToken}/status`)).status).toBe(404);

    expect(deliverOutbox).not.toHaveBeenCalled();
    expect(enqueueOutbox).not.toHaveBeenCalled();
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
  });

  it("reads assessing while nobody has run against the scene, and already offers the claim", async () => {
    const { code, body } = await status();
    expect(code).toBe(200);
    expect(body.status.decision).toBe("assessing");
    expect(body.captureReceived).toBe(false);
    expect(body.claimUrl).toMatch(/\/claim\/.+/);
  });

  it("keeps automatic evaluation in progress without asking the owner to confirm a draft", async () => {
    const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    const { site_task_brief_confirmed_at: _confirmed, ...unconfirmed } = record;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", unconfirmed);

    const { body } = await status();

    expect(body.status.decision).toBe("assessing");
    expect(body.status.headline).not.toMatch(/confirm|film|upload/i);
    expect(body.status.operatorAction).toBeNull();
    // Footage waits for a saved job, so an unclaimed owner link offers the claim from the start.
    expect(body.claimUrl).toMatch(/\/claim\/.+/);
  });

  it("reads screening once a run is queued, and offers the claim link", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: { state: "failed", blocker: "provider_failed" },
    });
    sharedFakeFirestoreState.docs.set("evaluationRuns/run_r1", {
      runId: "run_r1",
      teamId: "team-a",
      sceneId: "req-1",
      state: "requested",
      requestedAtIso: "2026-09-19T00:00:00.000Z",
    });

    const { body } = await status();

    // Fullshift runs no robot software in the simulation (owner, 2026-11-14): an older run record reads as a ready simulation.
    expect(body.status).toMatchObject({ decision: "assessing", headline: "The simulation of your site is ready. Nothing is needed from you." });
    expect(body.status.headline).not.toMatch(/screening|results|evaluation/i);
    expect(body.claimUrl).toMatch(/\/claim\/.+/);
  });

  it("reads results once a run reported without comparing it to other runs", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: { state: "failed", blocker: "provider_failed" },
    });
    sharedFakeFirestoreState.docs.set("evaluationRuns/run_r1", {
      runId: "run_r1",
      teamId: "team-a",
      sceneId: "req-1",
      state: "completed",
      result: { observed: { episodesRun: 50, episodesSucceeded: 41, successRate: 0.82, medianCycleSeconds: 40 } },
    });

    // Unscored observations never imply policy failure. With nothing else in
    // flight the site hears that none can support a recommendation yet.
    const settled = (await status()).body;
    expect(settled.status).toMatchObject({ decision: "assessing", headline: "The simulation of your site is ready. Nothing is needed from you." });
    expect(settled.status.headline).not.toMatch(/passed|failed|without passing|recommendation|scored/i);

    sharedFakeFirestoreState.docs.set("evaluationRuns/run_q1", {
      runId: "run_q1", teamId: "team-b", sceneId: "req-1", state: "requested", requestedAtIso: "2026-09-19T00:00:00.000Z",
    });
    const { body } = await status();

    expect(body.status).toMatchObject({ decision: "assessing", headline: "The simulation of your site is ready. Nothing is needed from you.", operatorAction: null });
  });

  // Sharing is the service (2026-11-12): no status asks the site to publish a job card.
  it("never asks the owner to publish a job card", async () => {
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, public_task_listing: { ...listedTaskCard(), enabled: false } });
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: { state: "ready", assets: { launchUrl: "https://viewer.example/world-1", panoUrl: null } },
    });
    const { body } = await status();
    expect(body.status.decision).not.toBe("not_listed");
    expect(JSON.stringify(body.status)).not.toMatch(/publish its job card|job card is not published/);
  });

  it("offers no claim link once an account owns the site", async () => {
    sharedFakeFirestoreState.docs.set("evaluationRuns/run_r1", {
      runId: "run_r1",
      teamId: "team-a",
      sceneId: "req-1",
      state: "requested",
    });
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", {
      ...(sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>),
      account_owner_uid: "uid-dana",
    });

    const { body } = await status();

    expect(body.status.headline).toBe("The simulation of your site is ready. Nothing is needed from you.");
    expect(body.claimUrl ?? null).toBeNull();
  });

  it("withholds a derived scene preview after recording consent is withdrawn", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: { state: "ready", assets: { launchUrl: "https://viewer.example/withdrawn" } },
    });
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, consent_revoked: true });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { body } = await status();
    expect(body.sceneViewUrl).toBeNull();
    expect(body.status.headline).toMatch(/withdrawn/i);
    expect(body.status.headline).not.toMatch(/preview is ready|preparing|screening|results are in/i);
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(storage.write).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
  });

  // Stress test 2026-11-29 (H-18, G-10; owner-approved): a job posted from its description and withdrawn before it had a
  // video (its withdrawal is recorded as description-only) says only that the job was withdrawn.
  it("says a job withdrawn before it had a video was withdrawn, never that a video's permission was", async () => {
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, consent_revoked: true,
      capture_withdrawal: { descriptionOnly: true, requestedAtIso: "2026-11-29T22:27:15.000Z", requestId: "req-1" } });
    const { code, body } = await status();
    expect(code).toBe(200);
    expect(body.captureReceived).toBe(false);
    expect(body.status).toMatchObject({ headline: "Your job was withdrawn. Companies can no longer see your job.",
      operatorAction: null, withdrawnWithoutVideo: true });
    // The same job withdrawn with no description-only record keeps the video's words.
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, consent_revoked: true });
    expect((await status()).body.status.headline).toBe("Permission to use your video was withdrawn. Companies can no longer see your job.");
  });

  it("projects a persisted safe scene viewer only to the owner link", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: {
        state: "ready",
        assets: { launchUrl: "https://viewer.example/world-1", panoUrl: null },
      },
    });

    const { body } = await status();
    expect(body.sceneViewUrl).toBe("https://viewer.example/world-1");
    expect(body.status.headline).toBe("A preview of your site is ready. We're preparing the simulation.");
    expect(body.claimUrl).toMatch(/\/claim\/.+/);
    expect(body.status.decision).toBe("assessing");

    const filmToken = createCaptureUploadToken({
      requestId: "req-1",
      captureId: "cap-1",
      sceneId: "scene-1",
      scope: "film",
    });
    const filmResponse = await fetch(`${baseUrl}/api/site-task-brief/${filmToken}/status`);
    expect(await filmResponse.json()).toMatchObject({ sceneViewUrl: null, claimUrl: null });

    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, account_owner_uid: "uid-dana" });
    expect((await status()).body.claimUrl).toBeNull();
  });

  it("links the owner, never a film link, to the Pipeline's scene preview in the vendored viewer", async () => {
    vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
    const { crossRuntimeArtifactDigest } = await import("../utils/crossRuntimeCanonical");
    const preview: Record<string, unknown> = { schema_version: "website_scene_preview.v1", capture_id: "cap-1",
      scene_revision: `sha256:${"1".repeat(64)}`, state: "ready", source_kind: "atlas_base_scene", format: "ply_3dgs_sh0",
      coordinate_frame: "right_up_back_y_up", digest: `sha256:${"2".repeat(64)}`, size_bytes: 1024, gaussian_count: 10,
      source_gaussian_count: 2_000_000, start_view: null, claim_ceiling: "development_only", updated_at_epoch: 1_794_000_000 };
    preview.preview_digest = crossRuntimeArtifactDigest(preview, "preview_digest");
    const request = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...request, request: { ...(request.request as Record<string, unknown>),
      consent_attestation: { granted: true, statement_version: RECORDING_CONSENT_VERSION, recorded_at_iso: "2026-09-18T00:00:00.000Z" } } });
    const before = (await status()).body;
    expect(before.sceneViewUrl).toBeNull();
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { scene_preview: preview });

    const { body } = await status();
    const link = new URL(body.sceneViewUrl);
    expect(`${link.origin}${link.pathname}`).toBe("https://tryblueprint.io/splat-viewer/index.html");
    const content = link.searchParams.get("content")!;
    expect(content).toMatch(/^\/api\/website-atlas-preview-views\/req-1\/cap-1\/scene\.ply\?source=scene&expires=\d+&signature=[a-f0-9]{64}$/);
    // A way to look, not a status: the job reads exactly as it did without the preview.
    expect(body.status).toEqual(before.status);

    const filmToken = createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film" });
    expect((await (await fetch(`${baseUrl}/api/site-task-brief/${filmToken}/status`)).json()).sceneViewUrl).toBeNull();

    // Preferred over an older world link, which is still shown when no preview exists.
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { scene_preview: preview,
      world_reconstruction: { state: "ready", assets: { launchUrl: "https://viewer.example/world-1" } } });
    expect((await status()).body.sceneViewUrl).toContain("/splat-viewer/index.html?content=");

    // An entry that does not verify, an unsigned link, or rights that no longer stand show nothing.
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { scene_preview: { ...preview, gaussian_count: 11 } });
    expect((await status()).body.sceneViewUrl).toBeNull();
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { scene_preview: preview });
    vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "");
    expect((await status()).body.sceneViewUrl).toBeNull();
    vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
    const granted = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...granted, consent_revoked: true });
    expect((await status()).body.sceneViewUrl).toBeNull();
  });

  it("does not advertise ongoing preparation after a persisted reconstruction failure", async () => {
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", {
      world_reconstruction: { state: "failed", blocker: "provider_failed",
        failure_reason: "private upstream detail https://private.example/token",
        assets: { launchUrl: "https://viewer.example/stale" } },
    });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { code, body } = await status();
    expect(code).toBe(200);
    expect(body.status.decision).toBe("processing_failure");
    expect(body.status.headline).toBe("We could not finish preparing your job");
    expect(body.status.headline).not.toMatch(/we are preparing|private upstream|private\.example/);
    expect(body.status.operatorAction).toBeNull();
    expect(body.sceneViewUrl).toBeNull();
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(storage.write).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
  });

  it("uses a newer ready record even if old failure details remain", async () => {
    const failed = { state: "failed", blocker: "provider_failed", failure_reason: "private upstream detail" };
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { world_reconstruction: failed });
    expect((await status()).body.status.headline).toBe("We could not finish preparing your job");
    sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { world_reconstruction: {
      ...failed, state: "ready", assets: { launchUrl: "https://viewer.example/current" },
    } });
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { body } = await status();
    expect(body.status.headline).toMatch(/^A preview of your site is ready\./);
    expect(body.status.headline).not.toMatch(/could not finish|private upstream/);
    expect(body.sceneViewUrl).toBe("https://viewer.example/current");
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect(storage.write).not.toHaveBeenCalled();
    expect(deliverOutbox).not.toHaveBeenCalled();
  });

  it("gives the owner the site's answer from the video's estimates, and a film link none", async () => {
    const owner = savedRecording("published").token;
    const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    record.walkthrough_job_estimates = { capture_id: "walkthrough-req-1", job_estimates: { object: "carton",
      object_largest_side_m: 0.4, object_mass_kg_low: 3, object_mass_kg_high: 4, object_surface: "matte", pick_to_place_m: 1,
      pick_height_m: null, place_height_m: null, front_clearance_m: null, other_items_likely: [], cycle_seconds: null, basis: null } };
    record.introduction_request = { requested_at_iso: "2026-11-11T00:00:00.000Z", requested_by: "signed_owner_link" };
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    const { body } = await status(owner);
    expect(body.answer).toMatchObject({ schemaVersion: "site_answer.v1", state: "ready",
      introductionRequestedAtIso: "2026-11-11T00:00:00.000Z" });
    expect(body.answer.pick.verdict).toBe("fits_on_paper");
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
    expect((await status(savedRecording("published", "film").token)).body.answer).toBeNull();
    const current = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    current.request = { ...(current.request as Record<string, unknown>), consent_attestation: { revoked_at_iso: "2026-11-11T00:00:00.000Z" } };
    expect((await status(owner)).body.answer).toBeNull();
  });

  it("answers null rather than failing the status read when the answer cannot be composed", async () => {
    const owner = savedRecording("published").token;
    const record = sharedFakeFirestoreState.docs.get("inboundRequests/req-1")!;
    record.walkthrough_job_estimates = { job_estimates: { pick_to_place_m: 1, object_mass_kg_low: 3 } };
    const answers = await import("../utils/siteAnswer");
    const spy = vi.spyOn(answers, "loadSiteAnswer").mockRejectedValue(new Error("boom"));
    const { code, body } = await status(owner);
    expect(code).toBe(200);
    expect(body.answer).toBeNull();
    expect(body.status).toBeTruthy();
    // The page's answer and the shared outlook loader each read it (rewritten from one read: the status route now uses
    // the same loader as every other caller).
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    expect((await status(owner)).body.answer).toMatchObject({ schemaVersion: "site_answer.v1" });
  });
});

describe("an older job's final ending while simulation is switched off", () => {
  async function read(intake: Record<string, unknown>) {
    setSimulationOnForTests(false);
    const capture = "walkthrough-req-1";
    sharedFakeFirestoreState.docs.set(`captureUploadSessions/${capture}`, { website_preparation: { selector: {} } });
    sharedFakeFirestoreState.docs.set("taskEvaluationSceneIntakes/scene-1", { website_request_id: "req-1",
      source_session_id: capture, created_at_iso: "2026-12-01T00:00:00.000Z", ...intake });
    preparation.read.mockResolvedValue({ state: "handed_off", correlationId: "bp-prep-1234567890abcdef" } as never);
    const body = (await status(createCaptureUploadToken({ requestId: "req-1", captureId: capture, sceneId: "scene-1" }))).body;
    preparation.read.mockReset().mockResolvedValue({ state: "failed_retryable", correlationId: "bp-prep-1234567890abcdef" });
    return body;
  }
  const ended = (kind: string) => ({ state: "accepted", pipeline_status: { status: "blocked", outcome: {
    schema_version: "task_evaluation_scene_intent_outcome.v1", intent_id: "intent-1", intent_digest: `sha256:${"a".repeat(64)}`,
    kind, terminal: true, reason_category: "capability", reason_code: "not_supported", decided_at_epoch: 1,
    outcome_digest: `sha256:${"b".repeat(64)}` } } });

  it.each([["held", ended("held")], ["spending cap", ended("spending_cap_reached")], ["setup repair", ended("setup_repair")],
    ["blocked intake", { state: "blocked", blocker: "stored_request_digest_invalid" }]])(
    "says the job could not be finished, not that it is still being prepared (%s)", async (_name, intake) => {
      const body = await read(intake);
      expect(body.status.headline).toContain("We couldn't finish preparing your job");
      expect(body.outlook).toMatchObject({ phase: "no_test", reason: "not_processed_in_time" });
    });

  it("calls nothing a failure for an intake that the switch itself left unsent", async () => {
    const body = await read({ state: "blocked", blocker: "simulation_switched_off" });
    expect(body.status.headline).toBe("We are preparing your job. Nothing is needed from you.");
    // This fixture's answer is "unsized", so the outlook may end for that; never for the unsent intake.
    expect(body.outlook.reason).not.toBe("not_processed_in_time");
  });
});

describe("task follow-up on the owner link", () => {
  it("offers at most three missing topics and saves an operator target", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const prior = sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>;
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", {
      ...prior,
      request: { ...(prior.request as Record<string, unknown>), taskStatement: "Move cartons to a pallet" },
    });
    await saveBrief({
      ...draftBrief({ requestId: "req-1", summary: "Move cartons to a pallet", captureMode: "self_capture", proposed: [] }),
    });

    const response = await fetch(`${baseUrl}/api/site-task-brief/${token()}/follow-up`);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.questions.length).toBeLessThanOrEqual(3);
    expect(body.questions.map((question: { id: string }) => question.id)).toContain("success_target");
    expect(body.questions.map((question: { id: string }) => question.id)).toContain("item_photos");

    const saved = await fetch(`${baseUrl}/api/site-task-brief/${token()}/follow-up`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionId: "success_target", answer: "At least 40 cartons per hour" }),
    });
    expect(saved.status).toBe(200);
    expect(sharedFakeFirestoreState.docs.get("siteTaskFollowups/req-1")).toMatchObject({
      answers: { success_target: "At least 40 cartons per hour" },
    });
    expect(sharedFakeFirestoreState.docs.get("siteTaskBriefs/req-1")).toMatchObject({
      successCriteria: { successDefinition: "At least 40 cartons per hour" },
    });
  });

  it.each(["item_weight", "item_photos"])("keeps deferred %s answerable on return", async questionId => {
    vi.stubEnv("OPENAI_API_KEY", "");
    sharedFakeFirestoreState.docs.set("siteTaskFollowups/req-1", {questionIds:[questionId],answers:{}});
    expect((await fetch(`${baseUrl}/api/site-task-brief/${token()}/follow-up`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({questionId,answer:"",defer:true})})).status).toBe(200);
    const response=await fetch(`${baseUrl}/api/site-task-brief/${token()}/follow-up`);
    expect((await response.json()).questions).toEqual(expect.arrayContaining([expect.objectContaining({id:questionId})]));
  });

  // The status card says the simulation is ready from the same stored fact as the job page's outlook and a company's
  // "Download the simulation": the job's simulation package delivered to the website (`storedCompanySimulation`). A room
  // package (the job's object not in it) counts, while a newer build of the scene is still under way.
  describe("once the job's simulation package is delivered", () => {
    async function deliveredPackage(capture: string) {
      const { crossRuntimeArtifactDigest } = await import("../utils/crossRuntimeCanonical");
      const value = { schema_version: "website_company_simulation.v1", capture_id: capture,
        simulation_revision: `sha256:${"4".repeat(64)}`, state: "ready", format: "zip_usd_scene_object_success_rule",
        content_type: "application/zip", digest: `sha256:${"5".repeat(64)}`, size_bytes: 1234,
        files: ["README.txt", "scene.usda", "scene/room.usdz", "scene/room_collision.usdz", "success_rule.json"],
        permission_basis: "site_sharing_statement", statement_version: "2026-11-12.v4", updated_at_epoch: 1_794_000_000 };
      return { ...value, simulation_digest: crossRuntimeArtifactDigest(value, "simulation_digest") };
    }
    async function statusWithScene(intake: Record<string, unknown>, delivered: boolean) {
      sharedFakeFirestoreState.docs.set("captureUploadSessions/cap-1", { website_preparation: { selector: {} },
        ...(delivered ? { company_simulation: await deliveredPackage("cap-1") } : {}) });
      sharedFakeFirestoreState.docs.set("taskEvaluationSceneIntakes/scene-1", { website_request_id: "req-1",
        source_session_id: "cap-1", created_at_iso: "2026-10-10T00:00:00.000Z", ...intake });
      preparation.read.mockResolvedValueOnce({ state: "handed_off", correlationId: "bp-prep-1234567890abcdef" } as never);
      return (await status()).body.status;
    }
    const READY = "The simulation of your site is ready. Nothing is needed from you.";

    it("says ready while the scene with the job's object is still being built", async () => {
      expect(await statusWithScene({ state: "accepted" }, true)).toMatchObject({ decision: "assessing", headline: READY, operatorAction: null });
    });

    it("says ready while the scene build waits on our side", async () => {
      expect(await statusWithScene({ state: "accepted", pipeline_status: { status: "needs_input" } }, true))
        .toMatchObject({ decision: "assessing", headline: READY, operatorAction: null });
    });

    it("still says the simulation is being prepared while no package is delivered", async () => {
      expect((await statusWithScene({ state: "accepted" }, false)).headline).not.toMatch(/ready/i);
      expect((await statusWithScene({ state: "accepted", pipeline_status: { status: "needs_input" } }, false)).headline)
        .toBe("We're preparing the simulation of your site. Nothing is needed from you.");
    });

    it("keeps a scene that stopped saying so", async () => {
      const stopped = await statusWithScene({ state: "accepted",
        pipeline_status: { status: "blocked", phase: "policy_canary_blocked", blockers: [] } }, true);
      expect(stopped.decision).toBe("processing_failure");
      expect(stopped.headline).not.toBe(READY);
    });
  });

  it("does not expose questions or accept answers from a film-only link", async () => {
    const filmToken = createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope: "film" });
    const read = await fetch(`${baseUrl}/api/site-task-brief/${filmToken}/follow-up`);
    const write = await fetch(`${baseUrl}/api/site-task-brief/${filmToken}/follow-up`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionId: "item_weight", answer: "10 kg" }),
    });
    expect(read.status).toBe(403);
    expect(write.status).toBe(403);
  });
});
