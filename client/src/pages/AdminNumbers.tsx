/**
 * The staff Numbers page (`/admin/numbers`): what the site has collected so far (owner, 2026-12-20), the marketplace
 * numbers for a window, then the totals after posting and the billable events CSV. Each number is on the page once.
 * Every figure is the server's; a total that could not be read says so.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { StaffShell } from "@/components/admin/StaffShell";
import { MarketplaceNumbers, useMarketplaceNumbers } from "@/components/admin/MarketplaceNumbers";
import { PilotReport } from "@/components/admin/PilotReport";
import { VisitReport } from "@/components/admin/VisitReport";
import { measurementConfig } from "@/lib/client-env";
import { saveResponse, useAdminFetch } from "@/components/admin/adminFetch";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { PILOT_OFFER_JOB_TYPE_LABELS, US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import type { AdminJobTotals, AdminJobTotalsTally } from "@/types/jobConsole";

type Row = [label: string, figure: string];
const n = (value: number | null | undefined) => value == null ? "?" : String(value);
const withWeek = (total: number | null | undefined, week: number | null | undefined) => `${n(total)} (${n(week)} in the last 7 days)`;

/**
 * What the site has collected before and at posting (owner, 2026-12-20), as label and figure, for each side. Counts only.
 * A number that could not be read shows "?", never 0.
 */
export function collectedRows(totals: AdminJobTotals): { sites: Row[]; companies: Row[] } {
  return {
    sites: [
      ["Job checks", withWeek(totals.jobChecks, totals.jobChecksThisWeek)],
      ["Checks from an outreach link", withWeek(totals.jobChecksViaEmail, totals.jobChecksViaEmailThisWeek)],
      ["Waitlist joins", withWeek(totals.waitlistJoins, totals.waitlistJoinsThisWeek)],
      ["Historical verified requests", withWeek(totals.updateRequests, totals.updateRequestsThisWeek)],
      ["Site jobs", withWeek(totals.siteJobs, totals.siteJobsThisWeek)],
    ],
    companies: [
      ["Applied", withWeek(totals.companyApplications, totals.companyApplicationsThisWeek)],
      ["Waiting for a decision", n(totals.companiesWaiting)],
      ["Approved, not in yet", n(totals.approvedNotYetIn)],
      ["Can see jobs", n(totals.companiesThatMaySeeJobs)],
    ],
  };
}
/** Said under the collected numbers, so a count is read as what it is. */
export const COLLECTED_NOTE = "A job check is one attempt, so one site can count more than once. Waitlist joins count when saved. Historical requests count once their emails are verified. "
  + "Applied leaves out our invitations, technology partners and our test company.";

const NOT_READ = "Not read";
const GOAL_LABELS: Readonly<Record<string, string>> = { output: "More output", cost: "Lower cost", nights: "Cover nights", staffing: "Staffing", quality: "Quality" };
type TallyRow = [label: string, count: number, week: number];

/**
 * A breakdown of the job checks as rows in plain words, most first: at most `limit` named rows, the rest summed into
 * `rest`, and the checks with no value read last. Nothing when the breakdown is unread or empty.
 */
export function tallyRows(tally: AdminJobTotalsTally[] | null | undefined, label: (key: string) => string, limit: number, rest: string): TallyRow[] {
  if (!tally?.length) return [];
  const named = tally.filter(row => row.key !== null), unread = tally.filter(row => row.key === null);
  const sum = (rows: AdminJobTotalsTally[], field: "count" | "week") => rows.reduce((total, row) => total + row[field], 0);
  const more = named.slice(limit);
  return [
    ...named.slice(0, limit).map((row): TallyRow => [label(row.key!), row.count, row.week]),
    ...(more.length ? [[rest, sum(more, "count"), sum(more, "week")] as TallyRow] : []),
    ...(unread.length ? [[NOT_READ, sum(unread, "count"), sum(unread, "week")] as TallyRow] : []),
  ];
}

