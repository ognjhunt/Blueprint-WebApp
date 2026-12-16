import { useEffect, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";
import { currentClaimKey } from "@/lib/claimListing";
import { SEO } from "@/components/SEO";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { SampleJob } from "@/components/site/SampleJob";
import { PublicJobsList } from "@/components/site/PublicJobsList";
import { OPEN_JOBS_NONE_LINE } from "@/lib/publicJobs";
import { PublicButton } from "@/components/site/PublicParts";
import {
  EVERYDAY_ANSWERS, FIND_JOBS_PATH, HOW_COMPANY_STEPS, PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, PARTNERS_TITLE, SAMPLE_JOB, SEE_EXAMPLE_JOBS,
  VISIT_WORTH_IT_LINE,
} from "@/lib/publicCopy";

// A deployment company's three steps (`HOW_COMPANY_STEPS`, the same words as the home page's switch), in Bench's numbered
// rows (2026-12-11). Step 1 is its number and title only here: the form beside it asks the four fields its line names.
const PAGE_STEPS = HOW_COMPANY_STEPS.map((step, index) => index === 0 ? { key: step.key, title: step.title } : step);

/**
 * Find jobs (/jobs; /partners lands here): the company's side of the board, in the Bench look (owner, 2026-12-11). The
 * intro: the title, the lead (its second sentence, `VISIT_WORTH_IT_LINE`, left out on a phone), "Get access to jobs", "See
 * example jobs" and "Already approved? Sign in" (friction audit C-4); the one list of open jobs directly under it (owner, 2026-12-10: no
 * Live jobs box, no Open now counts); "How it works" beside the one application (owner, 2026-12-08: the form above the
 * example jobs); the example jobs (computer-made clips with made-up details; owner, 2026-12-10; the packing job leads, 2026-12-14), with one quiet line
 * when no job is live; then what else a live job shows and how a company answers. The header's "Find jobs" lands here.
 */
export default function Partners() {
  const signedIn = Boolean(useOptionalAuth()?.currentUser);
  // Set once the open-jobs list has been read without a filter: true when no job is open and none is shown only to approved companies.
  const [noOpenJobs, setNoOpenJobs] = useState(false);
  // A listing's claim key from the address (`claimListing.ts`), read once drawn so the first draw matches the prerendered page.
  const [claimKey, setClaimKey] = useState<string | null>(null);
  useEffect(() => { setClaimKey(currentClaimKey()); }, []);
  // The page loads after the browser has looked for the anchor, so /jobs#sample-job opens on the example jobs here.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#sample-job" || hash === "#partner-application") document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: "start" });
  }, []);
  return <>
    <SEO title={`${PARTNERS_PAGE_NAME} | Fullshift`} description={PARTNERS_SEO_DESCRIPTION} canonical={FIND_JOBS_PATH} />
    <div className="find-jobs bench-page">
      <section className="fj-intro" aria-labelledby="find-jobs-title">
        <div className="fj-pitch">
          {/* What a company does here, and what the packet is for; how a meeting is made is said once, under the example jobs
              (owner, 2026-12-01: "find other places like this where we go in super depth on how something works"). */}
          <h1 id="find-jobs-title">{PARTNERS_TITLE}</h1>
          {/* The second sentence has its own element so a phone can leave it out (owner, 2026-12-10); the words are the same. */}
          <p className="fj-lead">Review real jobs and apply to the ones you can do.<span className="fj-lead-more"> {VISIT_WORTH_IT_LINE}</span></p>
          <div className="fj-actions">
            <PublicButton href="#partner-application">{SAMPLE_JOB.cta}</PublicButton>
            <a className="fj-link" href="#sample-job">{SEE_EXAMPLE_JOBS}</a>
          </div>
          {/* Signed in already: straight to the jobs; signed out: the sign-in page, then the jobs. */}
          <p className="fj-access find-jobs-access">Already approved? {signedIn
            ? <a className="fj-link" href={BROWSE_JOBS_PATH}>See jobs</a> : <a className="fj-link" href={jobLibrarySignInHref(claimKey)}>Sign in</a>}</p>
        </div>
      </section>

      {/* The open jobs, one row and one public page each (owner, 2026-12-08 and 2026-12-10); read after the page loads. */}
      <PublicJobsList onEmptyChange={setNoOpenJobs} />

      {/* How it works beside the one application. */}
      <section className="fj-feature fj-apply" id="how-it-works" aria-labelledby="how-it-works-heading">
        <div>
          <h2 id="how-it-works-heading">How it works</h2>
          <ol className="fj-steps" aria-label="How it works for deployment companies">
            {PAGE_STEPS.map((step, index) => <li key={step.key}>
              <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <div><h3>{step.title}</h3>{"line" in step && <p>{step.fact} {step.line}</p>}</div>
            </li>)}
          </ol>
        </div>
        <div>
          <h2 id="apply-heading">{SAMPLE_JOB.cta}</h2>
          <div className="fj-panel" id="partner-application">
            <PartnerApplication heading="Your company" headingAs="h3" />
          </div>
        </div>
      </section>

      <SampleJob note={noOpenJobs ? <p className="fj-empty" role="status">{OPEN_JOBS_NONE_LINE}</p> : null} />

      {/* What a live job adds to the examples, and how a company answers (once, under the examples). */}
      <section className="fj-feature fj-more" aria-label="On a live job">
        <div>
          <h3>{SAMPLE_JOB.liveAlsoTitle}</h3>
          <p>{SAMPLE_JOB.liveAlso}</p>
        </div>
        <div>
          <h3>How you answer</h3>
          <p>{`Choose ${EVERYDAY_ANSWERS}. ${SAMPLE_JOB.introduction}`}</p>
          <PublicButton href="#partner-application">{SAMPLE_JOB.cta}</PublicButton>
        </div>
      </section>
    </div>
  </>;
}
