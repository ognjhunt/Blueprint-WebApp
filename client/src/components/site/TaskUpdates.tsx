import type { EstimateReceipt, SavedAnswers } from "./useEstimateSave";
import { DestinationFields, destinationFrom } from "./DestinationFields";
import { deploymentFields, useDeploymentFields } from "./DeploymentFields";
import type { Preferences } from "@/lib/deploymentPreferences";
import { useMeasuredView } from "@/lib/useMeasuredView";
import { linkStep } from "@/lib/linkActivity";
import { REVIEW_PERMISSION } from "@/lib/paidSource";
import { CHOICES_CHANGED } from "@/lib/measurementConsent";
import { measure, measurementHeaders, reviewAd } from "@/lib/visitMetrics";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { factLabels } from "@/lib/jobAdvice";
import { hasMoney } from "@/lib/jobCheck";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { fetchRetryingCsrf } from "@/lib/csrfFetch";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { US_STATE_NAMES } from "@/lib/pilotOffers";
import { LineIcon } from "./BenchArt";
import { savedCondition } from "@/lib/matchDetails";
import { MatchFields, matchingFields, openInvalidSections, type Watch } from "./MatchFields";
import { BARRIERS, CITY_MAX, cleanCity, validCity, PROGRESS_VERSION, PROGRESS_CONSENT, ROUNDUP_CONSENT, ROUNDUP_VERSION, TASK_SOURCE, UPDATE_BUTTON, UPDATE_PRIVACY, WAITLIST_CONSENT, WAITLIST_VERSION, MATCH_BUTTON, MATCH_INVITE, SETUP_BUTTON, SETUP_INVITE, SETUP_LINE, matchPromise,
  type Barrier, type Criterion, type TaskMatch, type ReviewedTask, type UpdateRequest, type UpdateTask } from "@/lib/taskUpdates";

async function api(action: "waitlist" | "match" | "details" | "destination" | "withdraw-new", body: () => object, prepared?: Record<string, string>) {
  const headers = prepared ?? await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true }));
  const send = prepared ? fetchRetryingCsrf : fetch;
  return send(`/api/task-updates/${action}`, {
    method: "POST", keepalive: !!prepared, referrerPolicy: "no-referrer", cache: "no-store",
    headers: { ...headers, ...(action === "waitlist" ? measurementHeaders("conversion") : {}) },
    body: JSON.stringify(body()),
  });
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

type TaskUpdatesProps = {
  guided?: {
    answers: SavedAnswers;
    showDestination: boolean;
    joined: (receipt: EstimateReceipt) => void;
    paused: () => void;
    withdrawn: () => void;
    message: string;
    onBusy: (pending: boolean) => void;
  };
  emailToggle?: "example" | "offers" | "match";
  /** The answer is "yes" and shows this setup, so nothing here may say we are still looking for one. */
  setup?: string;
  preferences?: Preferences;
  setupGap?: string;
  invitation?: { match: string; benefit?: string; clause?: string };
  route?: "example_signup" | "result_signup" | "direct_signup"; watch?: Watch; compact?: boolean;
  task: UpdateTask; suggested?: Criterion; close?: () => void; initialState?: string; initialCity?: string;
};

export function TaskUpdates(props: TaskUpdatesProps) {
  const { kind, task, context } = props.task;
  // Preserve unsent inputs across text corrections. Once submitted, the
  // receipt and edit permission must stay bound to that exact request.
  const identity = JSON.stringify([kind, task, context]);
  const [binding, setBinding] = useState<{ revision: number; identity?: string }>({ revision: 0 });
  if (binding.identity && binding.identity !== identity) {
    setBinding({ revision: binding.revision + 1 });
  }
  return <WaitlistForm key={kind + binding.revision} {...props}
    bind={() => setBinding({ revision: binding.revision, identity })}
    release={() => setBinding(current => current.revision === binding.revision ? { revision: current.revision } : current)} />;
}

