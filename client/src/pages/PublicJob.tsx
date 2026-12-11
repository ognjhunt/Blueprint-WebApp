import { Fragment, Suspense, lazy, useEffect, useState } from "react";
import { useParams } from "wouter";
import { SEO } from "@/components/SEO";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { companyApplicationHref, companyJobSignInHref } from "@/lib/authReturnPath";
import { isApprovedDeploymentCompany } from "@/lib/robotTeamAccess";
import { APPLY_TO_SEE_LABEL, JOB_GONE_HEADING, JOB_GONE_LINE, OPEN_JOBS_LINK_LABEL, PUBLIC_PAGE_PRIVACY_LINE, postedAgoInLine, publicJobHref, robotsInLine, publicJobRead,
  type PublicJobPageView, type PublicJobView } from "@/lib/publicJobs";
import { JobDescriptionDetails } from "@/components/site/JobDescriptionDetails";
import { jobDescriptionParts } from "@/lib/jobDescriptionParts";
const CompanyJob = lazy(() => import("./CompanyJob"));

const BASE_URL = "https://tryblueprint.io";

/**
 * A job's public page (owner, 2026-12-08), at the same address the server renders for crawlers (`routes/public-job-pages.ts`):
 * the title, the kind of robot, the state, the screened summary, a few fact values, how long ago it was posted, and
 * "Apply to see the full job". An approved company that is signed in goes straight to the company's page for the job (the
 * server opens it from this address). Nothing here names or reaches the site.
 */
export default function PublicJob() {
  const { jobId = "" } = useParams();
  const auth = useOptionalAuth();
  const user = auth?.currentUser ?? null;
  const [state, setState] = useState<"loading" | "ready" | "gone" | "missing" | "error">("loading");
  const [view, setView] = useState<PublicJobPageView | null>(null);
  const [approved, setApproved] = useState(false);
  useEffect(() => {
    let active = true;
    setState("loading");
    fetch(`/api/public/job-pages/${encodeURIComponent(jobId)}`).then(async response => {
      if (!active) return;
      if (response.status === 410) { setState("gone"); return; }
      if (response.status === 404) { setState("missing"); return; }
      const body = response.ok ? await response.json().catch(() => null) as { job?: unknown; more?: PublicJobPageView["more"] } | null : null;
      const job = publicJobRead(body?.job);
      if (!job) { setState("error"); return; }
      setView({ job, more: Array.isArray(body?.more) ? body!.more!.slice(0, 4) : [] });
      setState("ready");
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [jobId]);
  // A signed-in, approved company opens the company's page for this job (the server resolves this address to the job for it).
  useEffect(() => {
    let active = true;
    if (!user) { setApproved(false); return; }
    void isApprovedDeploymentCompany(user).then(value => { if (active) setApproved(value); });
    return () => { active = false; };
  }, [user]);
  if (approved) return <Suspense fallback={<div className="pj"><p role="status">Loading…</p></div>}><CompanyJob /></Suspense>;
  const signInHref = companyJobSignInHref(jobId);
  return <MinimalSiteLayout signInHref={signInHref}>
    {state === "ready" && view ? <JobBody job={view.job} more={view.more} jobId={jobId} signInHref={signInHref} signedIn={Boolean(user)} />
      : state === "loading" ? <div className="pj"><p role="status">Loading…</p></div>
      : state === "gone" ? <Gone /> : state === "missing" ? <Missing /> : <div className="pj"><p role="alert">This job could not be loaded. Try again shortly.</p>
        <p><a href="/jobs">{OPEN_JOBS_LINK_LABEL}</a></p></div>}
  </MinimalSiteLayout>;
}

function JobBody({ job, more, jobId, signInHref, signedIn }: { job: PublicJobView; more: PublicJobPageView["more"]; jobId: string; signInHref: string; signedIn: boolean }) {
  const parts = jobDescriptionParts(job.summary);
  const paragraphs = parts.words.split(/\n+/).map(part => part.trim()).filter(Boolean);
  const description = `${job.robot} job in ${job.state}. ${job.summary.replace(/\s+/g, " ").slice(0, 120)}`;
  return <article className="pj" data-public-job-page={job.slug}>
    <SEO title={`${job.title} | ${job.state}`} description={description} canonical={`${BASE_URL}${publicJobHref(job.slug)}`} />
    <nav className="pj-crumbs" aria-label="Breadcrumb"><a href="/">Blueprint</a> / <a href="/jobs">Jobs</a> / <span>{job.title}</span></nav>
    <h1>{job.title}</h1>
    <p className="pj-meta">{robotsInLine(job.robot)}, {job.state}, <time dateTime={job.postedOn}>{postedAgoInLine(job.postedAgo)}</time></p>
    <h2>The job</h2>
    <div className="pj-summary">{paragraphs.map((part, at) => <p key={at}>{part}</p>)}</div>
    <JobDescriptionDetails details={parts.details} />
    <h2>Details</h2>
    <dl className="pj-facts">
      <dt>Kind of robot</dt><dd>{job.robot}</dd>
      <dt>State</dt><dd>{job.state}</dd>
      {job.facts.map(fact => <Fragment key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></Fragment>)}
    </dl>
    <div className="pj-apply">
      <a className="pj-primary" href={companyApplicationHref(jobId)} data-apply>{APPLY_TO_SEE_LABEL}</a>
      {!signedIn && <a className="pj-quiet" href={signInHref}>Already approved? Sign in</a>}
    </div>
    <p className="pj-note">{PUBLIC_PAGE_PRIVACY_LINE}</p>
    {more.length > 0 && <section className="pj-more" aria-labelledby="pj-more"><h2 id="pj-more">More open jobs</h2>
      <ul>{more.map(item => <li key={item.slug}><a href={publicJobHref(item.slug)}>{item.title}</a> ({item.state})</li>)}</ul>
      <p><a href="/jobs">{OPEN_JOBS_LINK_LABEL}</a></p></section>}
  </article>;
}

function Gone() {
  return <div className="pj" data-public-job-gone>
    <SEO title={JOB_GONE_HEADING} description={`${JOB_GONE_HEADING}. ${JOB_GONE_LINE}`} noIndex />
    <h1>{JOB_GONE_HEADING}</h1><p>{JOB_GONE_LINE}</p><p><a href="/jobs">{OPEN_JOBS_LINK_LABEL}</a></p></div>;
}

function Missing() {
  return <div className="pj" data-public-job-missing>
    <SEO title="Job not found" description="This job page does not exist." noIndex />
    <h1>We could not find that job</h1><p><a href="/jobs">{OPEN_JOBS_LINK_LABEL}</a></p></div>;
}
