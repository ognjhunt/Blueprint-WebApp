// @vitest-environment node
/**
 * The WebApp's own timer for a website job (`websiteJobWindowSweep`), against the
 * fake Firestore, with the real outbox, notice builder, dispatch check, job-page
 * projection and stored scene progression. Only the email provider and field
 * decryption are stubbed.
 *
 * Pins: a job past its window with nothing on record is ended once, with one
 * email, however often the sweep runs; a window that ended before the cutover is
 * ended with no email; a withdrawn job, a job with a result or a told outcome,
 * an owner-closed job and a job whose window an extension moved are untouched;
 * the email is cancelled on withdrawal and when a result arrives first; and no
 * money record is written.
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { screeningFixture, screeningSha } from "./fixtures/beta-policy-screening";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", () => ({
  decryptFieldValue: vi.fn(async (value: string) => {
    if (value === "encrypted:unreadable") throw new Error("key service unavailable");
    return String(value).replace(/^encrypted:/, "");
  }),
}));
const send = vi.hoisted(() => vi.fn());
vi.mock("../utils/email", () => ({ sendEmail: send }));

import { crossRuntimeArtifactDigest, crossRuntimeDigest } from "../utils/crossRuntimeCanonical";
import { JOB_WINDOW_ENDING_MESSAGE, JOB_WINDOW_ENDING_SUBJECT } from "../utils/taskPreparationOutcome";
import { projectTaskStatus, taskStatusInputFrom } from "../utils/taskStatusProjection";
import { startWebsiteJobWindowSweepWorker, sweepWebsiteJobWindow, sweepWebsiteJobWindows } from "../utils/websiteJobWindowSweep";
import { websiteJobWorkWindow } from "../utils/websiteSceneSponsorship";
import { recordSceneExecutionWindowExtension, SCENE_EXECUTION_WINDOW_NOTICE_SCHEMA } from "../utils/sceneExecutionWindowExtension";
import { deliverOutbox } from "../utils/captureOutbox";

const DAY = 86400;
/** When ending emails began (2026-11-11); they ended on 2026-11-19, and the dates below keep the fixtures as they were. */
const CUTOVER = Date.UTC(2026, 10, 11) / 1000;
/** The sweep runs ten days after the cutover. */
const NOW = (CUTOVER + 10 * DAY) * 1000;
/** A window that ended a day after the cutover. */
const AFTER = CUTOVER + DAY;
/** A window that ended two days before the sweep: an extension of at most seven days can still reach past it. */
const RECENT = NOW / 1000 - 2 * DAY;
const GRANT = screeningSha("9");
const JOB = "inboundRequests/job-one";
const INTAKE = "taskEvaluationSceneIntakes/intake-one";
const docs = state.docs;
const job = () => docs.get(JOB) as Record<string, any>;
const outbox = () => [...docs.entries()].filter(([key]) => key.startsWith("captureOutbox/") && !key.includes("/deliveryReceipts/")) as
  Array<[string, Record<string, any>]>;
const sweep = () => sweepWebsiteJobWindows({ now: () => NOW });