function WaitlistForm({ guided, setup, setupGap, emailToggle, preferences, bind, release, task, route, compact, watch, invitation, close, initialState = "", initialCity, suggested }: TaskUpdatesProps & { bind: () => void; release: () => void }) {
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
  const [omit, setOmit] = useState(false);
  const requirements = !omit && brief === task.task ? task.requirements : undefined;
  const emailStarted = useRef(false);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [pausedLease, setPausedLease] = useState("");
  const [withdrawn, setWithdrawn] = useState(false);
  const [edit, setEdit] = useState<{ token: string; watch?: Watch; suggested?: Criterion }>();
  const [saved, setSaved] = useState(false);
  // The suggestions belong to the reviewed text, never a replacement job.
  const plan = !omit && brief === task.task ? preferences : undefined;
  const formWatch = edit?.watch ?? (watch && { ...watch, preferences: plan });
  const { interest, details: planning, pending } = useDeploymentFields(formWatch?.preferences ?? plan);
  const pendingDetails = pending.some(key => !compact || (key !== "nextStep" && key !== "payment"));
  const [ad, setAd] = useState<string>();
  useEffect(() => {
    if (done) return;
    const refresh = () => setAd(reviewAd());
    refresh();
    window.addEventListener(CHOICES_CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(CHOICES_CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [done]);
  const heading = useRef<HTMLHeadingElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) notice.current?.focus(); }, [error]);
  useMeasuredView(emailField, "waitlist_shown", !done);
  useEffect(() => {
    if (done) heading.current?.focus();
    else if (close) emailField.current?.focus();
  }, [done]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || (done && !edit)) return;
    setError("");
    setSaved(false);
    const fields = new FormData(event.currentTarget);
    const jobCity = cleanCity(guided ? guided.answers.city ?? "" : String(fields.get("city") ?? ""));
    if (jobCity && !validCity(jobCity)) {
      measure("validation_failed");
      return setError("Enter just the city name, or leave it blank.");
    }
    if (done && edit) {
      inFlight.current = true;
      setBusy(true);
      try {
        const { token, watch: matched } = edit;
        const response = setup || !matched ? await api("destination", () => ({ token, destination: destinationFrom(fields) }))
          : await api("details", () => ({ token, city: jobCity || null, ...matchingFields(fields, matched, edit.suggested) }));
        if (response.ok) {
          if (!setup) setCity(jobCity);
          setSaved(true);
        } else if (setup && (response.status === 409 || response.status === 400)) {
          setError(response.status === 400 ? "Check the phone number or email, then save again."
            : "We can’t save this here anymore. Write to hello@tryblueprint.io and we’ll add it.");
        } else if (response.status === 409) {
          setError(pausedLease ? "This editing session has ended. For help, contact privacy@tryblueprint.io."
            : "Use the private link in your welcome email to manage saved answers.");
        } else if (response.status === 400) {
          setError("Check your entries. Keep contact and pay details out of written answers.");
        } else {
          throw new Error("Unexpected matching details response");
        }
      } catch {
        setError("We couldn’t save your changes. Check your connection and try again.");
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
      return;
    }
    const email = String(fields.get("email") ?? "").trim();
    const checked = checkEmail(email);
    if (!checked.ok) return setError(EMAIL_REFUSAL_SENTENCES[checked.reason]);
    if (barrier === "coverage" && !area) return setError("Choose a US state for local availability.");
    if (!brief.trim() || brief.length > JOB_DESCRIPTION_MAX_LENGTH) return setError(`Describe this task in ${JOB_DESCRIPTION_MAX_LENGTH} characters or fewer.`);
    if (hasMoney(brief) || (barrier === "step" && hasMoney(String(fields.get("answer")))))
      return setError("Leave pay out of written answers. Enter service prices in the budget fields.");
    const answers = !guided && !watch && deploymentFields(fields);
    const request: UpdateRequest = { kind: task.kind, task: brief.trim().replace(/\s+/g, " "), source,
      ...(requirements ? { requirements } : {}), ...(task.context ? { context: task.context } : {}),
      email, ...(jobCity ? { city: jobCity } : {}), ...(fields.has("progress") ? { progress: PROGRESS_VERSION } : {}), ...(fields.has("roundup") ? { roundup: ROUNDUP_VERSION } : {}), ...(area ? { state: area } : {}),
      ...(setup ? { setup } : {}),
      // With a setup the match questions are not on the page, so their empty answers must not replace what was read from the job.
      ...(guided ? { details: guided.answers.details, criterion: guided.answers.criterion } : watch ? setup ? suggested ? { criterion: suggested } : {} : matchingFields(fields, watch, suggested) : { criterion: answer(barrier, fields), ...(answers ? { details: { preferences: answers } } : {}) }), consent: WAITLIST_VERSION };
    inFlight.current = true;
    setBusy(true);
    bind();
    guided?.onBusy(true);
    let accepted = false;
    try {
      if (route) measure(route);
      // Keep the protected write headers for same-tab saves, including a
      // synchronous keepalive dispatch when a tab is being closed.
      const prepared = guided ? await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" })) : undefined;
      const response = await api("waitlist", () => ({
        request,
        ...(ad && fields.has("reviewPermission") && reviewAd() === ad ? { reviewPermission: REVIEW_PERMISSION } : {}),
      }), prepared);
      switch (response.status) {
        case 202: {
          const receipt = await response.json();
          if (receipt?.ok !== true) throw new Error("Invalid waitlist receipt");
          if (receipt.mailPaused && typeof receipt.editToken === "string") setPausedLease(receipt.editToken);
          if ((formWatch || setup) && typeof receipt.editToken === "string" && receipt.editToken) {
            setCity(jobCity);
            setArea(area);
            setEdit({ token: receipt.editToken, watch: formWatch, suggested });
          }
          if (guided && prepared) {
            if (receipt.mailPaused) guided.paused();
            guided.joined({ token: typeof receipt.editToken === "string" ? receipt.editToken : "",
              headers: prepared, initial: JSON.stringify(guided.answers) });
          }
          accepted = true;
          linkStep("joined");
          setDone(true);
          break;
        }
        case 400:
          setError("Check your answers. Leave addresses, contact details and pay out of written answers.");
          break;
        case 403:
          setError("Refresh this page and try again.");
          break;
        case 429: {
          const code = (await response.json().catch(() => null))?.code;
          setError(code === "daily_limit" ? "We can’t take more signups today. Please try again tomorrow."
            : code === "network_limit" ? "We can’t take more signups from your network today. Please try again tomorrow."
            : "Too many attempts. Wait a minute and try again.");
          break;
        }
        case 503:
          setError("The waitlist is temporarily unavailable. Please try again later.");
          break;
        default:
          throw new Error("Unexpected waitlist response");
      }
    } catch {
      setError("We couldn’t confirm your request. Check your connection and try again.");
    } finally {
      guided?.onBusy(false);
      if (!accepted) release();
      inFlight.current = false;
      setBusy(false);
    }
  }
  const cityField = <label className="dj-city"><span>Job site </span>city (optional)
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
          {Object.entries({ ...factLabels, items: "Items", presentation: "How items arrive", acceptance: "What counts as done" }).map(([field, label]) => {
            const items = requirements[field as keyof typeof factLabels | "items" | "presentation" | "acceptance"];
            return items?.length ? <p key={field}>{label} · {items.join(" · ")}</p> : null;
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
        {!compact && interest}
        {planning}
      </div>
    </details>
  </>;
  const consent = <div className="dj-consent">
      <details><summary>What we save</summary>
        <p>{WAITLIST_CONSENT}</p>
        <p>Use a private inbox. Anyone with the edit link in your email can read and change your answers.</p>
        <p>Progress reports and the monthly roundup are optional. Use your stop code to turn either off separately.</p>
        {compact && <p className="dj-saved-preview" tabIndex={0}>{[brief, task.context].filter(Boolean).join(" ")}</p>}
        {setup && watch && (area || suggested) && <p>From your description: {[US_STATE_NAMES[area], suggested && savedCondition(suggested)].filter(Boolean).join(" · ")}</p>}
        <p>We save your email, task, its source, optional answers (including job site city and role), any equipment preferences and limits shown, and consent. Leave names, street addresses and pay out of written answers. No job will be posted.</p>
        <p>We keep your request for up to a year. To delete it sooner, use your stop code if you have one or contact privacy@tryblueprint.io. We keep separate records to prevent abuse and honor unsubscribes.</p>
      </details>
    </div>

  const reviewPermission = ad && <label key={ad} className="dj-roundup" data-measure-ignore="">
    <input type="checkbox" name="reviewPermission" />
    Allow Fullshift to link this job’s review to the ad I came from for up to 30 days. Optional. We keep the review private.
  </label>;
  const watchButton = <button type="submit" disabled={busy} data-measure-target="email_updates" className="dj-chip dj-chip-solid">
    <LineIcon name="mail" />{busy ? "Sending…" : setup ? SETUP_BUTTON : MATCH_BUTTON}
  </button>;

  async function withdraw() {
    if (busy || !pausedLease || !window.confirm("Delete this new request and its answers?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await api("withdraw-new", () => ({ token: pausedLease }));
      if (!response.ok || (await response.json()).ok !== true) throw new Error();
      setPausedLease("");
      setEdit(undefined);
      setWithdrawn(true);
      guided?.withdrawn();
    } catch {
      setError("We couldn’t delete a new request here. Contact privacy@tryblueprint.io for help.");
    } finally { setBusy(false); }
  }
  if (withdrawn) return <p role="status">Your new request was deleted.</p>;
  if (guided) {
    if (done) return <>
      {pausedLease && <p className="ge-note">Email is paused. You can delete a new request here for 30 minutes.{" "}
        <button type="button" className="bare-inline-link" disabled={busy} onClick={withdraw}>Delete this new request</button></p>}
      {setup && edit && <form hidden={!guided.showDestination} method="post" onSubmit={submit} onChange={() => setSaved(false)}>
        <details className="ro-destination"><summary>Optional site and delivery details</summary>
          <DestinationFields busy={busy} />
        </details>
        {saved && <p role="status">Site details saved.</p>}
      </form>}
      {error && <p role="alert">{error}</p>}
    </>;
    return <form className="dj-updates ge-signup" method="post" onSubmit={submit} onInvalid={() => measure("validation_failed")} aria-label={setup ? SETUP_INVITE : MATCH_INVITE}>
      <p>{guided.message}</p>
      <label>Work email
        <input ref={emailField} type="email" name="email" autoComplete="email" required maxLength={320}
          placeholder="you@company.com" disabled={busy} onInput={() => {
            if (!emailStarted.current) { emailStarted.current = true; measure("email_started"); }
          }} />
      </label>
      <label className="ge-check"><input type="checkbox" required disabled={busy} />
        <span>Save my job and optional answers privately for up to a year. Email me about {setup ? "this review" : "a match"}. Unsubscribe anytime.</span>
      </label>
      {reviewPermission}
      <button type="submit" disabled={busy} data-measure-target="email_updates" className="ge-primary">
        <LineIcon name="mail" />{busy ? "Saving…" : setup ? SETUP_BUTTON : "Notify me when it’s ready"}
      </button>
      {error && <p ref={notice} role="alert" tabIndex={-1} className="bare-field-error">{error}</p>}
      <details className="ge-privacy"><summary>What we save{!setup && " and email preferences"}</summary>
        <p>{WAITLIST_CONSENT}</p>
        <p>{brief} {task.context}</p>
        <p>We save your email, job requirements and location when you submit. Optional answers save as you go. Hourly pay stays in this browser unless you choose to share it. Use a private inbox. Anyone with your edit link can access your answers.</p>
        {!setup && <>
          <label className="ge-check"><input type="checkbox" name="progress" disabled={busy} />{PROGRESS_CONSENT}</label>
          <label className="ge-check"><input type="checkbox" name="roundup" disabled={busy} />{ROUNDUP_CONSENT}</label>
        </>}
      </details>
    </form>;
  }
  const addressForm = (
    <div className={watch ? "dj-match-card" : "dj-update-body"}>
      <h3 id="updates-title" className={compact && !watch && !done && !setup ? "sr-only" : undefined} ref={heading} tabIndex={-1}>
        {done ? setup ? "Deployment review requested" : "Thanks for your request!" : setup ? SETUP_INVITE : compact && !watch ? "Private updates" : MATCH_INVITE}
      </h3>
      {done ? <>
        {pausedLease ? <>
          <p role="status">Email is paused. You won’t get a welcome message. You can delete a new request here for 30 minutes or contact privacy@tryblueprint.io later.</p>
          <button type="button" disabled={busy} className="bare-inline-link" onClick={withdraw}>Delete this new request</button>
          {!edit && error && <p role="alert">{error}</p>}
        </> : <p role="status">{setup ? "We’ll email you about your site, the equipment and what it would cost. You haven’t placed an order." : "We’ll email you when we’ve verified a robot setup for your job."} Past unsubscribes still apply.</p>}
        {edit && !setup && <p>You can edit a new request here for 30 minutes.</p>}
      </> : <>
        {!compact && <p><strong>{jobKindLabel(task.kind)}</strong> · {TASK_SOURCE[source]}
          {!editing && brief !== jobKindLabel(task.kind) && <><br />{brief}</>}</p>}
        <fieldset disabled={busy}>
          {!compact && taskFields}
          {setup ? <p>{SETUP_LINE}</p> : setupGap ? <p>We’ll email you when a verified setup meets your requirements.</p> : (watch || invitation) && <p>{matchPromise(invitation?.match, US_STATE_NAMES[area], invitation?.benefit, invitation?.clause)}</p>}
          {watch && compact && !setup && interest}
          {pendingDetails && !(setup && watch) && <small className="dj-interest-note" data-measure-ignore="">
            We’ll save suggested details with your request. Review them under {watch ? "Add job details" : compact ? "Edit job details" : "your optional details"}.
          </small>}
          <div className="dj-update-address">
            <label>Work email
              <input ref={emailField} onInput={() => {
                if (!emailStarted.current) {
                  emailStarted.current = true;
                  measure("email_started");
                }
              }} className="bare-input" placeholder="you@company.com" type="email" name="email" autoComplete="email" required maxLength={320} />
            </label>
            {cityField}
            {watch && !reviewPermission && watchButton}
          </div>
          {!setup && <label className="dj-roundup" data-measure-ignore=""><input type="checkbox" name="progress" />{PROGRESS_CONSENT}</label>}
          {reviewPermission}
          {watch ? <>
            {reviewPermission && watchButton}
            <p className="dj-watch-privacy">Use a private inbox for your updates. {UPDATE_PRIVACY}</p>
          </> : <>
            <label className="dj-roundup"><input type="checkbox" name="roundup" />{ROUNDUP_CONSENT}</label>
            {!knownState && stateField}
            {details}{consent}
            <button type="submit" disabled={busy} data-measure-target="email_updates" className="dj-chip dj-chip-solid">{busy ? "Sending…" : setup ? SETUP_BUTTON : UPDATE_BUTTON}</button>
            <p>Use a private inbox for your updates. {UPDATE_PRIVACY}</p>
          </>}
        </fieldset>
        {error && <p ref={notice} role="alert" tabIndex={-1} className="bare-field-error">{error}</p>}
      </>}
    </div>
  );
  return <form className={emailToggle ? "dj-updates dj-result-signup" : "dj-updates"} aria-labelledby="updates-title"
    onSubmit={submit} onChange={() => setSaved(false)}
    onInvalid={event => {
      measure("validation_failed");
      openInvalidSections(event);
    }} autoComplete="off" method="post">
    {compact && !watch && !done && !setup && <fieldset disabled={busy}>
      {interest}
      <small className="dj-interest-note">Saved privately only if you request email updates.</small>
    </fieldset>}
    {/* Keep the address and consent controls mounted through edits and retries. */}
    <details className={emailToggle ? "dj-result-updates" : "dj-inline-updates"} open={!emailToggle || undefined} onToggle={event => {
      if (emailToggle && event.currentTarget.open && !done) {
        measure("signup_opened");
        emailField.current?.focus();
      }
    }}>
      <summary hidden={!emailToggle} className={emailToggle && (emailToggle === "match" ? "dj-result-button" : "dj-result-secondary")}>
        <LineIcon name="mail" /><span>{emailToggle === "offers" ? "Email me about new matches" : "Email me when there’s a match"}</span>
        <span className="dj-expanded-label">Email updates</span>
      </summary>
      {addressForm}
    </details>
    {/* The match questions are for a job still waiting for a robot. With a setup, the question left is where it would go. */}
    {setup && watch && !done ? <fieldset disabled={busy}>{consent}</fieldset> : (formWatch || (setup && done)) && (!done || edit) && <fieldset disabled={busy}>
      {setup && done ? <details className="ro-destination">
        <summary>Optional site and delivery details</summary>
        <DestinationFields busy={busy} />
      </details> : !formWatch ? <DestinationFields busy={busy} />
        : <MatchFields watch={formWatch} suggested={edit ? edit.suggested : suggested} stateField={<>{done && cityField}{stateField}</>}
          consent={consent} busy={busy} editing={done} planning={<>{(!compact || done) && interest}{planning}</>} />}
      {done && error && <p ref={notice} role="alert" tabIndex={-1} className="bare-field-error">{error}</p>}
      {saved && <p role="status">{setup ? "Saved. You can change this here until 30 minutes after you asked." : "Your job details are saved."}</p>}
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
    void api("match", () => ({ token })).then(async response => {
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
