import { useId, useState } from "react";
import type { User } from "firebase/auth";
import { AlertTriangle } from "lucide-react";
import { ActionCard, AlertPanel, RecordPanel, SectionHeading, StatusChip, TermsSheet } from "@/components/site/RecordBlocks";
import { DeploymentMarks, FinalTermsFacts, postSiteFinalTerms, type StoppedMark } from "@/components/site/FinalTerms";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { postCompanyJob } from "@/components/site/FinalTermsCompany";
import { ShiftSummaries, type ShiftAction } from "./ShiftSummaries";
import type { ShiftRecord, ShiftSharing } from "@/lib/deploymentShifts";
import {
  DEPLOYMENT_MARK_LABELS, agreedFinalTerms, finalTermsDate, markWords, type DeploymentMark, type DeploymentMarkState,
  type CompanyFinalTerms, type FinalTermsVersionView, type SiteFinalTerms,
} from "@/lib/finalTerms";
import {
  PROBLEM_KINDS, PROBLEM_NOTE_MAX, PROBLEM_REPORT_NOTE, REVIEW_COMPANY_STATEMENT, REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_SITE_STATEMENT_VERSION,
  SUCCESS_RULE_ANSWERS, agreedEndMs, currentStopOf, problemKindLabel, recordedLine, reviewSiteStatement, stoppedReading, type AgainAnswer, type Problem, type ProblemKind,
  type ReviewView, type SuccessRuleAnswer,
} from "@/lib/deploymentRecord";
// Its styles come with it: the job page downloads it on its own when it first shows it (`jobPageLaterSections.ts`).
import "./jobListStyles";

/**
 * The deployment record (spec 2026-12-09, "The deployment record"), once a site and a company agreed final terms: it leads the
 * company's entry on the site's job page and the job on the company's page. Each kind of content wears its own block
 * (`RecordBlocks.tsx`): where it stands and what has happened are Fullshift's record, an open problem is an alert, the next
 * press is the action, the agreed terms are a sheet. One primary button at a time: the end question while it is open,
 * else the open problem report's Send, else the next mark. Nothing here is required: the note and the end question are
 * optional and block nothing else.
 *
 * An older deployment (terms under `.1`, no problems, no review) shows the steps, the marks, the action and the terms only.
 */

/** What both sides' final-terms views carry for a running deployment (the site's entry adds its `deploymentMarks`). */
export interface DeploymentRecordView {
  versions: FinalTermsVersionView[];
  marks: readonly DeploymentMark[];
  showsEnding?: boolean;
  problems?: Problem[];
  review?: ReviewView;
  shifts?: ShiftRecord[];
  shiftSharing?: ShiftSharing;
}
/** A press on a problem, as both problem routes take it (the site's route adds its `alias`). */
export type ProblemPress = { action: "report"; kind: ProblemKind; note?: string } | { action: "seen" | "fixed"; problemId: string };
/** An answer to the end questions, as both review routes take it. */
export type ReviewPress = { successRule: SuccessRuleAnswer; again: AgainAnswer; statementVersion: string }
  | { again: AgainAnswer; statementVersion: string };
type Side = "site" | "company";
/** Each press resolves to null when recorded, else the words to show (the route's own refusal). */
type Press<T> = (body: T) => Promise<string | null>;

export const WHERE_IT_STANDS = "Where it stands";
export const WHAT_HAS_HAPPENED = "What has happened";
export const OPEN_PROBLEMS = "Open problems";
export const WHAT_YOU_AGREED = "What you agreed";
export const HOW_DID_IT_GO = "How did it go?";
export const REPORT_PROBLEM_LABEL = "Report a problem";
export const PROBLEM_KIND_QUESTION = "What happened? Press one.";
export const WE_ARE_ON_IT_LABEL = "We're on it";
export const MARK_FIXED_LABEL = "Mark as fixed";
export const SUCCESS_RULE_QUESTION = "Was the success rule met?";
export const AGAIN_SITE_QUESTION = (company: string) => `Would you work with ${company} again?`;
export const AGAIN_COMPANY_QUESTION = "Would you work with this site again?";
const AGAIN_ANSWERS = [{ code: "yes", label: "Yes" }, { code: "no", label: "No" }] as const;

