/**
 * The staff Numbers page (`/admin/numbers`): the marketplace numbers for a window, then the totals so far and the
 * billable events CSV. Every figure is the server's; a total that could not be read says so.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { StaffShell } from "@/components/admin/StaffShell";
import { MarketplaceNumbers, useMarketplaceNumbers } from "@/components/admin/MarketplaceNumbers";
import { PilotReport } from "@/components/admin/PilotReport";
import { saveResponse, useAdminFetch } from "@/components/admin/adminFetch";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import type { AdminJobTotals } from "@/types/jobConsole";

/** The owner's totals as label and figure; a number that could not be read shows "?". */
export function totalsRows(totals: AdminJobTotals): Array<[label: string, figure: string]> {
  const n = (value: number | null) => value == null ? "?" : String(value);
  return [
    ["Site jobs", `${totals.siteJobs} (${totals.siteJobsThisWeek} in the last 7 days)`],
    ["With a video", n(totals.withVideo)],
    ["Shown to companies", n(totals.shownToCompanies)],
    ["With an answer", n(totals.answered)],
    ["Introductions asked", n(totals.introductionsAsked)],
    ["Introductions made", n(totals.introductionsMade)],
    ["Outcome answers", n(totals.outcomeAnswers)],
    ["Billable events", n(totals.billableEvents)],
    // Owner, 2026-11-23: only a made introduction counts; one recorded but not made is shown apart, never counted.
    ["Recorded but not made (not counted)", n(totals.billableEventsNotMade)],
    ["Approved companies not in yet", n(totals.approvedNotYetIn)],
  ];
}

/** The totals and the billable events CSV. */
function JobTotals() {
  const api = useAdminFetch();
  const [error, setError] = useState<string | null>(null);
  const totals = useQuery({ queryKey: ["admin-job-console", "totals"], enabled: Boolean(api.currentUser),
    queryFn: () => api.get<AdminJobTotals>("/api/admin/jobs/totals") });
  async function downloadCsv() {
    setError(null);
    try {
      const response = await fetch("/api/admin/jobs/billable-events.csv", {
        credentials: "include",
        headers: await withFirebaseAuthHeaders(api.currentUser, await withCsrfHeader({})),
      });
      if (!response.ok) throw new Error(`Download failed (${response.status})`);
      await saveResponse(response, "billable-events.csv");
    } catch (caught) {
      setError((caught as Error).message);
    }
  }
  // The CSV reads only the billable events, so it stays available while the totals load or fail.
  return <section className="staff-section" aria-label="Totals">
    <h2>Totals so far</h2>
    {totals.data ? <dl className="staff-totals">
      {totalsRows(totals.data).map(([label, figure]) => <div key={label}><dt>{label}</dt><dd>{figure}</dd></div>)}
    </dl> : <p className="staff-muted">{totals.error ? "The totals are unavailable." : "Loading totals…"}</p>}
    <p><button type="button" className="staff-button-second" onClick={() => void downloadCsv()}>Billable events (CSV)</button></p>
    {error ? <p className="staff-alert" role="alert">{error}</p> : null}
  </section>;
}

export default function AdminNumbers() {
  // The same read the numbers make for the first view (one cache entry): the totals are drawn once the numbers above them are known.
  const first = useMarketplaceNumbers(7, false);
  return <StaffShell current="numbers" wide>
    <h1>Numbers</h1>
    <MarketplaceNumbers />
    <PilotReport />
    {first.isLoading ? null : <JobTotals />}
  </StaffShell>;
}
