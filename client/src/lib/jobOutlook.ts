/**
 * The job's outlook, as the server decides it once (`server/utils/jobOutlook.ts`) for the job page, the sharing
 * routes and every answer email. The page shows the screen for the phase and never works it out itself.
 */
import { SIMULATION_FROM_EARLIER_VIDEO_SITE, SIMULATION_NOT_BUILT_SITE, SIMULATION_ON_REQUEST_SITE } from "./simulationRequest";

/**
 * Fullshift runs no robot software in the simulation (the early trial was dropped on 2026-11-14), so there is no
 * "testing" or "result" phase: a built simulation is `simulation_ready` (ledger AL29).
 */
export type JobPhase = "reading" | "building" | "simulation_ready" | "no_test" | "ended_by_site"
  /** Finished, while simulation is switched off (owner, 2026-12-24): the sound-free video is ready. No line of its own. */
  | "video_ready"
  /** The job waits for the site to say what the robot should do in one sentence (review, 2026-11-12). */
  | "waiting_on_site";
export type JobOutlookReason =
  | "permission_withdrawn" | "closed_by_owner"
  | "window_expired" | "no_grant" | "preparation_failed" | "scene_held" | "scene_stopped"
  | "run_held" | "run_ended" | "no_ai_robot_scored" | "robot_fit_only" | "unsized"
  | "step_failed" | "authority_ended" | "job_ended" | "window_ended_during_test" | "task_not_named"
  | "not_processed_in_time" | "simulation_stopped" | "spending_cap_reached"
  /** A job created from 2026-11-28 on, whose simulation is built only when a company asks (`simulationRequest.ts`): no
   * company has asked yet; no company asked while a build could still be started; and the one asked for was started from
   * a video the site has since replaced. None is an ending. */
  | "simulation_on_request" | "simulation_not_built" | "simulation_from_earlier_video";
export interface JobOutlook {
  phase: JobPhase;
  reason: JobOutlookReason | null;
  /** One plain, true sentence for the reason: the page's line and the answer email's first sentence. */
  sentence: string | null;
}

/** The site's job page's own lines for a phase with no reason sentence (`SiteAnswer.tsx`); staff are shown the same words. */
export const READING_LINE = "We're watching your video.";
export const SIMULATION_BUILDING = "We're building the simulation of your site.";
export const SIMULATION_READY = "The simulation of your site is ready.";
/**
 * The job page's way to stop sharing, by the job's kind (`SelfCaptureUpload.tsx`); the email that says the job was sent
 * names it the same way (`taskLifecycleNotifications.ts`). A job sent with its description only has no video to stop.
 */
export const STOP_USING_VIDEO_LABEL = "Stop using my video";
export const WITHDRAW_JOB_LABEL = "Withdraw my job";

/**
 * The site's step for a job whose simulation is built only if a company asks for one (owner, 2026-11-28), while none is
 * asked for: its description, with no promise of a simulation (finding J-28, owner 2026-11-29).
 */
export const TASK_NOT_NAMED_ON_REQUEST = "Tell us what the robot should do.";

/** The reason sentences, said the same on the page and in the email. */
export const OUTLOOK_SENTENCES: Readonly<Record<Exclude<JobOutlookReason, "run_held" | "run_ended">, string>> = {
  permission_withdrawn: "Permission to use your video was withdrawn, so this job has stopped.",
  closed_by_owner: "You closed this job.",
  window_expired: "The time for this job ran out.",
  // The Pipeline's own record that the job's authority ended before a test ran: said as the window ending is.
  authority_ended: "The time for this job ran out.",
  // An ended authority the Pipeline gives no reason for: true, and no claim about why.
  job_ended: "This job has ended.",
  task_not_named: "Tell us what the robot should do, so we can build the simulation of your job.",
  // A run the window's end stopped while it was under way.
  window_ended_during_test: "The time for this job ran out.",
  no_grant: "We have not built a simulation for this job.",
  preparation_failed: "We could not build a simulation of your site.",
  // Preparation ended `capacity_blocked`: every cause of it is on our side (review, 2026-11-12).
  not_processed_in_time: "We couldn't finish preparing your job. The problem was on our side, not yours.",
  // A simulation ending whose kind this release does not know.
  simulation_stopped: "We stopped building the simulation of your site.",
  // True for every hold it covers: a scene outcome held, and an evaluation held for capability, set-up, budget or a
  // scene check (review, 2026-11-11).
  scene_held: "Work on the simulation of your job is on hold.",
  scene_stopped: "We could not finish building the simulation of your site.",
  spending_cap_reached: "We stopped building the simulation of your site before it was finished.",
  robot_fit_only: "For this job we give a first look on paper only.",
  unsized: "Your video didn't show the job clearly enough for us to measure it.",
  // A finished test in which no AI robot could be scored is an ending, never a result (review, 2026-11-11).
  no_ai_robot_scored: "We could not finish the simulation of your site.",
  step_failed: "A step on our side failed. Nothing is needed from you.",
  simulation_on_request: SIMULATION_ON_REQUEST_SITE,
  simulation_not_built: SIMULATION_NOT_BUILT_SITE,
  simulation_from_earlier_video: SIMULATION_FROM_EARLIER_VIDEO_SITE,
};


/**
 * Endings after which a simulation test can still come: a hold. Only their emails and pages say "If a test result
 * comes later, we'll email it"; every other ending is final (review, 2026-11-11).
 */
export const OUTLOOK_HOLDS: ReadonlySet<JobOutlookReason> = new Set(["run_held", "scene_held"]);

/**
 * Whether the phase has settled what the site sees: the first look after an ending. It gates no sharing: there is no
 * share step (2026-11-12), so no sentence says why sharing waits.
 */
export const outlookHasAnswer = (outlook: Pick<JobOutlook, "phase">) => outlook.phase === "no_test";
