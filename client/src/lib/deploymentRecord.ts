/**
 * How a stopped deployment ended (spec 2026-12-09, "Marks"), read by the client and the server.
 *
 * Where both sides agreed the final terms under the `.2` statements (`finalTermsShowsEnding`), a "Stopped" mark carries
 * how it ended (`STOPPED_ENDINGS`) and, after "It stopped early", one reason from a list shared by both sides
 * (`STOPPED_EARLY_REASONS`); "Rather not say" records no reason (`RATHER_NOT_SAY_LABEL`). Each side's latest stopped
 * mark is read together (`stoppedReading`), and what a side recorded is a line under the deployment (`recordedLine`).
 */
import { isoDateMs } from "./finalTerms";

const DAY_MS = 86_400_000;

export const STOPPED_ENDINGS = [
  { code: "agreed_length", label: "It ran its agreed length" },
  { code: "early", label: "It stopped early" },
] as const;
export type StoppedEnding = (typeof STOPPED_ENDINGS)[number]["code"];

export const STOPPED_EARLY_REASONS = [
  { code: "not_good_enough", label: "The robot could not do the job well enough" },
  { code: "broke_down", label: "It broke down too often" },
  { code: "site_conditions", label: "The site could not give the robot what it needed" },
  { code: "needs_changed", label: "The job or the site's needs changed" },
  { code: "cost", label: "Cost" },
  { code: "safety", label: "A safety concern" },
  { code: "other", label: "Something else" },
] as const;
export type StoppedEarlyReason = (typeof STOPPED_EARLY_REASONS)[number]["code"];

/** "How did it end?", asked when "Stopped" is pressed under `.2` terms. */
export const STOPPED_ENDING_QUESTION = "How did it end?";
/** Asked after "It stopped early". */
export const STOPPED_EARLY_QUESTION = "Why? Press one.";

/** The codes alone, as a non-empty tuple (for a route's schema). */
export const STOPPED_ENDING_CODES = STOPPED_ENDINGS.map(item => item.code) as [StoppedEnding, ...StoppedEnding[]];
export const STOPPED_EARLY_REASON_CODES = STOPPED_EARLY_REASONS.map(item => item.code) as [StoppedEarlyReason, ...StoppedEarlyReason[]];

export const isStoppedEnding = (value: unknown): value is StoppedEnding => STOPPED_ENDINGS.some(item => item.code === value);
export const isStoppedEarlyReason = (value: unknown): value is StoppedEarlyReason => STOPPED_EARLY_REASONS.some(item => item.code === value);

const endingLabel = (code: StoppedEnding) => STOPPED_ENDINGS.find(item => item.code === code)!.label;
const reasonLabel = (code: StoppedEarlyReason) => STOPPED_EARLY_REASONS.find(item => item.code === code)!.label;

export interface StoppedRecord { ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason }
export type StoppedReading = "finished_as_agreed" | "stopped_early" | "stopped";

/**
 * From each side's latest stopped mark (null: that side has none). Where the terms give an agreed end (`when.endMs`, from
 * `agreedEndMs`), "Finished as agreed" is read only once that end has passed; before it the reading is "Stopped", with the
 * recorded lines as for any other. With no end given, as before.
 */
export function stoppedReading(site: StoppedRecord | null, company: StoppedRecord | null,
  when?: { endMs: number | null; nowMs: number }): StoppedReading {
  const endings = [site, company].flatMap(record => record?.ending ? [record.ending] : []);
  if (!endings.length) return "stopped";
  if (endings.every(ending => ending === "agreed_length"))
    return when && when.endMs !== null && when.nowMs <= when.endMs ? "stopped" : "finished_as_agreed";
  if (endings.every(ending => ending === "early")) return "stopped_early";
  return "stopped";
}

/**
 * "The current stop": the marks after the last mark, of either side, that is not "Stopped" (oldest first). Empty while the
 * latest mark is not "Stopped"; a stop before a resume is never in it. The same rule as `currentStopOf` on the server.
 */
export function currentStopOf<T extends { state: string }>(marks: readonly T[]): T[] {
  let at = marks.length;
  while (at > 0 && marks[at - 1].state === "robot_stopped") at -= 1;
  return marks.slice(at);
}

/** What one side recorded, as a line under a stopped deployment; null when there is nothing to say. */
export function recordedLine(side: "site" | "company", record: StoppedRecord | null, reading: StoppedReading): string | null {
  if (reading === "finished_as_agreed" || !record) return null;
  const who = side === "site" ? "The site" : "The company";
  const reason = record.stoppedReason ? `${reasonLabel(record.stoppedReason)}.` : null;
  if (reading === "stopped_early") return reason ? `${who} recorded: ${reason}` : null;
  if (!record.ending) return null;
  return `${who} recorded: ${endingLabel(record.ending)}.${reason ? ` ${reason}` : ""}`;
}

