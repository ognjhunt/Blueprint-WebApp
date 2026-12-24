// @vitest-environment node
/** "We picked this object; is it the one the robot should move?": one optional question inside the same
 * job, answered against the exact question, guess and candidate list the Pipeline reported, and read back
 * by the Pipeline (confirm: nothing reruns; another object: the same job reruns; none of these: update). */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer, type Server } from "node:http";
import path from "node:path";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crossRuntimeArtifactDigest, crossRuntimeDigest } from "../utils/crossRuntimeCanonical";
import { buildPipelineSyncSignature } from "../utils/pipelineSyncSecurity";
import { projectTaskStatus } from "../utils/taskStatusProjection";
import { isKnownTaskChoiceQuestion, taskTargetChoiceQuestionSchema, type TaskTargetChoiceQuestion } from "../utils/taskTargetChoiceContract";
import { loadCurrentWebsitePreparationStatus, mergeWebsitePreparationStatus, syncWebsitePreparationStatus,
  type StoredWebsitePreparation, type WebsitePreparationDeps, type WebsitePreparationSelector } from "../utils/websitePreparationStatus";
import { answerTaskTargetChoice, currentPlaceAnswer, predatesPlaceCorrection, currentTaskTargetChoiceAnswer, parseStoredTaskTargetChoice,
  buildTaskTargetChoiceAnswer, commitTaskTargetChoiceAnswer, taskTargetSelection, taskTargetSelectionApplies,
  readTaskTargetChoiceForPipeline, taskTargetChoiceAnswerSchema, type TaskTargetChoiceAnswer,
  type TaskTargetChoiceDeps } from "../utils/websiteTaskTargetChoice";
import { createWebsitePreparationRouter, websitePreparationRawBody } from "../routes/internal-website-preparation";

vi.mock("../../client/src/lib/firebaseAdmin", async original => ({
  ...await original<typeof import("../../client/src/lib/firebaseAdmin")>(), dbAdmin: null, storageAdmin: null }));

const MIRROR = path.resolve(__dirname, "../../contracts/pipeline/website-task-target-choice.v1.schema.json");
const PIPELINE = path.resolve(__dirname, "../../../BlueprintCapturePipeline/docs/schemas/website_task_target_choice.v1.schema.json");
const selector: WebsitePreparationSelector = { request_id: "r1", scene_id: "site-r1", capture_id: "walkthrough-r1",
  completion_marker_generation: "17", producer_delivery_key: `sha256:${"a".repeat(64)}`,
  source_payload_sha256: "b".repeat(64), task_context_digest: `sha256:${"c".repeat(64)}` };
const GUESS = "c0123456789abcdef", OTHER = "cfedcba9876543210";
const question: TaskTargetChoiceQuestion = { kind: "task_target_choice", question_digest: `sha256:${"1".repeat(64)}`,
  target_id: "target-1", semantic_label: "Tote", candidate_set_digest: `sha256:${"2".repeat(64)}`, guessed_candidate_id: GUESS,
  candidates: [{ candidate_id: GUESS, label: "Tote 1: left side, center of the view", reference_time_ms: 4000 },
    { candidate_id: OTHER, label: "Tote 2: right side, center of the view", reference_time_ms: 4000 }] };

type State = "preparing" | "failed_retryable" | "handed_off" | "authority_ended";
const CODES = { preparing: "preparation_in_progress", failed_retryable: "preparation_retryable_failure",
  handed_off: "preparation_handed_off", authority_ended: "preparation_authority_ended" };