const STEPS = ["agreed", "robot_on_site", "robot_working", "robot_stopped"] as const;
type Step = (typeof STEPS)[number];
const NEXT_MARK: Readonly<Record<Step, DeploymentMarkState | null>> = { agreed: "robot_on_site", robot_on_site: "robot_working",
  robot_working: "robot_stopped", robot_stopped: null };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const timeOf = (iso: string) => Date.parse(iso);

/** "40 minutes later", "2 hours later", "3 days later": the time between a report and a press on it. */
export function timeAfter(fromIso: string, toIso: string): string {
  const minutes = Math.max(0, Math.round((timeOf(toIso) - timeOf(fromIso)) / 60_000));
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"} later`;
  if (minutes < 1) return "within a minute";
  if (minutes < 60) return unit(minutes, "minute");
  if (minutes < 48 * 60) return unit(Math.round(minutes / 60), "hour");
  return unit(Math.round(minutes / (24 * 60)), "day");
}

/** Marks oldest first; marks of the same time keep the order they were given (newest last). */
const inDateOrder = (marks: readonly DeploymentMark[]) => marks.map((mark, index) => ({ mark, index }))
  .sort((a, b) => timeOf(a.mark.atIso) - timeOf(b.mark.atIso) || a.index - b.index).map(item => item.mark);

