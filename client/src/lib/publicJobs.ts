/**
 * Public job pages (owner, 2026-12-08): the shapes the server's `/api/public/job-pages/:slug` and `/jobs.json` send, and the
 * words the pages use. A page shows the screened summary, the kind of robot, the state and a few fact values, never anything
 * that names or reaches the site.
 */
export const PUBLIC_JOB_SLUG = /^j-[a-f0-9]{32}$/;
export const APPLY_TO_SEE_LABEL = "Apply to see the full job";
export const JOB_GONE_HEADING = "This job is no longer open";
export const JOB_GONE_LINE = "The site that posted it has filled it, closed it or taken it down.";
export const OPEN_JOBS_LINK_LABEL = "See open jobs";
export const PUBLIC_PAGE_PRIVACY_LINE = "The site's name, address and contact details are not shown. They go only to a company the site chooses to meet.";
export const OPEN_JOBS_HEADING = "Open jobs";
export const OPEN_JOBS_EMPTY = "No open jobs match right now.";
/** On the site's own job page, once the job has a public page. */
export const YOUR_PUBLIC_PAGE_HEADING = "Your job's public page";
export const YOUR_PUBLIC_PAGE_LINE = "Anyone can read this page. It shows your job's description with names and contact details removed, the kind of robot and the state. It does not show your business's name, your address or your contact details.";

export interface PublicJobFactView { label: string; value: string }
export interface PublicJobView {
  slug: string; title: string; robot: string; robotKinds: string[]; state: string; stateCode: string | null; summary: string;
  facts: PublicJobFactView[]; postedOn: string; postedAgo: string;
}
export interface PublicJobPageView { job: PublicJobView; more: Array<{ slug: string; title: string; robot: string; state: string }> }
export interface PublicJobsListView {
  total: number; page: number; pages: number; jobs: PublicJobView[];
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
    stateCode: text(job.stateCode) ? job.stateCode : null, summary: job.summary, postedOn: job.postedOn, postedAgo: text(job.postedAgo) ? job.postedAgo : "",
    facts: job.facts.filter((fact): fact is PublicJobFactView => Boolean(fact) && text((fact as PublicJobFactView).label) && text((fact as PublicJobFactView).value)) };
}

export function publicJobsListRead(data: unknown): PublicJobsListView | null {
  const body = data as Partial<PublicJobsListView> | null;
  if (!body || !Array.isArray(body.jobs) || typeof body.total !== "number" || typeof body.page !== "number" || typeof body.pages !== "number") return null;
  const jobs = body.jobs.map(publicJobRead).filter((job): job is PublicJobView => job !== null);
  const robots = Array.isArray(body.filters?.robots) ? body.filters!.robots.filter(item => text(item?.value) && text(item?.label) && typeof item?.count === "number") : [];
  const states = Array.isArray(body.filters?.states) ? body.filters!.states.filter(item => text(item?.code) && text(item?.name) && typeof item?.count === "number") : [];
  return { total: body.total, page: body.page, pages: body.pages, jobs, filters: { robots, states } };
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
