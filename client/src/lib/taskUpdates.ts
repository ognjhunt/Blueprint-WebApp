import type { JobFacts } from "./jobAdvice";
import type { Goal } from "./checkModel";
import type { OfferJobType } from "./pilotOffers";

// Separate permission for private updates. See docs/legal/private-task-updates.md.
export const UPDATE_VERSION = "task-updates-2026-12-16.v1";
export const UPDATE_CONSENT = "We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.";
// This permission is independent of the existing job alerts.
export const ROUNDUP_VERSION = "robotics-monthly-2026-12-18.v1";
export const ROUNDUP_CONSENT = "Monthly roundup of new robot demos";
export const MATCH_HEADING = "What’s possible today";
export const MATCH_BUTTON = "Notify me when there’s a match";
export const MATCH_INVITE = "Be among the first to know";
export const UPDATE_PRIVACY = "Unsubscribe anytime.";

export const CITY_MAX = 80;
// A city is a user-supplied location hint. Never infer it from a device or use
// it as the state coverage rule. Allow accented names, St. Louis and O’Fallon.
export const cleanCity = (value: string) => value.normalize("NFC").trim().replace(/ +/g, " ");
export const validCity = (value: string) => value.length <= CITY_MAX &&
  /^\p{L}(?:[\p{L}\p{M} ’'‐‑-]|\.(?= |$))*$/u.test(value);
export const UPDATE_BUTTON = "Get updates";

export function matchPromise(match?: string | false | null, place?: string) {
  const where = place ? " serving " + place : "";
  return `No match on Fullshift yet. We’ll email you when we find a team${where} that can ${match || "handle this job"}.`;
}

export const BARRIERS = {
  price: "Lower price", pace: "Faster pace", step: "Proof it handles a specific step",
  minimum: "Fewer minimum hours", coverage: "Local availability", reliability: "Reliability", timing: "Timing", other: "Other", exploring: "Just exploring",
} as const;
export type Barrier = keyof typeof BARRIERS;
export const TASK_SOURCE = {
  accepted: "Suggested task", edited: "Edited suggestion", self: "Your own description",
} as const;
export type UpdateTask = { kind: OfferJobType; task: string; context?: string; requirements?: JobFacts & { primary?: Goal }; source: keyof typeof TASK_SOURCE };
export type Criterion =
  | { barrier: "price"; setupMaximum?: number; minimum?: { value: number; unit: "good_units_hour" }; maximum?: { value: number; unit: "usd_robot_hour" | "usd_item" } }
  | { barrier: "pace"; minimum?: { value: number; unit: "good_units_hour" } }
  | { barrier: "step"; step?: string }
  | { barrier: Exclude<Barrier, "price" | "pace" | "step"> };
export type TaskMatch = Pick<UpdateTask, "kind" | "task"> & { company: string; slug: string; summary: string };
export type ReviewedTask = TaskMatch & { ask: boolean };
export type UpdateRequest = UpdateTask & {
  details?: import("./matchDetails").MatchDetails;
  roundup?: typeof ROUNDUP_VERSION;
  email: string; state?: string; city?: string; criterion?: Criterion; consent: typeof UPDATE_VERSION;
};