/** A site's job with its grant, as the Pipeline's first grant request leaves it, and nothing else. */
function seedJob(windowEndsAtEpoch = AFTER, changes: Record<string, unknown> = {}, id = "job-one") {
  const { job: record } = screeningFixture();
  Object.assign(record.website_scene_sponsorship, { schema_version: "website_scene_sponsorship.v1", sponsor: "blueprint",
    request_id: id, authority_digest: GRANT, expires_at_epoch: windowEndsAtEpoch,
    max_total_spend_usd: 20, max_paid_attempts: 2, consent: { accepted_at_epoch: windowEndsAtEpoch - 7 * DAY } });
  docs.set(`inboundRequests/${id}`, { ...record, contact: { email: "encrypted:owner@example.com" },
    website_preparation_reservations: { ["b".repeat(64)]: { admission: { maximum_cost_usd: 5 } } }, ...changes });
}
/** The job's scene intake, in the state the worker left it. */
function seedIntake(changes: Record<string, unknown> = {}, windowEndsAtEpoch = AFTER) {
  const { intake } = screeningFixture();
  (intake.request as any).execution = { max_total_spend_usd: 20, max_paid_attempts: 2, max_retries: 0, expires_at_epoch: windowEndsAtEpoch };
  docs.set(INTAKE, { ...intake, request_digest: crossRuntimeDigest(intake.request), created_at_iso: "2026-11-05T00:00:00Z",
    root_sponsorship_digest: GRANT, sponsorship_digest: GRANT, ...changes });
}
/** The owner's time-only extension of the job's scene intent, a day past the sweep, as the Pipeline's signed notice records it. */
async function extendWindow(seed = true) {
  if (seed) { seedJob(RECENT); seedIntake({ state: "accepted" }, RECENT); }
  expect(await recordSceneExecutionWindowExtension({ schema_version: SCENE_EXECUTION_WINDOW_NOTICE_SCHEMA,
    intent_id: "scene-one", intent_digest: screeningSha("a"), extension_digest: screeningSha("7"),
    original_expires_at_epoch: RECENT, expires_at_epoch: NOW / 1000 + DAY, issued_at_epoch: RECENT + 3600,
    authorization_reference: "owner approval (time only)", authorized_via: "operator_door" }))
    .toMatchObject({ status: "recorded", sponsorship_window_mirrored: true });
}
const sealedOutcome = (kind: string, terminal: boolean, reasonCode: string) => {
  const value = { schema_version: "task_evaluation_scene_intent_outcome.v1", intent_id: "scene-one", intent_digest: screeningSha("a"),
    kind, terminal, reason_category: "blueprint_fault", reason_code: reasonCode, decided_at_epoch: AFTER - 60 };
  return { ...value, outcome_digest: crossRuntimeDigest(value) };
};
/** A campaign record of the retired early trial, as an earlier release stored it. */
const storedCampaign = (outcome: string) => docs.set("taskEvaluationPolicyRuns/campaign-one", { run_kind: "beta_policy_screening",
  team_namespace: "blueprint-operations", state: "completed", screening_outcome: outcome, screening_execution_observed: true,
  source_scene_intent_id: "scene-one", created_at_iso: "2026-11-06T00:00:00Z" });
/** A blocked scene-stage hold the Pipeline sent for the scene (`betaPolicyScreeningHold`). */
const sceneHoldRun = (outcome: string) => docs.set("taskEvaluationPolicyRuns/hold-one", { run_kind: "beta_policy_screening_hold",
  team_namespace: "blueprint-operations", state: "blocked", screening_outcome: outcome, hold_reason_code: "robot_free_probe_failed",
  source_scene_intent_id: "scene-one", created_at_iso: "2026-11-06T00:00:00Z" });
/** The company simulation package the Pipeline published for the job's capture: its simulation is ready. */
const publishSimulation = () => {
  const value = { schema_version: "website_company_simulation.v1", capture_id: "walkthrough-job-one",
    simulation_revision: screeningSha("1"), state: "ready", format: "zip_usd_scene_object_success_rule", content_type: "application/zip",
    digest: screeningSha("2"), size_bytes: 1024, files: ["scene.usda"], permission_basis: "site_sharing_statement",
    statement_version: "2026-11-12.v4", updated_at_epoch: 1_800_000_000 };
  docs.set("captureUploadSessions/walkthrough-job-one", { company_simulation: { ...value,
    simulation_digest: crossRuntimeArtifactDigest(value, "simulation_digest") } });
};
/** What a job page shows, from the same reader and projection the two job pages use. */
const page = async (extra: Record<string, unknown> = {}) => projectTaskStatus(taskStatusInputFrom({ briefDrafted: true, stage: null,
  hasStoredCapture: true, jobWorkWindow: await websiteJobWorkWindow(job()), ...extra } as never));

beforeEach(() => {
  docs.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  send.mockReset().mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
});
afterEach(() => { vi.useRealTimers(); });

