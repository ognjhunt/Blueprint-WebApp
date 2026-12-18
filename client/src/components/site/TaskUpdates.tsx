import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { factLabels } from "@/lib/jobAdvice";
import { hasMoney } from "@/lib/jobCheck";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { US_STATE_NAMES } from "@/lib/pilotOffers";
import { BARRIERS, ROUNDUP_CONSENT, ROUNDUP_VERSION, TASK_SOURCE, UPDATE_BUTTON, UPDATE_CONSENT, UPDATE_PRIVACY, UPDATE_VERSION, WATCH_PART, WATCH_QUESTION, watchChoices,
  type Barrier, type Criterion, type TaskMatch, type ReviewedTask, type UpdateRequest, type UpdateTask } from "@/lib/taskUpdates";

async function api(action: "request" | "verify" | "stop" | "match", body: object) {
  return fetch(`/api/task-updates/${action}`, {
    method: "POST", referrerPolicy: "no-referrer", cache: "no-store",
    headers: await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true })),
    body: JSON.stringify(body),
  });
}

class UpdateFailure extends Error {
  constructor(readonly status: number) { super(); }
}

async function send(action: "request" | "verify" | "stop", body: object) {
  const response = await api(action, body);
  if (!response.ok && response.status !== 400) throw new UpdateFailure(response.status);
  return response.ok;
}

function answer(barrier: Barrier | "", fields: FormData): Criterion | undefined {
  if (!barrier) return;
  const value = String(fields.get("answer") ?? "").trim();
  if (value && barrier === "step") return { barrier, step: value };
  if (barrier === "price") {
    const pace = Number(fields.get("minimum"));
    const setupMaximum = Number(fields.get("setupMaximum"));
    return { barrier, ...(setupMaximum ? { setupMaximum } : {}), ...(value ? { maximum: { value: Number(value),
      unit: fields.get("unit") === "usd_item" ? "usd_item" as const : "usd_robot_hour" as const } } : {}),
      ...(pace ? { minimum: { value: pace, unit: "good_units_hour" as const } } : {}) };
  }
  if (value && barrier === "pace") return { barrier, minimum: { value: Number(value), unit: "good_units_hour" } };
  return { barrier };
}

