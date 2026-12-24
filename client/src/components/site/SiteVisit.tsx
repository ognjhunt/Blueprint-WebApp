import { useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import {
  AGREED_ALREADY_LABEL, CANCEL_VISIT_LABEL, CHANGE_VISIT_TIME_LABEL, NONE_OF_THESE_LABEL, PROPOSE_VISIT_AGAIN_LABEL, PROPOSE_VISIT_LABEL,
  RECORD_AGREED_LABEL, SEND_SUGGESTED_TIMES_LABEL, SEND_VISIT_PROPOSAL_LABEL, SITE_VISIT_FAILED, SITE_VISIT_HEADING, SITE_VISIT_INVALID,
  VISIT_ARRIVE_EXAMPLE, VISIT_ARRIVE_LABEL, VISIT_ARRIVE_MAX, VISIT_BRING, VISIT_BRING_LABELS, VISIT_CHECK_MAX, VISIT_HAPPENED_NO,
  VISIT_HAPPENED_QUESTION, VISIT_HAPPENED_YES, VISIT_CHOOSE_ZONE, VISIT_PICK_ZONE, VISIT_RECORD_AHEAD_MS, VISIT_RECORD_PAST_MS, VISIT_ZONE_CHECK_HINT, visitAddDays, VISIT_LENGTHS, VISIT_LENGTH_LABELS, VISIT_MAX_TIMES, VISIT_NAME_MAX, VISIT_NAMES_MAX,
  VISIT_PEOPLE_MAX, VISIT_PEOPLE_MIN, VISIT_RULE_CHOICES, VISIT_RULE_LABELS, VISIT_RULES_SAVED, VISIT_RULES_NOT_SAVED, VISIT_RULES_SETTINGS_LABEL,
  VISIT_RULES_SHARED_LINE, VISIT_TIME_ZONE_HINT, VISIT_ZONE_UNKNOWN_HINT, VISIT_ZONES, SITE_VISIT_REFUSALS, isVisitZone, sanitizeVisitAgreed,
  sanitizeVisitProposal, sanitizeVisitTimes, VISIT_PROPOSED_PASSED_COMPANY, VISIT_SUGGESTED_PASSED_COMPANY, VISIT_TIMES_PASSED_SITE,
  visitSuggestedPassedSite, type SiteVisitDetails, visitBringInWords, visitCancelledLine, visitDidNotHappenLine, visitInstantInWords, visitLine,
  visitLocalParts, visitPeopleInWords, visitProposedLine, visitReplacesLine, visitRuleLines, visitWaitingForCompany, visitWaitingForSite, visitWhen,
  visitZonedToUtcIso, type SiteVisitRules, type SiteVisitView, type VisitBring, type VisitLength, type VisitRuleChoice, type VisitZone,
} from "@/lib/siteVisit";
// Its styles come with it: the job page downloads it on its own when it first shows it (`jobPageLaterSections.ts`).
import "./jobListStyles";

/** Sends one step of the visit; null when it went through, else what to tell the reader. */
export type VisitPress = (action: string, body: Record<string, unknown>) => Promise<string | null>;

/** Reads a failed answer into a sentence. */
export async function visitRefusal(response: Response): Promise<string | null> {
  const result = await response.json().catch(() => null) as { ok?: boolean; reason?: string; error?: string } | null;
  if (response.ok && (result?.ok === true || result === null || result?.ok === undefined)) return null;
  return (result?.reason && SITE_VISIT_REFUSALS[result.reason]) || (typeof result?.error === "string" ? result.error : SITE_VISIT_FAILED);
}

const NEXT_DAY_TIME = "10:00";
interface TimeRow { date: string; time: string }
const emptyRow = (): TimeRow => ({ date: "", time: NEXT_DAY_TIME });

/**
 * The days a date field offers, counted in the zone the times are typed in: a time agreed may be a visit already made, a
 * time offered or suggested only one still ahead (the server's own limits).
 */
function dayLimits(zone: VisitZone | "", recording: boolean): { min: string; max?: string } {
  const { date } = visitLocalParts(new Date().toISOString(), zone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  return recording ? { min: visitAddDays(date, -VISIT_RECORD_PAST_MS / 86_400_000), max: visitAddDays(date, VISIT_RECORD_AHEAD_MS / 86_400_000) }
    : { min: date };
}

/** Up to three date and time fields, typed in the zone the select shows. */
function TimeFields({ rows, setRows, zone, setZone, hint, label, recording = false }: { rows: TimeRow[]; setRows: (rows: TimeRow[]) => void;
  zone: VisitZone | ""; setZone: (zone: VisitZone) => void; hint: string; label: string; recording?: boolean }) {
  const days = dayLimits(zone, recording);
  return <fieldset className="site-visit-times">
    <legend>{label}</legend>
    {rows.map((row, index) => <div key={index} className="site-visit-time-row">
      <label>Date <input type="date" value={row.date} min={days.min} max={days.max}
        onChange={event => setRows(rows.map((item, at) => at === index ? { ...item, date: event.target.value } : item))} /></label>
      <label>Time <input type="time" value={row.time}
        onChange={event => setRows(rows.map((item, at) => at === index ? { ...item, time: event.target.value } : item))} /></label>
      {rows.length > 1 && <button type="button" className="site-job-progress-mark" onClick={() => setRows(rows.filter((_, at) => at !== index))}>Remove</button>}
    </div>)}
    {!recording && rows.length < VISIT_MAX_TIMES && <button type="button" className="site-job-progress-mark" onClick={() => setRows([...rows, emptyRow()])}>Add another time</button>}
    <label>Time zone <select value={zone} onChange={event => isVisitZone(event.target.value) && setZone(event.target.value)}>
      {!zone && <option value="">{VISIT_CHOOSE_ZONE}</option>}
      {VISIT_ZONES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
    <p className="ms-field-hint">{hint}</p>
  </fieldset>;
}

interface DetailsDraft { length: VisitLength; people: string; names: string; check: string; bring: VisitBring[] }
/** What the fields start from: the visit's own details once it has some, else nothing but what the company said it would check. */
function startingDetails(stored: SiteVisitDetails | undefined, check: string): DetailsDraft {
  return stored ? { length: stored.lengthMinutes, people: stored.people === undefined ? "" : String(stored.people),
    names: stored.names?.join(", ") ?? "", check: stored.check ?? "", bring: stored.bring ?? [] }
    : { length: 120, people: "", names: "", check, bring: [] };
}

/** Length, who is coming, what they check and what they bring. */
function DetailsFields({ draft, edit }: { draft: DetailsDraft; edit: (change: Partial<DetailsDraft>) => void }) {
  return <>
    <label>How long <select value={draft.length} onChange={event => edit({ length: Number(event.target.value) as VisitLength })}>
      {VISIT_LENGTHS.map(length => <option key={length} value={length}>{VISIT_LENGTH_LABELS[length]}</option>)}</select></label>
    <label>How many people <input type="number" inputMode="numeric" min={VISIT_PEOPLE_MIN} max={VISIT_PEOPLE_MAX} value={draft.people}
      onChange={event => edit({ people: event.target.value })} /></label>
    <label>Their names, for the front desk (optional, up to {VISIT_NAMES_MAX}, separated by commas)
      <input type="text" value={draft.names} onChange={event => edit({ names: event.target.value })} /></label>
    <label>What they will check <textarea rows={3} maxLength={VISIT_CHECK_MAX} value={draft.check}
      onChange={event => edit({ check: event.target.value })} /></label>
    <fieldset className="site-visit-bring"><legend>What they will bring</legend>
      {VISIT_BRING.map(item => <label key={item}><input type="checkbox" checked={draft.bring.includes(item)}
        onChange={event => edit({ bring: event.target.checked ? [...draft.bring, item] : draft.bring.filter(have => have !== item) })} /> {VISIT_BRING_LABELS[item]}</label>)}
      <p className="ms-field-hint">Leave both empty to bring nothing.</p>
    </fieldset>
  </>;
}

function detailsOf(draft: DetailsDraft) {
  const names = draft.names.split(",").map(name => name.trim()).filter(Boolean).slice(0, VISIT_NAMES_MAX).map(name => name.slice(0, VISIT_NAME_MAX));
  const people = Number(draft.people);
  return { lengthMinutes: draft.length, ...(Number.isInteger(people) && draft.people !== "" ? { people } : {}), ...(names.length ? { names } : {}),
    ...(draft.check.trim() ? { check: draft.check.trim() } : {}), bring: draft.bring };
}

function rowsToIso(rows: TimeRow[], zone: VisitZone): string[] | null {
  const times = rows.filter(row => row.date).map(row => visitZonedToUtcIso(row.date, row.time, zone));
  if (!times.length || times.some(time => time === null)) return null;
  return sanitizeVisitTimes(times as string[]);
}

/** The confirmed visit as the page shows it, with the people, the checks, what they bring and the site's rules. */
export function ConfirmedVisit({ view, company }: { view: SiteVisitView; company: string }) {
  const details = view.details;
  const people = details ? visitPeopleInWords(details) : null;
  const bring = details ? visitBringInWords(details.bring) : null;
  const rules = visitRuleLines(view.rules);
  if (!view.start || !details || !view.zone) return null;
  return <div className="site-visit-confirmed" role="status">
    <p className="site-visit-when"><strong>{visitLine(visitWhen(view.start, details.lengthMinutes, view.zone))}</strong></p>
    <ul className="site-visit-lines">
      {people && <li>{people}</li>}
      {details.check && <li>What they will check: {details.check}</li>}
      {bring && <li>What they will bring: {bring}</li>}
      {rules.map(line => <li key={line}>{line}</li>)}
    </ul>
    {view.recordedBy && <p className="ms-field-hint">Recorded by {view.recordedBy === "site" ? "the site" : company}, as agreed off Fullshift.</p>}
  </div>;
}

type Mode = "propose" | "record" | "suggest" | null;

/**
 * The visit between meeting and final terms, for either side (owner, 2026-12-08). `reader` is the side looking; `press`
 * sends a step on that side's route. Nothing here is required: the three ways are propose, pick, or record a time agreed
 * off Fullshift, which takes one entry by one side.
 */
export function VisitPanel({ reader, view, company, press, check, onChanged }: { reader: "site" | "company"; view: SiteVisitView; company: string;
  press: VisitPress; check: string; onChanged?: () => void }) {
  const [mode, setMode] = useState<Mode>(null);
  // Only what the reader typed or picked is held here; the rest follows the visit as the page now has it.
  const [typedRows, setRows] = useState<TimeRow[] | null>(null);
  const [picked, setZone] = useState<VisitZone | null>(null);
  const [edits, setEdits] = useState<Partial<DetailsDraft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zone: VisitZone | "" = picked ?? view.zone ?? view.zoneGuess ?? "";
  const shownZone = view.zone ?? view.zoneGuess ?? "America/New_York";
  // Never "the site's time zone" for one nobody settled: a state with two, or none read.
  const zoneHint = picked ? VISIT_TIME_ZONE_HINT : view.zoneGuess ? VISIT_ZONE_CHECK_HINT : view.zone ? VISIT_TIME_ZONE_HINT : VISIT_ZONE_UNKNOWN_HINT;
  const planned = view.state === "proposed" || view.state === "suggested" || view.state === "confirmed";
  const details = { ...startingDetails(planned ? view.details : undefined, check), ...edits };
  const editDetails = (change: Partial<DetailsDraft>) => setEdits(current => ({ ...current, ...change }));
  // "Change time" on a confirmed visit starts from the time it has.
  const rows = typedRows ?? [mode === "record" && view.start && view.zone ? visitLocalParts(view.start, view.zone) : emptyRow()];
  const other = reader === "site" ? company : "the site";

  async function send(action: string, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true); setError("");
    const refused = await press(action, body);
    setBusy(false);
    if (refused) { setError(refused); onChanged?.(); return; }
    setMode(null); setRows(null); setZone(null); setEdits({});
    onChanged?.();
  }
  const open = (next: Exclude<Mode, null>) => { setMode(mode === next ? null : next); setError(""); };

  function submitProposal() {
    if (!zone) { setError(VISIT_PICK_ZONE); return; }
    const times = rowsToIso(rows, zone);
    const proposal = times && sanitizeVisitProposal({ zone, times, ...detailsOf(details) });
    if (!proposal) { setError(SITE_VISIT_INVALID); return; }
    void send("propose", { proposal });
  }
  function submitSuggestion() {
    if (!zone) { setError(VISIT_PICK_ZONE); return; }
    const times = rowsToIso(rows, zone);
    if (!times) { setError(SITE_VISIT_INVALID); return; }
    void send("suggest", { times, ...(picked && picked !== view.zone ? { zone: picked } : {}) });
  }
  function submitRecord() {
    if (!zone) { setError(VISIT_PICK_ZONE); return; }
    const start = rows[0]?.date ? visitZonedToUtcIso(rows[0].date, rows[0].time, zone) : null;
    const agreed = start && sanitizeVisitAgreed({ zone, start, ...detailsOf(details) });
    if (!agreed) { setError(SITE_VISIT_INVALID); return; }
    void send("record", { agreed });
  }

  const form = <div className="ms-form site-visit-form">
    {mode === "propose" && <>
      <TimeFields rows={rows} setRows={setRows} zone={zone} setZone={setZone} hint={zoneHint} label="Times you could visit (up to three)" />
      <DetailsFields draft={details} edit={editDetails} />
      <button type="button" className="ms-button" disabled={busy} onClick={submitProposal}>{busy ? "Sending…" : SEND_VISIT_PROPOSAL_LABEL}</button>
    </>}
    {mode === "record" && <>
      <TimeFields rows={rows.slice(0, 1)} setRows={next => setRows(next.slice(0, 1))} zone={zone} setZone={setZone} hint={zoneHint} label="The time you agreed" recording />
      <DetailsFields draft={details} edit={editDetails} />
      <button type="button" className="ms-button" disabled={busy} onClick={submitRecord}>{busy ? "Saving…" : RECORD_AGREED_LABEL}</button>
      <p className="ms-field-hint">It is confirmed at once. {other === "the site" ? "The site" : other} is emailed the time and can change it.</p>
    </>}
    {mode === "suggest" && <>
      <TimeFields rows={rows} setRows={setRows} zone={zone} setZone={setZone} hint={zoneHint} label="Times that would work for you (up to three)" />
      <button type="button" className="ms-button" disabled={busy} onClick={submitSuggestion}>{busy ? "Sending…" : SEND_SUGGESTED_TIMES_LABEL}</button>
    </>}
  </div>;

  // None of the times offered can still be picked: the next step leads, not the times.
  const offered = view.state === "proposed" ? view.options : view.state === "suggested" ? view.suggested : undefined;
  const past = new Set(view.past ?? []);
  const allPassed = !!offered?.length && offered.every(time => past.has(time));
  const inWords = (time: string) => `${visitInstantInWords(time, shownZone)}${past.has(time) ? " (passed)" : ""}`;
  const proposeButton = (label: string, lead = false) => reader === "company"
    && <button type="button" className={lead ? "ms-button" : "site-job-progress-mark"} aria-expanded={mode === "propose"} onClick={() => open("propose")}>{label}</button>;
  const recordButton = (label: string) => <button type="button" className="site-job-progress-mark" aria-expanded={mode === "record"} onClick={() => open("record")}>{label}</button>;
  const cancelButton = () => <button type="button" className="site-job-progress-mark" disabled={busy} onClick={() => void send("cancel", {})}>{CANCEL_VISIT_LABEL}</button>;
  // A time confirmed before stands no longer, and calendars still hold it until a new one is confirmed or it is cancelled.
  const replaced = view.replaces
    && <p className="ms-field-hint">{visitReplacesLine(visitWhen(view.replaces.start, view.replaces.lengthMinutes, shownZone))}</p>;
  const timeButtons = (times: readonly string[], action: "pick") => <div className="site-visit-times-buttons">
    {times.map(time => past.has(time) ? <p key={time} className="ms-field-hint">{inWords(time)}</p>
      : <button key={time} type="button" className="ms-button" disabled={busy} onClick={() => void send(action, { start: time })}>{inWords(time)}</button>)}
  </div>;

  return <section className="site-visit-card" id="site-visit" aria-label={`${SITE_VISIT_HEADING} with ${reader === "site" ? company : "the site"}`}
    data-site-visit-state={view.state}>
    <h3><CalendarClock size={16} aria-hidden="true" /> {SITE_VISIT_HEADING}</h3>

    {view.state === "none" && <>
      {view.didNotHappen && <p className="ms-field-hint">{visitDidNotHappenLine}</p>}
      <div className="site-visit-buttons">{proposeButton(PROPOSE_VISIT_LABEL)}{recordButton(AGREED_ALREADY_LABEL)}</div>
      {reader === "site" && <p className="ms-field-hint">{company} may propose times. If you already agreed a time on a call, record it here.</p>}
    </>}

    {replaced}

    {view.state === "proposed" && view.options && <>
      {reader === "site" ? <>
        <p role="status"><strong>{allPassed ? VISIT_TIMES_PASSED_SITE : visitProposedLine(company)}</strong></p>
        {view.details && <ul className="site-visit-lines">
          <li>{VISIT_LENGTH_LABELS[view.details.lengthMinutes]}</li>
          {visitPeopleInWords(view.details) && <li>{visitPeopleInWords(view.details)}</li>}
          {view.details.check && <li>What they will check: {view.details.check}</li>}
          {visitBringInWords(view.details.bring) && <li>What they will bring: {visitBringInWords(view.details.bring)}</li>}
        </ul>}
        {timeButtons(view.options, "pick")}
        <div className="site-visit-buttons">
          <button type="button" className={allPassed ? "ms-button" : "site-job-progress-mark"} aria-expanded={mode === "suggest"} onClick={() => open("suggest")}>{NONE_OF_THESE_LABEL}</button>
          {recordButton(AGREED_ALREADY_LABEL)}
          {view.replaces && cancelButton()}
        </div>
      </> : <>
        <p className="ms-field-hint" role="status">{allPassed ? VISIT_PROPOSED_PASSED_COMPANY : visitWaitingForSite}</p>
        <ul className="site-visit-lines">{view.options.map(time => <li key={time}>{inWords(time)}</li>)}</ul>
        <div className="site-visit-buttons">{proposeButton(PROPOSE_VISIT_AGAIN_LABEL, allPassed)}{recordButton(AGREED_ALREADY_LABEL)}{view.replaces && cancelButton()}</div>
      </>}
    </>}

    {view.state === "suggested" && view.suggested && <>
      {reader === "company" ? <>
        <p role="status"><strong>{allPassed ? VISIT_SUGGESTED_PASSED_COMPANY : "The site suggested these times. Pick one."}</strong></p>
        {timeButtons(view.suggested, "pick")}
        <div className="site-visit-buttons">{proposeButton(PROPOSE_VISIT_AGAIN_LABEL, allPassed)}{recordButton(AGREED_ALREADY_LABEL)}{view.replaces && cancelButton()}</div>
      </> : <>
        <p className="ms-field-hint" role="status">{allPassed ? visitSuggestedPassedSite(company) : visitWaitingForCompany(company)}</p>
        <ul className="site-visit-lines">{view.suggested.map(time => <li key={time}>{inWords(time)}</li>)}</ul>
        <div className="site-visit-buttons">{recordButton(AGREED_ALREADY_LABEL)}{view.replaces && cancelButton()}</div>
      </>}
    </>}

    {view.state === "confirmed" && <>
      <ConfirmedVisit view={view} company={company} />
      {view.happened && <p className="pilot-status pilot-status-confirmed" role="status">The visit happened.</p>}
      {view.askHappened && !view.mine && !view.happened && <div className="site-visit-happened" role="group" aria-label={VISIT_HAPPENED_QUESTION}>
        <p>{VISIT_HAPPENED_QUESTION}</p>
        <button type="button" className="ms-button" disabled={busy} onClick={() => void send("happened", { answer: "yes" })}>{VISIT_HAPPENED_YES}</button>
        <button type="button" className="site-job-progress-mark" disabled={busy} onClick={() => void send("happened", { answer: "no" })}>{VISIT_HAPPENED_NO}</button>
      </div>}
      {!view.happened && <div className="site-visit-buttons">
        <button type="button" className="site-job-progress-mark" aria-expanded={mode === (reader === "company" ? "propose" : "record")}
          onClick={() => open(reader === "company" ? "propose" : "record")}>{CHANGE_VISIT_TIME_LABEL}</button>
        {cancelButton()}
      </div>}
    </>}

    {view.state === "cancelled" && <>
      <p className="ms-field-hint" role="status">{view.didNotHappen ? visitDidNotHappenLine : visitCancelledLine(view.cancelledBy ?? "site", reader === "site" ? company : "")}</p>
      <div className="site-visit-buttons">{proposeButton(PROPOSE_VISIT_LABEL)}{recordButton(AGREED_ALREADY_LABEL)}</div>
    </>}

    {mode && form}
    {error && <p role="alert">{error}</p>}
  </section>;
}

/** The site's card for one company it met: the visit, on the owner link's route. */
export function SiteVisitCard({ token, alias, company, view, onChanged }: { token: string; alias: string; company: string; view: SiteVisitView; onChanged?: () => void }) {
  const press: VisitPress = async (action, body) => {
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/site-visit/${action}`, { method: "POST",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer", body: JSON.stringify({ alias, ...body }) });
      return await visitRefusal(response);
    } catch { return SITE_VISIT_FAILED; }
  };
  return <VisitPanel reader="site" view={view} company={company} press={press} check="" onChanged={onChanged} />;
}

/** "Rules for visitors": one card per job, edited any time on the job page. */
export function VisitRulesSetting({ token, rules, onSaved }: { token: string; rules: SiteVisitRules | null; onSaved?: (rules: SiteVisitRules | null) => void }) {
  const [choices, setChoices] = useState<VisitRuleChoice[]>(rules?.choices ?? []);
  const [arrive, setArrive] = useState(rules?.arrive ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  // Counts the reader's changes, so "Saved." is said only when nothing changed since what was sent.
  const changes = useRef(0);
  const changed = () => { changes.current += 1; setState(current => current === "saving" ? current : "idle"); };
  async function save() {
    const sent = changes.current;
    setState("saving");
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}/visit-rules`, { method: "POST",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ choices, arrive: arrive.trim() }) });
      if (!response.ok) { setState("failed"); return; }
      setState(changes.current === sent ? "saved" : "idle");
      onSaved?.(choices.length || arrive.trim() ? { choices, arrive: arrive.trim() } : null);
    } catch { setState("failed"); }
  }
  return <section className="site-visit-rules" aria-label={VISIT_RULES_SETTINGS_LABEL}>
    <h3>{VISIT_RULES_SETTINGS_LABEL}</h3>
    <p className="ms-field-hint">{VISIT_RULES_SHARED_LINE}</p>
    <fieldset>
      <legend className="sr-only">{VISIT_RULES_SETTINGS_LABEL}</legend>
      {VISIT_RULE_CHOICES.map(choice => <label key={choice} className="site-visit-rule"><input type="checkbox" checked={choices.includes(choice)}
        onChange={event => { changed(); setChoices(event.target.checked ? VISIT_RULE_CHOICES.filter(item => item === choice || choices.includes(item)) : choices.filter(item => item !== choice)); }} /> {VISIT_RULE_LABELS[choice]}</label>)}
    </fieldset>
    <label>{VISIT_ARRIVE_LABEL} <input type="text" maxLength={VISIT_ARRIVE_MAX} placeholder={VISIT_ARRIVE_EXAMPLE} value={arrive}
      onChange={event => { changed(); setArrive(event.target.value); }} /></label>
    <button type="button" className="ms-button" disabled={state === "saving"} onClick={() => void save()}>{state === "saving" ? "Saving…" : "Save"}</button>
    {state === "saved" && <p className="ms-field-hint" role="status">{VISIT_RULES_SAVED}</p>}
    {state === "failed" && <p role="alert">{VISIT_RULES_NOT_SAVED}</p>}
  </section>;
}
