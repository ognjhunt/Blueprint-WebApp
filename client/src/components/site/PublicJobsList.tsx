import { Fragment, useEffect, useState } from "react";
import { OPEN_JOBS_EMPTY, OPEN_JOBS_HEADING, jobsListHref, publicJobHref, publicJobsListRead, type PublicJobsListView } from "@/lib/publicJobs";

const PAGE_SIZE = 20;

function readQuery() {
  const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  return { robot: params.get("robot") || "", state: params.get("state") || "", page: Math.max(1, Number(params.get("page")) || 1) };
}

/**
 * The open jobs on /jobs (owner, 2026-12-08), newest first, filtered by the kind of robot and the state, a page at a time,
 * from `/jobs.json` (the same public projection the server writes into the page for crawlers). Each row opens the job's
 * public page. Nothing is shown while the list is unread, when it cannot be read, or when no job is open at all.
 */
export function PublicJobsList() {
  const [query, setQuery] = useState(readQuery);
  const [list, setList] = useState<PublicJobsListView | null>(null);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), page: String(query.page) });
    if (query.robot) params.set("robot", query.robot);
    if (query.state) params.set("state", query.state);
    fetch(`/jobs.json?${params}`).then(response => response.ok ? response.json() : null)
      .then(data => { if (active) setList(publicJobsListRead(data)); }).catch(() => undefined);
    return () => { active = false; };
  }, [query]);
  const go = (next: { robot?: string; state?: string; page?: number }) => {
    const merged = { ...query, ...next };
    window.history.replaceState(window.history.state, "", `${jobsListHref(merged)}${window.location.hash}`);
    setQuery(merged);
  };
  const filtered = Boolean(query.robot || query.state);
  if (!list || (!list.jobs.length && !filtered && list.total === 0)) return null;
  return <section className="pp-section open-jobs-section" id="open-jobs" aria-labelledby="open-jobs-heading" data-open-jobs>
    <div className="pp-wrap">
      <h2 className="pp-label" id="open-jobs-heading">{OPEN_JOBS_HEADING}</h2>
      <div className="pj-filters">
        <label>Kind of robot <select value={query.robot} onChange={event => go({ robot: event.target.value, page: 1 })}>
          <option value="">Any</option>
          {list.filters.robots.map(item => <option key={item.value} value={item.value}>{item.label} ({item.count})</option>)}</select></label>
        <label>State <select value={query.state} onChange={event => go({ state: event.target.value, page: 1 })}>
          <option value="">Any</option>
          {list.filters.states.map(item => <option key={item.code} value={item.code}>{item.name} ({item.count})</option>)}</select></label>
      </div>
      {list.jobs.length ? <ul className="pj-list">{list.jobs.map(job => <li key={job.slug}>
        <h3><a href={publicJobHref(job.slug)}>{job.title}</a></h3>
        <p className="pj-meta">{job.robot} · {job.state} · {job.postedAgo}</p>
        <p>{job.summary.length > 220 ? `${job.summary.slice(0, 220).replace(/\s+\S*$/, "")}…` : job.summary}</p>
      </li>)}</ul> : <p>{OPEN_JOBS_EMPTY}</p>}
      {list.pages > 1 && <nav className="pj-pages" aria-label="Pages">
        {list.page > 1 && <button type="button" className="bare-button" onClick={() => go({ page: list.page - 1 })}>Newer jobs</button>}
        <Fragment>Page {list.page} of {list.pages}</Fragment>
        {list.page < list.pages && <button type="button" className="bare-button" onClick={() => go({ page: list.page + 1 })}>Older jobs</button>}
      </nav>}
    </div>
  </section>;
}
