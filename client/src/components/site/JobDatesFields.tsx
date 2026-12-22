/**
 * The job's optional start date and end date (owner, 2026-12-08; `client/src/lib/jobDates.ts`): two plain date fields.
 * Used under "Add details" on the start form (`SiteCaptureStart.tsx`), which reads them from its own form data as it reads
 * its other fields, and in Job settings (`JobDatesEditor`), where the site changes them after posting with one Save.
 * The only checks are the format and that the end is not before the start; nothing else holds the job.
 */
import { useEffect, useRef, useState } from "react";
import { BareField, BareInput, describedBy } from "@/components/bare/BareForm";
import { withCsrfHeader } from "@/lib/csrf";
import {
  JOB_DATES_HINT, JOB_DATES_INVALID, JOB_DATES_NOT_SAVED, JOB_DATES_SAVE, JOB_DATES_SAVED, JOB_END_DATE_LABEL, JOB_START_DATE_LABEL,
  parseJobDates, type JobDates,
} from "@/lib/jobDates";
import { messageOf } from "@/lib/messageOf";

/**
 * The two fields. `startName` and `endName`: the fields are sent under them when they sit in a form. With `value` and
 * `onChange` they are controlled (Job settings); without, they start from `defaultStart` and `defaultEnd` (the start form).
 */
export function JobDatesFields({ idPrefix, startName, endName, defaultStart, defaultEnd, value, onChange, error, onInput, disabled }: {
  idPrefix: string; startName?: string; endName?: string; defaultStart?: string; defaultEnd?: string;
  value?: { start: string; end: string }; onChange?: (next: { start: string; end: string }) => void;
  error?: string | null; onInput?: () => void; disabled?: boolean;
}) {
  const controlled = value !== undefined;
  const startId = `${idPrefix}-start`, endId = `${idPrefix}-end`;
  return <div className="jd-fields">
    <p className="bare-helper" id={`${idPrefix}-hint`}>{JOB_DATES_HINT}</p>
    <div className="jd-row">
      <BareField label={JOB_START_DATE_LABEL} htmlFor={startId}>
        <BareInput id={startId} name={startName} type="date" disabled={disabled} aria-describedby={`${idPrefix}-hint`}
          {...(controlled ? { value: value.start } : { defaultValue: defaultStart ?? "" })}
          onChange={event => { onInput?.(); onChange?.({ start: event.currentTarget.value, end: value?.end ?? "" }); }} />
      </BareField>
      <BareField label={JOB_END_DATE_LABEL} htmlFor={endId} error={error}>
        <BareInput id={endId} name={endName} type="date" disabled={disabled}
          aria-describedby={describedBy(endId, { error }) ?? `${idPrefix}-hint`} aria-invalid={error ? true : undefined}
          {...(controlled ? { value: value.end } : { defaultValue: defaultEnd ?? "" })}
          onChange={event => { onInput?.(); onChange?.({ start: value?.start ?? "", end: event.currentTarget.value }); }} />
      </BareField>
    </div>
  </div>;
}

/** Job settings' "Dates": the same two fields and one Save, through the owner link (`POST /api/job-facts/:token/dates`). */
export function JobDatesEditor({ token, initial, onSaved }: { token: string; initial: JobDates | null; onSaved?: (dates: JobDates) => void }) {
  const from = (dates: JobDates | null) => ({ start: dates?.start ?? "", end: dates?.end ?? "" });
  const [dates, setDates] = useState(() => from(initial));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [error, setError] = useState("");
  const saving = useRef(false);
  // A newer read of the job (another tab, a refresh) shows its dates while nothing here is being changed: not while a
  // save is out, and not once a field differs from what was last stored.
  const lastStored = useRef(from(initial));
  const initialKey = `${initial?.start ?? ""}|${initial?.end ?? ""}`;
  useEffect(() => {
    const next = from(initial), was = lastStored.current;
    lastStored.current = next;
    if (state !== "saving") setDates(now => now.start === was.start && now.end === was.end ? next : now);
  }, [initialKey]);
  async function save() {
    if (saving.current) return;
    const parsed = parseJobDates(dates);
    if (!parsed.ok) { setState("failed"); setError(JOB_DATES_INVALID); return; }
    saving.current = true;
    setState("saving"); setError("");
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}/dates`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify(dates),
      });
      const result = await response.json().catch(() => null);
      const stored = result?.ok === true ? parseJobDates(result.dates) : null;
      if (!response.ok || !stored?.ok) throw new Error(typeof result?.error === "string" ? result.error : JOB_DATES_NOT_SAVED);
      lastStored.current = from(stored.dates);
      setDates(from(stored.dates));
      setState("saved");
      onSaved?.(stored.dates);
    } catch (cause) {
      setState("failed");
      setError(messageOf(cause, JOB_DATES_NOT_SAVED));
    } finally { saving.current = false; }
  }
  return <div className="jd-editor">
    <JobDatesFields idPrefix="job-dates" value={dates} onChange={next => { setDates(next); if (state !== "saving") setState("idle"); }} />
    <div className="rp-actions">
      <button type="button" className="bare-button rp-save" onClick={() => void save()} disabled={state === "saving"}>
        {state === "saving" ? "Saving…" : JOB_DATES_SAVE}</button>
      {state === "saved" && <p className="rp-note" role="status">{JOB_DATES_SAVED}</p>}
      {state === "failed" && <p className="rp-note rp-error" role="alert">{error}</p>}
    </div>
  </div>;
}
