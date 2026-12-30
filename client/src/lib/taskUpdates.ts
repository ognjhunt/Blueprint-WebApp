import type { JobAdvice, JobFacts } from "./jobAdvice";
import type { Goal } from "./checkModel";
import type { OfferJobType } from "./pilotOffers";

// Separate permission for private updates. See docs/legal/private-task-updates.md.
export const WAITLIST_VERSION = "task-waitlist-2026-12-23.v2";
export const WAITLIST_CONSENT = "When you sign up, Fullshift staff can review this request and email you about matches, questions and robot progress for this job. Companies won’t see your request. Stop and delete anytime.";
// v1 said "email you about matches for this job". A signup under it stays active, and stays limited to matches.
export const WAITLIST_VERSIONS = [WAITLIST_VERSION, "task-waitlist-2026-12-23.v1"] as const;
export const isWaitlistVersion = (version: unknown) => (WAITLIST_VERSIONS as readonly unknown[]).includes(version);
// Older forms and verified records retain the consent terms in force when submitted.
export const UPDATE_VERSION = "task-updates-2026-12-16.v1";
export const UPDATE_CONSENT = "We’ll save this privately. Once you verify your email, Fullshift staff can review your request and email you about matches. Companies won’t see it. Stop and delete anytime.";
// This permission is independent of the existing job alerts.
export const PROGRESS_VERSION = "job-progress-v1";
export const PROGRESS_CONSENT = "Also tell me about progress on this job before there’s a match. Up to once a month.";
export const ROUNDUP_VERSION = "robotics-monthly-2026-12-18.v1";
export const ROUNDUP_CONSENT = "Monthly roundup of new robot demos";
export const MATCH_HEADING = "What’s possible today";

// The answer belongs to the reviewed task, never to a count of available offers.
// Older checks carry no verdict. Do not try to infer one from free-form prose.
export function jobHeadline(advice?: JobAdvice, exceedsCapacity = false) {
  if (!advice?.verdict) return;
  const scope = advice.scope || advice.focus;
  if (advice.uncertain || advice.verdict === "unclear")
    return scope ? `We need more detail about ${scope}.` : "We need a little more detail.";
  if (exceedsCapacity) return advice.focus ? `Not at that pace for ${advice.focus}.` : "Not at that pace with your current setup.";
  switch (advice.verdict) {
    case "likely": return scope ? `Yes, ${scope} looks feasible.` : "Yes, this looks feasible.";
    case "partial": return scope ? `Partly. ${scope[0].toUpperCase() + scope.slice(1)} looks feasible.` : "A robot could do part of this job.";
    case "not_yet": return scope ? `Not yet for ${scope}.` : "Not quite yet.";
    case "longer_term": return scope ? `Probably not soon for ${scope}.` : "Probably not anytime soon.";
  }
}
export const MATCH_BUTTON = "Email me when a setup fits";
export const MATCH_INVITE = "Get updates on this job";
// With a setup we can deploy (deployableSetups.ts). The signup notice already covers questions about the job.
export const SETUP_INVITE = "Get your personalized deployment plan";
export const SETUP_LINE = "We’ll email you to check your daily volume and what work stays with your team. Then we’ll estimate the number of stations, installed cost and payback for your site. No purchase commitment.";
export const SETUP_BUTTON = "Request a deployment review";
// Who receives the setup and where it goes, asked once somebody has asked about it. The one place where a private request
// may hold a name, a phone and a street address, so it has its own permission, saved with the answers.
// v2 changes only the privacy inbox. Keep v1 on older answers and on forms opened before the switch.
export const DESTINATION_PERMISSION = "setup-destination-v2";
export const DESTINATION_PERMISSIONS = [DESTINATION_PERMISSION, "setup-destination-v1"] as const;
export const DESTINATION_NOTICE = "When you save, Fullshift staff can see this and use it to check that the setup fits and can be delivered. We don’t pass it to the makers or to any other company. We keep it with your request for up to a year. To delete both sooner, use the stop code in our email or write to privacy@fullshift.us.";
export type Destination = {
  name: string; contact: string; address: string; hours: string; spot: string;
  doorInches?: number; power?: boolean; internet?: boolean; permission: typeof DESTINATION_PERMISSIONS[number];
};
export const UPDATE_PRIVACY = "Unsubscribe anytime.";

export const CITY_MAX = 80;
// A city is a user-supplied location hint. Never infer it from a device or use
// it as the state coverage rule. Allow accented names, St. Louis and O’Fallon.
export const cleanCity = (value: string) => value.normalize("NFC").trim().replace(/ +/g, " ");
export const validCity = (value: string) => value.length <= CITY_MAX &&
  /^\p{L}(?:[\p{L}\p{M} ’'‐‑-]|\.(?= |$))*$/u.test(value);
export const UPDATE_BUTTON = "Get updates";

export function matchPromise(match?: string | false | null, _place?: string, benefit?: string, invitation?: string) {
  // A site's location is part of its private requirements. It is never a search for a local provider.
  if (match && invitation) return `We’ll email you when we can ${invitation}.`;
  if (!match) return "We haven’t verified a robot setup for this job yet. We’ll email you when we have one that fits.";
  const lead = benefit ? `Want to ${benefit}? ` : "";
  return `${lead}We’ll email you when we’ve verified that a robot can ${match}.`;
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
  progress?: typeof PROGRESS_VERSION;
  roundup?: typeof ROUNDUP_VERSION;
  /** The id of the setup shown with the "yes" when they asked about it (`deployableSetups.ts`). */
  setup?: string;
  destination?: Destination;
  email: string; state?: string; city?: string; criterion?: Criterion; consent: typeof UPDATE_VERSION | typeof WAITLIST_VERSIONS[number];
};