export function DeploymentRecord({ reader, other, view, pressMark, pressProblem, pressReview, pressShift, onChanged, headingLevel = "h2" }: {
  reader: Side;
  /** The other side's name as this reader already sees it: the company's shown name for the site, "the site" for the company. */
  other: string;
  view: DeploymentRecordView;
  pressMark: (state: DeploymentMarkState, date: string, stopped?: StoppedMark) => Promise<string | null>;
  pressProblem: Press<ProblemPress>;
  pressReview: Press<ReviewPress>;
  pressShift?: Press<ShiftAction>;
  onChanged?: () => void;
  headingLevel?: "h2" | "h3" | "h4";
}) {
  const id = useId();
  const agreed = agreedFinalTerms(view.versions);
  const [reporting, setReporting] = useState(false);
  if (!agreed) return null;
  const marks = inDateOrder(view.marks);
  const latest = marks.at(-1);
  const current: Step = latest?.state ?? "agreed";
  const lastOf = (state: DeploymentMarkState) => [...marks].reverse().find(mark => mark.state === state);
  /** Who pressed, as a step says it. */
  const stepWho = (side: Side) => side === reader ? "you" : `the ${side}`;
  /** Who did something, as a line says it: "you", or the other side by the name this reader sees. */
  const nameOf = (side: Side) => side === reader ? "you" : other;
  const company = reader === "site" ? other : "";
  const problems = view.problems ?? [];
  const open = problems.filter(problem => !problem.fixedAtIso);
  const review = view.review;
  const reviewPending = Boolean(review?.open && !review.answered);
  const showsReview = Boolean(review && (reviewPending || review.answered || (reader === "company" && review.siteSuccessRule)));
  const next = NEXT_MARK[current];
  const stopped = current === "robot_stopped";
  // Each side's latest "Stopped" in the current stop only: a stop before a resume says nothing about how it ended.
  const stop = currentStopOf(marks);
  const lastStoppedBy = (side: Side) => [...stop].reverse().find(mark => mark.by === side) ?? null;
  // "Finished as agreed" only once the agreed end has passed (`stoppedReading`).
  const reading = stopped ? stoppedReading(lastStoppedBy("site"), lastStoppedBy("company"), { endMs: agreedEndMs(agreed.terms), nowMs: Date.now() }) : null;
  const recorded = reading ? (["site", "company"] as const).flatMap(side => {
    const line = recordedLine(side, lastStoppedBy(side), reading);
    return line ? [line] : [];
  }) : [];
  const history = [
    ...marks.map(mark => ({ atIso: mark.atIso, key: `mark-${mark.state}-${mark.atIso}-${mark.by}`,
      body: <p>{markWords(mark, reader === "site" ? other : "the company", reader)}</p> })),
    ...problems.map(problem => ({ atIso: problem.atIso, key: `problem-${problem.id}`, body: <ProblemLines problem={problem} nameOf={nameOf} /> })),
  ].map((item, index) => ({ ...item, index })).sort((a, b) => timeOf(a.atIso) - timeOf(b.atIso) || a.index - b.index);

  return <div className="rb-deployment" data-reader={reader}>
    <section className="rb-deployment-block" aria-labelledby={`${id}-stands`}>
      <SectionHeading as={headingLevel} id={`${id}-stands`} title={WHERE_IT_STANDS} subtitle="Each mark, with its date and who pressed it." />
      <RecordPanel>
        <ol className="rb-steps" aria-label={WHERE_IT_STANDS}>
          {STEPS.map(step => {
            const mark = step === "agreed" ? null : lastOf(step);
            const atIso = step === "agreed" ? agreed.agreedAtIso : mark?.atIso;
            const state = step === current ? "current" : atIso ? "done" : "todo";
            return <li key={step} className={`rb-step rb-step-${state}`} aria-current={step === current ? "step" : undefined}>
              <b>{step === "agreed" ? "Terms agreed" : DEPLOYMENT_MARK_LABELS[step]}</b>
              {atIso ? <span><time dateTime={atIso}>{finalTermsDate(atIso)}</time></span> : <span>Not yet</span>}
              {step === "agreed" ? atIso && <span>by {stepWho("site")}</span> : mark && <span>marked by {stepWho(mark.by)}</span>}
            </li>;
          })}
        </ol>
        {reading && <div className="rb-reading">
          <StatusChip status={reading} />
          {recorded.length > 0 && <ul className="rb-recorded">{recorded.map(line => <li key={line}>{line}</li>)}</ul>}
        </div>}
      </RecordPanel>
    </section>

    {history.length > 0 && <section className="rb-deployment-block" aria-labelledby={`${id}-history`}>
      <SectionHeading as={headingLevel} id={`${id}-history`} title={WHAT_HAS_HAPPENED} subtitle="Marks and problems, oldest first." />
      <RecordPanel>
        <ol className="rb-events" aria-label={WHAT_HAS_HAPPENED}>
          {history.map(item => <li key={item.key}>
            <time className="rb-event-date" dateTime={item.atIso}>{finalTermsDate(item.atIso)}</time>
            <div className="rb-event-text">{item.body}</div>
          </li>)}
        </ol>
      </RecordPanel>
    </section>}

    {open.length > 0 && <section className="rb-deployment-block" aria-labelledby={`${id}-open`}>
      <SectionHeading as={headingLevel} id={`${id}-open`} title={OPEN_PROBLEMS} subtitle="Reported by one side to the other, until marked fixed." />
      <div className="rb-alerts">
        {open.map(problem => <OpenProblem key={problem.id} problem={problem} reader={reader} nameOf={nameOf} press={pressProblem} onChanged={onChanged} />)}
      </div>
    </section>}

    {showsReview && review && <ReviewCard reader={reader} other={other} review={review} press={pressReview} onChanged={onChanged}
      headingLevel={headingLevel} />}

    <ActionCard>
      <DeploymentMarks marks={view.marks} company={reader === "site" ? other : "the company"} reader={reader} onChanged={onChanged}
        showsEnding={view.showsEnding} press={pressMark} listed={false} primary={reviewPending || reporting ? null : next} />
      <ReportProblem other={other} open={reporting} setOpen={setReporting} primary={!reviewPending} press={pressProblem} onChanged={onChanged} />
    </ActionCard>

    {view.shiftSharing && pressShift && <ShiftSummaries key={agreed.n} agreed={agreed} reader={reader}
      sharing={view.shiftSharing} rows={view.shifts ?? []} press={pressShift} onChanged={onChanged} />}

    <section className="rb-deployment-block" aria-labelledby={`${id}-terms`}>
      <SectionHeading as={headingLevel} id={`${id}-terms`} title={WHAT_YOU_AGREED}
        subtitle={agreed.agreedAtIso ? `The terms both sides agreed on ${finalTermsDate(agreed.agreedAtIso)}.` : "The terms both sides agreed."} />
      <TermsSheet>
        <FinalTermsFacts terms={agreed.terms} company={company} reader={reader} />
      </TermsSheet>
    </section>
  </div>;
}

