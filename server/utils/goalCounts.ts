/**
 * Counts for the owner's goal (2026-12-06: as large a share as possible of robot deployments start on Fullshift): where
 * jobs and companies came from, approved companies that have not got in yet, how long a shared job waits for its first
 * answer, and how far each introduction went. Pure functions over records already read; `scripts/ops/outreach-counts.ts`
 * prints them and the staff job page shows the one that fits its line (`approvedNotYetIn`, `ownerTotals.ts`).
 *
 * Counts, states and dates only: never a name, an email, an address or anyone's own words. A source tag is Fullshift's
 * own campaign label or a website's host name, cleaned when it was stored and cleaned again here (`arrivalSource.ts`).
 */
import { cleanArrivalSource } from "../../client/src/lib/arrivalSource";
import { hasInternalTestCompanyMarker } from "./internalTestCompany";
import { isInternalTestJob } from "./internalTestJob";
import { companyMaySeeJobs, isApprovedDeploymentCompanyRecord } from "./companyTerms";
import { latestAnswerOf, outcomesOf, type IntroductionLike } from "./jobOutcomeGate";
import { isResponse, median } from "./marketplaceNumbers";
import { EARLIER_OUTCOME_STATES, OUTCOME_STATES, type OutcomeState } from "../../client/src/lib/jobOutcomeStates";
import { PILOT_OFFER_JOB_TYPES, type OfferJobType } from "../../client/src/lib/pilotOffers";
import { publishedOffersOf } from "./companyOffers";

type Data = Record<string, any>;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** One source as one tally key: `none`, or its values in a fixed order (`ref=…|utm_source=…|utm_medium=…|utm_campaign=…|from=host`). */
export function arrivalSourceKey(value: unknown): string {
  const source = cleanArrivalSource(value);
  if (!source) return "none";
  return [
    source.ref && `ref=${source.ref}`,
    source.utmSource && `utm_source=${source.utmSource}`,
    source.utmMedium && `utm_medium=${source.utmMedium}`,
    source.utmCampaign && `utm_campaign=${source.utmCampaign}`,
    source.referrerHost && `from=${source.referrerHost}`,
  ].filter(Boolean).join("|");
}

/** How many records came from each source. */
export function tallyBySource(sources: ReadonlyArray<unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const source of sources) { const key = arrivalSourceKey(source); out[key] = (out[key] ?? 0) + 1; }
  return out;
}

/** Applications (not the owner's invitations) and approved deployment companies (neither counts Fullshift's test company
 * or a technology partner, as `ownerTotals.ts` counts applications), and site jobs (not test jobs), each by source tag. */
export interface SourceCounts {
  applicationsBySource: Record<string, number>;
  approvedBySource: Record<string, number>;
  siteJobsBySource: Record<string, number>;
}

/**
 * The three tallies by source that `scripts/ops/outreach-counts.ts` prints and the owner's outreach page shows: over
 * `robotTeamAccess` records and `inboundRequests` records already read. Tags and counts only.
 */
export function sourceCounts(input: { access: ReadonlyArray<Data>; siteJobs: ReadonlyArray<Data> }): SourceCounts {
  return {
    applicationsBySource: tallyBySource(input.access.filter(record => record?.source !== "invite" && record?.partnerRole !== "technology"
      && !hasInternalTestCompanyMarker(record)).map(record => record?.arrivalSource)),
    approvedBySource: tallyBySource(input.access.filter(record => isApprovedDeploymentCompanyRecord(record)).map(record => record?.arrivalSource)),
    siteJobsBySource: tallyBySource(input.siteJobs.filter(job => !isInternalTestJob(job) && job?.request?.buyerType === "site_operator")
      .map(job => job?.context?.arrivalSource)),
  };
}

/** An approved deployment company that cannot see jobs yet: it has not accepted the current Terms signed in. */
export function isApprovedNotYetIn(record: Data | null | undefined): boolean {
  return Boolean(record) && isApprovedDeploymentCompanyRecord(record) && !companyMaySeeJobs(record);
}

const instantMs = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : null;
};

/**
 * Hours from a job being shared (its automatic send, `company_auto_send.sentAtIso`) to its first answer from a company
 * (`firstAnsweredAtIso` of the earliest response). `none` when no company answered; `unknown` when an answer's first time
 * is not on record or the share time is missing.
 */