function receipt(state: State, withQuestion: TaskTargetChoiceQuestion | null = question) {
  const value = { ...selector, schema_version: "website_preparation_status.v4", state, code: CODES[state],
    attempt_count: 1, revision: 4, correlation_id: crossRuntimeDigest({ selector }), terminal_reason: null, outcome: null,
    question: withQuestion };
  return { ...value, status_digest: crossRuntimeArtifactDigest(value, "status_digest") };
}
function preparation(ledger: unknown) {
  let stored: StoredWebsitePreparation | null = null;
  const deps: WebsitePreparationDeps = {
    async readLedger() { return ledger; }, async verifyCurrent() { return { fingerprint: "source", owner: "owner1" }; },
    async readStored() { return stored; },
    async commit(input, status) { stored = mergeWebsitePreparationStatus(stored, input, status); },
    async pending() { return []; }, async acknowledge() {}, async findEvent() { return null; },
  };
  return deps;
}
function choiceStore(current: TaskTargetChoiceQuestion | null = question) {
  let stored: TaskTargetChoiceAnswer | null = null;
  const deps: TaskTargetChoiceDeps = {
    async verifyCurrent(value) { if (crossRuntimeDigest(value) !== crossRuntimeDigest(selector)) throw Error('source_changed'); },
    async loadQuestion() { return current ? { selector, question: current } : null; },
    async commit(answer) { if (stored?.question_digest !== answer.question_digest || stored.choice.kind === 'none_of_these'
      && crossRuntimeDigest(stored.choice) !== crossRuntimeDigest(answer.choice)) stored = answer; return stored!; },
    async readStored() { return stored; },
  };
  return { deps, get stored() { return stored; }, ask(next: TaskTargetChoiceQuestion | null) { current = next; } };
}

describe("status v4 carries the optional question without holding the job", () => {
  it("reads it in the job's own state and refuses it once authority ended or tampered", async () => {
    for (const state of ["preparing", "failed_retryable", "handed_off"] as const) {
      const deps = preparation(receipt(state));
      await syncWebsitePreparationStatus(selector, deps);
      const current = await loadCurrentWebsitePreparationStatus("r1", "walkthrough-r1", deps);
      expect(current.state).toBe(state);
      expect(current.question?.guessed_candidate_id).toBe(GUESS);
    }
    await expect(syncWebsitePreparationStatus(selector, preparation(receipt("authority_ended")))).rejects.toThrow();
    const tampered = { ...receipt("preparing"), question: { ...question, semantic_label: "Person" } };
    await expect(syncWebsitePreparationStatus(selector, preparation(tampered))).rejects.toThrow();
    const unguessed = { ...question, guessed_candidate_id: "c9999999999999999" };
    expect(taskTargetChoiceQuestionSchema.safeParse(unguessed).success).toBe(false);
  });
});

describe("the site's answer", () => {
  it("confirms the guess or names another object, bound to source, question, guess and candidate list", async () => {
    const store = choiceStore();
    const answer = await answerTaskTargetChoice("r1", "walkthrough-r1",
      { questionDigest: question.question_digest, choice: { kind: "confirm_guess" } },
      store.deps, () => new Date("2026-10-29T12:00:00.000Z"));
    expect(answer).toMatchObject({ ...selector, question_digest: question.question_digest, target_id: "target-1",
      candidate_set_digest: question.candidate_set_digest, guessed_candidate_id: GUESS,
      choice: { kind: "confirm_guess", candidate_id: GUESS } });
    expect(parseStoredTaskTargetChoice(store.stored)).toEqual(answer);
    expect(answer.answer_digest).toBe(crossRuntimeArtifactDigest(answer as unknown as Record<string, unknown>, "answer_digest"));
    // The same answer again is idempotent; a different one is refused, because the Pipeline may already have read it.
    await expect(answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: question.question_digest,
      choice: { kind: "confirm_guess" } }, store.deps)).resolves.toEqual(answer);
    await expect(answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: question.question_digest,
      choice: { kind: "other_candidate", candidate_id: OTHER } }, store.deps)).rejects.toThrow("task_target_choice_already_answered");
    const other = choiceStore();
    expect((await answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: question.question_digest,
      choice: { kind: "other_candidate", candidate_id: OTHER } }, other.deps)).choice).toEqual({ kind: "other_candidate", candidate_id: OTHER });
  });

  it("refuses a stale question, the guess named as another object, an unknown one and an unasked question", async () => {
    const store = choiceStore();
    await expect(answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: `sha256:${"9".repeat(64)}`,
      choice: { kind: "none_of_these" } }, store.deps)).rejects.toThrow("task_target_choice_question_changed");
    for (const candidate_id of [GUESS, "c9999999999999999"])
      await expect(answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: question.question_digest,
        choice: { kind: "other_candidate", candidate_id } }, store.deps)).rejects.toThrow("task_target_choice_candidate_unknown");
    store.ask(null);
    await expect(answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: question.question_digest,
      choice: { kind: "none_of_these" } }, store.deps)).rejects.toThrow("task_target_choice_question_changed");
    expect(store.stored).toBeNull();
    const forged = { ...(await answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: question.question_digest,
      choice: { kind: "none_of_these" } }, choiceStore().deps)), choice: { kind: "confirm_guess", candidate_id: OTHER } };
    expect(parseStoredTaskTargetChoice({ ...forged, answer_digest: crossRuntimeArtifactDigest(forged, "answer_digest") })).toBeNull();
  });

  it("is read back by the Pipeline only for the exact question and source it names", async () => {
    const store = choiceStore();
    const answer = await answerTaskTargetChoice("r1", "walkthrough-r1",
      { questionDigest: question.question_digest, choice: { kind: "none_of_these" } }, store.deps);
    const read = { ...selector, question_digest: question.question_digest };
    expect(await readTaskTargetChoiceForPipeline("walkthrough-r1", read, store.deps)).toEqual(answer);
    store.ask(null);
    expect(await readTaskTargetChoiceForPipeline("walkthrough-r1", read, store.deps)).toEqual(answer);
    store.ask(question);
    expect(await readTaskTargetChoiceForPipeline("walkthrough-r1", { ...read, question_digest: `sha256:${"8".repeat(64)}` }, store.deps)).toBeNull();
    await expect(readTaskTargetChoiceForPipeline("walkthrough-r1", { ...read, completion_marker_generation: "18" }, store.deps)).rejects.toThrow('source_changed');
    await expect(readTaskTargetChoiceForPipeline("walkthrough-other", read, store.deps)).rejects.toThrow();
    const session = { website_task_target_choice: answer, website_preparation: {selector} };
    expect(currentTaskTargetChoiceAnswer(session, { state: "preparing", question })).toBe("none_of_these");
    expect(currentTaskTargetChoiceAnswer(session, { state: "preparing",
      question: { ...question, question_digest: `sha256:${"7".repeat(64)}` } })).toBeNull();
    expect(currentTaskTargetChoiceAnswer(session, { state: "authority_ended", question })).toBeNull();
  });
});

