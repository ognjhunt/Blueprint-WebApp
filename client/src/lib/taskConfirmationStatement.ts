import { DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, DESCRIPTION_AUTHORITY_SAVED_V9_VERSION } from "./siteSubmissionAuthority";
import { SITE_START_CONSENT_DESCRIBED_V10, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_DESCRIBED_V7, SITE_START_CONSENT_SAVED_V9 } from "./siteStartConsent";

/**
 * The one box a site ticks when it submits its job (owner decision 2026-11-07,
 * "Confirm at upload"). Consent means the customer agreed to this exact job,
 * so submitting the description with this box ticked is the confirmation of the
 * job description. Nothing else confirms it on the site's behalf.
 *
 * Each version keeps its exact words: a confirmation is recorded under the version the site saw. v1 said "task" and
 * "evaluate"; v2 (launch copy, owner approval in the consent pull request) says what happens: deployment companies look
 * at the job. v1 and v2 were lines of their own, "Typing it confirms: …", under the description box.
 *
 * From 2026-12-01 (owner, "i approve": drop the visible line, and let pressing "Post my job" record the confirmation) the
 * confirmation has no line of its own: pressing the button under the start form's one line posts the description as the
 * job, and is recorded under that line's own version, with that line's words, which the site read where it pressed: v7
 * under "Post my job" (`SITE_START_CONSENT_DESCRIBED_V7`), v9 under "Save my job" for a site outside the United States
 * (`SITE_START_CONSENT_SAVED_V9`). The same version is the post's description authority (`siteSubmissionAuthority.ts`),
 * and the intake records a confirmation under a line only with that same description authority
 * (`briefConfirmedAtSubmission`). A job posted before keeps v2 (or v1).
 */
export const TASK_CONFIRMATION_STATEMENTS = {
  "2026-11-07.v1": "This is the task I want Blueprint to evaluate.",
  "2026-11-21.v2": "This is the job I want deployment companies to look at.",
  [DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION]: SITE_START_CONSENT_DESCRIBED_V7,
  [DESCRIPTION_AUTHORITY_SAVED_V9_VERSION]: SITE_START_CONSENT_SAVED_V9,
  [DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION]: SITE_START_CONSENT_DESCRIBED_V10,
  [DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION]: SITE_START_CONSENT_DESCRIBED_V11,
} as const;
export type TaskConfirmationVersion = keyof typeof TASK_CONFIRMATION_STATEMENTS;
/** Every version a confirmation may still carry: a page loaded before a release still sends the version it showed. */
export const TASK_CONFIRMATION_VERSIONS = Object.keys(TASK_CONFIRMATION_STATEMENTS) as [TaskConfirmationVersion, ...TaskConfirmationVersion[]];
/** The versions recorded by the press under the start form's line: each is that line's own version. */
export const TASK_CONFIRMATION_LINE_VERSIONS: readonly TaskConfirmationVersion[] = [DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION,
  DESCRIPTION_AUTHORITY_SAVED_V9_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V10_VERSION, DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION];
/** What a post from the start form records for a site in the United States now: the line under "Post my job", v11 (v7 plus the public-page sentence, owner 2026-12-08; "our" for the name, owner 2026-12-15). */
export const TASK_CONFIRMATION_VERSION: TaskConfirmationVersion = DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION;
/**
 * The last confirmation with a line of its own ("Typing it confirms: …", until 2026-12-01). A form loaded before then
 * still sends it, and Fullshift's internal test jobs, which no site posts and which carry no line, record it.
 */
export const TASK_CONFIRMATION_OWN_LINE_VERSION: TaskConfirmationVersion = "2026-11-21.v2";

export function isTaskConfirmationVersion(value: unknown): value is TaskConfirmationVersion {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(TASK_CONFIRMATION_STATEMENTS, value);
}

/** Whether `value` is a confirmation recorded by the press under the start form's line (`TASK_CONFIRMATION_LINE_VERSIONS`). */
export function isTaskConfirmationLineVersion(value: unknown): boolean {
  return typeof value === "string" && (TASK_CONFIRMATION_LINE_VERSIONS as readonly string[]).includes(value);
}

/**
 * The confirmation the press under the start form's line records: the version of the line the form shows (its
 * description authority, `startDescriptionVersion`), when pressing under that line confirms the job; else null, and the
 * job's brief is drafted and confirmed later by the site's own press.
 */
export function taskConfirmationVersionFor(lineVersion: unknown): TaskConfirmationVersion | null {
  return isTaskConfirmationLineVersion(lineVersion) ? lineVersion as TaskConfirmationVersion : null;
}
