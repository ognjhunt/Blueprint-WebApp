/**
 * A job posted by describing it (owner, 2026-11-29: "NOT lots of text hard to follow - more visuals/icons"; spec 12).
 *
 * - `StartProgress`: the slim three-dot line on the start form and after it: Describe, A few taps, Live.
 * - `QuickTaps`: the quick questions as one focused step, straight after posting: one question per screen, large
 *   chips with an icon where one fits, a progress bar, "Not sure", and "Skip for now" to leave at any time. At most
 *   eight: the kind's own (chosen from the sentence, in `siteAskOrder`) and the three decision questions. It saves each
 *   tap through the same route as the job page's questions (`/api/job-facts`).
 * - `PostedState`: the one clear state at the end of the taps, with a tick.
 * - `DescribedJobStatus`: the status, one chip and one line, with the one press the site may owe (the emailed link, a
 *   reworded sentence, or the v7 agreement for a job started under an older statement).
 * - `AddVideoCard`: "Add a video", with a camera icon, and how many companies asked to see it.
 *
 * Every word is the site's own page's (`client/src/lib/videoAsk.ts` and below); nothing says a video is required.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  BadgeCheck, Box, Calendar, Camera, Check, CircleCheck, Clock, DoorOpen, Gauge, Layers, Mail, MapPin, Move, PenLine, Ruler,
  Scale, Shuffle, Timer, UserCheck, Users, Search, Repeat, Package, type LucideIcon,
} from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import {
  JOB_FACT_CHOICES, JOB_FACT_NUMBERS, JOB_FACT_QUESTIONS, KG_PER_LB, NOT_SURE_LABEL, isJobFactCode, jobFactKeysFor, sanitizeJobFacts,
  siteAskOrder, withDecisionJobFactKeys, type JobFactKey, type JobFacts as JobFactsValue,
} from "@/lib/jobFacts";
import { SITE_START_CONSENT_DESCRIBED_V7 } from "@/lib/siteStartConsent";
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION } from "@/lib/siteSubmissionAuthority";
import { ADD_VIDEO_LINE, ADD_VIDEO_TITLE, companiesAskedLine } from "@/lib/videoAsk";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { linkEmailTryAgain } from "@/lib/siteJobs";

/* ------------------------------------------------------------------------------------------------ the words */

export const START_STEPS = ["Describe", "A few taps", "Live"] as const;
export const TAPS_SKIP = "Skip for now";
export const TAPS_SAVE_FAILED = "That answer could not be saved. Try again.";
export const tapsStep = (step: number, total: number) => `${step} of ${total}`;
export const POSTED_TITLE = "Your job is posted.";
export const POSTED_LINE = "Approved companies can see it. Offers that fit show on your page.";
export const SAVED_TITLE = "Your job is saved.";
/** Rule 4 (spec 12): the one short line, beside a mail icon, until the poster opens the emailed link. */
export const MAIL_LINE = "Open the link we emailed you to put your job in front of companies.";
export const SEE_MY_JOB = "See my job";
export const STATUS_LIVE = "Live";
export const STATUS_LIVE_LINE = "Approved companies can see your job.";
export const STATUS_NO_COMPANY_LINE = "No approved company can see jobs yet. Your job shows here when one can.";
export const STATUS_CHECK_EMAIL = "Check your email";
/**
 * Owner decision 7 (2026-11-29): the job's link was not emailed (a daily email limit held it back), said plainly, with one
 * press to send it; the press answers whether it was sent or when to try again (`linkEmailTryAgain`).
 */
export const STATUS_LINK_NOT_SENT = "Link not emailed yet";
export const LINK_HELD_LINE = "We could not email you the link to your job yet.";
export const EMAIL_MY_LINK = "Email me my link";
export const LINK_SENT_LINE = "We emailed your link. Open it to put your job in front of companies.";
export const LINK_SEND_FAILED = "We could not send that just now. Try again shortly.";
export const linkTryAgain = linkEmailTryAgain;
export const STATUS_REWORD = "Reword your job";
export const REWORD_LINE = "Take out phone numbers, emails, links, street addresses and map coordinates. Then companies can see it.";
export const REWORD_SAVE = "Save and post";
export const REWORD_FAILED = "Your job could not be saved. Try again.";
export const STATUS_NOT_POSTED = "Not posted yet";
export const AGREE_LINE = "Post it to approved companies with one press.";
export const AGREE_BUTTON = "Post my job";
export const AGREE_FAILED = "Your job could not be posted just now. Try again.";

