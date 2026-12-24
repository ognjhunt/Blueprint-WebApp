// @vitest-environment node
/**
 * The job's outlook, written from the rule (review, 2026-11-11), not from the decision's own table:
 * - every recorded ending gives its phase and reason;
 * - anything else (states never seen, nulls in every field, reads that failed) is `building` or `testing`, never an
 *   answer: no paper check, no button, no email.
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import { describe, expect, it } from "vitest";
import { LIVE_RUN_GRACE_SECONDS, jobOutlook, outlookHasAnswer, recordedEndingOf, type JobOutlookInput } from "../utils/jobOutlook";
import { OUTLOOK_HOLDS } from "../../client/src/lib/jobOutlook";
import { projectSimulationProof, type SimulationProof } from "../../client/src/lib/simulationProof";
import { preparingEvaluation, winnerEvaluation } from "../../client/tests/fixtures/siteAnswer";

const READY = { state: "ready" as const, unsized: false, reason: null };
const OTHER = { state: "cannot_assess" as const, unsized: false, reason: "Your job looks like another kind." };
const UNSIZED = { state: "cannot_assess" as const, unsized: true, reason: "The video did not show the job clearly enough for us to size it." };
const base = (patch: Partial<JobOutlookInput> = {}): JobOutlookInput => ({
  consentRevoked: false, closedByOwner: false, answer: READY, windowEnded: false, noGrantEnded: false,
  preparation: null, scene: null, proof: null, ...patch });
const proofOf = (changes: Record<string, unknown>): SimulationProof =>
  projectSimulationProof({ evaluation: [{ ...winnerEvaluation, ...changes }] as never, pick: null });
const WORKING = new Set(["building", "simulation_ready"]);

/** The recorded endings, the complete list, each with the phase and reason it must give. */
const ENDINGS: Array<[string, Partial<JobOutlookInput>, string, string]> = [
  ["recording permission withdrawn", { consentRevoked: true }, "ended_by_site", "permission_withdrawn"],
  ["run closed by the owner", { closedByOwner: true }, "ended_by_site", "closed_by_owner"],
  ["job window ended", { windowEnded: true }, "no_test", "window_expired"],
  ["no grant by the end of the wait", { noGrantEnded: true }, "no_test", "no_grant"],
  ["preparation failed_terminal", { preparation: { state: "failed_terminal", geometryOnlyEnd: false } }, "no_test", "preparation_failed"],
  ["preparation authority_ended, the window's ending recorded", { preparation: { state: "authority_ended", geometryOnlyEnd: false }, windowEnded: true }, "no_test", "authority_ended"],
  ["preparation authority_ended, no reason known", { preparation: { state: "authority_ended", geometryOnlyEnd: false } }, "no_test", "job_ended"],
  ["a run the window's end stopped (its own record says so)", { runStoppedByWindow: true, proof: proofOf({ state: "blocked", outcome: null, screening: { candidates: [] } }) }, "no_test", "window_ended_during_test"],
  ["the Atlas preview stopped at the spending cap", { answer: null, preparation: null, atlasSpendingCapReached: true }, "no_test", "spending_cap_reached"],
  ["the scene build stopped at the spending cap", { scene: { state: "ended", endingKind: "spending_cap_reached" } }, "no_test", "spending_cap_reached"],
  ["scene outcome final: held", { preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state: "held" } }, "no_test", "scene_held"],
  ["scene outcome final: ended", { preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state: "ended" } }, "no_test", "scene_stopped"],
  ...["failed", "blocked", "cancelled", "closed", "forward_terminal_blocked", "control_plane_terminal_blocked"].map(state =>
    [`evaluation terminal: ${state}`, { proof: proofOf({ state, outcome: null, screening: { candidates: [] } }) }, "no_test", "run_ended"] as [string, Partial<JobOutlookInput>, string, string]),
  ...["held_capability", "held_setup", "held_budget", "held_scene_check"].map(outcome =>
    [`evaluation held: ${outcome}`, { proof: proofOf({ state: "completed", outcome, screening: { candidates: [] } }) }, "no_test", "run_held"] as [string, Partial<JobOutlookInput>, string, string]),
  ["evaluation finished, no AI robot scored", { proof: proofOf({ state: "completed", outcome: "estimate", screening: { candidates: [] } }) }, "no_test", "no_ai_robot_scored"],
  ["the reader's final cannot size", { answer: UNSIZED }, "no_test", "unsized"],
  ["robot-fit-only end recorded by the Pipeline", { preparation: { state: "awaiting_inputs", geometryOnlyEnd: true } }, "no_test", "robot_fit_only"],
  // Whatever the job's kind: a first look that cannot check robots against it ends as any other job does.
  ["another kind of job, no grant by the end of the wait", { answer: OTHER, noGrantEnded: true }, "no_test", "no_grant"],
];

