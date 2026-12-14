import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SITE_ALSO_SEEN } from "@/lib/siteJobs";
import { captureRegionHeldNotice } from "@/data/captureResidency";
import { CalendarDays, ChevronDown } from "lucide-react";
import { bookCallLabel, type SitePilotOffers } from "@/lib/pilotOffers";
import { openCompanyProfile } from "@/lib/companyProfileOpener";
import { SITE_RESPONSES_SECTION, applicantFirstOf, entryWaitsOnSite, offerOfApplicant } from "@/lib/jobPageSections";
import { ApplicantOffer } from "@/components/site/PilotOffers";
import { DeploymentsAgreedLine, SiteFinalTermsCard } from "@/components/site/FinalTerms";
import { SiteDeploymentRecord } from "@/components/site/DeploymentRecord";
import { StandsBehindLine } from "@/components/site/RecordBlocks";
import { SiteVisitCard } from "@/components/site/SiteVisit";
import { CompanyMark } from "@/components/site/CompanyMark";
import { withCsrfHeader } from "@/lib/csrf";
import { addVideoRecordingStatement } from "@/lib/recordingRightsStatement";
import { SITE_CARD_AGREE_LINE, SITE_CARD_LINE, SITE_CARD_STATUS } from "@/lib/olderJobCard";
import { READING_LINE, SIMULATION_BUILDING, SIMULATION_READY, type JobOutlook, type JobPhase } from "@/lib/jobOutlook";

/** The job page's lines for the phase, kept in `@/lib/jobOutlook` so staff see the same words; re-exported here. */
export { READING_LINE, SIMULATION_BUILDING, SIMULATION_READY };
import {
  INTRODUCE_LABEL, INTRODUCTION_CANCELLED, INTRODUCTION_REQUEST_STATEMENT_VERSION, INTRODUCTION_STATEMENT_CHANGED, INTRODUCTION_FAILED, INTRODUCTION_REFUSAL_SENTENCES, introduceSentence, introducedOn, introductionRequested, isIntroductionPath, isIntroductionStatementVersion,
  isIntroductionRefusalReason, SITE_PROOF_REQUIRED, SITE_PROOF_REQUIRED_CODE,
} from "@/lib/siteIntroductions";
import { ProofRefusal } from "@/components/site/ProofCode";
import type { SimulationProof as SimulationProofView } from "@/lib/simulationProof";
import {
  BareBack, BareButton, BareDone, BareFine, BareGroup, BareLabel, BareLead, BareLinks, BareMenu, BareNotice, BareRows, BareSureness, BareTicks,
  type BareTickState,
} from "@/components/bare/Bare";
import {
  ALSO_INVOLVES_PREFIX, FIRST_LOOK_SOURCE, REASON_DESCRIBED_CLEANING, REASON_NOT_READ, REASON_UNSIZED, LIMITS_JOB_PAGE, SURENESS_STEPS, TIGHT_FIT_SENTENCE, UNKNOWN_JOB_KIND, UNKNOWN_MULTI_STEP,
  firstLookSentence, isScopeNote,
  type AnswerBasis, type AnswerCheck, type AnswerConfidenceLevel, type AnswerEvidence, type AnswerRobot, type JobSharing, type SiteAnswer as SiteAnswerView,
} from "@/lib/siteAnswer";
import type { FirstLookWords } from "@/lib/firstLookWords";
import { simulationContentsLine, youSaidDoneMeans, type SimulationContents } from "@/lib/simulationContents";
import { PROGRESS_FAILED, PROGRESS_MARK, PROGRESS_UNDO, jobTrackerSteps } from "@/lib/jobTracker";
import { CHARGE_MODEL_LABELS, ESTIMATES_NOT_CHECKED, SIMILAR_JOBS_LABELS, SITE_ESTIMATE_LABEL, estimateInWords } from "@/lib/companyResponses";
import { COMPANY_START_LABELS, REPLY_DATE_PASSED, replyByLine, siteResponseTag, SITE_CLARIFICATION_LIMIT, companyReason, INTRODUCIBLE_RESPONSE_STATES, introductionIfChanged, companyNotApprovedNow, isSiteCompanyActivity, MAY_CHANGE_RESPONSE_STATES,
  NO_REASON_SHOWN, NO_RESPONSES_YET, type SiteCompanyActivity, type SiteCompanyEntry } from "@/lib/companyResponses";
import { COMPANIES_READ_LIMIT, COMPANIES_READ_LINE, COMPANIES_READ_NOT_CHECKED, COMPANIES_READ_PENDING, COMPANIES_READ_SENTENCE_LABEL, COMPANIES_READ_SUCCESS_LABEL, COMPANIES_READ_TITLE,
  COMPANY_WORDS_BEING_PREPARED, COMPANY_WORDS_LIMIT, isCompaniesReadSummary, replyAsReadLine, replyLimitLine, replyPendingLine, type CompaniesReadSiteWords,
  type CompaniesReadSummary, type CompaniesReadText } from "@/lib/companiesRead";
import { SUMMARY_LINE_REMOVE, SUMMARY_LINE_REMOVED, SUMMARY_LINE_REMOVE_FAILED, SUMMARY_LINE_SITE_LABEL } from "@/lib/jobSummaryLine";
import { SummaryLine } from "@/components/site/SummaryLine";
import { FoldedDescription } from "@/components/site/FoldedDescription";
import { JobDescriptionDetails } from "@/components/site/JobDescriptionDetails";
import { jobDescriptionParts } from "@/lib/jobDescriptionParts";
import { robotsWantedFact } from "@/lib/robotPreference";
import { jobDatesInWords } from "@/lib/jobDates";
import { agreedFinalTerms, finalTermsDate } from "@/lib/finalTerms";
import { JobChapter, JobLinks, JobSection, WHO_YOU_MEET_LINE } from "@/components/site/JobPage";
import { FIRST_LOOK_WHEN_READY } from "@/lib/publicCopy";

/** The site's description as companies read it: its own words in quotes, folded, then the labelled answers as a list (never in the quotes). */
function SentenceWithDetails({ text }: { text: string }) {
  const parts = jobDescriptionParts(text);
  return <>
    {parts.words && <FoldedDescription as="p" text={`“${parts.words}”`} />}
    <JobDescriptionDetails details={parts.details} />
  </>;
}

/**
 * Exactly what deployment companies read of the site's own sentence and success rule (2026-11-24), on the site's own
 * page: the words as a company's page shows them, or a plain line while names and contact details are being taken out
 * (companies read none of them until then). No step to confirm: the site changes its words if it wants to.
 */
export function CompaniesReadYourWords({ view, token, onChanged }: { view: CompaniesReadSiteWords; token?: string; onChanged?: () => void }) {
  const rows: Array<[string, CompaniesReadText]> = [];
  if (view.sentence) rows.push([COMPANIES_READ_SENTENCE_LABEL, view.sentence]);
  if (view.successRule) rows.push([COMPANIES_READ_SUCCESS_LABEL, view.successRule]);
  // The sentence whose summary the site removed here: the confirmation stays once the refreshed view holds no summary
  // (stress test lane F, 2026-11-29: it went with the chips, so the press seemed to do nothing), until the sentence changes.
  const [removedFor, setRemovedFor] = useState<string | null>(null);
  const sectionId = useId();
  const sentenceText = view.sentence && "text" in view.sentence ? view.sentence.text : null;
  // The kinds of robot the site wants (owner, 2026-12-01), with its words, as companies read it on the job's page.
  const robots = robotsWantedFact(view.robotsWanted);
  // The job's dates (owner, 2026-12-08; `jobDates.ts`), in the words a company reads them in.
  const dates = jobDatesInWords(view.dates);
  if (!rows.length && !robots && !dates) return null;
  // The job's summary line, as companies see it beside these words (owner, 2026-11-29), only beside words they read.
  const summary = view.sentence && "text" in view.sentence && isCompaniesReadSummary(view.summary) ? view.summary : null;
  const removedNote = !summary && sentenceText !== null && removedFor === sentenceText;
  // The section's title in the job page's one heading style, and the words in its one card (owner, 2026-12-01).
  return <JobSection id={sectionId} title={COMPANIES_READ_TITLE} className="site-companies-read">
    <div className="jp-card">
      <dl className="company-response-facts">
        {/* The description, folded after about six lines as the company's page folds it (owner, 2026-11-30). */}
        {rows.map(([label, item]) => <div key={label}><dt>{label}</dt>
          <dd>{"text" in item ? label === COMPANIES_READ_SENTENCE_LABEL ? <SentenceWithDetails text={item.text} /> : `“${item.text}”`
            : "limit" in item ? COMPANIES_READ_LIMIT
            : item.checkFailed ? COMPANIES_READ_NOT_CHECKED : COMPANIES_READ_PENDING}</dd></div>)}
        {dates && <div key="dates"><dt>{dates.label}</dt><dd>{dates.value}</dd></div>}
        {robots && <div key="robots"><dt>{robots.label}</dt><dd>{robots.value}</dd></div>}
      </dl>
      {summary && <SiteSummaryLine summary={summary} token={token} onChanged={onChanged}
        onRemoved={() => setRemovedFor(sentenceText)} />}
      {removedNote && <p className="summary-line-note" role="status">{SUMMARY_LINE_REMOVED}</p>}
      <p className="bare-helper">{COMPANIES_READ_LINE}</p>
    </div>
  </JobSection>;
}

/**
 * The summary line on the site's own page, with its one press (owner, 2026-11-29): "Wrong? Remove it" removes it for
 * every company at once, for this exact sentence (`POST /api/site-task-brief/:token/summary-line/remove`). A correction,
 * not a share setting: nothing else about the job changes.
 */