describe("the job page keeps the job moving", () => {
  const base = { briefDrafted: true, briefConfirmed: true, hasStoredCapture: true, stage: null, coversScene: null,
    missingViews: [], supplementWouldFinish: false };
  const preparing = { state: "preparing" as const, correlationId: null, question };
  it("an unanswered question, a confirmation or a correction leaves the job's own status", () => {
    const plain = projectTaskStatus({ ...base, preparationStatus: { state: "preparing", correlationId: null } });
    for (const targetChoiceAnswer of [null, "confirm_guess"] as const)
      expect(projectTaskStatus({ ...base, preparationStatus: preparing, targetChoiceAnswer })).toEqual(plain);
  });
  it('keeps old runs historical while a positive correction has no matching scene intake', () => {
    expect(projectTaskStatus({...base, preparationStatus: preparing, targetChoiceAnswer: 'other_candidate',
      screening: {queued: 0, running: 0, reported: 1, noResult: 0}})).toMatchObject({decision: 'assessing', resultSuperseded: true});
    expect(projectTaskStatus({...base, preparationStatus: preparing, targetChoiceAnswer: 'other_candidate',
      sceneProgression: {state: 'evaluated'}}).resultSuperseded).not.toBe(true);
  });
  it('shows a stopped correction instead of an update that never comes', () => {
    for (const state of ['failed_terminal', 'failed_retryable'] as const) {
      const status = projectTaskStatus({...base, targetChoiceAnswer: 'other_candidate',
        preparationStatus: {state, correlationId: null}, screening: {queued: 0, running: 0, reported: 1, noResult: 0}});
      expect(status).toMatchObject({resultSuperseded: true});
      expect(status.decision).not.toBe('assessing');
      expect(status.headline).not.toMatch(/updating this job/);
    }
  });
  it.each([undefined,
    { queued: 0, running: 0, reported: 1, noResult: 0 },
    { queued: 0, running: 0, reported: 0, noResult: 1 },
    { queued: 0, running: 1, reported: 0, noResult: 0 },
  ])("retires a rejected guessed result even when runs exist (%j), without requiring recording", screening => {
    const status = projectTaskStatus({ ...base, preparationStatus: preparing, targetChoiceAnswer: "none_of_these", screening });
    expect(status.decision).toBe("insufficient_evidence");
    expect(status.resultSuperseded).toBe(true);
    expect(status.operatorAction).toBeNull();
    expect(status.outcome?.actionOwner).toBe("blueprint");
    // Nothing is asked of the site; describing the object is offered, never required, and no person reviews it.
    expect(status.outcome?.nextStep).toBe("Nothing is needed from you. If you like, describe the object in your job description.");
    expect(status.outcome?.title).toBe("None of the suggested objects was right");
    expect(JSON.stringify(status.outcome)).not.toMatch(/must|upload|record|walkthrough|review|the owner/i);
  });
});