/** A deterministic spread of states that are not recorded endings: real ones, made-up names, and nulls everywhere. */
function* notEndings(): Generator<[string, JobOutlookInput]> {
  const preparations = [null, ...["preparing", "capacity_delayed", "awaiting_inputs", "failed_retryable", "unavailable", "handed_off",
    "never_seen_state", "", "FAILED_TERMINAL"].map(state => ({ state, geometryOnlyEnd: false }))];
  const scenes = [null, ...["waiting", "in_progress", "ready", "completed", "made_up_scene", ""].map(state => ({ state }))];
  const proofs: Array<SimulationProof | null> = [null,
    proofOf({ state: "queued", outcome: null, screening: { candidates: [] } }),
    proofOf({ state: "running", outcome: null }),
    proofOf({ state: "completed", outcome: "setup_repair", screening: { candidates: [] } }),
    proofOf({ state: "brand_new_state", outcome: null, screening: { candidates: [] } }),
    projectSimulationProof({ evaluation: [] as never, pick: null })];
  const answers: Array<JobOutlookInput["answer"]> = [READY, OTHER, { state: "ready", unsized: false, reason: null }];
  let n = 0;
  for (const preparation of preparations) for (const scene of scenes) for (const proof of proofs) {
    const answer = answers[n++ % answers.length];
    yield [`${preparation?.state ?? "null"} / ${scene?.state ?? "null"} / ${proof?.state ?? "null"} / ${answer?.state}`,
      base({ preparation, scene, proof, answer })];
  }
}

