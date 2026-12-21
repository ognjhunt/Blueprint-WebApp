import { useState, type FormEvent, type ReactNode } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import { workspaceRequest } from "@/lib/workspaceRequest";
import { OfferKindIcon } from "./BenchJobIcon";
import { COMPANY_START_LABELS, COMPANY_START_WINDOWS, type CompanyStartWindow } from "@/lib/companyResponses";
import { KG_PER_LB } from "@/lib/jobFacts";
import {
  JOB_PREFERENCES_ALL_STATES, JOB_PREFERENCES_ANY, JOB_PREFERENCES_CLEAR, JOB_PREFERENCES_HEADING, JOB_PREFERENCES_HOURS_LABEL,
  JOB_PREFERENCES_LEAD, JOB_PREFERENCES_MAX_HOURS, JOB_PREFERENCES_PATH, JOB_PREFERENCES_ROWS,
  JOB_PREFERENCES_SAVED, JOB_PREFERENCES_SETTINGS_HEADING, JOB_PREFERENCES_SKIP, JOB_PREFERENCES_WEIGHT_LABEL,
  jobPreferencesInputSchema, type JobPreferences, type JobPreferencesInput,
} from "@/lib/jobPreferences";
import { PILOT_MAX_KG_MAX, PILOT_MAX_KG_MIN, PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS, US_STATE_CODES, US_STATE_NAMES,
  typedWeight, type OfferJobType } from "@/lib/pilotOffers";
// Loaded on its own on Find jobs (`TaskBrowse`): the workspace set first, then the frame's and the offer form's, as
// they come after it on every page (`workspaceStyles.ts`).
import "./workspaceStyles";
import "./workspace.css";
import "./offer-form.css";

/**
 * The five rows of a company's job preferences (the "first yes" design, section 4, 2026-12-14), as Find jobs' card and
 * Settings both show them: the offer form's own controls for the kinds of job (its tiles), the states (its checkbox
 * grid) and the earliest start (its list), and the heaviest item in lb or kg as a site types it. Every row can be left
 * empty. The form only collects; its owner saves.
 */
export type JobPreferencesDraft = { kinds: OfferJobType[]; allStates: boolean; states: string[]; hours: string; weight: string;
  unit: "lb" | "kg"; start: CompanyStartWindow | "" };

export function draftOf(saved: JobPreferencesInput | null | undefined): JobPreferencesDraft {
  return { kinds: saved?.kinds ?? [], allStates: saved?.states === "all_us",
    states: Array.isArray(saved?.states) ? saved.states : [], hours: saved?.minHoursPerWeek === undefined ? "" : String(saved.minHoursPerWeek),
    // Stored in kg, as an offer stores it, and shown so.
    weight: saved?.maxKg === undefined ? "" : String(saved.maxKg), unit: saved?.maxKg === undefined ? "lb" : "kg",
    start: saved?.earliestStart ?? "" };
}

export const HOURS_REFUSED = `Enter whole hours a week, from 1 to ${JOB_PREFERENCES_MAX_HOURS}, or leave it empty.`;
export const WEIGHT_REFUSED = "Enter the heaviest item as a number, or leave it empty.";

/** The draft as the server takes it, or the line that says what to fix. */
export function inputOf(draft: JobPreferencesDraft): { input: JobPreferencesInput } | { error: string } {
  const hours = draft.hours.trim(), weight = draft.weight.trim();
  if (hours && !/^\d+$/.test(hours)) return { error: HOURS_REFUSED };
  const typed = weight ? typedWeight(weight, draft.unit) : null;
  const kg = typed === null ? null : Math.round(typed * (draft.unit === "lb" ? KG_PER_LB : 1) * 100) / 100;
  if (weight && (kg === null || kg < PILOT_MAX_KG_MIN || kg > PILOT_MAX_KG_MAX)) return { error: WEIGHT_REFUSED };
  const input: JobPreferencesInput = {
    ...(draft.kinds.length ? { kinds: PILOT_OFFER_JOB_TYPES.filter(kind => draft.kinds.includes(kind)) } : {}),
    ...(draft.allStates ? { states: "all_us" as const } : draft.states.length ? { states: US_STATE_CODES.filter(code => draft.states.includes(code)) } : {}),
    ...(hours ? { minHoursPerWeek: Number(hours) } : {}),
    ...(kg !== null ? { maxKg: kg } : {}),
    ...(draft.start ? { earliestStart: draft.start } : {}),
  };
  if (!jobPreferencesInputSchema.safeParse(input).success) return { error: hours ? HOURS_REFUSED : WEIGHT_REFUSED };
  return { input };
}