describe("a job past its window with no outcome", () => {
  it("is ended once, in one write, with no email (the page says it), however often the sweep runs", async () => {
    seedJob();
    const before = structuredClone(job());
    expect(await sweep()).toEqual({ examined: 1, ended: 1, failed: 0 });

    const ending = job().website_job_window_ending;
    expect(ending).toMatchObject({ schema_version: "website_job_window_ending.v1", request_id: "job-one", authority_digest: GRANT,
      window_ended_at_epoch: AFTER, recorded_at_iso: new Date(NOW).toISOString(), notice: "none_emails_retired" });
    // Nothing else on the job changed: the grant and its reservations are as they were (the sweep's next look aside).
    expect({ ...job(), website_job_window_ending: undefined, window_sweep_due_at_ms: undefined })
      .toEqual({ ...before, website_job_window_ending: undefined });
    expect(outbox()).toEqual([]);
    expect(JOB_WINDOW_ENDING_MESSAGE).toBe("The simulation of your site has stopped because the time for this job ran out. "
      + "It was not finished, and no more work will run on this job. Your first look stays on your job page.");
    expect(await page()).toMatchObject({ decision: "ended", headline: JOB_WINDOW_ENDING_MESSAGE, operatorAction: null, stage: null });

    // Twice more: still one ending, and nothing sent. At the same moment the job is not due a look; a day on it is.
    expect(await sweep()).toEqual({ examined: 0, ended: 0, failed: 0 });
    expect(await sweepWebsiteJobWindows({ now: () => NOW + DAY * 1000 })).toEqual({ examined: 1, ended: 0, failed: 0 });
    expect(job().website_job_window_ending).toEqual(ending);
    await deliverOutbox();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["a scene intake still waiting to be forwarded", () => seedIntake({ state: "forward_blocked", blocker: "pipeline_transport_failed", receipt: undefined, pipeline_status: undefined })],
    ["a scene intake the old retry cap blocked", () => seedIntake({ state: "blocked", blocker: "transport_retry_cap_exhausted", receipt: undefined, pipeline_status: undefined })],
    ["an accepted intake whose poll stopped at the window", () => seedIntake({ state: "expired", blocker: "consent_expired",
      pipeline_status: { status: "running", phase: "configuration", blockers: [], attempts: [] } })],
    ["an intake waiting on an internal approval", () => seedIntake({ state: "accepted", pipeline_status: { status: "blocked", phase: "configuration",
      blockers: ["scene_intake_spend_cap_exhausted"], outcome: { ...sealedOutcome("awaiting_spend_approval", false, "spend_cap_reached"), } } })],
    ["a built scene no evaluation finished on", () => { seedIntake(); storedCampaign("setup_repair"); }],
    ["preparation that never moved", () => docs.set("captureUploadSessions/walkthrough-job-one", { website_preparation: { status: { state: "preparing" } } })],
    ["a preparation status the Pipeline ended without telling the site", () => docs.set("captureUploadSessions/walkthrough-job-one",
      { website_preparation: { status: { state: "authority_ended" } } })],
  ])("ends a job stranded with %s", async (_name, strand) => {
    seedJob();
    strand();
    const intake = structuredClone(docs.get(INTAKE));
    expect(await sweep()).toMatchObject({ ended: 1 });
    expect(job().website_job_window_ending.notice).toBe("none_emails_retired");
    // The scene intake, the Pipeline's intent and its budget are not written by the sweep.
    expect(docs.get(INTAKE)).toEqual(intake);
  });
});

