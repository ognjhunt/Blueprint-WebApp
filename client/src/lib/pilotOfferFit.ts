/**
 * Whether a site's job fits a company's pilot offer on paper (owner, 2026-11-28). A pure rule, no model: what the site
 * said and the kind of job, against what the company says it takes. Never an estimate from the video for a limit.
 *
 * An offer is ruled out only on a stated answer that cannot fit (an item heavier than the company takes, a state it does
 * not work in, a job done less often than the smallest job it takes, owner-approved 2026-11-30). "Not sure", or no answer, is `unknown`: the offer is still shown, with a plain line, and is never ruled
 * out for it. That keeps it flagged, not stopped.
 */
import { KINDS_OF_JOB_TYPE, WEIGHT_RANGE_KG, isJobFactCode, jobFactNumber, weightLowerBoundKg, type JobFacts,
  type ReaderJobKind } from "./jobFacts";
import { HOURS_ORDER, RATE_ORDER, SIZE_ORDER, type DescriptionOfferJobType, type OfferJobType, type PilotFitFact,
  type PilotOfferBody } from "./pilotOffers";
import type { RobotKind } from "./robotKinds";
import { offerMeetsRobotPreference } from "./robotPreference";

/** The job's facts the rule reads, built on the server from the job's record. */
export interface PilotFitJob {
  /** The video reading's kind of job, or null. */
  kind: ReaderJobKind | null;
  /** The keyword job type (`anonymizedOpportunityDraft`), "" when none. */
  taskFamily: string;
  /**
   * The more exact kind the job's brief read from the site's description (folding laundry, sorting, packing and kitting,
   * food portioning; `descriptionKind` in `jobBrief.ts`), or null/absent. Read only where the video reading names no kind
   * or only "other" (`pilotJobTypeOf`).
   */
  descriptionKind?: DescriptionOfferJobType | null;
  /** The site's own answers to the quick questions. */
  facts: Partial<JobFacts> | null;
  /** The job's US state code, from the place the site gave under the statement that shares it; null when not on record. */
  usState: string | null;
  /**
   * The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), from the job's record; empty or absent:
   * any kind, and the offer's robots are not read.
   */
  robotKinds?: readonly RobotKind[];
}

/** A stated fact that cannot fit; `robot`: the offer lists robots, and none of the kinds the site wants. */
export type PilotNoFitReason = PilotFitFact;
export interface PilotFit {
  fits: boolean;
  /** Facts the rule could not check: shown with the offer, never a reason to leave it out. */
  unknown: PilotFitFact[];
  /** The first stated fact that cannot fit, or null. */
  why: PilotNoFitReason | null;
  /** The site's weight answer is a range only partly under the company's limit (said, not ruled out). */
  weightPartly?: true;
}

/**
 * The job's type as an offer names it. The more exact kind the job's brief read from the description (folding laundry,
 * sorting, packing and kitting, food portioning) first, but only while the video reading names no kind or only "other":
 * a reading that names one of its own kinds still wins. Then Unloading and Cleaning win over the reading's kind, as the
 * visit list already lets a keyword type win (`visitMustConfirm`); else the reading's kind; else the kind the keyword
 * type is a case of, when it is one kind only. Null when nothing says.
 */
export function pilotJobTypeOf(kind: ReaderJobKind | null, taskFamily: string,
  descriptionKind: DescriptionOfferJobType | null = null): OfferJobType | null {
  if (descriptionKind && (kind === null || kind === "other")) return descriptionKind;
  if (taskFamily === "Unloading") return "unloading";
  if (taskFamily === "Cleaning") return "cleaning";
  if (kind) return kind;
  const kinds = KINDS_OF_JOB_TYPE[taskFamily];
  return kinds?.length === 1 ? kinds[0] : null;
}

/** A stated code's place in its order, or null for no answer, "Not sure" or anything unknown. */
const placeOf = (order: readonly string[], code: unknown) => typeof code === "string" && order.includes(code) ? order.indexOf(code) : null;

/**
 * The job's rate as a place in `RATE_ORDER`: its times-an-hour answer, else its busiest items per minute times 60 in the
 * same bands (under 60, 60 to 300, more than 300); null when the site gave neither.
 */
