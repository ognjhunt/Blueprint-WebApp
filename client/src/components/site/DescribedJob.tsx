/**
 * A job posted by describing it (owner, 2026-11-29: "NOT lots of text hard to follow - more visuals/icons"; spec 12).
 *
 * - `StartProgress`: the slim three-dot line on the start form and after it: Describe, A few taps, Live.
 * - `QuickTaps`: the quick questions as one focused step, straight after posting: one question per screen, large
 *   chips with an icon where one fits, one short line saying why companies ask it, a progress bar that never moves
 *   back, "Not sure", and "Skip for now" to leave at any time. They adapt to the job (owner, 2026-11-30): when the site
 *   wants it first (no model needed), then the questions the job's brief chose from the description (two to five, a
 *   follow-up only after the choice that asks it), then the three decision questions (`adaptiveTapSequence`). While the
 *   brief is still being written the first question hides its few seconds; past it, "Choosing questions for your job…"
 *   for at most about three seconds, then today's questions for the job's kind for that visit (the job page asks the
 *   brief's once it lands). With no brief coming (switched off, a limit, no model), today's questions at once: at most
 *   eight, the kind's own (chosen from the sentence, in `siteAskOrder`) and the three, each numbered by its place in the
 *   job page's own list (`describedJobQuestions`). It saves each tap through the same route as the job page's questions
 *   (`/api/job-facts`).
 * - `PostedState`: the one clear state at the end of the taps, with a tick.
 * - `DescribedJobStatus`: the status, one chip and one line, with the one press the site may owe (the emailed link, a
 *   reworded sentence, or the v7 agreement for a job started under an older statement). On the job page it sits in the
 *   job's header card (`JobHeader`), the one place for where the job stands.
 * - `AddVideoCard`: "Add a video", with a camera icon, and how many companies asked to see it.
 *
 * Every word is the site's own page's (`client/src/lib/videoAsk.ts` and below); nothing says a video is required.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  BadgeCheck, Box, Calendar, Camera, CircleCheck, CircleHelp, Clock, DoorOpen, Gauge, Layers, LoaderCircle, Mail, MapPin, Move, PenLine,
  Ruler, Scale, Shuffle, Timer, UserCheck, Users, Search, Repeat, Package, type LucideIcon,
} from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import { busyButton, useFocusAfterPress } from "@/lib/keepFocus";
import {
  JOB_FACT_CHOICES, JOB_FACT_NUMBERS, KG_PER_LB, NOT_SURE_LABEL, isJobFactCode, jobFactKeysFor, sanitizeJobFacts,
  siteAskOrder, withDecisionJobFactKeys, type JobFactKey, type JobFacts as JobFactsValue, type JobReading,
} from "@/lib/jobFacts";
import { sanitizeSiteJobBrief, type SiteJobBrief } from "@/lib/jobBrief";
import { BRIEF_WAIT_MS, adaptiveTapSequence, catalogTapQuestion, slotAnswersOf, tapQuestionText, type TapQuestion } from "@/lib/adaptiveTaps";
import { SITE_START_CONSENT_DESCRIBED_V7 } from "@/lib/siteStartConsent";
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION } from "@/lib/siteSubmissionAuthority";
import { ADD_VIDEO_LINE, ADD_VIDEO_TITLE, companiesAskedLine } from "@/lib/videoAsk";
import { SITE_CARD_AGREE_LINE, SITE_CARD_LINE, SITE_CARD_STATUS } from "@/lib/olderJobCard";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";
import { ProofCodeForm } from "@/components/site/ProofCode";
import { CHANGE_EMAIL_BUTTON, CHANGE_EMAIL_CANCEL, CHANGE_EMAIL_FAILED, CHANGE_EMAIL_LABEL, CHANGE_EMAIL_SAVE, SEND_AGAIN_BUTTON,
  SEND_AGAIN_FAILED, changedTo, mailSentTo, sendAgainAsked } from "@/lib/jobLinkEmail";
import { BareGrowingTextarea } from "@/components/bare/BareForm";
import { StartProgress } from "@/components/site/StartProgress";

/* ------------------------------------------------------------------------------------------------ the words */

export { START_STEPS, StartProgress } from "@/components/site/StartProgress";