function SiteSummaryLine({ summary, token, onChanged, onRemoved }: { summary: CompaniesReadSummary; token?: string;
  onChanged?: () => void; onRemoved?: () => void }) {
  const [state, setState] = useState<"shown" | "removing" | "removed" | "failed">("shown");
  useEffect(() => { setState("shown"); }, [summary.key]);
  if (state === "removed") return <p className="summary-line-note" role="status">{SUMMARY_LINE_REMOVED}</p>;
  async function remove() {
    if (!token) return;
    setState("removing");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/summary-line/remove`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ key: summary.key }),
      });
      if (!response.ok) throw new Error("not removed");
      setState("removed");
      onRemoved?.();
      onChanged?.();
    } catch { setState("failed"); }
  }
  return <SummaryLine fields={summary} label={SUMMARY_LINE_SITE_LABEL}>
    {token && <button type="button" className="summary-line-remove" onClick={remove} disabled={state === "removing"}>{SUMMARY_LINE_REMOVE}</button>}
    {state === "failed" && <p className="summary-line-note" role="alert">{SUMMARY_LINE_REMOVE_FAILED}</p>}
  </SummaryLine>;
}

/*
 * The site's job page below its title, bare bones (frame of 2026-11-12). Three sections, in order: where the job
 * stands with deployment companies, the first look on paper, and the simulation of the site. Every line here is a
 * constant, or a short line chosen by the data that makes it true; each says why beside it.
 */
/**
 * Sharing is the service (2026-11-12). This line opened a shared job's section until the owner moved it out of the site's
 * view with the counts of views, responses and sends (2026-12-01): it is no longer shown, and tests use it to say so.
 */
export const SHARED_LINE = "Posted for approved deployment companies";
/** Listed, but no approved deployment company can see jobs yet: the page does not say posted (finding L1-N1). */
export const NO_COMPANY_CAN_SEE_LINE = "Your job is ready for deployment companies, but no approved company can see it yet.";
export const PREPARING_TO_SHARE_LINE = "Companies will see your job once the video and job details are ready.";
/** Shared, but not in front of companies right now: Blueprint's hold, a rights hold, or the site closed it. */
export const NOT_VISIBLE_LINE = "Your job is not visible to companies right now.";
/** An older job (agreed to a statement before 2026-11-12): one line, then the v4 sentence and its button (PACKAGE_D D1.3, 17:15Z). */
export const OLDER_JOB_LINES = "Not shared yet.";
/** The button under the recording statement v4 on the job page: "By sending, you agree …" reads right beside it. */
export const OLDER_JOB_AGREE = "Agree and send my job";
export const OLDER_JOB_FAILED = "We could not save your agreement just now. Try again shortly.";
/** No statement that shares the job was given, and none is offered here (the job's video comes first). */
export const NOT_SHARED_YET = "Your job is not shared with any company yet.";
/** A withdrawn job, or a closed one whose summary is not visible (review, 2026-11-12). */
export const NOTHING_IS_SHARED = "Nothing is shared.";
export const READING_HELPER = "Your job page shows it when it is ready.";
export const EDIT_JOB_LABEL = "Change my job description";
export const NEW_VIDEO_LABEL = "Send a new video";
/** The reader's "we could not tell the kind of job" line, in plain words; said whenever the server says it. */
export const KIND_UNKNOWN_LINE = "We couldn't tell exactly what the job is, so we only checked picking up and putting down.";
/** Under "Why this robot": the first look is a check of the machine; how it is run is set up when it is installed. */
export const ROBOT_NOT_SOFTWARE = "This is the first look: it looks at the robot's reach, strength and track record, not the software that runs it.";
/** The section titles. */
/** Owner, 2026-11-23: companies apply, and the site sees its applicants and accepts the ones it wants to meet. */
export const SECTION_COMPANIES = "Applicants";
export const SECTION_FIRST_LOOK = "First look";
export const SECTION_SIMULATION = "Simulation of your site";
/** The simulation's own lines, by the phase. */
export const VIEW_SIMULATION_LABEL = "View the simulation of your site";
export const doneMeans = (rule: string) => `Done means: ${rule.trim().replace(/[.!?]+$/, "")}.`;

/** A date in words. A bare `YYYY-MM-DD` is read as that calendar day, whatever the viewer's time zone. */
function dateInWords(value: string): string {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

const SURE: Readonly<Record<AnswerConfidenceLevel, { filled: 1 | 2 | 3; word: string }>> = {
  low: SURENESS_STEPS[0], fair: SURENESS_STEPS[1], good: SURENESS_STEPS[2],
};

/** A check that holds, said plainly; a check not settled is a question, never a tick. A failed check never reaches the pick. */
const CHECK_PASS: Readonly<Record<AnswerCheck["key"], string>> = { reach: "Reaches far enough", payload: "Strong enough", cycle_time: "Fast enough" };
const CHECK_OPEN: Readonly<Record<AnswerCheck["key"], string>> = {
  reach: "Can't tell yet if it reaches far enough", payload: "Can't tell yet if it is strong enough", cycle_time: "Can't tell yet if it is fast enough",
};

/** The track record in plain words, by its level, and whether the source names this model or only robots like it. */
export function evidenceTick(evidence: Pick<AnswerEvidence, "level" | "scope"> | undefined): string | null {
  if (!evidence) return null;
  const family = evidence.scope === "family";
  if (evidence.level === "production") return family ? "Robots like this are already used for jobs like this" : "Already used for jobs like this";
  if (evidence.level === "pilot") return family ? "Robots like this were tried at a customer for jobs like this" : "Tried at a customer for jobs like this";
  return family ? "Robots like this are sold for jobs like this" : "Sold for jobs like this";
}

/** A passed check with little to spare: the server ends its sentence with this (`TIGHT_FIT_SENTENCE`), or the card says so. */
export const isTight = (check: { text?: string; tight?: boolean }) =>
  check.tight === true || (typeof check.text === "string" && check.text.endsWith(` ${TIGHT_FIT_SENTENCE}`));

/** A reach check on a robot that moves measures how high and low the hand goes (`measure: "height"`). */
const HEIGHT_PASS = "Reaches high and low enough";
const HEIGHT_OPEN = "Can't tell yet if it reaches high and low enough";

export function ticksOf(checks: Array<Pick<AnswerCheck, "key" | "outcome"> & { text?: string; tight?: boolean; measure?: AnswerCheck["measure"] }>, evidence: Pick<AnswerEvidence, "level" | "scope"> | undefined) {
  const items: Array<{ key: string; state: BareTickState; text: string }> = checks
    .filter(check => check.outcome !== "fail")
    .map(check => {
      const height = check.key === "reach" && check.measure === "height";
      return { key: check.key, state: check.outcome === "pass" ? "yes" : "unsure",
        text: check.outcome === "pass" ? `${height ? HEIGHT_PASS : CHECK_PASS[check.key]}${isTight(check) ? ", only just" : ""}` : height ? HEIGHT_OPEN : CHECK_OPEN[check.key] };
    });
  const record = evidenceTick(evidence);
  return record ? [...items, { key: "evidence", state: "yes" as const, text: record }] : items;
}

/**
 * The one plain reason under "How sure are we?", from what the checks rest on: the sizes (reach, cycle) and the
 * weight (payload) estimated from the video, or the reach checked in the scene. Null when neither holds.
 */
export function sureReason(robot: AnswerRobot): string | null {
  const estimated = robot.checks.filter(check => check.estimated);
  // A reach check on a robot that moves measured heights, not the distance between the spots.
  const heights = estimated.some(check => check.key === "reach" && check.measure === "height");
  const sizes = estimated.some(check => (check.key === "reach" && check.measure !== "height") || check.key === "cycle_time");
  const weight = estimated.some(check => check.key === "payload");
  const what = [sizes ? "sizes" : null, heights ? "heights" : null].filter(Boolean).join(" and ");
  if (what && weight) return `We estimated the ${what} and weight from your video.`;
  if (what) return `We estimated the ${what} from your video.`;
  if (weight) return "We estimated the weight from your video.";
  // What was done: the spots were measured in the simulation of the site and set against the robot's published reach.
  // No robot software runs in the simulation (dropped 2026-11-14), so the words never sound like a test of a robot.
  if (robot.sceneChecked) return SCENE_REACH_REASON;
  return null;
}

/** Under "How sure are we?" when the reach came from the simulation of the site (outreach audit, 2026-11-27). */
export const SCENE_REACH_REASON = "We measured your spots in the simulation of your site and compared them with the robot's published reach.";

/** Lines that change what the answer covers: never moved to the details. */
export function scopeLines(answer: SiteAnswerView): string[] {
  return [...(answer.formNote ? [answer.formNote] : []),
    ...answer.unknowns.flatMap(line => line === UNKNOWN_JOB_KIND ? [KIND_UNKNOWN_LINE]
      : line === UNKNOWN_MULTI_STEP || line.startsWith(ALSO_INVOLVES_PREFIX) ? [line] : [])];
}

/** The short reason a job cannot be checked, by the server's own reason. */
function cannotLine(reason: string | null): string | null {
  if (!reason) return null;
  if (reason === REASON_UNSIZED) return "Your video didn't show the job clearly enough for us to measure it.";
  if (reason === REASON_DESCRIBED_CLEANING) return "From your description, the job is cleaning, which we can't check robots against yet.";
  if (reason.startsWith("From your video, the job looks like more than picking an object up and putting it down"))
    return "From your video, the job looks like more than picking something up and putting it down.";
  return reason;
}

type AnsweredEntry = Extract<SiteCompanyEntry, { kind: "answered" }>;

/**
 * An application at a glance, as the site reads it (owner, 2026-11-23): how the company charges, its estimate before a
 * site visit (labelled, never a quote), how many similar jobs it has done and what a visit must confirm, each only when
 * the company gave it. [label, value, label beside the value].
 */
function applicationGlance(entry: AnsweredEntry, estimateNote?: string | null): Array<[string, string, string | null]> {
  const details = entry.details ?? {};
  const estimate = estimateOf(entry);
  return [
    ...(details.chargeModel ? [["Charges", CHARGE_MODEL_LABELS[details.chargeModel], null] as [string, string, null]] : []),
    ...(estimate ? [["Estimate", estimate, SITE_ESTIMATE_LABEL] as [string, string, string]] : []),
    // An estimate taken out after the site saw one: the row stays, saying so.
    ...(!estimate && estimateNote ? [["Estimate", NOT_GIVEN, null] as [string, string, null]] : []),
    ...(details.similarJobs ? [["Similar jobs done", SIMILAR_JOBS_LABELS[details.similarJobs], null] as [string, string, null]] : []),
    ...(details.visitMustConfirm ? [["A visit must confirm", details.visitMustConfirm, null] as [string, string, null]] : []),
  ];
}

const NOT_GIVEN = "Not given";
/** The estimate in words ("$4,000 to $6,000 a month"), or null when the answer gives none. */
const estimateOf = (entry: AnsweredEntry) => {
  const details = entry.details ?? {};
  return details.chargeModel && details.estimate ? estimateInWords(details.chargeModel, details.estimate) : null;
};

/** The site accepted this company: the introduction is made or on its way. */
const accepted = (entry: AnsweredEntry) => Boolean(entry.company || entry.introducedAtIso || entry.introductionPending);
/** The site can still accept this company, or already did (stress test, 2026-11-24: a company whose introduction was
 * cancelled and can no longer be accepted stayed in the table as if it could). */
const comparable = (entry: AnsweredEntry) => INTRODUCIBLE_RESPONSE_STATES.includes(entry.state) && (entry.canIntroduce === true || accepted(entry));

/** Beside an estimate that changed: the one before, and whether the site had accepted the company by then. */
export const estimateChangedSinceLooked = (before: string) => `Changed since you last looked. It was ${before}.`;
export const estimateChangedAfterAccept = (before: string) => `Changed after you accepted. It was ${before}.`;
export const ESTIMATE_ADDED_AFTER_ACCEPT = "Given after you accepted.";
export const answerUpdatedAfterAccept = (date: string) => `They updated their answer on ${date}, after you accepted.`;

/**
 * The applicants side by side, when two or more can be accepted or were (owner, 2026-11-23: "how simple will it be to
 * decide?"): one row each, the same columns, "Not given" where a company left a field out, "Accepted" beside a company
 * already accepted. A company that can no longer be accepted is left out; it stays in the list below with its answer.
 * Accepting several is fine: the choice that matters comes after the visits. Below the phone breakpoint each row is a
 * card (`marketplace-jobs.css`); the explicit roles keep it a table for screen readers when the CSS stacks it.
 */
function CompareApplicants({ entries, estimateNotes }: { entries: AnsweredEntry[]; estimateNotes: Readonly<Record<string, string>> }) {
  const applied = entries.filter(comparable);
  if (applied.length < 2) return null;
  // "How they'd handle it" and "Needs to confirm" (design 2026-12-14, "A proposed approach"): the company's words as its
  // card shows them, clamped here with the whole on the card, and its "what a visit must confirm". No column for anything
  // companies are not asked.
  const columns = ["How they'd handle it", "Charges", "Estimate", "Similar jobs done", "Earliest start", "Needs to confirm"] as const;
  // The box scrolls sideways where the table is wider than the card (a tablet): a named region the keyboard can reach,
  // so it can be scrolled without a mouse (axe: scrollable-region-focusable).
  return <div className="site-compare" role="region" aria-label="Compare applicants" tabIndex={0}>
    <table aria-label="Compare applicants" role="table">
      <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Applicant</th>
        {columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead>
      <tbody role="rowgroup">{applied.map(entry => {
        const details = entry.details ?? {};
        const note = estimateNotes[entry.alias];
        const words = typeof entry.reason === "string" && entry.reason.trim() ? entry.reason.trim() : null;
        const cells: Record<(typeof columns)[number], ReactNode> = {
          "How they'd handle it": words ? <span className="site-compare-approach">{words}</span>
            : entry.wordsPending === true ? COMPANY_WORDS_BEING_PREPARED : entry.wordsLimit === true ? COMPANY_WORDS_LIMIT : NOT_GIVEN,
          Charges: details.chargeModel ? CHARGE_MODEL_LABELS[details.chargeModel] : NOT_GIVEN,
          Estimate: <>{estimateOf(entry) ?? NOT_GIVEN}{note && <span className="site-estimate-changed">{note}</span>}</>,
          "Similar jobs done": details.similarJobs ? SIMILAR_JOBS_LABELS[details.similarJobs] : NOT_GIVEN,
          "Earliest start": details.startWindow ? COMPANY_START_LABELS[details.startWindow] : NOT_GIVEN,
          "Needs to confirm": details.visitMustConfirm?.trim() || NOT_GIVEN,
        };
        return <tr key={entry.alias} role="row">
          <th scope="row" role="rowheader"><span className="site-compare-name"><CompanyMark name={shownName(entry)} size={24} />{shownName(entry)}</span>{accepted(entry) && <span className="site-compare-accepted">Accepted</span>}</th>
          {columns.map(column => <td key={column} role="cell" data-label={column}><span>{cells[column]}</span></td>)}
        </tr>;
      })}</tbody>
    </table>
    <p className="bare-helper">{ESTIMATES_NOT_CHECKED} You can accept as many as you like and choose after meeting them.</p>
  </div>;
}

/**
 * The estimates this browser last showed the site, and the ones it showed when the site pressed Accept, so a change is
 * said beside the estimate (stress test, 2026-11-24: an estimate raised after the introduction updated silently).
 * Per viewer and per job (localStorage, keyed by a short hash of the link, never the link): the estimate in words and
 * the alias letter, nothing else of the company. Storage that throws or is empty only means no change can be said.
 */
const estimateStoreKey = (token: string) => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < token.length; index += 1) hash = Math.imul(hash ^ token.charCodeAt(index), 0x01000193);
  return `blueprint.siteEstimates.${(hash >>> 0).toString(36)}`;
};
type EstimateMemory = Record<string, { seen?: string; accepted?: string }>;
function readEstimateMemory(token: string): EstimateMemory {
  try {
    const raw = JSON.parse(window.localStorage.getItem(estimateStoreKey(token)) ?? "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as EstimateMemory : {};
  } catch { return {}; }
}
function writeEstimateMemory(token: string, memory: EstimateMemory) {
  try { window.localStorage.setItem(estimateStoreKey(token), JSON.stringify(memory)); } catch { /* nothing to say next time */ }
}

/**
 * One line per alias whose estimate changed: after Accept first (what this browser showed when Accept was pressed), else
 * since the site last looked (the earlier visit's estimate, or the first one this visit showed). A first estimate where
 * there was none is not a change, unless the site had already accepted the company.
 */
function useEstimateNotes(token: string, entries: AnsweredEntry[]) {
  const memory = useRef<EstimateMemory | null>(null);
  memory.current ??= readEstimateMemory(token);
  // What the site saw before this visit, fixed for the visit, so a change stays said while the page polls.
  const baseline = useRef<Record<string, string> | null>(null);
  baseline.current ??= Object.fromEntries(Object.entries(memory.current)
    .filter(([, value]) => typeof value?.seen === "string").map(([alias, value]) => [alias, value.seen!]));
  const notes: Record<string, string> = {};
  for (const entry of entries) {
    const now = estimateOf(entry) ?? NOT_GIVEN;
    const before = baseline.current[entry.alias] ??= now;
    // Only while the company is accepted: an introduction cancelled since is not "after you accepted" any more. The
    // server's record of the estimate at Accept first (`acceptedEstimate`), else what this browser showed then.
    const atAccept = !accepted(entry) ? undefined : entry.acceptedEstimate !== undefined
      ? (entry.acceptedEstimate ? estimateInWords(entry.acceptedEstimate.chargeModel, entry.acceptedEstimate.estimate) ?? NOT_GIVEN : NOT_GIVEN)
      : memory.current[entry.alias]?.accepted;
    if (atAccept && atAccept !== now) notes[entry.alias] = atAccept === NOT_GIVEN ? ESTIMATE_ADDED_AFTER_ACCEPT : estimateChangedAfterAccept(atAccept);
    else if (!atAccept && before !== now && before !== NOT_GIVEN) notes[entry.alias] = estimateChangedSinceLooked(before);
  }
  const shown = entries.map(entry => `${entry.alias}=${estimateOf(entry) ?? NOT_GIVEN}`).join("|");
  useEffect(() => {
    const stored = memory.current!;
    for (const entry of entries) stored[entry.alias] = { ...stored[entry.alias], seen: estimateOf(entry) ?? NOT_GIVEN };
    if (entries.length) writeEstimateMemory(token, stored);
  }, [token, shown]);
  const rememberAccept = (alias: string) => {
    const entry = entries.find(item => item.alias === alias);
    if (!entry || !memory.current) return;
    memory.current[alias] = { ...memory.current[alias], accepted: estimateOf(entry) ?? NOT_GIVEN };
    writeEstimateMemory(token, memory.current);
  };
  return { notes, rememberAccept };
}

/** The applicant as the site reads it: the company's name when its answer shows it (`applicant`), else its alias. */
const shownName = (entry: AnsweredEntry) => entry.applicant?.name ?? entry.alias;

/** A company's details after an introduction: what the site was given, nothing more. */
function IntroducedDetails({ entry }: { entry: AnsweredEntry }) {
  const company = entry.company!;
  const website = typeof company.website === "string" && /^https?:\/\//i.test(company.website) ? company.website : null;
  // The company's own calendar page, given with its contact details through the introduction (owner, 2026-11-28).
  const booking = typeof company.bookingUrl === "string" && /^https:\/\//i.test(company.bookingUrl) ? company.bookingUrl : null;
  return <div className="site-job-introduced">
    <BareLead>{introducedOn(company.name, entry.introducedAtIso ? dateInWords(entry.introducedAtIso) : "",
      isIntroductionPath(entry.introductionPath) ? entry.introductionPath : "accepted")}</BareLead>
    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {company.contactName && <li>{company.contactName}</li>}
      <li><a className="ms-text-link" href={`mailto:${company.email}`}>{company.email}</a></li>
      {website && <li><a className="ms-text-link" href={website} target="_blank" rel="noreferrer noopener">{website}</a></li>}
    </ul>
    {booking && <a className="ms-button site-job-book" href={booking} target="_blank" rel="noreferrer noopener">
      <CalendarDays size={16} aria-hidden="true" />{bookCallLabel(company.name)}</a>}
  </div>;
}

/** A date in the tracker, short enough to sit on one line under its step ("Dec 1, 2026"). */
function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Where the job stands, as a shipment tracker shows a load: six steps, each done, current or not yet. A step ahead is
 * "not yet", never "to come": nothing promises a response, a visit or a deployment.
 *
 * Each step shows its label, and its date or short count once done; what is true now is one line under the tracker, not
 * wrapped text under a step (owner, 2026-12-01). With no response yet that line is only "No responses yet." (the same
 * sentence as the home page's example job): how many companies the job went to and how many opened it are Blueprint's,
 * not the site's (owner, 2026-12-01: "we don't need to tell them everything").
 */
export function JobTracker({ sharing, activity, part = "both" }: { sharing: JobSharing; activity: SiteCompanyActivity | undefined;
  /** The steps and the line under them (default), or one of the two: the described job's page draws the steps in its side
   *  column (Bench's "Job progress", 2026-12-11) and keeps the line under Applicants. */
  part?: "both" | "steps" | "now" }) {
  const read = isSiteCompanyActivity(activity) ? activity : undefined;
  const steps = jobTrackerSteps(sharing, read);
  const current = steps.find(step => step.state === "current");
  const answered = (read?.entries ?? []).some(entry => entry.kind === "answered");
  // An application to accept is drawn above the tracker (S2-6), with its button: the line under the tracker does not
  // point the site at it again.
  const acceptAbove = current?.key === "introduced" && (read?.entries ?? []).some(entry => entry.kind === "answered"
    && entry.canIntroduce === true && entryWaitsOnSite(entry));
  const now = sharing.state === "visible" && !answered ? NO_RESPONSES_YET : acceptAbove ? null : current?.detail ?? null;
  return <>
    {part !== "now" && <ol className="site-job-tracker" aria-label="Where your job stands">
      {steps.map(step => <li key={step.key} className={`site-job-tracker-${step.state}`} aria-current={step.state === "current" ? "step" : undefined}>
        <span className="site-job-tracker-dot" aria-hidden="true" />
        <span className="site-job-tracker-label">{step.label}<span className="sr-only">{step.state === "done" ? " (done)"
          : step.state === "current" ? " (now)" : " (not yet)"}</span></span>
        {step.state === "done" && step.detail && <span className="site-job-tracker-detail">{step.detail}</span>}
        {step.atIso && <time className="site-job-tracker-date" dateTime={step.atIso}>{shortDate(step.atIso)}</time>}
      </li>)}
    </ol>}
    {part !== "steps" && now && <p className="jp-tracker-now">{now}</p>}
  </>;
}

/**
 * After an introduction, the site says how it went: a visit happened, a pilot was agreed. Blueprint cannot see either,
 * so only this press records one, with the date it was pressed; "Undo" takes it back.
 */
function IntroductionProgress({ token, entry, onChanged }: { token: string; entry: AnsweredEntry; onChanged?: () => void }) {
  const [progress, setProgress] = useState(entry.progress ?? {});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { setProgress(entry.progress ?? {}); }, [entry.progress?.visitAtIso, entry.progress?.pilotAtIso]);
  async function mark(step: "visit" | "pilot", done: boolean) {
    if (busy) return;
    setBusy(step); setError("");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/introductions/progress`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ alias: entry.alias, step, done }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(typeof result?.error === "string" ? result.error : PROGRESS_FAILED);
      setProgress(result.progress ?? {});
      onChanged?.();
    } catch (failure) { setError(failure instanceof Error && failure.message ? failure.message : PROGRESS_FAILED); }
    finally { setBusy(null); }
  }
  return <div className="site-job-progress" role="group" aria-label={`How it went with ${shownName(entry)}`}>
    {(["visit", "pilot"] as const).map(step => {
      const at = step === "visit" ? progress.visitAtIso : progress.pilotAtIso;
      return at ? <p key={step} className="site-job-progress-done">
        <span>{PROGRESS_MARK[step].done(dateInWords(at))}</span>
        <button type="button" className="ms-inline-link" disabled={busy !== null} onClick={() => void mark(step, false)}
          aria-label={`${PROGRESS_UNDO}: ${PROGRESS_MARK[step].done(dateInWords(at))}`}>{PROGRESS_UNDO}</button>
      </p> : <button key={step} type="button" className="site-job-progress-mark" disabled={busy !== null}
        onClick={() => void mark(step, true)}>{busy === step ? "Saving…" : PROGRESS_MARK[step].press}</button>;
    })}
    {error && <p role="alert">{error}</p>}
  </div>;
}