/** The most questions the focused step asks (spec 12: six to eight taps). */
export const TAPS_MAX = 8;

/** An icon for each question, where one fits; decoration only, the question says it in words. */
const QUESTION_ICONS: Partial<Record<JobFactKey, LucideIcon>> = {
  weight: Scale, maxLoadedWeightKg: Scale, size: Ruler, perHour: Gauge, peakPerMinute: Gauge, hours: Clock, timing: Calendar,
  palletPattern: Layers, incomingLoads: Layers, pickupHandoff: Move, packPresentation: Package, itemsPerCase: Box,
  machineAccess: DoorOpen, machineCycleSeconds: Timer, inspectionTarget: Search, route: MapPin, routeObstacles: DoorOpen,
  variation: Shuffle, areaChange: Repeat, funding: BadgeCheck, deciderRole: UserCheck, peopleOnJob: Users,
};

/* ------------------------------------------------------------------------------------------------ progress */

/** The slim three-dot line: done steps ticked, the current one filled. */
export function StartProgress({ step }: { step: 0 | 1 | 2 }) {
  return <ol className="dj-progress" aria-label={`Step ${step + 1} of ${START_STEPS.length}`}>
    {START_STEPS.map((label, index) => <li key={label} className={index < step ? "dj-progress-done" : index === step ? "dj-progress-now" : ""}
      aria-current={index === step ? "step" : undefined}>
      <span className="dj-progress-dot" aria-hidden="true">{index < step ? <Check size={12} strokeWidth={3} /> : null}</span>
      <span className="dj-progress-label">{label}</span>
    </li>)}
  </ol>;
}

/* ------------------------------------------------------------------------------------------------ the taps */

/**
 * The questions the focused step asks, in the site's order, at most `TAPS_MAX`, none already answered. Taps only: a
 * question answered with a typed number (`JOB_FACT_NUMBERS`) stays with the job page's questions, where it is asked in place.
 */
export function quickTapQuestions(taskFamily: string | undefined, facts: unknown): JobFactKey[] {
  const answered = sanitizeJobFacts(facts) ?? {};
  const all = siteAskOrder(withDecisionJobFactKeys(jobFactKeysFor(taskFamily, null)), key => key).filter(key => !JOB_FACT_NUMBERS[key]);
  return all.slice(0, TAPS_MAX).filter(key => !(answered as Record<string, unknown>)[key]);
}
/** Whether the job page still has a question the site has not answered (a typed number included). */
export function questionsLeft(taskFamily: string | undefined, facts: unknown): boolean {
  const answered = sanitizeJobFacts(facts) ?? {};
  return withDecisionJobFactKeys(jobFactKeysFor(taskFamily, null)).some(key => !(answered as Record<string, unknown>)[key]);
}

/**
 * The focused step. `onDone` when every question is answered or skipped, or when the site presses "Skip for now".
 * Nothing is lost by leaving: the job page asks what is left, in place.
 */