export const TAPS_SKIP = "Skip for now";
export const TAPS_SAVE_FAILED = "That answer could not be saved. Try again.";
export const tapsStep = (step: number, total: number) => `${step} of ${total}`;
/** The count while the job's questions are still being chosen: honest, with no total yet. */
export const tapsQuestionNumber = (step: number) => `Question ${step}`;
/** While the job's brief is still being written, after the first question (at most about three seconds). */
export const TAPS_CHOOSING = "Choosing questions for your job…";
export const POSTED_TITLE = "Your job is posted.";
export const POSTED_LINE = "Approved companies can see it. Offers that fit show on your page.";
export const SAVED_TITLE = "Your job is saved.";
/** Rule 4 (spec 12): the one short line, beside a mail icon, until the poster opens the emailed link. */
export const MAIL_LINE = "Open the link we emailed you to put your job in front of companies.";
/**
 * In place of the mail line when the daily email limits held the first email back (stress test B-1, owner-approved
 * 2026-11-30): said plainly, once, with the new-link press beside it. No reason, no limit, no promise.
 */
export const EMAIL_HELD_LINE = "We did not email you the link that puts your job in front of companies.";
export const FRESH_LINK_BUTTON = "Email me a new link";
/** After the press: what happens, true whether or not an email goes this time (the route answers the same either way). */
export const FRESH_LINK_ASKED = "We send the link only to the email address used for this job.";
export const FRESH_LINK_FAILED = "We could not send that just now. Try again shortly.";
export const SEE_MY_JOB = "See my job";
export const STATUS_LIVE = "Live";
export const STATUS_LIVE_LINE = "Approved companies can see your job.";
/** While no approved company can see jobs (owner-approved, stress test H-23): the chip is not "Live", and the line says so. */
export const STATUS_POSTED = "Posted";
export const STATUS_NO_COMPANY_LINE = "Your job goes to companies as soon as one is approved.";
export const STATUS_CHECK_EMAIL = "Check your email";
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

/* ------------------------------------------------------------------------------------------------ the taps */

/**
 * Every question the job page asks a described job with no brief, in the site's order (`siteAskOrder`): the one list the
 * focused step and the job page's quick questions both walk and count by (J-25, stress test 2026-11-29: the taps left out
 * the question answered with a typed number and said "1 of 7" where the page said "1 of 8").
 */
export function describedJobQuestions(taskFamily: string | undefined): JobFactKey[] {
  return siteAskOrder(withDecisionJobFactKeys(jobFactKeysFor(taskFamily, null)), key => key);
}
/**
 * The questions the focused step asks with no brief: the first `TAPS_MAX` of that list, none already answered. A question
 * answered with a typed number (`JOB_FACT_NUMBERS`) is asked here with its own box, as on the job page.
 */
export function quickTapQuestions(taskFamily: string | undefined, facts: unknown): JobFactKey[] {
  const answered = sanitizeJobFacts(facts) ?? {};
  return describedJobQuestions(taskFamily).slice(0, TAPS_MAX).filter(key => !(answered as Record<string, unknown>)[key]);
}
/**
 * Whether the job page still has a question the site has not answered (a typed number included): the brief's while it
 * asks any (`adaptiveTapSequence`), else today's.
 */
export function questionsLeft(taskFamily: string | undefined, facts: unknown, brief?: SiteJobBrief | null): boolean {
  const answers = slotAnswersOf(facts);
  return adaptiveTapSequence({ taskFamily, brief, answers, reading: brief?.reading ?? null }).some(question => !answers[question.slot]);
}

/**
 * How the focused step is choosing its questions: the job's brief ("brief"); waiting for it, with the first question
 * asked meanwhile ("waiting"); today's questions, with none coming ("today"); or today's after the wait ran out, the
 * first question asked already ("fallback").
 */
type TapsMode = "brief" | "waiting" | "today" | "fallback";
/** While the brief may land, the questions are read this often, at most this many times. */
const BRIEF_READ_EVERY_MS = 700;
const BRIEF_READS_MAX = 30;

/**
 * The focused step. `onDone` when every question is answered or skipped, or when the site presses "Skip for now".
 * Nothing is lost by leaving: the job page asks what is left, in place. `brief` and `briefPending` are the status read's
 * (`jobBrief`, `jobBriefPending`); while the brief is pending the step reads the job's questions quickly
 * (`GET /api/job-facts/:token/questions`) until it lands, none can come, or the wait ends.
 */
