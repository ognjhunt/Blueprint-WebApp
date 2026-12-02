/**
 * "We read": the answers the job's brief read from the site's own description (owner, 2026-12-02: "remove friction";
 * `client/src/lib/descriptionFacts.ts`), each in the catalog's words beside the site's own words it was read from, with
 * "Change". Change opens the question in place, the answer read already chosen, with every other choice, "Not sure" and
 * "Remove": removed, nothing is said for it, and the same words never fill it again. A change or a removal is the site's
 * own answer from then on. Saved through the quick questions' route (`POST /api/job-facts/:token`). Shown on the taps
 * after posting and in the job page's quick questions.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import {
  JOB_FACT_CHOICES, JOB_FACT_NUMBERS, JOB_FACT_SHORT_LABELS, KG_PER_LB, NOT_SURE_LABEL, isJobFactCode, jobFactLabel, jobFactQuestion,
  sanitizeJobFacts, typedJobFactNumber, type DescriptionReadKey, type JobFacts as JobFactsValue, type JobReading,
} from "@/lib/jobFacts";
import { descriptionReadsOf } from "@/lib/descriptionFacts";

export const WE_READ_TITLE = "We read from your description";
export const WE_READ_CHANGE = "Change";
export const WE_READ_REMOVE = "Remove";
export const WE_READ_NOT_SAVED = "That could not be saved. Try again.";
export const WE_READ_NUMBER_REFUSED = "Enter a number, or choose Not sure.";

export function WeRead({ token, facts, reading = null, onStored }: { token: string; facts: unknown;
  reading?: Pick<JobReading, "object"> | null;
  /** The answers as stored after a change or a removal. */
  onStored: (facts: JobFactsValue) => void }) {
  const reads = descriptionReadsOf(facts);
  const [editing, setEditing] = useState<DescriptionReadKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const question = useRef<HTMLParagraphElement | null>(null);
  // The question opened by "Change" takes focus, so a keyboard or a screen reader lands on it.
  useEffect(() => { if (editing) question.current?.focus(); }, [editing]);
  if (!reads.length) return null;

  async function send(body: { key: DescriptionReadKey; code: string } | { remove: DescriptionReadKey }) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(typeof result?.error === "string" ? result.error : "");
      setEditing(null);
      onStored(sanitizeJobFacts(result.jobFacts) ?? { updatedAtIso: new Date().toISOString() } as JobFactsValue);
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : WE_READ_NOT_SAVED); }
    finally { setBusy(false); }
  }
  function submitNumber(event: FormEvent<HTMLFormElement>, key: DescriptionReadKey) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = `${Number(form.get("value"))}${form.get("unit") === "lb" ? "lb" : ""}`;
    if (!isJobFactCode(key, code)) { setError(WE_READ_NUMBER_REFUSED); return; }
    void send({ key, code });
  }

  return <section className="dj-we-read" aria-labelledby={titleId} data-testid="we-read">
    <p id={titleId} className="dj-we-read-title">{WE_READ_TITLE}</p>
    <ul>
      {reads.map(read => {
        const label = JOB_FACT_SHORT_LABELS[read.key];
        const open = editing === read.key;
        const numeric = JOB_FACT_NUMBERS[read.key];
        const typed = typedJobFactNumber(read.key, read.code);
        return <li key={read.key}>
          <div className="dj-we-read-row">
            <span className="dj-we-read-fact">{label}: {jobFactLabel(read.key, read.code)}</span>
            <button type="button" className="dj-we-read-change" aria-expanded={open}
              onClick={() => { setEditing(open ? null : read.key); setError(null); }}>
              {WE_READ_CHANGE}<span className="dj-visually-hidden"> {label.toLowerCase()}</span></button>
          </div>
          <q className="dj-we-read-quote">{read.quote}</q>
          {open && <div className="dj-we-read-edit" role="group" aria-labelledby={`${titleId}-${read.key}`}>
            <p id={`${titleId}-${read.key}`} className="dj-we-read-question" tabIndex={-1} ref={question}>{jobFactQuestion(read.key, reading)}</p>
            {numeric && <form className="dj-taps-number" onSubmit={event => submitNumber(event, read.key)}>
              <label><span className="dj-visually-hidden">{read.key === "maxLoadedWeightKg" ? "Weight" : numeric.unit}</span>
                <input name="value" type="number" required min={numeric.min} step={numeric.whole ? 1 : "any"} defaultValue={typed?.value}
                  max={read.key === "maxLoadedWeightKg" ? Math.floor(numeric.max / KG_PER_LB) : numeric.max} inputMode={numeric.whole ? "numeric" : "decimal"} />
              </label>
              {read.key === "maxLoadedWeightKg" && <label><span className="dj-visually-hidden">Unit</span>
                <select name="unit" defaultValue={typed?.unit ?? "lb"}><option value="lb">lb</option><option value="kg">kg</option></select></label>}
              <button type="submit" className="dj-chip dj-chip-solid" disabled={busy}>Save</button>
            </form>}
            <div className="dj-we-read-choices">
              {(JOB_FACT_CHOICES[read.key] as ReadonlyArray<{ code: string; label: string }>).map(choice =>
                <button key={choice.code} type="button" className={`dj-chip${choice.label === NOT_SURE_LABEL ? " dj-chip-quiet" : ""}`}
                  aria-pressed={choice.code === read.code} aria-disabled={busy || undefined}
                  onClick={() => void send({ key: read.key, code: choice.code })}>{choice.label}</button>)}
            </div>
            <button type="button" className="dj-skip dj-we-read-remove" aria-disabled={busy || undefined}
              onClick={() => void send({ remove: read.key })}>{WE_READ_REMOVE}<span className="dj-visually-hidden"> {label.toLowerCase()}</span></button>
          </div>}
        </li>;
      })}
    </ul>
    {error && <p className="dj-error" role="alert">{error}</p>}
  </section>;
}
