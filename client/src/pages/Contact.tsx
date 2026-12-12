/**
 * Two public entry points, bare bones (2026-11-11). Sites start a job (the start form owns its screens); companies
 * apply to see the jobs sites send (sharing is the service, 2026-11-12: a site does not choose to share), and approved,
 * signed-in companies see the job library here. Before approval it shows the application form, the same one as Find jobs (Bench, 2026-12-11).
 */
import { useCallback, useState } from "react";
import { useLocation } from "wouter";

import { SEO } from "@/components/SEO";
import { LineIcon } from "@/components/site/BenchArt";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { TaskBrowse } from "@/components/site/TaskBrowse";
import { CompanyAsideNav } from "@/components/workspace/CompanyAsideNav";
import { COMPANY_APPLICATION_PATH, FIND_JOBS, POST_JOB, POST_PATH, ROBOT_TEAM_SEO_DESCRIPTION, START_SEO_DESCRIPTION } from "@/lib/publicCopy";
import { BROWSE_JOBS_PATH, BROWSE_JOBS_TITLE } from "@/lib/robotTeamAccess";
import { useOptionalAuth } from "@/contexts/AuthContext";

/** What the page is, for a visitor who may apply, and for an approved company (or staff) the library is shown to. */
const ROBOT_TEAM_INTRO = { apply: "Apply to see jobs", library: BROWSE_JOBS_TITLE } as const;

export default function Contact() {
  const [location] = useLocation();
  const isSite = location !== BROWSE_JOBS_PATH;
  // The heading follows the library: an approved, signed-in company is not asked to apply.
  const auth = useOptionalAuth();
  const [accessResolved, setAccessResolved] = useState<boolean | null>(null);
  const [applied, setApplied] = useState(false);
  // An approved deployment company (not staff, not a technology partner) also sees its own links beside the jobs (Bench).
  const [company, setCompany] = useState(false);
  const setLibrary = useCallback((shown: boolean, hasApplied = false, isCompany = false) => {
    setAccessResolved(shown); setApplied(hasApplied); setCompany(isCompany); }, []);
  const library = accessResolved ?? Boolean(auth?.currentUser);
  // While the jobs load for a signed-in account, the page holds the screen's height (`bare-site-loading`) and the board's
  // columns as an approved company's board has them, so neither the footer nor the jobs' column moves when they arrive.
  const loadingBoard = library && accessResolved === null;
  // A company that has already applied sees the page's name; its status line says where it stands.
  const intro = ROBOT_TEAM_INTRO[library || applied ? "library" : "apply"];

  if (!isSite) {
    return (
      <>
        <SEO title={`${intro} | Blueprint`} description={ROBOT_TEAM_SEO_DESCRIPTION} canonical={BROWSE_JOBS_PATH} />
        {/* Before the library: Bench's Apply to see jobs (2026-12-11), the way back, then the title and the intro on the left
            beside the application on the right (`partners.css`). The same elements stay mounted when one becomes the other.
            The library is Bench's workspace (2026-12-11, `company-workspace.css`): the title and Overview, the company's links
            on the left, the jobs on the right; the links and Overview take their own places, so TaskBrowse stays mounted. */}
        <div className={library ? `cw rt-board-page${loadingBoard ? " bare-site-loading" : ""}` : "bare-forms rt-apply-page"}>
          <div className={library ? `cw-width cw-workspace rt-board${company || loadingBoard ? " rt-board-company" : ""}` : "rt-apply bench-page bench-width b-pad"}>
            {/* "‹ Find jobs" goes back to the application's own place on Find jobs, the one this page points to. */}
            {!library && <a className="b-back" href={COMPANY_APPLICATION_PATH}><LineIcon name="prev" />{FIND_JOBS}</a>}
            <h1 id="robot-team-title">{intro}</h1>
            {library && company && <a className="cw-btn cw-btn-alt rt-board-overview" href="/app">Overview</a>}
            {library && company && <aside className="cw-aside rt-board-aside" aria-labelledby="ch-aside"><CompanyAsideNav current="find" plain /></aside>}
            <div className={library ? "cw-main rt-board-jobs" : "rt-apply-access"} id="robot-team-access">
              <TaskBrowse onLibrary={setLibrary} />
            </div>
            {!library && <p className="rt-apply-post">Have a job to automate? <a className="b-link" href={POST_PATH}>{POST_JOB}</a></p>}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <SEO title={`${POST_JOB} | Blueprint`} description={START_SEO_DESCRIPTION} canonical={POST_PATH} />
      <div className="bare-page dj-post-page">
        <SiteCaptureStart />
      </div>
    </>
  );
}
