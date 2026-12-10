import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { taskFamilyOfCategoryTitle, type PublicLiveJob } from "@/types/taskBrowse";
import { JobDrawing, jobIllustrationKind, type JobIllustrationKind } from "./TaskThumbnail";
import { READER_JOB_KINDS } from "@/lib/jobFacts";

export const LIVE_JOBS_HEADING = "Live jobs";
export const LIVE_JOBS_LEAD = "Jobs sites have posted. Open one to apply.";
export const LIVE_JOB_OPEN = "See job";
/** Said when the list was read and holds no live job (outreach playbook fix 12, 2026-11-27). */
export const LIVE_JOBS_EMPTY = "No live jobs right now. New jobs appear here when a site posts one.";

/**
 * Each row's picture (owner, 2026-12-01): the line drawing the Find jobs cards draw for its kind of job, small, chosen only
 * from the row's own fixed words: a category's title by the cards' rule with that category (`jobIllustrationKind`), else
 * the kind the video reading named (`kindKey`). Never the site's thumbnail or words, which are for approved companies.
 */
export function liveJobDrawingKind(job: Pick<PublicLiveJob, "kind"> & { kindKey?: unknown }): JobIllustrationKind {
  const family = taskFamilyOfCategoryTitle(job.kind);
  if (family !== null) return jobIllustrationKind(job.kind, family);
  return (READER_JOB_KINDS as readonly unknown[]).includes(job.kindKey) ? job.kindKey as JobIllustrationKind : jobIllustrationKind(job.kind, "");
}

const day = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
};

const isRef = (value: unknown): value is string => typeof value === "string" && /^l-[a-f0-9]{32}$/.test(value);

/**
 * The live jobs anyone may see on /jobs (owner, 2026-11-23), from `/api/public/live-jobs`: each job's kind, country,
 * the day it was posted and whether its simulation is ready, nothing a site said, with the drawing of its kind. Each row
 * opens the job's page: an approved company reads the job there, and anyone else is asked to apply and comes back to
 * that job once approved. Says plainly when the list was read and holds no live job; shows nothing when it cannot be read.
 */
/** The public list, read once: null until read (or when it cannot be read), then the jobs, possibly none. */
export function useLiveJobs(enabled = true): PublicLiveJob[] | null {
  const [jobs, setJobs] = useState<PublicLiveJob[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetch("/api/public/live-jobs").then(response => response.ok ? response.json() : null)
      .then((data: { jobs?: unknown } | null) => {
        if (!active || !Array.isArray(data?.jobs)) return;
        setJobs(data.jobs.filter((job): job is PublicLiveJob => Boolean(job) && typeof job.kind === "string"
          && typeof job.postedOn === "string" && typeof job.simulationReady === "boolean"));
      }).catch(() => undefined);
    return () => { active = false; };
  }, [enabled]);
  return jobs;
}

/**
 * Pass `jobs` when the page has read the list itself (Find jobs shows the list high only when it has jobs, and says it
 * is empty in one quiet line above the example jobs: 2026-12-06 redesign); without it the list reads itself.
 */
export function LiveJobs({ jobs: given }: { jobs?: PublicLiveJob[] | null } = {}) {
  const read = useLiveJobs(given === undefined);
  const jobs = given === undefined ? read : given;
  if (!jobs) return null;
  if (!jobs.length) return <section className="live-jobs" aria-labelledby="live-jobs-heading">
    <h2 id="live-jobs-heading">{LIVE_JOBS_HEADING}</h2>
    <p className="live-jobs-lead">{LIVE_JOBS_EMPTY}</p>
  </section>;
  return <section className="live-jobs" aria-labelledby="live-jobs-heading">
    <h2 id="live-jobs-heading">{LIVE_JOBS_HEADING}</h2>
    <p className="live-jobs-lead">{LIVE_JOBS_LEAD}</p>
    <ul>
      {jobs.map((job, index) => {
        const meta = [job.country, day(job.postedOn) && `Posted ${day(job.postedOn)}`, job.simulationReady ? "Simulation ready" : null]
          .filter(Boolean).join(" · ");
        const body = <>
          <span className="live-job-picture"><JobDrawing kind={liveJobDrawingKind(job)} /></span>
          <span className="live-job-text"><strong>{job.kind}</strong><span>{meta}</span></span>
        </>;
        return <li key={job.ref ?? `${job.postedOn}-${index}`}>
          {isRef(job.ref)
            ? <a className="live-job" href={`/jobs/${job.ref}`}>{body}
              <span className="live-job-open">{LIVE_JOB_OPEN}<ArrowRight size={16} aria-hidden="true" /></span></a>
            : <div className="live-job">{body}</div>}
        </li>;
      })}
    </ul>
    <p><a href="#partner-application">Apply to see jobs</a></p>
  </section>;
}
