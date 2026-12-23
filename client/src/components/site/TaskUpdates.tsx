import { useMeasuredView } from "@/lib/useMeasuredView";
import { REVIEW_PERMISSION } from "@/lib/paidSource";
import { CHOICES_CHANGED } from "@/lib/measurementConsent";
import { measure, measurementHeaders, measureResponse, reviewAd } from "@/lib/visitMetrics";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { factLabels } from "@/lib/jobAdvice";
import { hasMoney } from "@/lib/jobCheck";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { US_STATE_NAMES } from "@/lib/pilotOffers";
import { LineIcon } from "./BenchArt";
import { MatchFields, matchingFields, type Watch } from "./MatchFields";
import { BARRIERS, CITY_MAX, cleanCity, validCity, ROUNDUP_CONSENT, ROUNDUP_VERSION, TASK_SOURCE, UPDATE_BUTTON, UPDATE_CONSENT, UPDATE_PRIVACY, UPDATE_VERSION, MATCH_BUTTON, MATCH_INVITE, matchPromise,
  type Barrier, type Criterion, type TaskMatch, type ReviewedTask, type UpdateRequest, type UpdateTask } from "@/lib/taskUpdates";

async function api(action: "request" | "verify" | "stop" | "match" | "details", body: object) {
  return fetch(`/api/task-updates/${action}`, {
    method: "POST", referrerPolicy: "no-referrer", cache: "no-store",
    headers: { ...await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true })),
      ...(action === "request" || action === "verify" ? measurementHeaders() : {}) },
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