describe("a job the sweep must leave alone", () => {
  const cases: Array<[string, () => unknown]> = [
    ["withdrawn", () => Object.assign(job(), { consent_revoked: true, future_processing_allowed: false,
      capture_withdrawal: { state: "deletion_confirmed", requestedAtIso: "2026-11-09T00:00:00Z" } })],
    ["in the middle of a withdrawal", () => Object.assign(job(), { consent_revoked: true,
      capture_withdrawal: { state: "uploads_stopped_cleanup_pending" }, captureWithdrawalPending: true })],
    ["with its simulation ready", () => { seedIntake(); publishSimulation(); }],
    ["held by a scene-stage hold", () => { seedIntake(); sceneHoldRun("held_scene_check"); }],
    // Protects old jobs from a late ending: a stored early-trial campaign that reached a result, with no package.
    ["with an old early-trial estimate", () => { seedIntake(); storedCampaign("estimate"); }],
    ["with an old early-trial hold", () => { seedIntake(); storedCampaign("held_budget"); }],
    ["told the Pipeline's own ending", () => seedIntake({ state: "blocked", pipeline_status: { status: "blocked", phase: "authority",
      blockers: ["scene_intake_authority_expired"], outcome: sealedOutcome("setup_repair", true, "authority_expired") } })],
    ["told its preparation ended for good", () => docs.set("captureUploadSessions/walkthrough-job-one",
      { website_preparation: { status: { state: "failed_terminal", terminal_reason: "retry_exhausted" } } })],
    ["held because no robot fits", () => docs.set("captureUploadSessions/walkthrough-job-one",
      { website_preparation: { status: { state: "awaiting_inputs", outcome: { reason: "robot_fit_none" } } } })],
    ["evaluated by a run", () => docs.set("evaluationRuns/run-one", { sceneId: "job-one", teamId: "team-one", state: "completed",
      purpose: "site_evaluation", result: { observed: { episodesRun: 10, episodesSucceeded: 4 } } })],
    ["extended into the future by the owner", () => extendWindow()],
    ["still inside its window", () => { job().website_scene_sponsorship.expires_at_epoch = NOW / 1000 + 60; }],
  ];
  it.each(cases)("leaves a job %s untouched", async (_name, arrange) => {
    seedJob();
    await arrange();
    const before = new Map([...docs.entries()].map(([key, value]) => [key, structuredClone(value)]));
    expect(await sweep()).toEqual({ examined: 1, ended: 0, failed: 0 });
    await sweep();
    // Nothing but the sweep's own bookkeeping was written (its backfill cursor, the job's next look): not the job's
    // state, not an intake, not the outbox.
    const after = new Map([...docs.entries()].filter(([key]) => !key.startsWith("automationCursors/")).map(([key, value]) => {
      const { window_sweep_due_at_ms: _due, ...rest } = value as Record<string, unknown>;
      return [key, rest];
    }));
    expect(after).toEqual(before);
    expect(job()).not.toHaveProperty("website_job_window_ending");
    expect(outbox()).toHaveLength(0);
  });

  it("leaves an owner-closed job untouched, and a job with no grant has no window to end", async () => {
    seedJob();
    const closure = { schema_version: "website_run_closure.v1", request_id: "job-one", capture_id: "walkthrough-job-one",
      decision: "conservative_abstention", actor: "signed_owner_link", source_identity_digest: screeningSha("1"),
      closed_at_iso: "2026-11-09T00:00:00.000Z", new_execution_authorized: false, explicit_resume_required: true, physical_validation: false };
    job().website_run_closures = { "walkthrough-job-one": { ...closure, closure_digest: crossRuntimeDigest(closure) } };
    expect(await sweepWebsiteJobWindow("job-one", NOW)).toBe("owner_closed");
    const { job: ungranted } = screeningFixture();
    delete ungranted.website_scene_sponsorship;
    docs.set("inboundRequests/job-two", ungranted);
    expect(await sweepWebsiteJobWindow("job-two", NOW)).toBe("no_window");
    expect(await sweep()).toMatchObject({ ended: 0 });
    expect(outbox()).toHaveLength(0);
  });

  it("ends it later, once, when the extended window passes with still nothing on record", async () => {
    await extendWindow();
    expect(await websiteJobWorkWindow(job())).toEqual({ untilEpoch: NOW / 1000 + DAY, ended: false });
    expect(await sweep()).toMatchObject({ ended: 0 });
    vi.setSystemTime(NOW + 2 * DAY * 1000);
    expect(await sweepWebsiteJobWindows()).toMatchObject({ ended: 1 });
    expect(job().website_job_window_ending.window_ended_at_epoch).toBe(NOW / 1000 + DAY);
  });
});

