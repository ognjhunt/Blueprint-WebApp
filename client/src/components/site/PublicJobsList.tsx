import { Fragment, useEffect, useRef, useState } from "react";
import { taskFamilyOfCategoryTitle } from "@/types/taskBrowse";
import { READER_JOB_KINDS } from "@/lib/jobFacts";
import {
  OPEN_JOBS_DATA_ID, OPEN_JOBS_EMPTY, OPEN_JOBS_HEADING, jobListSnippet, jobsListHref, openJobsCountLine, publicJobHref, publicJobMeta, publicJobsListRead,
  type PublicJobView, type PublicJobsListView,
} from "@/lib/publicJobs";
import { JobDrawing, jobIllustrationKind, type JobIllustrationKind } from "./TaskThumbnail";
import { TaskIcon, type TaskIconKey } from "./BenchArt";

const PAGE_SIZE = 20;
export const PUBLIC_JOB_OPEN = "See job";

function readQuery() {
  const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  return { robot: params.get("robot") || "", state: params.get("state") || "", page: Math.max(1, Number(params.get("page")) || 1) };
}

/**
 * The list a cold load of /jobs came with (`jobsListDataScript` on the server), taken once per page load: the element is
 * removed whatever it holds, so a later query, or a later visit to /jobs within the page, reads `/jobs.json` as before.
 * Null unless it is for this same robot, state and page.
 */
function takeListInPage(query: { robot: string; state: string; page: number }): PublicJobsListView | null {
  const element = typeof document === "undefined" ? null : document.getElementById(OPEN_JOBS_DATA_ID);
  if (!element) return null;
  element.remove();
  if (element.getAttribute("data-robot") !== query.robot || element.getAttribute("data-state") !== query.state) return null;
  try {
    const read = publicJobsListRead(JSON.parse(element.textContent ?? ""));
    return read && read.page === query.page ? read : null;
  } catch { return null; }
}

/**
 * Each job's picture (owner, 2026-12-01; used on the one list, 2026-12-10): the line drawing the Find jobs cards draw for
 * its kind of job, small, chosen only from the job's own fixed words: a category's title by the cards' rule with that
 * category (`jobIllustrationKind`), else the kind the video reading named (`kindKey`). Never a site's photo or words.
 */
export function liveJobDrawingKind(job: { kind: string; kindKey?: unknown }): JobIllustrationKind {
  const family = taskFamilyOfCategoryTitle(job.kind);
  if (family !== null) return jobIllustrationKind(job.kind, family);
  return (READER_JOB_KINDS as readonly unknown[]).includes(job.kindKey) ? job.kindKey as JobIllustrationKind : jobIllustrationKind(job.kind, "");
}

/**
 * The Bench job icon for a kind of job, where one of its six plainly draws it (2026-12-11): picking and sorting, stacking
 * and unloading, moving things, folding, packing and portioning. Any other kind keeps its own line drawing.
 */
const TASK_ICON_OF: Partial<Record<string, TaskIconKey>> = {
  pick_and_place: "sort-items", sorting: "sort-items", palletizing: "stack-cases", unloading: "stack-cases", transport: "move-totes",
  laundry_folding: "fold-towels", packing_kitting: "pack-orders", food_portioning: "portion-food",
};

/** A kind of job's picture on its row: the Bench icon for it, else its line drawing. Never a site's photo or words. */
export function JobKindPicture({ kind }: { kind: JobIllustrationKind }) {
  const icon = TASK_ICON_OF[kind];
  return <span className="pj-card-picture" data-kind={kind}>{icon ? <TaskIcon kind={icon} /> : <JobDrawing kind={kind} />}</span>;
}

/**
 * One open job as a row (the Bench look, 2026-12-11): its kind's icon, the title as the one link (stretched over the row),
 * the meta line, the site's own words, and "See job" drawn as the row's button (the link is the row).
 */
export function PublicJobCard({ job }: { job: PublicJobView }) {
  const snippet = jobListSnippet(job.summary);
  return <li className="pj-card">
    <JobKindPicture kind={liveJobDrawingKind(job)} />
    <div className="pj-card-body">
      <h3><a className="pj-card-link" href={publicJobHref(job.slug)}>{job.title}</a></h3>
      <p className="pj-meta">{publicJobMeta(job)}</p>
      {snippet && <p className="pj-snippet">{snippet}</p>}
    </div>
    <span className="pj-card-open" aria-hidden="true">{PUBLIC_JOB_OPEN}</span>
  </li>;
}

/**
 * The one list of open jobs on /jobs (owner, 2026-12-10), newest first, from `/jobs.json` (the same public projection the
 * server writes into the page for crawlers; on a cold load of /jobs the first read is the copy the page came with): a count
 * line, then a card for each job, filtered by the kind of robot and the state when that helps, a page at a time. `onEmptyChange` says, once the unfiltered list is read, whether no job is open
 * at all and none is shown only to approved companies. While the list is unread only its empty space is held (no words); nothing is
 * shown when it cannot be read.
 */