export function TaskUpdates({ task, route, compact, watch, invitation, close, initialState = "", initialCity, suggested }: {
  invitation?: { match: string; benefit?: string; clause?: string };
  route?: "example_signup" | "result_signup" | "direct_signup"; watch?: Watch; compact?: boolean; task: UpdateTask; suggested?: Criterion; close?: () => void; initialState?: string; initialCity?: string;
}) {
  const [editToken, setEditToken] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [verifyAgain, setVerifyAgain] = useState(false);
  const long = task.task.length > 240;
  const [edited, setEdited] = useState<{ original: string; text: string }>();
  const brief = edited?.original === task.task ? edited.text : task.task;
  const [opened, setEditing] = useState(false);
  const editing = opened || compact || long || !brief;
  const source = task.source === "accepted" && brief.trim() !== task.task ? "edited" : task.source;
  const [selectedArea, setArea] = useState<string>();
  // A late review may suggest a city, but must never undo a correction or an explicit clear.
  const [cityEdit, setCity] = useState<string>();
  // The reviewed state belongs to the original job. Never infer a new one from
  // an email address or send edits to the provider from this private form.
  const knownState = brief === task.task ? initialState : "";
  const area = selectedArea ?? knownState;
  const city = cityEdit ?? (area && area === knownState ? initialCity : undefined) ?? "";
  const maximum = suggested?.barrier === "price" ? suggested.maximum : undefined;
  const priceKey = JSON.stringify(maximum);
  const [editPrice, setPrice] = useState<{ key?: string; value: string; unit: string }>();
  const price = editPrice && editPrice.key === priceKey ? editPrice : {
    key: priceKey, value: String(maximum?.value ?? ""), unit: maximum?.unit ?? "usd_robot_hour",
  };
  const [selected, choose] = useState<Barrier | "">();
  const barrier = selected ?? suggested?.barrier ?? "";
  const suggestedStep = brief === task.task && suggested?.barrier === "step" ? suggested.step : undefined;
  const [editStep, setStep] = useState<{ original?: string; text: string }>();
  const step = editStep && editStep.original === suggestedStep ? editStep.text : suggestedStep ?? "";
  const suggestedPace = suggested?.barrier === "pace" || suggested?.barrier === "price" ? suggested.minimum?.value : undefined;
  const [changed, setChanged] = useState<{ original?: number; text: string }>();
  const pace = barrier === "pace" || barrier === "price" ? changed && changed.original === suggestedPace ? changed.text : String(suggestedPace ?? "") : "";
  const [pending, setPending] = useState<UpdateRequest | null>(null);
  // The server sends one code a minute for a task, and a code fits only the answers it was asked for with.
  // It cannot say so (its receipt is the same for everyone), so the page remembers what it last asked.
  const coded = useRef(new Map<string, { at: number; answers: string }>());
  const shownTask = pending?.task ?? brief;
  const [omit, setOmit] = useState(false);
  const requirements = !omit && brief === task.task ? task.requirements : undefined;
  // A late AI review cannot replace a request already submitted for verification.
  // Keep its exact snapshot until the customer edits their words or starts over.
  const revision = JSON.stringify([task.task, task.context]);
  const emailStarted = useRef(false);
  const codeStarted = useRef(false);
  const current = useRef(revision);
  current.current = revision;
  useEffect(() => {
    setPending(null);
    setCity(undefined);
    setError("");
    setDone(false);
    setVerifyAgain(false);
    setEditToken(undefined);
    setSaved(false);
  }, [revision]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [ad, setAd] = useState<string>();
  useEffect(() => {
    if (!pending || done) { setAd(undefined); return; }
    const refresh = () => setAd(reviewAd());
    refresh();
    window.addEventListener(CHOICES_CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHOICES_CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [pending, done]);
  const heading = useRef<HTMLHeadingElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) notice.current?.focus(); }, [error]);
  useMeasuredView(emailField, "signup_shown", !pending && !done);
  const retrying = useRef(false);
  const codeField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (done) heading.current?.focus();
    else if (pending) codeField.current?.focus();
    else if (close) emailField.current?.focus();
  }, [pending, done]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (done && !editToken)) return;
    setError("");
    const fields = new FormData(event.currentTarget);
    const jobCity = cleanCity(String(fields.get("city") ?? ""));
    if (jobCity && !validCity(jobCity)) {
      measure("validation_failed");
      return setError("Enter just the city name, or leave it blank.");
    }
    setBusy(true);
    setSaved(false);
    try {
      if (done && watch) {
        const response = await api("details", { token: editToken, city: jobCity || null, ...matchingFields(fields, watch, suggested) });
        if (revision !== current.current) return;
        if (response.ok) {
          setSaved(true);
          setVerifyAgain(false);
        } else if (response.status === 409) {
          setVerifyAgain(true);
          setError("Your changes aren’t saved. Verify your email again to update this request.");
        } else if (response.status === 400) {
          setError("Check your entries. Keep contact and pay details out of written answers.");
        } else throw new UpdateFailure(response.status);
        return;
      }
      if (pending) {
        const credit = ad && fields.has("reviewPermission") && reviewAd() === ad;
        const response = await api("verify", { request: pending, code: fields.get("code"),
          ...(credit ? { reviewPermission: REVIEW_PERMISSION } : {}) });
        if (!response.ok && response.status !== 400) throw new UpdateFailure(response.status);
        const result = await response.json();
        if (revision !== current.current) return;
        if (response.ok && result.ok) {
          measureResponse(response);
          setEditToken(result.editToken);
          setDone(true);
        }
        else {
          measure("verification_failed");
          setError("Check the code and task. If your code expired, request another.");
        }
        return;
      }
      const email = String(fields.get("email")).trim();
      const checked = checkEmail(email);
      if (!checked.ok) return setError(EMAIL_REFUSAL_SENTENCES[checked.reason]);
      if (barrier === "coverage" && !area) return setError("Choose a US state for local availability.");
      if (!brief.trim() || brief.length > JOB_DESCRIPTION_MAX_LENGTH) return setError(`Describe this task in ${JOB_DESCRIPTION_MAX_LENGTH} characters or fewer.`);
      if (hasMoney(brief) || (barrier === "step" && hasMoney(String(fields.get("answer")))))
        return setError("Leave pay out of written answers. Enter service prices in the budget fields.");
      const request: UpdateRequest = { kind: task.kind, task: brief.trim().replace(/\s+/g, " "), source,
        ...(requirements ? { requirements } : {}), ...(task.context ? { context: task.context } : {}),
        email, ...(jobCity ? { city: jobCity } : {}), ...(fields.has("roundup") ? { roundup: ROUNDUP_VERSION } : {}), ...(area ? { state: area } : {}),
        ...(watch ? matchingFields(fields, watch, suggested) : { criterion: answer(barrier, fields) }), consent: UPDATE_VERSION };
      const answers = JSON.stringify(request);
      const same = JSON.stringify([email.toLowerCase(), request.kind, request.task.toLowerCase().replace(/[.?!]+$/, "")]);
      const last = coded.current.get(same);
      const recent = last && Date.now() - last.at < 60_000;
      if (recent && last.answers !== answers)
        return setError("Your last code only fits your earlier answers. Wait a minute, then send again.");
      if (route) measure(route);
      if (last || retrying.current) measure("verification_retry");
      retrying.current = false;
      const requested = await send("request", request);
      if (revision !== current.current) return;
      if (requested && !recent) coded.current.set(same, { at: Date.now(), answers });
      if (requested) {
        setCity(jobCity);
        setPending(request);
      }
      else setError("Check your answers. Leave addresses, contact details and pay out of written answers.");
    } catch (error) {
      if (revision !== current.current) return;
      if (pending && !done) measure("verification_failed");
      const status = error instanceof UpdateFailure && error.status;
      setError(status === 503 ? "Email verification is temporarily unavailable. Please try again later."
        : status === 429 ? "Too many attempts. Wait a minute and try again."
        : status === 403 ? "Refresh this page and try again."
        : "We couldn’t confirm your request. Check your connection and try again.");
    }
    finally { setBusy(false); }
  }
  const cityField = <label>Job site city (optional)
    <input className="bare-input" name="city" value={city} onChange={e => setCity(e.target.value)}
      autoComplete="off" autoCapitalize="words" maxLength={CITY_MAX} />
  </label>;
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

  const details = <>
    <details className="dj-preferences">
      <summary>{compact ? <>Edit job details{area ? ` · ${US_STATE_NAMES[area]}` : ""}</> : <>
        {barrier === "pace" && pace ? `At least ${pace} good units an hour`
          : barrier === "price" && price.value ? `Up to $${price.value} per ${price.unit === "usd_item" ? "completed item" : "robot-hour"}`
          : barrier ? BARRIERS[barrier] : knownState && area ? "Coverage" : "Add a condition (optional)"}
        {barrier === "price" && pace && ` · At least ${pace} good units an hour`}
        {knownState && area && ` in ${area}`}
        {(barrier || (knownState && area)) && " · Edit condition or state"}
      </>}</summary>
      <div className="dj-preferences-fields">
        <label>What would make this worth another look?
          <select className="bare-select" value={barrier} onChange={e => { choose(e.target.value as Barrier | ""); setChanged(undefined); }}>
            {[["", "Optional"], ...Object.entries(BARRIERS)].map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        {barrier === "step" && <label>Which step? (optional)<input name="answer" className="bare-input" maxLength={100}
          value={step} onChange={e => setStep({ original: suggestedStep, text: e.target.value })} /></label>}
        {(barrier === "price" || barrier === "pace") && <div key={barrier}>
          <label>{barrier === "price" ? "Maximum service price in dollars" : "Minimum good units per hour"} (optional)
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
        {knownState && stateField}
      </div>
    </details>
  </>;
  const consent = <div className="dj-consent">
      <details><summary>What we save</summary>
        <p>{UPDATE_CONSENT}</p>
        {compact && <p>The monthly roundup is optional. You can stop it separately with your stop code.</p>}
        {compact && <p className="dj-saved-preview" tabIndex={0}>{[brief, task.context].filter(Boolean).join(" ")}</p>}
        <p>We save your email, task, its source, optional answers (including job site city and role) and consent. Leave names, street addresses and pay out of written answers. No job will be posted.</p>
        <p>Verifying the same task again replaces your answers. A different task gets separate updates. Anyone with a match link can see the task for seven days.</p>
        <p>We keep unverified requests for up to a day and verified ones for a year. Use your stop code to delete sooner. Lost it? Contact privacy@tryblueprint.io. We keep separate records to prevent abuse and honor unsubscribes.</p>
      </details>
    </div>

  const verifying = !!pending && !done;
  return <form className="dj-updates" aria-labelledby="updates-title" onSubmit={submit}
    onChange={() => setSaved(false)}
    onInvalid={event => {
      measure("validation_failed");
      for (let section = (event.target as HTMLElement).closest("details"); section; section = section.parentElement?.closest("details") ?? null)
        section.open = true;
    }} autoComplete="off" method="post">
    <div className={watch ? "dj-match-card" : "contents"}>
      <h3 id="updates-title" className={compact && !watch && !done && !pending ? "sr-only" : undefined} ref={heading} tabIndex={-1}>
        {done ? "Email verified" : pending ? "Check your email" : watch ? MATCH_INVITE : compact ? "Private updates" : "Email me when there’s a match"}</h3>
      {!compact && <p><strong>{jobKindLabel(pending?.kind ?? task.kind)}</strong> · {TASK_SOURCE[pending?.source ?? source]}
        {(pending || !editing) && shownTask !== jobKindLabel(pending?.kind ?? task.kind) && <><br />{shownTask}</>}</p>}
      {done && <p role="status">We’ll email you about relevant changes. {pending?.roundup && "You’re also on the monthly robotics list. "}No job was posted. Keep the stop code in your email.{watch && editToken && " You can edit matching details here for 30 minutes."}</p>}
      {verifying && pending && <>
        <p id="how-to-verify">Return to this tab and enter the latest six-digit code. Keep this page open while you check your inbox.{pending.roundup && " This also confirms the monthly roundup."} Check spam or retry after a minute. If you reload, request a new code with the same job details.</p>
        <label>Verification code<input className="bare-input" name="code" ref={codeField}
          onInput={() => {
            if (codeStarted.current) return;
            codeStarted.current = true;
            measure("verification_started");
          }} aria-describedby="how-to-verify" disabled={busy} required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" /></label>
        {ad && <label key={ad} className="dj-roundup" data-measure-ignore="">
          <input type="checkbox" name="reviewPermission" disabled={busy} />
          Allow Fullshift to link this job’s review to the ad I came from for up to 30 days. Optional. We keep the review private.
        </label>}
        <button type="submit" disabled={busy} data-measure-target="verify_email" className="dj-chip dj-chip-solid">Verify my email</button>
        <button type="button" disabled={busy} className="dj-skip" onClick={() => { retrying.current = true; setPending(null); setError(""); requestAnimationFrame(() => emailField.current?.focus()); }}>Review answers or retry</button>
      </>}
      <fieldset hidden={!!pending} disabled={!!pending || busy}>
        {!compact && taskFields}
        {(watch || invitation) && <p>{matchPromise(invitation?.match, US_STATE_NAMES[area], invitation?.benefit, invitation?.clause)}</p>}
        <div className="dj-update-address">
          <label>Email for updates
            <input ref={emailField} onInput={() => {
              if (!emailStarted.current) {
                emailStarted.current = true;
                measure("email_started");
              }
            }} className="bare-input" placeholder={watch ? "you@company.com" : undefined} type="email" name="email" autoComplete="email" required maxLength={320} />
          </label>
          {!done && cityField}
          {watch && <button type="submit" disabled={busy} data-measure-target="email_updates" className="dj-chip dj-chip-solid"><LineIcon name="mail" />{busy ? "Sending…" : MATCH_BUTTON}</button>}
        </div>
        {watch ? <p className="dj-watch-privacy">{UPDATE_PRIVACY}</p> : <>
          {compact && <label className="dj-roundup"><input type="checkbox" name="roundup" />{ROUNDUP_CONSENT}</label>}
          {!knownState && stateField}
          {details}{consent}
          <button type="submit" disabled={busy} data-measure-target="email_updates" className="dj-chip dj-chip-solid">{UPDATE_BUTTON}</button>
        </>}
      </fieldset>
      {error && !done && <p ref={notice} role="alert" tabIndex={-1} className="bare-field-error">{error}</p>}
    </div>
    {watch && (!done || editToken) && <fieldset hidden={verifying} disabled={verifying || busy}>
      <MatchFields key={revision} watch={watch} suggested={suggested} stateField={<>{done && cityField}{stateField}</>}
        consent={consent} busy={busy} verified={done} roundup={!!pending?.roundup} />
      {done && error && <p ref={notice} role="alert" tabIndex={-1} className="bare-field-error">{error}</p>}
      {done && verifyAgain && <button type="button" className="dj-skip" disabled={busy} onClick={() => {
        setPending(null);
        setDone(false);
        setEditToken(undefined);
        setVerifyAgain(false);
        setError("");
        requestAnimationFrame(() => emailField.current?.focus());
      }}>Review and verify again</button>}
      {saved && <p role="status">Your matching details are saved.</p>}
    </fieldset>}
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