/** A problem in "What has happened": who reported it, what kind, the note, and the presses on it with the time after the report. */
function ProblemLines({ problem, nameOf }: { problem: Problem; nameOf: (side: Side) => string }) {
  const otherSide: Side = problem.by === "site" ? "company" : "site";
  return <div className="rb-event-problem">
    <p className="rb-event-problem-head"><AlertTriangle size={15} aria-hidden="true" />Problem reported by {nameOf(problem.by)}: {problemKindLabel(problem.kind)}</p>
    {problem.note && <p className="rb-quote">“{problem.note}”</p>}
    {problem.seenAtIso && <p>{capital(nameOf(otherSide))} said it is on it, {timeAfter(problem.atIso, problem.seenAtIso)}.</p>}
    {problem.fixedAtIso && problem.fixedBy && <p>Marked fixed by {nameOf(problem.fixedBy)}, {timeAfter(problem.atIso, problem.fixedAtIso)}.</p>}
  </div>;
}

/** One problem not fixed: the kind, the note, and the presses this reader may make on it. */
function OpenProblem({ problem, reader, nameOf, press, onChanged }: { problem: Problem; reader: Side; nameOf: (side: Side) => string;
  press: Press<ProblemPress>; onChanged?: () => void }) {
  const [busy, setBusy] = useState<"seen" | "fixed" | null>(null);
  const [error, setError] = useState("");
  const otherSide: Side = problem.by === "site" ? "company" : "site";
  async function act(action: "seen" | "fixed") {
    if (busy) return;
    setBusy(action); setError("");
    const refused = await press({ action, problemId: problem.id });
    setBusy(null);
    if (refused) setError(refused); else onChanged?.();
  }
  return <AlertPanel>
    <p className="rb-alert-head"><AlertTriangle size={16} aria-hidden="true" />
      <span>{problemKindLabel(problem.kind)}</span></p>
    <p className="rb-alert-meta">Reported by {nameOf(problem.by)}, <time dateTime={problem.atIso}>{finalTermsDate(problem.atIso)}</time></p>
    {problem.note && <p className="rb-quote">“{problem.note}”</p>}
    {problem.seenAtIso && <p>{capital(nameOf(otherSide))} said it is on it, {timeAfter(problem.atIso, problem.seenAtIso)}.</p>}
    <div className="rb-alert-actions">
      {problem.by !== reader && !problem.seenAtIso && <button type="button" className="site-job-progress-mark" disabled={busy !== null}
        onClick={() => void act("seen")}>{busy === "seen" ? "Saving…" : WE_ARE_ON_IT_LABEL}</button>}
      <button type="button" className="site-job-progress-mark" disabled={busy !== null}
        onClick={() => void act("fixed")}>{busy === "fixed" ? "Saving…" : MARK_FIXED_LABEL}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </AlertPanel>;
}