describe('negative answer, retained history and a later owner clarification', () => {
  it('commits none→B in the same capture, retains the rejection, and changes no allowance', async () => {
    const records = new Map<string, any>([['captureUploadSessions/walkthrough-r1',
      {website_preparation: {selector}, grant: {id: 'original', expires: 'unchanged', cap: 15}}]]);
    const ref = (key: string): any => ({key, collection: (name: string) => ({doc: (id: string) => ref(`${key}/${name}/${id}`)})});
    const store: any = {collection: (name: string) => ({doc: (id: string) => ref(`${name}/${id}`)}),
      runTransaction: async (fn: any) => fn({get: async (r: any) => ({data: () => records.get(r.key)}),
        set: (r: any, data: any, options: any) => records.set(r.key, options?.mergeFields ? {...records.get(r.key), ...data} : data)})};
    const no = buildTaskTargetChoiceAnswer(selector, question, {kind: 'none_of_these'}, '2026-10-29T12:00:00Z');
    await commitTaskTargetChoiceAnswer(no, store);
    let session = records.get('captureUploadSessions/walkthrough-r1');
    expect(taskTargetSelection(session).rejected).toBe(true);
    // The rejection still applies after the question disappears from Pipeline status.
    expect(currentTaskTargetChoiceAnswer(session, {state: 'preparing'})).toBe('none_of_these');
    expect(projectTaskStatus({briefDrafted: true, briefConfirmed: false, stage: null, coversScene: null,
      missingViews: [], supplementWouldFinish: false, targetChoiceAnswer: currentTaskTargetChoiceAnswer(session, {state: 'preparing'}),
      screening: {queued: 0, running: 0, reported: 1, noResult: 0}})).toMatchObject({resultSuperseded: true, decision: 'insufficient_evidence'});
    const yes = buildTaskTargetChoiceAnswer(selector, question, {kind: 'other_candidate', candidate_id: OTHER}, '2026-10-29T12:01:00Z');
    expect(await commitTaskTargetChoiceAnswer(yes, store)).toEqual(yes);
    expect(await commitTaskTargetChoiceAnswer({...yes, answered_at: 'later'}, store)).toEqual(yes);
    session = records.get('captureUploadSessions/walkthrough-r1');
    expect(records.get(`captureUploadSessions/walkthrough-r1/taskTargetChoiceHistory/${no.answer_digest.slice(7)}`)).toEqual(no);
    expect(session.grant).toEqual({id: 'original', expires: 'unchanged', cap: 15});
    expect(taskTargetSelectionApplies(session, {})).toBe(false);
    const digest = taskTargetSelection(session).correctionsDigest;
    expect(digest).toBe(crossRuntimeDigest({corrections: [{target_id: question.target_id,
      question_digest: question.question_digest, candidate_id: OTHER}]}));
    expect(taskTargetSelectionApplies(session, {request: {task: {task_id: `website-${selector.task_context_digest.slice(7, 27)}`,
      subject: {website_preparation_revision: {corrections_digest: digest}}}}})).toBe(true);
    expect(taskTargetSelectionApplies(session, {request: {task: {task_id: 'website-an-older-task',
      subject: {website_preparation_revision: {corrections_digest: digest}}}}})).toBe(false);
    session.website_preparation.selector = {...selector, task_context_digest: `sha256:${'f'.repeat(64)}`};
    expect(taskTargetSelection(session).correctionsDigest).toBeNull();
  });
});