export function shareToFirstAnswer(sharedAtIso: unknown, answers: ReadonlyArray<Data>):
  { state: "none" } | { state: "unknown" } | { state: "at"; hours: number } {
  const responses = answers.filter(isResponse);
  if (!responses.length) return { state: "none" };
  const shared = instantMs(sharedAtIso);
  const times = responses.map(answer => instantMs(answer.firstAnsweredAtIso));
  if (shared === null || times.some(time => time === null)) return { state: "unknown" };
  return { state: "at", hours: Math.max(0, Math.min(...(times as number[])) - shared) / HOUR_MS };
}

/** Over shared jobs: how many were answered, how many with no time on record, and the median hours to the first answer. */
export function shareToFirstAnswerNumbers(jobs: ReadonlyArray<{ sharedAtIso: unknown; answers: ReadonlyArray<Data> }>):
  { shared: number; answered: number; timeUnknown: number; medianHours: number | null } {
  const steps = jobs.map(job => shareToFirstAnswer(job.sharedAtIso, job.answers));
  const hours = steps.flatMap(step => step.state === "at" ? [step.hours] : []);
  const middle = median(hours);
  return { shared: jobs.length, answered: steps.filter(step => step.state !== "none").length,
    timeUnknown: steps.filter(step => step.state === "unknown").length,
    medianHours: middle === null ? null : Math.round(middle * 10) / 10 };
}

/**
 * The steps an introduction can reach, in order. An answer offered before 2026-11-25 counts at the step it meant:
 * "Still talking" and "Quote given" as met, "Going ahead" as a deployment agreed, "Installed" as a robot on site.
 */
export const FURTHEST_STATES = ["no_answer", "no_contact_yet", "met", "site_visit", "pilot_agreed", "robot_on_site",
  "robot_working", "robot_stopped"] as const;
export type FurthestState = (typeof FURTHEST_STATES)[number];
const STEP_OF: Partial<Record<OutcomeState, FurthestState>> = {
  no_contact_yet: "no_contact_yet", met: "met", site_visit: "site_visit", pilot_agreed: "pilot_agreed",
  robot_on_site: "robot_on_site", robot_working: "robot_working", robot_stopped: "robot_stopped",
  still_talking: "met", quote_given: "met", going_ahead: "pilot_agreed", installed: "robot_on_site",
};

/**
 * How far one introduction went, from either side's answers and the site's page marks (a visit, a deployment agreed), and
 * whether its latest answer is "Not going ahead". A cancelled introduction is `cancelled`.
 */
export function introductionFurthest(introduction: (IntroductionLike & { progress?: unknown }) | null | undefined):
  { furthest: FurthestState | "cancelled"; endedNotGoingAhead: boolean } {
  if (typeof introduction?.cancelledAtIso === "string") return { furthest: "cancelled", endedNotGoingAhead: false };
  let index = 0;
  const reach = (step: FurthestState | undefined) => { if (step) index = Math.max(index, FURTHEST_STATES.indexOf(step)); };
  for (const record of outcomesOf(introduction)) reach(STEP_OF[record.state]);
  const progress = introduction?.progress && typeof introduction.progress === "object" ? introduction.progress as Data : {};
  if (typeof progress.visitAtIso === "string") reach("site_visit");
  if (typeof progress.pilotAtIso === "string") reach("pilot_agreed");
  return { furthest: FURTHEST_STATES[index], endedNotGoingAhead: latestAnswerOf(introduction)?.state === "not_going_ahead" };
}

/** Introductions by furthest step, each step listed even at 0, then `cancelled`; and how many ended on "Not going ahead". */
export function introductionsByFurthestState(introductions: ReadonlyArray<(IntroductionLike & { progress?: unknown }) | null | undefined>):
  { byFurthest: Record<FurthestState | "cancelled", number>; endedNotGoingAhead: number } {
  const byFurthest = Object.fromEntries([...FURTHEST_STATES, "cancelled"].map(state => [state, 0])) as Record<FurthestState | "cancelled", number>;
  let endedNotGoingAhead = 0;
  for (const introduction of introductions) {
    const { furthest, endedNotGoingAhead: ended } = introductionFurthest(introduction);
    byFurthest[furthest] += 1;
    if (ended) endedNotGoingAhead += 1;
  }
  return { byFurthest, endedNotGoingAhead };
}

