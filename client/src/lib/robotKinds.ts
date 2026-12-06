/**
 * The kinds of robot a company may say it uses (owner, 2026-12-01: "we shouldn't include embodiment at all? like what if a
 * site only wants a bipedal humanoid? or a fixed arm"). The six first keys stay, so every record saved before reads as it
 * did: `arm` was "Robot arm" beside "Arm on a mobile base", so it is a fixed arm; `humanoid` keeps its word, since a
 * company that chose it may use a humanoid on wheels. The rest are new. Order: the stored order; the pages show `ROBOT_KINDS_SHOWN`.
 *
 * The same list is the kinds a site may want for its job (`robotPreference.ts`). On its own, with nothing else, so the
 * start form reads it lightly; `companyProfiles.ts` exports every name here as before.
 */
export const ROBOT_KINDS = ["arm", "cobot", "mobile_arm", "mobile", "forklift", "humanoid", "humanoid_wheeled", "quadruped",
  "cleaning", "gantry", "other"] as const;
export type RobotKind = (typeof ROBOT_KINDS)[number];
export const ROBOT_KIND_LABELS: Readonly<Record<RobotKind, string>> = {
  arm: "Fixed robot arm", cobot: "Collaborative arm (cobot)", mobile_arm: "Arm on a mobile base", mobile: "Mobile robot (AMR)",
  forklift: "Autonomous forklift", humanoid: "Humanoid", humanoid_wheeled: "Humanoid on wheels", quadruped: "Four-legged robot",
  cleaning: "Cleaning robot", gantry: "Gantry robot", other: "Other",
};
export const isRobotKind = (value: unknown): value is RobotKind =>
  typeof value === "string" && (ROBOT_KINDS as readonly string[]).includes(value);
/**
 * The order kinds are laid out in for choosing and reading (an option for the owner, 2026-12-06): the robots run by a learned policy first.
 * `ROBOT_KINDS` keeps its order, since stored lists are sorted by it (`robotKindsOf`) and a saved offer must read, compare
 * and agree exactly as before; this list only orders what is shown.
 */
export const ROBOT_KINDS_SHOWN: readonly RobotKind[] = ["arm", "mobile_arm", "humanoid", "humanoid_wheeled", "cobot", "mobile",
  "forklift", "quadruped", "cleaning", "gantry", "other"];
/** Well-formed kinds, each once, in the shown order; for display only, never for what is saved or compared. */
export function robotKindsShown(value: unknown): RobotKind[] {
  const kinds = robotKindsOf(value);
  return ROBOT_KINDS_SHOWN.filter(kind => kinds.includes(kind));
}
/** Well-formed robot kinds, each once, in the stored order; anything else is left out. */
export function robotKindsOf(value: unknown): RobotKind[] {
  const kinds = Array.isArray(value) ? value.filter(isRobotKind) : [];
  return ROBOT_KINDS.filter(kind => kinds.includes(kind));
}
