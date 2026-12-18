import type { JobFacts } from "./jobAdvice";
import type { Goal } from "./checkModel";
import type { OfferJobType } from "./pilotOffers";

// Separate permission for private updates. See docs/legal/private-task-updates.md.
export const UPDATE_VERSION = "task-updates-2026-12-16.v1";
export const UPDATE_CONSENT = "We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.";
// This permission is independent of the existing job alerts.
export const ROUNDUP_VERSION = "robotics-monthly-2026-12-18.v1";
export const ROUNDUP_CONSENT = "Monthly roundup of new robot demos";
// The manager's own bar, when we expect it to be met and that we will write. It
// sits above the email box and stays short, so the button is on the first phone
// screen. A plain range reads as an honest estimate where "soon" reads as a pitch.
export function updateReason(match: string | false | null | undefined) {
  return match
    ? "Your bar: a robot that can " + match + ". We expect one to clear it in the next 6 to 18 months. We’ll email you when one does."
    : "We expect robots to take on work like this in the next 6 to 18 months. We’ll email you when one can.";
}
// What the email will hold, under the button. A spending limit they gave travels with the bar.
export function updateDetail(match: string | false | null | undefined, condition?: Criterion) {
  const price = condition?.barrier === "price";
  const limit = price && (condition.maximum || condition.setupMaximum) ? " within the limit you gave" : "";
  return "You’ll get the first " + (price ? "offer" : "demo or offer") + " that " + (match ? "clears your bar" : "fits this job") + limit
    + ", with what it handled and what it left to staff.";
}

export const UPDATE_BUTTON = "Get updates";
// Who sees it, how often we write and how to leave, beside the email box.
export const UPDATE_PRIVACY = "Private. Companies never see your details. We write only when something fits this job, and you can stop anytime.";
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
