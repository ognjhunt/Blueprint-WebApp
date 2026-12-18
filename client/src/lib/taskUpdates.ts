import type { JobFacts } from "./jobAdvice";
import type { Goal } from "./checkModel";
import type { OfferJobType } from "./pilotOffers";

// Separate permission for private updates. See docs/legal/private-task-updates.md.
export const UPDATE_VERSION = "task-updates-2026-12-16.v1";
export const UPDATE_CONSENT = "We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.";
// This permission is independent of the existing job alerts.
export const ROUNDUP_VERSION = "robotics-monthly-2026-12-18.v1";
export const ROUNDUP_CONSENT = "Monthly roundup of new robot demos";
// The manager's own bar, when we expect it to be met and that we will write. A
// plain range reads as an honest estimate where "soon" reads as a pitch. The page
// gives each part its own place: the bar as a line, the middle part large and bold
// right above the email box, because it is the one sentence a skimming reader must
// not miss, and the last part as the small print under the box.
export function updateParts(match: string | false | null | undefined): [string, string, string] {
  return match
    ? ["Your bar: a robot that can " + match + ". ", "We expect one to clear it in the next 6 to 18 months.", " We’ll email you when one does."]
    : ["", "We expect robots to take on work like this in the next 6 to 18 months.", " We’ll email you when one can."];
}
export const updateReason = (match: string | false | null | undefined) => updateParts(match).join("");
// The model-written outlook opens from this label, so the box stays short.
export const OUTLOOK_LABEL = "Why we expect this";

export const UPDATE_BUTTON = "Get updates";
// Who sees it and how to leave. It follows the sentence that says when we write, in one line of small print.
export const UPDATE_PRIVACY = "Companies never see your details, and you can stop anytime.";
export const updateNote = (match: string | false | null | undefined) => updateParts(match)[2].trim() + " " + UPDATE_PRIVACY;
export const BARRIERS = {
  price: "Lower price", pace: "Faster pace", step: "Proof it handles a specific step",
  minimum: "Fewer minimum hours", coverage: "Local availability", reliability: "Reliability", timing: "Timing", other: "Other", exploring: "Just exploring",
} as const;
export type Barrier = keyof typeof BARRIERS;
// With no offer on the page there is nothing to look at again, so the details under the email box
// ask when to write. The choices come from what this job said: its hard part always, a pace when its
// words gave one, a limit when it set one. The reasons a site turns an offer down stay with offers.
export const WATCH_QUESTION = "When should we email you?";
// The part the page fills in is the manager's own exception or bottleneck, which is not always a step.
export const WATCH_PART = "Which part?";
export function watchChoices(current: Barrier | "", known: { pace?: boolean; limit?: boolean }): [Barrier | "", string][] {
  const rows: [Barrier | "", string][] = [["", "Any progress on this job"], ["step", "A robot handles the hard part"]];
  if (known.pace || current === "pace") rows.push(["pace", "A robot keeps up with my pace"]);
  if (known.limit || current === "price") rows.push(["price", "A robot fits my spending limit"]);
  if (current && !rows.some(([key]) => key === current)) rows.push([current, BARRIERS[current]]);
  return rows;
}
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
