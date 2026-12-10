import { useEffect, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";
import { SEO } from "@/components/SEO";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { SampleJob } from "@/components/site/SampleJob";
import { PublicJobsList } from "@/components/site/PublicJobsList";
import { OPEN_JOBS_NONE_LINE, openJobsJumpLabel } from "@/lib/publicJobs";
import { PublicButton, PublicSteps } from "@/components/site/PublicParts";
import {
  FIND_JOBS_PATH, HOW_COMPANY_STEPS, PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, PARTNERS_TITLE, SAMPLE_JOB,
  SEE_EXAMPLE_JOBS, VISIT_WORTH_IT_LINE,
} from "@/lib/publicCopy";

// Step 1 is its number and title only here: the form beside it asks the four fields its line names. The company's steps
// are on this page only (the home page shows the site's three, 2026-12-09).
const PAGE_STEPS = HOW_COMPANY_STEPS.map((step, index) => index === 0 ? { key: step.key, title: step.title } : step);

/**
 * Find jobs (/jobs; /partners lands here): the company's side of the board (2026-12-06 redesign). The hero with
 * "Apply to see jobs" and "See example jobs", and "Already approved? Sign in" (friction audit C-4), one column; the one
 * list of open jobs directly under it (owner, 2026-12-10: no Live jobs box, no Open now counts); one section, "How it works", with the three steps beside the one application (owner, 2026-12-08:
 * the form above the example jobs, the page shorter, and no "What you get" cards, which said the steps again); then the
 * example jobs (six computer-made clips with made-up job details, which replaced the five real sample jobs; owner,
 * 2026-12-10), with one quiet line when no job is live. The header's "Find jobs" link lands here (owner, 2026-11-20).
 */
export default function Partners() {
  const signedIn = Boolean(useOptionalAuth()?.currentUser);
  // Set once the open-jobs list has been read without a filter: true when no job is open and none is shown only to approved companies.
  const [noOpenJobs, setNoOpenJobs] = useState(false);
  // What the list shows once read, for the link under the hero that jumps down to it.
  const [shown, setShown] = useState<{ cards: number; total: number; filtered: boolean } | null>(null);
  const jumpLabel = shown ? openJobsJumpLabel(shown) : null;
  // The page loads after the browser has looked for the anchor, so /jobs#sample-job opens on the example jobs here.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#sample-job" || hash === "#partner-application") document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: "start" });
  }, []);
  return <>
    <SEO title={`${PARTNERS_PAGE_NAME} | Blueprint`} description={PARTNERS_SEO_DESCRIPTION} canonical={FIND_JOBS_PATH} />
    <div className="pp bare-forms find-jobs">
      <section className="pp-hero" aria-labelledby="find-jobs-title">
        <div className="pp-wrap">
          <div className="pp-hero-copy">
            {/* What a company does here, and what the packet is for; how a meeting is made is said once, by the example jobs
                (owner, 2026-12-01: "find other places like this where we go in super depth on how something works"). */}
            <h1 id="find-jobs-title">{PARTNERS_TITLE}</h1>
            <p className="pp-hero-sub">Review real jobs and apply to the ones you can do.<span className="pp-hero-sub-more"> {VISIT_WORTH_IT_LINE}</span></p>
            <div className="pp-actions">
              <PublicButton href="#partner-application">{SAMPLE_JOB.cta}</PublicButton>
              <PublicButton href="#sample-job" quiet>{SEE_EXAMPLE_JOBS}</PublicButton>
            </div>
            {/* Signed in already: straight to the jobs; signed out: the sign-in page, then the jobs. */}
            <p className="pp-note find-jobs-access">Already approved? {signedIn
              ? <a href={BROWSE_JOBS_PATH}>See jobs</a> : <a href={jobLibrarySignInHref()}>Sign in</a>}</p>
            {/* Its line is held, empty, until the list is read (the prerendered page has it too), so the hero and everything under it stay put. */}
            {jumpLabel ? <p className="pp-note find-jobs-access find-jobs-jump"><a href="#open-jobs">{jumpLabel}</a></p>
              : !shown && <p className="pp-note find-jobs-access find-jobs-jump find-jobs-jump-pending" aria-hidden="true" data-pj-pending />}
          </div>
        </div>
      </section>

      {/* The open jobs, one card and one public page each (owner, 2026-12-08 and 2026-12-10); read after the page loads. */}
      <PublicJobsList onEmptyChange={setNoOpenJobs} onShownChange={setShown} />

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
          {noOpenJobs && <p className="pp-note pp-note-quiet find-jobs-empty" role="status">{OPEN_JOBS_NONE_LINE}</p>}
          <SampleJob />
        </div>
      </div>

    </div>
  </>;
}