/**
 * Under the section's sentence: the one line for the automatic send, each send recorded by hand and each answer, by
 * alias only ("Company A"), in the order they came, with why: the company's words as the server gives them (its name,
 * email, website and any link already taken out), or, for an answer that is not a yes with no words to show, that no
 * reason can be shown. Beside each company that answered Interested and can be introduced, "Introduce us" and the
 * sentence saying what it shares; beside one that would need something, that an introduction follows a change of its
 * answer. After an introduction, that company's name and contact details, and only that company's.
 */
function AnswerReason({ entry, estimateNote, offerShown = false }: { entry: AnsweredEntry; estimateNote?: string | null;
  /**
   * The card carries the company's offer (`ApplicantOffer`), whose terms say what the site pays and when it could start:
   * the application's own "Charges", estimate and earliest start are not shown beside them, so the card has one price
   * line from one source (walk 2026-12-02, F3: "Charges: Not decided yet" in one card, "Cost to you: Free" in the other).
   */
  offerShown?: boolean }) {
  const reason = typeof entry.reason === "string" && entry.reason.trim() ? entry.reason.trim() : null;
  const verified = entry.details?.verified ?? (entry.state.startsWith("tested_") ? reason : null);
  const start = !offerShown && entry.details?.startWindow && COMPANY_START_LABELS[entry.details.startWindow];
  const glance = applicationGlance(entry, estimateNote).filter(([label]) => !offerShown || (label !== "Charges" && label !== "Estimate"));
  return <>
    {(verified || start || glance.length > 0) && <dl className="company-response-facts">
      {glance.map(([label, value, hint]) => <div key={label}><dt>{label}</dt><dd>{value}
        {hint && <span className="bare-helper site-estimate-label"> {hint}</span>}
        {label === "Estimate" && estimateNote && <span className="site-estimate-changed">{estimateNote}</span>}</dd></div>)}
      {verified && <div><dt>What they checked</dt><dd>{verified}</dd></div>}
      {start && <div><dt>Earliest start</dt><dd>{start}</dd></div>}
    </dl>}
    {/* Their words are being prepared: said plainly, never "No reason shared." while they exist. */}
    {entry.wordsPending === true && <p className="bare-helper site-job-company-reason" role="status">{COMPANY_WORDS_BEING_PREPARED}</p>}
    {/* Held at a limit: said as it is, never "being prepared" (a review of PR #1437). */}
    {entry.wordsLimit === true && <p className="bare-helper site-job-company-reason">{COMPANY_WORDS_LIMIT}</p>}
    {!(entry.state.startsWith("tested_") && verified) && !(entry.state === "needs_something" && entry.question) &&
      (reason ? <p className="bare-helper site-job-company-reason">{companyReason(reason)}</p>
        : !INTRODUCIBLE_RESPONSE_STATES.includes(entry.state) && entry.wordsPending !== true && entry.wordsLimit !== true
          && <p className="bare-helper site-job-company-reason">{NO_REASON_SHOWN}</p>)}
    {MAY_CHANGE_RESPONSE_STATES.includes(entry.state) && !entry.question && !entry.company && !entry.introducedAtIso
      && !entry.introductionPending && <p className="bare-helper">{introductionIfChanged(shownName(entry))}</p>}
  </>;
}

