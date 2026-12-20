import { useRef, useState } from "react";
import { agreedEndMs } from "@/lib/deploymentRecord";
import type { FinalTermsVersionView } from "@/lib/finalTerms";
import {
  SHIFT_SHARING_STATEMENT, SHIFT_SHARING_STATEMENT_VERSION, shiftFactsError,
  type ShiftFacts, type ShiftPermissionPress, type ShiftPress, type ShiftRecord, type ShiftSharing,
} from "@/lib/deploymentShifts";
import { parseShiftImport, SHIFT_IMPORT_LIMIT } from "@/lib/shiftImport";
import { STATION_FOLDER_LABEL, STATION_FOLDER_URL } from "@/lib/stationFolder";
import { acceptedOutputComparison, workCriteriaOf, type WorkCriteria } from "@/lib/workCriteria";

export type ShiftAction = ShiftPress | ShiftPermissionPress;
type Side = "site" | "company";
type Send = (action: ShiftAction) => Promise<void>;
type NumberKey = { [K in keyof ShiftFacts]-?: NonNullable<ShiftFacts[K]> extends number ? K : never }[keyof ShiftFacts];
const measurements: [NumberKey, string][] = [
  ["rejects", "Rejected units"], ["manual", "Finished by hand"], ["interventions", "Times someone stepped in"],
  ["assistanceMinutes", "Help (min)"], ["downtimeMinutes", "Downtime (min)"], ["setupMinutes", "On-site setup (min)"],
  ["prepMinutes", "Off-site prep (min)"], ["crew", "Crew size"], ["crewMinutes", "Total crew time (person-min)"],
  ["testUnits", "Units tested"], ["testPassed", "Units that passed"],
];
const options = {
  unit: { order: "Orders", item: "Items", box: "Boxes", piece: "Pieces", pallet: "Pallets", part: "Parts", tray: "Trays", load: "Loads",
    package: "Packages", carton: "Cartons", crate: "Crates", case: "Cases", tote: "Totes", bottle: "Bottles", bag: "Bags",
    towel: "Towels", tile: "Tiles", shipment: "Shipments", pick: "Picks", other: "Other units" },
  service: { none: "None", onsite: "On site", remote: "Remote" },
  proof: { manual: "Manual count", site_record: "Site report", operator_log: "Operator log", both_records: "Both records" },
  paid: { yes: "Paid", no: "Payment outstanding", free: "No payment due" },
  repeat: { yes: "Yes", no: "No" },
} as const;
type Choice = keyof typeof options;
const choices: Record<Choice, string> = { unit: "Unit", proof: "Count source", paid: "Payment for this shift", repeat: "Repeat booking", service: "Technician help" };
const display = (k: Choice, v: string) => (options[k] as Record<string, string>)[v];
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
const rowKey = (row: ShiftRecord) => row.date + "/" + row.shift;
const button = "site-job-progress-mark";
const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** These two amounts live only while this local calculator is open. Neither enters a report or a request. */
function ShiftCosts({ reader, count }: { reader: Side; count: number }) {
  const [base, setBase] = useState(""), [cost, setCost] = useState("");
  const site = reader === "site";
  const valid = (s: string) => /^\d{1,9}(\.\d{1,2})?$/.test(s);
  const delta = Number(base) - Number(cost);
  return <details className="rb-shift-costs" onToggle={e => { if (!e.currentTarget.open) { setBase(""); setCost(""); } }}>
    <summary>{site ? "Compare costs privately" : "Estimate margin privately"}</summary>
    <p>Only on this device. Closing the calculator clears these amounts. Use the same currency and amount of work.</p>
    <div className="rb-shift-grid">
      <label>{site ? "Previous cost for this output" : "Revenue collected"}<input value={base} inputMode="decimal" autoComplete="off" onChange={e => setBase(e.target.value)} /></label>
      <label>{site ? "New cost including service and labor" : "Costs including equipment, labor, travel and service"}<input value={cost} inputMode="decimal" autoComplete="off" onChange={e => setCost(e.target.value)} /></label>
    </div>
    {valid(base) && valid(cost) && <p role="status">{site ? "Estimated savings" : "Estimated contribution"} {delta.toFixed(2)}
      {count > 0 && " · " + (Number(cost) / count).toFixed(2) + " per accepted unit"}</p>}
  </details>;
}