/** "Report a problem": quiet until opened; then the six kinds, an optional note and "Send to {other side}". */
function ReportProblem({ other, open, setOpen, primary, press, onChanged }: { other: string; open: boolean; setOpen: (open: boolean) => void;
  primary: boolean; press: Press<ProblemPress>; onChanged?: () => void }) {
  const id = useId();
  const [kind, setKind] = useState<ProblemKind | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tooLong = note.length > PROBLEM_NOTE_MAX;
  async function send() {
    if (busy || !kind || tooLong) return;
    setBusy(true); setError("");
    const trimmed = note.trim();
    const refused = await press({ action: "report", kind, ...(trimmed ? { note: trimmed } : {}) });
    setBusy(false);
    if (refused) { setError(refused); return; }
    setKind(null); setNote(""); setOpen(false);
    onChanged?.();
  }
  return <div className="rb-report">
    <button type="button" className="site-job-progress-mark rb-report-toggle" aria-expanded={open} aria-controls={`${id}-form`}
      onClick={() => setOpen(!open)}><AlertTriangle size={15} aria-hidden="true" />{REPORT_PROBLEM_LABEL}</button>
    {open && <div className="rb-report-form" id={`${id}-form`}>
      <div className="rb-choices" role="group" aria-labelledby={`${id}-kinds`}>
        <p id={`${id}-kinds`} className="rb-question">{PROBLEM_KIND_QUESTION}</p>
        {PROBLEM_KINDS.map(item => <button key={item.code} type="button" className="rb-choice" aria-pressed={kind === item.code}
          onClick={() => setKind(item.code)}>{item.label}</button>)}
      </div>
      <label className="rb-note">A note (optional)
        <textarea rows={3} value={note} maxLength={PROBLEM_NOTE_MAX} aria-describedby={`${id}-count`} aria-invalid={tooLong || undefined}
          onChange={event => setNote(event.target.value)} />
        <span id={`${id}-count`} className="rb-count">{note.length}/{PROBLEM_NOTE_MAX}</span>
      </label>
      <button type="button" className={primary ? "ms-button" : "site-job-progress-mark"} disabled={busy || !kind || tooLong}
        aria-describedby={`${id}-note`} onClick={() => void send()}>{busy ? "Saving…" : `Send to ${other}`}</button>
      <p className="ms-field-hint" id={`${id}-note`}>{PROBLEM_REPORT_NOTE}</p>
      {error && <p role="alert">{error}</p>}
    </div>}
  </div>;
}

/** The end questions, once open: answered once, never edited; the recorded words under them are sent by their version. */
function ReviewCard({ reader, other, review, press, onChanged, headingLevel }: { reader: Side; other: string; review: ReviewView;
  press: Press<ReviewPress>; onChanged?: () => void; headingLevel: "h2" | "h3" | "h4" }) {
  const id = useId();
  const [successRule, setSuccessRule] = useState<SuccessRuleAnswer | null>(null);
  const [again, setAgain] = useState<AgainAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = review.open && !review.answered;
  const ready = again !== null && (reader === "company" || successRule !== null);
  async function send() {
    if (busy || !ready || !again) return;
    setBusy(true); setError("");
    const refused = await press(reader === "site" ? { successRule: successRule!, again, statementVersion: REVIEW_SITE_STATEMENT_VERSION }
      : { again, statementVersion: REVIEW_COMPANY_STATEMENT_VERSION });
    setBusy(false);
    if (refused) setError(refused); else onChanged?.();
  }
  const siteSaid = reader === "company" && review.siteSuccessRule
    ? SUCCESS_RULE_ANSWERS.find(item => item.code === review.siteSuccessRule)?.label : null;
  return <section className="rb-deployment-block" aria-labelledby={`${id}-title`}>
    <ActionCard>
      <SectionHeading as={headingLevel} id={`${id}-title`} title={HOW_DID_IT_GO}
        subtitle="Asked once, when the deployment stops or its agreed length ends." />
      {pending && <>
        {reader === "site" && <Choices label={SUCCESS_RULE_QUESTION} options={SUCCESS_RULE_ANSWERS} value={successRule} onChange={setSuccessRule} />}
        <Choices label={reader === "site" ? AGAIN_SITE_QUESTION(other) : AGAIN_COMPANY_QUESTION} options={AGAIN_ANSWERS} value={again} onChange={setAgain} />
        <p className="ms-field-hint" id={`${id}-words`}>{reader === "site" ? reviewSiteStatement(other) : REVIEW_COMPANY_STATEMENT}</p>
        <button type="button" className="ms-button rb-review-send" disabled={busy || !ready} aria-describedby={`${id}-words`}
          onClick={() => void send()}>{busy ? "Saving…" : "Send"}</button>
        {error && <p role="alert">{error}</p>}
      </>}
      {review.answered && <p role="status">{review.answeredAtIso ? `You answered on ${finalTermsDate(review.answeredAtIso)}.` : "You answered."}</p>}
      {siteSaid && <p>The site said the success rule was met: {siteSaid}.</p>}
    </ActionCard>
  </section>;
}