/** `alias` is the company's letter on this job, which the route takes; `name` is the company as the site reads it. */
function ReplyQuestion({ token, alias, name, question, onChanged }: { token: string; alias: string; name: string;
  question: NonNullable<AnsweredEntry["question"]>; onChanged?: () => void }) {
  const [answer, setAnswer] = useState("");
  const [saved, setSaved] = useState(question.answer);
  // Sent, and its names and contact details are still being taken out: the company does not read it yet.
  const [savedPending, setSavedPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shownAnswer = question.answer ?? saved;
  const replied = Boolean(shownAnswer) || question.answerPending === true || savedPending;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || answer.trim().length < 2) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/clarifications`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ alias: alias.replace(/^Company /, ""), questionId: question.id, answer: answer.trim() }),
      });
      const result = await response.json();
      if (!response.ok || (typeof result.answer !== "string" && result.pending !== true))
        throw new Error(result.error || "Your answer could not be saved. Try again.");
      // The server answers with the reply as the company reads it, or says it is still being prepared.
      if (typeof result.answer === "string") setSaved(result.answer); else setSavedPending(true);
      onChanged?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your answer could not be saved. Try again.");
    } finally { setBusy(false); }
  }
  // The reply date (three days after the question): a date to aim for, never a lock (`REPLY_WINDOW_MS`).
  const by = !replied && question.replyByIso ? question.replyByIso : null;
  const passed = by !== null && Date.parse(by) <= Date.now();
  return <div className="company-question">
    <dl className="company-response-facts">
      <div><dt>What they need to know</dt><dd>{question.text}</dd></div>
      {shownAnswer && <div><dt>Your reply</dt><dd>{shownAnswer}</dd></div>}
    </dl>
    {/* Exactly what the company reads of the reply (2026-11-24), or that it does not read it yet. */}
    {shownAnswer && <p className="bare-helper">{replyAsReadLine(name)}</p>}
    {!shownAnswer && replied && (question.answerLimit === true ? <p className="bare-helper">{replyLimitLine(name)}</p>
      : <p className="bare-helper" role="status">{replyPendingLine(name)}</p>)}
    {by && <p className={passed ? "bare-helper site-reply-date-passed" : "bare-helper"}>
      {passed ? REPLY_DATE_PASSED(dateInWords(by)) : replyByLine(dateInWords(by))}</p>}
    {!replied && <details>
      <summary className="bare-inline-link">Reply</summary>
      <form className="ms-form" onSubmit={submit}>
        <label>Your reply<textarea rows={2} minLength={2} maxLength={SITE_CLARIFICATION_LIMIT} required value={answer}
          onChange={event => setAnswer(event.target.value)} /></label>
        <p className="bare-helper">Blueprint shares this reply with {name} and keeps your contact details private.</p>
        <button type="submit" className="ms-button" disabled={busy}>{busy ? "Saving…" : "Send reply"}</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>}
    {(saved || savedPending) && !question.answer && <p className="bare-helper" role="status">Reply sent.</p>}
  </div>;
}

/**
 * The section's lines (see `AnswerReason` for each answer's why). What waits on the site comes first (owner, 2026-11-30;
 * friction audit S2-6): an application to Accept (a company that sent its offer applied too) and a question to Reply to,
 * in their own list, above the stepper (`tracker`), the section's line (`lead`), the counts, the comparison table and the
 * rest of the entries (the companies already met, the other answers, the sends), each list in date order.
 *
 * One card per company (walk 2026-12-02, F3): a company whose offer the page shows and that sent it, was asked for it, or
 * applied while it fits (`offerOfApplicant`) has its offer drawn in its own card (`ApplicantOffer`): the offer's terms in
 * place of the application's price line, and the offer's one press, "Accept this offer", in place of Accept. Its tag says
 * what it did: "Sent its offer", "Confirmed your request" or "Applied" (`siteResponseTag`, S2). The comparison table is of
 * the other applications.
 */
function CompanyEntries({ token, activity, onIntroduced, tracker = null, lead = null, pilot = null, recordApart = false }: { token: string;
  activity: SiteCompanyActivity | undefined;
  /** The offers that fit (`SitePilotOffers`): a company's offer is drawn in its own card (`offerOfApplicant`, F3). */
  pilot?: SitePilotOffers | null;
  /** Whether companies can see the job now (kept for the callers; the section's counts that read it are gone). */
  posted: boolean;
  onIntroduced?: () => void;
  /** The stepper, drawn under what waits on the site. */
  tracker?: ReactNode;
  /** The section's line, drawn under the stepper. */
  lead?: ReactNode;
  /** The page draws each agreed deployment's record in its own chapter (`DeploymentRecords`): not in the company's card. */
  recordApart?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  // A refusal or failure of Accept, with the answer it was pressed beside (`atIso`): it stays said while that answer is
  // shown, or while the company cannot be accepted, and goes once the company can be accepted on a newer answer.
  // A refusal for an answer that changed stays said on the newer answer too, until the next press.
  const [errors, setErrors] = useState<Record<string, { message: string; atIso: string; changed?: boolean }>>({});
  // The sentence the server said is true for this job when it refused another (`statement_not_current`): shown until
  // the job's page reads a sentence of its own again, so a page that could not tell never loops on "reload".
  const [statementOverride, setStatementOverride] = useState<{ version: string; read: string | undefined } | null>(null);
  const [requested, setRequested] = useState<string[]>([]);
  const answered = isSiteCompanyActivity(activity)
    ? activity.entries.filter((entry): entry is AnsweredEntry => entry.kind === "answered") : [];
  const { notes: estimateNotes, rememberAccept } = useEstimateNotes(token, answered);
  // The "we are emailing you" line holds only until the server reads the introduction back. Once it no longer offers the
  // button, the request is on record, so a later cancellation that may be asked again shows the button again.
  useEffect(() => {
    if (!isSiteCompanyActivity(activity)) return;
    setRequested(current => current.filter(alias => activity.entries.some(entry =>
      entry.kind === "answered" && entry.alias === alias && entry.canIntroduce === true)));
  }, [activity]);
  if (!isSiteCompanyActivity(activity)) return (tracker || lead) ? <div className="jp-card jp-tracker-card">{lead}{tracker}</div> : null;
  // The sentence beside Accept that is true for this job, as the server chose it; the press sends its version.
  const readVersion = isIntroductionStatementVersion(activity.introductionStatementVersion)
    ? activity.introductionStatementVersion : undefined;
  const statementVersion = statementOverride && statementOverride.read === readVersion ? statementOverride.version
    : readVersion ?? INTRODUCTION_REQUEST_STATEMENT_VERSION;
  const errorFor = (entry: AnsweredEntry) => {
    const error = errors[entry.alias];
    return error?.message && (error.atIso === entry.atIso || entry.canIntroduce !== true || error.changed) ? error.message : null;
  };
  async function introduce(alias: string, atIso: string) {
    if (busy) return;
    setBusy(alias); setErrors(current => ({ ...current, [alias]: { message: "", atIso } }));
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/introductions`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        // The version of the sentence shown beside the button: pressing it is the agreement it records. With it, the
        // time of the answer shown beside it, so the server records the estimate this page showed, or refuses.
        body: JSON.stringify({ alias: alias.replace(/^Company /, ""), statementVersion, answerAtIso: atIso }),
      });
      const result = await response.json().catch(() => null);
      // This browser has not opened a link we emailed for the job (owner, 2026-11-30): said beside this company's button,
      // nothing recorded, so the page is not read again and the button stays.
      if (result?.code === SITE_PROOF_REQUIRED_CODE) {
        setErrors(current => ({ ...current, [alias]: { atIso, message: SITE_PROOF_REQUIRED } }));
        return;
      }
      if (response.status === 409 || response.status === 400) {
        setErrors(current => ({ ...current, [alias]: { atIso, changed: result?.reason === "answer_changed",
          message: isIntroductionRefusalReason(result?.reason)
            ? INTRODUCTION_REFUSAL_SENTENCES[result.reason as keyof typeof INTRODUCTION_REFUSAL_SENTENCES]
            : result?.code === "introduction_statement_changed" ? INTRODUCTION_STATEMENT_CHANGED : INTRODUCTION_FAILED } }));
        if (result?.code === "introduction_statement_changed" && isIntroductionStatementVersion(result?.statementVersion))
          setStatementOverride({ version: result.statementVersion, read: readVersion });
        // A refusal means this page is out of date (stress test, 2026-11-24: a company changed to "Not a fit" while the
        // page still offered Accept): read the job again, so the entry shows the company's answer as it is now.
        onIntroduced?.();
        return;
      }
      if (!response.ok || result?.ok !== true) throw new Error(INTRODUCTION_FAILED);
      rememberAccept(alias);
      setRequested(current => [...current, alias]);
      onIntroduced?.();
    } catch { setErrors(current => ({ ...current, [alias]: { message: INTRODUCTION_FAILED, atIso } })); }
    finally { setBusy(null); }
  }
  // "Introduce us" is offered beside each answer the server says can be introduced (`interested`, or a stored
  // `tested_can_do`, E9), with no limit per job (owner, 2026-11-12).
  // What waits on the site, then the rest, each in date order (S2-6). An email about one company's answer opens the page
  // with that company's card first, its Accept the first in view (owner, 2026-12-02; `withApplicantFirst`).
  const first = typeof window === "undefined" ? null : applicantFirstOf(window.location.search);
  const isFirst = (entry: SiteCompanyActivity["entries"][number]) => first !== null
    && (entry.alias === `Company ${first}` || entry.alias === first);
  const waiting = activity.entries.filter(entryWaitsOnSite).sort((a, b) => Number(isFirst(b)) - Number(isFirst(a)));
  // A send recorded by hand ("Sent to Company A on …") is the itemised form of the count of companies the job went to:
  // moved out of the site's view with it (owner, 2026-12-01). Every answer stays.
  const rest = activity.entries.filter(entry => entry.kind === "answered" && !entryWaitsOnSite(entry));
  // One card per company (walk 2026-12-02, F3): the offer a company's card carries, drawn in it and nowhere else.
  const offerOf = (entry: AnsweredEntry) => offerOfApplicant(entry, pilot);
  const entryItem = (entry: SiteCompanyActivity["entries"][number], index: number) => {
    // Only answers are listed (a send recorded by hand left the site's view on 2026-12-01).
    if (entry.kind !== "answered") return null;
    const offer = offerOf(entry);
    // Terms agreed with this company: the deployment record leads its entry (spec 2026-12-09, "The deployment record").
    const deploymentAgreed = Boolean(entry.finalTerms && entry.company && agreedFinalTerms(entry.finalTerms.versions));
    const answeredOn = <p className="site-company-reply-date">Answered <time dateTime={entry.atIso}>{dateInWords(entry.atIso)}</time></p>;
    // Changed after the introduction was made (the server's own times): said even when this browser holds no earlier
    // estimate to compare.
    const updatedAfter = !estimateNotes[entry.alias] && entry.introducedAtIso && entry.atIso > entry.introducedAtIso
      ? <p className="bare-helper site-estimate-changed">{answerUpdatedAfterAccept(dateInWords(entry.atIso))}</p> : null;
    const accept = entry.company || entry.canIntroduce !== true ? null : requested.includes(entry.alias)
      ? <p className="bare-helper" role="status">{introductionRequested(shownName(entry))}</p>
      : <BareButton onClick={() => void introduce(entry.alias, entry.atIso)} disabled={busy !== null} helper={introduceSentence(shownName(entry), statementVersion)}>
        {busy === entry.alias ? "Asking…" : INTRODUCE_LABEL}
      </BareButton>;
    const lines = <>
      <AnswerReason entry={entry} estimateNote={offer ? null : estimateNotes[entry.alias]} offerShown={Boolean(offer)} />
      {entry.question && <ReplyQuestion key={entry.question.id} token={token}
        alias={entry.alias} name={shownName(entry)} question={entry.question} onChanged={onIntroduced} />}
      {entry.company && typeof entry.company.name === "string" && typeof entry.company.email === "string"
        && <><IntroducedDetails entry={entry} /><IntroductionProgress token={token} entry={entry} onChanged={onIntroduced} /></>}
      {/* The site visit between meeting and final terms (owner, 2026-12-08). */}
      {entry.siteVisit && entry.company && <SiteVisitCard token={token} alias={entry.alias.replace(/^Company /, "")}
        company={shownName(entry)} view={entry.siteVisit} onChanged={onIntroduced} />}
      {/* The company's final terms and the site's three presses on them (owner, 2026-12-08). */}
      {entry.finalTerms && entry.company && <SiteFinalTermsCard token={token} alias={entry.alias.replace(/^Company /, "")}
        company={shownName(entry)} finalTerms={entry.finalTerms} marks={entry.deploymentMarks ?? []} onChanged={onIntroduced}
        recordShown={deploymentAgreed} />}
      {/* Asked, not made yet: the company's email has not been sent, so the site is told it is in progress (H2). */}
      {!entry.company && entry.introductionPending === true
        && <p className="bare-helper" role="status">{introductionRequested(shownName(entry))}</p>}
      {!entry.company && entry.introductionCancelled === true
        && <p className="bare-helper">{INTRODUCTION_CANCELLED}</p>}
      {/* Applied, and Blueprint's approval of the company was withdrawn since: why there is no Accept, said plainly. */}
      {!entry.company && entry.notApprovedNow === true && entry.canIntroduce !== true
        && <p className="bare-helper" role="status">{companyNotApprovedNow(shownName(entry))}</p>}
    </>;
    return <li key={`${entry.kind}-${entry.alias}-${entry.atIso}-${index}`}>
      <div className="site-company-response-title">
        <CompanyMark name={shownName(entry)} size={32} />
        {/* Spec 10: a row that shows the company's name, whose offer the page shows, opens the company's page. */}
        <h3>{entry.offerRef && /^p-[a-f0-9]{32}$/.test(entry.offerRef)
          ? <button type="button" className="pilot-offer-profile-link" aria-haspopup="dialog"
            onClick={() => openCompanyProfile(entry.offerRef!)}>{shownName(entry)}</button> : shownName(entry)}</h3>
        {/* What the company did: applied, sent its offer, or confirmed the site's request (S2). */}
        <span className={INTRODUCIBLE_RESPONSE_STATES.includes(entry.state) ? "opportunity-label-ready" : undefined}>
          {siteResponseTag(entry, offer?.request?.origin === "company")}
        </span>
      </div>
      {deploymentAgreed && entry.finalTerms && !recordApart && <SiteDeploymentRecord token={token} alias={entry.alias.replace(/^Company /, "")}
        company={entry.company?.name?.trim() || shownName(entry)} finalTerms={entry.finalTerms} marks={entry.deploymentMarks ?? []} onChanged={onIntroduced} />}
      {!offer && <DeploymentsAgreedLine deployments={entry.deployments} />}
      {/* The company's own statements in one line, beside its name (spec 2026-12-09). */}
      {entry.applicant && <StandsBehindLine standsBehind={entry.standsBehind} />}
      {entry.applicant?.website && !entry.company && <p className="site-company-website">
        <a className="ms-text-link" href={entry.applicant.website} target="_blank" rel="noreferrer noopener">{entry.applicant.website}</a></p>}
      {/* The company's offer in its own card: its terms and its one press, "Accept this offer" (F3); else the card's Accept. */}
      {offer ? <ApplicantOffer token={token} pilot={pilot!} offer={offer} onChanged={onIntroduced} answered={answeredOn} fallback={accept}
        met={Boolean(entry.company || entry.introductionPending || entry.introductionCancelled)} notApprovedNow={entry.notApprovedNow === true}>
        {updatedAfter}{lines}
      </ApplicantOffer> : <>{answeredOn}{updatedAfter}{lines}{accept}</>}
      {/* Kept after the page reads the job again, beside the company's answer as it is now. */}
      {/* Refused for lack of the emailed link's proof: the 6-digit code field and "Email me a code" where the page can take one (S-2). */}
      {errorFor(entry) && (errorFor(entry) === SITE_PROOF_REQUIRED ? <ProofRefusal retry={() => introduce(entry.alias, entry.atIso)} />
        : <p role="alert">{errorFor(entry)}</p>)}
    </li>;
  };
  // No counts of views or responses, and no count of the companies the job went to: the owner moved them out of the
  // site's view on 2026-12-01 ("we don't need to tell them everything — seems like some of the info should be internal
  // only/private"). Every response stays below: who will take the job, who will not, and why.
  return <>
    {waiting.length > 0 && <ul className="site-job-company-entries site-job-company-waiting" aria-label={WAITING_ON_YOU}>
      {waiting.map(entryItem)}
    </ul>}
    {(tracker || lead) && <div className="jp-card jp-tracker-card">{lead}{tracker}</div>}
    <CompareApplicants entries={answered.filter(entry => !offerOf(entry))} estimateNotes={estimateNotes} />
    {rest.length > 0 && <ul className="site-job-company-entries" aria-label="Company responses">{rest.map(entryItem)}</ul>}
  </>;
}