function ShiftEditor({ agreed, original, rows, reader, submit, cancel, busy }: {
  agreed: FinalTermsVersionView; original?: ShiftRecord; rows: ShiftRecord[]; reader: Side; submit: Send; cancel: () => void; busy: boolean;
}) {
  const endMs = agreedEndMs(agreed.terms);
  const end = Math.min(Date.parse(today()), endMs ?? Infinity);
  const maxDate = new Date(end).toISOString().slice(0, 10);
  const criteria = workCriteriaOf(agreed.terms.work, agreed.terms.successRule);
  const target = criteria.target;
  const defaultUnit = target?.unit && Object.hasOwn(options.unit, target.unit) ? target.unit as ShiftFacts["unit"] : rows[0]?.facts.unit;
  const defaultDate = today() === maxDate && maxDate >= agreed.terms.startDate ? maxDate : "";
  const [date, setDate] = useState(original?.date ?? defaultDate);
  const [shift, setShift] = useState(original?.shift ?? 1);
  const [draft, setDraft] = useState<Partial<ShiftFacts>>(original?.facts ?? { unit: defaultUnit });
  const [warning, setWarning] = useState("");
  const [reading, setReading] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(original));
  const [review, setReview] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const existing = rows.some(row => row.date === date && row.shift === shift);
  function failedImport(message: string) {
    // Never offer the previous report for sharing after an unsuccessful replacement.
    setReview(false); setDraft({ unit: defaultUnit }); setDate(defaultDate); setShift(1);
    setWarning(message);
  }
  function read(text: string) {
    const imported = parseShiftImport(text);
    if (Object.keys(imported.facts).length) {
      // Do not carry over payment or other measurements from a different report.
      setDraft(imported.facts);
      const day = imported.date ?? defaultDate;
      setDate(day);
      setShift(imported.shift ?? 1);
      const full = day && day >= agreed.terms.startDate && day <= maxDate && !shiftFactsError(imported.facts);
      setReview(Boolean(full));
      setDetailsOpen(!full);
      setWarning(imported.warnings.join(" "));
    } else failedImport(imported.warnings.join(" ") || "No shift numbers found. Enter them below.");
  }
  async function readFile(f: File) {
    if (f.size > SHIFT_IMPORT_LIMIT) { failedImport("Use a single shift under 32 KB."); return; }
    setReading(true);
    try { read(await f.text()); } catch { failedImport("Could not read that file. Paste the shift instead."); }
    finally { setReading(false); }
  }
  function number(field: NumberKey, label: string) {
    return <label key={field}>{label}<input type="number" min={field === "minutes" || field === "crew" ? 1 : 0} step="1"
      inputMode="numeric" value={draft[field] ?? ""} onChange={e => setDraft({ ...draft, [field]: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>;
  }
  function select(field: Choice) {
    return <label key={field}>{choices[field]}<select value={draft[field] ?? ""}
      onChange={e => setDraft({ ...draft, [field]: e.target.value || undefined })}>
      <option value="">Unknown</option>
      {Object.entries(options[field]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>;
  }
  function send() {
    if (!date || date < agreed.terms.startDate || date > maxDate) return setWarning("Choose a completed shift within the agreed dates.");
    if (draft.minutes == null || draft.accepted == null) return setWarning("Add the shift length and accepted count.");
    const problem = shiftFactsError(draft);
    if (problem) return setWarning(problem);
    setWarning("");
    void submit({ action: "report", date, shift, termsVersion: agreed.n, revision: original?.revision ?? 0, facts: draft as ShiftFacts });
  }
  return <div className="rb-shift-editor">
    <p><strong>{original ? "Correct this shift" : "Share a shift"}</strong></p>
    <p>Agreed rule · {agreed.terms.successRule}</p>
    {!review && !original && <>
      <p>Paste a report or choose a CSV, text or JSON file. The original stays on your device.</p>
      {/* The company's side only: the Station folder sits on the computer beside its robot. */}
      {reader === "company" && <p>Your own AI agent can write this report with the{" "}
        <a href={STATION_FOLDER_URL} target="_blank" rel="noreferrer">{STATION_FOLDER_LABEL}</a>. Tell it: “Give me the shift line for today.”</p>}
      <textarea rows={2} aria-label="Paste a shift report" maxLength={SHIFT_IMPORT_LIMIT} placeholder={"Accepted orders: 720\nShift minutes: 480"}
        disabled={reading || busy} value="" spellCheck={false} autoComplete="off" onChange={e => { if (e.target.value.length > 1) read(e.target.value); }}
        onPaste={e => { e.preventDefault(); read(e.clipboardData.getData("text/plain")); }} />
      <input ref={file} type="file" hidden accept=".txt,.csv,.tsv,.json" onChange={e => {
        const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void readFile(f);
      }} />
      <button type="button" className={button} onClick={() => file.current?.click()} disabled={busy || reading}>{reading ? "Reading…" : "Choose a file"}</button>
    </>}
    <fieldset disabled={busy || reading}>
      {review ? <>
        <p><strong>{date} · Shift {shift}</strong></p>
        <p>Review the extracted numbers. Exclude work finished by hand.</p>
        <ShiftFigures facts={draft as ShiftFacts} criteria={criteria} reviewing />
        <button type="button" className={button} onClick={() => { setReview(false); setDetailsOpen(true); }}>Edit or add details</button>
      </> : <>
      <div className="rb-shift-grid">
        <label>Date at the site<input value={date} disabled={!!original} type="date" min={agreed.terms.startDate} max={maxDate}
          onChange={e => { setDate(e.target.value); setShift(1); }} /></label>
        <label>Shift that day<select disabled={!!original} value={shift} onChange={e => setShift(Number(e.target.value))}>
          {[1,2,3,4,5,6].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        {number("minutes", "Scheduled minutes")}{number("accepted", "Accepted robot output")}
        {select("unit")}
      </div>
      <p>Exclude rejects and work finished by hand. Leave unknowns blank.</p>
      <details open={detailsOpen} onToggle={e => setDetailsOpen(e.currentTarget.open)}>
        <summary>Source, quality, setup and help · optional</summary>
        <div className="rb-shift-grid">{select("proof")}{measurements.map(([field, label]) => number(field, label))}{select("service")}</div>
      </details>
      </>}
      <div className="rb-shift-grid">{select("paid")}{select("repeat")}</div>
      <p>Both sides and Fullshift will see these entries. Sharing a report never triggers a charge.{original && " Changes need a new confirmation."}</p>
      {existing && !original && <p role="alert">This shift is already recorded. Choose another shift or correct the existing one.</p>}
      {warning && <p role="status">{warning}</p>}
      <div className="rb-shift-actions">
        <button className={button} type="button" disabled={existing && !original} onClick={send}>{original ? "Share correction" : "Share shift"}</button>
        <button className={button} type="button" onClick={cancel}>Cancel</button>
      </div>
    </fieldset>
  </div>;
}

function ShiftFigures({ facts: f, criteria, reviewing }: { facts: ShiftFacts; criteria: WorkCriteria; reviewing?: boolean }) {
  const comparison = acceptedOutputComparison(criteria, f);
  return <>
    <p><strong>{qty(f.accepted)} accepted</strong> in {qty(f.minutes)} min · {qty(f.accepted * 60 / f.minutes)} per hour</p>
    {comparison && <p>Count against the rule · {qty(comparison.actual)} of {qty(comparison.target)} per {comparison.period}. Check quality separately.</p>}
    <dl className="rb-shift-grid">
      {(Object.keys(choices) as Choice[]).map(k => f[k] !== undefined && !(reviewing && (k === "paid" || k === "repeat"))
        && <div key={k}><dt>{choices[k]}</dt><dd>{display(k, f[k]!)}</dd></div>)}
      {measurements.map(([k, label]) => f[k] !== undefined && <div key={k}><dt>{label}</dt><dd>{qty(f[k]!)}</dd></div>)}
    </dl>
  </>;
}

function SharedRow({ row, reader, busy, send, edit, criteria }: { row: ShiftRecord; reader: Side; busy: boolean; send: Send; edit: () => void; criteria: WorkCriteria }) {
  const f = row.facts;
  const mine = row.by === reader;
  const status = row.status === "disputed" ? "Disputed" : row.status === "confirmed" ? "Confirmed by both sides" : mine ? "Awaiting confirmation" : "Needs your review";
  const press = (action: "confirm" | "dispute") => send({ action, termsVersion: row.termsVersion, revision: row.revision, date: row.date, shift: row.shift });
  return <article className="rb-shift-result">
    <p>{row.date} · Shift {row.shift} · {status}</p>
    <ShiftFigures facts={f} criteria={criteria} />
    <p>Reported by {mine ? "you" : row.by === "company" ? "the operator" : "the site"}. Fullshift hasn’t independently verified the work or payment.</p>
    <div className="rb-shift-actions">
      {!mine && row.status !== "confirmed" && <button type="button" disabled={busy} className={button} onClick={() => void press("confirm")}>
        {row.status === "disputed" ? "Confirm after review" : "Confirm shift"}</button>}
      <button type="button" disabled={busy} className={button} onClick={edit}>Correct</button>
      {!mine && row.status !== "disputed" && <button type="button" disabled={busy} className={button} onClick={() => void press("dispute")}>Dispute</button>}
    </div>
    <ShiftCosts reader={reader} count={f.accepted} />
  </article>;
}

/** No shift requests on render. A versioned, per-deployment opt-in by both sides comes before any measurements. */
export function ShiftSummaries({ agreed, reader, sharing, rows, press, onChanged }: {
  agreed: FinalTermsVersionView; reader: Side; sharing: ShiftSharing; rows: ShiftRecord[];
  press: (action: ShiftAction) => Promise<string | null>; onChanged?: () => void;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [editing, setEditing] = useState<ShiftRecord | "new" | null>(null);
  const [stopping, setStopping] = useState(false);
  const [all, setAll] = useState(false);
  const ready = sharing.site && sharing.company;
  const criteria = workCriteriaOf(agreed.terms.work, agreed.terms.successRule);
  const pending = ready && rows.filter(row => row.by !== reader && row.status === "reported").length;
  async function send(action: ShiftAction) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const refused = await press(action);
      if (refused) { setError(refused); return; }
      setEditing(null); setStopping(false); onChanged?.();
    } catch { setError("Could not save. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  const permission = (action: ShiftPermissionPress["action"]) => send({ action, termsVersion: agreed.n, statementVersion: SHIFT_SHARING_STATEMENT_VERSION });
  const sorted = ready ? [...rows].sort((a, b) => Number(b.by !== reader && b.status === "reported") - Number(a.by !== reader && a.status === "reported")) : [];
  return <details className="rb-shifts">
    <summary>Shift summaries <span>{pending ? pending + " to review" : ready ? rows.length + " shared" : sharing[reader] ? "Waiting for the other side" : "Optional"}</span></summary>
    <div className="rb-shift-body">
      {!ready && <p>{SHIFT_SHARING_STATEMENT}</p>}
      {!sharing[reader] && <button type="button" disabled={busy} className={button} onClick={() => void permission("allow")}>Allow shift sharing</button>}
      {sharing[reader] && !ready && <p>The other side must also agree before you can share a report.</p>}
      {ready && <>
        {editing ? <ShiftEditor original={editing === "new" ? undefined : editing} agreed={agreed} reader={reader}
          rows={rows} submit={send} cancel={() => { setEditing(null); setError(""); }} busy={busy} />
        : <>
          <button type="button" className={button} disabled={busy} onClick={() => { setEditing("new"); setError(""); }}>Add a shift</button>
          {sorted.slice(0, all ? undefined : 3).map(row => <SharedRow key={rowKey(row)} row={row} reader={reader} criteria={criteria} busy={busy} send={send} edit={() => { setEditing(row); setError(""); }} />)}
          {rows.length > 3 && <button type="button" className={button} onClick={() => setAll(!all)}>{all ? "Show fewer shifts" : "Show all shifts"}</button>}
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      {sharing[reader] && !editing && <details><summary>Sharing settings</summary>
        {ready && <p>{SHIFT_SHARING_STATEMENT}</p>}
        {stopping && <p>Stopping sharing removes the shared reports for both sides. This cannot be undone.</p>}
        <button type="button" className={button} disabled={busy} onClick={() => stopping ? void permission("revoke") : setStopping(true)}>
          {stopping ? "Remove reports and stop sharing" : "Stop sharing"}</button>
        {stopping && <button type="button" className={button} disabled={busy} onClick={() => setStopping(false)}>Keep sharing</button>}
      </details>}
    </div>
  </details>;
}
