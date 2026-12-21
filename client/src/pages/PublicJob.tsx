import { Suspense, lazy, useEffect, useState } from "react";
import { useParams } from "wouter";
import { SEO } from "@/components/SEO";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { companyApplicationHref, companyJobSignInHref } from "@/lib/authReturnPath";
import { isApprovedDeploymentCompany } from "@/lib/robotTeamAccess";
import { APPLY_TO_SEE_LABEL, JOB_GONE_HEADING, JOB_GONE_LINE, PROVIDER_PAGE_LINK_LABEL, PUBLIC_PAGE_PRIVACY_LINE, postedAgoInLine, publicJobHref, robotsInLine, publicJobRead,
  type PublicJobPageView, type PublicJobView } from "@/lib/publicJobs";
import { JobDescriptionDetails } from "@/components/site/JobDescriptionDetails";
import { AssemblyPlate, LineIcon } from "@/components/site/BenchArt";
import { jobDescriptionParts } from "@/lib/jobDescriptionParts";
import "@/components/site/jobPageStyles";
import { BRAND } from "@/data/brand";
const CompanyJob = lazy(() => import("./CompanyJob"));

const BASE_URL = BRAND.origin;

/**
 * A job's public page (owner, 2026-12-08), at the same address the server renders for crawlers (`routes/public-job-pages.ts`):
 * the title, the kind of robot, the state, the screened summary, a few fact values, how long ago it was posted, and
 * "Get access to see the full job". An approved company that is signed in goes straight to the company's page for the job (the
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
      : state === "loading" ? <div className="pj bench-page bench-width b-pad"><p role="status">Loading…</p></div>
      : state === "gone" ? <Gone /> : state === "missing" ? <Missing /> : <div className="pj bench-page bench-width b-pad">
        <p role="alert">This job could not be loaded. Try again shortly.</p>
        <p><a href="/jobs">{PROVIDER_PAGE_LINK_LABEL}</a></p></div>}
  </MinimalSiteLayout>;
}

function JobBody({ job, more, jobId, signInHref, signedIn }: { job: PublicJobView; more: PublicJobPageView["more"]; jobId: string; signInHref: string; signedIn: boolean }) {
  const parts = jobDescriptionParts(job.summary);
  const paragraphs = parts.words.split(/\n+/).map(part => part.trim()).filter(Boolean);
  const description = `${job.robot} job in ${job.state}. ${job.summary.replace(/\s+/g, " ").slice(0, 120)}`;
  // Bench's job page (owner, 2026-12-11): the way back to the list, the title, the meta line; the site's words and its labelled
  // answers on the left; the details, "Get access to see the full job", the sign-in line and the privacy line in a panel on the right.
  return <article className="pj bench-page bench-width b-pad" data-public-job-page={job.slug}>
    <SEO title={`${job.title} | ${job.state}`} description={description} canonical={`${BASE_URL}${publicJobHref(job.slug)}`} />
    <a className="b-back" href="/jobs"><LineIcon name="prev" />{PROVIDER_PAGE_LINK_LABEL}</a>
    <h1>{job.title}</h1>
    <p className="b-lead pj-meta">{robotsInLine(job.robot)}, {job.state}, <time dateTime={job.postedOn}>{postedAgoInLine(job.postedAgo)}</time></p>
    <div className="b-split pj-split">
      <section className="pj-job" aria-labelledby="pj-job-heading">
        <h2 id="pj-job-heading">The job</h2>
        <div className="pj-summary">{paragraphs.map((part, at) => <p key={at}>{part}</p>)}</div>
        <JobDescriptionDetails details={parts.details} className="b-facts" />
      </section>
      <aside className="b-panel pj-panel" aria-labelledby="pj-details-heading">
        <h2 id="pj-details-heading">Details</h2>
        <dl className="b-facts pj-facts">
          <div><dt>Kind of robot</dt><dd>{job.robot}</dd></div>
          <div><dt>State</dt><dd>{job.state}</dd></div>
          {job.facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
        <a className="pj-primary" href={companyApplicationHref(jobId)} data-apply>{APPLY_TO_SEE_LABEL}</a>
        {!signedIn && <p className="pj-signin">Already approved? <a className="b-link" href={signInHref}>Sign in</a></p>}
        <small className="pj-note"><LineIcon name="lock" /> {PUBLIC_PAGE_PRIVACY_LINE}</small>
      </aside>
    </div>
    {more.length > 0 && <section className="pj-more" aria-labelledby="pj-more"><h2 id="pj-more">More open jobs</h2>
      <ul>{more.map(item => <li key={item.slug}><a className="b-link" href={publicJobHref(item.slug)}>{item.title}</a> <span>{item.state}</span></li>)}</ul>
      <p><a className="b-link" href="/jobs">{PROVIDER_PAGE_LINK_LABEL}</a></p></section>}
  </article>;
}

/** The job no longer listed and the job that never was: Bench's intro with the drawing beside it. */
function JobIntro({ title, line, data }: { title: string; line?: string; data: Record<string, string> }) {
  return <div className="pj bench-page bench-width b-pad" {...data}>
    <section className="b-intro pj-intro" aria-labelledby="pj-intro-heading">
      <div className="b-intro-copy">
        <h1 id="pj-intro-heading">{title}</h1>
        {line && <p className="b-lead">{line}</p>}
        <div className="b-actions"><a className="pj-primary" href="/jobs">{PROVIDER_PAGE_LINK_LABEL}</a></div>
      </div>
      <div className="b-diagram"><AssemblyPlate /></div>
    </section>
  </div>;
}

function Gone() {
  return <>
    <SEO title={JOB_GONE_HEADING} description={`${JOB_GONE_HEADING}. ${JOB_GONE_LINE}`} noIndex />
    <JobIntro title={JOB_GONE_HEADING} line={JOB_GONE_LINE} data={{ "data-public-job-gone": "" }} />
  </>;
}

function Missing() {
  return <>
    <SEO title="Job not found" description="This job page does not exist." noIndex />
    <JobIntro title="We could not find that job" data={{ "data-public-job-missing": "" }} />
  </>;
}