/** The name of the list of what waits on the site under Applicants (S2-6): read by a screen reader, not shown. */
export const WAITING_ON_YOU = "Waiting on you";

/** What the first look rests on, folded under "Why" with a chevron, closed until the site opens it. */
export const FIRST_LOOK_WHY = "Why";
/** The list of checks inside "Why": its own name, not "Why" a second time (heard by a screen reader, not shown). */
export const FIRST_LOOK_CHECKS_LABEL = "What was checked";
function FirstLookWhy({ children }: { children: ReactNode }) {
  return <details className="site-first-look-why">
    <summary><ChevronDown size={14} aria-hidden="true" className="site-first-look-why-chevron" />{FIRST_LOOK_WHY}</summary>
    {children}
  </details>;
}

/** One section of the page, headed, so each is its own region. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section className="site-answer-section" aria-labelledby={id}>
    <h2 className="bare-label" id={id}>{title}</h2>
    {children}
  </section>;
}

/**
 * Section 1: where the job stands with deployment companies, as the server decided it (`answer.sharing`, from the
 * predicate that decides what a company can see). Sharing is the service (2026-11-12): a job is shared because its
 * site accepted recording statement v4; there is no share button. A shared job says so, then the send line, the answers
 * and the introductions. An older job says what changed and offers v4 once, as the agreement that shares it.
 */
