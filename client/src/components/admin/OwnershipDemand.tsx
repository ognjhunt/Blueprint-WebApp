import { useEffect, useState } from "react";
import type { ActivityPeriod } from "@/types/jobActivity";
import type { DemandCounts, DemandReport, WaitlistDemand } from "@/types/ownershipDemand";
import { useStaffRecords } from "./useStaffRecords";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const rate = (count: number, base: number) => base ? percent.format(count / base) : "—";
const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
type Row = [name: string, count: number, base: number];

function Rates({ title, rows, denominator }: { title: string; rows: Row[]; denominator: string }) {
  return <div className="demand-table">
    <h3>{title}</h3>
    <table className="staff-table" aria-label={title}>
      <thead><tr><th scope="col">{denominator}</th><th scope="col" className="staff-num">Count</th>
        <th scope="col" className="staff-num">Rate</th></tr></thead>
      <tbody>{rows.map(([name, count, base]) => <tr key={name}>
        <th scope="row">{name}</th><td className="staff-num">{count} / {base}</td>
        <td className="staff-num">{rate(count, base)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function Preferences({ data }: { data: DemandCounts }) {
  const { requests, payment, nextStep, management, ownerTrials, managedTrials, hire, hireMonthly, outsideWork } = data;
  const owners = payment.buy + payment.finance;
  const answers = owners - management.blank;
  const kpis: Row[] = [
    ["Buy or finance", owners, requests],
    ["Want Fullshift to manage", management.fullshift, requests],
    ["Want an on-site pilot", nextStep.trial, requests],
    ["Fullshift management + pilot", managedTrials, requests],
  ];
  return <>
    <dl className="demand-stats" aria-label="Share of saved requests">
      {kpis.map(([name, count, base]) => <div key={name}>
        <dt>{name}</dt><dd>{rate(count, base)} <small>{count} of {base} {base === 1 ? "request" : "requests"}</small></dd>
      </div>)}
    </dl>
    <p className="activity-hint">These are preferences. No purchase or pilot is booked. Only selected or confirmed answers count toward interest.</p>
    <div className="demand-pair">
      <Rates title="Equipment preference" denominator="All requests" rows={[
        ["Buy outright", payment.buy, requests], ["Finance", payment.finance, requests],
        ...([["Service only (not offered)", payment.service, requests], ["Lowest cost (not offered)", payment.flexible, requests],
        ] as Row[]).filter(([, count]) => count > 0),
        ["Exploring or not yet", payment.exploring, requests], ["Unconfirmed suggestion", payment.suggested, requests],
        ["No answer", payment.blank, requests],
      ]} />
      <Rates title="Preferred next step" denominator="All requests" rows={[
        ["On-site pilot", nextStep.trial, requests], ["See proof", nextStep.proof, requests],
        ["Get a proposal", nextStep.proposal, requests], ["Talk it over", nextStep.discuss, requests],
        ["Notify only", nextStep.alerts, requests], ["Unconfirmed suggestion", nextStep.suggested, requests],
        ["No answer", nextStep.blank, requests],
      ]} />
    </div>
    <div className="demand-pair">
      <Rates title="Who should manage it?" denominator="Buy or finance" rows={[
        ["Fullshift", management.fullshift, owners], ["Their team", management.team, owners],
        ["Not sure yet", management.unsure, owners], ["No answer", management.blank, owners],
      ]} />
      <Rates title="Among interested requests" denominator="Conversion" rows={[
        ["Management replies → Fullshift", management.fullshift, answers],
        ["Buy or finance → pilot", ownerTrials, owners],
        ["Fullshift management → pilot", managedTrials, management.fullshift],
      ]} />
    </div>
    <div className="demand-pair">
      <Rates title="Would pay another business for this work" denominator="All requests" rows={[
        ["Yes", hire.yes, requests], ["Maybe", hire.maybe, requests], ["No", hire.no, requests], ["No answer", hire.blank, requests],
      ]} />
      <Rates title="Would take paid work from others" denominator="Buy or finance" rows={[
        ["Yes", outsideWork.yes, owners], ["Maybe", outsideWork.maybe, owners], ["No", outsideWork.no, owners],
        ["No answer", outsideWork.blank, owners],
      ]} />
    </div>
    {hireMonthly.yes.requests + hireMonthly.maybe.requests > 0 && <p className="activity-hint">The most they would pay: <strong>{dollars(hireMonthly.yes.total)} a month</strong> from {hireMonthly.yes.requests} {hireMonthly.yes.requests === 1 ? "request" : "requests"} that said yes, and {dollars(hireMonthly.maybe.total)} from {hireMonthly.maybe.requests} that said maybe.</p>}
    <p className="activity-hint">Management and paid work from others are asked only after a buyer chooses to buy or finance. Older requests may predate a question. A dash means there’s no base for a rate.</p>
  </>;
}

function SavedRequests({ data }: { data: WaitlistDemand }) {
  const [examples, setExamples] = useState(false);
  const { jobs, qualified } = data;
  const rows = examples ? data.examples : jobs;
  return <>
    <div className="demand-choices" role="group" aria-label="Saved requests">
      <button type="button" aria-pressed={!examples} onClick={() => setExamples(false)}>Submitted jobs ({jobs.requests})</button>
      <button type="button" aria-pressed={examples} onClick={() => setExamples(true)}>Examples ({data.examples.requests})</button>
    </div>
    <p className="activity-hint">Current answers on waitlist requests saved during this period. One business can submit several jobs. Internal tests are left out. {data.excluded > 0 && <>Staff excluded {data.excluded} other {data.excluded === 1 ? "request" : "requests"}.</>}</p>
    {!rows.requests ? <p className="demand-empty">No {examples ? "example requests" : "submitted jobs"} on the waitlist for this period.</p>
      : <Preferences data={rows} />}
    {!examples && <p className="demand-facilities"><strong>{qualified.facilities} distinct qualified {qualified.facilities === 1 ? "facility" : "facilities"}</strong> across these requests. {qualified.managed} chose Fullshift management and {qualified.managedTrials} also wanted a pilot on the same job. Only staff-reviewed facilities count here.</p>}
  </>;
}

export function OwnershipDemand({ days, onRefresh }: { days: ActivityPeriod; onRefresh: () => void }) {
  const post = useStaffRecords();
  const [report, setReport] = useState<DemandReport>();
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    // Avoid starting a second private read when StrictMode remounts the view.
    queueMicrotask(() => {
      if (!active) return;
      post("demand", { days }).then(data => {
        if (active) setReport(data);
      }).catch(() => { if (active) setReport({ waitlist: null, visits: null }); });
    });
    return () => { active = false; };
  }, [days, attempt]);
  const visits = report?.visits;
  return <section className="demand" aria-label="Ownership and pilots">
    <div className="activity-tools">
      <h2>Ownership and pilots</h2>
      <button type="button" disabled={!report} onClick={() => { setReport(undefined); refresh(n => n + 1); onRefresh(); }}>Refresh</button>
    </div>
    {!report ? <p role="status">Loading the last {days} days…</p> : <>
      {report.waitlist ? <SavedRequests data={report.waitlist} />
        : <p role="alert">A complete set of saved answers is unavailable. Try refreshing or choose a shorter period.</p>}
      {visits ? <Rates title="Website conversion rates" denominator="Measured visits" rows={[
        ["Homepage → completed check", visits.homeCheck.reached, visits.homeCheck.eligible],
        ["Homepage → waitlist", visits.homeJoin.reached, visits.homeJoin.eligible],
        ["Completed check → waitlist", visits.checkJoin.reached, visits.checkJoin.eligible],
        ["Signup form in view → waitlist", visits.formJoin.reached, visits.formJoin.eligible],
      ]} /> : <p role="status">Website conversion rates are unavailable. Analytics may be off or the visit data incomplete.</p>}
      <p className="activity-hint">Each row counts likely human visits with analytics enabled across the site. The second step must follow the first in the same visit. Each visit counts once per row. These figures are separate from the private answers above.</p>
    </>}
  </section>;
}