function rateBandOf(facts: Partial<JobFacts> | null): number | null {
  const stated = placeOf(RATE_ORDER, facts?.perHour);
  if (stated !== null) return stated;
  const perMinute = jobFactNumber("peakPerMinute", facts?.peakPerMinute);
  if (perMinute === null) return null;
  const perHour = perMinute * 60;
  return perHour < 60 ? 0 : perHour <= 300 ? 1 : 2;
}

/**
 * `offerRobots`: the robots this one offer uses (`offerRobotKinds`: its own, else its company's as saved), as the server
 * reads them for matching (`offerRobotsForFit` in `server/utils/companyOffers.ts`). Read only when the site wants a kind;
 * none listed is `unknown` on robots, never a reason to leave the offer out.
 */
export function pilotOfferFit(offer: PilotOfferBody, job: PilotFitJob, offerRobots: readonly RobotKind[]): PilotFit {
  const unknown: PilotFitFact[] = [];
  let why: PilotNoFitReason | null = null;
  let weightPartly = false;
  const rule = (fact: PilotNoFitReason) => { why ??= fact; };

  // The kind of job.
  const type = pilotJobTypeOf(job.kind, job.taskFamily, job.descriptionKind ?? null);
  if (type === null) unknown.push("job_type");
  else if (!offer.kinds.includes(type)) rule("job_type");

  // Weight: the heaviest item the site typed, else its weight range. Out only when even the range's lower end is over.
  const maxKg = offer.limits.maxKg;
  if (maxKg !== null) {
    const typed = jobFactNumber("maxLoadedWeightKg", job.facts?.maxLoadedWeightKg);
    const lower = weightLowerBoundKg(job.facts);
    const code = job.facts?.weight;
    // The range's upper end: a number, null for "Over 30 kg", undefined for no answer or "Not sure".
    const upper = code && isJobFactCode("weight", code) ? WEIGHT_RANGE_KG[code]?.upper : undefined;
    // Compared to two decimals, as a limit typed in pounds is stored: a site's "40lb" is not over a company's 40 lb.
    if (typed !== null) { if (Math.round(typed * 100) > Math.round(maxKg * 100)) rule("weight"); }
    else if (lower !== null && lower > maxKg) rule("weight");
    else if (lower === null || upper === undefined) unknown.push("weight");
    else if (upper === null || upper > maxKg) { unknown.push("weight"); weightPartly = true; }
  }

  // Size: the site's size band against the largest the company takes.
  if (offer.limits.maxSide !== null) {
    const site = placeOf(SIZE_ORDER, job.facts?.size);
    if (site === null) unknown.push("size");
    else if (site > SIZE_ORDER.indexOf(offer.limits.maxSide)) rule("size");
  }

  // Hours: the site's working day against the shortest the company takes.
  if (offer.limits.minHours !== null) {
    const site = placeOf(HOURS_ORDER, job.facts?.hours);
    if (site === null) unknown.push("hours");
    else if (site < HOURS_ORDER.indexOf(offer.limits.minHours)) rule("hours");
  }

  // The smallest job by rate (owner-approved, 2026-11-30): the site's times-an-hour answer, else its busiest rate per minute
  // (if even the busiest is below the limit, the job is). Out only on a stated answer; none is flagged, never ruled out.
  if (offer.limits.minRate) {
    const site = rateBandOf(job.facts);
    if (site === null) unknown.push("rate");
    else if (site < RATE_ORDER.indexOf(offer.limits.minRate)) rule("rate");
  }

  // Place: the job's US state against where the company works. No state on record, or an offer that does not say where it
  // works (first-yes design, 2026-12-14): shown, flagged, never ruled out.
  const states = offer.limits.states;
  if (job.usState === null || states === "not_stated") unknown.push("region");
  else if (states !== "all_us" && !states.includes(job.usState)) rule("region");

  // The kind of robot (owner, 2026-12-01: "lets go with your recs"): a job whose site picked one or more kinds does not fit
  // an offer that lists only other kinds. An offer that lists no robot, at the offer or at its company, is `unknown` on
  // robots (owner, 2026-12-02: remove friction), as an answer the site has not given is: shown, with "Robots not listed.",
  // never ruled out. A job whose site wants any kind never reads the offer's robots.
  const robots = offerMeetsRobotPreference(offerRobots, job.robotKinds);
  if (robots === "unknown") unknown.push("robot");
  else if (robots === "no") rule("robot");

  return { fits: why === null, unknown, why, ...(weightPartly ? { weightPartly: true as const } : {}) };
}