/**
 * The card's save button and the line before its buttons (site audit, 2026-12-17): what each press does, as the server
 * does it (`PUT /job-preferences` from "find_jobs" also chooses "Only jobs that match my job preferences" for new-job
 * emails; `POST /job-preferences/skip` only closes the card). With no choice saved in Settings a company is emailed about
 * every new job (`companyJobEmailChoice`), so the Skip sentence names that default.
 */
export const JOB_PREFERENCES_ASK_SAVE = "Save and email me matching jobs";
export const JOB_PREFERENCES_ASK_CONSEQUENCES = "Save: new-job emails cover only jobs that match. Skip: your emails stay as they are. Change either in Settings.";
/** Settings' rows: a save there leaves the email choice alone (`from: "settings"`). */
export const JOB_PREFERENCES_SETTINGS_EMAIL_NOTE = "Saving here doesn't change which emails you get.";
export const JOB_PREFERENCES_SETTINGS_EMAIL_LINK = "Choose them in Emails";

const toggled = <T,>(list: readonly T[], item: T) => list.includes(item) ? list.filter(value => value !== item) : [...list, item];

/** The form: the five rows, a line for what to fix, the owner's note on what saving does, then the owner's buttons. */
export function JobPreferencesForm({ initial, label, onSave, note, children }: { initial: JobPreferencesInput | null | undefined;
  label: string; onSave: (input: JobPreferencesInput) => void; note?: ReactNode; children: ReactNode }) {
  const [draft, setDraft] = useState<JobPreferencesDraft>(() => draftOf(initial));
  const [error, setError] = useState("");
  const set = (change: Partial<JobPreferencesDraft>) => { setDraft(current => ({ ...current, ...change })); setError(""); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const read = inputOf(draft);
    if ("error" in read) { setError(read.error); return; }
    onSave(read.input);
  };
  return <form className="ws-form" aria-label={label} onSubmit={submit} noValidate>
    <fieldset className="of-tiles"><legend>{JOB_PREFERENCES_ROWS.kinds}</legend>
      <div className="of-tile-grid">
        {PILOT_OFFER_JOB_TYPES.map(kind => <label key={kind} className="of-tile">
          <input type="checkbox" checked={draft.kinds.includes(kind)} onChange={() => set({ kinds: toggled(draft.kinds, kind) })} />
          <span className="of-tile-picture" aria-hidden="true"><OfferKindIcon kind={kind} /></span>
          <span className="of-tile-label">{PILOT_OFFER_JOB_TYPE_LABELS[kind]}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset><legend>{JOB_PREFERENCES_ROWS.states}</legend>
      <label className="ws-check"><input type="checkbox" checked={draft.allStates} onChange={() => set({ allStates: !draft.allStates })} /> {JOB_PREFERENCES_ALL_STATES}</label>
      {!draft.allStates && <details className="cw-fold">
        <summary>{draft.states.length ? `${draft.states.length} ${draft.states.length === 1 ? "state" : "states"} picked` : "Pick states"}</summary>
        <div className="cw-reveal ws-checkbox-grid">{US_STATE_CODES.map(code => <label key={code}>
          <input type="checkbox" checked={draft.states.includes(code)} onChange={() => set({ states: toggled(draft.states, code) })} /> {US_STATE_NAMES[code]}
        </label>)}</div>
      </details>}
    </fieldset>
    <fieldset><legend>{JOB_PREFERENCES_ROWS.hours}</legend>
      <label>{JOB_PREFERENCES_HOURS_LABEL}<input type="number" inputMode="numeric" min={1} max={JOB_PREFERENCES_MAX_HOURS} step={1}
        value={draft.hours} onChange={event => set({ hours: event.target.value })} /></label>
    </fieldset>
    <fieldset><legend>{JOB_PREFERENCES_ROWS.weight}</legend>
      <div className="cw-actions">
        <label>{JOB_PREFERENCES_WEIGHT_LABEL}<input inputMode="decimal" value={draft.weight} onChange={event => set({ weight: event.target.value })} /></label>
        <label>Unit<select value={draft.unit} onChange={event => set({ unit: event.target.value === "kg" ? "kg" : "lb" })}>
          <option value="lb">lb</option><option value="kg">kg</option></select></label>
      </div>
    </fieldset>
    <fieldset><legend>{JOB_PREFERENCES_ROWS.start}</legend>
      <label>Earliest start<select value={draft.start} onChange={event => set({ start: event.target.value as CompanyStartWindow | "" })}>
        <option value="">{JOB_PREFERENCES_ANY}</option>
        {COMPANY_START_WINDOWS.map(window => <option key={window} value={window}>{COMPANY_START_LABELS[window]}</option>)}
      </select></label>
    </fieldset>
    {error && <p className="ws-note" role="alert">{error}</p>}
    {note && <p className="ws-muted">{note}</p>}
    <div className="cw-actions">{children}</div>
  </form>;
}

/**
 * Find jobs' card for an approved company that has neither saved its job preferences nor skipped (`jobPreferencesAsk` from
 * the server): above the list, which is there and usable from the first moment. Save keeps them and chooses "Only jobs that
 * match my job preferences" for its new-job emails; Skip closes the card for good. Either way the card goes.
 */
export function JobPreferencesAsk({ user }: { user: FirebaseUser }) {
  const [state, setState] = useState<"asking" | "saving" | "saved" | "closed">("asking");
  const [error, setError] = useState("");
  if (state === "closed") return null;
  if (state === "saved") return <p className="ws-note" role="status">{JOB_PREFERENCES_SAVED}{" "}
    <a className="ws-link" href={JOB_PREFERENCES_PATH}>Change them in Settings</a></p>;
  const save = (preferences: JobPreferencesInput) => {
    setState("saving"); setError("");
    workspaceRequest(user, "/job-preferences", "PUT", { preferences, from: "find_jobs" })
      .then(() => setState("saved"))
      .catch((reason: unknown) => { setState("asking"); setError(reason instanceof Error ? reason.message : "Could not save. Please try again."); });
  };
  const skip = () => {
    setState("closed");
    // Closed here at once; a failed request only means the card is asked again next time.
    workspaceRequest(user, "/job-preferences/skip", "POST", {}).catch(() => undefined);
  };
  return <section className="cw-priority" aria-labelledby="job-preferences-ask">
    <h2 id="job-preferences-ask">{JOB_PREFERENCES_HEADING}</h2>
    <p>{JOB_PREFERENCES_LEAD}</p>
    {error && <p className="ws-note" role="alert">{error}</p>}
    <JobPreferencesForm initial={null} label={JOB_PREFERENCES_HEADING} onSave={save} note={JOB_PREFERENCES_ASK_CONSEQUENCES}>
      <button className="cw-btn" disabled={state === "saving"}>{state === "saving" ? "Saving…" : JOB_PREFERENCES_ASK_SAVE}</button>
      <button type="button" className="cw-btn cw-btn-alt" onClick={skip} disabled={state === "saving"}>{JOB_PREFERENCES_SKIP}</button>
    </JobPreferencesForm>
  </section>;
}

/** Settings' rows, beside the new-job email choices: the same five, saved or cleared. The email choice stays the company's own. */
export function JobPreferencesSettings({ saved, pending, save }: { saved: JobPreferences | null | undefined; pending: boolean;
  save: (preferences: JobPreferencesInput | null) => void }) {
  return <section className="ws-section ws-settings-part" id="job-preferences" aria-labelledby="job-preferences-heading">
    <h2 id="job-preferences-heading">{JOB_PREFERENCES_SETTINGS_HEADING}</h2>
    <p className="ws-muted">{JOB_PREFERENCES_LEAD}</p>
    {/* A save read back starts the rows again from it. */}
    <JobPreferencesForm key={saved?.updatedAtIso ?? "none"} initial={saved} label={JOB_PREFERENCES_SETTINGS_HEADING} onSave={save}
      note={<>{JOB_PREFERENCES_SETTINGS_EMAIL_NOTE} <a className="ws-link" href="#ws-emails-heading">{JOB_PREFERENCES_SETTINGS_EMAIL_LINK}</a></>}>
      <button className="ws-primary cw-btn-wide" disabled={pending}>{pending ? "Saving…" : "Save job preferences"}</button>
      {saved && <button type="button" className="cw-btn cw-btn-alt" disabled={pending} onClick={() => save(null)}>{JOB_PREFERENCES_CLEAR}</button>}
    </JobPreferencesForm>
  </section>;
}
