/**
 * A job posted by describing it (owner, 2026-11-29: "NOT lots of text hard to follow - more visuals/icons"; spec 12).
 *
 * - `StartProgress`: the slim three-dot line on the start form and after it: Describe, A few taps, Live.
 * - `QuickTaps`: the quick questions as one focused step, straight after posting (owner, 2026-12-02: "remove friction"):
 *   at most three, one per screen, large chips with an icon where one fits, one short line saying why companies ask it,
 *   a progress bar that never moves back, "Not sure", and "Skip for now" to leave at any time. Only the facts
 *   deployment-offer matching reads that are still unknown, in the order that most often rules an offer in or out
 *   (`postingTapKeys` in `adaptiveTaps.ts`); after them ONE screen with the business questions still unanswered (when,
 *   approved, the site's part in the decision, people on a job; owner, 2026-12-07; `postingBusinessTapKeys`): a labelled
 *   group of choices per row, each tap saved at once, one "Next" that moves on whether or not every row is answered, no
 *   screen when none is left; then one screen with where else the job is done and what the site would be open to
 *   (design 2026-12-14), when either is unanswered; after that, up to two of the brief's own questions when it is ready (`postingBriefTapQuestions`), never waited for. What the site's
 *   description already states, read by the job's brief, shows above as "We read" with "Change" (`WeRead`), and is never
 *   asked. Nothing waits for the brief: the step asks the fit questions for the job's kind at once and drops any the
 *   brief fills when it lands. It saves each tap through the same route as the job page's questions (`/api/job-facts`).
 * - `PostedState`: the one clear state at the end of the taps, with a tick: "Your job is posted." as soon as it is saved
 *   (owner, 2026-12-02: "post and done"; nothing asks the site to open its email first).
 * - `DescribedJobStatus`: the status, one chip and one line, with the one press the site may owe (a reworded sentence,
 *   or the v7 agreement for a job started under an older statement). On the job page it sits in the job's header card
 *   (`JobHeader`), the one place for where the job stands. The 6-digit code is asked for only at the presses that share
 *   contact details (`ProofRefusal`, `ProofCode.tsx`).
 * - `AddVideoCard`: "Add a video", with a camera icon, and how many companies asked to see it.
 *
 * Every word is the site's own page's (`client/src/lib/videoAsk.ts` and below); nothing says a video is required.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Camera, Clock, PenLine, Users } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import { singleFlightSaves } from "@/lib/singleFlightSaves";
import { busyButton, useFocusAfterPress } from "@/lib/keepFocus";
import {
  JOB_FACT_CHOICES, JOB_FACT_NUMBERS, JOB_FACT_WHY, KG_PER_LB, NOT_SURE_LABEL, elsewhereCountAsked, isJobFactCode, jobFactQuestion, sanitizeJobFacts,
  type JobFactKey, type JobFacts as JobFactsValue, type JobReading,
} from "@/lib/jobFacts";
import { sanitizeSiteJobBrief, type SiteJobBrief } from "@/lib/jobBrief";
import {
  TAPS_MAX, catalogTapQuestion, factKnown, fitFactOf, fitQuestionKeys, jobPageQuestions, postingBriefTapQuestions, postingBusinessTapKeys, slotAnswersOf,
  tapSaveBody,
  type TapQuestion, type TapSlot,
} from "@/lib/adaptiveTaps";
import { descriptionReadsOf } from "@/lib/descriptionFacts";
import { WeRead } from "@/components/site/WeRead";
import { OpenToChoices } from "@/components/site/OpenTo";
import { SuccessRuleForm, successRuleOf, type SuccessCriteriaOnFile } from "@/components/site/SuccessRule";
import type { OpenToCode } from "@/lib/openTo";
import { YOUR_PUBLIC_PAGE_HEADING, YOUR_PUBLIC_PAGE_LINE } from "@/lib/publicJobs";
import { SITE_START_CONSENT_DESCRIBED_V11 } from "@/lib/siteStartConsent";
import { DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION } from "@/lib/siteSubmissionAuthority";
import { ADD_VIDEO_LINE, ADD_VIDEO_TITLE, companiesAskedLine } from "@/lib/videoAsk";
import { SITE_CARD_AGREE_LINE, SITE_CARD_LINE, SITE_CARD_STATUS } from "@/lib/olderJobCard";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";
import { CHANGE_EMAIL_BUTTON, CHANGE_EMAIL_CANCEL, CHANGE_EMAIL_FAILED, CHANGE_EMAIL_LABEL, CHANGE_EMAIL_SAVE, changedTo,
  jobEmailsTo } from "@/lib/jobLinkEmail";
import { BareGrowingTextarea } from "@/components/bare/BareForm";
import { StartProgress } from "@/components/site/StartProgress";
import { PrivacyPanel, WHO_YOU_MEET_LINE } from "@/components/site/JobPage";
import { BRAND_HOST } from "@/data/brand";
import { messageOf } from "@/lib/messageOf";

/* ------------------------------------------------------------------------------------------------ the words */

