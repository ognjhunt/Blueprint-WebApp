/**
 * What the other side reads of a person's own words, shown to that person (2026-11-24): the site sees, on its own job
 * page, exactly what deployment companies read of its sentence, its success rule and its replies, with names,
 * addresses and contact details taken out (`server/utils/freeTextScreening.ts`). No step to confirm: the site reads it
 * and changes its words if it wants to.
 */
import { isJobSummaryFields, type JobSummaryFields } from "./jobSummaryLine";

/** One piece of the site's words as companies read it, `pending` while names and contact details are taken out (with
 * `checkFailed` once three passes failed on these exact words, F-10), or `limit` when the job reached its limit on
 * preparing words (`server/utils/freeTextScreening.ts`). */
export type CompaniesReadText = { text: string } | { pending: true; checkFailed?: true } | { limit: true };
/**
 * The job's summary line as companies read it beside the sentence (`client/src/lib/jobSummaryLine.ts`), with the digest
 * of the text it was picked from, which the site's "Wrong? Remove it" names.
 */
export type CompaniesReadSummary = JobSummaryFields & { key: string };
export interface CompaniesReadSiteWords { sentence?: CompaniesReadText; successRule?: CompaniesReadText; summary?: CompaniesReadSummary;
  /** The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), one of its answers; absent for any kind. */
  robotsWanted?: import("./robotKinds").RobotKind[];
  /** The job's start and end date (owner, 2026-12-08; `jobDates.ts`), one of its answers; absent when none. */
  dates?: import("./jobDates").JobDates }

export function isCompaniesReadSummary(value: unknown): value is CompaniesReadSummary {
  const key = value && typeof value === "object" ? (value as { key?: unknown }).key : undefined;
  return isJobSummaryFields(value) && typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
}

export function isCompaniesReadText(value: unknown): value is CompaniesReadText {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (typeof item.text === "string" && item.text.length > 0) || item.pending === true || item.limit === true;
}

/** A malformed `summary` does not refuse the view: the summary alone is not shown (`isCompaniesReadSummary`). */
export function isCompaniesReadSiteWords(value: unknown): value is CompaniesReadSiteWords {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const view = value as Record<string, unknown>;
  return (view.sentence === undefined || isCompaniesReadText(view.sentence))
    && (view.successRule === undefined || isCompaniesReadText(view.successRule));
}

export const COMPANIES_READ_TITLE = "What companies read";
export const COMPANIES_READ_SENTENCE_LABEL = "Your job";
export const COMPANIES_READ_SUCCESS_LABEL = "What counts as done";
/** Under the words: what is taken out, and how to change them. */
export const COMPANIES_READ_LINE = "We take names, addresses and contact details out of your words before companies read them. "
  + "To change what they read, change your job description.";
/** In place of the words while they are being prepared: companies read none of them until then. */
export const COMPANIES_READ_PENDING = "Companies do not see these words yet. We are taking names, addresses and contact details out of them first.";
/**
 * In place of the line above once three passes failed on the same words (F-10, owner 2026-11-29): some words can never
 * pass, so the site is told plainly, and that rewording may help. Changed words start again at the line above.
 */
export const COMPANIES_READ_NOT_CHECKED = "We could not check these words yet. Companies do not see them. Rewording may help.";
/**
 * In place of words held at a limit (a review of PR #1437): said as it is, never "being prepared". "A limit" is true
 * of each (the writer's, the job's, or the job's spending cap); the admin job page names which.
 */
export const COMPANIES_READ_LIMIT = "Companies do not see these words: we reached a limit on checking words for names and contact details.";

/** Under the site's reply to a company's question. */
export const replyAsReadLine = (alias: string) => `This is your reply as ${alias} reads it, with names and contact details taken out.`;
export const replyPendingLine = (alias: string) => `${alias} sees your reply once we have taken names and contact details out of it.`;
/** A reply that held only contact details (stress test round 2, 2026-11-24): the company would read nothing of it. */
export const SITE_REPLY_ONLY_CONTACT_DETAILS = "Companies do not see phone numbers, emails or other contact details in a reply. "
  + "They get yours only when you agree to meet. Add a detail about the job, such as a size, rate, or requirement.";

/** On a company's page, in place of the site's reply while it is being prepared. */
export const SITE_REPLY_BEING_PREPARED = "The site replied. You can read it here once we have taken names and contact details out of it.";
export const SITE_REPLY_LIMIT = "The site replied, but its reply can't be shown: we reached a limit on checking words for names and contact details.";
/** On a company's page, in place of a success rule the site gave that cannot be shown yet. */
export const SUCCESS_RULE_CANT_BE_SHOWN = "What counts as done can't be shown right now.";
/** On the site's page, under a company's answer whose words are being prepared. */
export const COMPANY_WORDS_BEING_PREPARED = "Their words show here once we have taken names and contact details out of them.";
export const COMPANY_WORDS_LIMIT = "Their words are not shown: we reached a limit on checking words for names and contact details.";
export const replyLimitLine = (alias: string) => `${alias} does not see your reply: we reached a limit on checking words for names and contact details.`;
