/**
 * A site with many jobs (owner, 2026-11-28), in the words each side reads. Companies see a site's other listed jobs
 * beside one of them, as counts and cards, never its name or address (`server/utils/sitePoster.ts`); a site without an
 * account reaches one list of all its jobs through a link we email to its own address (`server/utils/posterJobsList.ts`).
 */

/** "This site has 9 other jobs": the count line of "More from this site" on a company's job page. */
export function siteOtherJobsLine(others: number, capped = false): string {
  const count = capped ? `${others}+` : String(others);
  return `This site has ${count} other ${others === 1 && !capped ? "job" : "jobs"}`;
}
/** "6 at this location · 3 elsewhere": only when both are non-zero. */
export function siteHereElsewhereLine(here: number, elsewhere: number): string | null {
  return here > 0 && elsewhere > 0 ? `${here} at this location · ${elsewhere} elsewhere` : null;
}
export const MORE_FROM_SITE_LABEL = "More from this site";
/** "See all 9": shown when the site has more jobs than the cards show; it opens Find jobs filtered to this site. */
export const seeAllSiteJobs = (others: number, capped = false) => `See all ${capped ? `${others}+` : others}`;
/** The chip on a Find jobs card: "1 of 10 from one site". */
export const siteJobsChip = (count: number) => `1 of ${count} from one site`;
/** The Find jobs filter the chip and "See all" set, and its query key. */
export const SITE_FILTER_LABEL = "Jobs from one site";
export const SITE_FILTER_PARAM = "site";
export const SITE_REF_PATTERN = /^s-[a-f0-9]{32}$/;

/** On the site's own job page, under "Posted for approved deployment companies", when it has another listed job. */
export const SITE_ALSO_SEEN = "Companies also see your other listed jobs beside this one, without your name.";

/** The text link near "Job settings", and the one answer to its press. */
export const YOUR_JOBS_LINK = "Your jobs";
export const YOUR_JOBS_SENT = "We emailed you a link to all your jobs.";
export const YOUR_JOBS_FAILED = "We could not send that just now. Try again shortly.";
/**
 * Owner decision 7 (2026-11-29): a link email refused because the address had all the emails Blueprint sends one address
 * in a day: said, with when to try again (the daily caps reset at midnight UTC).
 */
export function linkEmailTryAgain(retryAfterSeconds: number): string {
  const hours = Math.ceil(Math.max(1, Number(retryAfterSeconds) || 1) / 3600);
  return `We have sent this address all the emails we send in a day. Try again in ${hours === 1 ? "an hour" : `${hours} hours`}.`;
}

/** The "Your jobs" page. */
export const YOUR_JOBS_TITLE = "Your jobs";
export const POST_ANOTHER_JOB = "Post another job";
export const OPEN_JOB = "Open";
export const YOUR_JOBS_EMPTY = "No jobs here yet.";
export const YOUR_JOBS_LINK_ENDED = "This link has expired. Open any of your jobs and choose Your jobs for a new one.";
export const YOUR_JOBS_UNAVAILABLE = "Your jobs could not be loaded. Try again shortly.";
export const OPEN_JOB_FAILED = "That job could not be opened. Try again shortly.";
export const SENTENCE_PENDING = "Job description not given yet";

/** One status per job, as an employer's job list shows it: what the site would act on first. */
export type PosterJobStatus = { kind: "needs_video" } | { kind: "posted" } | { kind: "not_posted" }
  | { kind: "responses"; count: number } | { kind: "introductions"; count: number };
export function posterJobStatusLabel(status: PosterJobStatus): string {
  switch (status.kind) {
    case "needs_video": return "Needs a video";
    case "posted": return "Posted";
    case "not_posted": return "Not posted yet";
    case "responses": return `${status.count} ${status.count === 1 ? "response" : "responses"}`;
    case "introductions": return `${status.count} ${status.count === 1 ? "introduction" : "introductions"}`;
  }
}

/** One row of "Your jobs": the site's own job, for the site only. Never a company's details. */
export interface PosterJobRow {
  id: string;
  /** The site's own sentence for the job, or empty when it has not given one. */
  sentence: string;
  taskFamily: string;
  /** The city and state (or the country) of the job's chosen place; never the street address. */
  place: string | null;
  thumbnailUrl: string | null;
  thumbnailSource?: "simulation_render" | "company_clip_frame";
  status: PosterJobStatus;
}
