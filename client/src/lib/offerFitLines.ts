/**
 * Why a deployment offer fits a job, and what to check on the visit (spec 2026-12-09, "AI in the middle", part D). Plain
 * code, no model: the fit rule's own checks that passed (`pilotOfferFit`, read, never changed), each as one line with the
 * offer's side in the words the offer card uses and the job's side in the site's own words where the job holds them (a
 * fact's stored source words, `fromDescription`), else the label of its answer. A company reads the site's words only where
 * they are in the screened text it is already sent (`quoteInDescription`); a site's name, street address and contact
 * details are in no line. Then what is still open: each limit the job does not say (or says "Not sure" to), and each thing
 * the offer asks the site for that the site has not said it has (`siteHasForOffer`). No score, no rank, no count of matches.
 *
 * On an older job listed as its card only (`job.card`) the site's answers were not shared: "Why it fits" keeps only the kind
 * of job, which the card shows, and there is no visit check, since "has not said" would be untrue (fix wave 2, F4).
 *
 * The site may also read one line of the company's own past work for the same kind of job, labelled as its own claim, only
 * where its past work is already public (`pilotOfferStatementLists`). A company is never sent a past-work line.
 */
import { jobFactLabel, jobFactNumber, type JobFactKey } from "./jobFacts";
import { pilotJobTypeOf, type PilotFit, type PilotFitJob } from "./pilotOfferFit";
import {
  PILOT_FIT_FACTS, PILOT_HOURS_LIMIT_LABELS, PILOT_OFFER_JOB_TYPE_LABELS, PILOT_RATE_LIMIT_LABELS, PILOT_SIZE_LIMIT_LABELS, kg,
  statesInWords, type PilotFitFact, type PilotOfferBody,
} from "./pilotOffers";
import { quoteInDescription } from "./descriptionFacts";
import { siteHasForOffer } from "./siteFactsForOffer";
import { offerMeetsRobotPreference } from "./robotPreference";
import { ROBOT_KIND_LABELS, type RobotKind } from "./robotKinds";
import type { PastWorkEntry } from "./companyProfiles";

export type FitReader = "site" | "company";
/** Sentences ready to show, built for one reader. */
export interface FitLines { why: string[]; checks: string[]; pastWork?: string }
export const WHY_IT_FITS_HEADING = "Why it fits";
export const VISIT_CHECKS_HEADING = "What to check on the visit";

/** The four limits a site answers, in the fit rule's order. */
type LimitFact = "weight" | "size" | "hours" | "rate";
const LIMIT_FACTS: readonly LimitFact[] = ["weight", "size", "hours", "rate"];
const isLimitFact = (fact: PilotFitFact): fact is LimitFact => (LIMIT_FACTS as readonly string[]).includes(fact);
/** Each limit's name in a check line. */
const LIMIT_NAMES: Readonly<Record<LimitFact, string>> = { weight: "The weight of the heaviest item",
  size: "The size of the largest item", hours: "How many hours a day the job runs", rate: "How often the job is done" };

/** Whether the offer has this limit at all. */
function offerHasLimit(offer: PilotOfferBody, fact: LimitFact): boolean {
  switch (fact) {
    case "weight": return offer.limits.maxKg !== null;
    case "size": return offer.limits.maxSide !== null;
    case "hours": return offer.limits.minHours !== null;
    case "rate": return Boolean(offer.limits.minRate);
  }
}

/** The offer's side of a limit, in the words its card uses ("up to 25 kg", "jobs that run at least one shift a day"). */
function limitInWords(offer: PilotOfferBody, fact: LimitFact): string {
  switch (fact) {
    case "weight": return `up to ${kg(offer.limits.maxKg!)}`;
    case "size": return `items ${PILOT_SIZE_LIMIT_LABELS[offer.limits.maxSide!]}`;
    case "hours": return `jobs that run ${PILOT_HOURS_LIMIT_LABELS[offer.limits.minHours!]}`;
    case "rate": return `jobs done ${PILOT_RATE_LIMIT_LABELS[offer.limits.minRate!]}`;
  }
}

/** The answers each limit reads; a stored "Not sure" in one of them, with no answer, is said as not sure. */
const LIMIT_KEYS: Readonly<Record<LimitFact, readonly JobFactKey[]>> = { weight: ["maxLoadedWeightKg", "weight"], size: ["size"],
  hours: ["hours"], rate: ["perHour", "peakPerMinute"] };
const saidNotSure = (job: PilotFitJob, fact: LimitFact): boolean =>
  LIMIT_KEYS[fact].some(key => (job.facts as Record<string, unknown> | null | undefined)?.[key] === "unsure");

/** A label placed inside a sentence: its first letter in lower case ("Under 30 cm (1 ft)" reads "under 30 cm (1 ft)"). */
const inSentence = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** A kind of robot inside a sentence, with its article: "a humanoid", "an arm on a mobile base", "a robot of another kind". */
export function robotInSentence(kind: RobotKind): string {
  if (kind === "other") return "a robot of another kind";
  const label = inSentence(ROBOT_KIND_LABELS[kind]);
  return `${/^[aeiou]/.test(label) ? "an" : "a"} ${label}`;
}