export function QuickTaps({ token, taskFamily, facts, onDone }: { token: string; taskFamily: string | undefined; facts: unknown;
  onDone: (answered: JobFactsValue | null) => void }) {
  const [questions] = useState(() => quickTapQuestions(taskFamily, facts));
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<JobFactsValue | null>(null);
  // The next question replaces the answered one, with the chip pressed: focus moves to it, so the keyboard and a screen
  // reader stay on the step (stress test, 2026-11-29: focus fell to the page's start after every tap).
  const heading = useRef<HTMLHeadingElement | null>(null);
  const shown = useRef(index);
  useEffect(() => { if (shown.current !== index) { shown.current = index; heading.current?.focus(); } }, [index]);
  const key = questions[index];
  const total = questions.length;
  // Nothing left to ask: the step is done as soon as it opens.
  useEffect(() => { if (!total) onDone(null); }, [total]);
  if (!key) return null;
  const next = () => { setError(null); if (index + 1 >= total) onDone(last.current); else setIndex(index + 1); };
  async function choose(code: string) {
    if (saving) return;
    setSaving(code); setError(null);
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ key, code }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error();
      last.current = sanitizeJobFacts(result.jobFacts) ?? last.current;
      next();
    } catch { setError(TAPS_SAVE_FAILED); }
    finally { setSaving(null); }
  }
  function submitNumber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = `${Number(form.get("value"))}${form.get("unit") === "lb" ? "lb" : ""}`;
    if (!isJobFactCode(key, code)) { setError("Enter a number, or choose Not sure."); return; }
    void choose(code);
  }
  const Icon = QUESTION_ICONS[key];
  const numeric = JOB_FACT_NUMBERS[key];
  const choices = JOB_FACT_CHOICES[key] as ReadonlyArray<{ code: string; label: string }>;
  return <section className="dj-taps" aria-labelledby="dj-taps-question">
    <StartProgress step={1} />
    <div className="dj-taps-bar" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1}
      aria-label={tapsStep(index + 1, total)}>
      <span style={{ width: `${Math.round(((index + 1) / total) * 100)}%` }} />
    </div>
    <p className="dj-taps-count">{tapsStep(index + 1, total)}</p>
    <div className="dj-taps-head" key={key}>
      {Icon && <span className="dj-taps-icon" aria-hidden="true"><Icon size={28} /></span>}
      <h1 id="dj-taps-question" ref={heading} tabIndex={-1}>{JOB_FACT_QUESTIONS[key]}</h1>
    </div>
    {numeric && <form className="dj-taps-number" onSubmit={submitNumber}>
      <label><span className="dj-visually-hidden">{key === "maxLoadedWeightKg" ? "Weight" : numeric.unit}</span>
        <input name="value" type="number" required min={numeric.min} step={numeric.whole ? 1 : "any"}
          max={key === "maxLoadedWeightKg" ? Math.floor(numeric.max / KG_PER_LB) : numeric.max} inputMode={numeric.whole ? "numeric" : "decimal"}
          placeholder={key === "maxLoadedWeightKg" ? "Weight" : numeric.unit} />
      </label>
      {key === "maxLoadedWeightKg" && <label><span className="dj-visually-hidden">Unit</span><select name="unit" defaultValue="lb">
        <option value="lb">lb</option><option value="kg">kg</option></select></label>}
      <button type="submit" className="dj-chip dj-chip-solid" disabled={saving !== null}>Save</button>
    </form>}
    <div className="dj-chips" role="group" aria-labelledby="dj-taps-question">
      {choices.map(choice => <button key={choice.code} type="button" className={`dj-chip${choice.label === NOT_SURE_LABEL ? " dj-chip-quiet" : ""}`}
        aria-busy={saving === choice.code || undefined} onClick={() => void choose(choice.code)}>{choice.label}</button>)}
    </div>
    {error && <p className="dj-error" role="alert">{error}</p>}
    <button type="button" className="dj-skip" onClick={() => onDone(last.current)}>{TAPS_SKIP}</button>
  </section>;
}

/* ------------------------------------------------------------------------------------------------ states */

export type DescribedView = { posted: boolean; listed: boolean; waiting?: "proof" | "words"; agreementAvailable?: true; askers: number;
  videoReceived?: boolean; linkEmailHeld?: true };

export function sanitizeDescribedView(value: unknown): DescribedView | null {
  const raw = value as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object" || typeof raw.posted !== "boolean" || typeof raw.listed !== "boolean") return null;
  return { posted: raw.posted, listed: raw.listed, ...(raw.waiting === "proof" || raw.waiting === "words" ? { waiting: raw.waiting } : {}),
    ...(raw.agreementAvailable === true ? { agreementAvailable: true as const } : {}),
    ...(raw.linkEmailHeld === true && raw.waiting === "proof" ? { linkEmailHeld: true as const } : {}),
    askers: Number.isInteger(raw.askers) && (raw.askers as number) > 0 ? raw.askers as number : 0,
    videoReceived: raw.videoReceived === true };
}

