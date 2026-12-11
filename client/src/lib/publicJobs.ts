import { jobDescriptionParts } from "./jobDescriptionParts";
import { PUBLIC_JOB_SLUG } from "./publicJobSlug";

export { PUBLIC_JOB_SLUG };

/**
 * Public job pages (owner, 2026-12-08): the shapes the server's `/api/public/job-pages/:slug` and `/jobs.json` send, and the
 * words the pages use. A page shows the screened summary, the kind of robot, the state and a few fact values, never anything
 * that names or reaches the site.
 */
export const APPLY_TO_SEE_LABEL = "Apply to see the full job";
export const JOB_GONE_HEADING = "This job is no longer open";
export const JOB_GONE_LINE = "The site that posted it has filled it, closed it or taken it down.";
export const OPEN_JOBS_LINK_LABEL = "See open jobs";
export const PUBLIC_PAGE_PRIVACY_LINE = "The site's name, address and contact details are not shown. They go only to a company the site chooses to meet.";
export const OPEN_JOBS_HEADING = "Open jobs";
export const OPEN_JOBS_EMPTY = "No open jobs match right now.";
/** Said near the sample job on Find jobs when the list was read and holds no open job (outreach playbook fix 12, 2026-11-27). */
export const OPEN_JOBS_NONE_LINE = "No open jobs right now. New jobs appear here when a site posts one.";
/** On the site's own job page, once the job has a public page. */
export const YOUR_PUBLIC_PAGE_HEADING = "Your job's public page";
export const YOUR_PUBLIC_PAGE_LINE = "Anyone can read this page. It shows your job's description with names and contact details removed, the kind of robot and the state. It does not show your business's name, your address or your contact details.";

export interface PublicJobFactView { label: string; value: string }
export interface PublicJobView {
  slug: string; title: string; robot: string; robotKinds: string[]; state: string; stateCode: string | null; summary: string;
  facts: PublicJobFactView[]; postedOn: string; postedAgo: string;
  /** The job's kind in fixed words and its key, from `/jobs.json`; they choose the drawing beside the job and say nothing a site said. Empty when not sent. */
  kind: string; kindKey: string;
}
export interface PublicJobPageView { job: PublicJobView; more: Array<{ slug: string; title: string; robot: string; state: string }> }
export interface PublicJobsListView {
  total: number; page: number; pages: number; jobs: PublicJobView[];
  /** Jobs listed to approved companies that have no public page: a total only, counted on the server. Never negative. */
  moreForApprovedCompanies: number;
  filters: { robots: Array<{ value: string; label: string; count: number }>; states: Array<{ code: string; name: string; count: number }> };
}

export const publicJobHref = (slug: string) => `/jobs/${slug}`;

const text = (value: unknown): value is string => typeof value === "string";

/** A job as the server sent it, kept only when its fields are the right shape. */
export function publicJobRead(value: unknown): PublicJobView | null {
  const job = value as Partial<PublicJobView> | null;
  if (!job || !text(job.slug) || !PUBLIC_JOB_SLUG.test(job.slug) || !text(job.title) || !text(job.robot) || !text(job.state) || !text(job.summary)
    || !text(job.postedOn) || !Array.isArray(job.facts)) return null;
  return { slug: job.slug, title: job.title, robot: job.robot, robotKinds: Array.isArray(job.robotKinds) ? job.robotKinds.filter(text) : [], state: job.state,
    stateCode: text(job.stateCode) ? job.stateCode : null, kind: text(job.kind) ? job.kind : "", kindKey: text(job.kindKey) ? job.kindKey : "", summary: job.summary, postedOn: job.postedOn, postedAgo: text(job.postedAgo) ? job.postedAgo : "",
    facts: job.facts.filter((fact): fact is PublicJobFactView => Boolean(fact) && text((fact as PublicJobFactView).label) && text((fact as PublicJobFactView).value)) };
}

