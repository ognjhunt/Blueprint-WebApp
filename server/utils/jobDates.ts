/**
 * A job's dates on the server (owner, 2026-12-08; `client/src/lib/jobDates.ts`): the one reader of the optional start and
 * end date a site gave its job, and the fields an intake writes for them. The dates are the site's own words: read by the
 * company's job page and Find jobs card, and by nothing else (not the brief, the first look, the fit rule, the Pipeline
 * or an email).
 */
import {
  JOB_END_DATE_FIELD, JOB_START_DATE_FIELD, hasJobDates, jobDatesOf as readJobDates, parseJobDates, type JobDates, type ParsedJobDates,
} from "../../client/src/lib/jobDates";

export { JOB_END_DATE_FIELD, JOB_START_DATE_FIELD, parseJobDates, type JobDates, type ParsedJobDates };

/** The dates a job's record holds (well-formed only), or null when it holds none. */
export function jobDatesOf(record: Record<string, unknown> | null | undefined): JobDates | null {
  return readJobDates(record);
}

/** The fields to write on a new job's record for dates already checked (`parseJobDates`); none for no date. */
export function jobDatesFields(dates: JobDates | null | undefined): Record<string, string> {
  if (!hasJobDates(dates)) return {};
  return { ...(dates.start ? { [JOB_START_DATE_FIELD]: dates.start } : {}), ...(dates.end ? { [JOB_END_DATE_FIELD]: dates.end } : {}) };
}
