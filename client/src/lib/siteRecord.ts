/**
 * A site's record on Blueprint, as a deployment company reading one of its jobs sees it (spec 2026-12-09, "The site profile
 * comes back"; counted by `server/utils/siteRecord.ts`). Numbers, one month and one label only: never the site's name,
 * address or contact details, a job, a company or a single company's answer. Counted only from jobs posted under Terms
 * that say a company sees it (`termsCoverSiteRecord`); "would work with them again" only as a count of at least
 * `MIN_ANSWERS_SHOWN` answers.
 */
import { MIN_ANSWERS_SHOWN, type CountOf } from "./deploymentRecord";
import { SITE_RECORD_VERSION, legalEffectiveDate } from "./legalAcceptance";

export type SiteLooksWithin = "day" | "three_days" | "week";

export interface SiteRecord {
  /** The site's jobs counted (its own, under Terms that cover the record, at most the scan's cap). */
  jobsPosted: number;
  /** The month of the first of them, `YYYY-MM`; absent unless every job of the site that was found is counted. */
  sinceIso?: string;
  /** Companies the site met (an introduction that stands), each once. */
  companiesMet: number;
  /** Those introductions the site marked as a site visit. */
  visits: number;
  /** Deployments agreed on the jobs counted (the same jobs as the three numbers above). */
  deployments: number;
  /** How quickly the site usually looks at an application; absent when it cannot be said. */
  looksWithin?: SiteLooksWithin;
  /** How many companies said they would work with the site again, of how many answered; only with `m >= 3`. */
  wouldWorkAgain?: CountOf;
}

export const SITE_LOOKS_LINES = {
  day: "Usually looks at an application within a day",
  three_days: "Usually looks at an application within 3 days",
  week: "Usually looks at an application within a week",
} as const satisfies Record<SiteLooksWithin, string>;

export const SITE_RECORD_HEADING = "This site on Blueprint";
/**
 * The note under the record says since when: the day the Terms that cover the record took effect, read from the version's
 * own date (`legalEffectiveDate`), so it follows if that date moves. An agent's draft (fix wave 2, F2).
 */
export const SITE_RECORD_NOTE = `Counted since ${legalEffectiveDate(SITE_RECORD_VERSION)}, from what this site and the companies it met pressed on Blueprint. Blueprint has not checked what happened on site.`;
export const SITE_IDENTITY_NOTE = "Name, street address and contact details are shared only when you both agree to meet.";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const count = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isLooksWithin = (value: unknown): value is SiteLooksWithin => typeof value === "string" && Object.hasOwn(SITE_LOOKS_LINES, value);

/**
 * A record as a page may show it, or null; never throws. Null without a whole count of jobs (at least one), companies met,
 * visits and deployments. A malformed month, an unknown label, and a count of fewer than `MIN_ANSWERS_SHOWN` answers or
 * one that does not add up are dropped and the rest kept. Nothing but these fields is kept.
 */
export function sanitizeSiteRecord(value: unknown): SiteRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const { jobsPosted, companiesMet, visits, deployments } = raw;
  if (!count(jobsPosted) || jobsPosted < 1 || !count(companiesMet) || !count(visits) || !count(deployments)) return null;
  const again = raw.wouldWorkAgain && typeof raw.wouldWorkAgain === "object" ? raw.wouldWorkAgain as Record<string, unknown> : null;
  const wouldWorkAgain = again && count(again.n) && count(again.m) && again.m >= MIN_ANSWERS_SHOWN && again.n <= again.m
    ? { n: again.n, m: again.m } : null;
  return { jobsPosted, ...(typeof raw.sinceIso === "string" && MONTH.test(raw.sinceIso) ? { sinceIso: raw.sinceIso } : {}),
    companiesMet, visits, deployments, ...(isLooksWithin(raw.looksWithin) ? { looksWithin: raw.looksWithin } : {}),
    ...(wouldWorkAgain ? { wouldWorkAgain } : {}) };
}
