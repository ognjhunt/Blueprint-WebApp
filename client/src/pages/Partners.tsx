import { useEffect } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";
import { SEO } from "@/components/SEO";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { SampleJob } from "@/components/site/SampleJob";
import { LIVE_JOBS_EMPTY, LiveJobs, useLiveJobs } from "@/components/site/LiveJobs";
import { OpenNow } from "@/components/site/OpenNow";
import { PublicJobsList } from "@/components/site/PublicJobsList";
import { ExampleClipCard } from "@/components/site/ExampleClips";
import { PublicButton, PublicSection, PublicSteps } from "@/components/site/PublicParts";
import { JOBS_CLIPS } from "@/lib/exampleClips";
import {
  FIND_JOBS_PATH, HOW_COMPANY_STEPS, PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, PARTNERS_TITLE, SAMPLE_JOB,
  SEE_SAMPLE_JOB, VISIT_WORTH_IT_LINE,
} from "@/lib/publicCopy";

// Step 1 is its number and title only here: the form beside it asks the four fields its line names. The company's steps
// are on this page only (the home page shows the site's three, 2026-12-09).
const PAGE_STEPS = HOW_COMPANY_STEPS.map((step, index) => index === 0 ? { key: step.key, title: step.title } : step);

/**
 * Find jobs (/jobs; /partners lands here): the company's side of the board (2026-12-06 redesign). The hero with
 * "Apply to see jobs" and "See a sample job", and "Already approved? Sign in" (friction audit C-4); the live jobs beside
 * it when there are any; one section, "How it works", with the three steps beside the one application (owner, 2026-12-08:
 * the form above the samples, the page shorter, and no "What you get" cards, which said the steps again); then the sample
 * job, with one quiet line when no job is live, then six computer-made example jobs as clips (owner, 2026-12-10). The header's "Find jobs" link lands here (owner, 2026-11-20).
 */
export default function Partners() {
  const signedIn = Boolean(useOptionalAuth()?.currentUser);
  const jobs = useLiveJobs();
  const hasJobs = Boolean(jobs && jobs.length);
  // The page loads after the browser has looked for the anchor, so /jobs#sample-job opens on the sample here.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#sample-job" || hash === "#partner-application") document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: "start" });
  }, []);
  return <>
    <SEO title={`${PARTNERS_PAGE_NAME} | Blueprint`} description={PARTNERS_SEO_DESCRIPTION} canonical={FIND_JOBS_PATH} />
    <div className="pp bare-forms find-jobs">
      <section className="pp-hero" aria-labelledby="find-jobs-title">
        <div className={hasJobs ? "pp-wrap pp-hero-grid" : "pp-wrap"}>
          <div className="pp-hero-copy">
            {/* What a company does here, and what the packet is for; how a meeting is made is said once, by the sample job
                (owner, 2026-12-01: "find other places like this where we go in super depth on how something works"). */}
            <h1 id="find-jobs-title">{PARTNERS_TITLE}</h1>
            <p className="pp-hero-sub">{`Review real jobs and apply to the ones you can do. ${VISIT_WORTH_IT_LINE}`}</p>
            <div className="pp-actions">
              <PublicButton href="#partner-application">{SAMPLE_JOB.cta}</PublicButton>
              <PublicButton href="#sample-job" quiet>{SEE_SAMPLE_JOB}</PublicButton>
            </div>
            {/* Signed in already: straight to the jobs; signed out: the sign-in page, then the jobs. */}
            <p className="pp-note find-jobs-access">Already approved? {signedIn
              ? <a href={BROWSE_JOBS_PATH}>See jobs</a> : <a href={jobLibrarySignInHref()}>Sign in</a>}</p>
          </div>
          {hasJobs && <LiveJobs jobs={jobs} />}
        </div>
      </section>

      <OpenNow />

      {/* The open jobs, one public page each (owner, 2026-12-08); read after the page loads. */}
      <PublicJobsList />

      {/* How it works and Apply in one section: the steps beside the form, so step 1 is only its number and title. */}
      <section className="pp-section find-jobs-apply" id="how-it-works" aria-labelledby="how-it-works-heading">
        <div className="pp-wrap find-jobs-apply-grid">
          <div className="find-jobs-apply-steps">
            <header className="pp-section-head"><h2 className="pp-label" id="how-it-works-heading">How it works</h2></header>
            <PublicSteps steps={PAGE_STEPS} label="How it works for deployment companies" stacked />
          </div>
          <div className="bare-screen bare-company-application" id="partner-application">
            <PartnerApplication />
          </div>
        </div>
      </section>

      <div className="pp-section find-jobs-sample">
        <div className="pp-wrap">
          {jobs && !jobs.length && <p className="pp-note pp-note-quiet find-jobs-empty" role="status">{LIVE_JOBS_EMPTY}</p>}
          <SampleJob />
        </div>
      </div>

      {/* Six more computer-made clips (owner, 2026-12-10: the clips in the hero card, six here and six on /jobs). Not among the
          sample jobs above, which are real deployments with the companies' own videos; these are made up. No company answers: the reader is a company. */}
      <PublicSection id="example-jobs" label="Example jobs" title="What a job can look like once a company puts a robot to work on it." className="find-jobs-clips">
        <ExampleClipCard clips={JOBS_CLIPS} showAnswers={false} />
      </PublicSection>
    </div>
  </>;
}