/**
 * Published offers (`pilotOffers/{companyId}`: offer 1 and `moreOffers`, each with its own `published`; a malformed offer
 * is skipped), not counting the internal test company. An offer counts once under each kind it takes, so `byKind` can sum
 * to more than `offers`. Every kind is listed, even at 0. `companies` counts a company with any published offer once.
 */
export function publishedOffersByKind(records: ReadonlyArray<{ id: string; data: Data }>, excludedCompanyIds: ReadonlySet<string>):
  { offers: number; companies: number; byKind: Record<OfferJobType, number> } {
  const byKind = Object.fromEntries(PILOT_OFFER_JOB_TYPES.map(kind => [kind, 0])) as Record<OfferJobType, number>;
  let offers = 0, companies = 0;
  for (const record of records) {
    if (excludedCompanyIds.has(record.id)) continue;
    const published = publishedOffersOf(record.data);
    if (!published.length) continue;
    companies += 1; offers += published.length;
    for (const offer of published) for (const kind of offer.body.kinds) byKind[kind] += 1;
  }
  return { offers, companies, byKind };
}

/** A job's start as milliseconds: a Firestore Timestamp, a Date or an ISO string; null when it is anything else. */
const startMs = (value: unknown): number | null => {
  const at = value instanceof Date ? value.getTime()
    : typeof value === "string" ? Date.parse(value)
    : value && typeof (value as Data).toMillis === "function" ? (value as Data).toMillis()
    : value && typeof (value as Data).toDate === "function" ? (value as Data).toDate()?.getTime?.() : NaN;
  return typeof at === "number" && Number.isFinite(at) ? at : null;
};

/**
 * Real site jobs (not test jobs; buyer type site operator, as `sourceCounts` reads them) started in the last 7 and 30 days,
 * rolling back from `nowMs` (a start slightly after it counts as in). A job whose start (`createdAt`) cannot be read is
 * counted in `startUnknown`, not dropped.
 */
export function realSiteJobsStarted(jobs: ReadonlyArray<Data>, nowMs: number): { last7Days: number; last30Days: number; startUnknown: number } {
  const out = { last7Days: 0, last30Days: 0, startUnknown: 0 };
  for (const job of jobs) {
    if (isInternalTestJob(job) || job?.request?.buyerType !== "site_operator") continue;
    const at = startMs(job?.createdAt);
    if (at === null) { out.startUnknown += 1; continue; }
    if (at > nowMs - 7 * DAY_MS) out.last7Days += 1;
    if (at > nowMs - 30 * DAY_MS) out.last30Days += 1;
  }
  return out;
}

const STATE_ORDER: readonly OutcomeState[] = [...OUTCOME_STATES, ...EARLIER_OUTCOME_STATES];

/**
 * Well-formed outcome answers by UTC day (`YYYY-MM-DD` of the answer's time, days ascending) and state (in the order of
 * `OUTCOME_STATES`, then the earlier ones; only states that occur). An answer whose time does not parse is left out.
 * State and day only: no side, reason or id.
 */
export function outcomeAnswersByDay(introductions: ReadonlyArray<IntroductionLike | null | undefined>):
  { answers: number; byDay: Record<string, Partial<Record<OutcomeState, number>>> } {
  const tally = new Map<string, Map<OutcomeState, number>>();
  let answers = 0;
  for (const introduction of introductions) {
    for (const record of outcomesOf(introduction)) {
      const at = Date.parse(record.atIso);
      if (!Number.isFinite(at)) continue;
      const day = new Date(at).toISOString().slice(0, 10), states = tally.get(day) ?? new Map<OutcomeState, number>();
      states.set(record.state, (states.get(record.state) ?? 0) + 1); tally.set(day, states); answers += 1;
    }
  }
  const byDay: Record<string, Partial<Record<OutcomeState, number>>> = {};
  for (const day of [...tally.keys()].sort())
    byDay[day] = Object.fromEntries(STATE_ORDER.filter(state => tally.get(day)!.has(state)).map(state => [state, tally.get(day)!.get(state)!]));
  return { answers, byDay };
}