describe("cross-repo contract", () => {
  it("mirrors the Pipeline schema byte for byte and its examples parse here", () => {
    const mirror = fs.readFileSync(MIRROR);
    // Pinned, so a mirror change is deliberate even where the Pipeline checkout is absent (CI).
    expect(createHash("sha256").update(mirror).digest("hex")).toBe("3c6ff368f1b3bc12825cc76ea1d253f34c22a44f74449a2e6b2f29b3ac307b83");
    if (fs.existsSync(PIPELINE))
      expect(createHash("sha256").update(fs.readFileSync(PIPELINE)).digest("hex"))
        .toBe(createHash("sha256").update(mirror).digest("hex"));
    const [example, ...answers] = JSON.parse(mirror.toString()).examples;
    expect(taskTargetChoiceQuestionSchema.parse(example)).toEqual(example);
    expect(answers.map((row: { choice: { kind: string } }) => row.choice.kind)).toEqual(["other_candidate", "confirm_guess", "none_of_these"]);
    // The Pipeline's RFC 8785 digest is the same digest here.
    for (const item of answers) expect(parseStoredTaskTargetChoice(taskTargetChoiceAnswerSchema.parse(item))).toEqual(item);
  });
});

describe("signed Pipeline read route", () => {
  let server: Server | null = null;
  afterEach(async () => { if (server) await new Promise<void>(resolve => server!.close(() => resolve())); server = null; vi.unstubAllEnvs(); });
  it("returns the bound answer, or pending, only to a signed Pipeline request", async () => {
    vi.stubEnv("PIPELINE_SYNC_TOKEN", "isolated-test-secret");
    const store = choiceStore();
    const app = express(); app.use(websitePreparationRawBody);
    app.use("/api/internal/pipeline", createWebsitePreparationRouter(undefined, store.deps));
    server = createServer(app); await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
    const address = server.address(); if (!address || typeof address === "string") throw Error("missing_port");
    const body = JSON.stringify({ ...selector, question_digest: question.question_digest });
    const post = (signed = true) => {
      const timestamp = new Date().toISOString();
      return fetch(`http://127.0.0.1:${address.port}/api/internal/pipeline/creator-captures/walkthrough-r1/task-target-choice`, {
        method: "POST", body, headers: { "content-type": "application/json", "X-Blueprint-Pipeline-Timestamp": timestamp,
          "X-Blueprint-Pipeline-Signature": signed ? buildPipelineSyncSignature({ secret: "isolated-test-secret", timestamp, body }) : "bad" } });
    };
    const pending = await post();
    expect(pending.status).toBe(404); expect((await pending.json()).code).toBe("website_task_target_choice_pending");
    const answer = await answerTaskTargetChoice("r1", "walkthrough-r1",
      { questionDigest: question.question_digest, choice: { kind: "other_candidate", candidate_id: OTHER } }, store.deps);
    const found = await post();
    expect(found.status).toBe(200); expect(await found.json()).toEqual(answer);
    expect((await post(false)).status).not.toBe(200);
  });
});

