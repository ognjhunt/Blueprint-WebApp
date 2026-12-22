import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { Helmet } from "@/lib/helmet";
import { MapPin, Plus } from "lucide-react";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { SiteFleet } from "@/components/site/SiteFleet";
import { TaskThumbnail } from "@/components/site/TaskThumbnail";
import { OPEN_JOB, OPEN_JOB_FAILED, POST_ANOTHER_JOB, SENTENCE_PENDING, YOUR_JOBS_EMPTY, YOUR_JOBS_LINK_ENDED, YOUR_JOBS_TITLE,
  YOUR_JOBS_UNAVAILABLE, posterJobStatusLabel, type PosterJobRow } from "@/lib/siteJobs";
import "@/components/site/jobListStyles";

/** Where "Post another job" goes: the start page, as it is (its required fields and its consent unchanged). */
export const START_JOB_PATH = "/post";

/**
 * "Your jobs" for a site without an account (owner, 2026-11-28), as an employer's job list shows them: one row per job
 * with its picture, the site's own sentence, where it is, one status and "Open"; "Post another job" at the top. Reached
 * only through the sealed link we emailed to the site's own address (`server/utils/posterJobsToken.ts`). "Open" asks the
 * server for a fresh private link to that one job, made for that press.
 */
export default function YourJobs() {
  const { token = "" } = useParams();
  const [state, setState] = useState<"loading" | "ready" | "ended" | "error">("loading");
  const [fleet, setFleet] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fleet") === "1");
  const [jobs, setJobs] = useState<PosterJobRow[]>([]);
  const [retry, setRetry] = useState(0);
  const [opening, setOpening] = useState<string | null>(null);
  const [openFailed, setOpenFailed] = useState<string | null>(null);
  useEffect(() => {
    if (fleet) return;
    let active = true;
    // A list already on screen stays while it is read again, and a read that fails leaves it.
    const failed = () => setState(now => now === "ready" ? now : "error");
    setState(now => now === "ready" ? now : "loading");
    fetch(`/api/your-jobs/${encodeURIComponent(token)}`, { referrerPolicy: "no-referrer" }).then(async response => {
      if (!active) return;
      if (response.status === 404) { setState("ended"); return; }
      const body = await response.json().catch(() => null) as { jobs?: unknown } | null;
      if (!response.ok || !Array.isArray(body?.jobs)) { failed(); return; }
      setJobs(body!.jobs as PosterJobRow[]); setState("ready");
    }).catch(() => { if (active) failed(); });
    return () => { active = false; };
  }, [token, retry, fleet]);
  // Back from a job, a browser may restore this page as it was left, mid-"Opening…": the list is read again.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setOpening(null); setRetry(value => value + 1);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  async function open(jobId: string) {
    if (opening) return;
    setOpening(jobId); setOpenFailed(null);
    try {
      const response = await fetch(`/api/your-jobs/${encodeURIComponent(token)}/open`, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }), referrerPolicy: "no-referrer" });
      const body = await response.json().catch(() => null) as { url?: unknown; code?: unknown } | null;
      // The other 404 is one job gone from the list, said on its own row below.
      if (response.status === 404 && body?.code === "poster_jobs_link_invalid") { setState("ended"); return; }
      if (!response.ok || typeof body?.url !== "string") throw new Error("open_failed");
      window.location.assign(body.url);
    } catch { setOpenFailed(jobId); setOpening(null); }
  }
  return <MinimalSiteLayout>
    <Helmet><title>{fleet ? "Your fleet" : "Your jobs"} | Fullshift</title><meta name="robots" content="noindex,nofollow" /></Helmet>
    <div className="bare-page"><div className="bare-screen your-jobs" role="region" aria-label={fleet ? "Your fleet" : YOUR_JOBS_TITLE}>
      <div className="your-jobs-head">
        <h1>{fleet ? "Your fleet" : YOUR_JOBS_TITLE}</h1>
        {(fleet || state === "ready") && <button className="bare-link" onClick={() => setFleet(!fleet)}>{fleet ? "Your jobs" : "Manage your fleet"} ›</button>}
        {!fleet && state !== "ended" && <a className="ms-button your-jobs-post" href={START_JOB_PATH}><Plus size={17} aria-hidden="true" />{POST_ANOTHER_JOB}</a>}
      </div>
      {!fleet && state === "loading" && <p role="status">Loading…</p>}
      {!fleet && state === "ended" && <p>{YOUR_JOBS_LINK_ENDED}</p>}
      {!fleet && state === "error" && <div role="alert"><p>{YOUR_JOBS_UNAVAILABLE}</p>
        <button type="button" className="ms-button" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
      {fleet && <SiteFleet key={token} token={token} />}
      {state === "ready" && !fleet && (jobs.length === 0 ? <p>{YOUR_JOBS_EMPTY}</p> : <>
        <p className="your-jobs-count" role="status">{jobs.length} {jobs.length === 1 ? "job" : "jobs"}</p>
        <ul className="your-jobs-list">{jobs.map(job => {
          const title = job.sentence || SENTENCE_PENDING;
          return <li key={job.id} className="your-jobs-row">
            <TaskThumbnail src={job.thumbnailUrl} title={title} taskFamily={job.taskFamily} source={job.thumbnailSource} drawing={job.drawing} />
            <div className="your-jobs-words">
              <p className={job.sentence ? "your-jobs-sentence" : "your-jobs-sentence your-jobs-sentence-missing"}>{title}</p>
              <div className="your-jobs-meta">
                {job.place && <span><MapPin size={14} aria-hidden="true" />{job.place}</span>}
                <span className={`your-jobs-status your-jobs-status-${job.status.kind}`}>{posterJobStatusLabel(job.status)}</span>
              </div>
              {openFailed === job.id && <p role="alert" className="ms-field-hint">{OPEN_JOB_FAILED}</p>}
            </div>
            <button type="button" className="opportunity-open your-jobs-open" onClick={() => void open(job.id)} disabled={opening !== null}
              aria-label={`${OPEN_JOB}: ${title}`}>{opening === job.id ? "Opening…" : OPEN_JOB}</button>
          </li>;
        })}</ul>
      </>)}
    </div></div>
  </MinimalSiteLayout>;
}
