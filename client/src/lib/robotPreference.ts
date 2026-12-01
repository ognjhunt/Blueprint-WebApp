/**
 * The kind of robot a site wants for its job (owner, 2026-12-01, "lets go with your recs"): optional, under "Add details"
 * on the start form and in Job settings, as picture tiles with "Any kind of robot" chosen until the site picks one or more
 * kinds (`ROBOT_KINDS`, `client/src/lib/robotKinds.ts`). Nothing changes for a site that skips it.
 *
 * Stored on the job's record as a closed list of robot kinds (`robot_kinds_wanted`), each once, in the form's order;
 * empty or absent is any kind. It is one of the site's answers: companies read it on the job's page and its Find jobs card
 * ("Robot wanted: Humanoid on wheels"), beside the site's other answers, and the site sees it under "What companies read".
 * When it is set, only an offer that uses one of those kinds fits the job on paper (`pilotOfferFit.ts`), wherever the fit
 * is read: the site's offers that fit, the company's "Fits your offer" tag and filter, its home's new jobs that fit and its
 * job emails.
 */
import { ROBOT_KINDS, ROBOT_KIND_LABELS, isRobotKind, robotKindsOf, type RobotKind } from "./robotKinds";

/** The field on the job's record (`inboundRequests/{id}`). */
export const ROBOT_PREFERENCE_FIELD = "robot_kinds_wanted";

export const ROBOT_PREFERENCE_LEGEND = "Kind of robot (optional)";
export const ROBOT_PREFERENCE_ANY = "Any kind of robot";
export const ROBOT_PREFERENCE_HINT = "Pick one or more and only deployment offers that use one of them fit your job. "
  + "Companies see your choice with your other answers.";
/** Job settings: the row that opens the tiles, its button and what it says after. */
export const ROBOT_PREFERENCE_SETTINGS_LABEL = "Kind of robot";
export const ROBOT_PREFERENCE_SAVE = "Save";
export const ROBOT_PREFERENCE_SAVED = "Saved. The offers that fit your job follow your choice.";
export const ROBOT_PREFERENCE_NOT_SAVED = "Your choice could not be saved. Try again shortly.";

/**
 * A preference as a form or a route sends it, checked as an offer's robot kinds are at save (a closed list, each kind
 * once): the kinds in the form's order, or null for anything else (not a list, a kind not in the list, a kind twice), which
 * the routes refuse. An empty list is "any kind".
 */
export function parseRobotPreference(value: unknown): RobotKind[] | null {
  if (!Array.isArray(value) || value.length > ROBOT_KINDS.length || !value.every(isRobotKind) || new Set(value).size !== value.length)
    return null;
  return robotKindsOf(value);
}

/** The preference a job's record holds: well-formed kinds only, each once, in the form's order; none is any kind. */
export function robotPreferenceOf(record: Record<string, unknown> | null | undefined): RobotKind[] {
  return robotKindsOf(record?.[ROBOT_PREFERENCE_FIELD]);
}

/**
 * Whether an offer meets the site's preference: always, when the site wants any kind; else only when the robots the offer
 * uses (`offerRobotKinds`) include one of the kinds it wants. An offer that names no robot, at the offer or its company,
 * meets no preference: it said nothing, so nothing shows it uses a kind the site asked for (owner's brief, 2026-12-01).
 */
export function offerMeetsRobotPreference(offerRobots: readonly RobotKind[] | null | undefined,
  wanted: readonly RobotKind[] | null | undefined): boolean {
  if (!wanted?.length) return true;
  return (offerRobots ?? []).some(kind => wanted.includes(kind));
}

/** A kind as the site's answer reads to a company: its label, "Other" said in full. */
export const robotWantedLabel = (kind: RobotKind): string => kind === "other" ? "Other kind of robot" : ROBOT_KIND_LABELS[kind];

/**
 * The preference as companies read it, and the site under "What companies read": "Robot wanted: Humanoid on wheels", or
 * "Robots wanted: Fixed robot arm, Collaborative arm (cobot)". Null when the site wants any kind (nothing is shown).
 */
export function robotsWantedFact(kinds: unknown): { label: string; value: string } | null {
  const wanted = robotKindsOf(kinds);
  if (!wanted.length) return null;
  return { label: wanted.length === 1 ? "Robot wanted" : "Robots wanted", value: wanted.map(robotWantedLabel).join(", ") };
}