export function QuickTaps({ token, taskFamily, facts, onDone, brief: givenBrief = null, briefPending = false, reading = null }: {
  token: string; taskFamily: string | undefined; facts: unknown; onDone: (answered: JobFactsValue | null) => void;
  brief?: SiteJobBrief | null; briefPending?: boolean; reading?: JobReading | null }) {
  const [brief, setBrief] = useState<SiteJobBrief | null>(() => givenBrief?.questions.length ? givenBrief : null);
  const [mode, setMode] = useState<TapsMode>(() => givenBrief?.questions.length ? "brief" : briefPending ? "waiting" : "today");
  const [answers, setAnswers] = useState<Record<string, string>>(() => slotAnswersOf(facts));
  // With no brief coming, today's list exactly: the first eight, those answered before this visit left out.
  const [today] = useState(() => quickTapQuestions(taskFamily, facts));
  // Each of today's questions is numbered by its place in the job page's list, out of that list (`describedJobQuestions`).
  const [all] = useState(() => describedJobQuestions(taskFamily));
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<JobFactsValue | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const done = useRef(false);
  const shownFraction = useRef(0);
  const named = reading ?? brief?.reading ?? null;

  const sequence: TapQuestion[] = mode === "today" ? today.map(catalogTapQuestion)
    : mode === "brief" ? adaptiveTapSequence({ taskFamily, brief, answers, reading: named })
    : adaptiveTapSequence({ taskFamily, brief: null, answers, reading: named, warmUp: true }).slice(0, mode === "waiting" ? 1 : TAPS_MAX);
  const current = sequence.find(question => !answers[question.slot]);
  const choosing = mode === "waiting" && !current;
  const leave = () => { done.current = true; onDone(last.current); };

  // While the brief may land: read the questions quickly until it does, none can come, or the wait ends.
  useEffect(() => {
    if (mode !== "waiting") return;
    let alive = true, reads = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      reads += 1;
      try {
        const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}/questions`, { referrerPolicy: "no-referrer" });
        const result = await response.json().catch(() => null);
        if (!alive) return;
        const landed = response.ok && result?.ok === true ? sanitizeSiteJobBrief(result.jobBrief) : null;
        if (landed?.questions.length) { setBrief(landed); setMode("brief"); return; }
        if (response.ok && result?.ok === true && result.jobBriefPending !== true) { setMode("fallback"); return; }
      } catch { /* read again until the wait ends */ }
      // A site that stays on the first question is not read for long: about twenty seconds, then the wait ends as below.
      if (alive && reads < BRIEF_READS_MAX) timer = setTimeout(read, BRIEF_READ_EVERY_MS);
      else if (alive) setMode("fallback");
    };
    void read();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [mode, token]);
  // The first question answered and the brief not in yet: at most about three seconds, then today's for this visit.
  useEffect(() => {
    if (!choosing) return;
    const timer = setTimeout(() => setMode(now => now === "waiting" ? "fallback" : now), BRIEF_WAIT_MS);
    return () => clearTimeout(timer);
  }, [choosing]);
  // Nothing left to ask: the step is done.
  useEffect(() => {
    if (current || choosing || done.current) return;
    leave();
  }, [current, choosing]);
  // Each question takes focus on its heading: a tap replaces the chips under the keyboard, and the step opens after the
  // start form has gone, so without this focus falls to the page and a screen reader hears nothing of the next question.
  useEffect(() => { heading.current?.focus(); }, [current?.slot ?? (choosing ? "choosing" : "")]);
  if (!current && !choosing) return null;

  // The count: today's by its place in the job page's list; the brief's and the fallback's by their own list, which may
  // grow by a follow-up once one is asked; none while the questions are still being chosen. The bar never moves back.
  const settled = mode !== "waiting";
  const place = mode === "today" && current ? all.indexOf(current.slot as JobFactKey) + 1
    : current ? sequence.indexOf(current) + 1 : sequence.length + 1;
  const total = mode === "today" ? all.length : mode === "waiting"
    ? adaptiveTapSequence({ taskFamily, brief: null, answers: {}, warmUp: true }).slice(0, TAPS_MAX).length : sequence.length;
  shownFraction.current = Math.max(shownFraction.current, Math.min(1, place / Math.max(total, 1)));
  const count = choosing ? TAPS_CHOOSING : settled ? tapsStep(place, total) : tapsQuestionNumber(place);

  async function choose(code: string) {
    if (saving || !current) return;
    setSaving(code); setError(null);
    try {
      // One of the brief's own questions is saved by its id, with the index of the choice tapped or "unsure", and the
      // version of the brief it was asked from.
      const body = current.kind === "custom"
        ? { custom: current.id, code: code === "unsure" ? "unsure" : Number(code), version: brief?.version } : { key: current.key, code };
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(typeof result?.error === "string" ? result.error : "");
      last.current = sanitizeJobFacts(result.jobFacts) ?? last.current;
      const stored = last.current ? slotAnswersOf(last.current) : {};
      setAnswers(now => ({ ...now, ...stored, [current.slot]: stored[current.slot] ?? code }));
    } catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : TAPS_SAVE_FAILED); }
    finally { setSaving(null); }
  }
  function submitNumber(event: FormEvent<HTMLFormElement>, key: JobFactKey) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = `${Number(form.get("value"))}${form.get("unit") === "lb" ? "lb" : ""}`;
    if (!isJobFactCode(key, code)) { setError("Enter a number, or choose Not sure."); return; }
    void choose(code);
  }
  // The bar, then the count and "Skip for now" on one row (owner, 2026-12-01: even spacing, the progress and Skip aligned).
  const progress = <>
    <div className="dj-taps-bar" role="progressbar" aria-valuemin={1} aria-valuenow={place} aria-label={count}
      {...(settled ? { "aria-valuemax": total } : {})}>
      <span style={{ width: `${Math.round(shownFraction.current * 100)}%` }} />
    </div>
    <div className="jp-taps-row">
      <p className="dj-taps-count">{choosing ? "" : count}</p>
      <button type="button" className="dj-skip" onClick={leave}>{TAPS_SKIP}</button>
    </div>
  </>;
  if (!current) return <section className="dj-taps jp-taps" aria-labelledby="dj-taps-question" aria-busy="true">
    <StartProgress step={1} />
    {progress}
    <div className="dj-taps-head" key="choosing">
      <span className="dj-taps-icon dj-taps-wait" aria-hidden="true"><LoaderCircle size={26} /></span>
      <h1 id="dj-taps-question" tabIndex={-1} ref={heading}>{TAPS_CHOOSING}</h1>
    </div>
  </section>;
  const key = current.kind === "catalog" ? current.key : null;
  const Icon = key ? QUESTION_ICONS[key] : CircleHelp;
  const numeric = key ? JOB_FACT_NUMBERS[key] : undefined;
  const choices: ReadonlyArray<{ code: string; label: string }> = current.kind === "custom"
    ? [...current.choices.map((label, index) => ({ code: String(index), label })), { code: "unsure", label: NOT_SURE_LABEL }]
    : JOB_FACT_CHOICES[current.key] as ReadonlyArray<{ code: string; label: string }>;
  return <section className="dj-taps jp-taps" aria-labelledby="dj-taps-question">
    <StartProgress step={1} />
    {progress}
    <div className="dj-taps-head" key={current.slot}>
      {Icon && <span className="dj-taps-icon" aria-hidden="true"><Icon size={26} /></span>}
      <h1 id="dj-taps-question" tabIndex={-1} ref={heading}>{tapQuestionText(current, named)}</h1>
      {current.why && <p className="dj-taps-why" id="dj-taps-why">{current.why}</p>}
    </div>
    {numeric && key && <form className="dj-taps-number" key={`${key}-number`} onSubmit={event => submitNumber(event, key)}>
      <label><span className="dj-visually-hidden">{key === "maxLoadedWeightKg" ? "Weight" : numeric.unit}</span>
        <input name="value" type="number" required min={numeric.min} step={numeric.whole ? 1 : "any"}
          max={key === "maxLoadedWeightKg" ? Math.floor(numeric.max / KG_PER_LB) : numeric.max} inputMode={numeric.whole ? "numeric" : "decimal"}
          placeholder={key === "maxLoadedWeightKg" ? "Weight" : numeric.unit} />
      </label>
      {key === "maxLoadedWeightKg" && <label><span className="dj-visually-hidden">Unit</span><select name="unit" defaultValue="lb">
        <option value="lb">lb</option><option value="kg">kg</option></select></label>}
      <button type="submit" className="dj-chip dj-chip-solid" disabled={saving !== null}>Save</button>
    </form>}
    <div className="dj-chips" role="group" aria-labelledby="dj-taps-question" aria-describedby={current.why ? "dj-taps-why" : undefined}>
      {choices.map(choice => <button key={choice.code} type="button" className={`dj-chip${choice.label === NOT_SURE_LABEL ? " dj-chip-quiet" : ""}`}
        aria-busy={saving === choice.code || undefined} onClick={() => void choose(choice.code)}>{choice.label}</button>)}
    </div>
    {error && <p className="dj-error" role="alert">{error}</p>}
  </section>;
}

/* ------------------------------------------------------------------------------------------------ states */

export type DescribedView = { posted: boolean; listed: boolean; waiting?: "proof" | "words"; agreementAvailable?: true; askers: number;
  videoReceived?: boolean;
  /** With `agreementAvailable`: the job is listed as its card only meanwhile (owner, 2026-12-02; `olderJobCard.ts`). */
  card?: true;
  /** Waiting for the emailed link, and the daily email limits held that email back (B-1). */
  emailHeld?: true;
  /** Held for a detail in its words: the parts of the site's own description that hold it, quoted (at most three). */
  heldAt?: string[];
  /**
   * Waiting for the emailed link, on the page the job was posted from: the address the link went to, in full (the site
   * typed it in this browser), with "Send it again" and "Wrong address? Change it" (S-1).
   */
  sentTo?: string };

export function sanitizeDescribedView(value: unknown): DescribedView | null {
  const raw = value as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object" || typeof raw.posted !== "boolean" || typeof raw.listed !== "boolean") return null;
  return { posted: raw.posted, listed: raw.listed, ...(raw.waiting === "proof" || raw.waiting === "words" ? { waiting: raw.waiting } : {}),
    ...(raw.agreementAvailable === true ? { agreementAvailable: true as const } : {}),
    ...(raw.agreementAvailable === true && raw.card === true ? { card: true as const } : {}),
    ...(raw.emailHeld === true ? { emailHeld: true as const } : {}),
    ...(raw.waiting === "words" && Array.isArray(raw.heldAt) && raw.heldAt.length
      ? { heldAt: raw.heldAt.filter((part): part is string => typeof part === "string" && part.length > 0 && part.length <= 320).slice(0, 3) } : {}),
    ...(raw.waiting === "proof" && typeof raw.sentTo === "string" && raw.sentTo.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.sentTo)
      ? { sentTo: raw.sentTo } : {}),
    askers: Number.isInteger(raw.askers) && (raw.askers as number) > 0 ? raw.askers as number : 0,
    videoReceived: raw.videoReceived === true };
}

/** The mail line of rule 4: one short line beside a mail icon (or, when the first email was held back, the line that says so). */
export function MailLine({ held = false }: { held?: boolean }) {
  return <p className="dj-mail"><Mail size={18} aria-hidden="true" />{held ? EMAIL_HELD_LINE : MAIL_LINE}</p>;
}

/** "Email me a new link" (`POST /:token/fresh-link`), for a job whose first email was held back. */
function FreshLinkPress({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "sending" | "asked" | "failed">("idle");
  async function ask() {
    if (state === "sending") return;
    setState("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/fresh-link`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: "{}",
      });
      setState(response.ok ? "asked" : "failed");
    } catch { setState("failed"); }
  }
  if (state === "asked") return <p className="dj-status-line" role="status">{FRESH_LINK_ASKED}</p>;
  return <>
    <button type="button" className="bare-button" disabled={state === "sending"} onClick={() => void ask()}>
      {state === "sending" ? "Sending…" : FRESH_LINK_BUTTON}</button>
    {state === "failed" && <p className="dj-error" role="alert">{FRESH_LINK_FAILED}</p>}
  </>;
}

