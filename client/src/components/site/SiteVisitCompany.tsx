import type { User } from "firebase/auth";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { SEND_FINAL_TERMS_NUDGE, SITE_VISIT_FAILED, type CompanySiteVisitData } from "@/lib/siteVisit";
import { VisitPanel, visitRefusal, type VisitPress } from "@/components/site/SiteVisit";

/**
 * The visit on a company's job page, once it met the site (owner, 2026-12-08). After a "Yes" on "Did the visit happen?"
 * the page leads with the nudge to send final terms; the form is prefilled from what the company said it would check.
 */
export function SiteVisitCompanySection({ user, jobId, check, data, onChanged }: { user: User; jobId: string; check: string; data: CompanySiteVisitData; onChanged: () => void }) {
  const press: VisitPress = async (action, body) => {
    try {
      const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(jobId)}/site-visit/${action}`, { method: "POST", credentials: "include",
        headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })), body: JSON.stringify(body) });
      return await visitRefusal(response);
    } catch { return SITE_VISIT_FAILED; }
  };
  return <>
    {data.visit.happened && <p className="site-visit-nudge pilot-status pilot-status-confirmed" role="status"><a className="ms-text-link" href="#final-terms">{SEND_FINAL_TERMS_NUDGE}</a></p>}
    <VisitPanel reader="company" view={data.visit} company="the site" press={press} check={check} onChanged={onChanged} />
  </>;
}