/** "Email me my link" (owner decision 7): sends the job's link through the fresh-link route, within the daily limit. */
export function EmailMyLink({ token, onSent }: { token: string; onSent?: () => void }) {
  const [state, setState] = useState<{ kind: "idle" | "sending" | "sent" } | { kind: "refused"; line: string }>({ kind: "idle" });
  async function press() {
    if (state.kind === "sending") return;
    setState({ kind: "sending" });
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/fresh-link`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: "{}", referrerPolicy: "no-referrer" });
      const result = await response.json().catch(() => null);
      if (response.ok) { setState({ kind: "sent" }); onSent?.(); return; }
      setState({ kind: "refused", line: response.status === 429 && Number(result?.retryAfterSeconds) > 0
        ? linkTryAgain(Number(result.retryAfterSeconds)) : LINK_SEND_FAILED });
    } catch { setState({ kind: "refused", line: LINK_SEND_FAILED }); }
  }
  if (state.kind === "sent") return <p className="dj-status-line" role="status">{LINK_SENT_LINE}</p>;
  return <div className="dj-email-link">
    <button type="button" className="bare-button dj-wide" disabled={state.kind === "sending"} onClick={() => void press()}>
      {state.kind === "sending" ? "Sending…" : EMAIL_MY_LINK}</button>
    {state.kind === "refused" && <p className="dj-error" role="alert">{state.line}</p>}
  </div>;
}

/** The mail line of rule 4: one short line beside a mail icon. */
export function MailLine() {
  return <p className="dj-mail"><Mail size={18} aria-hidden="true" />{MAIL_LINE}</p>;
}

/**
 * The end of the taps: one clear state with a tick, then the page below. Posted, it says what the status below says: no
 * approved company can see jobs yet, while none can (`noCompanyCanSee`, the automatic send's own rule).
 */
export function PostedState({ token, view, noCompanyCanSee, onContinue }: { token?: string; view: DescribedView; noCompanyCanSee?: boolean;
  onContinue: () => void }) {
  const posted = view.listed;
  // It replaces the taps and the button that ended them: focus moves to its heading (stress test, 2026-11-29).
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="dj-posted" aria-live="polite">
    <StartProgress step={posted ? 2 : 1} />
    <span className={`dj-posted-tick${posted ? "" : " dj-posted-tick-wait"}`} aria-hidden="true">
      {posted ? <CircleCheck size={56} strokeWidth={1.75} /> : <Mail size={52} strokeWidth={1.75} />}</span>
    <h1 ref={heading} tabIndex={-1}>{posted ? POSTED_TITLE : SAVED_TITLE}</h1>
    {posted ? <p className="dj-posted-line">{noCompanyCanSee ? STATUS_NO_COMPANY_LINE : POSTED_LINE}</p> : view.waiting === "words"
      ? <p className="dj-posted-line">{REWORD_LINE}</p> : view.linkEmailHeld && token
        ? <><p className="dj-posted-line">{LINK_HELD_LINE}</p><EmailMyLink token={token} /></> : <p className="dj-posted-line">{MAIL_LINE}</p>}
    <button type="button" className="bare-button dj-wide" onClick={onContinue}>{SEE_MY_JOB}</button>
  </section>;
}

/** The status: one chip and one line, and the one press it may owe. */
export function DescribedJobStatus({ token, view, noCompanyCanSee, sentence, onChanged }: { token: string; view: DescribedView;
  noCompanyCanSee?: boolean; sentence?: string | null; onChanged: () => void }) {
  if (view.agreementAvailable) return <DescribedAgreement token={token} onChanged={onChanged} />;
  const chip = (tone: "live" | "wait", icon: ReactNode, label: string) =>
    <span className={`dj-chip-status dj-chip-${tone}`}>{icon}{label}</span>;
  if (view.listed) return <div className="dj-status" data-testid="described-status">
    {chip("live", <span className="dj-live-dot" aria-hidden="true" />, STATUS_LIVE)}
    <p className="dj-status-line">{noCompanyCanSee ? STATUS_NO_COMPANY_LINE : STATUS_LIVE_LINE}</p>
  </div>;
  if (view.waiting === "words") return <div className="dj-status" data-testid="described-status">
    {chip("wait", <PenLine size={15} aria-hidden="true" />, STATUS_REWORD)}
    <p className="dj-status-line">{REWORD_LINE}</p>
    <RewordForm token={token} sentence={sentence ?? ""} onSaved={onChanged} />
  </div>;
  if (view.linkEmailHeld) return <div className="dj-status" data-testid="described-status">
    {chip("wait", <Mail size={15} aria-hidden="true" />, STATUS_LINK_NOT_SENT)}
    <p className="dj-status-line">{LINK_HELD_LINE}</p>
    <EmailMyLink token={token} onSent={onChanged} />
  </div>;
  return <div className="dj-status" data-testid="described-status">
    {chip("wait", <Mail size={15} aria-hidden="true" />, STATUS_CHECK_EMAIL)}
    <MailLine />
  </div>;
}

/** The sentence, reworded in place (the brief's own confirm route, which keeps every other answer). */
function RewordForm({ token, sentence, onSaved }: { token: string; sentence: string; onSaved: () => void }) {
  const [text, setText] = useState(sentence);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/confirm`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: JSON.stringify({ confirmedBy: "site", summary: text.trim() }),
      });
      if (!response.ok) throw new Error();
      onSaved();
    } catch { setError(REWORD_FAILED); }
    finally { setBusy(false); }
  }
  return <form className="dj-reword" onSubmit={save} aria-label={STATUS_REWORD}>
    <label className="dj-visually-hidden" htmlFor="dj-reword">The job in one sentence</label>
    <textarea id="dj-reword" rows={2} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH} onChange={event => setText(event.target.value)} />
    <button type="submit" className="bare-button" disabled={busy || !text.trim()}>{busy ? "Saving…" : REWORD_SAVE}</button>
    {error && <p className="dj-error" role="alert">{error}</p>}
  </form>;
}

