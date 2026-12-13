/**
 * The owner's marketplace numbers (owner direction, 2026-11-25: three numbers to watch every day), on the staff Numbers page
 * (`/admin/numbers`): the headline numbers first, each with its definition in one plain sentence; then the secondary
 * numbers; then one row per job. The Jobs page shows the first three headline numbers alone (`HeadlineThree`).
 *
 * It works out nothing: every figure is the server's (`server/utils/marketplaceNumbers.ts`). A number with nothing
 * under it says "No data yet", never 0. No site name and no company name is shown: job ids, times and counts only.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/contexts/AuthContext";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import type { MarketplaceDuration, MarketplaceJobRow, MarketplaceJobSpend, MarketplaceNumbers as Numbers, MarketplaceShare,
  MarketplaceStep, MarketplaceUse, MarketplaceUsdSpread, MarketplaceWindow } from "@/types/marketplaceNumbers";

export const NO_DATA = "No data yet";

/** Each number's definition, in one plain sentence. */
export const DEFINITIONS = {
  firstResponse: "From the site's video arriving to the first answer any company gave, over the shared jobs that have one.",
  firstApply: "From the site's video arriving to the first Apply (or Tested it: can do), over the shared jobs that have one.",
  jobsWithApply: "Of the jobs shared with companies in this window, the share that got at least one Apply.",
  applicationsIntroduced: "Of the applications on those jobs, the share the site accepted and Blueprint introduced (the company was sent the site's details).",
  answers: "Each company's current answer on those jobs.",
  outcomes: "On the introductions made: the site's own marks for a visit and an agreed deployment, and each answer either side gave to \"How did it go?\".",
  toFirstVisit: "From the job's posting to the first site visit the site marked, over the jobs that have one.",
  visitsAgreed: "Of the introductions with a site visit marked, those the site also marked as an agreed deployment.",
  cost: (capUsd: number) => `What each job's ledgers count against its one ${usd(capUsd)} cap: each step at what it settled at, or the full amount held while it is not settled.`,
  simulation: "Each time an approved company's viewer loads the simulation, and each time it starts the download (a resumed download is not counted again). Use before this counting went live was not recorded.",
} as const;

