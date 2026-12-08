/**
 * The dates a site gives its job (owner, 2026-12-08: "to make deployments with companies easier to start"): an optional
 * start date and an optional end date, ISO dates (YYYY-MM-DD), under "Add details" on the start form and in Job settings.
 * They are the site's own figures and nothing else: a company reads them on the job's page and its Find jobs card in plain
 * words ("Dates: 5 Jan 2027 to 2 Feb 2027", "Start: 5 Jan 2027"). Never in the job's brief, the first look, the fit rule,
 * anything sent to the Pipeline or an email.
 *
 * The only checks are the format and that the end is not before the start. A start date answers the "when" question: it is
 * not asked, and companies read its bucket worked out here by plain code (`timingFromStart`).
 */
import { sanitizeJobFacts, type JobFacts } from "./jobFacts";

/** The fields on the job's record (`inboundRequests/{id}`). */
export const JOB_START_DATE_FIELD = "job_start_date";
export const JOB_END_DATE_FIELD = "job_end_date";

export const JOB_DATES_LEGEND = "Dates (optional)";
export const JOB_START_DATE_LABEL = "Start date";
export const JOB_END_DATE_LABEL = "End date";
export const JOB_DATES_HINT = "Companies see your dates with your job.";
export const JOB_DATES_SETTINGS_LABEL = "Dates";
export const JOB_DATES_SAVE = "Save";
export const JOB_DATES_SAVED = "Saved. Companies read your new dates.";
export const JOB_DATES_NOT_SAVED = "Your dates could not be saved. Try again shortly.";
export const JOB_DATES_INVALID = "Check the dates: the end date cannot be before the start date.";

export interface JobDates { start: string | null; end: string | null }

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether a value is a real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export type ParsedJobDates = { ok: true; dates: JobDates } | { ok: false; reason: "format" | "order" };

/**
 * Dates as a form or a route sends them, `{ start, end }` with each a YYYY-MM-DD string or left out (undefined, null or an
 * empty string is none). Anything else, an unreal date, or an end before the start is refused.
 */
export function parseJobDates(value: unknown): ParsedJobDates {
  if (value === undefined || value === null) return { ok: true, dates: { start: null, end: null } };
  if (typeof value !== "object" || Array.isArray(value)) return { ok: false, reason: "format" };
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => key !== "start" && key !== "end")) return { ok: false, reason: "format" };
  const one = (item: unknown): string | null | undefined => item === undefined || item === null || item === "" ? null
    : isIsoDate(item) ? item : undefined;
  const start = one(raw.start), end = one(raw.end);
  if (start === undefined || end === undefined) return { ok: false, reason: "format" };
  if (start && end && end < start) return { ok: false, reason: "order" };
  return { ok: true, dates: { start, end } };
}

/** Whether any date is given. */
export const hasJobDates = (dates: JobDates | null | undefined): dates is JobDates => Boolean(dates && (dates.start || dates.end));

/**
 * The dates a job's record holds: well-formed only, the end dropped when it is before the start; null when it holds none.
 * Reads `job_start_date` and `job_end_date`.
 */
export function jobDatesOf(record: Record<string, unknown> | null | undefined): JobDates | null {
  const rawStart = record?.[JOB_START_DATE_FIELD], rawEnd = record?.[JOB_END_DATE_FIELD];
  const start = isIsoDate(rawStart) ? rawStart : null;
  let end = isIsoDate(rawEnd) ? rawEnd : null;
  if (start && end && end < start) end = null;
  return start || end ? { start, end } : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "2027-01-05" as "5 Jan 2027"; the value itself for anything that is not a date. */
export function formatJobDate(iso: string): string {
  const match = ISO_DATE.exec(iso);
  if (!match || !isIsoDate(iso)) return iso;
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

/** The dates as a company reads them: a label and the value ("Dates" with "5 Jan 2027 to 2 Feb 2027", else "Start" or "End"). */
export function jobDatesInWords(dates: JobDates | null | undefined): { label: string; value: string } | null {
  if (!dates) return null;
  if (dates.start && dates.end) return { label: "Dates", value: `${formatJobDate(dates.start)} to ${formatJobDate(dates.end)}` };
  if (dates.start) return { label: "Start", value: formatJobDate(dates.start) };
  if (dates.end) return { label: "End", value: formatJobDate(dates.end) };
  return null;
}

const DAY_MS = 86_400_000;
const utcDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const isoOfDate = (date: Date) => date.toISOString().slice(0, 10);

/**
 * The "when" answer a start date gives, by plain code: a start in the next 14 days or already past is as soon as possible,
 * within about three months (92 days) is within three months, and later in the same calendar year is this year. A start
 * beyond this year fits none of the four, so it gives none and the dates alone say when.
 */
export function timingFromStart(start: string | null | undefined, now: Date = new Date()): "asap" | "3_months" | "this_year" | null {
  if (!isIsoDate(start)) return null;
  const today = isoOfDate(now);
  const days = Math.round((utcDay(start) - utcDay(today)) / DAY_MS);
  if (days <= 14) return "asap";
  if (days <= 92) return "3_months";
  return start.slice(0, 4) === today.slice(0, 4) ? "this_year" : null;
}

/**
 * The job's answers as a company reads them: with a start date, "when" is the bucket worked out from it (`timingFromStart`),
 * whatever was tapped before. Nothing is written back to the job.
 */
export function factsWithStartTiming(facts: unknown, dates: JobDates | null | undefined, now: Date = new Date()): JobFacts | null {
  const answers = sanitizeJobFacts(facts);
  if (!dates?.start) return answers;
  const derived = timingFromStart(dates.start, now);
  if (!derived) {
    if (!answers?.timing) return answers;
    const { timing: _dropped, ...rest } = answers;
    return rest as JobFacts;
  }
  return { ...(answers ?? { updatedAtIso: now.toISOString() }), timing: derived } as JobFacts;
}