/** A job started without a video under an older statement: v7, word for word, beside its one button. */
export function DescribedAgreement({ token, onChanged }: { token: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function agree() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/description-consent`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: JSON.stringify({ statementVersion: DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error();
      onChanged();
    } catch { setError(AGREE_FAILED); }
    finally { setBusy(false); }
  }
  return <div className="dj-status" data-testid="described-agreement">
    <span className="dj-chip-status dj-chip-wait"><PenLine size={15} aria-hidden="true" />{STATUS_NOT_POSTED}</span>
    <p className="dj-status-line">{AGREE_LINE}</p>
    <button type="button" className="bare-button dj-wide" disabled={busy} onClick={() => void agree()}>{busy ? "Posting…" : AGREE_BUTTON}</button>
    <p className="bare-helper" data-consent-line>{SITE_START_CONSENT_DESCRIBED_V7}</p>
    {error && <p className="dj-error" role="alert">{error}</p>}
  </div>;
}

/** "Add a video": the camera icon, one line, how many companies asked, and the button that opens the filming step. */
export function AddVideoCard({ askers, onAdd }: { askers: number; onAdd: () => void }) {
  return <section className="dj-video-card" aria-labelledby="dj-video-title" data-testid="add-video-card">
    <span className="dj-video-icon" aria-hidden="true"><Camera size={26} /></span>
    <div className="dj-video-body">
      <h2 id="dj-video-title">{ADD_VIDEO_TITLE}</h2>
      <p>{ADD_VIDEO_LINE}</p>
      {askers > 0 && <p className="dj-video-asked"><Users size={15} aria-hidden="true" />{companiesAskedLine(askers)}</p>}
    </div>
    <button type="button" className="dj-video-button" onClick={onAdd}><Camera size={18} aria-hidden="true" />{ADD_VIDEO_TITLE}</button>
  </section>;
}
