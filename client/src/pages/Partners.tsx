import { useEffect } from "react";
import { BareBig, BareButton, BareScreen } from "@/components/bare/Bare";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";
import { SEO } from "@/components/SEO";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { SampleJob } from "@/components/site/SampleJob";
import { LiveJobs } from "@/components/site/LiveJobs";
import { FIND_JOBS_PATH, PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, PARTNERS_TITLE, VISIT_WORTH_IT_LINE } from "@/lib/publicCopy";

/**
 * Find jobs (/jobs; /partners shows the same page): what a company does next, first (owner, 2026-11-30; friction audit
 * C-4: "Apply to see jobs", which goes to the application, and "Already approved? Sign in"), then the live jobs, as anyone
 * may see them (`LiveJobs`), what an approved deployment company gets, shown with one sample job, then the one
 * application. The header's "Find jobs" link lands here (owner, 2026-11-20).
 */
export default function Partners() {
  const auth = useOptionalAuth();
  const signedIn = Boolean(auth?.currentUser);
  // A saved sign-in still being read: neither link yet, its room kept (S-54).
  const accountPending = !signedIn && auth?.accountPending === true;
  // The page loads after the browser has looked for the anchor, so /jobs#sample-job opens on the sample here.
  useEffect(() => {
    if (window.location.hash === "#sample-job") document.getElementById("sample-job")?.scrollIntoView?.({ block: "start" });
  }, []);
  return <>
    <SEO title={`${PARTNERS_PAGE_NAME} | Blueprint`} description={PARTNERS_SEO_DESCRIPTION} canonical={FIND_JOBS_PATH} />
    <div className="bare-page bare-forms">
      <div className="bare-company">
        <BareScreen className="bare-company-intro">
          {/* What a company does here, and what the packet is for; how a meeting is made is said once, by the sample job
              (owner, 2026-12-01: "find other places like this where we go in super depth on how something works"). */}
          <BareBig as="h1" sub={`Review real jobs and apply to the ones you can do. ${VISIT_WORTH_IT_LINE}`}>{PARTNERS_TITLE}</BareBig>
          <div className="bare-company-next">
            <BareButton href="#partner-application">Apply to see jobs</BareButton>
            {/* Signed in already: straight to the jobs; signed out: the sign-in page, then the jobs. */}
            <p className="bare-company-access">Already approved? {signedIn ? <a href={BROWSE_JOBS_PATH}>See jobs</a>
              : accountPending ? <span className="bare-pending-room" aria-hidden="true">See jobs</span>
              : <a href={jobLibrarySignInHref()}>Sign in</a>}</p>
          </div>
          <p className="bare-company-access"><a href="#sample-job">See a sample job</a></p>
        </BareScreen>
        <LiveJobs />
        <SampleJob />
        <BareScreen className="bare-company-application">
          <div id="partner-application">
            <PartnerApplication />
          </div>
        </BareScreen>
      </div>
    </div>
  </>;
}
