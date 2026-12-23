import { useState } from "react";
import { completeness, evidence, mechanisms, gains, horizons, opportunityDecision, reasons, responsibility, stages,
  type Decision, type SavedDecision } from "@/lib/opportunityReview";

type Props = {
  initial?: SavedDecision;
  save: (decision: Decision) => Promise<boolean>;
  busy: boolean;
};

export function OpportunityReview({ initial, save, busy }: Props) {
  const [value, setValue] = useState<Decision>(() => ({
    stage: initial?.stage ?? "unreviewed", evidence: initial?.evidence ?? [],
    mechanism: initial?.mechanism ?? "unknown", gain: initial?.gain ?? "unknown", horizon: initial?.horizon ?? "unknown",
    constraintsChecked: initial?.constraintsChecked ?? false, ...(initial?.facility ? { facility: initial.facility } : {}),
    reason: initial?.reason ?? "unknown", responsibility: initial?.responsibility ?? "unknown",
  }));
  const [message, say] = useState("");
  return <details className="opportunity-review">
    <summary>Review opportunity · {stages[initial?.stage ?? "unreviewed"]}</summary>
    <form onChange={() => say("")} onSubmit={async event => {
      event.preventDefault();
      if (!opportunityDecision.safeParse(value).success) {
        say("Check the evidence, status and reason. Qualification needs a confirmed site and responsible person, recurring task, item, workflow, volume and a plausible adaptive robot fit within 18 months. Match ready also needs exceptions, an objective and a state.");
        return;
      }
      if (await save(value)) say("Review saved.");
      else say("Couldn’t save. Check for an unchanged example or reload the requests to review the latest answers.");
    }}>
      <div className="opportunity-columns">
      <fieldset disabled={busy}>
        <legend>Description completeness · {completeness(value.evidence)} / 100</legend>
        <p>Only mark details supported by the request or the person’s own reply. A complete description alone cannot confirm site responsibility.</p>
        {evidence.map(([key, label, points]) => <label key={key}><input type="checkbox" checked={value.evidence.includes(key)}
          onChange={e => setValue({ ...value, evidence: e.target.checked ? [...value.evidence, key] : value.evidence.filter(k => k !== key) })} />
          {" "}{label} · {points}</label>)}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Robot fit · next 6–18 months</legend>
        <p>Identify a step an arm could perform and what varies between cycles. For other robots, require a clear physical task that benefits from adaptive behavior.</p>
        {([["mechanism", "Physical task", mechanisms], ["gain", "What must the robot adapt to?", gains], ["horizon", "Feasibility estimate", horizons]] as const)
          .map(([key, title, options]) => <label key={key}>{title}<select className="bare-select" value={value[key]}
            onChange={e => setValue({ ...value, [key]: e.target.value })}>
            {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>)}
        <label><input type="checkbox" checked={value.constraintsChecked}
          onChange={e => setValue({ ...value, constraintsChecked: e.target.checked })} />
          I checked grasp or handling, reach, pace, safety and how exceptions would be handled.</label>
        <p>Leave uncertain tasks at Credible task. This is a screening estimate, never a promise of deployment.</p>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Facility and decision</legend>
        <label>Facility code<input className="bare-input" autoComplete="off" spellCheck={false} maxLength={19}
          placeholder="FS-…" value={value.facility ?? ""} onChange={e => setValue({ ...value, facility: e.target.value.trim() || undefined })} /></label>
        <button type="button" className="staff-button" disabled={!!value.facility}
          onClick={() => setValue({ ...value, facility: "FS-" + crypto.randomUUID().replaceAll("-", "").slice(0, 16) })}>Create code for a new facility</button>
        <p>Reuse the code from a confirmed request at the same physical site. Check for duplicates first. A city or shared employer alone cannot establish a site. Leave blank if unsure.</p>
        {([["responsibility", "Site responsibility", responsibility], ["stage", "Status", stages], ["reason", "Reason", reasons]] as const)
          .map(([key, title, options]) => <label key={key}>{title}<select className="bare-select" value={value[key]}
            onChange={e => setValue({ ...value, [key]: e.target.value })}>
            {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>)}
        <button className="staff-button" type="submit">Save review</button>
      </fieldset>
      </div>
      <p>Saving sends no email. Only separately opted-in reviews contribute to ad totals.</p>
      {initial && <p>Reviewed <time>{new Date(initial.reviewedAt).toLocaleString()}</time></p>}
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