/**
 * An answer as a sentence says it, in its own unit: the rate as "60 to 300 times an hour", a busiest rate as
 * "at the busiest, 3 items a minute", every other label in lower case. Null for no answer or "Not sure".
 */
function answerInSentence(key: JobFactKey, code: unknown): string | null {
  if (typeof code !== "string" || code === "unsure") return null;
  if (key === "peakPerMinute") {
    const perMinute = jobFactNumber("peakPerMinute", code);
    return perMinute === null ? null : `at the busiest, ${perMinute} ${perMinute === 1 ? "item" : "items"} a minute`;
  }
  const label = jobFactLabel(key, code);
  if (!label) return null;
  return key === "perHour" ? `${inSentence(label)} times an hour` : inSentence(label);
}

/**
 * The job's side of a limit the rule checked: the answer it read (the typed weight before the weight range, the times an
 * hour before the busiest rate per minute) and that answer's stored source words, when it has them.
 */
function jobSideOf(job: PilotFitJob, fact: LimitFact): { answer: string; words: string | null } | null {
  const facts = (job.facts ?? {}) as Record<string, unknown>;
  const from = (job.facts?.fromDescription ?? {}) as Record<string, unknown>;
  const read = (key: JobFactKey) => {
    const answer = answerInSentence(key, facts[key]);
    if (!answer) return null;
    const words = typeof from[key] === "string" && (from[key] as string).trim() ? from[key] as string : null;
    return { answer, words };
  };
  switch (fact) {
    case "weight": return read("maxLoadedWeightKg") ?? read("weight");
    case "size": return read("size");
    case "hours": return read("hours");
    case "rate": return read("perHour") ?? read("peakPerMinute");
  }
}

/**
 * The rule's checks that passed. The kind of job when the job has one and the offer takes it; weight, size, hours and rate
 * when the offer has that limit and the fact is not in `fit.unknown`; region when the job has a state; robot when the site
 * asked for a kind and the offer has one. Empty when `fit.fits` is false.
 */
export function fitPassedFacts(offer: PilotOfferBody, job: PilotFitJob, offerRobots: readonly RobotKind[], fit: PilotFit): PilotFitFact[] {
  if (!fit.fits) return [];
  return PILOT_FIT_FACTS.filter(fact => {
    if (fit.unknown.includes(fact)) return false;
    if (isLimitFact(fact)) return offerHasLimit(offer, fact);
    switch (fact) {
      case "job_type": {
        const type = pilotJobTypeOf(job.kind, job.taskFamily, job.descriptionKind ?? null);
        return type !== null && offer.kinds.includes(type);
      }
      case "region": return job.usState !== null;
      case "robot": return Boolean(job.robotKinds?.length) && offerRobots.length > 0
        && offerMeetsRobotPreference(offerRobots, job.robotKinds) === "yes";
    }
    return false;
  });
}

/**
 * The answer behind each thing an offer asks for, and the answers that mean the site has none of it ("None nearby", "No
 * network there"). Any other answer short of the offer ("Less than a parking space", "Wired only") is said as the answer.
 */
const PROVIDE_ANSWERS: Readonly<Record<string, { key: JobFactKey; none: readonly string[] }>> = {
  floor_space: { key: "floorSpace", none: [] }, power: { key: "power", none: ["none_near"] }, wifi: { key: "network", none: ["none"] },
};

/** One line of "Why it fits", or null when the job's side cannot be said. */
function whyLine(fact: PilotFitFact, reader: FitReader, offer: PilotOfferBody, job: PilotFitJob, offerRobots: readonly RobotKind[],
  shownWords: string | undefined): string | null {
  const site = reader === "site";
  if (isLimitFact(fact)) {
    const side = jobSideOf(job, fact);
    if (!side) return null;
    const head = site ? `They take ${limitInWords(offer, fact)}.` : `Your offer takes ${limitInWords(offer, fact)}.`;
    // The site's own words: to the site whenever the job holds them; to a company only where its screened text holds them.
    const quote = side.words && (site || (typeof shownWords === "string" && quoteInDescription(side.words, shownWords))) ? side.words : null;
    if (quote) return `${head} ${site ? "You said" : "The site said"}: “${quote}”`;
    return `${head} ${site ? "You answered" : "The site answered"}: ${side.answer}.`;
  }
  switch (fact) {
    case "job_type": {
      // Only the kind this job is, never the offer's other kinds.
      const type = pilotJobTypeOf(job.kind, job.taskFamily, job.descriptionKind ?? null);
      if (type === null) return null;
      const kind = inSentence(PILOT_OFFER_JOB_TYPE_LABELS[type]);
      return site ? `They take jobs like yours: ${kind}.` : `Your offer takes jobs like this one: ${kind}.`;
    }
    case "region": return site ? `They work in ${statesInWords(offer.limits.states)}, where your job is.`
      : `Your offer covers ${statesInWords(offer.limits.states)}, where this job is.`;
    case "robot": {
      const kind = offerRobots.find(robot => job.robotKinds?.includes(robot));
      if (!kind) return null;
      return site ? `They use ${robotInSentence(kind)}, a kind of robot you asked for.`
        : `Your offer uses ${robotInSentence(kind)}, a kind of robot the site asked for.`;
    }
  }
  return null;
}