export function JobCompanyResponses({ token, sharing = { state: "not_shared", sharedAtIso: null }, activity, onChanged, ended = null,
  pilot = null, trackerApart = false, recordApart = false }: {
  token: string;
  sharing?: JobSharing;
  activity?: SiteCompanyActivity;
  onChanged?: () => void;
  ended?: "withdrawn" | "closed" | null;
  /**
   * The offers that fit the job (`SitePilotOffers`), as `PilotOffers` is given them with this same activity: a company's
   * offer is drawn in its own card here and left out there (one card per company, walk 2026-12-02, F3).
   */
  pilot?: SitePilotOffers | null;
  /** The page draws the tracker's steps elsewhere (`JobTracker part="steps"`): here only the line under them. */
  trackerApart?: boolean;
  /** The page draws each agreed deployment's record in its own chapter (`DeploymentRecords`): the cards leave it out. */
  recordApart?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  // The current recording statement, the same one "Add a video" shows (v6, or v8 once it is turned on:
  // `ADD_VIDEO_STATEMENT_V8`), and the version its press records: one pair, so the two cannot differ.
  const agreement = addVideoRecordingStatement();
  async function agree() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/self-capture/uploads/${encodeURIComponent(token)}/recording-consent`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        // The version of the exact sentence shown above the button.
        body: JSON.stringify({ granted: true, statementVersion: agreement.version }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(typeof result?.error === "string" ? result.error : OLDER_JOB_FAILED);
      setAgreed(true);
      onChanged?.();
    } catch (failure) { setError(failure instanceof Error && failure.message ? failure.message : OLDER_JOB_FAILED); }
    finally { setBusy(false); }
  }
  let body: ReactNode;
  // A withdrawn job shares nothing, and a closed one whose job is not visible says so plainly.
  const ends = ended === "withdrawn" || (ended === "closed" && sharing.state !== "visible");
  // The tracker, while the job is being posted or is posted; a withdrawn, closed or hidden job says so instead. It is drawn
  // under what waits on the site (S2-6), so the entries draw it.
  const tracked = !ends && (sharing.state === "visible" || sharing.state === "preparing");
  const tracker = tracked ? <JobTracker sharing={sharing} activity={activity} part={trackerApart ? "now" : "both"} /> : null;
  // Every state's lines sit in the job page's one card (owner, 2026-12-01).
  const card = (children: ReactNode) => <div className="jp-card jp-tracker-card">{children}</div>;
  if (ends) body = card(<BareLead>{NOTHING_IS_SHARED}</BareLead>);
  // An older job listed as its card only (owner, 2026-12-02): in front of companies as that card, said plainly; with an
  // older recording statement, the current one is offered under it, word for word, as it is below.
  else if (sharing.state === "visible" && sharing.card && !agreed)
    body = <CompanyEntries key={token} token={token} activity={activity} onIntroduced={onChanged} posted tracker={tracker} recordApart={recordApart} lead={<>
      <BareLead>{SITE_CARD_STATUS}</BareLead>
      <p className="bare-helper" data-testid="site-card-line">{SITE_CARD_LINE}</p>
      {sharing.olderStatement && <>
        <p className="bare-helper">{SITE_CARD_AGREE_LINE}</p>
        <BareButton onClick={() => void agree()} disabled={busy} helper={agreement.text}>{busy ? "Saving…" : OLDER_JOB_AGREE}</BareButton>
        {error && <p role="alert">{error}</p>}
      </>}
    </>} />;
  else if (sharing.state === "visible" || sharing.state === "preparing" || agreed) {
    // A posted job opens with the tracker alone: "Posted for approved deployment companies" was moved out of the site's
    // view with the counts (owner, 2026-12-01); the tracker's first step says it was posted, and when.
    const leadLine = sharing.state === "visible" ? (sharing.noCompanyCanSee ? NO_COMPANY_CAN_SEE_LINE : null) : sharing.videoReceived
      ? "Video received. We're preparing your job for posting."
      : sharing.videoReceived === false ? "Not posted yet." : PREPARING_TO_SHARE_LINE;
    // A site with another listed job is told, once, that companies see them side by side, without its name.
    const alsoSeen = sharing.state === "visible" && !sharing.noCompanyCanSee && sharing.otherListedJobs;
    body = <CompanyEntries key={token} token={token} activity={activity} onIntroduced={onChanged} posted={sharing.state === "visible"} pilot={pilot}
      tracker={tracker} recordApart={recordApart} lead={leadLine || alsoSeen ? <>
        {leadLine && <BareLead>{leadLine}</BareLead>}
        {alsoSeen && <p className="bare-helper">{SITE_ALSO_SEEN}</p>}
      </> : null} />;
  }
  else if (sharing.state === "not_visible") body = <CompanyEntries key={token} token={token} activity={activity} onIntroduced={onChanged}
    posted={false} pilot={pilot} recordApart={recordApart} lead={<BareNotice role="status">{NOT_VISIBLE_LINE}</BareNotice>} />;
  // A job outside the United States is saved and never listed: said once, here, and never that a video would post it.
  else if (sharing.outsideRegion) body = card(<BareLead>{captureRegionHeldNotice}</BareLead>);
  else if (sharing.olderStatement) body = card(<>
    <BareLead>{OLDER_JOB_LINES}</BareLead>
    <BareButton onClick={() => void agree()} disabled={busy} helper={agreement.text}>{busy ? "Saving…" : OLDER_JOB_AGREE}</BareButton>
    {error && <p role="alert">{error}</p>}
  </>);
  // Not shared, no older statement: reached by a site's job with no country recorded, which is offered no agreement. A job
  // is posted from its description (owner, 2026-11-29), so it is never told a video would post it (stress test J-24).
  else body = card(<BareLead>{NOT_SHARED_YET}</BareLead>);
  // `responses`: the stable id an email about an application or a question links to (owner, 2026-11-30; X-8).
  return <section id={SITE_RESPONSES_SECTION} className="site-answer-section site-company-panel jp-section" aria-labelledby="site-job-companies">
    <h2 id="site-job-companies" className="jp-section-title" tabIndex={-1}>{SECTION_COMPANIES}</h2>
    {body}
  </section>;
}

/**
 * Whether Applicants lists the companies' cards for this state of the job (the rule `JobCompanyResponses` follows): not for a
 * withdrawn job, a closed one companies cannot see, or a job not shared yet.
 */
export function companyCardsListed(sharing: JobSharing, ended: "withdrawn" | "closed" | null = null): boolean {
  const ends = ended === "withdrawn" || (ended === "closed" && sharing.state !== "visible");
  return !ends && (sharing.state === "visible" || sharing.state === "preparing" || sharing.state === "not_visible");
}

/** Whether any company has answered the job: the first look stays open until one has. */
export function anyCompanyAnswered(activity: SiteCompanyActivity | null | undefined): boolean {
  return isSiteCompanyActivity(activity) && activity.entries.some(entry => entry.kind === "answered");
}

/** The companies whose final terms the site agreed (spec 2026-12-09): each has a deployment record. */
export function agreedDeploymentsOf(activity: SiteCompanyActivity | null | undefined): AnsweredEntry[] {
  return isSiteCompanyActivity(activity) ? activity.entries.filter((entry): entry is AnsweredEntry => entry.kind === "answered"
    && Boolean(entry.finalTerms && entry.company && agreedFinalTerms(entry.finalTerms.versions))) : [];
}

export const DEPLOYMENT_RECORD_TITLE = "Deployment record";

/**
 * Bench's "Deployment" chapter (2026-12-11): for each company whose final terms the site agreed, "Deployment record", the
 * company and the day both sides agreed, then the record itself (`SiteDeploymentRecord`, spec 2026-12-09), its blocks each
 * in their own look. The company's card under Applicants then leaves the record out (`recordApart`).
 */
export function DeploymentRecords({ token, entries, onChanged }: { token: string; entries: AnsweredEntry[]; onChanged?: () => void }) {
  const id = useId();
  return <>{entries.map((entry, index) => {
    const company = entry.company?.name?.trim() || shownName(entry);
    const agreedAtIso = entry.finalTerms ? agreedFinalTerms(entry.finalTerms.versions)?.agreedAtIso ?? null : null;
    return <section key={entry.alias} className="jp-deployment" aria-labelledby={`${id}-${index}`}>
      <h2 className="jp-deployment-title" id={`${id}-${index}`}>{DEPLOYMENT_RECORD_TITLE}</h2>
      <p className="jp-deployment-meta">{agreedAtIso ? `${company} · Agreed ${finalTermsDate(agreedAtIso)}` : company}</p>
      {entry.finalTerms && <SiteDeploymentRecord token={token} alias={entry.alias.replace(/^Company /, "")} company={company}
        finalTerms={entry.finalTerms} marks={entry.deploymentMarks ?? []} onChanged={onChanged} headingLevel="h3" />}
    </section>;
  })}</>;
}

/**
 * Who has the site's details (Bench's side column, 2026-12-11): the companies it met, by the name its page shows, once the
 * introduction is made; else the rule, that they go only to the companies it agrees to meet.
 */
export function whoSeesLine(activity: SiteCompanyActivity | null | undefined): string {
  const met = isSiteCompanyActivity(activity) ? [...new Set(activity.entries.flatMap(entry => entry.kind === "answered" && entry.company
    && typeof entry.company.name === "string" && entry.company.name.trim() ? [entry.company.name.trim()] : []))] : [];
  if (met.length === 0) return WHO_YOU_MEET_LINE;
  const names = met.length === 1 ? met[0] : `${met.slice(0, -1).join(", ")} and ${met[met.length - 1]}`;
  return `${names} received your contact details. Other companies need your agreement.`;
}

export interface SiteAnswerProps {
  token: string; answer: SiteAnswerView; onIntroductionRequested?: () => void;
  /** Opens the job description editor (Job settings). */
  onEditJob?: () => void;
  /** Starts a new video. */
  onUpdateVideo?: () => void;
  /** The page has a step the site must take first: the answer's own buttons stay, quiet. */
  quietAction?: boolean;
  onShowDetails?: () => void;
  onShowSettings?: () => void;
  /** The job's outlook, decided once on the server (`server/utils/jobOutlook.ts`): the page follows its phase. */
  outlook?: JobOutlook | null;
  /** The link to view the simulation of the site, when there is one. */
  sceneViewUrl?: string | null;
  /** What counts as done, in the site's own words, when it gave them. */
  successRule?: string | null;
  /** What the delivered simulation holds (`simulationContentsOf`), when one is delivered: said under "ready". */
  simulationContents?: SimulationContents | null;
  /** The first look as the Pipeline's published table words it; when present it replaces the robot rows. */
  firstLookTable?: FirstLookWords | null;
  /** The site's quick questions and "About your site", in the job packet. */
  jobFacts?: ReactNode;
  /** What companies read of the site's words (`CompaniesReadYourWords`), first in the job packet. */
  companiesRead?: ReactNode;
  /** What the simulation asks of the site (the job's sentence, where the object goes, the thresholds), under it. */
  simulationAsks?: ReactNode;
  /** The quick questions wait under what the simulation asks (an action waits on the site there). */
  factsAfterSimulation?: boolean;
  /** The way to stop using the video, last in the job packet, as Bench draws "Stop using my video" there. */
  packetEnd?: ReactNode;
  /** The page draws the tracker's steps in its side column (`JobTracker part="steps"`): Applicants keeps the line under them. */
  trackerApart?: boolean;
  /** The pilot offers that fit the job on paper (owner, 2026-11-28), above Applicants, once companies can see the job. */
  pilotOffers?: ReactNode;
  /** The same offers as data, for Applicants: a company's offer is drawn in its own card there (F3, `JobCompanyResponses`). */
  pilot?: SitePilotOffers | null;
  /** "Your jobs ›", beside the page's links (owner, 2026-11-28): the owner link only. */
  yourJobs?: ReactNode;
  /** The optional text alerts' row (owner, 2026-11-28), below Applicants, only while the feature is on. */
  textAlerts?: ReactNode;
  /**
   * Something under Applicants waits on the site (an application to accept, a question to answer): Applicants comes before
   * the offers (owner, 2026-11-30; S-11). Else the offers come first.
   */
  respondFirst?: boolean;
}

/** Whether the site ended the job, and how, as the answer's phase says it (one rule for Applicants wherever it is drawn). */
export function endedBySiteOf(answer: SiteAnswerView, outlook: JobOutlook | null): "withdrawn" | "closed" | null {
  const phase: JobPhase = answer.state === "reading" || outlook?.phase === "reading" ? "reading" : outlook?.phase ?? "building";
  return phase === "ended_by_site" ? (outlook?.reason === "permission_withdrawn" ? "withdrawn" : "closed") : null;
}

/**
 * The first look itself: its one headline sentence, and everything else behind "Why" (owner, 2026-11-28). One rule for
 * the page of a job with a video (`SiteAnswer`) and of a job posted from its description (`DescribedFirstLook`).
 */
function firstLookBody(answer: SiteAnswerView, { reading, quietAction = false, onEditJob, onUpdateVideo }: {
  reading: boolean; quietAction?: boolean; onEditJob?: () => void; onUpdateVideo?: () => void }): ReactNode {
  const pick = answer.state === "ready" ? answer.pick : null;
  const notices = scopeLines(answer);
  if (reading) return <>
    <BareGroup>
      <div className="bare-spinner" aria-hidden="true" />
      <BareLead>{READING_LINE}</BareLead>
    </BareGroup>
    <FirstLookWhy><BareGroup><p className="bare-helper">{READING_HELPER}</p></BareGroup></FirstLookWhy>
  </>;
  if (answer.state === "cannot_assess") {
    // An unread video is not fixed by editing the job: no button is offered for it.
    const fix = answer.reason === REASON_UNSIZED ? onUpdateVideo && { label: NEW_VIDEO_LABEL, run: onUpdateVideo }
      : answer.reason === REASON_NOT_READ ? null : onEditJob && { label: EDIT_JOB_LABEL, run: onEditJob };
    const reason = cannotLine(answer.reason);
    // The one button stays in view: it is what the site can do, not a reason.
    return <>
      <BareGroup><BareLead>{answer.headline}</BareLead></BareGroup>
      {(reason || notices.length > 0) && <FirstLookWhy>
        {reason && <BareGroup><p className="bare-helper">{reason}</p></BareGroup>}
        {notices.length > 0 && <BareGroup label="Before you rely on this">{notices.map(line => <BareNotice key={line}>{line}</BareNotice>)}</BareGroup>}
      </FirstLookWhy>}
      {fix && <BareGroup><BareButton onClick={fix.run} quiet={quietAction}>{fix.label}</BareButton></BareGroup>}
    </>;
  }
  if (!pick) return <>
    <BareGroup><BareLead>{answer.headline}</BareLead></BareGroup>
    {(answer.reason || notices.length > 0) && <FirstLookWhy>
      {answer.reason && <BareGroup><p className="bare-helper">{answer.reason}</p></BareGroup>}
      {notices.length > 0 && <BareGroup label="Before you rely on this">{notices.map(line => <BareNotice key={line}>{line}</BareNotice>)}</BareGroup>}
    </FirstLookWhy>}
  </>;
  const sure = SURE[answer.confidence.level];
  return <>
    <BareGroup><BareLead>{firstLookSentence(pick)}</BareLead></BareGroup>
    <FirstLookWhy>
      <BareGroup><p className="bare-helper">{FIRST_LOOK_SOURCE}</p></BareGroup>
      <BareGroup>
        <BareTicks label={FIRST_LOOK_CHECKS_LABEL} items={ticksOf(pick.checks, pick.evidence[0])} />
        {answer.sceneNote && <BareNotice>{answer.sceneNote}</BareNotice>}
        {notices.map(line => <BareNotice key={line}>{line}</BareNotice>)}
      </BareGroup>
      <BareGroup>
        {/* The reason is the server's own first reason for its sureness (`confidence.reasons`, composed in server/utils/siteAnswer.ts). */}
        <BareSureness filled={sure.filled} word={sure.word} reason={answer.confidence.reasons[0] ?? sureReason(pick)} />
      </BareGroup>
    </FirstLookWhy>
  </>;
}

/**
 * The first look on the page of a job posted from its description, with no video (walk F4, 2026-12-02: the page showed
 * none and said nothing about one). It is the same first look a job with a video gets, composed on the server by the same
 * fixed rules (`composeSiteAnswer`): the site's own numbers, here its answer to the weight question, against published
 * robot specifications and a cited track record. No model reads anything for it and nothing is sent anywhere. Until the
 * job gives a number to check, the page says so plainly, in the public pages' own words (`FIRST_LOOK_WHEN_READY`); a
 * reading of a video, which a described job does not have, is said the same way. The first look stays with the site.
 */
export function DescribedFirstLook({ answer }: { answer: SiteAnswerView | null }) {
  const body = answer && answer.state !== "reading" ? firstLookBody(answer, { reading: false }) : null;
  return <JobSection id="site-job-first-look" title={SECTION_FIRST_LOOK} className="site-first-look" lead={body ? undefined : FIRST_LOOK_WHEN_READY}>
    {body && <div className="jp-card">{body}</div>}
    {/* The job page's one limits line, as a job with a video shows it: nothing here is a test at the site. */}
    {body && <p className="bare-helper jp-section-note">{LIMITS_JOB_PAGE}</p>}
  </JobSection>;
}

/**
 * The job page's sections, as Bench's chapters (2026-12-11): Companies (the offers that fit and Applicants, what waits on the
 * site first), the job packet (what companies read, the quick questions, the simulation of the site and what it asks, the
 * way to stop using the video), the first look (open until a company has answered), each agreed deployment's record, then
 * the page's links. There is no share step: a job is shared because its site accepted recording statement v4.
 */
export function SiteAnswer({ token, answer, onIntroductionRequested, onEditJob, onUpdateVideo, quietAction = false,
  onShowDetails, onShowSettings, outlook = null, sceneViewUrl = null, successRule = null, simulationContents = null, firstLookTable = null, jobFacts, pilotOffers,
  yourJobs, textAlerts, respondFirst = false, pilot = null, companiesRead = null, simulationAsks = null, factsAfterSimulation = false,
  packetEnd = null, trackerApart = false }: SiteAnswerProps) {
  // The phase is the server's (one decision for the page, sharing and emails). When unsure, the job is still being
  // worked on (review, 2026-11-11): with no outlook the page says the packet is being built and offers no button.
  const phase: JobPhase = answer.state === "reading" || outlook?.phase === "reading" ? "reading" : outlook?.phase ?? "building";
  const links = [onShowDetails && answer.state !== "reading" ? { key: "details", label: "See details", onClick: onShowDetails } : null,
    onShowSettings ? { key: "settings", label: "Job settings", onClick: onShowSettings } : null].filter(Boolean) as Array<{ key: string; label: string; onClick: () => void }>;
  const reading = answer.state === "reading" || phase === "reading";
  // An answer that cannot be checked stays as it is, unless the job is still being built or its simulation is ready.
  const cannot = answer.state === "cannot_assess" && phase !== "building" && phase !== "simulation_ready";

  const endedBySite = endedBySiteOf(answer, outlook);
  // Each agreed deployment's record in its own chapter, wherever Applicants lists the company's card (spec 2026-12-09).
  const deployments = companyCardsListed(answer.sharing, endedBySite) ? agreedDeploymentsOf(answer.companies) : [];
  const companies = <JobCompanyResponses token={token} sharing={answer.sharing} activity={answer.companies}
    onChanged={onIntroductionRequested} ended={endedBySite} pilot={pilot} trackerApart={trackerApart} recordApart={deployments.length > 0} />;

  // Section 2: the first look: its one headline sentence, and everything else behind "Why" (owner, 2026-11-28).
  let firstLook = firstLookBody(answer, { reading, quietAction, onEditJob, onUpdateVideo });

  // The Pipeline's first-look table, when it exists, replaces the robot rows: each robot, then its sentence.
  const tableRows = !reading && firstLookTable && Array.isArray(firstLookTable.rows) && firstLookTable.rows.length > 0 ? firstLookTable : null;
  // Its first robot leads; the other rows, the count of more and the source are behind "Why".
  if (tableRows) firstLook = <>
    <BareGroup>
      <BareLead>{tableRows.rows[0].robot && <strong>{tableRows.rows[0].robot}</strong>} {tableRows.rows[0].text}</BareLead>
    </BareGroup>
    <FirstLookWhy>
      <BareGroup>
        {tableRows.rows.length > 1 && <ul className="site-first-look-table" aria-label="Robots checked" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {tableRows.rows.slice(1).map((row, index) => <li key={`${row.robot ?? "robot"}-${index + 1}`}>
            {row.robot && <strong>{row.robot}</strong>} {row.text}
          </li>)}
        </ul>}
        {tableRows.more && <p className="bare-helper">{tableRows.more}</p>}
        <p className="bare-helper">{FIRST_LOOK_SOURCE}</p>
      </BareGroup>
    </FirstLookWhy>
  </>;

  // Section 3: the simulation of the site, by the phase; the server's reason sentence for an ending.
  const ended = phase === "no_test" || phase === "ended_by_site";
  const notRun = cannot || !ended ? null : outlook?.sentence ?? null;
  const simulationLine = outlook?.reason === "spending_cap_reached" ? outlook.sentence
    : phase === "building" ? ((outlook?.reason === "step_failed" || outlook?.reason === "simulation_on_request"
      || outlook?.reason === "simulation_not_built") && outlook.sentence ? outlook.sentence : SIMULATION_BUILDING)
    : phase === "simulation_ready" ? SIMULATION_READY
    : phase === "waiting_on_site" ? outlook?.sentence ?? "Tell us what the robot should do, so we can build the simulation of your job."
    : notRun;
  // What a ready simulation holds, in the facts a company reads (outreach audit D2, 2026-11-27): the room without the
  // job's object, or no success rule. The site's rule is then said as its own words, not as what the simulation checks.
  const contents = phase === "simulation_ready" ? simulationContents : null;
  const contentsLine = simulationContentsLine(contents);
  const rule = !successRule?.trim() ? null : contents && !contents.successRuleIncluded ? youSaidDoneMeans(successRule) : doneMeans(successRule);
  const viewable = Boolean(sceneViewUrl) && !reading;
  const simulation = simulationLine || rule || viewable ? <Section id="site-job-simulation" title={SECTION_SIMULATION}>
    <BareGroup>
      {simulationLine && <BareLead>{simulationLine}</BareLead>}
      {contentsLine && <p className="bare-helper">{contentsLine}</p>}
      {rule && <p className="bare-helper">{rule}</p>}
      {viewable && <p><a className="ms-text-link" href={sceneViewUrl!} target="_blank" rel="noreferrer">{VIEW_SIMULATION_LABEL}</a></p>}
    </BareGroup>
  </Section> : null;

  const packet = companiesRead || jobFacts || simulation || simulationAsks || packetEnd ? <>
    {companiesRead}
    {!factsAfterSimulation && jobFacts}
    {simulation}
    {simulationAsks}
    {factsAfterSimulation && jobFacts}
    {packetEnd}
  </> : null;
  return <section className="site-answer-bare jp-binder" aria-label="Your job">
    {/* Companies, open: what waits on the site first (owner, 2026-11-30; S-11), else the offers that fit, then Applicants. */}
    <JobChapter title="Companies" open className="jp-chapter-companies">
      {respondFirst ? <>{companies}{pilotOffers}</> : <>{pilotOffers}{companies}</>}
    </JobChapter>
    {/* The job packet, open: exactly what companies read, the quick questions (one at a time, always), the simulation of the
        site and what it asks, and the way to stop using the video. */}
    {packet && <JobChapter title="Job packet" open className="jp-chapter-packet">{packet}</JobChapter>}
    {/* The first look, open until a company has answered, with the page's one limits line. */}
    <JobChapter title={SECTION_FIRST_LOOK} open={!anyCompanyAnswered(answer.companies)} className="jp-chapter-first-look">
      <Section id="site-job-first-look" title={SECTION_FIRST_LOOK}>{firstLook}</Section>
      <BareFine>{LIMITS_JOB_PAGE}</BareFine>
    </JobChapter>
    {deployments.length > 0 && <JobChapter title="Deployment" open className="jp-chapter-deployment">
      <DeploymentRecords token={token} entries={deployments} onChanged={onIntroductionRequested} />
    </JobChapter>}
    {textAlerts}
    {(links.length > 0 || yourJobs) && <JobLinks><BareLinks links={links} />{yourJobs}</JobLinks>}
  </section>;
}

const BASIS_WORDS: Readonly<Record<AnswerBasis, string>> = {
  site_measured: "you measured this", site_stated: "you told us", video_observed: "seen in your video",
  video_estimate: "estimated from your video", scene_measured: "sized in a simulation of your site",
};

function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

/** "about 3–4.9 kg" → "up to 4.9 kg": the top of the range a passed check needs. */
const liftUpTo = (need: string) => need.replace(/^about /, "up to ").replace(/^up to ([\d.]+)–/, "up to ");

/** One check as a row: the job's side and the robot's, the very figures of its sentence, with the robot's source. */
function checkRow(check: AnswerCheck, robot: AnswerRobot) {
  const spec = robot.specs.find(entry => entry.label === (check.key === "reach" ? (check.measure === "height" ? "Working height" : "Reach")
    : check.key === "payload" ? "Rated payload" : ""));
  const label = check.key === "reach" ? "Reach" : check.key === "payload" ? "Strength" : "Speed";
  const open = check.outcome === "unknown" ? "Can't tell yet. " : "";
  const tight = check.outcome === "pass" && isTight(check) ? " · only just enough" : "";
  let figures: string;
  if (check.need === undefined && check.has === undefined) figures = check.text;
  else if (check.key === "reach" && check.basis === "scene_measured") figures = `checked in a simulation of your site${check.has ? ` · reaches ${check.has}` : ""}`;
  else if (check.key === "reach" && check.measure === "height") figures = [check.need && `needs ${check.need}`, check.has && `working height ${check.has}`].filter(Boolean).join(" · ") || check.text;
  else if (check.key === "reach") figures = [check.need && `needs ${check.need}`, check.has && `reaches ${check.has}`].filter(Boolean).join(" · ") || check.text;
  // A pass needs at most the top of the range; a check not settled says the whole range that straddles the rating.
  else if (check.key === "payload") figures = [check.need && `needs to lift ${check.outcome === "pass" ? liftUpTo(check.need) : check.need}`,
    check.has && `lifts up to ${check.has}`].filter(Boolean).join(" · ") || check.text;
  else figures = [check.need && `your target ${check.need}`, check.has && `takes ${check.has} on paper`].filter(Boolean).join(" · ") || check.text;
  return { key: check.key, label, value: <>{open}{figures}{tight}{spec && <> (<SourceLink href={spec.sourceUrl}>source</SourceLink>)</>}</> };
}

/** How the pick would be run, by the server's own kind (`answer.approach.kind`), in the words of its sentence made plain. */
export const APPROACH_WORDS: Readonly<Record<NonNullable<SiteAnswerView["approach"]>["kind"], string>> = {
  programmed: "The company that installs it teaches it this move once.",
  camera_guided: "The objects vary, so it needs a camera to pick each one. Ask the company that sets it up how it handles each item.",
};

const LEVEL_WORDS: Readonly<Record<AnswerEvidence["level"], string>> = {
  production: "In real use", pilot: "Tried at a named customer", offered: "Sold for it, no customer named",
};

export type DetailScreen = "why" | "others" | "ruled-out" | "estimated" | "unseen";
const DETAIL_TITLES: Readonly<Record<DetailScreen, string>> = {
  why: "First look: why this robot", others: "Other robots", "ruled-out": "Robots that don't fit", estimated: "What we estimated",
  unseen: "What we couldn't see",
};

/** Which detail screens have something to say, in the menu's order. */
export function detailScreens(answer: SiteAnswerView): DetailScreen[] {
  const pick = answer.state === "ready" ? answer.pick : null;
  // The first look and what it rests on, as the page leads with it.
  return ([
    (pick || (answer.reason && answer.state !== "ready")) && "why",
    (answer.runnerUp || answer.alsoFit.length || answer.state === "ready") && "others",
    answer.ruledOut.length > 0 && "ruled-out",
    answer.facts.length > 0 && "estimated",
    (answer.unknowns.some(line => !isScopeNote(line)) || answer.confidence.raiseIt.length || answer.confidence.reasons.length) && "unseen",
  ].filter(Boolean)) as DetailScreen[];
}

/** The details menu: one row per small screen, each with "‹ Back". */
export function SiteAnswerDetails({ answer, onBack, onOpen }: {
  answer: SiteAnswerView; onBack: () => void; onOpen: (screen: DetailScreen) => void;
}) {
  const screens = detailScreens(answer);
  return <div className="site-answer-details">
    <BareBack onClick={onBack} />
    <h1 tabIndex={-1}>Details</h1>
    <BareMenu label="Details" items={screens.map(screen => ({ key: screen, label: DETAIL_TITLES[screen], onClick: () => onOpen(screen) }))} />
  </div>;
}

/** One detail screen: short labelled rows; the sourced sentences said word for word. */
export function SiteAnswerDetail({ answer, robotCheck, screen, onBack }: {
  answer: SiteAnswerView; robotCheck?: SimulationProofView["robotCheck"]; screen: DetailScreen; onBack: () => void;
}) {
  const pick = answer.state === "ready" ? answer.pick : null;
  const others = [answer.runnerUp, ...answer.alsoFit.map(robot => ({ ...robot, verdict: "fits_on_paper" as const }))].filter(Boolean) as Array<{ manufacturer: string; name: string; verdict: AnswerRobot["verdict"] }>;
  const allFit = others.every(robot => robot.verdict === "fits" || robot.verdict === "fits_on_paper");
  const allEstimated = answer.facts.length > 0 && answer.facts.every(fact => fact.basis === "video_estimate");
  // The scope lines are said on the answer screen, beside the ticks; the rest of what the video could not show is here.
  const otherUnknowns = answer.unknowns.filter(line => !isScopeNote(line));
  const title = screen === "others" && allFit && others.length ? "Other robots that fit" : screen === "estimated" && !allEstimated ? "The numbers we used" : DETAIL_TITLES[screen];
  let body: ReactNode = null;
  if (screen === "why") body = pick ? <BareRows title={pick.manufacturer + " " + pick.name} rows={[
    { key: "form", label: "Kind", value: pick.formLabel },
    ...pick.checks.map(check => checkRow(check, pick)),
    ...pick.evidence.map((item, index) => ({ key: `evidence-${index}`, label: index === 0 ? "Used for jobs like this" : "Also",
      // The paraphrase, then its level and what the source names, then the source itself (its words are there).
      value: <>{item.summary} <span className="bare-helper">{LEVEL_WORDS[item.level]} · names {item.scope === "family" ? `robots like it${item.family ? ` (${item.family})` : ""}` : "this model"} · <SourceLink href={item.sourceUrl}>{item.publisher}</SourceLink></span></> })),
    ...(pick.evidence.length ? [] : [{ key: "no-evidence", label: "Used for jobs like this", value: "We found no documented use of this robot on this kind of job." }]),
    ...(answer.approach ? [{ key: "approach", label: "How it would be run", value: APPROACH_WORDS[answer.approach.kind] }] : []),
    // What the scene rebuilt from the video showed about this robot.
    ...(robotCheck ? [{ key: "scene", label: "In the simulation", value: robotCheck.line }] : []),
    // The server's note when the site's own measurement outranks the scene: on this screen whatever leads.
    ...(answer.sceneNote ? [{ key: "scene-note", value: answer.sceneNote }] : []),
    { key: "robot-not-software", value: ROBOT_NOT_SOFTWARE },
  ]} /> : <BareRows title="Why we can't check it yet" rows={[{ key: "reason", value: answer.reason }]} />;
  if (screen === "others") body = <BareRows title="Robots" rows={[
    ...others.map((robot, index) => ({ key: `${robot.manufacturer} ${robot.name}`,
      value: <>{robot.manufacturer} {robot.name}{index === 0 && answer.runnerUp && !allFit && robot.verdict === "possible" && <span className="bare-helper"> · may fit</span>}</> })),
    ...(answer.state === "ready" ? [{ key: "checked", value: `We checked ${answer.checked.models} robots from ${answer.checked.makers} makers, using their published figures from ${dateInWords(answer.checked.specsRetrievedOn)}.` }] : []),
  ]} />;
  if (screen === "ruled-out") body = <BareRows title={`${answer.ruledOut.length + answer.ruledOutMore} robots`} rows={[
    ...answer.ruledOut.map(robot => ({ key: `${robot.manufacturer} ${robot.name}`, label: `${robot.manufacturer} ${robot.name}`, value: robot.reason })),
    ...(answer.ruledOutMore > 0 ? [{ key: "more", value: `And ${answer.ruledOutMore} more.` }] : []),
  ]} />;
  if (screen === "estimated") body = <BareRows title={allEstimated ? "From your video" : "Where each came from"}
    rows={answer.facts.map(fact => ({ key: fact.label, label: fact.label, value: <>{fact.display}{!allEstimated && <span className="bare-helper"> ({BASIS_WORDS[fact.basis]})</span>}</> }))} />;
  if (screen === "unseen") body = <>
    {otherUnknowns.length > 0 && <BareRows title="We couldn't see" rows={otherUnknowns.map(line => ({ key: line, value: line }))} />}
    {answer.confidence.raiseIt.length > 0 && <BareRows title="To be surer" rows={answer.confidence.raiseIt.map(line => ({ key: line, value: line }))} />}
    {pick && answer.confidence.reasons.length > 0 && <BareRows title="How sure we are" rows={answer.confidence.reasons.map(line => ({ key: line, value: line }))} />}
  </>;
  return <div className="site-answer-details">
    <BareBack onClick={onBack} />
    <h1 tabIndex={-1}>{title}</h1>
    {body}
  </div>;
}