/**
 * The address the link went to, in full, with "Send it again" and "Wrong address? Change it" (stress test S-1, owner-approved
 * 2026-11-30): only on the page the job was posted from, while its poster is unproven (the server sends `sentTo` only
 * then). Both are quiet links under the 6-digit code field (`code`), whose "Use code" is the one solid press (S2-1). Each answer is the same whether an email went or the limits held it back. With the first email held back, the
 * new-link press beside it stands in for "Send it again".
 */
export function LinkEmailControls({ token, email, held = false, onChanged, code }: { token: string; email: string; held?: boolean;
  onChanged?: () => void;
  /**
   * The 6-digit code field (owner, 2026-11-30; friction audit S2-1), right under the address and before the quiet links:
   * on the page the job was posted from, while the first email went and this browser may type its code.
   */
  code?: ReactNode }) {
  const [again, setAgain] = useState<"idle" | "sending" | "asked" | "failed">("idle");
  const [changing, setChanging] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [changed, setChanged] = useState<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (changing) field.current?.focus(); }, [changing]);
  async function sendAgain() {
    if (again === "sending") return;
    setAgain("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/link-email`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer", body: "{}",
      });
      setAgain(response.ok ? "asked" : "failed");
    } catch { setAgain("failed"); }
  }
  async function change(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const typed = draft.trim().toLowerCase();
    const checked = checkEmail(typed);
    if (!checked.ok) { setChangeError(EMAIL_REFUSAL_SENTENCES[checked.reason]); field.current?.focus(); return; }
    setSaving(true); setChangeError(null);
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/contact-email`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ email: checked.email }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok === true) {
        setChanged(checked.email); setChanging(false); setDraft(""); setAgain("idle");
        onChanged?.();
        return;
      }
      setChangeError(typeof result?.error === "string" && result.error ? result.error : CHANGE_EMAIL_FAILED);
      // A job proven meanwhile (its link opened elsewhere) is read again: the page then says it is posted.
      if (result?.code === "contact_email_proven") onChanged?.();
    } catch { setChangeError(CHANGE_EMAIL_FAILED); }
    finally { setSaving(false); }
  }
  const shown = changed ?? email;
  return <div className="dj-mail-to" data-testid="link-email">
    <p className="dj-status-line">{changed ? changedTo(changed) : mailSentTo(shown)}</p>
    {code}
    {/* A quiet link: the code is the one solid press here (S2-1). */}
    {!held && (again === "asked" ? <p className="dj-status-line" role="status">{sendAgainAsked(shown)}</p>
      : <button type="button" className="dj-skip" disabled={again === "sending"} onClick={() => void sendAgain()}>
        {again === "sending" ? "Sending…" : SEND_AGAIN_BUTTON}</button>)}
    {again === "failed" && <p className="dj-error" role="alert">{SEND_AGAIN_FAILED}</p>}
    {changing ? <form className="dj-change-email" onSubmit={change} noValidate aria-label={CHANGE_EMAIL_BUTTON}>
      <label htmlFor="dj-change-email">{CHANGE_EMAIL_LABEL}</label>
      <input id="dj-change-email" ref={field} type="email" autoComplete="email" inputMode="email" autoCapitalize="none" maxLength={320}
        value={draft} onChange={event => { setDraft(event.target.value); if (changeError) setChangeError(null); }}
        aria-invalid={changeError ? true : undefined} aria-describedby={changeError ? "dj-change-email-error" : undefined} />
      <button type="submit" className="bare-button" {...busyButton(saving)}>{saving ? "Saving…" : CHANGE_EMAIL_SAVE}</button>
      <button type="button" className="dj-skip" onClick={() => { setChanging(false); setChangeError(null); }}>{CHANGE_EMAIL_CANCEL}</button>
      {changeError && <p id="dj-change-email-error" className="dj-error" role="alert">{changeError}</p>}
    </form> : <button type="button" className="dj-skip" onClick={() => { setChanging(true); setChanged(null); }}>{CHANGE_EMAIL_BUTTON}</button>}
  </div>;
}

/**
 * The end of the taps: one clear state with a tick, then the page below. A posted job that no approved company can see
 * yet (none is approved) says so in the status line's own words, never that companies can see it.
 *
 * Saved and waiting for its poster's proof, on the page it was posted from (owner, 2026-11-30; friction audit S2-1): under
 * the address, the 6-digit code field with "Use code" the one solid press, then quiet links: "Didn't get it? Send it
 * again", "Wrong address? Change it" and "See my job". With no code to type (the first email held back, or no address
 * shown), "See my job" stays the one solid press.
 */
export function PostedState({ token, view, noCompanyCanSee, onContinue, onChanged, codeEntry = false }: { token?: string;
  view: DescribedView; noCompanyCanSee?: boolean; onContinue: () => void; onChanged?: () => void;
  /** This page can take the 6-digit code from the job's link email (the status read's `proofCodeEntry`). */
  codeEntry?: boolean }) {
  const posted = view.listed;
  const address = !posted && view.waiting === "proof" && view.sentTo && token ? view.sentTo : null;
  const code = address && token && codeEntry && view.emailHeld !== true
    ? <ProofCodeForm token={token} onProven={() => onChanged?.()} /> : null;
  // The end of the taps replaces the chip the keyboard was on: focus goes to the state's heading.
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  // The taps are done here: the line shows the last step, going live, as the one now (owner, 2026-12-01: it read "A few
  // taps" after the taps).
  return <section className="dj-posted jp-posted" aria-live="polite">
    <StartProgress step={2} />
    <span className={`dj-posted-tick${posted ? "" : " dj-posted-tick-wait"}`} aria-hidden="true">
      {posted ? <CircleCheck size={56} strokeWidth={1.75} /> : <Mail size={52} strokeWidth={1.75} />}</span>
    <h1 tabIndex={-1} ref={heading}>{posted ? POSTED_TITLE : SAVED_TITLE}</h1>
    {posted ? <p className="dj-posted-line">{noCompanyCanSee ? STATUS_NO_COMPANY_LINE : POSTED_LINE}</p> : view.waiting === "words"
      ? <><p className="dj-posted-line">{REWORD_LINE}</p>{view.heldAt?.length ? <HeldAt parts={view.heldAt} /> : null}</> : <p className="dj-posted-line">{view.emailHeld ? EMAIL_HELD_LINE : MAIL_LINE}</p>}
    {address && token ? <LinkEmailControls token={token} email={address} held={view.emailHeld === true} onChanged={onChanged}
      code={code} /> : null}
    <button type="button" className={code ? "dj-skip dj-posted-quiet" : "bare-button dj-wide"} onClick={onContinue}>{SEE_MY_JOB}</button>
  </section>;
}

/** Above the held parts of a long description: where the detail is (the describe box's probes, 2026-11-30). */
export const HELD_AT_LABEL = "We found it here:";

/** The parts of the site's own description that hold its job, quoted, so it can find them in a long description. */
function HeldAt({ parts }: { parts: string[] }) {
  return <div className="dj-held-at">
    <p className="dj-held-at-label">{HELD_AT_LABEL}</p>
    <ul>{parts.map((part, index) => <li key={index}><q>{part}</q></li>)}</ul>
  </div>;
}

/**
 * The status: one chip and one line, and the one press it may owe. On the job page it sits in the job's header card, the
 * page's one place for where the job stands; there a listed job shows its chip alone (`listedLine={false}`), since the
 * tracker under Applicants says the rest (owner, 2026-12-01: one clear place for the job's status).
 */
export function DescribedJobStatus({ token, view, noCompanyCanSee, sentence, onChanged, codeEntry = false, listedLine = true }: { token: string;
  view: DescribedView; noCompanyCanSee?: boolean; sentence?: string | null; onChanged: () => void;
  /** This page can take the 6-digit code from the job's link email (S-2): offered while the job waits for its proof. */
  codeEntry?: boolean;
  /** A listed job's line under its chip ("Approved companies can see your job."). */
  listedLine?: boolean }) {
  // A reworded sentence replaces the form with the new status: the status takes the keyboard (stress test H-22).
  const reworded = useFocusAfterPress<HTMLDivElement>(view.listed ? "listed" : view.waiting ?? "mail");
  if (view.agreementAvailable) return <DescribedAgreement token={token} onChanged={onChanged} card={view.card === true} />;
  const chip = (tone: "live" | "wait", icon: ReactNode, label: string) =>
    <span className={`dj-chip-status dj-chip-${tone}`}>{icon}{label}</span>;
  if (view.listed) return <div className="dj-status" data-testid="described-status" tabIndex={-1} ref={reworded.target}>
    {noCompanyCanSee ? chip("wait", <Clock size={15} aria-hidden="true" />, STATUS_POSTED)
      : chip("live", <span className="dj-live-dot" aria-hidden="true" />, STATUS_LIVE)}
    {listedLine && <p className="dj-status-line">{noCompanyCanSee ? STATUS_NO_COMPANY_LINE : STATUS_LIVE_LINE}</p>}
  </div>;
  if (view.waiting === "words") return <div className="dj-status" data-testid="described-status">
    {chip("wait", <PenLine size={15} aria-hidden="true" />, STATUS_REWORD)}
    <p className="dj-status-line">{REWORD_LINE}</p>
    {view.heldAt?.length ? <HeldAt parts={view.heldAt} /> : null}
    <RewordForm token={token} sentence={sentence ?? ""} onSaved={() => { reworded.arm(); onChanged(); }} />
  </div>;
  // The first email was held back: no code was sent, so none is asked for (X2-2).
  if (view.emailHeld) return <div className="dj-status" data-testid="described-status" tabIndex={-1} ref={reworded.target}>
    {chip("wait", <Mail size={15} aria-hidden="true" />, STATUS_NOT_POSTED)}
    <MailLine held />
    <FreshLinkPress token={token} />
    {view.sentTo && <LinkEmailControls token={token} email={view.sentTo} held onChanged={onChanged} />}
  </div>;
  // The code field under the address, before its quiet links (S2-1); alone where the address is not shown.
  const code = codeEntry ? <ProofCodeForm token={token} onProven={onChanged} /> : null;
  return <div className="dj-status" data-testid="described-status" tabIndex={-1} ref={reworded.target}>
    {chip("wait", <Mail size={15} aria-hidden="true" />, STATUS_CHECK_EMAIL)}
    <MailLine />
    {view.sentTo ? <LinkEmailControls token={token} email={view.sentTo} onChanged={onChanged} code={code} /> : code}
  </div>;
}

/** The settings' "Change my job description" on a job posted from its description: the same one box, saved with "Save". */
export const REWORD_SAVE_CHANGE = "Save";
export const REWORD_SAVED = "Saved.";

/**
 * The description, reworded in place (the brief's own confirm route, which keeps every other answer). It asks for
 * nothing but the description: the emailed link already says who is changing it. The held description's fix ("Reword your
 * job", "Save and post"), and "Change my job description" on any job posted from its description (owner, 2026-11-30;
 * friction audit S-4). It may be long (owner, 2026-11-30: up to 5,000 characters), so its box grows with it as the start
 * form's does.
 */
export function RewordForm({ token, sentence, onSaved, id = "dj-reword", label = STATUS_REWORD, saveLabel = REWORD_SAVE, savedLine }: {
  token: string; sentence: string; onSaved: (sentence: string) => void; id?: string; label?: string; saveLabel?: string;
  /** Said under the box once saved, while the form stays on the page. */
  savedLine?: string }) {
  const [text, setText] = useState(sentence);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true); setError(null); setSaved(false);
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/confirm`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: JSON.stringify({ confirmedBy: "site", summary: text.trim() }),
      });
      if (!response.ok) throw new Error();
      setSaved(true);
      onSaved(text.trim());
    } catch { setError(REWORD_FAILED); }
    finally { setBusy(false); }
  }
  return <form className="dj-reword" onSubmit={save} aria-label={label}>
    <label className="dj-visually-hidden" htmlFor={id}>Describe the job</label>
    <BareGrowingTextarea id={id} rows={4} maxRows={14} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH} onChange={event => { setText(event.target.value); setSaved(false); }} />
    <button type="submit" className="bare-button" disabled={!busy && !text.trim()} {...busyButton(busy)}>{busy ? "Saving…" : saveLabel}</button>
    {saved && savedLine && <p className="dj-status-line" role="status">{savedLine}</p>}
    {error && <p className="dj-error" role="alert">{error}</p>}
  </form>;
}

/**
 * A job started without a video under an older statement: v7, word for word, beside its one button. `card`: the job is
 * listed as its card only meanwhile (owner, 2026-12-02; `olderJobCard.ts`), and the lines say so.
 */
export function DescribedAgreement({ token, onChanged, card = false }: { token: string; onChanged: () => void; card?: boolean }) {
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
      // A 409: the job cannot be posted this way now (posted already, from another tab, or no longer offered this). The
      // page reads the job again rather than say it could not be posted (finding B-08, owner 2026-11-29).
      if (response.status === 409) { onChanged(); return; }
      if (!response.ok || result?.ok !== true) throw new Error();
      onChanged();
    } catch { setError(AGREE_FAILED); }
    finally { setBusy(false); }
  }
  return <div className="dj-status" data-testid="described-agreement">
    <span className="dj-chip-status dj-chip-wait"><PenLine size={15} aria-hidden="true" />{card ? SITE_CARD_STATUS : STATUS_NOT_POSTED}</span>
    <p className="dj-status-line">{card ? `${SITE_CARD_LINE} ${SITE_CARD_AGREE_LINE}` : AGREE_LINE}</p>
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