/** The newest past-work line of the job's kind, as the site reads it; null when there is none. */
function pastWorkLine(job: PilotFitJob, pastWork: readonly PastWorkEntry[]): string | null {
  const type = pilotJobTypeOf(job.kind, job.taskFamily, job.descriptionKind ?? null);
  if (!type) return null;
  const newest = pastWork.filter(entry => entry.kind === type).reduce<PastWorkEntry | null>((best, entry) =>
    !best || entry.year > best.year ? entry : best, null);
  return newest ? `They say they have done this before: “${newest.line}” (${newest.year}). Their own claim; Blueprint has not checked it.` : null;
}

/**
 * `shownWords` is the screened description a company reads; it is given only for the company. A site's own words are
 * quoted only when the fact has stored source words and, for a company, `quoteInDescription(words, shownWords)` holds;
 * otherwise the answer's label is used. Null when there is nothing to show.
 */
export function fitLinesFor(input: { reader: FitReader; offer: PilotOfferBody; job: PilotFitJob; offerRobots: readonly RobotKind[];
  fit: PilotFit; shownWords?: string; pastWork?: readonly PastWorkEntry[]; pastWorkPublic?: boolean }): FitLines | null {
  const { reader, offer, job, offerRobots, fit } = input;
  if (!fit.fits) return null;
  const site = reader === "site";
  const card = job.card === true;
  const why = fitPassedFacts(offer, job, offerRobots, fit).filter(fact => !card || fact === "job_type")
    .map(fact => whyLine(fact, reader, offer, job, offerRobots, input.shownWords)).filter((line): line is string => Boolean(line));
  const checks: string[] = [];
  for (const fact of card ? [] : LIMIT_FACTS) {
    if (!fit.unknown.includes(fact) || !offerHasLimit(offer, fact)) continue;
    const head = site ? `${LIMIT_NAMES[fact]}: they take ${limitInWords(offer, fact)}` : `${LIMIT_NAMES[fact]}: your offer takes ${limitInWords(offer, fact)}`;
    // A weight range only partly under the limit is an answer: the line says what the site said, never that it said nothing.
    const said = fact === "weight" && fit.weightPartly ? jobSideOf(job, "weight")?.answer ?? null : null;
    if (said) checks.push(site ? `${head}, and you said ${said}.` : `${head}, and the site said ${said}.`);
    else if (saidNotSure(job, fact)) checks.push(site ? `${head}, and you said you are not sure.` : `${head}, and the site said it is not sure.`);
    else checks.push(site ? `${head}, and your job does not say.` : `${head}, and the site has not said.`);
  }
  for (const entry of card ? [] : siteHasForOffer(offer.terms.siteProvides, (job.facts ?? {}) as Record<string, unknown>)) {
    if (entry.has === "has") continue;
    const head = site ? `${entry.label}: they ask you to provide it` : `${entry.label}: your offer asks the site for it`;
    // The site said it has none: said so. Less than asked: its own answer. Not sure, or no answer: the sentence for an open point.
    if (entry.has === "has_not") {
      const asked = PROVIDE_ANSWERS[entry.item];
      const code = asked ? (job.facts as Record<string, unknown> | undefined)?.[asked.key] : undefined;
      const answer = asked && typeof code === "string" && !asked.none.includes(code) ? answerInSentence(asked.key, code) : null;
      if (answer) checks.push(site ? `${head}, and you said: ${answer}.` : `${head}, and the site said: ${answer}.`);
      else checks.push(site ? `${head}, and you said you do not have it.` : `${head}, and the site said it does not have it.`);
    } else checks.push(site ? `${head}.` : `${head}, and the site has not said it has it.`);
  }
  const pastWork = site && input.pastWorkPublic === true ? pastWorkLine(job, input.pastWork ?? []) : null;
  if (!why.length && !checks.length && !pastWork) return null;
  return { why, checks, ...(pastWork ? { pastWork } : {}) };
}

const FIT_LINES_MAX = 8;
const FIT_LINE_MAX_CHARS = 400;
const isLine = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= FIT_LINE_MAX_CHARS;
const linesOf = (value: unknown): string[] => Array.isArray(value) ? value.filter(isLine).slice(0, FIT_LINES_MAX) : [];

/** What a page accepts from the server: arrays of strings (each at most 400 characters, at most 8), else undefined. */
export function sanitizeFitLines(raw: unknown): FitLines | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const value = raw as Record<string, unknown>;
  const why = linesOf(value.why), checks = linesOf(value.checks);
  const pastWork = isLine(value.pastWork) ? value.pastWork : undefined;
  if (!why.length && !checks.length && !pastWork) return undefined;
  return { why, checks, ...(pastWork ? { pastWork } : {}) };
}
