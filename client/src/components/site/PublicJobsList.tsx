import { Fragment, useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { taskFamilyOfCategoryTitle } from "@/types/taskBrowse";
import { READER_JOB_KINDS } from "@/lib/jobFacts";
import {
  OPEN_JOBS_EMPTY, OPEN_JOBS_HEADING, jobListSnippet, jobsListHref, openJobsCountLine, publicJobHref, publicJobsListRead,
  type PublicJobView, type PublicJobsListView,
} from "@/lib/publicJobs";
import { JobDrawing, jobIllustrationKind, type JobIllustrationKind } from "./TaskThumbnail";

const PAGE_SIZE = 20;
export const PUBLIC_JOB_OPEN = "See job";

function readQuery() {
  const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  return { robot: params.get("robot") || "", state: params.get("state") || "", page: Math.max(1, Number(params.get("page")) || 1) };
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

/** One open job as a card: its kind's drawing, the title as the one link (stretched over the card), the meta line, the site's own words. */
export function PublicJobCard({ job }: { job: PublicJobView }) {
  const snippet = jobListSnippet(job.summary);
  return <li className="pj-card">
    <span className="pj-card-picture"><JobDrawing kind={liveJobDrawingKind(job)} /></span>
    <div className="pj-card-body">
      <h3><a className="pj-card-link" href={publicJobHref(job.slug)}>{job.title}</a></h3>
      <p className="pj-meta">{[job.robot, job.state, job.postedAgo].filter(Boolean).join(" · ")}</p>
      {snippet && <p className="pj-snippet">{snippet}</p>}
    </div>
    <span className="pj-card-open" aria-hidden="true">{PUBLIC_JOB_OPEN}<ArrowRight size={16} aria-hidden="true" /></span>
  </li>;
}

/**
 * The one list of open jobs on /jobs (owner, 2026-12-10), newest first, from `/jobs.json` (the same public projection the
 * server writes into the page for crawlers): a count line, then a card for each job, filtered by the kind of robot and the
 * state when that helps, a page at a time. `onShownChange` says how many cards show. `onEmptyChange` says, once the unfiltered list is read, whether no job is open
 * at all and none is shown only to approved companies. While the list is unread only its empty space is held (no words); nothing is
 * shown when it cannot be read.
 */
export function PublicJobsList({ onEmptyChange, onShownChange }: {
  onEmptyChange?: (empty: boolean) => void;
  /** Says how many job cards the list shows, the public total, and whether a filter is set; Find jobs' jump link reads it. */
  onShownChange?: (shown: { cards: number; total: number; filtered: boolean }) => void;
} = {}) {
  const [query, setQuery] = useState(readQuery);
  const [list, setList] = useState<PublicJobsListView | null>(null);
  // Set once a read has come back unusable, so the space held while the list loads is let go.
  const [unread, setUnread] = useState(false);
  useEffect(() => {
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
  useEffect(() => {
    if (list) onShownChange?.({ cards: list.jobs.length, total: list.total, filtered });
    else if (unread) onShownChange?.({ cards: 0, total: 0, filtered });
  }, [list, unread, filtered, onShownChange]);
  const go = (next: { robot?: string; state?: string; page?: number }) => {
    const merged = { ...query, ...next };
    window.history.replaceState(window.history.state, "", `${jobsListHref(merged)}${window.location.hash}`);
    setQuery(merged);
  };
  // While the list is read, its space is held (an empty card's outline, no words) so the page below does not jump when it arrives.
  // The prerendered page has it too.
  if (!list && !unread) return <section className="pp-section open-jobs-section open-jobs-pending" aria-hidden="true" data-pj-pending>
    <div className="pp-wrap"><div className="pj-pending-card" /></div>
  </section>;
  if (!list || (!list.jobs.length && !filtered && list.total === 0 && list.moreForApprovedCompanies === 0)) return null;
  // A filter is offered only when it has a choice to make (2 or more options), and always when the address sets it, so it can be cleared.
  const showRobot = list.filters.robots.length >= 2 || Boolean(query.robot);
  const showState = list.filters.states.length >= 2 || Boolean(query.state);
  // The jobs shown only to approved companies are a total of all jobs, so a filtered count does not carry them.
  const count = openJobsCountLine(list.total, filtered ? 0 : list.moreForApprovedCompanies);
  return <section className="pp-section open-jobs-section" id="open-jobs" aria-labelledby="open-jobs-heading" data-open-jobs>
    <div className="pp-wrap">
      <h2 className="pp-label" id="open-jobs-heading">{OPEN_JOBS_HEADING}</h2>
      <p className="pj-count" data-open-jobs-count>{count}</p>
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