export { START_STEPS, StartProgress } from "@/components/site/StartProgress";

export const TAPS_SKIP = "Skip for now";
/** The one screen of the four business questions after the fact taps (owner, 2026-12-07), and its one button. */
export const BUSINESS_TAPS_HEADING = "A few more questions";
export const BUSINESS_TAPS_NEXT = "Next";
type BusinessStep = { slot: "business"; kind: "business" };
const BUSINESS_STEP: BusinessStep = { slot: "business", kind: "business" };
/**
 * The second screen after it (design 2026-12-14): where else the same job is done, about how many when that asks it, and
 * what the site would be open to. Skippable like the first; "Next" moves on.
 */
export const MORE_TAPS_HEADING = "Two more questions";
type MoreStep = { slot: "more"; kind: "more" };
const MORE_STEP: MoreStep = { slot: "more", kind: "more" };
/**
 * What counts as done (design 2026-12-14), the last screen: saving it writes the job's brief again, which drops the
 * brief's own questions still on screen, so nothing comes after it. Not asked when an answer is on file.
 */
type SuccessStep = { slot: "success"; kind: "success" };
const SUCCESS_STEP: SuccessStep = { slot: "success", kind: "success" };
type Step = TapQuestion | BusinessStep | MoreStep | SuccessStep;
export const TAPS_SAVE_FAILED = "That answer could not be saved. Try again.";
export const tapsStep = (step: number, total: number) => `${step} of ${total}`;
export const POSTED_TITLE = "Your job is posted.";
export const POSTED_LINE = "Approved companies can see it. Offers that fit show on your page.";
/** A described job that is not posted: its description holds a detail to take out, or it is not listed for another reason. */
export const SAVED_TITLE = "Your job is saved.";
export const SEE_MY_JOB = "See my job";
export const STATUS_LIVE = "Live";
export const STATUS_LIVE_LINE = "Approved companies can see your job.";
/** While no approved company can see jobs (owner-approved, stress test H-23): the chip is not "Live", and the line says so. */
export const STATUS_POSTED = "Posted";
export const STATUS_NO_COMPANY_LINE = "Your job goes to companies as soon as one is approved.";
/**
 * What the site next hears, after either status line (2026-12-06). Each company's answer to a listed job is emailed to the
 * site: the first at once, the answers in the 15 minutes after it as one email (`prepareSiteNotice` in `jobCompanies.ts`,
 * `siteAnswerDigest.ts`). Not said: the one "an offer fits" email, which is skipped when the site saw the offers on its
 * page first (`siteOfferNotice.ts`).
 */
export const STATUS_EMAIL_LINE = "We email you when a company answers.";
export const STATUS_REWORD = "Reword your job";
export const REWORD_LINE = "Take out phone numbers, emails, links, street addresses and map coordinates. Then companies can see it.";
export const REWORD_SAVE = "Save and post";
export const REWORD_FAILED = "Your job could not be saved. Try again.";
export const STATUS_NOT_POSTED = "Not posted yet";
/** A described job not listed for a reason that is not the site's step (a hold, the site closed it): said plainly. */
export const STATUS_NOT_VISIBLE_LINE = "Your job is not visible to companies right now.";
export const AGREE_LINE = "Post it to approved companies with one press.";
export const AGREE_BUTTON = "Post my job";
export const AGREE_FAILED = "Your job could not be posted just now. Try again.";

/** The most questions the focused step asks (owner, 2026-12-02: at most three). */
export { TAPS_MAX };


/* ------------------------------------------------------------------------------------------------ progress */

/* ------------------------------------------------------------------------------------------------ the taps */

/**
 * Whether the job page's quick questions have anything for the site: a question it has not answered (`jobPageQuestions`:
 * the fit questions, the four business questions, the brief's or the kind's others), or an answer read from its
 * description that it can change ("We read").
 */
export function questionsLeft(taskFamily: string | undefined, facts: unknown, brief?: SiteJobBrief | null,
  reading: JobReading | null = null, startDate = false): boolean {
  const answers = slotAnswersOf(facts);
  return descriptionReadsOf(facts).length > 0
    || jobPageQuestions({ taskFamily, brief, answers, reading: reading ?? brief?.reading ?? null, startDate }).some(question => !answers[question.slot]);
}

/** While the brief may land, the questions are read this often, at most this many times (about twenty seconds). */
const BRIEF_READ_EVERY_MS = 700;
const BRIEF_READS_MAX = 30;