// The place question (Pipeline `website_destination_choice.public_place_question`, 2026-11-12), built against the
// Pipeline's working-tree shape: kind, digests, the object label, the sentence (not shown as sent), 2-4 places and
// the picture's reference. Answered like the object question; "none of these" has no meaning for a place.
describe("the place question", () => {
  const HERE = "p0123456789abcdef", THERE = "pfedcba9876543210";
  const place = { kind: "task_destination_choice", question_digest: `sha256:${"3".repeat(64)}`, target_id: "destination.place",
    semantic_label: "Tote", sentence: "We will test moving the tote from here to here.",
    candidate_set_digest: `sha256:${"4".repeat(64)}`, guessed_candidate_id: HERE,
    candidates: [{ candidate_id: HERE, label: "The place your job names", reference_time_ms: 2000 },
      { candidate_id: THERE, label: "The other end of the same surface", reference_time_ms: 2000 }],
    picture: { png_sha256: `sha256:${"5".repeat(64)}`, frame_id: "frame_000123" } } as unknown as TaskTargetChoiceQuestion;
  it("is read on the status beside the object question, which reads exactly as before", async () => {
    const deps = preparation(receipt("preparing", place));
    await syncWebsitePreparationStatus(selector, deps);
    expect((await loadCurrentWebsitePreparationStatus("r1", "walkthrough-r1", deps)).question).toEqual(place);
    const old = preparation(receipt("preparing"));
    await syncWebsitePreparationStatus(selector, old);
    expect((await loadCurrentWebsitePreparationStatus("r1", "walkthrough-r1", old)).question).toEqual(question);
  });
  // Rewritten (review, 2026-11-12): the reader takes exactly the Pipeline schema's place question; an extra key is a
  // place question that misses that shape: still never a failed read, but not shown.
  it("never fails the read for an extra key, or a question kind this release does not know (not shown)", async () => {
    const extra = { ...place, later_key: true, candidates: (place as any).candidates.map((row: object) => ({ ...row, more: 1 })) };
    const deps = preparation(receipt("preparing", extra as never));
    await syncWebsitePreparationStatus(selector, deps);
    const shown = await loadCurrentWebsitePreparationStatus("r1", "walkthrough-r1", deps);
    expect(shown.state).toBe("preparing");
    expect(shown.question).toBeNull();
    const strange = preparation(receipt("preparing", { kind: "brand_new_question", question_digest: `sha256:${"6".repeat(64)}` } as never));
    await syncWebsitePreparationStatus(selector, strange);
    const read = await loadCurrentWebsitePreparationStatus("r1", "walkthrough-r1", strange);
    expect(read.state).toBe("preparing");
    expect(read.question).toBeNull();
    // Rewritten (review, 2026-11-12): a place question that misses its shape is not shown (like an unknown kind).
    expect(isKnownTaskChoiceQuestion({ ...place, guessed_candidate_id: "p9999999999999999" })).toBe(false);
    expect(isKnownTaskChoiceQuestion({ ...place, candidates: [(place as any).candidates[0]] })).toBe(false);
  });
  // Review, 2026-11-12: a malformed place question never blocks the status; the object question stays as strict as before.
  it.each([
    ["five places", { ...place, candidates: [...(place as any).candidates, ...[1, 2, 3].map(i => ({ candidate_id: `p${String(i).repeat(16)}`, label: "y", reference_time_ms: 0 }))] }],
    ["a 201-character sentence", { ...place, sentence: "a".repeat(201) }],
    ["no sentence", (({ sentence: _s, ...rest }: any) => rest)(place)],
    ["an object's id", { ...place, candidates: [(place as any).candidates[0], { ...(place as any).candidates[1], candidate_id: "c0000000000000000" }] }],
    ["a bad picture digest", { ...place, picture: { png_sha256: "sha256:short", frame_id: "f" } }],
    ["no picture", (({ picture: _p, ...rest }: any) => rest)(place)],
    ["an extra key", { ...place, later_key: 1 }],
  ])("syncs the status with a place question that has %s, shows no question and tells staff once", async (_label, malformed) => {
    const alerts = await import("../utils/unknownPipelineCode");
    const noted = vi.spyOn(alerts, "noteUnknownPipelineCodes").mockResolvedValue(undefined);
    try {
      const deps = preparation(receipt("preparing", malformed as never));
      await syncWebsitePreparationStatus(selector, deps);
      const read = await loadCurrentWebsitePreparationStatus("r1", "walkthrough-r1", deps);
      expect(read.state).toBe("preparing");
      expect(read.question).toBeNull();
      expect(noted).toHaveBeenCalledTimes(1);
      expect(noted.mock.calls[0][1]).toContainEqual(["preparation.question.malformed", "task_destination_choice"]);
    } finally { noted.mockRestore(); }
  });
  it("keeps the object question exactly as strict as before", async () => {
    for (const bad of [{ ...question, later: 1 }, { ...question, candidates: [] },
      { ...question, candidates: [question.candidates[0], { ...question.candidates[1], candidate_id: "p0000000000000000" }] }])
      await expect(syncWebsitePreparationStatus(selector, preparation(receipt("preparing", bad as never)))).rejects.toThrow();
  });
  it("confirms the place or picks another; never none of these; the binding digest is the Pipeline's", async () => {
    const confirm = choiceStore(place);
    expect((await answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: place.question_digest,
      choice: { kind: "confirm_guess" } }, confirm.deps)).choice).toEqual({ kind: "confirm_guess", candidate_id: HERE });
    await expect(answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: place.question_digest,
      choice: { kind: "none_of_these" } }, choiceStore(place).deps)).rejects.toThrow("task_target_choice_candidate_unknown");
    const other = choiceStore(place);
    const answer = await answerTaskTargetChoice("r1", "walkthrough-r1", { questionDigest: place.question_digest,
      choice: { kind: "other_candidate", candidate_id: THERE } }, other.deps);
    const session = { website_preparation: { selector }, website_task_target_choice: answer };
    // The Pipeline's `correction_binding_digest`: {corrections: [object fixes], destination_place: {...}}.
    expect(taskTargetSelection(session).correctionsDigest).toBe(crossRuntimeDigest({ corrections: [],
      destination_place: { target_id: "destination.place", question_digest: place.question_digest, candidate_id: THERE } }));
    expect(taskTargetSelection(session).rejected).toBe(false);
    // A confirmed place is no correction at all.
    expect(taskTargetSelection({ website_preparation: { selector }, website_task_target_choice: confirm.stored }).correctionsDigest).toBeNull();
  });
});

