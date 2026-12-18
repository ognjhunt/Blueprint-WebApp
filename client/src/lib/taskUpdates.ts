import type { JobFacts } from "./jobAdvice";
import type { Goal } from "./checkModel";
import type { OfferJobType } from "./pilotOffers";

// Separate permission for private updates. See docs/legal/private-task-updates.md.
export const UPDATE_VERSION = "task-updates-2026-12-16.v1";
export const UPDATE_CONSENT = "We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.";
// This permission is independent of the existing job alerts.
export const ROUNDUP_VERSION = "robotics-monthly-2026-12-18.v1";
export const ROUNDUP_CONSENT = "Monthly roundup of new robot demos";
export function updateReason(match: string | false | null | undefined, condition?: Criterion) {
  const change = condition?.barrier === "price" ? "a new offer" : "a new demo or offer";
  // No timeline and no implied search. Capabilities change. We write when they do.
  const progress = "What robots can do keeps changing.";
  return match
    ? progress + " We’ll email you if " + change + " shows how to " + match + "."
    : progress + " We’ll email you if we find " + change + " for this job.";
}

export const UPDATE_BUTTON = "Get updates";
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
  roundup?: typeof ROUNDUP_VERSION;
  email: string; state?: string; criterion?: Criterion; consent: typeof UPDATE_VERSION;
};