function usd(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** "under a minute", "42 min", "5 h 12 min", "3 d 4 h". */
export function durationInWords(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
}

function dateInWords(value: string, withTime = true) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleString("en-US", withTime ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
    : { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "Median 4.5 days", or "No data yet" with no job measured (or a server from before the number). */
export function visitDaysInWords(visits: Numbers["visits"] | undefined): string {
  const days = visits?.toFirstVisit.medianDays;
  if (days === null || days === undefined || !Number.isFinite(days)) return NO_DATA;
  const rounded = Math.round(days * 10) / 10;
  return `Median ${rounded} ${rounded === 1 ? "day" : "days"}`;
}

/** "40% (2 of 5 jobs)", or "No data yet" when there is nothing to divide by. */
export function shareInWords(share: MarketplaceShare, noun: string): string {
  if (share.share === null) return NO_DATA;
  return `${Math.round(share.share * 100)}% (${share.count} of ${plural(share.of, noun)})`;
}

function durationLine(duration: MarketplaceDuration): { big: string; helper: string | null } {
  const parts = [duration.measured ? `${plural(duration.measured, "job")} measured` : null,
    duration.waiting ? `${duration.waiting} still waiting` : null,
    duration.notMeasurable ? `${duration.notMeasurable} whose times cannot be measured` : null].filter(Boolean);
  if (duration.medianMs === null) return { big: NO_DATA, helper: parts.length ? parts.join(" · ") : null };
  return { big: `Median ${durationInWords(duration.medianMs)}`,
    helper: [`90th percentile ${durationInWords(duration.p90Ms ?? duration.medianMs)}`, ...parts].join(" · ") };
}

function spreadLine(spread: MarketplaceUsdSpread | null): string {
  if (!spread) return NO_DATA;
  return `Median ${usd(spread.medianUsd)} · 90th percentile ${usd(spread.p90Usd)} · largest ${usd(spread.maxUsd)}, over ${plural(spread.jobs, "job")}`;
}

function useLine(use: MarketplaceUse | null): string {
  if (!use) return NO_DATA;
  return `${use.total} on ${plural(use.jobs, "job")}, by ${plural(use.companies, "company", "companies")}`;
}

function stepInWords(step: MarketplaceStep, none: string): string {
  if (step.state === "none") return none;
  if (step.state === "time_unknown") return "Time not recorded";
  return step.afterVideoMs !== null ? `${durationInWords(step.afterVideoMs)} after the video`
    : `${dateInWords(step.atIso)} (no video time to measure from)`;
}

function spendInWords(spend: MarketplaceJobSpend): string {
  if (spend.state === "counted") return usd(spend.usd);
  if (spend.state === "no_ledger") return "No ledger entry";
  if (spend.state === "unreadable") return "Could not be read";
  return "Unavailable right now";
}

function Headline({ label, value, helper, definition }: { label: string; value: string; helper?: string | null; definition?: string }) {
  return <div className="staff-figure">
    <h3 className="staff-figure-label">{label}</h3>
    <p className="staff-figure-value">{value}</p>
    {helper ? <p className="staff-figure-helper">{helper}</p> : null}
    {definition ? <p className="staff-figure-definition">{definition}</p> : null}
  </div>;
}

function JobsTable({ jobs }: { jobs: MarketplaceJobRow[] }) {
  if (!jobs.length) return <p className="staff-muted">{NO_DATA}: no job was shared with companies in this window.</p>;
  return <div className="staff-table-box">
    <table className="staff-table" aria-label="Each job">
      <thead><tr>
        <th scope="col">Job</th><th scope="col">Shared</th><th scope="col">First response</th><th scope="col">First Apply</th>
        <th scope="col" className="staff-num">Applications</th><th scope="col">Introductions</th><th scope="col">Spend</th>
        <th scope="col" className="staff-num">Simulation opens</th><th scope="col" className="staff-num">Downloads</th>
      </tr></thead>
      <tbody>{jobs.map(job => <tr key={job.jobId}>
        <th scope="row">
          <a href={`/admin/jobs?job=${encodeURIComponent(job.jobId)}`}>{job.jobId}</a>
          {job.internalTest ? <span className="staff-muted"> Internal test{job.internalTest.label ? `: ${job.internalTest.label}` : ""}</span> : null}
        </th>
        <td>{dateInWords(job.sharedAtIso)}</td>
        <td>{stepInWords(job.firstResponse, "No response yet")}</td>
        <td>{stepInWords(job.firstApply, "No Apply yet")}</td>
        <td className="staff-num">{job.applications}</td>
        <td>{job.introductions}{job.introductionsWaiting ? ` (${job.introductionsWaiting} asked, not made yet)` : ""}</td>
        <td>{spendInWords(job.spend)}</td>
        <td className="staff-num">{job.simulationOpens ?? NO_DATA}</td>
        <td className="staff-num">{job.simulationDownloads ?? NO_DATA}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

/** The three numbers to watch every day: the first three headline numbers, figure and label only. */
function headlineThree(numbers: Numbers) {
  const response = durationLine(numbers.headline.firstResponse), apply = durationLine(numbers.headline.firstApply);
  return [
    { label: "Video to first response", value: response.big, helper: response.helper, definition: DEFINITIONS.firstResponse },
    { label: "Video to first Apply", value: apply.big, helper: apply.helper, definition: DEFINITIONS.firstApply },
    { label: "Shared jobs with at least one Apply", value: shareInWords(numbers.headline.jobsWithApply, "job"), helper: null,
      definition: DEFINITIONS.jobsWithApply },
  ];
}

export function MarketplaceNumbersView({ numbers }: { numbers: Numbers }) {
  const { headline, answers, outcomes, cost, simulation, visits } = numbers;
  const recordedOutcomes = outcomes.rows.filter(row => row.introductions > 0);
  const leftOut = [cost.noLedger ? `${plural(cost.noLedger, "job")} with no ledger entry` : null,
    cost.unreadable ? `${plural(cost.unreadable, "job")} with a figure that could not be read` : null,
    cost.unavailable ? `${plural(cost.unavailable, "job")} whose ledgers could not be read right now` : null].filter(Boolean);
  return <>
    <p className="staff-small">
      {plural(numbers.sharedJobs, "job")} shared with companies since {dateInWords(numbers.sinceIso, false)} (UTC days, today included)
      {numbers.includeTests ? ", internal test jobs included" : ", internal test jobs left out"}.
    </p>
    {numbers.limits.map(limit => <p key={limit} className="staff-note">{limit}</p>)}

    <div className="staff-figures staff-figures-wide" aria-label="Headline numbers" role="group">
      {headlineThree(numbers).map(figure => <Headline key={figure.label} {...figure} />)}
      <Headline label="Applications that became introductions" value={shareInWords(headline.applicationsIntroduced, "application")}
        definition={DEFINITIONS.applicationsIntroduced} />
      <Headline label="Days from posting to first site visit" value={visitDaysInWords(visits)}
        helper={visits && visits.toFirstVisit.medianDays !== null ? `${plural(visits.toFirstVisit.jobs, "job")} measured` : null}
        definition={DEFINITIONS.toFirstVisit} />
      <Headline label="Site visits that became an agreed deployment" value={visits ? shareInWords(visits.visitsAgreed, "visit") : NO_DATA}
        definition={DEFINITIONS.visitsAgreed} />
    </div>

    <section className="staff-section" aria-labelledby="numbers-more">
      <h2 id="numbers-more">More numbers</h2>
      <div className="staff-more" aria-label="Secondary numbers" role="group">
        <div>
          <h3>Answers</h3>
          <p>Need more details: {shareInWords(answers.needMoreDetails, "answer")}</p>
          <p>Not a fit: {shareInWords(answers.notAFit, "answer")}</p>
          <p className="staff-small">{DEFINITIONS.answers}</p>
        </div>
        <div>
          <h3>After introductions</h3>
          {!outcomes.introductions ? <p>{NO_DATA}</p>
            : recordedOutcomes.length ? <ul className="staff-list">{recordedOutcomes.map(row =>
              <li key={row.key}>{row.label}: {row.introductions} of {plural(outcomes.introductions, "introduction")}</li>)}</ul>
              : <p>Nothing recorded yet on {plural(outcomes.introductions, "introduction")} made.</p>}
          <p className="staff-small">{DEFINITIONS.outcomes}</p>
        </div>
        <div>
          <h3>Simulation use</h3>
          <p>Viewer opens: {useLine(simulation.viewerOpens)}</p>
          <p>Downloads: {useLine(simulation.downloads)}</p>
          <p className="staff-small">{DEFINITIONS.simulation}</p>
        </div>
        <div className="staff-more-wide">
          <h3>Spend per job</h3>
          <p>{spreadLine(cost.perJob)}</p>
          {leftOut.length ? <p className="staff-small">Left out: {leftOut.join("; ")}.</p> : null}
          {cost.lanes.length ? <div className="staff-table-box">
            {/* A row per step that spends: the preparation, the scene, the video readings, each model step. */}
            <table className="staff-table" aria-label="Spend by step">
              <thead><tr><th scope="col">Step</th><th scope="col" className="staff-num">Median</th><th scope="col" className="staff-num">90th percentile</th>
                <th scope="col" className="staff-num">Largest</th><th scope="col" className="staff-num">Total</th></tr></thead>
              <tbody>{cost.lanes.map(lane => <tr key={lane.key}>
                <th scope="row">{lane.label}{lane.unreadable ? <span className="staff-muted"> ({lane.unreadable} could not be read)</span> : null}</th>
                {lane.spread ? <>
                  <td className="staff-num">{usd(lane.spread.medianUsd)}</td><td className="staff-num">{usd(lane.spread.p90Usd)}</td>
                  <td className="staff-num">{usd(lane.spread.maxUsd)}</td><td className="staff-num">{usd(lane.spread.totalUsd)}</td>
                </> : <td colSpan={4}>{NO_DATA}</td>}
              </tr>)}</tbody>
            </table>
          </div> : null}
          <p className="staff-small">{DEFINITIONS.cost(cost.capUsd)}</p>
        </div>
      </div>
    </section>

    <section className="staff-section" aria-labelledby="numbers-each-job">
      <h2 id="numbers-each-job">Each job</h2>
      <JobsTable jobs={numbers.jobs} />
    </section>
  </>;
}

/** The numbers for a window, read with the admin's sign-in; shared by the Jobs page and the Numbers page. */
export function useMarketplaceNumbers(windowDays: MarketplaceWindow, includeTests: boolean) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: ["admin-job-console", "marketplace-numbers", windowDays, includeTests],
    enabled: Boolean(currentUser),
    // Read on opening the page, not on every return to it: each read counts a window's jobs and their ledgers.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Numbers> => {
      const response = await fetch(`/api/admin/jobs/marketplace-numbers?window=${windowDays}&includeTests=${includeTests ? 1 : 0}`, {
        credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({})),
      });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(value.error || `Request failed (${response.status})`));
      return value as Numbers;
    },
  });
}