export function PublicJobsList({ onEmptyChange }: { onEmptyChange?: (empty: boolean) => void } = {}) {
  const [query, setQuery] = useState(readQuery);
  const [list, setList] = useState<PublicJobsListView | null>(null);
  // Set once a read has come back unusable, so the space held while the list loads is let go.
  const [unread, setUnread] = useState(false);
  // The query whose list came with the page, so React's second run of this effect in development does not ask again.
  const fromPage = useRef<typeof query | null>(null);
  useEffect(() => {
    if (fromPage.current === query) return;
    // Read here, never while hydrating: the prerendered page holds the empty space, and the first render must match it.
    const inPage = takeListInPage(query);
    if (inPage) { fromPage.current = query; setList(inPage); return; }
    let active = true;
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(query.page) });
    if (query.robot) params.set("robot", query.robot);
    if (query.state) params.set("state", query.state);
    fetch(`/jobs.json?${params}`).then(response => response.ok ? response.json() : null)
      .then(data => { if (active) { const read = publicJobsListRead(data); setList(read); setUnread(read === null); } })
      .catch(() => { if (active) setUnread(true); });
    return () => { active = false; };
  }, [query]);
  const filtered = Boolean(query.robot || query.state);
  useEffect(() => {
    if (list && !filtered) onEmptyChange?.(list.total === 0 && list.moreForApprovedCompanies === 0);
  }, [list, filtered, onEmptyChange]);
  const go = (next: { robot?: string; state?: string; page?: number }) => {
    const merged = { ...query, ...next };
    window.history.replaceState(window.history.state, "", `${jobsListHref(merged)}${window.location.hash}`);
    setQuery(merged);
  };
  // While the list is read, its space is held so the page below does not jump when it arrives: the heading's words (the same
  // element, so the same height; no counter) and an empty card's outline. That is the height of the usual case, one open job
  // and no filter row; more jobs or a filter row grow the section and push the page below. The prerendered page has it too.
  if (!list && !unread) return <section className="open-jobs-section open-jobs-pending" aria-hidden="true" data-pj-pending>
    <div>
      <h2>{OPEN_JOBS_HEADING}</h2>
      <div className="pj-pending-card" />
    </div>
  </section>;
  if (!list || (!list.jobs.length && !filtered && list.total === 0 && list.moreForApprovedCompanies === 0)) return null;
  // A filter is offered only when it has a choice to make (2 or more options), and always when the address sets it, so it can be cleared.
  const showRobot = list.filters.robots.length >= 2 || Boolean(query.robot);
  const showState = list.filters.states.length >= 2 || Boolean(query.state);
  // The jobs shown only to approved companies are a total of all jobs, so a filtered count does not carry them.
  const count = openJobsCountLine(list.total, filtered ? 0 : list.moreForApprovedCompanies);
  // The heading's number is the public jobs; the count line says it in words, and is shown when it says more (the jobs shown
  // only to approved companies), else it is for screen readers only.
  const countSaysMore = count !== openJobsCountLine(list.total);
  return <section className="open-jobs-section" id="open-jobs" aria-labelledby="open-jobs-heading" data-open-jobs>
    <div>
      <h2 id="open-jobs-heading">{OPEN_JOBS_HEADING}{list.total > 0 && <> <span className="pj-counter" aria-hidden="true">{list.total}</span></>}</h2>
      <p className={countSaysMore || list.total === 0 ? "pj-count" : "pj-count sr-only"} data-open-jobs-count>{count}</p>
      {(showRobot || showState) && <div className="pj-filters">
        {showRobot && <div className="pj-filter"><label htmlFor="pj-robot">Kind of robot</label>
          <select id="pj-robot" className="bare-select" value={query.robot} onChange={event => go({ robot: event.target.value, page: 1 })}>
            <option value="">Any</option>
            {list.filters.robots.map(item => <option key={item.value} value={item.value}>{item.label} ({item.count})</option>)}</select></div>}
        {showState && <div className="pj-filter"><label htmlFor="pj-state">State</label>
          <select id="pj-state" className="bare-select" value={query.state} onChange={event => go({ state: event.target.value, page: 1 })}>
            <option value="">Any</option>
            {list.filters.states.map(item => <option key={item.code} value={item.code}>{item.name} ({item.count})</option>)}</select></div>}
      </div>}
      {/* No card to show: "none match" only under a filter; without one, the count line already says where the jobs are. */}
      {list.jobs.length ? <ul className="pj-list">{list.jobs.map(job => <PublicJobCard key={job.slug} job={job} />)}</ul>
        : filtered ? <p>{OPEN_JOBS_EMPTY}</p> : null}
      {list.pages > 1 && <nav className="pj-pages" aria-label="Pages">
        {list.page > 1 && <button type="button" className="bare-button" onClick={() => go({ page: list.page - 1 })}>Newer jobs</button>}
        <Fragment>Page {list.page} of {list.pages}</Fragment>
        {list.page < list.pages && <button type="button" className="bare-button" onClick={() => go({ page: list.page + 1 })}>Older jobs</button>}
      </nav>}
    </div>
  </section>;
}