describe("the job's outlook, from the rule", () => {
  it("gives every recorded ending its phase and a true reason sentence", () => {
    for (const [label, patch, phase, reason] of ENDINGS) {
      const outlook = jobOutlook(base(patch));
      expect({ phase: outlook.phase, reason: outlook.reason }, label).toEqual({ phase, reason });
      expect(outlook.sentence, label).toBeTruthy();
      expect(outlookHasAnswer(outlook), label).toBe(phase !== "ended_by_site");
    }
    expect(jobOutlook(base({ windowEnded: true })).sentence).toBe("The time for this job ran out.");
    expect(jobOutlook(base({ noGrantEnded: true })).sentence).toBe("We have not built a simulation for this job.");
    expect(jobOutlook(base({ scene: { state: "held" } })).sentence).toBe("Work on the simulation of your job is on hold.");
    expect(jobOutlook(base({ answer: OTHER, noGrantEnded: true }))).toEqual(jobOutlook(base({ noGrantEnded: true })));
    expect(jobOutlook(base({ preparation: { state: "authority_ended", geometryOnlyEnd: false }, windowEnded: true })).sentence)
      .toBe(jobOutlook(base({ windowEnded: true })).sentence);
  });

  // No robot software runs in the simulation (dropped 2026-11-14), so no phase says a test is running or scored (AL29).
  it("never gives a testing or result phase: a ready simulation is simulation_ready", () => {
    expect(jobOutlook(base({ scene: { state: "ready" } })).phase).toBe("simulation_ready");
    expect(jobOutlook(base({ proof: proofOf({ state: "running", outcome: null }) })).phase).toBe("building");
    expect(jobOutlook(base({ noGrantEnded: true, proof: proofOf({}) })).phase).toBe("no_test");
    for (const [label, input] of notEndings()) expect(["testing", "result"], label).not.toContain(jobOutlook(input).phase);
  });

  it("is working, never an answer, for every state that is not a recorded ending, including unknown names and nulls", () => {
    let count = 0;
    for (const [label, input] of notEndings()) {
      count += 1;
      const outlook = jobOutlook(input);
      expect(WORKING.has(outlook.phase), label).toBe(true);
      expect(outlookHasAnswer(outlook), label).toBe(false);
    }
    expect(count).toBeGreaterThan(400);
  });

  it("keeps a built scene with no run yet building, until a recorded ending", () => {
    const built = { preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state: "completed" } };
    expect(jobOutlook(base(built)).phase).toBe("building");
    expect(jobOutlook(base({ ...built, windowEnded: true })).phase).toBe("no_test");
  });

  it("keeps another kind of job working while a simulation may still be built, scene in progress included", () => {
    for (const scene of ["in_progress", "ready", "waiting", "made_up"]) {
      const outlook = jobOutlook(base({ answer: OTHER, preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state: scene } }));
      expect(WORKING.has(outlook.phase), scene).toBe(true);
    }
    expect(jobOutlook(base({ answer: OTHER })).phase).toBe("building");
  });

  // Rewritten (review, 2026-11-11): a failed read never hides a recorded fact. Every recorded fact is tried with every
  // in-progress state and with every read failing, and the fact always wins.
  it("lets every recorded fact win over every in-progress state and every failed read", () => {
    const inProgress: Array<[string, Partial<JobOutlookInput>]> = [["nothing", {}],
      ...["preparing", "capacity_delayed", "awaiting_inputs", "failed_retryable", "unavailable", "handed_off", "never_seen"]
        .map(state => [`preparation ${state}`, { preparation: { state, geometryOnlyEnd: false } }] as [string, Partial<JobOutlookInput>]),
      ...["waiting", "in_progress", "completed", "made_up"].map(state => [`scene ${state}`,
        { preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state } }] as [string, Partial<JobOutlookInput>]),
      ["a run queued with nothing entered", { proof: proofOf({ state: "queued", outcome: null, screening: { candidates: [] } }) }],
      ["a ready simulation", { scene: { state: "ready" } }]];
    const failures: Array<[string, Partial<JobOutlookInput>]> = [["no read failed", {}], ["a read failed", { uncertain: true }],
      ["the preparation could not be read", { uncertain: true, preparation: null }], ["the results could not be read", { uncertain: true, proof: null }]];
    let combos = 0;
    for (const [ending, patch, phase, reason] of ENDINGS) for (const [state, progress] of inProgress) for (const [failure, failed] of failures) {
      const input = base({ ...progress, ...failed, ...patch });
      // A failure that blanks the field the ending lives in removes that fact; every other combination keeps it.
      if (("preparation" in failed && "preparation" in patch) || ("proof" in failed && "proof" in patch)) continue;
      const outlook = jobOutlook(input);
      expect({ phase: outlook.phase, reason: outlook.reason }, `${ending} / ${state} / ${failure}`).toEqual({ phase, reason });
      combos += 1;
    }
    expect(combos).toBeGreaterThan(600);
  });

  it("keeps a live run testing while the window ends, then says the time ran out during it only when its record says so", () => {
    const running = proofOf({ state: "running", outcome: null });
    const now = 2_000_000_000;
    // Within the grace the Pipeline takes to stop it, a running record is live.
    for (const endedAgo of [null, 60, LIVE_RUN_GRACE_SECONDS - 60]) {
      const outlook = jobOutlook(base({ proof: running, windowEnded: endedAgo !== null, nowEpoch: now,
        windowEndedAtEpoch: endedAgo === null ? null : now - endedAgo }));
      expect(outlook.phase, String(endedAgo)).toBe("building");
      expect(outlookHasAnswer(outlook)).toBe(false);
    }
    const blocked = proofOf({ state: "blocked", outcome: null, screening: { candidates: [] } });
    expect(jobOutlook(base({ windowEnded: true, runStoppedByWindow: true, proof: blocked }))).toEqual({ phase: "no_test",
      reason: "window_ended_during_test", sentence: "The time for this job ran out." });
    // A run that ended on its own, before or after the window passed, keeps its own line.
    expect(jobOutlook(base({ windowEnded: true, windowEndedAtEpoch: 1, proof: blocked })).reason).toBe("run_ended");
    expect(jobOutlook(base({ windowEnded: true, proof: proofOf({}) })).phase).toBe("no_test");
  });

  // Review, 2026-11-11 (N1): a run is live only on a running run record within the window plus grace; a stored scene
  // that says "testing" with no run record is not evidence. Past that, every in-progress state ends with the window.
  it("ends with the window, past the grace, whatever stale state says the job is in progress", () => {
    const now = 2_000_000_000;
    const past = { windowEnded: true, windowEndedAtEpoch: now - LIVE_RUN_GRACE_SECONDS - 1, nowEpoch: now };
    const stale: Array<[string, Partial<JobOutlookInput>]> = [
      ["a stored scene that says ready", { scene: { state: "ready" } }],
      ["a handed-off scene whose simulation is ready", { preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state: "ready" } }],
      ["a run record still saying running", { proof: proofOf({ state: "running", outcome: null }) }],
      ["a run queued with its plan", { proof: proofOf({ ...preparingEvaluation }) }],
      ...["preparing", "capacity_delayed", "awaiting_inputs", "failed_retryable", "handed_off", "never_seen"].map(state =>
        [`preparation ${state}`, { preparation: { state, geometryOnlyEnd: false } }] as [string, Partial<JobOutlookInput>]),
      ...["waiting", "in_progress", "completed", "made_up"].map(state => [`scene ${state}`, { scene: { state } }] as [string, Partial<JobOutlookInput>]),
    ];
    for (const [label, patch] of stale) expect(jobOutlook(base({ ...patch, ...past })), label)
      .toMatchObject({ phase: "no_test", reason: "window_expired" });
    // The stored scene alone is never live, even inside the window.
    expect(jobOutlook(base({ scene: { state: "ready" }, windowEnded: true })).phase).toBe("no_test");
  });

  it("never says the time ran out for an ended authority it has no reason for, and a revoked source is the site's own", () => {
    const ended = { preparation: { state: "authority_ended", geometryOnlyEnd: false } };
    expect(jobOutlook(base(ended)).sentence).toBe("This job has ended.");
    expect(jobOutlook(base({ ...ended, consentRevoked: true }))).toMatchObject({ phase: "ended_by_site", reason: "permission_withdrawn" });
  });

  it("is reading while the video is read or its answer is missing", () => {
    expect(jobOutlook(base({ answer: null })).phase).toBe("reading");
    expect(jobOutlook(base({ answer: { state: "reading", unsized: false, reason: null } })).phase).toBe("reading");
  });

  it("says the job's time ran out, not that the video is being watched, once nothing will read it any more", () => {
    // The queue ends the reading when the window's ending is recorded (`captureCoverageQueue.ts`).
    const reading = { state: "reading" as const, unsized: false, reason: null };
    expect(jobOutlook(base({ answer: reading, windowEnded: true }))).toEqual({ phase: "no_test", reason: "window_expired",
      sentence: "The time for this job ran out." });
    expect(jobOutlook(base({ answer: null, noGrantEnded: true }))).toMatchObject({ phase: "no_test", reason: "no_grant" });
  });

  it("calls a hold a hold: only after one may a test result still come", () => {
    expect([...OUTLOOK_HOLDS].sort()).toEqual(["run_held", "scene_held"]);
  });

  it("says a failed step while building", () => {
    expect(jobOutlook(base({ preparation: { state: "failed_retryable", geometryOnlyEnd: false } }))).toEqual({ phase: "building",
      reason: "step_failed", sentence: "A step on our side failed. Nothing is needed from you." });
  });
});