/** The fit facts the stored answers read from the description: never asked in the taps. */
const readFactsOf = (facts: JobFactsValue | null): string[] =>
  Object.keys(facts?.fromDescription ?? {}).map(key => fitFactOf(key as JobFactKey) ?? key);

/**
 * The focused step. `onDone` when every question is answered or skipped, or when the site presses "Skip for now".
 * Nothing is lost by leaving: the job page asks what is left, in place. `brief` and `briefPending` are the status read's
 * (`jobBrief`, `jobBriefPending`). The questions are the fit questions still unknown when the step opens (the brief's
 * reading of the kind when it is in already, else the kind the words give), at most three; then one screen of the business
 * questions still unanswered (owner, 2026-12-07), counted as one step; nothing waits for the brief.
 * When the brief is ready, up to two of its own questions follow those (`postingBriefTapQuestions`): from the status read at mount, or appended to the end when it lands while the site is still
 * in the step. A brief that lands after the step is over, or never lands, adds nothing: the job page asks them later.
 * While it may land the step reads the job's questions quickly (`GET /api/job-facts/:token/questions`) for what it read
 * from the description: those answers show as "We read" and their questions leave the step.
 */
export function QuickTaps({ token, taskFamily, facts, onDone, brief: givenBrief = null, briefPending = false, reading = null, startDate = false,
  openTo = null, successRule = null }: {
  token: string; taskFamily: string | undefined; facts: unknown; onDone: (answered: JobFactsValue | null) => void;
  brief?: SiteJobBrief | null; briefPending?: boolean; reading?: JobReading | null;
  /** The job has a start date (owner, 2026-12-08): it answers "when", so that row is not on the business screen. */
  startDate?: boolean;
  /** What the site would be open to, from the status read (`openTo.ts`); none or empty is unanswered. */
  openTo?: readonly OpenToCode[] | null;
  /**
   * What counts as done (design 2026-12-14): the question for the job and the success rule on file, from the page's read of
   * the brief. None while that read is not in: the job page asks it.
   */
  successRule?: { question: string; criteria: SuccessCriteriaOnFile; draft?: string | null; onSaved?: (successDefinition: string) => void } | null }) {
  const [brief, setBrief] = useState<SiteJobBrief | null>(givenBrief);
  const [polling, setPolling] = useState(briefPending);
  // The stored answers, newest first: a read older than the last answer saved never replaces it.
  const latest = useRef<JobFactsValue | null>(sanitizeJobFacts(facts));
  const [stored, setStored] = useState<JobFactsValue | null>(latest.current);
  const [answers, setAnswers] = useState<Record<string, string>>(() => slotAnswersOf(facts));
  // The fit questions still unknown when the step opened, in the fit order. The list only gets shorter: a fact read from
  // the description since (`read`) leaves it, and a question answered here stays in it, so the count holds still.
  const [initial] = useState(() => {
    const before = slotAnswersOf(facts);
    const keys = fitQuestionKeys({ taskFamily, reading: reading ?? givenBrief?.reading ?? null, brief: givenBrief, answers: before })
      .filter(key => !factKnown(key, before));
    return { keys, business: postingBusinessTapKeys(before, startDate), briefTaps: givenBrief ? postingBriefTapQuestions(givenBrief, before, keys) : [],
      // The second screen, when where else or open to is still unanswered as the step opens.
      more: before.elsewhere === undefined || !openTo?.length };
  });
  const open = initial.keys;
  // The business questions still unanswered when the step opened, in their order, after the fact taps.
  const business = initial.business;
  // The brief's own questions that follow the fact taps, taken once: at mount when the brief is current, else appended when
  // it lands while the step is open (never after the step is over). Only ever added to at the end, so the count never
  // goes back; a question the brief refuses (409) is dropped (`dropped`).
  const [briefTaps, setBriefTaps] = useState<TapQuestion[]>(initial.briefTaps);
  const [dropped, setDropped] = useState<ReadonlySet<string>>(() => new Set());
  const [read, setRead] = useState<ReadonlySet<string>>(() => new Set(readFactsOf(latest.current)));
  const [saving, setSaving] = useState<string | null>(null);
  const line = useRef(singleFlightSaves());
  const queued = useRef(new Set<string>());
  // "Next" on the business screen: it moves on whether or not every row is answered.
  const [businessDone, setBusinessDone] = useState(false);
  const [moreDone, setMoreDone] = useState(false);
  const [successDone, setSuccessDone] = useState(false);
  // Whether what counts as done is asked: decided once, when the page's read of the brief is in (at mount, or when it
  // lands while the step is open, added at the end like the brief's own questions); not when an answer is on file.
  const [successAsked, setSuccessAsked] = useState<boolean | null>(() => successRule ? !successRuleOf(successRule.criteria) : null);
  useEffect(() => {
    if (successAsked === null && successRule && !done.current) setSuccessAsked(!successRuleOf(successRule.criteria));
  }, [successRule]);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const done = useRef(false);
  const shownFraction = useRef(0);
  const named = reading ?? brief?.reading ?? null;

  // The business questions on their one screen: those unanswered when the step opened, less any the description has read
  // since. A row the site answers stays on the screen (chosen), so nothing moves under its finger.
  const businessRows = business.filter(key => !read.has(key));
  const sequence: Step[] = [
    ...open.filter(key => !read.has(fitFactOf(key) ?? key)).slice(0, TAPS_MAX).map(catalogTapQuestion),
    ...(businessRows.length ? [BUSINESS_STEP] : []),
    ...(initial.more ? [MORE_STEP] : []),
    ...briefTaps.filter(question => !dropped.has(question.slot)),
    ...(successAsked ? [SUCCESS_STEP] : []),
  ];
  const known = (question: Step) => question.kind === "business" ? businessDone
    : question.kind === "more" ? moreDone : question.kind === "success" ? successDone
    : question.kind === "catalog" ? factKnown(question.key, answers) : answers[question.slot] !== undefined;
  // Once the step is over (`leave`), nothing more is asked, whatever lands after.
  const currentQuestion = done.current ? undefined : sequence.find(question => !known(question));
  const current = currentQuestion?.slot;
  const leave = () => { done.current = true; onDone(latest.current); };

  /**
   * The answers as the server holds them now: after a save here (`saved`, always taken, with the question tapped), or from
   * a read while the brief may land (left when it is older than the answers already held).
   */
  const take = (next: JobFactsValue | null, saved?: { tapped?: { key: string; code: string } }) => {
    if (!next) return;
    const before = latest.current;
    const tapped = saved?.tapped;
    if (!saved && before?.updatedAtIso && next.updatedAtIso && next.updatedAtIso < before.updatedAtIso) return;
    latest.current = next;
    setStored(next);
    const now = slotAnswersOf(next);
    setAnswers(was => {
      const merged: Record<string, string> = { ...was, ...now, ...(tapped && now[tapped.key] === undefined ? { [tapped.key]: tapped.code } : {}) };
      // How many others goes with the answer on where else that asks it, as the server keeps it.
      if (!elsewhereCountAsked(merged.elsewhere)) delete merged.elsewhereCount;
      return merged;
    });
    setRead(was => new Set([...was, ...readFactsOf(next)]));
  };

  // While the brief may land: read the questions quickly until it does or none can come (about twenty seconds at most).
  useEffect(() => {
    if (!polling) return;
    let alive = true, reads = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const readOnce = async () => {
      reads += 1;
      try {
        const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}/questions`, { referrerPolicy: "no-referrer" });
        const result = await response.json().catch(() => null);
        if (!alive) return;
        if (response.ok && result?.ok === true) {
          take(sanitizeJobFacts(result.jobFacts));
          const landed = sanitizeSiteJobBrief(result.jobBrief);
          if (landed) {
            setBrief(landed);
            // The brief's own questions go to the end of the step, unless it is over.
            if (!done.current) setBriefTaps(was => was.length ? was : postingBriefTapQuestions(landed, slotAnswersOf(latest.current), open));
          }
          if (landed || result.jobBriefPending !== true) { setPolling(false); return; }
        }
      } catch { /* read again, within the reads allowed */ }
      if (alive && reads < BRIEF_READS_MAX) timer = setTimeout(readOnce, BRIEF_READ_EVERY_MS);
      else if (alive) setPolling(false);
    };
    timer = setTimeout(readOnce, BRIEF_READ_EVERY_MS);
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [polling, token]);
  // Nothing left to ask: the step is done.
  useEffect(() => {
    if (current || done.current) return;
    leave();
  }, [current]);
  // Each question takes focus on its heading: a tap replaces the chips under the keyboard, and the step opens after the
  // start form has gone, so without this focus falls to the page and a screen reader hears nothing of the next question.
  useEffect(() => { heading.current?.focus(); }, [current ?? ""]);
  if (!current) return null;

  // The count, out of the questions this step asks now; it may drop when the brief reads one from the description or
  // refuses a question, and grow when the brief lands. The bar never moves back.
  const place = sequence.findIndex(question => question.slot === current) + 1;
  const total = sequence.length;
  shownFraction.current = Math.max(shownFraction.current, Math.min(1, place / Math.max(total, 1)));
  const count = tapsStep(place, total);

  async function choose(code: string, forKey: TapSlot | undefined = current as TapSlot | undefined) {
    if (!forKey) return;
    // The same answer already being saved, with none behind it: nothing to do.
    if (saving === `${forKey}|${code}` && !queued.current.has(forKey)) return;
    // One save per job at a time, the latest answer winning: a newer tap on a question replaces its waiting save, and the
    // business screen's rows no longer queue against each other on the job (`singleFlightSaves`).
    queued.current.add(forKey);
    setSaving(`${forKey}|${code}`); setError(null);
    await line.current.push(forKey, async () => {
      queued.current.delete(forKey);
      await saveTap(forKey, code);
      if (queued.current.size === 0) setSaving(null);
    });
  }
  async function saveTap(key: TapSlot, code: string) {
    setSaving(`${key}|${code}`);
    try {
      // The same body the job page sends (`tapSaveBody`), with the version of the brief for one of its own questions.
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify(tapSaveBody(key, code, brief?.version)),
      });
      const result = await response.json().catch(() => null);
      // A brief written again since refuses its questions: they are dropped quietly (the job page asks the new ones).
      if (response.status === 409 && result?.code === "job_facts_brief_changed") {
        setDropped(was => new Set([...was, ...briefTaps.filter(question => answers[question.slot] === undefined).map(question => question.slot)]));
        return;
      }
      if (!response.ok || result?.ok !== true) throw new Error(typeof result?.error === "string" ? result.error : "");
      const next = sanitizeJobFacts(result.jobFacts);
      if (next) take(next, { tapped: { key, code } });
      else setAnswers(was => ({ ...was, [key]: code }));
    } catch (cause) { setError(messageOf(cause, TAPS_SAVE_FAILED)); }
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
    <div className="dj-taps-bar" role="progressbar" aria-valuemin={1} aria-valuenow={place} aria-valuemax={total} aria-label={count}>
      <span style={{ width: `${Math.round(shownFraction.current * 100)}%` }} />
    </div>
    <div className="jp-taps-row">
      <p className="dj-taps-count">{count}</p>
      <button type="button" className="dj-skip" onClick={leave}>{TAPS_SKIP}</button>
    </div>
  </>;
  const asked = currentQuestion!;
  // A row of the business screens: a labelled group of choices, each tap saved at once.
  const choiceRow = (rowKey: JobFactKey) => <div key={rowKey} className="dj-taps-business-row" role="group" aria-labelledby={`dj-biz-${rowKey}`}
    aria-describedby={`dj-biz-why-${rowKey}`}>
    <p id={`dj-biz-${rowKey}`} className="dj-taps-business-question">{jobFactQuestion(rowKey, named)}</p>
    <p className="dj-taps-why" id={`dj-biz-why-${rowKey}`}>{JOB_FACT_WHY[rowKey]}</p>
    <div className="dj-chips">
      {JOB_FACT_CHOICES[rowKey].map(choice => <button key={choice.code} type="button"
        className={`dj-chip${choice.code === "unsure" ? " dj-chip-quiet" : ""}`}
        aria-pressed={answers[rowKey] === choice.code} aria-busy={saving === `${rowKey}|${choice.code}` || undefined}
        onClick={() => void choose(choice.code, rowKey)}>{choice.label}</button>)}
    </div>
  </div>;
  if (asked.kind === "success") return <section className="dj-taps jp-taps dj-taps-business" aria-labelledby="dj-success-question">
    <StartProgress step={1} />
    {progress}
    <SuccessRuleForm id="dj-success" token={token} question={successRule!.question} criteria={successRule!.criteria} draft={successRule!.draft} headingLevel={1}
      onSaved={successDefinition => { successRule!.onSaved?.(successDefinition); setSuccessDone(true); }} />
  </section>;
  if (asked.kind === "more") {
    const count = JOB_FACT_NUMBERS.elsewhereCount!;
    return <section className="dj-taps jp-taps dj-taps-business" aria-labelledby="dj-taps-question">
      <StartProgress step={1} />
      {progress}
      <div className="dj-taps-head">
        <h1 id="dj-taps-question" tabIndex={-1} ref={heading}>{MORE_TAPS_HEADING}</h1>
      </div>
      {choiceRow("elsewhere")}
      {elsewhereCountAsked(answers.elsewhere) && <div className="dj-taps-business-row" role="group" aria-labelledby="dj-biz-elsewhereCount"
        aria-describedby="dj-biz-why-elsewhereCount">
        <p id="dj-biz-elsewhereCount" className="dj-taps-business-question">{jobFactQuestion("elsewhereCount", named)}</p>
        <p className="dj-taps-why" id="dj-biz-why-elsewhereCount">{JOB_FACT_WHY.elsewhereCount}</p>
        <form className="dj-taps-number" onSubmit={event => {
          event.preventDefault();
          const code = String(Number(new FormData(event.currentTarget).get("value")));
          if (!isJobFactCode("elsewhereCount", code)) { setError("Enter a number, or choose Not sure."); return; }
          void choose(code, "elsewhereCount");
        }}>
          <label><span className="dj-visually-hidden">{count.boxLabel}</span>
            <input name="value" type="number" required min={count.min} max={count.max} step={1} inputMode="numeric" placeholder={count.boxLabel}
              defaultValue={answers.elsewhereCount && answers.elsewhereCount !== "unsure" ? answers.elsewhereCount : undefined} />
          </label>
          <button type="submit" className="dj-chip dj-chip-solid" disabled={saving !== null}>Save</button>
        </form>
        <div className="dj-chips">
          <button type="button" className="dj-chip dj-chip-quiet"
            aria-pressed={answers.elsewhereCount === "unsure"} onClick={() => void choose("unsure", "elsewhereCount")}>{NOT_SURE_LABEL}</button>
        </div>
      </div>}
      <OpenToChoices id="dj-open-to" token={token} initial={openTo ?? []} />
      {error && <p className="dj-error" role="alert">{error}</p>}
      <button type="button" className="dj-chip dj-chip-solid dj-taps-next" onClick={() => setMoreDone(true)}>{BUSINESS_TAPS_NEXT}</button>
    </section>;
  }
  if (asked.kind === "business") return <section className="dj-taps jp-taps dj-taps-business" aria-labelledby="dj-taps-question">
    <StartProgress step={1} />
    {progress}
    <WeRead token={token} facts={stored} reading={named} onStored={next => take(next, {})} />
    <div className="dj-taps-head">
      <h1 id="dj-taps-question" tabIndex={-1} ref={heading}>{BUSINESS_TAPS_HEADING}</h1>
    </div>
    {businessRows.map(choiceRow)}
    {error && <p className="dj-error" role="alert">{error}</p>}
    <button type="button" className="dj-chip dj-chip-solid dj-taps-next" onClick={() => setBusinessDone(true)}>{BUSINESS_TAPS_NEXT}</button>
  </section>;
  const key = asked.kind === "catalog" ? asked.key : null;
  const numeric = key ? JOB_FACT_NUMBERS[key] : undefined;
  // The catalog's own choices, or the brief's with "Not sure" added, exactly as the job page shows them.
  const choices: ReadonlyArray<{ code: string; label: string }> = asked.kind === "custom"
    ? [...asked.choices.map((label, index) => ({ code: String(index), label })), { code: "unsure", label: NOT_SURE_LABEL }]
    : JOB_FACT_CHOICES[asked.key];
  const why = asked.kind === "catalog" ? JOB_FACT_WHY[asked.key] : asked.why;
  return <section className="dj-taps jp-taps" aria-labelledby="dj-taps-question">
    <StartProgress step={1} />
    {progress}
    {/* What the description already says, read by the job's brief: never asked, and changed or removed in place. */}
    <WeRead token={token} facts={stored} reading={named} onStored={next => take(next, {})} />
    <div className="dj-taps-head" key={asked.slot}>
      <h1 id="dj-taps-question" tabIndex={-1} ref={heading}>{asked.kind === "catalog" ? jobFactQuestion(asked.key, named) : asked.question}</h1>
      {why && <p className="dj-taps-why" id="dj-taps-why">{why}</p>}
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
    <div className="dj-chips" role="group" aria-labelledby="dj-taps-question" aria-describedby={why ? "dj-taps-why" : undefined}>
      {choices.map(choice => <button key={choice.code} type="button" className={`dj-chip${choice.code === "unsure" ? " dj-chip-quiet" : ""}`}
        aria-busy={saving === `${current}|${choice.code}` || undefined} onClick={() => void choose(choice.code)}>{choice.label}</button>)}
    </div>
    {error && <p className="dj-error" role="alert">{error}</p>}
  </section>;
}

/* ------------------------------------------------------------------------------------------------ states */

const PUBLIC_JOB_PATH = /^\/jobs\/j-[a-f0-9]{32}$/;
export type DescribedView = { posted: boolean; listed: boolean; waiting?: "words"; agreementAvailable?: true; askers: number;
  videoReceived?: boolean;
  /** With `agreementAvailable`: the job is listed as its card only meanwhile (owner, 2026-12-02; `olderJobCard.ts`). */
  card?: true;
  /** Held for a detail in its words: the parts of the site's own description that hold it, quoted (at most three). */
  heldAt?: string[];
  /** The job's poster has not proven its email yet (owner, 2026-12-02: the job is listed all the same). */
  unproven?: true;
  /**
   * While its poster is unproven, on the page the job was posted from: the job's address, in full (the site typed it in
   * this browser), with "Wrong address? Change it" (S-1).
   */
  sentTo?: string;
  /** Once the job has a public page (owner, 2026-12-08): its address on this site, `/jobs/<reference>`. */
  publicPage?: string };

export function sanitizeDescribedView(value: unknown): DescribedView | null {
  const raw = value as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object" || typeof raw.posted !== "boolean" || typeof raw.listed !== "boolean") return null;
  return { posted: raw.posted, listed: raw.listed, ...(raw.waiting === "words" ? { waiting: raw.waiting } : {}),
    ...(raw.agreementAvailable === true ? { agreementAvailable: true as const } : {}),
    ...(raw.agreementAvailable === true && raw.card === true ? { card: true as const } : {}),
    ...(raw.waiting === "words" && Array.isArray(raw.heldAt) && raw.heldAt.length
      ? { heldAt: raw.heldAt.filter((part): part is string => typeof part === "string" && part.length > 0 && part.length <= 320).slice(0, 3) } : {}),
    ...(raw.unproven === true ? { unproven: true as const } : {}),
    ...(raw.unproven === true && typeof raw.sentTo === "string" && raw.sentTo.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.sentTo)
      ? { sentTo: raw.sentTo } : {}),
    ...(raw.listed === true && typeof raw.publicPage === "string" && PUBLIC_JOB_PATH.test(raw.publicPage) ? { publicPage: raw.publicPage } : {}),
    askers: Number.isInteger(raw.askers) && (raw.askers as number) > 0 ? raw.askers as number : 0,
    videoReceived: raw.videoReceived === true };
}

/**
 * The job's address, in full, with "Wrong address? Change it" (stress test S-1, owner-approved 2026-11-30; owner,
 * 2026-12-02): only on the page the job was posted from, while its poster is unproven (the server sends `sentTo` only
 * then). A quiet link: nothing here is a step before the job is posted. The answer is the same whether an email went or
 * the limits held it back.
 */
export function LinkEmailControls({ token, email, onChanged }: { token: string; email: string; onChanged?: () => void }) {
  const [changing, setChanging] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [changed, setChanged] = useState<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (changing) field.current?.focus(); }, [changing]);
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
        setChanged(checked.email); setChanging(false); setDraft("");
        onChanged?.();
        return;
      }
      setChangeError(typeof result?.error === "string" && result.error ? result.error : CHANGE_EMAIL_FAILED);
      // A job proven meanwhile (its link opened elsewhere) is read again: the page then stops offering the change.
      if (result?.code === "contact_email_proven") onChanged?.();
    } catch { setChangeError(CHANGE_EMAIL_FAILED); }
    finally { setSaving(false); }
  }
  const shown = changed ?? email;
  return <div className="dj-mail-to" data-testid="link-email">
    <p className="dj-status-line">{changed ? changedTo(changed) : jobEmailsTo(shown)}</p>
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
 * The end of the taps: one clear state with a tick, then the page below (owner, 2026-12-02: "post and done"). A job is
 * posted as it is saved, whether or not its poster opened its email: "Your job is posted." with the honest line (a posted
 * job that no approved company can see yet, none being approved, says so in the status line's own words, never that
 * companies can see it). While its poster is unproven, the page it was posted from shows the job's address with "Wrong
 * address? Change it" (S-1); the 6-digit code is asked for only at the presses that need it (`ProofRefusal`). A held
 * description asks for its reword.
 */
export function PostedState({ token, view, noCompanyCanSee, onContinue, onChanged }: { token?: string;
  view: DescribedView; noCompanyCanSee?: boolean; onContinue: () => void; onChanged?: () => void }) {
  const posted = view.listed;
  const address = view.sentTo && token ? view.sentTo : null;
  // The end of the taps replaces the chip the keyboard was on: focus goes to the state's heading.
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  // The taps are done here: the line shows the last step, going live, as the one now (owner, 2026-12-01: it read "A few
  // taps" after the taps).
  return <section className="dj-posted jp-posted" aria-live="polite">
    <StartProgress step={2} />
    {/* Bench `live` (2026-12-11): the steps, the heading and its lines, who sees the site's details, one button. */}
    <h1 tabIndex={-1} ref={heading}>{posted ? POSTED_TITLE : SAVED_TITLE}</h1>
    {posted ? <>
      <p className="dj-posted-line">{noCompanyCanSee ? STATUS_NO_COMPANY_LINE : POSTED_LINE}</p>
      {noCompanyCanSee && !address && <p className="dj-posted-line">{STATUS_EMAIL_LINE}</p>}
    </> : view.waiting === "words"
      ? <><p className="dj-posted-line">{REWORD_LINE}</p>{view.heldAt?.length ? <HeldAt parts={view.heldAt} /> : null}</> : null}
    {address && token ? <LinkEmailControls token={token} email={address} onChanged={onChanged} /> : null}
    {posted && <PrivacyPanel className="dj-posted-privacy">{WHO_YOU_MEET_LINE}</PrivacyPanel>}
    <div className="dj-posted-actions"><button type="button" className="bare-button dj-wide" onClick={onContinue}>{SEE_MY_JOB}</button></div>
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
 * tracker under Applicants says the rest (owner, 2026-12-01: one clear place for the job's status). While its poster is
 * unproven, the page it was posted from adds the job's address with "Wrong address? Change it" under the chip (S-1).
 */
export function DescribedJobStatus({ token, view, noCompanyCanSee, sentence, onReworded, onChanged, listedLine = true }: { token: string;
  view: DescribedView; noCompanyCanSee?: boolean; sentence?: string | null; onChanged: () => void;
  /** The words just saved, for the page that holds them: its read of them is once per link. */
  onReworded?: (sentence: string) => void;
  /** A listed job's line under its chip ("Approved companies can see your job."). */
  listedLine?: boolean }) {
  // A reworded sentence replaces the form with the new status: the status takes the keyboard (stress test H-22).
  const reworded = useFocusAfterPress<HTMLDivElement>(view.listed ? "listed" : view.waiting ?? "not_listed");
  if (view.agreementAvailable) return <DescribedAgreement token={token} onChanged={onChanged} card={view.card === true} />;
  const chip = (tone: "live" | "wait", icon: ReactNode, label: string) =>
    <span className={`dj-chip-status dj-chip-${tone}`}>{icon}{label}</span>;
  const address = view.sentTo ? <LinkEmailControls token={token} email={view.sentTo} onChanged={onChanged} /> : null;
  if (view.listed) return <div className="dj-status" data-testid="described-status" tabIndex={-1} ref={reworded.target}>
    {noCompanyCanSee ? chip("wait", <Clock size={15} aria-hidden="true" />, STATUS_POSTED)
      : chip("live", <span className="dj-live-dot" aria-hidden="true" />, STATUS_LIVE)}
    {listedLine && <p className="dj-status-line">{noCompanyCanSee ? STATUS_NO_COMPANY_LINE : STATUS_LIVE_LINE}</p>}
    {/* Not beside the job's address, whose own line already says what is emailed to it (`jobEmailsTo`). */}
    {listedLine && !address && <p className="dj-status-line">{STATUS_EMAIL_LINE}</p>}
    {address}
    {view.publicPage && <p className="dj-status-line" data-testid="public-page-link"><strong>{YOUR_PUBLIC_PAGE_HEADING}</strong>{" "}
      <a href={view.publicPage}>{`${BRAND_HOST}${view.publicPage}`}</a></p>}
    {view.publicPage && <p className="bare-helper">{YOUR_PUBLIC_PAGE_LINE}</p>}
  </div>;
  if (view.waiting === "words") return <div className="dj-status" data-testid="described-status">
    {chip("wait", <PenLine size={15} aria-hidden="true" />, STATUS_REWORD)}
    <p className="dj-status-line">{REWORD_LINE}</p>
    {view.heldAt?.length ? <HeldAt parts={view.heldAt} /> : null}
    <RewordForm token={token} sentence={sentence ?? ""} onSaved={words => { reworded.arm(); onReworded?.(words); onChanged(); }} />
  </div>;
  // Not listed for another reason (Fullshift's hold, a rights hold, the site closed it): said plainly, with no step.
  return <div className="dj-status" data-testid="described-status" tabIndex={-1} ref={reworded.target}>
    {chip("wait", <Clock size={15} aria-hidden="true" />, STATUS_NOT_POSTED)}
    <p className="dj-status-line">{STATUS_NOT_VISIBLE_LINE}</p>
    {address}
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
  // Only what the site has typed is held here: the job's words may be read after the form is drawn.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? sentence;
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
      // The route says why it refused, and a retry cannot get past most of its reasons.
      if (!response.ok) {
        const refusal = await response.json().catch(() => null) as { error?: unknown } | null;
        setError(typeof refusal?.error === "string" ? refusal.error : REWORD_FAILED);
        return;
      }
      setSaved(true);
      onSaved(text.trim());
      setTyped(current => current?.trim() === text.trim() ? null : current);
    } catch { setError(REWORD_FAILED); }
    finally { setBusy(false); }
  }
  return <form className="dj-reword" onSubmit={save} aria-label={label}>
    <label className="dj-visually-hidden" htmlFor={id}>Describe the job</label>
    <BareGrowingTextarea id={id} rows={4} maxRows={14} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH} onChange={event => { setTyped(event.target.value); setSaved(false); }} />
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
        body: JSON.stringify({ statementVersion: DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION }),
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
    <p className="bare-helper" data-consent-line>{SITE_START_CONSENT_DESCRIBED_V11}</p>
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
