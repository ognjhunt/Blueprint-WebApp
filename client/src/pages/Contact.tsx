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
import "@/components/workspace/workspaceStyles";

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
  // While the sign-in is checked in a browser that holds a saved session, the page is the board's loading layout from its
  // first render, as it is for a signed-in account whose jobs load. Before, it was first drawn as a visitor's (the way
  // back above the title, one column) and moved into the board when the sign-in answered: measured 2026-12-12 after
  // "Accept and see jobs", 0.1457 on a laptop and 0.097 on a phone. Only the layout is chosen early: nothing of the
  // account is drawn until its access is read. A signed-in account that may not see jobs then gets the application.
  const restoringSession = auth?.loading === true && !auth.currentUser && auth.sessionHeld === true;
  const library = accessResolved ?? (Boolean(auth?.currentUser) || restoringSession);
  // The page's elements: the visitor's (the prerendered page, adopted as it is) or those drawn for the account a saved
  // session holds, from the board's loading layout on. The board is never drawn in the visitor's elements, nor the
  // visitor's page in the board's when a saved session answers no account (it lapsed): either is a new set of elements.
  const drawnFor = auth?.sessionHeld && (auth.loading || auth.currentUser) ? "session" : "visitor";
  // While the jobs load for a signed-in account, the page holds the screen's height (`bare-site-loading`) and the board's
  // columns as an approved company's board has them, so neither the footer nor the jobs' column moves when they arrive.
  const loadingBoard = library && accessResolved === null;
  // A company that has already applied sees the page's name; its status line says where it stands.
  // Until the access read answers, a signed-in visitor gets the company's board (its two columns are fixed by the grid, so
  // the jobs column already sits where it will): an approved company is who signs in here. Staff, once resolved, get the full width.
  const companyBoard = company || (accessResolved === null && library);
  const intro = ROBOT_TEAM_INTRO[library || applied ? "library" : "apply"];

  if (!isSite) {
    return (
      <>
        <SEO title={`${intro} | Blueprint`} description={ROBOT_TEAM_SEO_DESCRIPTION} canonical={BROWSE_JOBS_PATH} />
        {/* Before the library: Bench's Apply to see jobs (2026-12-11), the way back, then the title and the intro on the left
            beside the application on the right (`partners.css`). The same elements stay mounted when one becomes the other.
            The library is Bench's workspace (2026-12-11, `company-workspace.css`): the title and Overview, the company's links
            on the left, the jobs on the right; the links and Overview take their own places, so TaskBrowse stays mounted.
            The one exception is the `key`: the prerendered page is a visitor's and is adopted as it is, so in a browser
            that holds a session the board's layout follows straight after as new elements, not the visitor's moved. */}
        <div key={drawnFor}
          className={library ? `cw rt-board-page${loadingBoard ? " bare-site-loading" : ""}` : "bare-forms rt-apply-page"}>
          <div className={library ? `cw-width cw-workspace rt-board${companyBoard ? " rt-board-company" : ""}` : "rt-apply bench-page bench-width b-pad"}>
            {/* "‹ Find jobs" goes back to the application's own place on Find jobs, the one this page points to. */}
            {!library && <a className="b-back" href={COMPANY_APPLICATION_PATH}><LineIcon name="prev" />{FIND_JOBS}</a>}
            <h1 id="robot-team-title">{intro}</h1>
            {/* While the access read is pending the row already has the button's height (an invisible stand-in with its classes,
                so the same box at every width), so the jobs do not move down when Overview arrives; staff, once resolved, lose it. */}
            {library && !company && accessResolved === null && <span className="cw-btn cw-btn-alt rt-board-overview" aria-hidden="true" style={{ visibility: "hidden" }}>Overview</span>}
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