/** The Jobs page's three numbers: the last 7 days, test jobs left out, figure and label only. */
export function HeadlineThree() {
  const numbers = useMarketplaceNumbers(7, false);
  return <section className="staff-headline" aria-labelledby="jobs-headline">
    <p className="staff-small" id="jobs-headline">Last 7 days · <a href="/admin/numbers">All numbers</a></p>
    {numbers.data ? <div className="staff-figures staff-figures-three" role="group" aria-label="Three numbers to watch">
      {headlineThree(numbers.data).map(figure => <Headline key={figure.label} label={figure.label} value={figure.value} />)}
    </div> : numbers.error ? <p className="staff-small" role="status">{(numbers.error as Error).message}</p>
      : <p className="staff-small" role="status">Loading the numbers…</p>}
  </section>;
}

/** The numbers with their two switches: the window, and whether internal test jobs are counted. */
export function MarketplaceNumbers() {
  const [windowDays, setWindowDays] = useState<MarketplaceWindow>(7);
  const [includeTests, setIncludeTests] = useState(false);
  const numbers = useMarketplaceNumbers(windowDays, includeTests);
  return <section className="staff-numbers" aria-label="Marketplace numbers">
    <div className="staff-numbers-controls">
      <div role="group" aria-label="Window" className="staff-switch">
        {([7, 30] as const).map(days => <button key={days} type="button" aria-pressed={windowDays === days}
          onClick={() => setWindowDays(days)}>Last {days} days</button>)}
      </div>
      <label className="staff-check">
        <input type="checkbox" checked={includeTests} onChange={event => setIncludeTests(event.currentTarget.checked)} />
        {" "}Include internal test jobs
      </label>
    </div>
    {numbers.data ? <MarketplaceNumbersView numbers={numbers.data} />
      : numbers.error ? <p className="staff-alert" role="status">{(numbers.error as Error).message}</p>
        : <p className="staff-muted staff-pending-line" role="status">Loading the numbers…</p>}
  </section>;
}