describe("the ending and what comes after it", () => {
  it("gives way to a withdrawal on the page", async () => {
    seedJob();
    await sweep();
    Object.assign(job(), { consent_revoked: true, capture_withdrawal: { state: "uploads_stopped_cleanup_pending" } });
    expect((await page({ consentRevoked: true })).headline).toMatch(/^Permission to use your video was withdrawn\./);
  });


  it("gives way on the page to a scene-stage hold that arrived first", async () => {
    seedJob();
    await sweep();
    seedIntake();
    sceneHoldRun("held_scene_check");
    expect((await page({ sceneProgression: { state: "held", heldReason: "held_scene_check" } })).headline)
      .toBe("We couldn't finish the simulation of your site: it didn't pass one of our checks. Your first look stays on your job page. "
        + "Nothing is needed from you.");
  });

  it("is the job's one ending: a Pipeline ending read afterwards does not change the page", async () => {
    seedJob();
    await sweep();
    const outcome = sealedOutcome("setup_repair", true, "authority_expired");
    seedIntake({ state: "blocked", pipeline_status: { status: "blocked", phase: "authority",
      blockers: ["scene_intake_authority_expired"], outcome } });
    expect((await page({ sceneProgression: { state: "ended", sceneOutcome: { kind: "setup_repair", terminal: true,
      reasonCode: "authority_expired", digest: outcome.outcome_digest } } })).headline).toBe(JOB_WINDOW_ENDING_MESSAGE);
  });

  it("stops speaking for the job when the window is reopened or the grant is re-issued", async () => {
    seedJob();
    await sweep();
    // The owner re-issues the expired grant: a new window, so the old ending no longer shows.
    Object.assign(job().website_scene_sponsorship, { authority_digest: screeningSha("8"), expires_at_epoch: NOW / 1000 + 7 * DAY });
    expect(await websiteJobWorkWindow(job())).toEqual({ untilEpoch: NOW / 1000 + 7 * DAY, ended: false });
    expect((await page()).decision).not.toBe("ended");
    expect(await sweep()).toMatchObject({ ended: 0 });
    // That window passes too with nothing on record: the ending is recorded for the new grant.
    vi.setSystemTime(NOW + 8 * DAY * 1000);
    expect(await sweepWebsiteJobWindows()).toMatchObject({ ended: 1 });
    expect(job().website_job_window_ending).toMatchObject({ authority_digest: screeningSha("8"), notice: "none_emails_retired" });
    expect((await page()).decision).toBe("ended");
  });




  it("keeps turning through the jobs when one cannot be read", async () => {
    seedJob(AFTER, { website_run_closures: "damaged" }, "job-a");
    seedJob(AFTER, {}, "job-b");
    expect(await sweepWebsiteJobWindows({ now: () => NOW, limit: 1 })).toEqual({ examined: 1, ended: 0, failed: 1 });
    expect(await sweepWebsiteJobWindows({ now: () => NOW, limit: 1 })).toEqual({ examined: 1, ended: 1, failed: 0 });
    expect(docs.get("inboundRequests/job-a")).not.toHaveProperty("website_job_window_ending");
  });
});

// Efficiency audit T2 (2026-12-02): a pass reads the site jobs due a look, not every site job ever, 25 a minute.
describe("what a pass reads", () => {
  const DUE = "window_sweep_due_at_ms";
  const backfillDone = () => {
    for (const name of ["website_job_window_due_backfill_sites", "website_job_window_due_backfill_grants"])
      docs.set(`automationCursors/${name}`, { complete_at_iso: new Date(NOW).toISOString() });
  };
  /** `count` site jobs, each with its grant's window open for another week and its next look an hour on. */
  const seedOpenJobs = (count: number) => {
    for (const key of [...docs.keys()]) if (key.startsWith("inboundRequests/open-")) docs.delete(key);
    for (let i = 0; i < count; i += 1) {
      seedJob(NOW / 1000 + 7 * DAY, { [DUE]: NOW + 60 * 60_000 }, `open-${i}`);
    }
  };
  const readsOfOnePass = async (now = NOW) => {
    state.reads = 0;
    const summary = await sweepWebsiteJobWindows({ now: () => now });
    return { reads: state.reads, summary };
  };

  it("costs the same few reads with 10 or 5,000 site jobs when none is due", async () => {
    backfillDone();
    seedOpenJobs(10);
    const small = await readsOfOnePass();
    seedOpenJobs(5_000);
    const large = await readsOfOnePass();
    // The two backfill markers and one empty query of due jobs.
    expect(small).toEqual({ reads: 3, summary: { examined: 0, ended: 0, failed: 0 } });
    expect(large).toEqual(small);
  });

  it("ends the one job whose window passed among 5,000 that are open, and does not read it again for a day", async () => {
    backfillDone();
    seedOpenJobs(5_000);
    seedJob(AFTER, { [DUE]: AFTER * 1000 });
    const pass = await readsOfOnePass();
    expect(pass.summary).toEqual({ examined: 1, ended: 1, failed: 0 });
    expect(pass.reads).toBeLessThan(60);
    expect(job().website_job_window_ending).toMatchObject({ window_ended_at_epoch: AFTER });
    expect(job()[DUE]).toBeGreaterThan(NOW);
    expect((await readsOfOnePass()).summary).toEqual({ examined: 0, ended: 0, failed: 0 });
  });

  it("looks at a job before the due time existed at once, then exactly when its window ends, and ends it then", async () => {
    const ends = NOW / 1000 + 2 * DAY;
    seedJob(ends);
    expect(await sweep()).toEqual({ examined: 1, ended: 0, failed: 0 });
    // Its next look is no later than its window's end; every look until then leaves it open.
    expect(job()[DUE]).toBeLessThanOrEqual(ends * 1000);
    for (let at = job()[DUE]; at < ends * 1000; at = job()[DUE])
      expect(await sweepWebsiteJobWindows({ now: () => at })).toMatchObject({ ended: 0 });
    expect(job()[DUE]).toBe(ends * 1000);
    expect(await sweepWebsiteJobWindows({ now: () => ends * 1000 })).toMatchObject({ examined: 1, ended: 1 });
    expect(job().website_job_window_ending).toMatchObject({ window_ended_at_epoch: ends });
  });

  it("never looks at a withdrawn job again", async () => {
    seedJob(AFTER, { consent_revoked: true, capture_withdrawal: { state: "uploads_stopped_cleanup_pending" } });
    await sweep();
    expect(job()[DUE]).toBeNull();
    expect(job()).not.toHaveProperty("website_job_window_ending");
    expect(await sweepWebsiteJobWindows({ now: () => NOW + 30 * DAY * 1000 })).toEqual({ examined: 0, ended: 0, failed: 0 });
  });

  it("is due at a new grant's window end, or sooner when a look was due first", async () => {
    const { earlierDue } = await import("../utils/dueSweep");
    expect(earlierDue(NOW + 60_000, NOW + DAY * 1000, NOW)).toBe(NOW + 60_000);
    expect(earlierDue(NOW + 2 * DAY * 1000, NOW + DAY * 1000, NOW)).toBe(NOW + DAY * 1000);
    expect(earlierDue(null, NOW + DAY * 1000, NOW)).toBe(NOW + DAY * 1000);
    // A job that never had a time: looked at now, so the look reads all of it.
    expect(earlierDue(undefined, NOW + DAY * 1000, NOW)).toBe(NOW);
  });
});

