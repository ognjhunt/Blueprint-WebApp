import { useEffect, useState } from "react";
import { FIND_JOBS_PATH } from "@/lib/publicCopy";
import { OPEN_JOBS_LINK_LABEL, publicJobHref, publicJobMeta, publicJobsListRead, type PublicJobView } from "@/lib/publicJobs";

export const OPEN_NOW_LABEL = "Open now";

/** The newest public job's meta line, worded as its card on Find jobs words it: kind of robot, state, when posted. */
export const openNowMeta = (job: Pick<PublicJobView, "robot" | "state" | "postedAgo">) => publicJobMeta(job);

/** Runs `work` once the page has loaded and the browser is idle, so it is never in the first paint's way. */
function afterIdle(work: () => void): () => void {
  let idle: number | undefined;
  let timer: number | undefined;
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(work, { timeout: 4000 });
    else timer = window.setTimeout(work, 1500);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    if (timer !== undefined) window.clearTimeout(timer);
  };
}

/**
 * The home page's "Open now" strip under the hero (direction A, 2026-12-11): the newest open job that has a public page,
 * read from `/jobs.json` (the same public projection Find jobs lists) once the page is idle: its title as a link to its
 * public page and its meta line, then "See open jobs". Only what Find jobs already shows. The strip's box has its final
 * height from the first paint (CSS), so the job arriving moves nothing; with no public job, or when the read fails, the
 * strip holds only "See open jobs". Bench (2026-12-11): an amber dot before "Open now", on the pale ground between two rules.
 */
export function OpenNowStrip() {
  const [job, setJob] = useState<PublicJobView | null>(null);
  useEffect(() => {
    let active = true;
    const stop = afterIdle(() => {
      fetch("/jobs.json?limit=1&page=1").then(response => response.ok ? response.json() : null)
        .then(data => { if (active) setJob(publicJobsListRead(data)?.jobs[0] ?? null); })
        .catch(() => undefined);
    });
    return () => { active = false; stop(); };
  }, []);
  return <section className="open-now" aria-label={job ? OPEN_NOW_LABEL : OPEN_JOBS_LINK_LABEL} data-open-now>
    <div className="home-width open-now-row">
      {job && <>
        <strong className="open-now-label"><i className="open-now-beacon" aria-hidden="true" />{OPEN_NOW_LABEL}</strong>
        <a className="open-now-job" href={publicJobHref(job.slug)}>{job.title}</a>
        <span className="open-now-meta">{openNowMeta(job)}</span>
      </>}
      <a className="open-now-all" href={FIND_JOBS_PATH}>{OPEN_JOBS_LINK_LABEL}</a>
    </div>
  </section>;
}
