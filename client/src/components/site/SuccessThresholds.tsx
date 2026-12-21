import { useState } from "react";
import { withCsrfHeader } from "@/lib/csrf";
// The status's thresholds and their check (`isSuccessThresholds`) are in `@/lib/successThresholds`: the job page reads
// every status with the check, and downloads this section only when it first shows it (`jobPageLaterSections.ts`). Types
// only from there, so the check stays in the job page's own chunk and nothing of this section comes with it.
import type { SuccessThresholdsHoldReason, SuccessThresholdsView } from "@/lib/successThresholds";
import { messageOf } from "@/lib/messageOf";
export type { SuccessThresholdsHoldReason, SuccessThresholdsView } from "@/lib/successThresholds";
type Row = { label: string; value: string };

const REASONS: Record<SuccessThresholdsHoldReason, string> = {
  wrong_goal: "The goal area is in the wrong place",
  too_strict: "These limits are stricter than the job needs",
  too_loose: "These limits are looser than the job needs",
  wrong_task: "This is not the job the robot should do",
  other: "Something else is wrong",
};
const REASON_IDS = Object.keys(REASONS) as SuccessThresholdsHoldReason[];

const list = (rows: Row[]) => <dl style={{ margin: "8px 0" }}>
  {rows.map(row => <div key={`${row.label}:${row.value}`} style={{ margin: "6px 0" }}>
    <dt style={{ fontWeight: 600 }}>{row.label}</dt>
    <dd style={{ margin: 0 }}>{row.value}</dd>
  </div>)}
</dl>;

/** The job's proposed success thresholds for its owner: confirm them, or say they are wrong (the job holds).
 * The owner never edits a number here. */
export function SuccessThresholds({ token, view, onDecided }: {
  token: string; view: SuccessThresholdsView; onDecided: () => void;
}) {
  const [wrongOpen, setWrongOpen] = useState(false);
  const [reason, setReason] = useState<SuccessThresholdsHoldReason | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const decision = view.decision;
  async function send(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/success-thresholds`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ proposalDigest: view.proposalDigest, ...body }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(result?.error || "Your answer could not be saved. Try again shortly.");
      setWrongOpen(false);
      onDecided();
    } catch (cause) { setError(messageOf(cause, "Your answer could not be saved. Try again shortly.")); }
    finally { setBusy(false); }
  }
  return <section aria-label="How success is judged" style={{ marginBottom: "24px" }}>
    <h2>How success is judged</h2>
    <p className="ms-field-hint">What counts as done in the simulation of your site. Deployment companies get it with the
      simulation. Fullshift set these goals. Nothing was measured at your site.</p>
    {list(view.rows)}
    {view.otherValues.length > 0 && <details>
      <summary>All values Fullshift checks</summary>
      {list(view.otherValues)}
    </details>}
    {decision?.kind === "confirmed"
      ? <p role="status">You confirmed these goals.</p>
      : <>
        {decision?.kind === "held" && decision.reason && <p role="status">
          You said these goals are wrong: {REASONS[decision.reason].toLowerCase()}. We've noted your reason. The numbers
          stay as they are.</p>}
        <p className="ms-field-hint" style={{ marginTop: "12px" }}>{decision?.kind === "held"
          ? "If you change your mind, you can still use these goals."
          : "You can confirm these goals, or tell us what is wrong."}</p>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="ms-button" disabled={busy} onClick={() => void send({ decision: "confirm" })}>
            {busy && !wrongOpen ? "Saving…" : "Use these goals"}
          </button>
          <button type="button" className="ms-text-button" aria-expanded={wrongOpen} aria-controls="success-thresholds-wrong"
            disabled={busy} onClick={() => setWrongOpen(value => !value)}>{wrongOpen ? "Close" : "Something is wrong"}</button>
        </div>
        {wrongOpen && <div id="success-thresholds-wrong">
          <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: "12px 0" }}>
            <legend className="ms-field-hint">What is wrong? We note your reason; the numbers stay as they are.</legend>
            {REASON_IDS.map(id => <label key={id} style={{ display: "flex", gap: "10px", alignItems: "flex-start", margin: "6px 0" }}>
              <input type="radio" name="success-thresholds-reason" value={id} checked={reason === id}
                onChange={() => setReason(id)} style={{ width: "auto", minHeight: 0, marginTop: "4px" }} />
              <span>{REASONS[id]}</span>
            </label>)}
          </fieldset>
          <button type="button" className="ms-button" disabled={!reason || busy}
            onClick={() => void send({ decision: "wrong", reason })}>{busy ? "Saving…" : "Send this reason"}</button>
        </div>}
      </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