describe("the sweep worker", () => {
  it("runs a pass only while it holds its own leader lease", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: NOW });
    try {
      seedJob();
      const leader = { value: false };
      const lease = { instanceId: "i", isLeader: vi.fn(() => leader.value), tick: vi.fn(), start: vi.fn(), stop: vi.fn(async () => {}) };
      const stop = startWebsiteJobWindowSweepWorker({ lease: lease as never, intervalMs: 1_000 });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(lease.start).toHaveBeenCalledTimes(1);
      expect(lease.isLeader).toHaveBeenCalled();
      expect(job()).not.toHaveProperty("website_job_window_ending");
      leader.value = true;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(job().website_job_window_ending).toMatchObject({ notice: "none_emails_retired" });
      stop();
      expect(lease.stop).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it("does not start in a pull request preview", () => {
    vi.stubEnv("IS_PULL_REQUEST", "true");
    try {
      const lease = { instanceId: "i", isLeader: vi.fn(() => true), tick: vi.fn(), start: vi.fn(), stop: vi.fn(async () => {}) };
      startWebsiteJobWindowSweepWorker({ lease: lease as never })();
      expect(lease.start).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });
});

// Efficiency at scale (2026-12-24): a look every five minutes for eight days was about 3,200 looks a job, so 11 new jobs a
// day filled the sweep. Looks are frequent while the job is new, then far apart, and stop once nothing more can happen.
describe("how often a job is looked at", () => {
  const MINUTE = 60_000, HOUR = 60 * MINUTE;
  const nextAfter = async (record: Record<string, unknown>) =>
    (await (await import("../utils/websiteJobWindowSweep")).nextWebsiteJobWindowSweepAtMs("job-one", record, NOW))!;
  const openSince = (ageMs: number) => ({ createdAt: new Date(NOW - ageMs).toISOString(),
    website_scene_sponsorship: { request_id: "job-one", authority_digest: GRANT, expires_at_epoch: NOW / 1000 + 90 * DAY } });

  it("is every five minutes for two hours after the last activity, hourly to day eight, then daily", async () => {
    expect(await nextAfter(openSince(HOUR)) - NOW).toBe(5 * MINUTE);
    expect(await nextAfter(openSince(3 * HOUR)) - NOW).toBe(HOUR);
    expect(await nextAfter(openSince(7 * DAY * 1000)) - NOW).toBe(HOUR);
    expect(await nextAfter(openSince(9 * DAY * 1000)) - NOW).toBe(DAY * 1000);
    // A recording that has just landed is activity: its video may be too large, which is found within minutes.
    expect(await nextAfter({ ...openSince(9 * DAY * 1000), recording_published_at_iso: new Date(NOW).toISOString() }) - NOW).toBe(5 * MINUTE);
  });

  it("stops for a job with no grant that has ended or that its owner closed", async () => {
    const { sealWebsiteJobNoGrantEnding } = await import("../utils/websiteJobWindowEnding");
    const ended = { createdAt: new Date(NOW - 30 * DAY * 1000).toISOString(), website_job_no_grant_ending: sealWebsiteJobNoGrantEnding({
      request_id: "job-one", waiting_on: "site", waiting_since_epoch: AFTER, ended_at_epoch: NOW / 1000,
      recorded_at_iso: new Date(NOW).toISOString(), notice: "none_emails_retired" }) };
    expect(await nextAfter(ended)).toBeNull();
    const closure = { schema_version: "website_run_closure.v1", request_id: "job-one", capture_id: "walkthrough-job-one",
      decision: "conservative_abstention", actor: "signed_owner_link", source_identity_digest: screeningSha("3"),
      closed_at_iso: new Date(NOW).toISOString(), new_execution_authorized: false, explicit_resume_required: true, physical_validation: false };
    expect(await nextAfter({ createdAt: new Date(NOW - 30 * DAY * 1000).toISOString(),
      website_run_closures: { "walkthrough-job-one": { ...closure, closure_digest: crossRuntimeDigest(closure) } } })).toBeNull();
    // A closure that cannot be read is not taken as one, and the job stays in the queue.
    expect(await nextAfter({ createdAt: new Date(NOW - 30 * DAY * 1000).toISOString(), website_run_closures: "damaged" })).toBeGreaterThan(NOW);
  });

  it("works through everything due in one pass when the worker asks it to, and stops when the worker stops", async () => {
    for (const name of ["website_job_window_due_backfill_sites", "website_job_window_due_backfill_grants"])
      docs.set(`automationCursors/${name}`, { complete_at_iso: new Date(NOW).toISOString() });
    for (let i = 0; i < 7; i += 1) seedJob(NOW / 1000 + 7 * DAY, { window_sweep_due_at_ms: NOW - i }, `open-${i}`);
    expect((await sweepWebsiteJobWindows({ now: () => NOW, limit: 3, drainForMs: 45_000, stopping: () => true })).examined).toBe(3);
    expect((await sweepWebsiteJobWindows({ now: () => NOW, limit: 3, drainForMs: 45_000 })).examined).toBe(4);
    expect([...docs.entries()].filter(([key, value]) => key.startsWith("inboundRequests/open-")
      && (value as Record<string, any>).window_sweep_due_at_ms <= NOW)).toEqual([]);
  });
});

// Simulation switched off (owner, 2026-12-24): no ending is recorded for a job whose only missing thing is a simulation.
describe("switched off", () => {
  it("records no ending for a job past its window, asked or not", async () => {
    setSimulationOnForTests(false);
    const { sharedCompanyClip } = await import("./helpers/sharedJob");
    const { siteWalkthroughIdentity } = await import("../utils/siteWalkthrough");
    for (const extra of [{}, { simulation_on_request: true, simulation_request: { schema_version: "simulation_request.v1" } }]) {
      docs.clear();
      seedJob(AFTER, extra);
      const { captureId } = siteWalkthroughIdentity("job-one", job());
      docs.set(`captureUploadSessions/${captureId}`, { company_clip: sharedCompanyClip(captureId) });
      const before = structuredClone(job());
      await sweep(); await sweep();
      const { window_sweep_due_at_ms: _due, ...after } = job();
      const { window_sweep_due_at_ms: _was, ...was } = before;
      expect(after).toEqual(was);
      expect(outbox()).toEqual([]);
    }
  });
  // Without the companies' copy the video itself is missing: the job ends as it always has, not left "being prepared".
  it("still ends a job past its window whose sound-free video was never made", async () => {
    setSimulationOnForTests(false);
    seedJob();
    await sweep();
    expect(job()).toHaveProperty("website_job_window_ending");
  });
});