/** The owner's totals after posting, as label and figure; a number that could not be read shows "?". */
export function totalsRows(totals: AdminJobTotals): Row[] {
  return [
    ["With a video", n(totals.withVideo)],
    ["Shown to companies", n(totals.shownToCompanies)],
    ["With an answer", n(totals.answered)],
    ["Introductions asked", n(totals.introductionsAsked)],
    ["Introductions made", n(totals.introductionsMade)],
    ["Outcome answers", n(totals.outcomeAnswers)],
    ["Billable events", n(totals.billableEvents)],
    // Owner, 2026-11-23: only a made introduction counts; one recorded but not made is shown apart, never counted.
    ["Recorded but not made (not counted)", n(totals.billableEventsNotMade)],
  ];
}

const useTotals = () => {
  const api = useAdminFetch();
  return useQuery({ queryKey: ["admin-job-console", "totals"], enabled: Boolean(api.currentUser),
    queryFn: () => api.get<AdminJobTotals>("/api/admin/jobs/totals") });
};

function Rows({ label, rows }: { label: string; rows: Row[] }) {
  return <div role="group" aria-label={label}>
    <h3>{label}</h3>
    <dl className="staff-totals">{rows.map(([term, figure]) => <div key={term}><dt>{term}</dt><dd>{figure}</dd></div>)}</dl>
  </div>;
}

function Tally({ label, first, rows }: { label: string; first: string; rows: TallyRow[] }) {
  if (!rows.length) return null;
  return <div className="staff-table-box">
    <table className="staff-table" aria-label={label}>
      <thead><tr><th scope="col">{first}</th><th scope="col" className="staff-num">All</th><th scope="col" className="staff-num">Last 7 days</th></tr></thead>
      <tbody>{rows.map(([name, count, week]) => <tr key={name}><th scope="row">{name}</th>
        <td className="staff-num">{count}</td><td className="staff-num">{week}</td></tr>)}</tbody>
    </table>
  </div>;
}

/**
 * First on the page: what the site has collected so far, for each side, then which jobs are being checked. The same
 * read as the totals below (one cache entry).
 */
function Collected() {
  const totals = useTotals();
  const rows = totals.data ? collectedRows(totals.data) : null;
  return <section className="staff-section" aria-label="Collected so far">
    <h2>Collected so far</h2>
    {totals.data && rows ? <>
      <div className="staff-collected">
        <Rows label="Sites" rows={rows.sites} />
        <Rows label="Deployment companies" rows={rows.companies} />
      </div>
      <p className="staff-small">{COLLECTED_NOTE}</p>
      <div className="staff-collected staff-collected-three">
        <Tally label="Job checks by kind of job" first="Kind of job"
          rows={tallyRows(totals.data.jobCheckKinds, key => PILOT_OFFER_JOB_TYPE_LABELS[key as OfferJobType] ?? key, 11, "Other kinds")} />
        <Tally label="Job checks by state" first="State"
          rows={tallyRows(totals.data.jobCheckStates, key => US_STATE_NAMES[key] ?? key, 8, "Other states")} />
        <Tally label="Job checks by what the site wants" first="Wants"
          rows={tallyRows(totals.data.jobCheckGoals, key => GOAL_LABELS[key] ?? key, 5, "Other")} />
      </div>
    </> : <p className="staff-muted">{totals.error ? "These numbers are unavailable." : "Loading…"}</p>}
  </section>;
}

/** What happens to posted jobs, and the billable events CSV. Named for what it holds, so it is not read as the block above. */
function JobTotals() {
  const api = useAdminFetch();
  const [error, setError] = useState<string | null>(null);
  const totals = useTotals();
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
  return <section className="staff-section" aria-label="After a job is posted">
    <h2>After a job is posted</h2>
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
    <p><a href="/admin/jobs?view=demand" className="bare-inline-link">Ownership, pilot interest and conversion rates →</a></p>
    <Collected />
    <MarketplaceNumbers />
    {measurementConfig().analytics && <VisitReport />}
    <PilotReport />
    {first.isLoading ? null : <JobTotals />}
  </StaffShell>;
}