/* --------------------------------------------------------------------------------------------- problems */

/**
 * A problem either side reports once terms are agreed (spec 2026-12-09, "Problems"), kept as `problems` on the introduction
 * and seen only by the two sides. The other side may press "We're on it" (`seenAtIso`, once); either side may mark it fixed
 * (`fixedAtIso`/`fixedBy`, once).
 */
export const PROBLEM_KINDS = [
  { code: "stopped", label: "The robot stopped" },
  { code: "not_meeting_rule", label: "It is not meeting the success rule" },
  { code: "damage", label: "It damaged something" },
  { code: "safety", label: "A safety concern" },
  { code: "site_conditions", label: "It is not getting what it needs here (space, power, network, access)" },
  { code: "other", label: "Something else" },
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number]["code"];
export const PROBLEM_NOTE_MAX = 300;
export const PROBLEMS_MAX = 30;
export interface Problem { id: string; by: "site" | "company"; kind: ProblemKind; note?: string; atIso: string;
  seenAtIso?: string; fixedAtIso?: string; fixedBy?: "site" | "company" }
/** Shown under the report form. */
export const PROBLEM_REPORT_NOTE = "This goes to the other side by email and stays on this page. If someone is hurt or in danger, call emergency services first.";

/** The codes alone, as a non-empty tuple (for a route's schema). */
export const PROBLEM_KIND_CODES = PROBLEM_KINDS.map(item => item.code) as [ProblemKind, ...ProblemKind[]];
export const isProblemKind = (value: unknown): value is ProblemKind => PROBLEM_KINDS.some(item => item.code === value);
export const problemKindLabel = (code: ProblemKind): string => PROBLEM_KINDS.find(item => item.code === code)!.label;

const isSide = (value: unknown): value is "site" | "company" => value === "site" || value === "company";
const instantOf = (value: unknown): string | null => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;

/**
 * Well-formed problems only, oldest first; never throws. An entry with an unknown kind or side, no `id` or no `atIso` is
 * dropped; a note over `PROBLEM_NOTE_MAX` or a malformed optional field is dropped and the entry kept. Nothing is cut.
 */
export function sanitizeProblems(value: unknown): Problem[] {
  if (!Array.isArray(value)) return [];
  const out: Problem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const atIso = instantOf(raw.atIso);
    if (typeof raw.id !== "string" || !raw.id || !isSide(raw.by) || !isProblemKind(raw.kind) || !atIso) continue;
    const note = typeof raw.note === "string" && raw.note.trim() && raw.note.length <= PROBLEM_NOTE_MAX ? raw.note : null;
    const seenAtIso = instantOf(raw.seenAtIso), fixedAtIso = instantOf(raw.fixedAtIso);
    out.push({ id: raw.id, by: raw.by, kind: raw.kind, ...(note ? { note } : {}), atIso, ...(seenAtIso ? { seenAtIso } : {}),
      ...(fixedAtIso && isSide(raw.fixedBy) ? { fixedAtIso, fixedBy: raw.fixedBy } : {}) });
  }
  return out.sort((a, b) => Date.parse(a.atIso) - Date.parse(b.atIso));
}

/* ------------------------------------------------------------------------------------------- the end questions */

/**
 * How it went (spec 2026-12-09, "How it went"): once a deployment agreed under the `.2` statements stops or reaches its
 * agreed end, the site answers whether the success rule was met and whether it would work with the company again; the
 * company answers whether it would work with the site again. Kept as `deploymentReviews` on the introduction, one answer
 * per side, never edited, each with the version of the words under its questions. `again` never leaves the server except
 * inside a count of at least `MIN_ANSWERS_SHOWN` answers (`CountOf`); a page gets only a `ReviewView`.
 */
export const SUCCESS_RULE_ANSWERS = [{ code: "yes", label: "Yes" }, { code: "partly", label: "Partly" }, { code: "no", label: "No" }] as const;
export type SuccessRuleAnswer = "yes" | "partly" | "no";
export type AgainAnswer = "yes" | "no";
/** A count of `again` answers is shown only once this many have answered. */
export const MIN_ANSWERS_SHOWN = 3;
/** An answer is revealed once both sides answered, or this many days after the first answer. */
export const REVIEW_REVEAL_DAYS = 14;

export const REVIEW_SITE_STATEMENT_VERSION = "deployment-review-site-2026-12-09.1";
/** Under the site's two questions, with the company's name. */
export const reviewSiteStatement = (company: string): string =>
  `${company} sees your answer about the success rule once it has answered too, or after 14 days, and its page counts it. `
  + `We do not show ${company} your answer about working with it again on its own: its page shows only a count, such as "4 of 6", `
  + "once three sites have answered.";
/**
 * The words under the company's one question until 2026-12-10.1, kept byte for byte for the answers already stored under
 * them: such an answer still reads and still reveals the site's answer as before, and is never counted on a site's record.
 */