export function TaskUpdates({ task, compact, direct, close, initialState = "", suggested, today, note, children }: {
  direct?: boolean; compact?: boolean; task: UpdateTask; suggested?: Criterion; close?: () => void; initialState?: string;
  // What the job counts and the pace its own words give, for the details of a job with no offer.
  today?: { pace?: number; unit?: string };
  // The one line of small print under the email box: when we write, who sees it and how to leave.
  note?: string;
  // One more thing to open, such as why we expect a robot soon. It joins the row of quiet links that closes the box.
  children?: ReactNode;
}) {
  const long = task.task.length > 240;
  const [edited, setEdited] = useState<{ original: string; text: string }>();
  const brief = edited?.original === task.task ? edited.text : task.task;
  const [opened, setEditing] = useState(false);
  const editing = opened || compact || long || !brief;
  const source = task.source === "accepted" && brief.trim() !== task.task ? "edited" : task.source;
  const [selectedArea, setArea] = useState<string>();
  // The reviewed state belongs to the original job. Never infer a new one from
  // an email address or send edits to the provider from this private form.
  const knownState = brief === task.task ? initialState : "";
  const area = selectedArea ?? knownState;
  const maximum = suggested?.barrier === "price" ? suggested.maximum : undefined;
  const priceKey = JSON.stringify(maximum);
  const [editPrice, setPrice] = useState<{ key?: string; value: string; unit: string }>();
  const price = editPrice && editPrice.key === priceKey ? editPrice : {
    key: priceKey, value: String(maximum?.value ?? ""), unit: maximum?.unit ?? "usd_robot_hour",
  };
  const preferences = useRef<HTMLDetailsElement>(null);
  const [selected, choose] = useState<Barrier | "">();
  const barrier = selected ?? suggested?.barrier ?? "";
  const suggestedStep = brief === task.task && suggested?.barrier === "step" ? suggested.step : undefined;
  const [editStep, setStep] = useState<{ original?: string; text: string }>();
  const step = editStep && editStep.original === suggestedStep ? editStep.text : suggestedStep ?? "";
  const targetPace = suggested?.barrier === "pace" || suggested?.barrier === "price" ? suggested.minimum?.value : undefined;
  // Today's pace fills the field only once the manager asks to be held to a pace. It never rides along with a spending limit.
  const suggestedPace = targetPace ?? (direct && barrier === "pace" ? today?.pace : undefined);
  const [changed, setChanged] = useState<{ original?: number; text: string }>();
  const pace = barrier === "pace" || barrier === "price" ? changed && changed.original === suggestedPace ? changed.text : String(suggestedPace ?? "") : "";
  const [pending, setPending] = useState<UpdateRequest | null>(null);
  const shownTask = pending?.task ?? brief;
  const [omit, setOmit] = useState(false);
  const requirements = !omit && brief === task.task ? task.requirements : undefined;
  // A late AI review cannot replace a request already submitted for verification.
  // Keep its exact snapshot until the customer edits their words or starts over.
  const revision = JSON.stringify([task.task, task.context]);
  const current = useRef(revision);
  current.current = revision;
  useEffect(() => {
    setPending(null);
    setError("");
    setDone(false);
  }, [revision]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (done) heading.current?.focus();
    else if (pending) codeField.current?.focus();
    else if (close) emailField.current?.focus();
  }, [pending, done]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || done) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    try {
      if (pending) {
        const verified = await send("verify", { request: pending, code: fields.get("code") });
        if (revision !== current.current) return;
        if (verified) setDone(true);
        else setError("Check the code and task. If your code expired, request another.");
        return;
      }
      const email = String(fields.get("email")).trim();
      const checked = checkEmail(email);
      if (!checked.ok) return setError(EMAIL_REFUSAL_SENTENCES[checked.reason]);
      if (barrier === "coverage" && !area) return setError("Choose a US state for local availability.");
      if (!brief.trim() || brief.length > JOB_DESCRIPTION_MAX_LENGTH) return setError(`Describe this task in ${JOB_DESCRIPTION_MAX_LENGTH} characters or fewer.`);
      if (hasMoney(brief) || (barrier === "step" && hasMoney(String(fields.get("answer")))))
        return setError("Leave pay out of the task and step. Add a service price under Lower price.");
      const request: UpdateRequest = { kind: task.kind, task: brief.trim(), source,
        ...(requirements ? { requirements } : {}), ...(task.context ? { context: task.context } : {}),
        email, ...(fields.has("roundup") ? { roundup: ROUNDUP_VERSION } : {}), ...(area ? { state: area } : {}),
        criterion: answer(barrier, fields), consent: UPDATE_VERSION };
      const requested = await send("request", request);
      if (revision !== current.current) return;
      if (requested) setPending(request);
      else setError("Check your answers. Leave addresses, contact details and pay out of the task and step.");
    } catch (error) {
      if (revision !== current.current) return;
      const status = error instanceof UpdateFailure && error.status;
      setError(status === 503 ? "Email verification is temporarily unavailable. Please try again later."
        : status === 429 ? "Too many attempts. Wait a minute and try again."
        : status === 403 ? "Refresh this page and try again."
        : "We couldn’t confirm your request. Check your connection and try again.");
    }
    finally { setBusy(false); }
  }
  const stateField = <label>Job state {barrier === "coverage" ? "(required)" : "(optional)"}
    <select className="bare-select" name="state" value={area} onChange={event => setArea(event.target.value)} required={barrier === "coverage"}>
      <option value="">{barrier === "coverage" ? "Choose a state" : "Any state"}</option>
      {Object.entries(US_STATE_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
    </select>
  </label>;
  const taskFields = <>
        {brief.length > JOB_DESCRIPTION_MAX_LENGTH && <p role="alert">Remove {brief.length - JOB_DESCRIPTION_MAX_LENGTH} characters before requesting updates.</p>}
        {editing ? <label>Description for private updates
          <textarea className="bare-input" required name="brief" rows={6}
            value={brief} onChange={event => setEdited({ original: task.task, text: event.target.value })} />
        </label> : <button type="button" className="bare-inline-link" onClick={event => {
          const form = event.currentTarget.form;
          setEditing(true);
          requestAnimationFrame(() => form?.querySelector<HTMLTextAreaElement>("[name=brief]")?.focus());
        }}>Edit update description</button>}
        {task.context && <p>{task.context}</p>}
        {requirements && <details><summary>Requirements for staff to review</summary>
          {requirements.primary && <p>Priority · {requirements.primary}</p>}
          {requirements.secondary.length > 0 && <p>Other priorities · {requirements.secondary.join(", ")}</p>}
          {Object.entries(factLabels).map(([field, label]) => {
            const items = requirements[field as keyof typeof factLabels];
            return items.length ? <p key={field}>{label} · {items.join(" · ")}</p> : null;
          })}
          {requirements.retained && <p>Keeping staff · {requirements.retained}</p>}
          <button type="button" className="bare-inline-link" onClick={() => setOmit(true)}>Use just my description</button>
        </details>}
  </>;
  // The condition and state, and what we save. On a job with no offer they close the box as one row of quiet links.
  const details = <>
    <details ref={preferences} className="dj-preferences">
      <summary>{compact ? <>Edit job details{area ? ` · ${US_STATE_NAMES[area]}` : direct ? " or add a state" : ""}</> : <>
        {barrier === "pace" && pace ? `At least ${pace} good units an hour`
          : barrier === "price" && price.value ? `Up to $${price.value} per ${price.unit === "usd_item" ? "completed item" : "robot-hour"}`
          : barrier ? BARRIERS[barrier] : knownState && area ? "Coverage" : "Add a condition (optional)"}
        {barrier === "price" && pace && ` · At least ${pace} good units an hour`}
        {knownState && area && ` in ${area}`}
        {(barrier || (knownState && area)) && " · Edit condition or state"}
      </>}</summary>
      <div className="dj-preferences-fields">
        <label>{direct ? WATCH_QUESTION : "What would make this worth another look?"}
          <select className="bare-select" value={barrier} onChange={e => { choose(e.target.value as Barrier | ""); setChanged(undefined); }}>
            {(direct ? watchChoices(barrier, { pace: targetPace !== undefined || today?.pace !== undefined, limit: suggested?.barrier === "price" })
              : [["", "Optional"], ...Object.entries(BARRIERS)]).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        {barrier === "step" && <label>{direct ? WATCH_PART : "Which step?"} (optional)<input name="answer" className="bare-input" maxLength={100}
          value={step} onChange={e => setStep({ original: suggestedStep, text: e.target.value })} /></label>}
        {(barrier === "price" || barrier === "pace") && <div key={barrier}>
          <label>{barrier === "price" ? "Maximum service price in dollars" : direct && today?.unit ? `At least how many ${today.unit} an hour?` : "Minimum good units per hour"} (optional)
            <input name="answer" type="number" className="bare-input" min="0.0001" max="1000000" step="any"
              {...(barrier === "pace" ? { value: pace, onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                setChanged({ original: suggestedPace, text: event.target.value }) } : {
                  value: price.value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => setPrice({ ...price, value: event.target.value }) })} inputMode="decimal" placeholder="Unknown" />
          </label>
          {barrier === "price" && <label>Minimum good units per hour (optional)
            <input name="minimum" type="number" className="bare-input" min="0.0001" max="1000000" step="any" value={pace}
              onChange={event => setChanged({ original: suggestedPace, text: event.target.value })} />
          </label>}
          {barrier === "price" && suggested?.barrier === "price" && suggested.setupMaximum && <label>Maximum installation cost in dollars (optional)
            <input name="setupMaximum" type="number" className="bare-input" min="0.0001" max="1000000" step="any"
              key={suggested.setupMaximum} defaultValue={suggested.setupMaximum} inputMode="decimal" />
          </label>}
          {barrier === "price" && <select className="bare-select" name="unit" aria-label="Price unit" value={price.unit} onChange={event => setPrice({ ...price, unit: event.target.value })}>
            <option value="usd_robot_hour">Per robot-hour</option><option value="usd_item">Per completed item</option>
          </select>}
        </div>}
        {(knownState || direct) && stateField}
      </div>
    </details>
    <div className="dj-consent">
      <details><summary>What we save</summary>
        <p>{UPDATE_CONSENT}</p>
        {compact && <p>The monthly roundup is optional. You can stop it separately with your stop code.</p>}
        {compact && <p className="dj-saved-preview" tabIndex={0}>{[brief, task.context].filter(Boolean).join(" ")}</p>}
        <p>Leave out names, addresses and pay. No job will be posted. We save your email, the task and its source, any answers you give and your permission.
          Verifying the same task again replaces its optional answers. A different task gets its own updates.
          Match emails may include a private link. Anyone with it can see your task for seven days.
          We keep unverified requests for up to a day and verified requests for a year. Use the stop code in any email to delete sooner.
          We keep separate records to prevent abuse and honor unsubscribes. Lost your code? Contact privacy@tryblueprint.io.</p>
      </details>
    </div>
  </>;
  const more = direct ? <div className="dj-watch-more">{children}{details}</div> : details;
  return <form className="dj-updates" aria-labelledby="updates-title" onSubmit={submit} onInvalid={event => {
    if (preferences.current?.contains(event.target as Node)) preferences.current.open = true;
  }} autoComplete="off" method="post">
    <h3 id="updates-title" className={compact && !done && !pending ? "sr-only" : undefined} ref={heading} tabIndex={-1}>{done ? "Email verified" : pending ? "Check your email" : compact ? "Private updates" : "Email me when there’s a match"}</h3>
    {!compact && <p><strong>{jobKindLabel(pending?.kind ?? task.kind)}</strong> · {TASK_SOURCE[pending?.source ?? source]}
      {(pending || !editing) && shownTask !== jobKindLabel(pending?.kind ?? task.kind) && <><br />{shownTask}</>}</p>}
    {done ? <p role="status">We’ll email you about relevant changes. {pending?.roundup && "You’re also on the monthly robotics list. "}No job was posted. Keep the stop code in your email.</p>
      : <>
      {pending && <>
        <p id="how-to-verify">Enter the latest six-digit code for this task.{pending.roundup && " This also confirms the monthly roundup."} If it hasn’t arrived, check spam or retry after a minute.</p>
        <label>Verification code<input className="bare-input" name="code" ref={codeField} aria-describedby="how-to-verify" disabled={busy} required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" /></label>
        <button type="submit" disabled={busy} className="dj-chip dj-chip-solid">Verify my email</button>
        <button type="button" disabled={busy} className="dj-skip" onClick={() => { setPending(null); setError(""); requestAnimationFrame(() => emailField.current?.focus()); }}>Review answers or retry</button>
      </>}
      <fieldset hidden={!!pending} disabled={!!pending || busy}>
        {!compact && taskFields}
        <div className="dj-update-address">
          <label><span className={direct ? "sr-only" : undefined}>Email for updates</span>
            <input ref={emailField} className="bare-input" placeholder={direct ? "Your email" : undefined} type="email" name="email" autoComplete="email" required maxLength={320} />
          </label>
          {direct && <button type="submit" disabled={busy} className="dj-chip dj-chip-solid">{busy ? "Sending…" : UPDATE_BUTTON}</button>}
        </div>
        {direct && <p className="dj-watch-privacy">{note ?? UPDATE_PRIVACY}</p>}
        {compact && <label className="dj-roundup"><input type="checkbox" name="roundup" />{ROUNDUP_CONSENT}</label>}
        {!knownState && !direct && stateField}
        {!direct && children}
        {more}
        {!direct && <button type="submit" disabled={busy} className="dj-chip dj-chip-solid">{UPDATE_BUTTON}</button>}
      </fieldset></>}
    {error && <p role="alert" className="bare-field-error">{error}</p>}
    {close && <button type="button" className="dj-skip" disabled={busy} onClick={close}>Back to results</button>}
  </form>;
}

export function MatchReview({ token, choose }: { token: string; choose: (task: ReviewedTask) => void }) {
  const [match, setMatch] = useState<TaskMatch>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    void api("match", { token }).then(async response => {
      if (response.status === 404) {
        if (active) setError("This link expired or the match changed.");
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (active) setMatch(data);
    }).catch(() => { if (active) setError("We couldn’t load your task."); });
    return () => { active = false; };
  }, [token, attempt]);
  if (!match) return <div className="dj-updates">
    <p role="status">{error || "Checking the current offer…"}</p>
    {error && <><button type="button" className="dj-chip" onClick={() => { setError(""); retry(attempt + 1); }}>Try again</button>
      <a href="/post">Check a job</a></>}
  </div>;
  return <section className="dj-updates" aria-labelledby="match-title">
    <h1 id="match-title">A new offer for your task</h1>
    <p><strong>{jobKindLabel(match.kind)}</strong><br />{match.task}</p>
    <p><a className="bare-inline-link" href={`/companies/${match.slug}`} target="_blank" rel="noreferrer">{match.company}</a> published new terms. {match.summary}</p>
    <p>Fullshift checked this offer against your request. The company hasn’t seen your task or quoted your site.</p>
    <p>Your task is private. To connect, you’ll review a public job post first. No meeting is required.</p>
    <button type="button" className="dj-chip dj-chip-solid" onClick={() => choose({ ...match, ask: true })}>Continue with {match.company}</button>
    <button type="button" className="dj-skip" onClick={() => choose({ ...match, ask: false })}>Edit and compare</button>
  </section>;
}
