import type { JobFacts } from "./jobAdvice";
import type { Goal } from "./checkModel";
import type { OfferJobType } from "./pilotOffers";

// Separate permission for private updates. See docs/legal/private-task-updates.md.
export const UPDATE_VERSION = "task-updates-2026-12-16.v1";
export const UPDATE_CONSENT = "We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.";
export const UPDATE_BUTTON = "Confirm this task and email me updates";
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
  | { barrier: "price"; minimum?: { value: number; unit: "good_units_hour" }; maximum?: { value: number; unit: "usd_robot_hour" | "usd_item" } }
  | { barrier: "pace"; minimum?: { value: number; unit: "good_units_hour" } }
  | { barrier: "step"; step?: string }
  | { barrier: Exclude<Barrier, "price" | "pace" | "step"> };
export type TaskMatch = Pick<UpdateTask, "kind" | "task"> & { company: string; slug: string; summary: string };
export type ReviewedTask = TaskMatch & { ask: boolean };
export type UpdateRequest = UpdateTask & {
  email: string; state?: string; criterion?: Criterion; consent: typeof UPDATE_VERSION;
};