// Simulation switched off (owner, 2026-12-24): a job with its sound-free video is finished, whatever became of a
// simulation; no line about one is left.
describe("switched off", () => {
  const off = (patch: Partial<JobOutlookInput>) => { setSimulationOnForTests(false); return jobOutlook(base(patch)); };
  it("reads as finished once the video is ready, whatever a simulation was doing", () => {
    for (const patch of [{}, { simulationDelivered: true }, { simulationRequest: "can_ask" as const }, { windowEnded: true },
      { noGrantEnded: true }, { atlasSpendingCapReached: true }, { answer: UNSIZED },
      { preparation: { state: "failed_terminal", geometryOnlyEnd: false } },
      { preparation: { state: "handed_off", geometryOnlyEnd: false }, scene: { state: "held" } }])
      expect(off({ videoReady: true, ...patch }), JSON.stringify(patch)).toEqual({ phase: "video_ready", reason: null, sentence: null });
  });
  it("keeps the site's own endings, the reading and the site's step", () => {
    expect(off({ videoReady: true, consentRevoked: true }).reason).toBe("permission_withdrawn");
    expect(off({ videoReady: true, closedByOwner: true }).reason).toBe("closed_by_owner");
    expect(off({ videoReady: true, answer: null }).phase).toBe("reading");
    expect(off({ videoReady: true, awaitsSiteSentence: true })).toEqual({ phase: "waiting_on_site", reason: "task_not_named",
      sentence: "Tell us what the robot should do." });
  });
  it("says nothing about a simulation where the video never became ready", () => {
    const ends: Array<[Partial<JobOutlookInput>, string | null]> = [[{ noGrantEnded: true }, "window_expired"],
      [{ windowEnded: true }, "window_expired"], [{ preparation: { state: "failed_terminal", geometryOnlyEnd: false } }, "not_processed_in_time"],
      [{ atlasSpendingCapReached: true }, "not_processed_in_time"], [{ simulationRequest: "can_ask" }, null],
      [{ simulationDelivered: true }, null]];
    for (const [patch, reason] of ends) {
      const got = off(patch);
      expect(got.reason, JSON.stringify(patch)).toBe(reason);
      expect(got.sentence ?? "").not.toMatch(/simulation/i);
      expect(got.phase).not.toBe("simulation_ready");
    }
  });
});