// Review, 2026-11-12: a place answer is kept apart from the object's all the way to the page.
describe("a place answer and an object answer", () => {
  const HERE = "p0123456789abcdef", THERE = "pfedcba9876543210";
  const place = { kind: "task_destination_choice", question_digest: `sha256:${"3".repeat(64)}`, target_id: "destination.place",
    semantic_label: "Tote", sentence: "x", candidate_set_digest: `sha256:${"4".repeat(64)}`, guessed_candidate_id: HERE,
    candidates: [{ candidate_id: HERE, label: "a", reference_time_ms: 0 }, { candidate_id: THERE, label: "b", reference_time_ms: 0 }],
    picture: { png_sha256: `sha256:${"5".repeat(64)}`, frame_id: "f" } } as unknown as TaskTargetChoiceQuestion;
  const at = "2026-11-12T10:00:00.000Z";
  const placeOther = buildTaskTargetChoiceAnswer(selector, place, { kind: "other_candidate", candidate_id: THERE }, at);
  const placeConfirm = buildTaskTargetChoiceAnswer(selector, place, { kind: "confirm_guess", candidate_id: HERE }, at);
  const objectOther = buildTaskTargetChoiceAnswer(selector, question, { kind: "other_candidate", candidate_id: OTHER }, "2026-11-12T09:00:00.000Z");
  const session = (...answers: TaskTargetChoiceAnswer[]) => ({ website_preparation: { selector },
    website_task_target_choice: answers.at(-1), website_task_target_choices: Object.fromEntries(answers.map(row => [row.question_digest, row])) });
  const page = { briefDrafted: true, briefConfirmed: true, hasStoredCapture: true, stage: null, coversScene: null, missingViews: [],
    supplementWouldFinish: false, preparationStatus: { state: "preparing" as const, correlationId: null } };
  it.each([["another place", placeOther], ["the place confirmed", placeConfirm]])("%s is never an object correction and changes nothing on the page", (_label, answer) => {
    for (const status of [{ state: "preparing", question: null }, { state: "preparing", question: place }]) {
      expect(currentTaskTargetChoiceAnswer(session(answer) as never, status)).toBeNull();
      expect(currentPlaceAnswer(session(answer) as never, status)).toBe(answer.choice.kind);
    }
    const plain = projectTaskStatus(page as never);
    expect(projectTaskStatus({ ...page, targetChoiceAnswer: currentTaskTargetChoiceAnswer(session(answer) as never, { state: "preparing", question: null }) } as never)).toEqual(plain);
    expect(JSON.stringify(plain)).not.toMatch(/updating this job|resultSuperseded/);
  });
  it("an object answer behaves exactly as before, also beside a place answer", () => {
    expect(currentTaskTargetChoiceAnswer(session(objectOther) as never, { state: "preparing", question: null })).toBe("other_candidate");
    const both = session(objectOther, placeOther);
    expect(currentTaskTargetChoiceAnswer(both as never, { state: "preparing", question: null })).toBe("other_candidate");
    expect(currentTaskTargetChoiceAnswer(both as never, { state: "preparing", question: place })).toBe("other_candidate");
    expect(currentPlaceAnswer(both as never, { state: "preparing", question: null })).toBe("other_candidate");
    const status = projectTaskStatus({ ...page, targetChoiceAnswer: "other_candidate" } as never);
    expect(status).toMatchObject({ headline: "Fullshift is updating this job for the corrected object using your saved video.", resultSuperseded: true });
    // Both bind the preparation as the Pipeline's own digest does.
    expect(taskTargetSelection(both).correctionsDigest).toBe(crossRuntimeDigest({ corrections: [{ target_id: "target-1",
      question_digest: question.question_digest, candidate_id: OTHER }], destination_place: { target_id: "destination.place",
      question_digest: place.question_digest, candidate_id: THERE } }));
  });
  it("a place answer alone keeps the scene made before it", () => {
    expect(taskTargetSelectionApplies(session(placeOther), { request: { task: { task_id: "x" } } })).toBe(true);
  });
});