export function publicJobsListRead(data: unknown): PublicJobsListView | null {
  const body = data as Partial<PublicJobsListView> | null;
  if (!body || !Array.isArray(body.jobs) || typeof body.total !== "number" || typeof body.page !== "number" || typeof body.pages !== "number") return null;
  const jobs = body.jobs.map(publicJobRead).filter((job): job is PublicJobView => job !== null);
  const robots = Array.isArray(body.filters?.robots) ? body.filters!.robots.filter(item => text(item?.value) && text(item?.label) && typeof item?.count === "number") : [];
  const states = Array.isArray(body.filters?.states) ? body.filters!.states.filter(item => text(item?.code) && text(item?.name) && typeof item?.count === "number") : [];
  const more = body.moreForApprovedCompanies;
  return { total: body.total, page: body.page, pages: body.pages, jobs, moreForApprovedCompanies: typeof more === "number" && Number.isInteger(more) && more > 0 ? more : 0,
    filters: { robots, states } };
}

/** The list's address with its filters, as the server's own links write it. */
export function jobsListHref(query: { robot?: string | null; state?: string | null; page?: number }): string {
  const params = new URLSearchParams();
  if (query.robot) params.set("robot", query.robot);
  if (query.state) params.set("state", query.state);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const joined = params.toString();
  return `/jobs${joined ? `?${joined}` : ""}`;
}


/**
 * The list's one count line: "1 open job" or "N open jobs", then, when more jobs are listed only to approved companies,
 * ", plus N more shown only to approved companies"; with no public job, "N open jobs, shown only to approved companies".
 */
export function openJobsCountLine(total: number, moreForApprovedCompanies = 0): string {
  const jobs = (count: number) => `${count} open ${count === 1 ? "job" : "jobs"}`;
  if (moreForApprovedCompanies <= 0) return jobs(total);
  return total > 0 ? `${jobs(total)}, plus ${moreForApprovedCompanies} more shown only to approved companies`
    : `${jobs(moreForApprovedCompanies)}, shown only to approved companies`;
}

/**
 * The quiet link under the hero that jumps down to the list (owner, 2026-12-10): "See 1 open job ↓", "See N open jobs ↓",
 * or "See open jobs ↓" with no number when a filter is set. Null when the list shows no job card, so it never leads to none.
 */
export function openJobsJumpLabel(shown: { cards: number; total: number; filtered: boolean }): string | null {
  if (shown.cards < 1) return null;
  if (shown.filtered) return "See open jobs ↓";
  return `See ${shown.total} open ${shown.total === 1 ? "job" : "jobs"} ↓`;
}

/** When a job was posted, as it reads after a comma in a meta line: "posted 2 days ago". */
export const postedAgoInLine = (postedAgo: string) => postedAgo.replace(/^Posted\b/, "posted");

/**
 * The kinds of robot a job names, as they read inside a comma line: one kind as it is; several as alternatives
 * ("Fixed robot arm, Humanoid" reads "Fixed robot arm or humanoid"), so the label's own commas do not run into the line's.
 * A site that picks several kinds takes an offer that uses any of them.
 */
export function robotsInLine(robot: string): string {
  const kinds = robot.split(", ").filter(Boolean);
  if (kinds.length < 2) return robot;
  const rest = kinds.slice(1).map(kind => kind.charAt(0).toLowerCase() + kind.slice(1));
  return `${[kinds[0], ...rest.slice(0, -1)].join(", ")} or ${rest[rest.length - 1]}`;
}

/** A job's short meta line, as a list in words (2026-12-11): "Any kind of robot, Maryland, posted 2 days ago". */
export function publicJobMeta(job: { robot: string; state: string; postedAgo: string }): string {
  return [robotsInLine(job.robot), job.state, job.postedAgo ? postedAgoInLine(job.postedAgo) : ""].filter(Boolean).join(", ");
}

/**
 * What a job's row says of it, in the site's own words only: the words (never the labelled details run into them), on one
 * line of text; with no words, the details' answers joined by " · ". Empty when there is neither.
 */
export function jobListSnippet(summary: string): string {
  const { words, details } = jobDescriptionParts(summary);
  const flat = words.replace(/\s+/g, " ").trim();
  return flat || details.map(detail => detail.answer).join(" · ");
}
