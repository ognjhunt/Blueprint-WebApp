import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { JOB_BRIEF_LESSON_REASON_WORDS } from "@/lib/jobBriefLessons";
import { PILOT_OFFER_JOB_TYPE_LABELS } from "@/lib/pilotOffers";
import type { PilotEvidence } from "@/types/pilotEvidence";
import { useAdminFetch } from "./adminFetch";

function Figures({ rows }: { rows: [string, number | string][] }) {
  return <dl className="staff-totals">{rows.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value.toLocaleString("en-US")}</dd></div>)}</dl>;
}

const of = (count: number, total: number) => total ? count.toLocaleString("en-US") + " of " + total.toLocaleString("en-US") : "—";
const measured = (quantity: number, shifts: number) => shifts ? quantity.toLocaleString("en-US") + " over " + shifts + (shifts === 1 ? " shift" : " shifts") : "—";

export function PilotFigures({ report }: { report: PilotEvidence }) {
  const { operators: o, jobs: j, decisions: d, agreements: a, shifts: s } = report;
  return <>
    <p className="staff-muted">Through {report.asOf.slice(0, 10)} UTC. Includes jobs with current sharing permission, even after applications close.
      Excludes tests, holds and withdrawals. This scope differs from the totals below.</p>
    <Figures rows={[
      ["Approved companies with access", of(o.active, o.approved)],
      ["Approved companies stating an insurance date", of(o.policyStatements, o.approved)],
      ["Jobs included", j.eligible], ["Jobs with a task category", j.classified],
      ["Agreements with a measurable goal", of(a.measurable, a.count)], ["Agreements sharing results", of(a.sharing, a.count)],
    ]} />
    {o.approved > 0 && !o.active && <p className="staff-alert">No approved company can see jobs.
      Check the setup links in <a href="/admin/robot-team-access">company access</a>.</p>}
    {report.tasks.length > 0 && <div className="staff-table-box">
      <table className="staff-table" aria-label="Work by task"><thead><tr>
        <th>Task</th><th>Jobs</th><th>Current pace</th><th>Success rule</th><th>Agreements</th><th>Companies with results</th><th>Confirmed shifts</th><th>At or above output target</th><th>Paid shifts</th>
      </tr></thead><tbody>{report.tasks.map(t => <tr key={t.kind}>
        <th scope="row">{t.kind === "unknown" ? "Unclassified" : PILOT_OFFER_JOB_TYPE_LABELS[t.kind]}</th>
        {[t.jobs, t.withBaseline, t.withRule, t.agreements, t.companiesWithConfirmedShifts, t.confirmed, of(t.atOrAboveTarget, t.comparable), t.paid].map((v, i) => <td key={i}>{v}</td>)}
      </tr>)}</tbody></table>
    </div>}
    <p className="staff-muted">Task and pace are readings of the existing brief, video estimates or description. Success rules require a confirmed brief.
      Results and paid status require both participants to confirm the same report. Fullshift does not verify payment.
      Only comparable shifts with an agreed good-unit target count toward output. Quality and safety need separate checks.</p>
    <details><summary>Site answers and estimates</summary>
      <Figures rows={[
        ["Jobs with a current generated brief", j.assessed], ["Jobs with video estimates", j.videoEstimates],
        ["Jobs with estimated cycle time", j.estimatedCycle], ["Jobs with facts read from text", j.fromDescription],
        ["Current calculator figures", j.calculator], ["Explicit site answers", j.answered],
        ["At least one unsure answer", j.unsure], ["Unconfirmed success criteria", j.draftRules],
        ["Current volume and period", j.baseline], ["Target volume and period", j.target],
        ["Stated shift length", j.shiftHours], ["Numeric target, quality or cycle time", j.rateOrQuality],
        ["Site conditions answered", j.siteConditions],
      ]} />
      <p className="staff-muted">Rows count jobs and can overlap. Answer sources are available for described US postings.
        A blank answer may never have been asked. Estimates do not establish safety or capacity.</p>
    </details>
    <details><summary>Company decisions and reasons</summary>
      <Figures rows={[
        ["Job and company pairs with answers", d.responses], ["Human decision", d.human],
        ["Automatic confirmation", d.auto], ["Source unknown", d.legacy],
        ["Decision or source changed", d.changed], ["Latest answer was a pass", d.passes],
        ["Latest answer requested details", d.questions],
      ]} />
      <p className="staff-muted">Each pair contributes one latest answer. Screened reasons below are inferred from earlier replies.
        A pair can have several reasons. Silence is unknown.</p>
      {d.reasons.length ? <Figures rows={d.reasons.map(r => [JOB_BRIEF_LESSON_REASON_WORDS[r.reason], r.pairs])} />
        : <p>No screened reasons recorded.</p>}
    </details>
    <details><summary>Deployment and shift results</summary>
      <Figures rows={[
        ["Agreements ever marked working", a.workingMark], ["Agreements with a reported problem", a.helpRequested],
        ["Problems marked fixed", of(report.issues.fixed, report.issues.reported)], ["Open reports", report.issues.unresolved],
        ["Safety or damage reports", report.issues.safetyOrDamage], ["Median minutes from report to marked fixed", report.issues.medianMinutesToFix ?? "—"],
      ]} />
      <p className="staff-muted">Time to mark a problem fixed can differ from actual downtime. Open reports have no end time.</p>
      <Figures rows={[
        ["Shifts awaiting review", s.pending], ["Disputed shifts", s.disputed], ["Confirmed shifts", s.confirmed],
        ["Paid", s.paid], ["Payment outstanding", s.unpaid], ["No payment due", s.free], ["Payment unknown", s.confirmed - s.paid - s.unpaid - s.free],
      ]} />
      <p className="staff-muted">Only confirmed reports below. A dash means no observation. The setup figure counts reported durations,
        which may exclude failed attempts and off-site work.</p>
      <Figures rows={[
        ["On-site setup within eight hours", of(s.withinEightHours, s.setup)],
        ["Off-site prep minutes", measured(s.prepMinutes, s.withPrep)], ["Shifts with test results", of(s.tests, s.confirmed)],
        ["Total person-minutes", measured(s.crewMinutes, s.withCrewTime)], ["Checks passed", of(s.testPassed, s.testUnits)],
        ["Interventions", measured(s.interventions, s.withInterventions)], ["Assistance minutes", measured(s.assistanceMinutes, s.assistance)],
        ["Downtime minutes", measured(s.downtimeMinutes, s.stops)], ["Shifts needing a technician", of(s.technician, s.withService)],
      ]} />
      {s.byUnit.length > 0 && <div className="staff-table-box">
        <table className="staff-table" aria-label="Confirmed output by unit"><thead><tr>
          <th>Unit</th><th>Shifts</th><th>Accepted</th><th>Accepted per scheduled hour</th><th>Rejected where reported</th>
        </tr></thead><tbody>{s.byUnit.map(u => <tr key={u.unit}><th scope="row">{u.unit}</th>
          <td>{u.shifts}</td><td>{u.accepted.toLocaleString("en-US")}</td>
          <td>{(u.accepted * 60 / u.minutes).toFixed(1)}</td><td>{measured(u.rejects, u.withRejects)}</td>
        </tr>)}</tbody></table>
        <p className="staff-muted">Reports without a specific unit stay out of this table. A missing reject count stays unknown.</p>
      </div>}
      <h3>Later paid work</h3>
      <Figures rows={report.repeat.map(r => ["Another paid shift at least " + r.days + " days later", of(r.observed, r.eligible)])} />
      <p className="staff-muted">Each agreement enters the denominator after that many days from its first confirmed paid shift.
        Missing later reports leave continuation unknown. A working mark or planned booking never counts.</p>
    </details>
  </>;
}

/** Load on request, with no background poll or cross-session cached reports. */
export function PilotReport() {
  const api = useAdminFetch();
  const [open, setOpen] = useState(false);
  const report = useQuery({ queryKey: ["admin-job-console", "pilot-evidence", api.currentUser?.uid],
    enabled: open && Boolean(api.currentUser), retry: false, refetchOnWindowFocus: false, gcTime: 0,
    queryFn: () => api.get<PilotEvidence>("/api/admin/jobs/pilot-evidence") });
  return <section className="staff-section staff-pilot" aria-label="Pilot evidence">
    <h2>Pilot evidence</h2>
    <p>See which tasks progress from a description to confirmed, paid work.</p>
    <button type="button" className="staff-button-second" disabled={report.isFetching} onClick={() => {
      if (open) void report.refetch(); else setOpen(true);
    }}>{report.isFetching ? "Reading records…" : open ? "Refresh pilot report" : "View pilot report"}</button>
    {open && report.isError ? <p className="staff-alert" role="alert">The pilot report is unavailable. Try again.</p>
      : open && report.data && !report.isFetching ? <PilotFigures report={report.data} /> : null}
  </section>;
}