// Review, 2026-11-12: the caveat is about the displayed results, decided from their own preparation revision.
describe("results prepared before a place correction", () => {
  const HERE = "p0123456789abcdef", THERE = "pfedcba9876543210";
  const place = { kind: "task_destination_choice", question_digest: `sha256:${"3".repeat(64)}`, target_id: "destination.place",
    semantic_label: "Tote", sentence: "x", candidate_set_digest: `sha256:${"4".repeat(64)}`, guessed_candidate_id: HERE,
    candidates: [{ candidate_id: HERE, label: "a", reference_time_ms: 0 }, { candidate_id: THERE, label: "b", reference_time_ms: 0 }],
    picture: { png_sha256: `sha256:${"5".repeat(64)}`, frame_id: "f" } } as unknown as TaskTargetChoiceQuestion;
  const placeOther = buildTaskTargetChoiceAnswer(selector, place, { kind: "other_candidate", candidate_id: THERE }, "2026-11-12T10:00:00.000Z");
  const placeConfirm = buildTaskTargetChoiceAnswer(selector, place, { kind: "confirm_guess", candidate_id: HERE }, "2026-11-12T10:00:00.000Z");
  const objectOther = buildTaskTargetChoiceAnswer(selector, question, { kind: "other_candidate", candidate_id: OTHER }, "2026-11-12T09:00:00.000Z");
  const session = (...answers: TaskTargetChoiceAnswer[]) => ({ website_preparation: { selector },
    website_task_target_choice: answers.at(-1), website_task_target_choices: Object.fromEntries(answers.map(row => [row.question_digest, row])) });
  const intake = (digest: string | null) => ({ request: { task: { subject: digest ? { website_preparation_revision: { corrections_digest: digest } } : {} } } });
  const placeOnly = crossRuntimeDigest({ corrections: [], destination_place: { target_id: "destination.place",
    question_digest: place.question_digest, candidate_id: THERE } });
  const objectOnly = crossRuntimeDigest({ corrections: [{ target_id: "target-1", question_digest: question.question_digest, candidate_id: OTHER }] });
  const combined = crossRuntimeDigest({ corrections: [{ target_id: "target-1", question_digest: question.question_digest, candidate_id: OTHER }],
    destination_place: { target_id: "destination.place", question_digest: place.question_digest, candidate_id: THERE } });
  it("marks results from before the correction, and not results prepared with it", () => {
    expect(predatesPlaceCorrection(session(placeOther), intake(null))).toBe(true);
    expect(predatesPlaceCorrection(session(placeOther), intake(placeOnly))).toBe(false);
  });
  it("follows the results displayed: old ones are marked, their replacement is not", () => {
    const answered = session(placeOther);
    expect([intake(null), intake(placeOnly)].map(row => predatesPlaceCorrection(answered, row))).toEqual([true, false]);
  });
  it("binds an object and a place correction together by the combined digest", () => {
    const both = session(objectOther, placeOther);
    expect(predatesPlaceCorrection(both, intake(objectOnly))).toBe(true);
    expect(predatesPlaceCorrection(both, intake(combined))).toBe(false);
  });
  it("marks nothing when the guess was confirmed or nothing was answered about the place", () => {
    expect(predatesPlaceCorrection(session(placeConfirm), intake(null))).toBe(false);
    expect(predatesPlaceCorrection(session(objectOther), intake(null))).toBe(false);
    expect(predatesPlaceCorrection({ website_preparation: { selector } }, intake(null))).toBe(false);
  });
});