/** One question with its answers as buttons; the pressed one is marked. */
function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { code: T; label: string }[];
  value: T | null; onChange: (value: T) => void }) {
  const id = useId();
  return <div className="rb-choices" role="group" aria-labelledby={id}>
    <p id={id} className="rb-question">{label}</p>
    {options.map(option => <button key={option.code} type="button" className="rb-choice" aria-pressed={value === option.code}
      onClick={() => onChange(option.code)}>{option.label}</button>)}
  </div>;
}

/**
 * The record on the site's job page once terms are agreed: in the page's "Deployment" chapter (`DeploymentRecords`), or leading
 * a company's entry where Applicants is drawn alone. Each press goes to the site's own route
 * with the company's alias, authorized by the owner link, as the marks are; a refusal shows the route's own words.
 */
export function SiteDeploymentRecord({ token, alias, company, finalTerms, marks, onChanged, headingLevel = "h4" }: { token: string; alias: string;
  company: string; finalTerms: SiteFinalTerms; marks: readonly DeploymentMark[]; onChanged?: () => void;
  /** Its blocks' headings: under a company's card (an h3) by default, or under the job page's "Deployment record" (an h2). */
  headingLevel?: "h3" | "h4" }) {
  return <DeploymentRecord reader="site" other={company} view={{ ...finalTerms, marks }} onChanged={onChanged} headingLevel={headingLevel}
    pressMark={(state, date, stopped) => postSiteFinalTerms(token, "mark", { alias, state, date, ...stopped })}
    pressProblem={body => postSiteFinalTerms(token, "problem", { alias, ...body })}
    pressShift={body => postSiteFinalTerms(token, "shift", { alias, ...body })}
    pressReview={body => postSiteFinalTerms(token, "review", { alias, ...body })} />;
}

/** The record on the company's job page, leading the job once terms are agreed; each press goes to the company's own route. */
export function CompanyDeploymentRecord({ user, jobId, data, onChanged }: { user: User; jobId: string; data: CompanyFinalTerms;
  onChanged?: () => void }) {
  const agreed=agreedFinalTerms(data.versions);
  return <><DeploymentRecord reader="company" other="the site" view={data} onChanged={onChanged}
    pressMark={(state, date, stopped) => postCompanyJob(user, jobId, "deployment-mark", { state, date, ...stopped })}
    pressProblem={body => postCompanyJob(user, jobId, "deployment-problem", body)}
    pressShift={body => postCompanyJob(user, jobId, "deployment-shift", body)}
    pressReview={body => postCompanyJob(user, jobId, "deployment-review", body)} />
    {agreed && data.shiftSharing?.site && data.shiftSharing.company && <AutoReports key={jobId+":"+agreed.n} user={user} jobId={jobId} version={agreed.n}/>}</>;
}

function AutoReports({user,jobId,version}:{user:User;jobId:string;version:number}) {
  const [result,set]=useState(""), [busy,working]=useState(false), [shift,choose]=useState(1);
  async function change(stop:boolean){
    working(true); set("");
    try {
      const r=await fetch("/api/site-worlds/jobs/"+encodeURIComponent(jobId)+"/station-report",{method:"POST",credentials:"include",
        headers:await withFirebaseAuthHeaders(user,await withCsrfHeader({"Content-Type":"application/json"})),body:JSON.stringify({stop,termsVersion:version,shift})});
      if(!r.ok) throw Error();
      set(stop?"Automatic submission stopped.":"One-time code · "+(await r.json()).code+" · Expires in ten minutes.");
    } catch {set("Could not change reporting. Check sharing and reload the job.");}
    finally {working(false);}
  }
  return <details className="rb-deployment-block"><summary>Submit shifts automatically</summary>
    <p>For one station covering this job. Only completed shifts with matched site records go to the site for review. Existing shifts stay unchanged. A new code replaces the previous connection.</p>
    <label>Shift number<select value={shift} disabled={busy} onChange={e=>{choose(Number(e.target.value));set("")}}>{[1,2,3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></label>
    <button disabled={busy} onClick={()=>void change(false)}>Get job code</button>
    <button disabled={busy} onClick={()=>void change(true)}>Stop automatic submission</button>
    <p role="status">{result}</p><p>In Station, select Deployment company, then Connect job. Keep this code private.</p>
  </details>;
}

export default DeploymentRecord;
