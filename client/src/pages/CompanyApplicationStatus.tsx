import { useEffect, useState } from "react";
import { useParams } from "wouter";
import { Helmet } from "@/lib/helmet";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import {
  APPLICATION_APPROVED, APPLICATION_CHECKING, APPLICATION_CHECKING_NEXT, APPLICATION_LINK_ENDED, APPLICATION_LINK_ENDED_NEXT,
  APPLICATION_NOTE_LEAD, APPLICATION_SET_UP, APPLICATION_SIGN_IN_HREF, APPLICATION_SIGN_IN_LEAD, APPLICATION_STATUS_TITLE,
  APPLICATION_UNAVAILABLE, APPLICATION_WAITING_NEXT, APPLY_AGAIN, applicationDeclinedLine, applicationWaitingLine,
  readApplicationStatusView, type ApplicationStatusView,
} from "@/lib/companyApplicationStatus";

/**
 * A deployment company's own application page (owner, 2026-12-02), behind the private link emailed to the application's
 * address (`server/utils/applicationReceipt.ts`): where the application stands, in plain words. Checking automatically;
 * waiting for a person since a date; approved, with a fresh set-up link; or not approved on a date, with the note
 * Fullshift wrote for the company if any, and the form to apply again, filled in.
 */
export default function CompanyApplicationStatus() {
  const { token = "" } = useParams();
  const [state, setState] = useState<"loading" | "ready" | "ended" | "error">("loading");
  const [view, setView] = useState<ApplicationStatusView | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setState("loading");
    fetch(`/api/company-application/status/${encodeURIComponent(token)}`, { referrerPolicy: "no-referrer" }).then(async response => {
      if (!active) return;
      if (response.status === 404) { setState("ended"); return; }
      const read = readApplicationStatusView(await response.json().catch(() => null));
      if (!response.ok || !read) { setState("error"); return; }
      setView(read); setState("ready");
    }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [token, retry]);
  return <MinimalSiteLayout>
    <Helmet><title>Your access request | Fullshift</title><meta name="robots" content="noindex,nofollow" /></Helmet>
    {/* Bench's page box and type (2026-12-11): the title, where the application stands in the lead's size, then its lines. */}
    <div className="bench-page bench-width b-pad application-status" role="region" aria-label={APPLICATION_STATUS_TITLE}>
      <h1>{APPLICATION_STATUS_TITLE}</h1>
      {state === "loading" && <p role="status">Loading…</p>}
      {state === "ended" && <><p>{APPLICATION_LINK_ENDED}</p><p><a href="/sign-in">{APPLICATION_LINK_ENDED_NEXT}</a></p></>}
      {state === "error" && <div role="alert"><p>{APPLICATION_UNAVAILABLE}</p>
        <button type="button" className="ms-button" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}
      {state === "ready" && view && <>
        {view.company && <p className="company-application-name">{view.company}</p>}
        {view.state === "checking" && <><p role="status">{APPLICATION_CHECKING}</p><p>{APPLICATION_CHECKING_NEXT}</p></>}
        {view.state === "waiting" && <><p role="status">{applicationWaitingLine(view.appliedAtIso)}</p><p>{APPLICATION_WAITING_NEXT}</p></>}
        {view.state === "approved" && <>
          <p role="status">{APPLICATION_APPROVED}</p>
          {view.setUpUrl && <p><a className="ms-button" href={view.setUpUrl}>{APPLICATION_SET_UP}</a></p>}
          <p>{APPLICATION_SIGN_IN_LEAD} <a className="b-link" href={APPLICATION_SIGN_IN_HREF}>Sign in</a></p>
        </>}
        {view.state === "declined" && <>
          <p role="status">{applicationDeclinedLine(view.decidedAtIso)}</p>
          {view.note && <blockquote className="company-application-note"><p>{APPLICATION_NOTE_LEAD}</p><p>{view.note}</p></blockquote>}
          <div className="b-panel application-status-form"><PartnerApplication heading={APPLY_AGAIN} submitLabel={APPLY_AGAIN} initial={view.application} /></div>
        </>}
      </>}
    </div>
  </MinimalSiteLayout>;
}
