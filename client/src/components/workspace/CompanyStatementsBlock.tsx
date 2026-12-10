import { useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import type { IfItStops } from "@/lib/ifItStops";
import {
  COMPANY_STATEMENTS_CHANGE, COMPANY_STATEMENTS_FAILED, COMPANY_STATEMENTS_SAVE, COMPANY_STATEMENTS_SAVED, COMPANY_STATEMENTS_STATEMENT,
  COMPANY_STATEMENTS_STATEMENT_VERSION, FOOTAGE, INSURANCE_CHECK_LABEL, INSURANCE_MONTH_NEEDED, INSURANCE_VALID_TO_LABEL, NOT_STATED,
  REMOTE_OPERATION, RISK_ASSESSMENT, STANDS_BEHIND_HEADING, STANDS_BEHIND_LABELS, sanitizeStandsBehind, standsBehindRows,
  type Footage, type RemoteOperation, type RiskAssessment, type StandsBehind,
} from "@/lib/standsBehind";
import { IfItStopsFields } from "@/components/site/IfItStopsFields";

/** Where the company's home links to (`STANDS_BEHIND_NUDGE`). */
export const COMPANY_STATEMENTS_ANCHOR = "company-statements";

type Draft = { insured: boolean; validTo: string; riskAssessment?: RiskAssessment; ifItStops?: IfItStops; remoteOperation?: RemoteOperation;
  footage?: Footage };
const draftOf = (saved: StandsBehind): Draft => ({ insured: Boolean(saved.insurance), validTo: saved.insurance?.validTo ?? "",
  riskAssessment: saved.riskAssessment, ifItStops: saved.ifItStops, remoteOperation: saved.remoteOperation, footage: saved.footage });
const anyStated = (saved: StandsBehind) => standsBehindRows(saved).some(row => row.stated);

/** One group of tap choices, "Not stated" first. */
function Choices<T extends string>({ name, legend, list, value, onChange }: { name: string; legend: string;
  list: ReadonlyArray<{ code: T; sentence: string }>; value: T | undefined; onChange: (next: T | undefined) => void }) {
  return <fieldset className="of-choices"><legend>{legend}</legend>
    <label className="of-choice"><input type="radio" name={name} checked={value === undefined} onChange={() => onChange(undefined)} />{NOT_STATED}</label>
    {list.map(item => <label key={item.code} className="of-choice"><input type="radio" name={name} checked={value === item.code}
      onChange={() => onChange(item.code)} />{item.sentence}</label>)}
  </fieldset>;
}

/**
 * The company's own standing statements on its offer page (spec 2026-12-09, "A company's standing statements"): one block
 * apart from the offers, with its own state, its own statement and its own Save (`PUT /api/site-worlds/company-statements`).
 * Nothing in it is required, and saving it touches no offer. Once something is saved it reads as the five rows sites see,
 * with one "Change". `initial` is what the offer page's read gave (`standsBehind`).
 */
export function CompanyStatementsBlock({ user, initial }: { user: User; initial: StandsBehind }) {
  const [saved, setSaved] = useState<StandsBehind>(() => sanitizeStandsBehind(initial));
  const [editing, setEditing] = useState(() => !anyStated(sanitizeStandsBehind(initial)));
  const [draft, setDraft] = useState<Draft>(() => draftOf(sanitizeStandsBehind(initial)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const set = (change: Partial<Draft>) => { setDraft(current => ({ ...current, ...change })); setMessage(""); };

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const insurance = draft.insured ? sanitizeStandsBehind({ insurance: { validTo: draft.validTo.trim() } }).insurance : undefined;
    if (draft.insured && !insurance) { setMessage(INSURANCE_MONTH_NEEDED); return; }
    const statements: StandsBehind = { ...(insurance ? { insurance } : {}), ...(draft.riskAssessment ? { riskAssessment: draft.riskAssessment } : {}),
      ...(draft.ifItStops ? { ifItStops: draft.ifItStops } : {}), ...(draft.remoteOperation ? { remoteOperation: draft.remoteOperation } : {}),
      ...(draft.footage ? { footage: draft.footage } : {}) };
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/site-worlds/company-statements", { method: "PUT", credentials: "include",
        headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ statements, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.standsBehind) { setMessage(typeof body?.error === "string" ? body.error : COMPANY_STATEMENTS_FAILED); return; }
      const next = sanitizeStandsBehind(body.standsBehind);
      setSaved(next); setDraft(draftOf(next)); setEditing(!anyStated(next)); setMessage(COMPANY_STATEMENTS_SAVED);
    } catch { setMessage(COMPANY_STATEMENTS_FAILED); }
    finally { setBusy(false); }
  }

  return <section className="of-statements" id={COMPANY_STATEMENTS_ANCHOR} aria-labelledby="company-statements-heading">
    <h2 id="company-statements-heading" className="of-statements-title">{STANDS_BEHIND_HEADING}</h2>
    {!editing && <>
      <ul className="of-statement-rows">
        {standsBehindRows(saved).map(row => <li key={row.label} className={row.stated ? undefined : "is-not-stated"}>
          <span className="of-statement-label">{row.label}</span><span>{row.value}</span></li>)}
      </ul>
      <button type="button" className="ws-secondary" onClick={() => { setDraft(draftOf(saved)); setMessage(""); setEditing(true); }}>
        {COMPANY_STATEMENTS_CHANGE}</button>
    </>}
    {editing && <form className="ws-form ws-pilot-offer of-form of-statements-form" onSubmit={save} aria-labelledby="company-statements-heading">
      <fieldset className="of-statements-insurance"><legend>{STANDS_BEHIND_LABELS.insurance}</legend>
        <label className="ws-check-row"><input type="checkbox" checked={draft.insured} onChange={event => set({ insured: event.target.checked })} />
          {INSURANCE_CHECK_LABEL}</label>
        {draft.insured && <label>{INSURANCE_VALID_TO_LABEL}<input type="month" placeholder="YYYY-MM" value={draft.validTo}
          onChange={event => set({ validTo: event.target.value })} /></label>}
      </fieldset>
      <Choices name="company-statements-risk" legend={STANDS_BEHIND_LABELS.riskAssessment} list={RISK_ASSESSMENT} value={draft.riskAssessment}
        onChange={riskAssessment => set({ riskAssessment })} />
      <IfItStopsFields value={draft.ifItStops} onChange={ifItStops => set({ ifItStops })} idPrefix="company-statements-if-it-stops"
        legend={STANDS_BEHIND_LABELS.ifItStops} />
      <Choices name="company-statements-remote" legend={STANDS_BEHIND_LABELS.remoteOperation} list={REMOTE_OPERATION} value={draft.remoteOperation}
        onChange={remoteOperation => set({ remoteOperation })} />
      <Choices name="company-statements-footage" legend={STANDS_BEHIND_LABELS.footage} list={FOOTAGE} value={draft.footage}
        onChange={footage => set({ footage })} />
      <div className="ws-form-actions of-actions">
        <button className="ws-primary" disabled={busy} aria-describedby="company-statements-statement">{busy ? "Saving…" : COMPANY_STATEMENTS_SAVE}</button>
      </div>
      <p className="ws-note of-statement" id="company-statements-statement">{COMPANY_STATEMENTS_STATEMENT}</p>
    </form>}
    {message && <p role="status" className="of-message">{message}</p>}
  </section>;
}