export const REVIEW_COMPANY_STATEMENT_2026_12_09_VERSION = "deployment-review-company-2026-12-09.1";
export const REVIEW_COMPANY_STATEMENT_2026_12_09 = "We do not show your answer to the site or to anyone else. You see the site's answer about the "
  + "success rule once you have answered, or after 14 days.";
/**
 * Under the company's one question (spec 2026-12-09, "The site profile comes back"): the current words, shown, sent and
 * required on a press.
 */
export const REVIEW_COMPANY_STATEMENT_VERSION = "deployment-review-company-2026-12-10.1";
export const REVIEW_COMPANY_STATEMENT = `We do not show the site your answer on its own. Companies reading this site's jobs see only a count, such as "4 of 6", once three companies have answered. You see the site's answer about the success rule once you have answered, or after 14 days.`;
/** The versions of the company's end-question words under which its answer may be counted on a site's record. */
export const REVIEW_COMPANY_VERSIONS_COUNTED: readonly string[] = [REVIEW_COMPANY_STATEMENT_VERSION];
export const reviewCompanyCounted = (version: unknown): boolean => typeof version === "string" && REVIEW_COMPANY_VERSIONS_COUNTED.includes(version);

export interface SiteReview { successRule: SuccessRuleAnswer; again: AgainAnswer; atIso: string; statementVersion: string }
export interface CompanyReview { again: AgainAnswer; atIso: string; statementVersion: string }
export interface DeploymentReviews { site?: SiteReview; company?: CompanyReview }
/** What one side's page gets. Never carries `again`. `answeredAtIso`: when this side answered (its own answer's time only). */
export interface ReviewView { open: boolean; answered: boolean; answeredAtIso?: string; siteSuccessRule?: SuccessRuleAnswer }
/** `n` of `m` answered yes; shown only with `m >= MIN_ANSWERS_SHOWN`. */
export interface CountOf { n: number; m: number }

export const isSuccessRuleAnswer = (value: unknown): value is SuccessRuleAnswer => SUCCESS_RULE_ANSWERS.some(item => item.code === value);
export const isAgainAnswer = (value: unknown): value is AgainAnswer => value === "yes" || value === "no";

/** Well-formed answers only; never throws. An answer with an unknown value, no time or no statement version is dropped. */
export function sanitizeDeploymentReviews(value: unknown): DeploymentReviews {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, any>;
  const common = (item: any): { again: AgainAnswer; atIso: string; statementVersion: string } | null => {
    if (!item || typeof item !== "object") return null;
    const atIso = instantOf(item.atIso);
    return isAgainAnswer(item.again) && atIso && typeof item.statementVersion === "string" && item.statementVersion
      ? { again: item.again, atIso, statementVersion: item.statementVersion } : null;
  };
  const site = common(raw.site), company = common(raw.company);
  return { ...(site && isSuccessRuleAnswer(raw.site.successRule) ? { site: { successRule: raw.site.successRule, ...site } } : {}),
    ...(company ? { company } : {}) };
}

/** Both sides answered, or 14 days have passed since the first answer. False when nobody answered. */
export function reviewRevealed(reviews: DeploymentReviews, nowMs: number): boolean {
  const times = [reviews.site, reviews.company].flatMap(answer => answer ? [Date.parse(answer.atIso)] : []);
  if (!times.length) return false;
  return times.length === 2 || nowMs >= Math.min(...times) + REVIEW_REVEAL_DAYS * DAY_MS;
}

/**
 * When one side's answer was revealed: the first moment that answer exists and `reviewRevealed` is true. That is its own
 * time, or later: the other side's answer time, or its own time plus `REVIEW_REVEAL_DAYS`, whichever is earlier. Null
 * when that side has not answered. A reveal time, once passed, never moves: a later answer from the other side does not
 * change it, and an answer is never placed before it existed.
 */
export function reviewRevealedAtMs(reviews: DeploymentReviews, side: "site" | "company"): number | null {
  const mine = reviews[side], theirs = reviews[side === "site" ? "company" : "site"];
  if (!mine) return null;
  const own = Date.parse(mine.atIso), other = theirs ? Date.parse(theirs.atIso) : Infinity;
  return Math.max(own, Math.min(other, own + REVIEW_REVEAL_DAYS * DAY_MS));
}

/** The agreed end: the end of `endDate` (UTC), else the end of the day `weeks` x 7 days after `startDate`; null when neither can be worked out. */
export function agreedEndMs(terms: { startDate?: string; endDate?: string; weeks?: number }): number | null {
  const end = isoDateMs(terms.endDate);
  if (end !== null) return end + DAY_MS - 1;
  const start = isoDateMs(terms.startDate);
  if (start === null || typeof terms.weeks !== "number" || !Number.isInteger(terms.weeks) || terms.weeks < 1) return null;
  return start + terms.weeks * 7 * DAY_MS + DAY_MS - 1;
}
