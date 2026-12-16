import type { OfferJobType } from "./pilotOffers";

// Draft permission, available only in local development. See docs/legal/private-task-updates.md.
export const UPDATE_VERSION = "task-updates-2026-12-16.draft1";
export const UPDATE_CONSENT = "Fullshift will save your email, task, how you described it and any answers privately. After you verify your email, we’ll email you about relevant changes. Companies won’t see this request. You can stop updates and delete it anytime.";
export const UPDATE_BUTTON = "Confirm this task and email me updates";
export const BARRIERS = {
  price: "Lower price", pace: "Faster pace", step: "Proof it handles a specific step",
  coverage: "Local availability", reliability: "Reliability", timing: "Timing", other: "Other", exploring: "Just exploring",
} as const;
export type Barrier = keyof typeof BARRIERS;
export const TASK_SOURCE = {
  accepted: "Suggested task", edited: "Edited suggestion", self: "Your own description",
} as const;
export type UpdateTask = { kind: OfferJobType; task: string; source: keyof typeof TASK_SOURCE };
export type Criterion =
  | { barrier: "price"; maximum?: { value: number; unit: "usd_robot_hour" | "usd_item" } }
  | { barrier: "pace"; minimum?: { value: number; unit: "good_units_hour" } }
  | { barrier: "step"; step?: string }
  | { barrier: Exclude<Barrier, "price" | "pace" | "step"> };
export type UpdateRequest = UpdateTask & {
  email: string; state?: string; criterion?: Criterion; consent: typeof UPDATE_VERSION;
};
