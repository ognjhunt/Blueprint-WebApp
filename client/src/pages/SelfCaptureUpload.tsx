import type { SiteAdvisory } from "@/types/siteAdvisory";
import { YourJobsLink } from "@/components/site/YourJobsLink";
import { SiteAdvisoryReport } from "@/components/site/SiteAdvisoryReport";
import { TaskOutcomeNotice } from "@/components/site/TaskOutcomeNotice";
import type { TaskOutcome } from "@/types/taskOutcome";
import { isLikelyPhone } from "@/lib/device";
import { JobFacts } from "@/components/site/JobFacts";
import { SiteFacts } from "@/components/site/SiteFacts";
import { PilotOffers } from "@/components/site/PilotOffers";
import { sanitizeTextAlertsView, type TextAlertsView } from "@/lib/textAlerts";
import { PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS, sanitizeSitePilotOffers, type OfferJobType, type SitePilotOffers } from "@/lib/pilotOffers";
import { JobKindToday } from "@/components/site/JobKindToday";
import { SITE_FACTS_HEADING, SITE_FACTS_LEAD, sanitizeJobReading, type JobReading } from "@/lib/jobFacts";
import { ROBOT_PREFERENCE_SETTINGS_LABEL, parseRobotPreference } from "@/lib/robotPreference";
import type { RobotKind } from "@/lib/robotKinds";
import { RobotPreferenceEditor } from "@/components/site/RobotPreferenceTiles";
import { OpenToChoices } from "@/components/site/OpenTo";
import { SuccessRuleForm } from "@/components/site/SuccessRule";
import { SUCCESS_RULE_HEADING, successQuestionFor } from "@/lib/successQuestion";
import { OPEN_TO_LABEL, openToFact, parseOpenTo, type OpenToCode } from "@/lib/openTo";
import { JobDatesEditor } from "@/components/site/JobDatesFields";
import { VISIT_RULES_SETTINGS_LABEL, sanitizeVisitRules, type SiteVisitRules } from "@/lib/siteVisit";
import { JOB_DATES_SETTINGS_LABEL, hasJobDates, parseJobDates, type JobDates } from "@/lib/jobDates";
import { sanitizeJobBriefDoneDraft, sanitizeSiteJobBrief, type SiteJobBrief } from "@/lib/jobBrief";
import { sanitizeJobDrawingKind, type JobDrawingKind } from "@/lib/jobDrawings";
import type { FirstLookWords } from "@/lib/firstLookWords";
import type { TaskTargetChoiceView } from "@/components/site/TaskTargetChoice";
import { isDestinationChoice, type TaskDestinationChoiceView } from "@/lib/taskDestinationChoice";
import { RobotFit, isRobotFit, type RobotFitView } from "@/components/site/RobotFit";
import { RobotFitHold, isRobotFitHold, type RobotFitHoldView } from "@/components/site/RobotFitHold";
import { isSuccessThresholds, type SuccessThresholdsView } from "@/lib/successThresholds";
import { CompaniesReadYourWords, DeploymentRecords, DescribedFirstLook, JobCompanyResponses, JobTracker, SiteAnswer, EDIT_JOB_LABEL, NEW_VIDEO_LABEL, VIEW_SIMULATION_LABEL, agreedDeploymentsOf, anyCompanyAnswered, companyCardsListed, endedBySiteOf, whoSeesLine } from "@/components/site/SiteAnswer";
import type { DetailScreen } from "@/components/site/SiteAnswerDetails";
import { SITE_OFFERS_SECTION, SITE_RESPONSES_SECTION, offersToActOn, responsesToActOn } from "@/lib/jobPageSections";
import { useLandOnSection } from "@/lib/useLandOnSection";
import { isCompaniesReadSiteWords, type CompaniesReadSiteWords } from "@/lib/companiesRead";
import { STOP_USING_VIDEO_LABEL, WITHDRAW_JOB_LABEL, type JobOutlook } from "@/lib/jobOutlook";
import { BareBack, BareLinks, BareMenu, BareNotice, BareScreen } from "@/components/bare/Bare";
import { REASON_UNSIZED, isSiteAnswer, type JobSharing, type SiteAnswer as SiteAnswerView } from "@/lib/siteAnswer";
import { isSiteCompanyActivity, type SiteCompanyActivity } from "@/lib/companyResponses";
import { anonymizedOpportunityDraft } from "@/types/taskBrowse";
import { robotCheckOf } from "@/lib/simulationProof";
import { simulationOn } from "@/lib/simulationRequest";
import { captureRegionHeldNotice } from "@/data/captureResidency";
import { AddVideoCard, DescribedJobStatus, PostedState, QuickTaps, REWORD_SAVE_CHANGE, REWORD_SAVED, RewordForm, questionsLeft,
  sanitizeDescribedView, type DescribedView } from "@/components/site/DescribedJob";
import { JobChapter, JobFold, JobHeader, JobLinks, PrivacyPanel, WHO_SEES_TITLE, YOUR_JOB_TITLE } from "@/components/site/JobPage";
/**
 * The page an operator or filmer opens from a private job link.
 *
 * Video comes first; Fullshift drafts the job description from it. A film-only
 * colleague link opens the recorder without carrying brief-confirmation rights.
 *
 * It says nothing about the site, the buyer, or the request. The API behind it
 * is careful not to leak who a customer is to anyone holding a forwarded link,
 * and a page that undid that by rendering the company name would make the
 * restraint pointless.
 *
 * The upload itself (`uploadSelfCaptureVideo`) reports progress, because a
 * walkthrough is hundreds of megabytes over a phone connection and a silent
 * two-minute wait is how someone decides the page is broken and closes it.
 */

import { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readPickedCompany } from "@/lib/describedJob";

import { CaptureHandoffQr } from "@/components/site/CaptureHandoffQr";
import { CaptureRecorder, type ChecklistItem } from "@/components/site/CaptureRecorder";
import type { DraftedBrief, SiteAccount } from "@/components/site/TaskBriefReview";
// Sections a visit seldom shows, downloaded when the page first shows one, and at idle once the job has shown.
import { JOB_PAGE_LATER_SECTIONS, LostLinkByPhone, SiteAnswerDetail, SiteAnswerDetails, SiteTextAlerts, SuccessThresholds, TaskBriefReview,
  TaskDestinationAnswered, TaskDestinationChoice, TaskTargetChoice, VisitRulesSetting, loadJobPageLaterSections } from "@/components/site/jobPageLaterSections";
import { afterLoaded, loadingOf } from "@/lib/laterSection";
import { scheduleIdleTask } from "@/lib/idleTask";
import { FilmLinkHandoff } from "@/components/site/FilmLinkHandoff";
import { OwnerRecordingWithdrawal } from "@/components/site/OwnerRecordingWithdrawal";
import { FILM_AROUND_THE_JOB, FILMING_NOTICE, FOOTAGE_UPLOAD_NOTICE, FOOTAGE_UPLOAD_NOTICE_BESIDE_FILMING } from "@/lib/footageNotice";
import { addVideoRecordingStatement } from "@/lib/recordingRightsStatement";
import { ConsentWithLinks } from "@/components/site/ConsentLine";
import { withCsrfHeader } from "@/lib/csrf";
import { JOB_DESCRIPTION_MAX_LENGTH, jobDescriptionTooLong } from "@/lib/jobDescriptionLimit";
import { readSimulationContents, type SimulationContents } from "@/lib/simulationContents";
import { isCaptureVideoTooLarge, receivedVideoResult, retrySelfCaptureProcessing, uploadSelfCaptureVideo, VIDEO_TOO_LARGE,
  type VideoUploadResult } from "@/lib/selfCaptureVideo";
import { pollStatus, statusFingerprint } from "@/lib/statusPolling";
import { jobPageReads, takeEarlyRead } from "@/lib/earlyReads";

/** Mirrors the server's `projectTaskStatus`; the shared truth about where a task stands. */
/** The button under recording statement v4 for a job started without a video. */
export const RECORDING_CONSENT_AGREE = "Agree and continue";

type TaskStatus = {
  siteAdvisory?: SiteAdvisory | null;
  /** The job's outlook, decided once on the server: the answer screen and sharing follow its phase. */
  outlook?: JobOutlook | null;
  decision: string;
  headline: string;
  operatorAction: string | null;
  outcome?: TaskOutcome | null;
  resultSuperseded?: boolean;
  missingViews: string[];
  nextUpdateIso: string | null;
  /** Optional account saving; the signed owner link already opens this job. */
  claimUrl?: string | null;
  /** Owner-only URL projected from a persisted ready reconstruction. */
  sceneViewUrl?: string | null;
  /** The site's tap answers to the few quick questions (PACKAGE_E E1), for the owner only. */
  jobFacts?: unknown;
  /** The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), for the owner only; empty is any kind. */
  robotKinds?: RobotKind[] | null;
  /** What the site would be open to (design 2026-12-14; `openTo.ts`), for the owner only; empty is no answer. */
  openTo?: OpenToCode[] | null;
  /** The job brief's draft of what counts as done (design 2026-12-14), for the owner's box only; none is null. */
  successRuleDraft?: string | null;
  /** The job's optional start and end date (owner, 2026-12-08; `jobDates.ts`), for the owner only; none is null. */
  jobDates?: JobDates | null;
  /** The rules for visitors (owner, 2026-12-08; `siteVisit.ts`), for the owner only; none is null. */
  visitRules?: SiteVisitRules | null;
  /** What the video reading says the job is and what it handles: the quick questions choose and word themselves by it. */
  jobReading?: JobReading | null;
  /** The job brief's questions, asked in place of the catalog's while the brief is used (`client/src/lib/jobBrief.ts`). */
  jobBrief?: SiteJobBrief | null;
  /** Whether the brief may still land: the quick taps after posting wait a few seconds for it (owner, 2026-11-30). */
  jobBriefPending?: boolean;
  /** The line drawing the brief chose for the job's picture, as companies' cards show it (`jobDrawings.ts`); null for none. */
  jobDrawing?: JobDrawingKind | null;
  /** The first look as the Pipeline's published table words it, for the owner only. */
  firstLookTable?: FirstLookWords | null;
  /** What the delivered simulation holds (`simulationContentsOf`), for the owner only; null before one is delivered. */
  simulationContents?: SimulationContents | null;
  /** The server holds a recording, whichever device sent it. */
  captureReceived?: boolean;
  /** The optional correction of the guessed object to move, for the owner only. */
  targetChoice?: TaskTargetChoiceView | null;
  destinationChoice?: TaskDestinationChoiceView | null;
  destinationAnswered?: boolean;
  /** Which robots fit the job by spec sheet, for the owner only: an estimate, never a physical test. */
  robotFit?: RobotFitView | null;
  /** The robots checked before any spend and why none fits, for the owner only, while the job is held on it. */
  robotFitHold?: RobotFitHoldView | null;
  /** The job's proposed success thresholds, for the owner only: confirm, or say they are wrong. */
  successThresholds?: SuccessThresholdsView | null;
  /** The site's answer: which robot most likely fits, for the owner only. A fit check, never a physical test. */
  answer?: SiteAnswerView | null;
  companyStatus?: { sharing: JobSharing; companies?: SiteCompanyActivity; descriptionOnly: boolean; taskFamily?: string;
    /** A described job (owner, 2026-11-29; `DescribedJob.tsx`): where it stands, and how many companies asked for a video. */
    described?: DescribedView | null;
    /** What companies read of the site's own words (2026-11-24). */
    companiesRead?: CompaniesReadSiteWords;
    /** The pilot offers that fit the job on paper (owner, 2026-11-28), only while companies can see the job. */
    pilotOffers?: SitePilotOffers;
    /** A described job's kind as its offers are matched by it: "This kind of job today" shows by it (`JobKindToday`). */
    jobKind?: OfferJobType } | null;
  /** Optional text alerts (owner, 2026-11-28): only while the feature is on; the state and the number's last two digits. */
  textAlerts?: TextAlertsView | null;
  /** The job was withdrawn before it had a video (owner-approved, H-18): the page says only that it was withdrawn. */
  withdrawnWithoutVideo?: boolean;
  /**
   * This browser has not proven the job's address: the presses that share contact details take the 6-digit code from its
   * email, with "Email me a code" (S-2; owner, 2026-12-02).
   */
  proofCodeEntry?: boolean;
  /** Where the code goes, in full: only on the page the job was posted from. */
  proofCodeTo?: string | null;
  /** The job's first email was held back by the daily limits: no code went yet. */
  proofCodeHeld?: boolean;
};

/** The sections an email about the job may link to (`toSection`). */
const SITE_SECTIONS = [SITE_RESPONSES_SECTION, SITE_OFFERS_SECTION] as const;

/** Decisions that ask something of the site, or end the job: the status card stays for them under any answer. */
const SITE_DECISIONS = new Set(["add_views", "ended", "save_account", "footage_before_account", "not_now", "call_needed", "record"]);
/** A privacy or rights notice is never hidden: recording permission, consent, a withdrawal or an unconfirmed processing hold. */
const RIGHTS_NOTICE = /consent|permission|withdr|rights|not been confirmed/i;
/** How long one status read may take before the page stops waiting for it and counts the read as failed. */
export const STATUS_POLL_TIMEOUT_MS = 15_000;
/**
 * After a good status read, how long failed or timed-out reads keep that status on screen, said as of the time it was
 * read: two whole poll cycles (a 15-second timeout and the 6-second wait, twice), and longer than the longest wait between
 * reads and a read's timeout together (`statusPolling.ts`). Past it the status is unknown again.
 */
export const LAST_STATUS_HOLD_MS = 45_000;
/** Past the hold, when reads keep failing on our side: said, with a retry, instead of "Checking…" for ever. */
export const STATUS_READ_FAILED = "We could not check where your job stands just now. We keep trying.";
export const STATUS_READ_RETRY = "Try again";
const LINK_UNCHECKED = "We could not check this link. Try again shortly.";

/** Our side failing, a limit, or no answer to read: none of them says anything about what was asked for. */
const failedOnOurSide = (response: Response, data: unknown) =>
  response.status >= 500 || response.status === 408 || response.status === 429 || (response.ok && !data);
export const applicantsAsOf = (time: string) => `Your applicants as of ${time}:`;
/** How long the last simulation link stays after its read: inside the 15-minute view ticket the link carries. */
export const SCENE_LINK_KEEP_MS = 10 * 60_000;

function isTargetChoice(value: unknown): value is TaskTargetChoiceView {
  const item = value as Partial<TaskTargetChoiceView> | null;
  return Boolean(item) && typeof item!.questionDigest === "string" && /^sha256:[a-f0-9]{64}$/.test(item!.questionDigest)
    && typeof item!.semanticLabel === "string" && typeof item!.guessedCandidateId === "string"
    && Array.isArray(item!.candidates) && item!.candidates.some(row => row?.id === item!.guessedCandidateId)
    && item!.candidates.every(row => typeof row?.id === "string" && typeof row.label === "string"
      && (row.referenceTimeMs === null || Number.isInteger(row.referenceTimeMs)));
}

import { useRoute, useLocation } from "wouter";

import { Helmet } from "@/lib/helmet";
import { busyButton, useFocusAfterPress } from "@/lib/keepFocus";
import { SiteProofCodeContext } from "@/components/site/proofCodeContext";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import "@/components/site/jobPageStyles";
import { momentInWords } from "@/lib/dateWords";
import { messageOf } from "@/lib/messageOf";

type LinkState =
  | { status: "checking" }
  /** The link could not be checked: not the same as one that no longer works. */
  | { status: "unreachable"; message: string }
  | { status: "valid"; accepts: string[]; expiresAt: string }
  /**
   * A real link for a submission that cannot be recorded against yet.
   *
   * Distinct from `invalid` on purpose. An invalid link is a dead end and says
   * so; a held one is the site's own submission with something specific in the
   * way, and the difference matters because the second one becomes an upload
   * page on its own the moment that thing resolves.
   */
  | {
      status: "held";
      detail: string;
      blockers: string[];
      openQuestions: string[];
      /** Why it is held, from the dispatch rule. */
      holdReason?: string | null;
      /** The site asked for a visit and may film it itself instead. */
      selfCaptureSwitch?: boolean;
      recordingConsentAvailable?: boolean;
    }
  /** `replaced`: a "Send a new video" link whose job has since taken a newer video; the owner can send another from here. */
  | { status: "invalid"; message: string; textAlertsAvailable?: boolean; replaced?: boolean };

type UploadState =
  | VideoUploadResult
  | { status: "idle" }
  | { status: "uploading"; percent: number };

/** The dates the status holds, well-formed and non-empty, else null. */
function storedJobDates(value: unknown): JobDates | null {
  const parsed = parseJobDates(value);
  return parsed.ok && hasJobDates(parsed.dates) ? parsed.dates : null;
}

export default function SelfCaptureUpload() {
  const [, params] = useRoute("/capture-upload/:token");
  const token = params?.token ?? "";
  // Back/Forward can change the private link without unmounting this route.
  // Every brief, permission, status and in-flight operation belongs to one link.
  return <SelfCaptureUploadForToken key={token} token={token} />;
}

const DETAIL_SCREENS = ["why", "others", "ruled-out", "estimated", "unseen"] as const satisfies readonly DetailScreen[];
type View = "main" | "details" | "settings" | `details/${DetailScreen}`;

function SelfCaptureUploadForToken({ token }: { token: string }) {
  const [, navigate] = useLocation();
  const [startingVideoUpdate, setStartingVideoUpdate] = useState(false);
  const [isVideoUpdate, setIsVideoUpdate] = useState(false);
  const [videoUpdateError, setVideoUpdateError] = useState<string | null>(null);
  const videoUpdateIntent = useRef<string | null>(null);
  async function updateVideo() {
    if (startingVideoUpdate || scope !== "owner") return;
    setStartingVideoUpdate(true); setVideoUpdateError(null);
    videoUpdateIntent.current ??= crypto.randomUUID();
    try {
      const response = await fetch(`/api/self-capture/uploads/${encodeURIComponent(token)}/supplement`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        // The current processing path takes a complete walkthrough. A coverage
        // report may still describe an earlier recording, so it must not gate
        // this owner-requested update or choose a different upload contract.
        body: JSON.stringify({ mode: "replacement", requestId: videoUpdateIntent.current }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || typeof result.url !== "string" || !result.url.startsWith("/capture-upload/"))
        throw new Error(result?.error || "We could not start the update. Your original video is saved.");
      navigate(result.url);
    } catch (error) { setVideoUpdateError(messageOf(error, "We could not start the update. Try again.")); }
    finally { setStartingVideoUpdate(false); }
  }

  const [link, setLink] = useState<LinkState>({ status: "checking" });
  // The link's and the brief's reads again, after one that failed on our side.
  const [linkAttempt, setLinkAttempt] = useState(0);
  const [briefAttempt, setBriefAttempt] = useState(0);
  const briefUnread = useRef(false);
  // A described job's focused steps (owner, 2026-11-29): the quick taps straight after posting (`?step=taps`), their end,
  // and the filming step "Add a video" opens (`?step=video`, also the link in "A company asked to see your job").
  const [describedStep, setDescribedStep] = useState<"taps" | "posted" | "video" | null>(() => {
    if (typeof window === "undefined") return null;
    const step = new URLSearchParams(window.location.search).get("step");
    return step === "taps" || step === "video" ? step : null;
  });
  // A press that changes the screen applies once the sections it may show have their code (at once after the idle fetch
  // below, `afterLoaded`): it never suspends, which would show the route's loading screen in place of the page.
  const leaveDescribedStep = useCallback((next: "posted" | "video" | null) => afterLoaded(JOB_PAGE_LATER_SECTIONS, () => {
    setDescribedStep(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "video") url.searchParams.set("step", "video"); else url.searchParams.delete("step");
    window.history.replaceState(window.history.state, "", url);
    window.scrollTo?.(0, 0);
  }), []);
  // A running or unfinished take owns the screen (finding F7-4): opening the camera enters the filming step, so no status
  // that arrives later puts the job's own page in the recorder's place. Nothing moves and focus stays where it is.
  const cameraOpened = () => {
    if (describedStep === "video" || isVideoUpdate) return;
    shownStep.current = "video";
    setDescribedStep("video");
    const url = new URL(window.location.href);
    url.searchParams.set("step", "video");
    window.history.replaceState(window.history.state, "", url);
  };
  // Focus follows a described job's steps as it follows the screens below: the press that changed the step (a tap,
  // "See my job", "Add a video", "‹ Back to my job") is gone with its step, so the new step's heading takes focus.
  const shownStep = useRef(describedStep);
  useEffect(() => {
    if (shownStep.current === describedStep) return;
    shownStep.current = describedStep;
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>(".bare-screen h1")?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [describedStep]);
  // The answer's details and the job settings are their own screens, in the URL's hash ("#details", "#settings"):
  // the browser's back button returns from them, and a reload keeps the screen.
  // Each detail has its own screen under "#details/{screen}".
  const viewOf = (): View => {
    if (typeof window === "undefined") return "main";
    const hash = window.location.hash.slice(1);
    if (hash === "details" || hash === "settings") return hash;
    if (hash.startsWith("details/") && (DETAIL_SCREENS as readonly string[]).includes(hash.slice(8))) return hash as View;
    return "main";
  };
  const [view, setView] = useState<View>(viewOf);
  const confirmedInPlace = useRef(false);
  useEffect(() => {
    if (!confirmedInPlace.current) return;
    confirmedInPlace.current = false;
    setBriefConfirmed(true);
  }, [view]);
  // Whether "Stop using my video" is open (finding D-13; `OwnerRecordingWithdrawal`).
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  // The screens this page opened, in order, so "‹ Back" returns to the one it came from (the job page or the menu).
  const viewStack = useRef<View[]>([]);
  useEffect(() => {
    const onChange = () => afterLoaded(JOB_PAGE_LATER_SECTIONS, () => {
      const next = viewOf();
      // The browser's back button: forget the screen it left.
      if (viewStack.current.length && viewStack.current[viewStack.current.length - 1] === next) viewStack.current.pop();
      setView(next);
    });
    window.addEventListener("hashchange", onChange);
    window.addEventListener("popstate", onChange);
    return () => { window.removeEventListener("hashchange", onChange); window.removeEventListener("popstate", onChange); };
  }, []);
  const openView = useCallback((next: Exclude<View, "main">) => afterLoaded(JOB_PAGE_LATER_SECTIONS, () => {
    viewStack.current.push(viewRef.current);
    window.location.hash = next;
    setView(next);
    window.scrollTo?.(0, 0);
  }), []);
  /** One screen back: a detail returns to the details menu, everything else to the job page. */
  const closeView = useCallback(() => afterLoaded(JOB_PAGE_LATER_SECTIONS, () => {
    const opened = viewStack.current.pop();
    if (opened !== undefined) { window.history.back(); setView(opened); return; }
    // Reached directly (a reload or a shared link): one level up, without leaving the page.
    const parent: View = viewRef.current.startsWith("details/") ? "details" : "main";
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${parent === "main" ? "" : `#${parent}`}`);
    setView(parent);
  }), []);
  // Focus follows the screen: a deeper screen's heading on the way in; the link that opened it on the way back
  // (the "‹ Back" link and the browser's back button alike).
  const shownView = useRef(view);
  useEffect(() => {
    const previous = shownView.current;
    shownView.current = view;
    if (previous === view) return;
    const depth = (value: View) => (value === "main" ? 0 : value.startsWith("details/") ? 2 : 1);
    const opener = previous.startsWith("details/") ? previous.slice(8) : previous;
    const timer = window.setTimeout(() => {
      const target = depth(view) > depth(previous) ? document.querySelector<HTMLElement>(".bare-screen h1")
        : document.querySelector<HTMLElement>(`[data-opens="${opener}"]`);
      target?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [view]);
  const [upload, setUpload] = useState<UploadState>({ status: "idle" });
  const [fileName, setFileName] = useState<string | null>(null);
  const [existingVideoOnly, setExistingVideoOnly] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("video") === "existing");
  // Whether the link was opened for a video already made: a refused file must not leave the page that way otherwise.
  const openedForExistingVideo = useRef(existingVideoOnly);
  const selectedFile = useRef<File | null>(null);
  const operationInFlight = useRef(false);
  const [retryingProcessing, setRetryingProcessing] = useState(false);
  const [statusRefresh, setStatusRefresh] = useState(0);
  const [savingConsent, setSavingConsent] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const linkGeneration = useRef(0);
  /**
   * What to film, from the brief we drafted and they confirmed.
   *
   * Empty is a valid answer and the recorder handles it: a submission whose
   * brief we have not read yet still gets a camera, just without a list. What
   * it must never be is invented here -- a shot list that named views the task
   * does not have would be us telling somebody to film a room we imagined.
   */
  const [shotList, setShotList] = useState<ChecklistItem[]>([]);
  /**
   * The drafted brief, when there is one to confirm.
   *
   * Fullshift drafts this from the recording. After the video is received,
   * the owner reviews it before the job proceeds to evaluation.
   */
  const [brief, setBrief] = useState<DraftedBrief | null>(null);
  const [briefConfirmed, setBriefConfirmed] = useState(false);
  // What the page's own first reads filled in: the saved video's state and whether the brief was confirmed. The status
  // read starts with those reads and already reads the same job, so filling them in does not start it again.
  const loadedUpload = useRef<UploadState | null>(null);
  const loadedBriefConfirmed = useRef(false);
  // Set only when the footage was read and showed no job to draft from.
  const [taskStatementNeeded, setTaskStatementNeeded] = useState(false);
  const [taskStatement, setTaskStatement] = useState("");
  const [savingTaskStatement, setSavingTaskStatement] = useState(false);
  const [taskStatementError, setTaskStatementError] = useState<string | null>(null);
  // Links expire after a week; the expired page asks for a new one itself.
  const [freshLink, setFreshLink] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  async function requestFreshLink() {
    setFreshLink("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token ?? "")}/fresh-link`, {
        method: "POST",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        body: "{}",
      });
      setFreshLink(response.ok ? "sent" : "failed");
    } catch {
      setFreshLink("failed");
    }
  }
  // A confirmed brief can be reopened: emails tell a site that was not cleared
  // to update its answers when something changes, so the answers stay editable.
  const [editingBrief, setEditingBrief] = useState(false);
  const [siteAccount, setSiteAccount] = useState<SiteAccount | null>(null);
  /**
   * What this link may do. A film-only colleague link never shows the brief
   * confirm UI -- confirming is an attestation only the operator's own link
   * carries -- so the recorder is what they see. Defaults to owner, matching
   * the server, which reads an absent scope as owner.
   */
  const [scope, setScope] = useState<"owner" | "film">("owner");

  // The recording statement "Add a video" shows above "Agree and continue" (v6, or v8 once it is turned on:
  // `ADD_VIDEO_STATEMENT_V8`), and the version its press records: one pair, so the two cannot differ.
  const addVideoStatement = addVideoRecordingStatement();
  async function confirmRecordingConsent() {
    if (operationInFlight.current || scope !== "owner"
      || link.status !== "held" || !link.recordingConsentAvailable) return;
    const generation = linkGeneration.current;
    operationInFlight.current = true;
    setSavingConsent(true);
    setConsentError(null);
    try {
      const response = await fetch(`/api/self-capture/uploads/${encodeURIComponent(token)}/recording-consent`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }),
        // The version of the exact sentence shown above the button (a sharing statement: the job is shared with the
        // deployment companies Fullshift approves, so the server writes the listing record with it when it has none).
        body: JSON.stringify({ granted: true, statementVersion: addVideoStatement.version }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) throw new Error(result?.error || "We could not save your permission. Try again shortly.");
      const statusResponse = await fetch(`/api/self-capture/uploads/${encodeURIComponent(token)}/status`);
      const data = await statusResponse.json().catch(() => null);
      if (!statusResponse.ok || !data?.ok) throw new Error("Your permission is saved. Reopen this link to see whether you can add a video.");
      // The screen it opens may show a later section: it opens once that code is in, as a press does (`afterLoaded`).
      await loadingOf(JOB_PAGE_LATER_SECTIONS);
      if (linkGeneration.current !== generation) return;
      // The filming step replaces "Agree and continue": it takes the keyboard (stress test H-22).
      filmStepFocus.arm();
      setLink(data.state === "held" ? {
        status: "held", detail: String(data.detail || "This job can't take a video yet."),
        blockers: Array.isArray(data.blockers) ? data.blockers.map(String) : [],
        openQuestions: Array.isArray(data.openQuestions) ? data.openQuestions.map(String) : [],
        holdReason: data.holdReason, selfCaptureSwitch: data.selfCaptureSwitchAvailable === true,
        recordingConsentAvailable: data.recordingConsentAvailable === true,
      } : { status: "valid", accepts: data.accepts ?? ["mov", "mp4"], expiresAt: String(data.expiresAt || "") });
    } catch (error) {
      if (linkGeneration.current === generation) setConsentError(messageOf(error, "We could not save your permission."));
    } finally {
      if (linkGeneration.current === generation) {
        operationInFlight.current = false;
        setSavingConsent(false);
      }
    }
  }

  /** Where the task stands, for the operator who has no account to check. */
  const [status, setStatus] = useState<TaskStatus | null>(null);
  const [currentStatusKnown, setCurrentStatusKnown] = useState(false);
  // When the last good status read arrived, and whether the reads since have failed (the status shown is then that
  // read's, said with its time, until LAST_STATUS_HOLD_MS has passed).
  const [statusReadAt, setStatusReadAt] = useState<number | null>(null);
  const [statusStale, setStatusStale] = useState(false);
  // The last read failed on our side (5xx, the network, a timeout). Past the hold the page says so, with a retry, and
  // keeps the last applicants it read, dated (stress test, 2026-11-24). A refused read (4xx) is not this: it is unknown.
  const [statusReadFailing, setStatusReadFailing] = useState(false);
  // Whether a status read has ended in this page load, answered or failed. Until one has, a saved job's page holds its
  // place (`statusPending`) rather than drawing the plain layout that its first look would replace at once.
  const [statusReadEnded, setStatusReadEnded] = useState(false);
  const lastStatusReadAt = useRef<number | null>(null);
  // When the server last gave an outlook in time. A late one keeps that outlook only within the same hold as a kept
  // status; past it the page shows its plain working screen, never a phase it can no longer vouch for.
  const [outlookReadAt, setOutlookReadAt] = useState<number | null>(null);
  const [outlookKept, setOutlookKept] = useState(false);
  const lastOutlookReadAt = useRef<number | null>(null);
  // An unreadable poll must not turn a known Fullshift stop into a site action.
  const [blueprintActionPending, setBlueprintActionPending] = useState(false);
  // A hold with no step scheduled: nothing is said to be with Fullshift or the site.
  const [heldWithoutStep, setHeldWithoutStep] = useState(false);
  const currentStatus = useRef(status);
  currentStatus.current = status;

  // Whether the camera button below is worth anything on this device. A coarse
  // check on purpose: the cost of being wrong is one extra QR code on a phone,
  // or one missing QR code on a laptop that can still copy the URL out of its
  // own address bar.
  const onAPhone =
    isLikelyPhone();
  const pageUrl = typeof window === "undefined" ? "" : window.location.href;
  const inputRef = useRef<HTMLInputElement>(null);
  /** The film or upload step, which takes focus once "Agree and continue" opens it. */
  const filmStepRef = useRef<HTMLDivElement>(null);
  /** One-tap copy on the desktop handoff, where the QR alone asks too much. */
  const [linkCopied, setLinkCopied] = useState(false);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 4_000);
    } catch {
      // Clipboard unavailable (permissions, non-secure context). The URL is
      // rendered beside the button, so selecting it by hand still works.
    }
  }, [pageUrl]);

  useEffect(() => {
    const generation = ++linkGeneration.current;
    setUpload({ status: "idle" });
    setFileName(null);
    selectedFile.current = null;
    operationInFlight.current = false;
    setRetryingProcessing(false);
    setSavingConsent(false);
    setConsentError(null);
    setBrief(null);
    setBriefConfirmed(false);
    loadedUpload.current = null;
    loadedBriefConfirmed.current = false;
    setScope("owner");
    setExistingVideoOnly(new URLSearchParams(window.location.search).get("video") === "existing");
    if (!token) {
      setLink({ status: "invalid", message: "This link is missing its code." });
      return;
    }

    return () => {
      if (linkGeneration.current === generation) linkGeneration.current++;
    };
  }, [token]);

  // The first read of each of the two below after boot takes the answer the entry asked for while this page's code
  // loaded (`earlyReads.ts`); every later one fetches.
  // These two reads' good answers, like the status read's below, are transitions: the page's first reads draw it
  // whole, and React renders them together and in slices, so the page stays responsive. A failed or refused read
  // applies at once.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    briefUnread.current = false;
    // A missing brief must not prevent the capture page from opening.
    (async () => {
      try {
        const url = jobPageReads(token).brief;
        const response = await (takeEarlyRead(url) ?? fetch(url));
        const data = (await response.json().catch(() => null)) as {
          ready?: boolean;
          scope?: "owner" | "film";
          brief?: (DraftedBrief & { shotList?: ChecklistItem[]; confirmedAtIso?: string | null });
          taskStatementNeeded?: boolean;
          account?: SiteAccount | null;
        } | null;
        if (cancelled) return;
        briefUnread.current = failedOnOurSide(response, data);
        if (!response.ok) return;
        if (data?.ready && data.brief) loadedBriefConfirmed.current = Boolean(data.brief.confirmedAtIso);
        startTransition(() => {
          if (data?.scope === "film" || data?.scope === "owner") setScope(data.scope);
          if (!data?.ready || !data.brief) return;
          if (Array.isArray(data.brief.shotList)) setShotList(data.brief.shotList);
          setBrief({
            summary: data.brief.summary,
            captureMode: data.brief.captureMode,
            proposed: data.brief.proposed ?? [],
            unresolved: data.brief.unresolved ?? [],
            successCriteria: data.brief.successCriteria ?? null,
            operatorAnswers: data.brief.operatorAnswers ?? null,
            operatorUnknown: data.brief.operatorUnknown ?? null,
            pilotIntent: data.brief.pilotIntent ?? null,
            confirmedBy: data.brief.confirmedBy ?? null,
            confirmedAtSubmission: data.brief.confirmedAtSubmission === true,
          });
          setBriefConfirmed(loadedBriefConfirmed.current);
          setTaskStatementNeeded(data.taskStatementNeeded === true);
          setSiteAccount(data.account ?? null);
        });
      } catch {
        if (!cancelled) briefUnread.current = true;
        // No list. The camera still works.
      }
    })();

    return () => { cancelled = true; };
  }, [token, briefAttempt]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    (async () => {
      try {
        const url = jobPageReads(token).upload;
        const response = await (takeEarlyRead(url) ?? fetch(url));
        const data = await response.json().catch(() => null);
        if (cancelled) return;

        // A read that failed on our side says nothing about the link: it is read again, and only a refusal ends it.
        if (failedOnOurSide(response, data)) {
          setLink({ status: "unreachable", message: data?.error || LINK_UNCHECKED });
          return;
        }

        if (!response.ok || !data?.ok) {
          // "Lost your link?" by phone is downloaded on demand: the page says the link no longer works with it, once its
          // code is in, as it always did.
          if (data?.textAlertsAvailable === true) {
            await loadingOf([LostLinkByPhone]);
            if (cancelled) return;
          }
          setLink({
            status: "invalid",
            message: data?.error || "This job link is not valid or has expired.",
            ...(data?.textAlertsAvailable === true ? { textAlertsAvailable: true } : {}),
            ...(data?.code === "capture_update_superseded" ? { replaced: true } : {}),
          });
          return;
        }

        startTransition(() => setIsVideoUpdate(data.isVideoUpdate === true));
        const received = receivedVideoResult(data);
        if (received) {
          loadedUpload.current = received;
          startTransition(() => {
            setLink({
              status: "valid",
              accepts: Array.isArray(data.accepts) ? data.accepts : ["mov", "mp4"],
              expiresAt: String(data.expiresAt || ""),
            });
            setUpload(received);
          });
          return;
        }

        if (data.state === "held") {
          startTransition(() => setLink({
            status: "held",
            detail: String(data.detail || "This job can't take a video yet."),
            blockers: Array.isArray(data.blockers) ? data.blockers.map(String) : [],
            openQuestions: Array.isArray(data.openQuestions)
              ? data.openQuestions.map(String)
              : [],
            holdReason: typeof data.holdReason === "string" ? data.holdReason : null,
            selfCaptureSwitch: data.selfCaptureSwitchAvailable === true,
            recordingConsentAvailable: data.recordingConsentAvailable === true,
          }));
          return;
        }

        const unconfirmed: UploadState | null = data.uploadState === "status_unavailable"
          ? { status: "failed", message: "We could not confirm your video's saved status. Keep the original file and check this page again before sending it." }
          : null;
        if (unconfirmed) loadedUpload.current = unconfirmed;
        startTransition(() => {
          setLink({
            status: "valid",
            accepts: Array.isArray(data.accepts) ? data.accepts : ["mov", "mp4"],
            expiresAt: String(data.expiresAt || ""),
          });
          if (unconfirmed) {
            setExistingVideoOnly(true);
            setUpload(unconfirmed);
          }
        });
      } catch {
        if (!cancelled) {
          setLink({ status: "unreachable", message: LINK_UNCHECKED });
        }
      }
    })();

    return () => { cancelled = true; };
  }, [token, linkAttempt]);

  /** Learned while a video was being sent: the same screen the link opens on from now on. */
  const linkReplaced = useCallback((message: string) => {
    setUpload({ status: "idle" });
    setLink({ status: "invalid", message, replaced: true });
  }, []);

  const send = useCallback(
    async (file: File) => {
      if (operationInFlight.current) return;
      // Over the limit (1 GB, `captureVideoLimit.ts`): said in the browser the moment the file is chosen, before any byte is
      // sent and before the page moves to an upload (owner, 2026-12-02). The same file is never offered again (`final`).
      if (isCaptureVideoTooLarge(file)) {
        selectedFile.current = null;
        setFileName(file.name);
        setUpload({ status: "failed", message: VIDEO_TOO_LARGE, final: true });
        return;
      }
      operationInFlight.current = true;
      const generation = linkGeneration.current;
      selectedFile.current = file;
      setExistingVideoOnly(true);
      const existingUrl = new URL(window.location.href);
      existingUrl.searchParams.set("video", "existing");
      window.history.replaceState(window.history.state, "", existingUrl);
      setFileName(file.name);
      setUpload({ status: "uploading", percent: 0 });
      // Measuring and posting live in `selfCaptureVideo`, shared with the start
      // form, so both go through the same checks.
      try {
        const outcome = await uploadSelfCaptureVideo(token, file, (percent) => {
          if (linkGeneration.current === generation) setUpload({ status: "uploading", percent });
        });
        if (linkGeneration.current === generation) {
          // "Video received." replaces the button the keyboard was on: it takes focus (stress test H-22).
          if (outcome.status !== "failed") { receivedLine.arm(); setVideoJustSent(true); }
          if (outcome.status === "failed" && outcome.replaced) linkReplaced(outcome.message); else setUpload(outcome);
          // Refused for good: the camera comes back, as before the file was chosen.
          if (outcome.status === "failed" && outcome.final && !openedForExistingVideo.current) {
            setExistingVideoOnly(false);
            existingUrl.searchParams.delete("video");
            window.history.replaceState(window.history.state, "", existingUrl);
          }
        }
      } finally { if (linkGeneration.current === generation) operationInFlight.current = false; }
    },
    [linkReplaced, token],
  );

  async function retryProcessing() {
    if (operationInFlight.current || upload.status !== "processing_pending" || !upload.processingRetryAvailable) return;
    operationInFlight.current = true;
    const generation = linkGeneration.current;
    setRetryingProcessing(true);
    try {
      const outcome = await retrySelfCaptureProcessing(token);
      if (linkGeneration.current !== generation) return;
      if (outcome.status === "failed" && outcome.replaced) linkReplaced(outcome.message);
      else setUpload(outcome.status === "failed"
        ? { status: "processing_pending", message: outcome.message, processingRetryAvailable: false }
        : outcome);
    } finally {
      if (linkGeneration.current === generation) {
        operationInFlight.current = false;
        setRetryingProcessing(false);
      }
    }
  }

  // The site's own changes to the upload and the brief, for the status reading below: what the first reads filled in counts
  // as the state before them (no upload, not confirmed).
  const uploadPressed = upload === loadedUpload.current ? "idle" : upload.status;
  const briefConfirmedPressed = briefConfirmed && !loadedBriefConfirmed.current;
  useEffect(() => {
    let alive = true;
    let reading: AbortController | null = null;
    // A refused read (any 4xx: the link is not valid, not allowed or gone) makes the status unknown at once, with the
    // simulation link cleared. A read that fails on our side (5xx, the network, a timeout) after a good one keeps
    // that status, said with its time, within the hold; otherwise the status is unknown, as it is before any read.
    const readFailed = (refused: boolean) => {
      setStatusReadEnded(true);
      setStatusReadFailing(!refused);
      const at = lastStatusReadAt.current;
      if (!refused && at !== null && Date.now() - at < LAST_STATUS_HOLD_MS) { setStatusStale(true); return; }
      lastStatusReadAt.current = null;
      setStatusStale(false);
      setCurrentStatusKnown(false);
      // A refused read keeps nothing of the job: no simulation link and no applicants.
      setStatus(previous => previous ? { ...previous, siteAdvisory: null, outcome: null,
        ...(refused ? { sceneViewUrl: null, companyStatus: null } : {}) } : null);
    };
    // One read: what it read, to tell whether anything changed (`pollStatus`), or null when it failed or its outlook was late.
    async function poll(): Promise<string | null> {
      // Every read is bounded by its own timer (AbortSignal.timeout is missing in older Safari).
      const controller = new AbortController();
      reading = controller;
      const abortTimer = setTimeout(() => controller.abort(), STATUS_POLL_TIMEOUT_MS);
      try {
        // The first read after boot takes the entry's early answer (`earlyReads.ts`), under this read's own timeout.
        const url = jobPageReads(token).status;
        const response = await (takeEarlyRead(url, controller.signal) ?? fetch(url, { signal: controller.signal }));
        const refused = typeof response.status === "number" && response.status >= 400 && response.status < 500;
        const data = refused ? null : await response.json();
        if (alive && refused) readFailed(true);
        else if (alive && response.ok && data?.status) {
          const readAt = Date.now();
          lastStatusReadAt.current = readAt;
          const outlookLate = data.outlookLate === true;
          const outlookAt = lastOutlookReadAt.current;
          const keptOutlook = outlookLate && outlookAt !== null && readAt - outlookAt < LAST_STATUS_HOLD_MS;
          if (!outlookLate) lastOutlookReadAt.current = readAt;
          else if (!keptOutlook) lastOutlookReadAt.current = null;
          const nextStatus: TaskStatus = {
            ...data.status,
            siteAdvisory: data.siteAdvisory ?? null,
            claimUrl: data.claimUrl ?? null,
            sceneViewUrl: data.sceneViewUrl ?? null,
            // An outlook that missed the server's deadline is not a new phase: the last good one stays, within the hold.
            outlook: keptOutlook ? currentStatus.current?.outlook ?? null : outlookLate ? null : data.outlook ?? null,
            jobFacts: data.scope === "owner" ? data.jobFacts ?? null : null,
            robotKinds: data.scope === "owner" ? parseRobotPreference(data.robotKinds) : null,
            openTo: data.scope === "owner" ? parseOpenTo(data.openTo) : null,
            successRuleDraft: data.scope === "owner" ? sanitizeJobBriefDoneDraft(data.successRuleDraft) : null,
            jobDates: data.scope === "owner" ? storedJobDates(data.jobDates) : null,
            visitRules: data.scope === "owner" ? sanitizeVisitRules(data.visitRules) : null,
            jobReading: data.scope === "owner" ? sanitizeJobReading(data.jobReading) : null,
            jobBrief: data.scope === "owner" ? sanitizeSiteJobBrief(data.jobBrief) : null,
            jobBriefPending: data.scope === "owner" && data.jobBriefPending === true,
            jobDrawing: data.scope === "owner" ? sanitizeJobDrawingKind(data.jobDrawing) : null,
            firstLookTable: data.scope === "owner" && data.firstLookTable && Array.isArray(data.firstLookTable.rows) ? data.firstLookTable : null,
            simulationContents: data.scope === "owner" ? readSimulationContents(data.simulationContents) : null,
            captureReceived: data.captureReceived === true,
            targetChoice: data.scope === "owner" && isTargetChoice(data.targetChoice) ? data.targetChoice : null,
            destinationChoice: data.scope === "owner" && isDestinationChoice(data.destinationChoice) ? data.destinationChoice : null,
            destinationAnswered: data.scope === "owner" && data.destinationAnswered === true,
            robotFit: data.scope === "owner" && isRobotFit(data.robotFit) ? data.robotFit : null,
            robotFitHold: data.scope === "owner" && isRobotFitHold(data.robotFitHold) ? data.robotFitHold : null,
            successThresholds: data.scope === "owner" && isSuccessThresholds(data.successThresholds) ? data.successThresholds : null,
            answer: data.scope === "owner" && isSiteAnswer(data.answer) ? data.answer : null,
            companyStatus: data.scope === "owner" && data.companyStatus?.sharing ? {
              sharing: data.companyStatus.sharing,
              companies: isSiteCompanyActivity(data.companyStatus.companies) ? data.companyStatus.companies : undefined,
              descriptionOnly: data.companyStatus.descriptionOnly === true,
              described: sanitizeDescribedView(data.companyStatus.described),
              taskFamily: typeof data.companyStatus.taskFamily === "string" ? data.companyStatus.taskFamily : undefined,
              companiesRead: isCompaniesReadSiteWords(data.companyStatus.companiesRead) ? data.companyStatus.companiesRead : undefined,
              pilotOffers: sanitizeSitePilotOffers(data.companyStatus.pilotOffers) ?? undefined,
              jobKind: (PILOT_OFFER_JOB_TYPES as readonly unknown[]).includes(data.companyStatus.jobKind)
                ? data.companyStatus.jobKind as OfferJobType : undefined,
            } : null,
            textAlerts: data.scope === "owner" ? sanitizeTextAlertsView(data.textAlerts) : null,
            proofCodeEntry: data.scope === "owner" && data.proofCodeEntry === true,
            proofCodeTo: data.scope === "owner" && data.proofCodeEntry === true && typeof data.proofCodeTo === "string"
              && data.proofCodeTo.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.proofCodeTo) ? data.proofCodeTo : null,
            proofCodeHeld: data.scope === "owner" && data.proofCodeEntry === true && data.proofCodeHeld === true,
          };
          // A transition, as the brief and upload reads' good answers above; `readFailed` applies at once. A later section
          // this status shows (`jobPageLaterSections.ts`) starts downloading as the transition renders it, and React keeps
          // the screen it has until that code is in, then draws the new one whole: no fallback, no empty frame, no shift.
          // On a reload the code comes from the browser's cache, in the same moment.
          startTransition(() => {
            if (!outlookLate) setOutlookReadAt(readAt);
            setOutlookKept(keptOutlook);
            setStatusReadAt(readAt);
            setStatusReadEnded(true);
            setStatusStale(false);
            setStatusReadFailing(false);
            setCurrentStatusKnown(true);
            setBlueprintActionPending(data.status.outcome?.actionOwner === "blueprint" || data.status.outcome?.actionOwner === "none");
            setHeldWithoutStep(data.status.outcome?.actionOwner === "none");
            setStatus(nextStatus);
          });
          return outlookLate ? null : statusFingerprint(data);
        } else if (alive) readFailed(false);
      } catch { if (alive) readFailed(false); }
      finally { clearTimeout(abortTimer); if (reading === controller) reading = null; }
      return null;
    }
    // Read now and while the page is visible, less often while nothing changes (`statusPolling.ts`); the site's own press
    // (a new `statusRefresh`, an upload, a confirmed brief) starts it again from now. What the page's first reads filled in
    // is not a press: the first status read already reads it.
    const stop = pollStatus(poll);
    return () => { alive = false; stop(); reading?.abort(); };
  }, [token, uploadPressed, briefConfirmedPressed, statusRefresh]);

  // A status read that got through is the moment to try the others again.
  useEffect(() => {
    if (link.status === "unreachable") setLinkAttempt(value => value + 1);
    if (briefUnread.current) setBriefAttempt(value => value + 1);
  }, [statusReadAt]);

  // The hold ends on time even while a read is still waiting: the status is then unknown, as before any read.
  useEffect(() => {
    if (!statusStale || statusReadAt === null) return;
    const timer = setTimeout(() => {
      lastStatusReadAt.current = null;
      setStatusStale(false);
      setCurrentStatusKnown(false);
      setStatus(previous => previous ? { ...previous, siteAdvisory: null, outcome: null } : null);
    }, Math.max(0, statusReadAt + LAST_STATUS_HOLD_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [statusStale, statusReadAt]);
  // A kept outlook ends on time even between reads: the plain working screen then shows until a good outlook arrives.
  useEffect(() => {
    if (!outlookKept || outlookReadAt === null) return;
    const timer = setTimeout(() => {
      lastOutlookReadAt.current = null;
      setOutlookKept(false);
      setStatus(previous => previous ? { ...previous, outlook: null } : null);
    }, Math.max(0, outlookReadAt + LAST_STATUS_HOLD_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [outlookKept, outlookReadAt]);
  // Once the job's content has shown (its first status read ended), the later sections' code is fetched at idle, so a
  // later read or press that shows one draws it at once. Not on a filming-only link, which shows none of them.
  useEffect(() => {
    if (!statusReadEnded || scope !== "owner") return;
    return scheduleIdleTask(() => void loadJobPageLaterSections());
  }, [statusReadEnded, scope]);
  // The simulation link changes no status: failed reads leave it, until its view ticket is near its end.
  useEffect(() => {
    if (statusReadAt === null) return;
    const timer = setTimeout(() => setStatus(previous => previous?.sceneViewUrl ? { ...previous, sceneViewUrl: null } : previous),
      Math.max(0, statusReadAt + SCENE_LINK_KEEP_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [statusReadAt]);

  const accepts =
    link.status === "valid" ? link.accepts.map((item) => `.${item}`).join(",") : ".mov,.mp4";

  // Saved on this device, or on another one: the laptop that showed the QR
  // code reaches the same layout once the phone's recording lands.
  // Updates get their own immutable capture under this same job: on a new-video link ("Send a new video") the status
  // read is the job's, whose first video was received long before, so only this link's own upload counts (its own
  // status read, or this page's send); otherwise the link read as done and offered no file input (stress test 2026-12-03).
  const saved = upload.status === "processing_pending" || upload.status === "held"
    || upload.status === "done" || (status?.captureReceived === true && !isVideoUpdate);
  const ownerJob = saved && (link.status === "valid" || link.status === "held") && scope === "owner";
  // One focus pattern for a press that saves (`keepFocus.ts`, stress test H-22): the step or line that replaces the button.
  const filmStepFocus = useFocusAfterPress<HTMLDivElement>(link.status === "valid", filmStepRef);
  const receivedLine = useFocusAfterPress<HTMLDivElement>(saved);
  // A video this page just sent: said once, here, even where the job's first look came before it (see below).
  const [videoJustSent, setVideoJustSent] = useState(false);

  // The link waits on the account: before a video, or after one that arrived before it.
  const accountHold = link.status === "held"
    && (link.holdReason === "site_account_required" || link.holdReason === "footage_before_account");

  // Older status writers can still project optional corrections as a next
  // step. A received, authorized source stays with Fullshift; real holds and
  // bounded outcomes keep their own visible explanation.
  const optionalCorrectionHint = saved && link.status === "valid" && !status?.outcome
    && (status?.decision === "confirm_brief" || status?.decision === "add_views");
  const preparationUpdate = "We're preparing your job. Nothing is needed from you.";
  // The answer leads the page once there is one. It never waits on the brief, so the brief's
  // forms below become an optional correction of the job we read from the video.
  const answer = saved && scope === "owner" && currentStatusKnown ? status?.answer ?? null : null;
  // The job's page says "We're watching your video." while it reads one. A job can have its first look before any video,
  // from what its description states (owner, 2026-12-02); its page then says nothing of a video just sent, so the line
  // "Video received." does, alone (its other controls are the job page's own).
  const answerSaysReading = Boolean(answer) && (answer?.state === "reading" || status?.outlook?.phase === "reading");
  const companyStatus = scope === "owner" && currentStatusKnown ? status?.companyStatus : null;
  const canWithdrawDescription = companyStatus?.descriptionOnly === true;
  const jobSentence = answer?.job.sentence;
  const answerSettled = answer?.state === "ready" || answer?.state === "cannot_assess";
  // What the simulation of the site showed about the answer's robot (its reach in the scene), for the details screen.
  const robotFit = status?.robotFit ?? null;
  const answerPick = answer?.state === "ready" ? answer.pick : null;
  // Fullshift runs no robot software in the simulation (the early trial was dropped on 2026-11-14), so the page reads no
  // run: the details say only what the scene showed about the pick's reach.
  const robotCheck = useMemo(() => robotCheckOf(robotFit, answerPick), [robotFit, answerPick]);
  // Under an answer (still reading, or settled) the status card keeps only what the site still has to do or know: a step of its
  // own, a new video, an account, recording permission or a withdrawal, or an ended job. Waits on the
  // simulation are the proof section's to say, so the card does not repeat them as if the job were waiting.
  const siteStillHasSomething = !answer || link.status !== "valid" || upload.status === "held" || Boolean(status && (
    (status.operatorAction && !optionalCorrectionHint) || status.outcome?.actionOwner === "site"
    || (SITE_DECISIONS.has(status.decision) && !optionalCorrectionHint) || RIGHTS_NOTICE.test(`${status.headline} ${status.outcome?.reason ?? ""}`)));
  const quietCard = !siteStillHasSomething;
  // Before any video, the "record" status says what this very page is for (its title and its camera button), so it is not said again.
  const recordOnThisPage = !saved && link.status === "valid"
    && status?.decision === "record" && !status.outcome;
  const needsRecordingPermission = link.status === "held" && scope === "owner" && link.recordingConsentAvailable;
  const permissionComesFirst = needsRecordingPermission && !saved
    && (status?.decision === "record" || status?.decision === "confirm_brief");
  // A withdrawn recording takes no new footage, edits or sharing: those controls are not offered once the withdrawal is known.
  const [withdrawn, setWithdrawn] = useState(false);
  // What companies read of the site's sentence, shown under "What companies read" (2026-11-24): the sentence's one place.
  const companiesReadSentenceShown = Boolean(companyStatus?.companiesRead?.sentence && "text" in companyStatus.companiesRead.sentence)
    && !withdrawn && !(describedStep === "video" && !saved && Boolean(companyStatus?.described));
  // A job withdrawn before it ever had a video (owner-approved, stress test 2026-11-29, H-18): the status says it was
  // withdrawn, and nothing about recording permission, keeping the link or saving it to an account.
  const withdrawnWithoutVideo = currentStatusKnown && status?.withdrawnWithoutVideo === true;
  // A withdrawal closes everything at once: no simulation link, and no hold of an earlier status.
  const closeForWithdrawal = () => {
    setWithdrawn(true);
    lastStatusReadAt.current = null;
    if (statusStale) { setStatusStale(false); setCurrentStatusKnown(false); }
    setStatus(previous => previous?.sceneViewUrl ? { ...previous, sceneViewUrl: null } : previous);
  };

  // One current update. Saved jobs show it before results; a fresh capture
  // keeps the recorder first. Optional corrections do not become next steps.
  // Processing details, the scene link and the optional account: in the card before an answer, in "More for this job" under one.
  // Processing details: the per-job site assessment has ended (2026-11-11), so it is shown only for an older job that
  // already has a finished assessment result; there is no retry.
  const finishedAdvisory = status?.siteAdvisory?.state === "ready" ? status.siteAdvisory : null;
  const advisory = status && currentStatusKnown && finishedAdvisory ? <SiteAdvisoryReport advisory={finishedAdvisory} /> : null;
  // The simulation link is never offered once a withdrawal is known on this page.
  // Nor while simulation is switched off (owner, 2026-12-24), whatever the status carries.
  const sceneViewUrl = !simulationOn() || withdrawn || (link.status === "held" && link.holdReason === "recording_consent_withdrawn")
    ? null : status?.sceneViewUrl ?? null;
  const offerAccount = Boolean(status?.claimUrl) && !accountHold && !withdrawnWithoutVideo;
  const cardExtras = status && currentStatusKnown && (finishedAdvisory || sceneViewUrl || offerAccount) ? <>
      {finishedAdvisory && <SiteAdvisoryReport advisory={finishedAdvisory} />}
      {sceneViewUrl && (
        <p className={answer ? "job-more-row" : undefined} style={answer ? undefined : { margin: "10px 0 0" }}>
          <a className="ms-text-link" href={sceneViewUrl} target="_blank" rel="noreferrer">
            {VIEW_SIMULATION_LABEL}
          </a>
        </p>
      )}
      {offerAccount && status.claimUrl && (
        <details style={answer ? undefined : { marginTop: "10px" }}>
          <summary>Save to my account</summary>
          <p className="ms-field-hint">Your private link already opens this job. Save it to an account to keep it with your other jobs.</p>
          <a className="ms-text-link" href={status.claimUrl}>
            Save to my account
          </a>
        </details>
      )}
    </> : null;
  const staleStatusNotice = currentStatusKnown && statusStale && statusReadAt !== null ? <p role="status" className="ms-field-hint">
    {`This is your job as of ${new Date(statusReadAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. We could not check for anything newer just now and are trying again.`}
  </p> : null;
  const statusCard = status && currentStatusKnown && !recordOnThisPage && !permissionComesFirst
    && (!quietCard || (cardExtras && !answer)) ? (
    // Under a first look, Bench's panel for what waits on the site (2026-12-11), above the job's chapters; before one, the
    // plain card in the narrow column.
    <div className={answer ? "jp-status-card" : undefined} style={answer ? undefined : {
        border: "1px solid var(--ms-rule)",
        padding: "16px",
        marginBottom: "24px",
        background: "var(--ms-paper)",
      }}
    >
      {!quietCard && <><strong>{status.outcome ? status.headline : upload.status === "processing_pending" || upload.status === "held"
        ? "Your video is saved."
        : optionalCorrectionHint ? preparationUpdate
        : existingVideoOnly && !saved && status.decision !== "add_views"
          ? "Your job is saved."
          : status.headline}</strong>
      {/* A site outside the United States: its link cannot take a video (`capture_region_unapproved`), so "You can add a
          video from your job page any time." would contradict the hold said on this page. */}
      {status.operatorAction && !optionalCorrectionHint && !(link.status === "held" && link.holdReason === "capture_region_unapproved") && (
        <p className="ms-field-hint" style={{ margin: "8px 0 0" }}>
          {status.operatorAction}
        </p>
      )}
      <TaskOutcomeNotice showTitle={false} outcome={status.outcome} />
      </>}
      {!answer && cardExtras}
    </div>
  ) : null;

  // The site's brief, on its owner link. Owner decision 2026-11-07: a site
  // confirms its task when it submits it, and a job from before that still
  // needs its one click, so that click is reachable in every state of this
  // page: before filming, after it, while processing and during a Fullshift
  // stop. It is never "optional": it is the step that lets Fullshift run the
  // job. A confirmed brief stays read-only while Fullshift's own step is open.
  // While the review still has the account step's result to say, it keeps its place until the site moves on (`view`).
  const onBriefConfirmed = (confirmed: DraftedBrief, savingAccount: boolean) => {
    setBrief(confirmed);
    if (savingAccount) { confirmedInPlace.current = true; setStatusRefresh(value => value + 1); return; }
    setBriefConfirmed(true); setEditingBrief(false);
  };
  // A job posted from its description (owner, 2026-11-29), with or without a video since: "Change my job description" is
  // the one box its page uses to reword the sentence, with "Save", and never asks a name (owner, 2026-11-30; S-4). Its
  // other answers stay with the job page's quick questions. An older video job keeps the longer editor, its name optional.
  const postedFromDescription = status?.companyStatus?.described?.posted === true;
  const onReworded = (summary: string) => setBrief(current => current ? { ...current, summary } : current);
  const describedEditor = scope === "owner" && brief ? <RewordForm token={token} sentence={brief.summary} id="job-reword"
    label={EDIT_JOB_LABEL} saveLabel={REWORD_SAVE_CHANGE} savedLine={REWORD_SAVED}
    onSaved={summary => { onReworded(summary); setStatusRefresh(value => value + 1); }} /> : null;
  const briefSection = scope !== "owner" || !brief || withdrawn ? null : editingBrief ? (
    <details open id="job-brief-editor" style={{ marginBottom: "8px" }}>
      <summary>{EDIT_JOB_LABEL}</summary>
      {postedFromDescription ? describedEditor : <>
        <p className="ms-field-hint">If you change the job or what counts as done, confirm it again.</p>
        <TaskBriefReview key={token} token={token} brief={brief} account={siteAccount} optionalAccount onConfirmed={onBriefConfirmed} />
      </>}
    </details>
  ) : briefConfirmed && blueprintActionPending ? (
    <details style={{ margin: "16px 0" }}>
      <summary>Your job description</summary>
      <p>{brief.summary}</p>
      <p className="ms-field-hint">Saved with your job.</p>
    </details>
  ) : briefConfirmed ? (
    <p className="ms-field-hint" style={{ marginBottom: "8px" }}>
      {brief.confirmedAtSubmission ? "You confirmed this job when you sent it." : "Your job description is confirmed."}{" "}
      <button type="button" className="ms-text-link" onClick={() => afterLoaded(JOB_PAGE_LATER_SECTIONS, () => setEditingBrief(true))}>
        {EDIT_JOB_LABEL}
      </button>
    </p>
  ) : answer ? (
    <details aria-label="Your job description" style={{ margin: "16px 0" }}>
      <summary>Did we read the job wrong?</summary>
      <p className="ms-field-hint">Correct the job here and confirm it.</p>
      <TaskBriefReview key={token} token={token} brief={brief} account={siteAccount} optionalAccount onConfirmed={onBriefConfirmed} />
    </details>
  ) : (
    <details aria-label="Your job description" style={{ margin: "16px 0" }}>
      <summary>Confirm your job description</summary>
      <p className="ms-field-hint">Check the job and answers, fix anything we got wrong, and confirm.</p>
      <TaskBriefReview key={token} token={token} brief={brief} account={siteAccount} optionalAccount onConfirmed={onBriefConfirmed} />
    </details>
  );

  // While the job's status cannot be read, the page says so rather than nothing: checking, or that the read failed, with a
  // retry (the page also keeps trying on its own).
  const statusUnknownNotice = statusReadFailing
    ? <div role="alert" className="site-status-failed">
      <p className="ms-field-hint">{STATUS_READ_FAILED}</p>
      <button type="button" className="ms-text-link" onClick={() => { setStatusReadFailing(false); setStatusRefresh(value => value + 1); }}>
        {STATUS_READ_RETRY}</button>
    </div>
    : <p role="status" className="ms-field-hint">Checking where your job stands…</p>;
  const statusUnknown = ownerJob && !currentStatusKnown ? statusUnknownNotice : null;
  // The applicants of the last good read, kept while reads fail on our side, said with their time. Never after a refused
  // read (cleared there) or a withdrawal.
  const keptCompanyStatus = scope === "owner" && !currentStatusKnown && statusReadFailing && !withdrawn && statusReadAt !== null
    && status?.companyStatus?.sharing && status.companyStatus.sharing.state !== "not_shared" ? status.companyStatus : null;
  /** Opens the job description editor under "More for this job" and brings it into view. */
  const openBriefEditor = () => afterLoaded(JOB_PAGE_LATER_SECTIONS, () => {
    setEditingBrief(true);
    openView("settings");
    window.setTimeout(() => {
      const editor = document.getElementById("job-brief-editor");
      editor?.scrollIntoView?.({ block: "start" });
      editor?.querySelector("summary")?.focus();
    }, 0);
  });
  const updateVideoSection = scope === "owner" && link.status === "valid" && !withdrawn
    ? <details aria-label={NEW_VIDEO_LABEL} style={answer ? undefined : { margin: "16px 0" }}>
      <summary>{NEW_VIDEO_LABEL}</summary>
      <p className="ms-field-hint">Your job and first video stay saved.</p>
      <button type="button" className="ms-text-link" disabled={startingVideoUpdate} onClick={() => void updateVideo()}>
        {startingVideoUpdate ? "Opening…" : NEW_VIDEO_LABEL}
      </button>
      {videoUpdateError && <p role="alert">{videoUpdateError}</p>}
    </details> : null;
  const processingSection = !blueprintActionPending && upload.status === "processing_pending" ? (
    <details aria-label="Processing status" style={answer ? undefined : { margin: "16px 0" }}>
      <summary>Processing status</summary>
      <p className="ms-field-hint">{upload.message}</p>
      {upload.processingRetryAvailable && <button type="button" className="ms-text-link" disabled={retryingProcessing} onClick={() => void retryProcessing()}>
      {retryingProcessing ? "Starting…" : "Start processing again"}
      </button>}
    </details>
  ) : null;
  const stopLabel = canWithdrawDescription ? WITHDRAW_JOB_LABEL : STOP_USING_VIDEO_LABEL;
  // Held here, not in the control: the control moves when the job's status arrives, and an open confirmation stays open
  // (finding D-13).
  const replacedLink = link.status === "invalid" && link.replaced === true;
  const withdrawal = scope === "owner" && (link.status === "valid" || link.status === "held" || replacedLink)
    && (replacedLink || canWithdrawDescription || saved || link.status === "valid" || withdrawn || (link.status === "held" && link.holdReason === "recording_consent_withdrawn")) ? (
    <OwnerRecordingWithdrawal token={token} onStatus={closeForWithdrawal} descriptionOnly={canWithdrawDescription}
      open={withdrawalOpen} onOpenChange={setWithdrawalOpen}
      summaryLabel={answer || !saved ? stopLabel : undefined} onWithdrawn={() => { closeForWithdrawal(); setLink({ status: "held",
      detail: "Recording permission was withdrawn. This link no longer accepts footage.",
      blockers: [], openQuestions: [], holdReason: "recording_consent_withdrawn" }); }} />
  ) : null;
  // Once a withdrawal is known the page shows only that: no saved-video card, workspace or controls that no longer act.
  const recordingWithdrawn = scope === "owner" && Boolean(withdrawal)
    && (withdrawn || (link.status === "held" && link.holdReason === "recording_consent_withdrawn"));
  // Before the video, the guided recorder (on a phone) or the handoff link (on a computer) is the page's one filled
  // button; the upload of a file already made is then the quiet alternative. A link opened for an existing video leads with it.
  const cameraLeads = !existingVideoOnly && !saved;
  const taskStatementTooLong = taskStatement.trim().length > JOB_DESCRIPTION_MAX_LENGTH;
  const taskStatementForm = scope === "owner" && brief && taskStatementNeeded && !withdrawn ? (
                <form aria-label="Name the job" style={{ margin: "16px 0" }} onSubmit={(event) => {
                  event.preventDefault();
                  setSavingTaskStatement(true);
                  setTaskStatementError(null);
                  void (async () => {
                    try {
                      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token ?? "")}/task-statement`, {
                        method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ summary: taskStatement }),
                      });
                      const data = await response.json().catch(() => null) as { brief?: DraftedBrief; error?: string } | null;
                      if (!response.ok || !data?.brief) throw new Error(data?.error || "The job could not be saved.");
                      setBrief(current => current ? { ...current, summary: data.brief!.summary } : current);
                      setTaskStatementNeeded(false);
                    } catch (error) {
                      setTaskStatementError(messageOf(error, "The job could not be saved."));
                    } finally {
                      setSavingTaskStatement(false);
                    }
                  })();
                }}>
                  {/* When the page is asking for the sentence, the label asks too; "Optional" only for a correction. */}
                  <label htmlFor="task-statement">{status?.outlook?.phase === "waiting_on_site"
                    ? "What should the robot do?"
                    : answer
                    ? "Optional: if we read the job wrong, say what the robot should do."
                    : "We could not tell the job from your video. What should the robot do?"}</label>
                  {/* The same limit as the start form and the editor (`JOB_DESCRIPTION_MAX_LENGTH`), said, never cut off. */}
                  <textarea id="task-statement" rows={2} value={taskStatement} required
                    aria-invalid={taskStatementTooLong || undefined} aria-describedby={taskStatementTooLong ? "task-statement-too-long" : undefined}
                    placeholder="Pick up the … and place it on the …" onChange={(event) => setTaskStatement(event.target.value)} />
                  {taskStatementTooLong && <p id="task-statement-too-long" role="alert">{jobDescriptionTooLong(taskStatement.trim().length)}</p>}
                  <button type="submit" disabled={savingTaskStatement || !taskStatement.trim() || taskStatementTooLong}>
                    {savingTaskStatement ? "Saving…" : "Save"}
                  </button>
                  {taskStatementError && <p role="alert">{taskStatementError}</p>}
                </form>
  ) : null;

  // The site's quick questions, in the job packet: below an action waiting on the site (an older job's agreement under
  // Applicants, a step in the status card above the chapters, or the job's sentence, which the packet asks first).
  // Only for a shared job: a job under an older statement has no company to answer yet, and its page asks for v4 first.
  // No sentence is not a sentence the reading cannot place ("Other", asked how the work varies: A-10): a job with no
  // sentence yet keeps the general questions until its video reading gives a kind.
  const taskFamily = status?.companyStatus?.taskFamily ?? (jobSentence?.trim() ? anonymizedOpportunityDraft(jobSentence).taskFamily : undefined);
  // A draft saved without its video (owner, 2026-11-28): its quick questions are shown before it has filmed. A video is
  // optional (owner, 2026-11-29): nothing asks for one before asking a company (stress test J-24; the server's offers for
  // a draft wait for its listing, `waitingForListing`, never a video).
  const draftNeedsVideo = scope === "owner" && !withdrawn && !saved && !answer
    && companyStatus?.sharing.state === "preparing" && companyStatus.sharing.videoReceived === false;
  const jobFacts = (draftNeedsVideo || (answer && answer.sharing?.state !== "not_shared")) && scope === "owner" && !withdrawn
    // Keyed by what chooses the questions: a new reading, a new kind or a new brief starts the walk from its own first question.
    ? <JobFacts key={`${taskFamily}|${status?.jobReading?.kind ?? ""}|${status?.jobReading?.object ? "named" : ""}|${status?.jobBrief?.version ?? ""}`}
      token={token} facts={status?.jobFacts as never} taskFamily={taskFamily} reading={status?.jobReading ?? null}
      brief={status?.jobBrief ?? null} startDate={Boolean(status?.jobDates?.start)} /> : null;
  // The five an AI-robot deployment company judges a job by (owner, 2026-12-06; `SiteFacts`), under the quick questions,
  // only once the job is in front of companies: never before it was posted. Behind its own closed row, as Bench folds a
  // job's optional parts (2026-12-11): "About your site", what it is and "+"; opened, every question at once.
  const siteFactsFold = <JobFold label={SITE_FACTS_HEADING} line={SITE_FACTS_LEAD} className="jp-fold-site-facts">
    <SiteFacts token={token} facts={status?.jobFacts} />
  </JobFold>;
  // What the site would be open to (design 2026-12-14; `openTo.ts`): its own closed row beside the five, to answer or change.
  const openToFold = status?.openTo ? <JobFold label={OPEN_TO_LABEL} line={openToFact(status.openTo)?.value} className="jp-fold-open-to">
    <OpenToChoices id="job-open-to" token={token} initial={status.openTo} onSaved={() => setStatusRefresh(value => value + 1)} />
  </JobFold> : null;
  const siteFacts = answer && answer.sharing?.state !== "not_shared" && scope === "owner" && !withdrawn ? <>{siteFactsFold}{openToFold}</> : null;
  // The pilot offers block, above Applicants, while the job is in front of companies (the server sends it only then).
  // One card per company (walk 2026-12-02, F3): the offers and Applicants are given the same offers and the same
  // activity, so a company's offer is drawn once, in its own card under Applicants when it has one (`offerOfApplicant`).
  const pilotOffers = answer && scope === "owner" && !withdrawn && companyStatus?.pilotOffers && answer.sharing?.state === "visible"
    ? <PilotOffers token={token} pilot={companyStatus.pilotOffers} onChanged={() => setStatusRefresh(value => value + 1)}
      noCompanyCanSee={companyStatus.sharing.noCompanyCanSee === true} activity={companyStatus.companies} /> : null;
  // Optional text alerts, one row below Applicants and offers, while the feature is on and the job is not withdrawn.
  const textAlerts = scope === "owner" && !withdrawn && currentStatusKnown && status?.textAlerts
    ? <SiteTextAlerts token={token} view={status.textAlerts} /> : null;
  const settingsOpen = scope === "owner" && (link.status === "valid" || link.status === "held");
  // "Your jobs ›" (owner, 2026-11-28): on every owner page of a job that is not withdrawn, near Job settings.
  const yourJobs = settingsOpen && token && !withdrawn && !withdrawnWithoutVideo ? <YourJobsLink token={token} /> : null;
  const editJob = scope === "owner" && brief && !withdrawn ? <details id="job-brief-editor" open={editingBrief || undefined}
    onToggle={event => { if ((event.currentTarget as HTMLDetailsElement).open) setEditingBrief(true); }}>
    <summary>{EDIT_JOB_LABEL}</summary>
    {postedFromDescription ? describedEditor : <>
      {taskStatementForm}
      <TaskBriefReview key={token} token={token} brief={brief} account={siteAccount} optionalAccount onConfirmed={onBriefConfirmed} />
    </>}
  </details> : null;
  // The kind of robot the site wants (owner, 2026-12-01; `robotPreference.ts`): its own row in Job settings, as the start
  // form's "Add details" asked it, changed with one Save; the offers that fit the job follow it on the next read.
  const robotsSetting = scope === "owner" && !withdrawn && token && status?.robotKinds ? <details id="job-robot-preference">
    <summary>{ROBOT_PREFERENCE_SETTINGS_LABEL}</summary>
    <RobotPreferenceEditor token={token} initial={status.robotKinds} onSaved={() => setStatusRefresh(value => value + 1)} />
  </details> : null;
  // The job's dates (owner, 2026-12-08; `jobDates.ts`): its own row in Job settings, two optional date fields and one Save.
  // Shown wherever the robot row is, and also for a job with none yet (`status.robotKinds` is read with the job, as is this).
  const datesSetting = scope === "owner" && !withdrawn && token && status?.robotKinds ? <details id="job-dates">
    <summary>{JOB_DATES_SETTINGS_LABEL}</summary>
    <JobDatesEditor token={token} initial={status.jobDates ?? null} onSaved={() => setStatusRefresh(value => value + 1)} />
  </details> : null;
  // The rules visitors read once a site visit is planned (owner, 2026-12-08): one card per job, edited any time here.
  const visitRulesSetting = scope === "owner" && !withdrawn && token && status?.robotKinds ? <details id="job-visit-rules">
    <summary>{VISIT_RULES_SETTINGS_LABEL}</summary>
    <VisitRulesSetting token={token} rules={status.visitRules ?? null} onSaved={() => setStatusRefresh(value => value + 1)} />
  </details> : null;
  // Job settings: every optional control, one per row. "Stop using my video" is among them until there is an answer;
  // under an answer it sits on the job page itself, two taps from stopping (ledger AL43).
  const settingsScreen = <>
    <BareBack onClick={closeView} />
    <h1 tabIndex={-1}>Job settings</h1>
    <BareMenu label="Job settings" items={[
      ...(scope === "owner" && link.status === "valid" && !withdrawn && saved ? [{ key: "video", label: startingVideoUpdate ? "Opening…" : NEW_VIDEO_LABEL,
        onClick: () => void updateVideo() }] : []),
      ...(editJob ? [{ key: "job", label: EDIT_JOB_LABEL, body: editJob }] : []),
      ...(datesSetting ? [{ key: "dates", label: JOB_DATES_SETTINGS_LABEL, body: datesSetting }] : []),
      ...(visitRulesSetting ? [{ key: "visit-rules", label: VISIT_RULES_SETTINGS_LABEL, body: visitRulesSetting }] : []),
      ...(robotsSetting ? [{ key: "robots", label: ROBOT_PREFERENCE_SETTINGS_LABEL, body: robotsSetting }] : []),
      ...(status?.claimUrl && !accountHold && !withdrawn ? [{ key: "account", label: "Save to my account", href: status.claimUrl }] : []),
      ...(sceneViewUrl ? [{ key: "scene", label: VIEW_SIMULATION_LABEL, href: sceneViewUrl }] : []),
      ...(processingSection ? [{ key: "processing", label: "Processing status", body: processingSection }] : []),
      ...(advisory ? [{ key: "advisory", label: "Earlier video notes", body: advisory }] : []),
      { key: "contact", label: "Contact Fullshift about this job", href: "mailto:hello@tryblueprint.io" },
      ...(withdrawal && !answer ? [{ key: "stop", label: stopLabel, body: withdrawal }] : []),
    ]} />
    {videoUpdateError && <BareNotice role="alert">{videoUpdateError}</BareNotice>}
  </>;

  // A described job (owner, 2026-11-29; spec 12), before any video: its own page, top to bottom the status, the offers
  // that fit, Applicants, the quick questions while any are unanswered, and one "Add a video" card; Applicants and the
  // offers move above the status when something there waits on the site (owner, 2026-11-30; S-11). The focused steps
  // (the taps after posting, their end, the filming step) replace it while open.
  // Not on a new-video link, which is its upload step: the job's own page would stand where the file is chosen.
  const described = scope === "owner" && currentStatusKnown && !withdrawn && !saved && !isVideoUpdate
    ? companyStatus?.described ?? null : null;
  // A job with no video waiting for its recording agreement is, since 2026-11-29, almost always a described job, whose
  // page needs its status. Until the status is read the page says where it is (checking, or the read failed, with a
  // retry) and offers no filming step: the step and its agreement read as if a video were needed (stress test lane H,
  // 2026-11-29). "Add a video" (`?step=video`) still opens the filming step at once.
  const waitingForStatus = scope === "owner" && !currentStatusKnown && !saved && !withdrawn && link.status === "held"
    && link.holdReason === "recording_consent_required" && describedStep !== "video";
  // The same for a link that can film now, but only until that first read ends: a failed read must not block filming. A
  // job posted from its description has its own page, which would otherwise replace a filming step shown first.
  const firstStatusOut = scope === "owner" && !statusReadEnded && !saved && !withdrawn && link.status === "valid"
    && !isVideoUpdate && describedStep !== "video";
  // A saved job whose first status read has not ended yet in this page load: as above, the heading and where the job stands,
  // at the width of the first look's page, rather than the plain layout that page would replace at once. A read that fails
  // or is refused ends it, and the page is then drawn as it always was; a withdrawn recording, which no status read
  // decides, is never in this state.
  const statusPending = ownerJob && view === "main" && !statusReadEnded && !recordingWithdrawn;
  // Every load of this page starts with "Your job" and "Checking your link…", and a job held for its recording agreement
  // then says "Checking where your job stands…" until its first status read ends. Until then that short screen is its own
  // element (`key` below), so whatever the page turns out to be (the quick questions straight after posting, the job's own
  // page, a link that no longer works, a failed read) arrives as a new element in its place rather than that screen
  // growing and moving. A link held for another reason, or a failed read, ends it; the page is then drawn as before.
  const checkingPending = view === "main" && !statusReadEnded && (link.status === "checking" || waitingForStatus || firstStatusOut);
  const refresh = () => setStatusRefresh(value => value + 1);
  // A press refused for lack of the emailed link's proof offers the 6-digit code beside it, with "Email me a code", while
  // the page can take one (S-2; owner, 2026-12-02), saying where it went where the page may show the address.
  const proofCode = { token, offered: scope === "owner" && status?.proofCodeEntry === true, onProven: refresh,
    to: status?.proofCodeTo ?? null, held: status?.proofCodeHeld === true };
  const describedQuestionsLeft = described ? questionsLeft(taskFamily, status?.jobFacts, status?.jobBrief, null, Boolean(status?.jobDates?.start)) : false;
  // What counts as done (design 2026-12-14): the question worded for the job, asked last after posting and kept on the job
  // page as its own block, to answer or change. Only once the page has read the brief it is saved into.
  // A saved answer is the page's brief's own at once: the brief is read once per link.
  const successSaved = (successDefinition: string) => setBrief(current => current ? { ...current, successCriteria: { successDefinition,
    successRate: current.successCriteria?.successRate ?? null, cycleTimeSeconds: current.successCriteria?.cycleTimeSeconds ?? null,
    unknown: false } } : current);
  const successRule = described && brief ? { question: successQuestionFor(companyStatus?.jobKind, brief.summary), criteria: brief.successCriteria,
    draft: status?.successRuleDraft ?? null, onSaved: successSaved } : null;
  const successBlock = successRule ? <section className="dj-success-block" aria-labelledby="job-success-heading">
    <h2 id="job-success-heading" className="jp-section-title">{SUCCESS_RULE_HEADING}</h2>
    <SuccessRuleForm id="job-success" token={token} question={successRule.question} criteria={successRule.criteria} draft={successRule.draft}
      onSaved={successDefinition => { successSaved(successDefinition); refresh(); }} />
  </section> : null;
  const describedOffers = described && companyStatus?.pilotOffers
    ? <PilotOffers token={token} pilot={companyStatus.pilotOffers} onChanged={refresh}
      noCompanyCanSee={companyStatus.sharing.noCompanyCanSee === true} activity={companyStatus.companies} /> : null;
  const describedListed = Boolean(described && companyStatus && companyStatus.sharing.state !== "not_shared" && described.listed);
  // Each agreed deployment's record in Bench's "Deployment" chapter (spec 2026-12-09; 2026-12-11), as a job with a video has it.
  const describedDeployments = describedListed && companyStatus && companyCardsListed(companyStatus.sharing)
    ? agreedDeploymentsOf(companyStatus.companies) : [];
  const describedResponses = describedListed && companyStatus
    ? <JobCompanyResponses token={token} sharing={companyStatus.sharing} activity={companyStatus.companies} onChanged={refresh}
      pilot={companyStatus.pilotOffers} trackerApart recordApart={describedDeployments.length > 0} /> : null;
  // Where the job stands, as Bench's "Job progress" (2026-12-11): the tracker's steps in the page's side column, beside the
  // sections; the line under them stays under Applicants. Drawn while the job is being posted or is posted, as Applicants
  // draws it.
  const describedProgress = describedResponses && companyStatus
    && (companyStatus.sharing.state === "visible" || companyStatus.sharing.state === "preparing")
    ? <JobTracker sharing={companyStatus.sharing} activity={companyStatus.companies} part="steps" /> : null;
  // What waits on the site comes first (owner, 2026-11-30; S-11): an application to accept or a question to answer
  // (Applicants), then the offers it can ask for; or the offers first when only they wait. With nothing waiting, the
  // order stays: the sentence, the status, the offers, Applicants.
  const describedRespondFirst = Boolean(describedResponses) && responsesToActOn(companyStatus?.companies);
  // Whether any company has answered: the first look stays open until one has.
  const describedAnswered = anyCompanyAnswered(companyStatus?.companies);
  // Bench's meta line under "Your job" (2026-12-11), from the job's own data only: its kind and when it was posted.
  const describedKind = companyStatus?.jobKind && companyStatus.jobKind !== "other" ? PILOT_OFFER_JOB_TYPE_LABELS[companyStatus.jobKind]
    : taskFamily && taskFamily.toLowerCase() !== "other" ? taskFamily : null;
  const jobMeta = (sharing: { state: string; sharedAtIso?: string | null } | null | undefined) => {
    const postedIso = sharing?.state === "visible" ? sharing.sharedAtIso ?? null : null;
    return [describedKind, postedIso ? `Posted ${momentInWords(postedIso, { month: "short", day: "numeric", year: "numeric" })}` : null].filter(Boolean).join(" · ") || null;
  };
  const describedMeta = jobMeta(companyStatus?.sharing);
  const describedActFirst = describedRespondFirst || (Boolean(describedOffers) && offersToActOn(companyStatus?.pilotOffers, companyStatus?.companies));
  // The filming step "Add a video" opens: only the job's sentence, how to film and the recording agreement (one action).
  const addingVideo = describedStep === "video" && !saved && Boolean(companyStatus?.described);
  // The same on a job with a video (owner, 2026-11-30; S-11): what waits on the site under Applicants or among the
  // offers comes right under the title, before what companies read, the first look and the quick questions.
  const responsesSection = answer ? <JobCompanyResponses token={token} sharing={answer.sharing} activity={answer.companies}
      onChanged={refresh} ended={endedBySiteOf(answer, status?.outlook ?? null)} pilot={companyStatus?.pilotOffers} />
    : !addingVideo && companyStatus && companyStatus.sharing.state !== "not_shared" ? <JobCompanyResponses token={token}
      sharing={companyStatus.sharing} activity={companyStatus.companies} onChanged={refresh}
      ended={status?.outlook?.phase === "ended_by_site" ? "closed" : null} pilot={companyStatus.pilotOffers} /> : null;
  const respondFirst = !withdrawn && Boolean(responsesSection) && responsesToActOn(answer ? answer.companies : companyStatus?.companies);
  const actFirst = respondFirst || (!withdrawn && Boolean(pilotOffers) && offersToActOn(companyStatus?.pilotOffers, companyStatus?.companies));
  const actionsFirst = !actFirst ? null : respondFirst ? <>{responsesSection}{pilotOffers}</> : <>{pilotOffers}{responsesSection}</>;
  // An emailed link to Applicants (`#responses`) or the offers (`#offers`) lands there, its heading focused, once the
  // job's status is read (owner, 2026-11-30; X-8).
  useLandOnSection(SITE_SECTIONS, currentStatusKnown && view === "main");
  const describedPage = !described || describedStep === "video" ? null
    : describedStep === "taps" ? <><PickedCompanySlot token={token} pilot={companyStatus?.pilotOffers} onChanged={refresh} />
      <QuickTaps token={token} taskFamily={taskFamily} facts={status?.jobFacts} brief={status?.jobBrief ?? null}
      briefPending={status?.jobBriefPending === true} reading={status?.jobReading ?? null} startDate={Boolean(status?.jobDates?.start)}
      openTo={status?.openTo ?? null} successRule={successRule} onDone={() => { leaveDescribedStep("posted"); refresh(); }} /></>
    : describedStep === "posted" ? <PostedState token={token} view={described} noCompanyCanSee={companyStatus?.sharing.noCompanyCanSee === true}
      onContinue={() => leaveDescribedStep(null)} onChanged={refresh} />
    : <div className="dj-page jp-page" data-testid="described-job">
      {/* The job's header card (owner, 2026-12-01): the picture companies see for the job, "Your job" and where it stands,
          the page's one place for its status (a listed job's chip alone: the tracker under Applicants says the rest). The
          posting flow's three-step line is not repeated here: the job is past its steps. */}
      <JobHeader title={brief?.summary?.trim() || YOUR_JOB_TITLE} taskFamily={taskFamily ?? ""} drawing={status?.jobDrawing ?? null}
        meta={describedMeta}>
        {/* The sentence once: as companies read it when they can (below), else as the site wrote it, here. */}
        {!companyStatus?.companiesRead && brief?.summary && <p className="bare-job">“{brief.summary.trim()}”</p>}
        <DescribedJobStatus token={token} view={described} noCompanyCanSee={companyStatus?.sharing.noCompanyCanSee === true}
          sentence={brief?.summary ?? null} onReworded={onReworded} onChanged={refresh} listedLine={false} />
      </JobHeader>
      {/* Bench's workspace (2026-12-11): the sections in the main column, "Job progress" and who sees the site's details in
          the side column; on a phone the side column comes after the sections. */}
      {/* The company picked on the post page (owner, 2026-12-16): asked once the job is listed. */}
      <PickedCompanySlot token={token} pilot={companyStatus?.pilotOffers} onChanged={refresh} />
      <div className="jp-workgrid">
      <div className="jp-mainwork">
      {/* Bench's chapters (2026-12-11). Companies, open: Applicants and the offers that fit, what waits on the site first
          (S-11). */}
      {(describedOffers || describedResponses) && <JobChapter title="Companies" open className="jp-chapter-companies">
        {describedActFirst && !describedRespondFirst ? <>{describedOffers}{describedResponses}</>
          : describedActFirst ? <>{describedResponses}{describedOffers}</> : <>{describedOffers}{describedResponses}</>}
      </JobChapter>}
      {/* Job packet: what companies read, the quick questions and the five about the site. Open on load (Bench folds it):
          the site sees exactly what companies read of its words without a press, and the quick questions are always asked,
          one at a time (owner, 2026-12-07; decisions log, "J" not built). The five about the site are optional, behind their
          own closed row. */}
      {(companyStatus?.companiesRead || describedQuestionsLeft || (described.posted && !described.agreementAvailable) || successBlock)
        && <JobChapter title="Job packet" open className="jp-chapter-packet">
        {companyStatus?.companiesRead && <CompaniesReadYourWords view={companyStatus.companiesRead} token={scope === "owner" ? token : undefined} onChanged={refresh} />}
        {/* The rest of the quick questions, optional (owner, 2026-12-02): the fit questions the taps left, the four business
            questions, the brief's own once it lands, and what was read from the description, to change. */}
        {describedQuestionsLeft && <JobFacts key={`${taskFamily}|described|${status?.jobBrief?.version ?? ""}`} token={token}
          facts={status?.jobFacts as never} taskFamily={taskFamily} reading={status?.jobReading ?? null} brief={status?.jobBrief ?? null}
          startDate={Boolean(status?.jobDates?.start)} onSaved={refresh} />}
        {/* The five about the site (`SiteFacts`), once the job is posted under the current statement. */}
        {successBlock}
        {described.posted && !described.agreementAvailable && <>{siteFactsFold}{openToFold}</>}
      </JobChapter>}
      {/* First look: open until responses exist. The first look on paper, as a job with a video
          has it (walk F4, 2026-12-02), and what is publicly known today about AI robots doing this kind of job (owner,
          2026-12-06), which stays with the site, as the first look does. */}
      <JobChapter title="First look" open={!describedAnswered} className="jp-chapter-first-look">
        <DescribedFirstLook answer={status?.answer ?? null} />
        <JobKindToday kind={companyStatus?.jobKind ?? null} />
      </JobChapter>
      {describedDeployments.length > 0 && <JobChapter title="Deployment" open className="jp-chapter-deployment">
        <DeploymentRecords token={token} entries={describedDeployments} onChanged={refresh} />
      </JobChapter>}
      {/* "Add a video" as Bench's panel, after the chapters: one press to the filming step, wherever the chapters stand. */}
      <AddVideoCard askers={described.askers} onAdd={() => leaveDescribedStep("video")} />
      {textAlerts}
      {(settingsOpen || yourJobs) && <JobLinks>
        {settingsOpen && <BareLinks links={[{ key: "settings", label: "Job settings", onClick: () => openView("settings") }]} />}
        {yourJobs}
      </JobLinks>}
      </div>
      <aside className="jp-aside" aria-label={describedProgress ? "Job progress" : WHO_SEES_TITLE}>
        {describedProgress && <><h2 className="jp-aside-title">Job progress</h2>{describedProgress}</>}
        <PrivacyPanel title={WHO_SEES_TITLE}>{whoSeesLine(companyStatus?.companies)}</PrivacyPanel>
      </aside>
      </div>
    </div>;

  // What the simulation of the site asks of the site once its video is saved: the object and where it goes (the place
  // question), a hold on the robot's fit, and the thresholds proposed for "done". Each is optional; the job keeps going.
  // Only a simulation needs these, so none is asked while it is switched off (owner, 2026-12-24).
  const asksShown = saved && scope === "owner" && currentStatusKnown;
  const simulationAsked = asksShown && simulationOn();
  const placeAsks = simulationAsked && (status?.targetChoice || status?.destinationChoice || status?.destinationAnswered || status?.robotFitHold) ? <>
    {status?.targetChoice && <TaskTargetChoice key={status.targetChoice.questionDigest} token={token} question={status.targetChoice}
      onAnswered={() => setStatusRefresh(value => value + 1)} />}
    {status?.destinationChoice && <TaskDestinationChoice key={status.destinationChoice.questionDigest} token={token} question={status.destinationChoice}
      onAnswered={() => setStatusRefresh(value => value + 1)} />}
    {!status?.destinationChoice && status?.destinationAnswered && <TaskDestinationAnswered />}
    {status?.robotFitHold && <RobotFitHold hold={status.robotFitHold} />}
  </> : null;
  const thresholdsAsk = simulationAsked && status?.successThresholds ? <SuccessThresholds key={status.successThresholds.proposalDigest} token={token}
    view={status.successThresholds} onDecided={() => setStatusRefresh(value => value + 1)} /> : null;

  // The link's own state, under everything else: a new-video link's line, the link being checked, a hold and why, a link
  // that no longer works, and the filming step (on a job with a first look, only "Video received." once a video was sent).
  const linkSections = <>
      {isVideoUpdate && !saved && <p className="ms-field-hint" role="status">Film or upload a complete new video. This updates the same job and keeps your original video.</p>}
      {/* A filming link opens the recorder; a held link explains its hold. */}
      {link.status === "checking" && (
        <p style={{ color: "var(--ms-muted)" }}>Checking your link…</p>
      )}

      {link.status === "unreachable" && (
        <div role="alert">
          <p style={{ color: "var(--ms-muted)", marginBottom: 16 }}>{link.message}</p>
          <button type="button" className="ms-button" onClick={() => {
            setLinkAttempt(value => value + 1); setStatusRefresh(value => value + 1); }}>{STATUS_READ_RETRY}</button>
        </div>
      )}

      {link.status === "held" && (
        <>
          {needsRecordingPermission && (
            <section aria-label="Confirm recording permission" style={{ marginBottom: "24px" }}>
              <h2>Film the job</h2>
              <p className="ms-field-hint">One full round of the job, about 30 seconds on your phone.</p>
              <p className="ms-field-hint">{FILMING_NOTICE}</p>
              {/* The recording statement, the one sentence a site agrees to with its video; pressing the button is the act.
                  Its "Terms" and "Privacy Policy" are linked as on the start form; the text is the recorded sentence. */}
              <p className="bare-helper" data-consent-line><ConsentWithLinks line={addVideoStatement.text} /></p>
              <button type="button" className="ms-button" {...busyButton(savingConsent)} onClick={() => void confirmRecordingConsent()}>
                {savingConsent ? "Saving permission…" : RECORDING_CONSENT_AGREE}
              </button>
              {consentError && <p role="alert">{consentError}</p>}
            </section>
          )}
          {link.holdReason === "site_account_required" && scope !== "owner" ? (
            <p style={{ color: "var(--ms-muted)", marginBottom: "24px" }}>
              The job's owner needs to save it to their Fullshift account before the video can be sent.
              Ask them to open their job link; this link takes the video once they have.
            </p>
          ) : accountHold ? (
            /* Footage waits for a saved job (owner decision 2026-10-18): the
               account is the step before a video, and a video that already
               arrived before the account is said so, never asked for again. */
            <div style={{ marginBottom: "24px" }}>
              <p style={{ marginBottom: "12px" }}>{link.detail}</p>
              {/* A video that arrived before the account is never usable, so an account cannot help it (start a new job). */}
              {scope === "owner" && status?.claimUrl && link.holdReason !== "footage_before_account" && <section aria-label="Save this job to your account" className="ms-intake-account-links">
                <a className="ms-button" href={status.claimUrl}>Create an account for this job</a>
                <a className="ms-text-link" href={`${status.claimUrl}?mode=signin`}>Sign in to save this job</a>
              </section>}
            </div>
          ) : link.holdReason === "capture_region_unapproved" ? (
            // A site outside the United States: its job is saved and never listed, so the page says that, once, in the
            // start form's and the email's own words, rather than the link's hold on a video (stress test 2026-11-29,
            // J-10). With a first look, the Applicants section says it instead.
            !answer && <p style={{ color: "var(--ms-muted)", marginBottom: "24px" }}>{captureRegionHeldNotice}</p>
          ) : !link.recordingConsentAvailable && !withdrawnWithoutVideo && (
            <p style={{ color: "var(--ms-muted)", marginBottom: "24px" }}>{link.detail}</p>
          )}

          {link.blockers.length > 0 && (
            <ul style={{ paddingLeft: "20px", marginBottom: "24px", lineHeight: 1.7 }}>
              {link.blockers.map((blocker) => (
                <li key={blocker} style={{ marginBottom: "8px" }}>
                  {blocker}
                </li>
              ))}
            </ul>
          )}

          {link.openQuestions.length > 0 && (
            <>
              <p style={{ marginBottom: "8px" }}>Questions still open:</p>
              <ul style={{ paddingLeft: "20px", marginBottom: "24px", lineHeight: 1.7 }}>
                {link.openQuestions.map((question) => (
                  <li key={question} style={{ marginBottom: "8px" }}>
                    {question}
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* A withdrawn recording never takes footage again on this link, so this is not said then. */}
          {link.holdReason !== "recording_consent_withdrawn" && !withdrawn && !withdrawnWithoutVideo && <p style={{ color: "var(--ms-muted)" }}>
            Keep this link to return to your job.
          </p>}
        </>
      )}

      {link.status === "invalid" && (
        <div>
          <p style={{ color: "var(--ms-muted)" }}>{link.message}</p>
          {link.replaced && scope === "owner" && <>
            <button type="button" className="ms-button" disabled={startingVideoUpdate} onClick={() => void updateVideo()}>
              {startingVideoUpdate ? "Opening…" : NEW_VIDEO_LABEL}
            </button>
            {videoUpdateError && <p role="alert">{videoUpdateError}</p>}
          </>}
          {token && !link.replaced && freshLink !== "sent" && (
            <button
              type="button"
              className="ms-button"
              disabled={freshLink === "sending"}
              onClick={() => void requestFreshLink()}
            >
              {freshLink === "sending" ? "Sending…" : "Email me a new link"}
            </button>
          )}
          {freshLink === "sent" && (
            <p role="status">
              If this is a Fullshift job link, a new one is on its way to the email address used for that job.
            </p>
          )}
          {freshLink === "failed" && (
            <p role="alert">We could not send that just now. Try again shortly.</p>
          )}
          {/* Optional text alerts' way back in: shown only while the feature is on. */}
          {link.textAlertsAvailable === true && <LostLinkByPhone available />}
        </div>
      )}

      {link.status === "valid" && (
        <>
          <div id="job-film-step" ref={filmStepRef} tabIndex={-1}>
          {!saved && (
            <input
              ref={inputRef}
              type="file"
              accept={accepts}
              style={{ display: "none" }}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void send(file);
              }}
            />
          )}
          {saved ? (answer ? (videoJustSent && !answerSaysReading ? <div className="job-video-received" tabIndex={-1}
            ref={receivedLine.target} style={{ marginBottom: "8px" }}><strong>Video received.</strong></div> : null) : (
            <>
              <div className="job-video-received" tabIndex={-1} ref={receivedLine.target}
                style={{ marginBottom: "8px" }}
              >
                <strong>Video received.</strong>
                {(!status || !currentStatusKnown || upload.status === "processing_pending" || upload.status === "held") && <p style={{ color: "var(--ms-muted)", marginTop: "8px", marginBottom: 0 }}>
                  {blueprintActionPending
                    ? currentStatusKnown ? heldWithoutStep ? "Your video is saved." : "Your video is saved. Nothing is needed from you."
                      : "We're checking where your job stands. Keep your original video."
                    : upload.status === "processing_pending"
                    ? "We'll continue from your saved video and update this job. You can leave this page."
                    : upload.status === "held" || (upload.status === "done" && upload.message)
                    ? upload.message
                    : "Nothing is needed from you now. This page shows what we find."}{" "}
                </p>}
              </div>
              {updateVideoSection}
              {processingSection}
              {taskStatementForm}
              {briefSection}
            </>
          )) : existingVideoOnly ? (
            <p className="ms-field-hint">Choose the video you already have. You do not need to record it again.</p>
          ) : !onAPhone ? (
            /*
             * A desktop cannot film a workcell, and a webcam that can see the
             * operator's face is worse than useless here. So the desktop page
             * is not the recorder with a handoff bolted on — it IS the
             * handoff: the code, a copyable link, and a status line that
             * reflects the phone. The camera button exists only where a rear
             * camera exists.
             */
            <div className="ms-form" aria-live="polite">
              <h2 style={{ marginTop: 0 }}>Point your phone at this.</h2>
              <p className="ms-field-hint">
                Scan to film the work area. Keep this page open to follow progress.
              </p>
              <CaptureHandoffQr url={pageUrl} label="Scan to open the recorder on your phone" />
              <div
                style={{
                  display: "flex",
                  gap: "12px",
                  alignItems: "center",
                  marginTop: "16px",
                  flexWrap: "wrap",
                }}
              >
                <button type="button" className="ms-button" onClick={copyLink}>
                  {linkCopied ? "Link copied" : "Copy the link"}
                </button>
                <span
                  className="ms-field-hint"
                  style={{ wordBreak: "break-all", maxWidth: "100%" }}
                >
                  {pageUrl}
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* The phone: the camera is the page. One hero action — the guided
                  recorder, which offers itself only where the browser records a
                  format our reconstruction accepts and steps aside to the file
                  picker below otherwise — then one line of how, and everything
                  else optional and beneath it. */}
              <div className="bare-film">
              <CaptureRecorder
                token={token}
                checklist={shotList}
                onCameraOpen={cameraOpened}
                onSaved={(outcome) => { receivedLine.arm(); setVideoJustSent(true); setUpload(outcome); }}
                onReplaced={linkReplaced}
              />

              {/* What to tell people stays in view (privacy); how to film is one tap away. */}
              <p className="ms-field-hint">{FILMING_NOTICE}</p>
              <details className="bare-how-to">
                <summary>How to film ›</summary>
                <p className="ms-field-hint">
                  {FILM_AROUND_THE_JOB} Move slowly. Film every surface near the job, from a few heights. If work is going on, film anyway.
                </p>
              </details>
              </div>
            </>
          )}

          {!saved && (
            <>
            <div className="bare-group bare-upload-alt">
              <p className="ms-field-hint">
                {existingVideoOnly ? "Upload your original .mov or .mp4 file from this device." : onAPhone
                  ? "Already have a video of the work area? Upload it instead."
                  : "Already have a video on this computer? Upload a .mov or .mp4 file."}
              </p>
              {/* On a phone the recorder's filming notice is right above, with the sound line; it is said once. */}
              <p className="ms-field-hint">{onAPhone && !existingVideoOnly ? FOOTAGE_UPLOAD_NOTICE_BESIDE_FILMING : FOOTAGE_UPLOAD_NOTICE}</p>

              {/* One filled button per page: the camera or the handoff above leads, so this one is quiet there. */}
              <button
                type="button"
                className={cameraLeads ? "site-answer-quiet-button" : "ms-button"}
                {...busyButton(upload.status === "uploading")}
                onClick={() => { if (upload.status !== "uploading") inputRef.current?.click(); }}
                style={cameraLeads ? undefined : {
                  background: "var(--ms-action)",
                  color: "var(--ms-paper)",
                  border: "none",
                  padding: "14px 24px",
                  fontSize: "15px",
                  cursor: upload.status === "uploading" ? "default" : "pointer",
                }}
              >
                {upload.status === "uploading"
                  ? "Uploading…"
                  : onAPhone && !existingVideoOnly
                    ? "Choose or record a video"
                    : "Upload a video file"}
              </button>

              {upload.status === "uploading" && (
                <div style={{ marginTop: "20px" }}>
                  <div
                    role="progressbar"
                    aria-valuenow={upload.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Upload progress"
                    style={{ height: "4px", background: "var(--ms-rule)" }}
                  >
                    <div
                      style={{
                        width: `${upload.percent}%`,
                        height: "100%",
                        background: "var(--ms-action)",
                        transition: "width 200ms ease",
                      }}
                    />
                  </div>
                  <p style={{ color: "var(--ms-muted)", marginTop: "10px", fontSize: "14px" }}>
                    {upload.percent}% — keep this page open{fileName ? ` (${fileName})` : ""}.
                  </p>
                </div>
              )}

              {upload.status === "failed" && (
                <p style={{ color: "var(--ms-muted)", marginTop: "20px" }}>
                  {upload.message}
                </p>
              )}
              {/* A file refused outright (too large, not a video) is never offered again: another file is. */}
              {upload.status === "failed" && selectedFile.current && !upload.final && (
                <button type="button" className="ms-text-link" onClick={() => void send(selectedFile.current!)}>
                  Try the selected video again
                </button>
              )}
            </div>
              {existingVideoOnly && <details style={{ marginTop: "20px" }}>
                <summary>Video on another device?</summary>
                <p className="ms-field-hint">Scan this code with that device to open this job there.</p>
                <CaptureHandoffQr url={pageUrl} label="Open this job on another device" />
              </details>}

              {/* A re-film request or "where this stands" lands right under the
                  camera, so someone who came back to add an angle sees what we
                  need before the optional sections. */}
              {statusCard}

              {/* Least privilege for the person who actually films. An owner who
                  is handing this to a colleague sends a link that can record and
                  upload but cannot attest -- so a forwarded QR never carries the
                  authority to confirm operating facts on the site's behalf. */}
              {scope === "owner" && (!existingVideoOnly || status?.decision === "add_views") && <details className="ms-task-interest"><summary>Ask someone else to film</summary><FilmLinkHandoff token={token} /></details>}


            </>
          )}
          </div>
        </>
      )}
  </>;

  // A job with a first look (Bench's `record`, 2026-12-11), in the same workspace as a described job's page: the job's header
  // (its picture, "Your job", its kind and the day it was posted, and the job's sentence where no section shows it), then a
  // step that waits on the site, then the chapters in the main column (`SiteAnswer`) beside "Job progress" and who sees the
  // site's details; on a phone the side column comes after the chapters.
  const videoEnded = answer ? endedBySiteOf(answer, status?.outlook ?? null) : null;
  const videoProgress = answer && !(videoEnded === "withdrawn" || (videoEnded === "closed" && answer.sharing.state !== "visible"))
    && (answer.sharing.state === "visible" || answer.sharing.state === "preparing")
    ? <JobTracker sharing={answer.sharing} activity={answer.companies} part="steps" /> : null;
  const videoPage = answer ? <div className="dj-page jp-page jp-video-page" data-testid="video-job">
    <JobHeader title={jobSentence?.trim() || brief?.summary?.trim() || YOUR_JOB_TITLE} taskFamily={taskFamily ?? ""} drawing={status?.jobDrawing ?? null}
      meta={jobMeta(answer.sharing)} heading={link.status === "invalid" ? "This link doesn't work anymore" : YOUR_JOB_TITLE}>
      {/* The site's own sentence as typed, its punctuation kept (stress test A-20); Fullshift's own reading ends in a full stop.
          The sentence once (owner-approved, H-25): where companies read it, in the job packet, it is shown there only. */}
      {jobSentence && !companiesReadSentenceShown && <p className="bare-job">{answer.job.drafted ? "We read your job as: " : ""}“{answer.job.drafted
        ? `${jobSentence.trim().replace(/[.!?]+$/, "")}.` : jobSentence.trim()}”</p>}
    </JobHeader>
    {/* The status shown is the last good read's while newer reads fail: said, with its time. A step the site must take comes
        next, before the chapters; the first look's own button then stays, quiet. */}
    {staleStatusNotice}
    {statusCard}
    <div className="jp-workgrid">
      <div className="jp-mainwork">
        <SiteAnswer token={token} answer={answer} onIntroductionRequested={refresh}
          onEditJob={brief && scope === "owner" && !withdrawn ? openBriefEditor : undefined}
          onUpdateVideo={scope === "owner" && link.status === "valid" && !withdrawn ? () => void updateVideo() : undefined}
          quietAction={!quietCard} onShowDetails={() => openView("details")} onShowSettings={settingsOpen ? () => openView("settings") : undefined}
          outlook={status?.outlook ?? null} sceneViewUrl={sceneViewUrl}
          successRule={brief?.successCriteria?.unknown || !simulationOn() && !withdrawn && companyStatus?.companiesRead?.successRule && "text" in companyStatus.companiesRead.successRule
            ? null : brief?.successCriteria?.successDefinition ?? null}
          simulationContents={status?.simulationContents ?? null} firstLookTable={status?.firstLookTable ?? null}
          companiesRead={companyStatus?.companiesRead && !withdrawn ? <CompaniesReadYourWords view={companyStatus.companiesRead}
            token={scope === "owner" ? token : undefined} onChanged={refresh} /> : null}
          jobFacts={jobFacts || siteFacts ? <>{jobFacts}{siteFacts}</> : null}
          simulationAsks={taskStatementForm || placeAsks || thresholdsAsk ? <>{taskStatementForm}{placeAsks}{thresholdsAsk}</> : null}
          factsAfterSimulation={Boolean(taskStatementForm)}
          packetEnd={withdrawal ? <section className="job-more job-more-plain" aria-label="More for this job">{withdrawal}</section> : null}
          pilotOffers={pilotOffers} pilot={companyStatus?.pilotOffers} respondFirst={respondFirst} trackerApart
          yourJobs={yourJobs} textAlerts={textAlerts} />
        {videoUpdateError && <BareNotice role="alert">{videoUpdateError}</BareNotice>}
        <div className="jp-link-status">{linkSections}</div>
      </div>
      <aside className="jp-aside" aria-label={videoProgress ? "Job progress" : WHO_SEES_TITLE}>
        {videoProgress && <><h2 className="jp-aside-title">Job progress</h2>{videoProgress}</>}
        <PrivacyPanel title={WHO_SEES_TITLE}>{whoSeesLine(answer.companies)}</PrivacyPanel>
      </aside>
    </div>
  </div> : null;

  // The owner's link while the job's status is still being read, for a page that will be the job page: give the screen the
  // job page's wide frame now, so it starts where the job page will (first visit on slow 4G: the screen moved 228 px left and
  // grew when the status arrived). Narrow as before for what is narrow when it lands: a new-video link, the filming step,
  // a withdrawn job, and a read that failed. The link being checked counts too, as the first paint happens then and an
  // owner's link nearly always lands on its job page; a link that turns out not to work, or a colleague's filming link,
  // then narrows (rare).
  const awaitingJobPage = scope === "owner" && !currentStatusKnown && !statusReadFailing && !withdrawn && !isVideoUpdate
    && describedStep !== "video" && (ownerJob || waitingForStatus || firstStatusOut || link.status === "checking");

  return (
    // This page renders in the "bare" shell, outside SiteLayout, so it wraps itself in the public layout
    // (`MinimalSiteLayout`, as a company's job page does): the minimal-site theme (without it the `--ms-*` tokens and
    // `color-scheme: light` are undefined here, and a phone in dark mode paints every un-coloured element with the
    // browser's own dark-mode defaults), and Bench's public header and footer (2026-12-11), as Bench's job page draws
    // them. Its main
    // landmark holds the page; Bench's workspace width for the job's own page, a focused step keeps its
    // narrow column (`.jp-frame > .bare-screen`).
    <MinimalSiteLayout>
      <div className="ms-capture-body jp-frame">
        <Helmet>
        <title>Your job | Fullshift</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>

      {/* Whether a press refused for lack of the emailed link's proof is offered the 6-digit code beside it (S-2). */}
      <SiteProofCodeContext.Provider value={proofCode}>
      {/* Every screen of the page holds a screen's height, from the first (`bare-site-loading` while the page checks,
          `bare-site-held` after), so the footer starts below the screen and stays there. Measured with the Layout
          Instability API (2026-12-12): each load drew the short checking screen with the footer in view, and the page that
          followed pushed it away (on a throttled phone 0.041 straight after posting and 0.089 on a reload after a company
          applied; 0.030 on a laptop). A hold on the checking screen alone brought the footer back up under whatever was
          shorter than the screen (the first question on a phone, a link that no longer works, a failed read), so the hold
          stays after the check, as on the invitation page (`AuthLayout`'s `held`): on a short screen the footer sits just
          below it. The saved job's wait and the checking screen are each their own element (`key`): the page that follows
          takes their place rather than moving them. While the owner's first status read is out (`awaitingJobPage`), the
          screen already has the job page's frame. */}
      <BareScreen key={statusPending ? "status-pending" : checkingPending ? "checking" : "job"}
        className={`${statusPending ? "site-job-status jp-screen "
        : saved && view === "main" ? (answer || awaitingJobPage ? "site-job-status jp-screen " : "site-job-status ")
        : view === "main" && ((described && !describedStep) || awaitingJobPage) ? "jp-screen " : ""}${statusPending || checkingPending ? "bare-site-loading" : "bare-site-held"}`}>
      {view === "details" && answer ? <SiteAnswerDetails answer={answer} onBack={closeView} onOpen={screen => openView(`details/${screen}`)} />
        : view.startsWith("details/") && answer ? <SiteAnswerDetail answer={answer} robotCheck={robotCheck} screen={view.slice(8) as DetailScreen} onBack={closeView} />
        : view === "settings" && settingsOpen ? settingsScreen
        : describedPage ? describedPage
        : waitingForStatus || firstStatusOut || statusPending ? <>
          <h1 tabIndex={-1}>Your job</h1>
          {statusUnknownNotice}
        </>
        : recordingWithdrawn ? <>
          {/* Withdrawn: only what is true now, the withdrawal's own words in small type, and what still does something. */}
          <h1>Your job</h1>
          <div className="bare-group bare-withdrawn">{withdrawal}</div>
          <BareLinks links={[{ key: "contact", label: "Contact Fullshift about this job", href: "mailto:hello@tryblueprint.io" }]} />
        </> : answer ? videoPage : <>
      {addingVideo && <BareBack onClick={() => leaveDescribedStep(null)}>‹ Back to my job</BareBack>}
      <h1 tabIndex={-1}>
        {describedStep === "video" && !saved && link.status === "held" ? "Add a video"
          : link.status === "invalid" ? "This link doesn't work anymore"
          : link.status === "held" || link.status === "checking" || link.status === "unreachable" || saved ? "Your job"
          : existingVideoOnly ? "Upload your video" : onAPhone ? "Film the job" : "Film or upload the job"}
      </h1>
      {/* What waits on the site, first. */}
      {actFirst && <>{staleStatusNotice}{actionsFirst}</>}
      {/* Exactly what deployment companies read of those words, names and contact details taken out (2026-11-24). */}
      {companyStatus?.companiesRead && !withdrawn && !addingVideo && <CompaniesReadYourWords view={companyStatus.companiesRead} token={scope === "owner" ? token : undefined}
        onChanged={() => setStatusRefresh(value => value + 1)} />}
      {/* The status shown is the last good read's while newer reads fail: said, with its time. */}
      {!actFirst && staleStatusNotice}
      {!actFirst && responsesSection}
      {!addingVideo && companyStatus && companyStatus.sharing.state !== "not_shared" && textAlerts}
      {(saved || link.status !== "valid") && statusCard}
      {/* While the status is unknown the simulation link stays: it changes no status, it is a way to look. */}
      {!currentStatusKnown && saved && sceneViewUrl && <p>
        <a className="ms-text-link" href={sceneViewUrl} target="_blank" rel="noreferrer">{VIEW_SIMULATION_LABEL}</a>
      </p>}
      {statusUnknown}
      {keptCompanyStatus && <>
        <p className="ms-field-hint">{applicantsAsOf(new Date(statusReadAt!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }))}</p>
        <JobCompanyResponses token={token} sharing={keptCompanyStatus.sharing} activity={keptCompanyStatus.companies}
          onChanged={() => setStatusRefresh(value => value + 1)} pilot={keptCompanyStatus.pilotOffers} />
      </>}
      {placeAsks}
      {asksShown && status?.robotFit && <RobotFit fit={status.robotFit} />}
      {thresholdsAsk}

      {linkSections}

      {/* Every optional control in one quiet list: under an answer, and before the video. The way to withdraw
          recording permission is always here, never folded further. */}
      {/* Under an answer and before the video, every optional control is on the Job settings screen. A saved job
          with no answer yet keeps its controls in place; a held link keeps the way to stop in view. */}
      {!answer && saved && withdrawal && <section className="job-more job-more-plain" aria-label="More for this job">
        {withdrawal}
      </section>}
      {!answer && !saved && (link.status === "held" || replacedLink) && withdrawal && <section className="job-more job-more-plain" aria-label="More for this job">{withdrawal}</section>}
      {/* A draft without its video: the quick questions, under the film step. */}
      {draftNeedsVideo && link.status === "valid" && jobFacts}
      {/* Confirming the drafted job is a step the site takes, so it stays in view until it is done. */}
      {!answer && !saved && link.status === "valid" && brief && !briefConfirmed && briefSection}
      {!answer && !saved && link.status === "valid" && settingsOpen && <BareLinks links={[{ key: "settings", label: "Job settings", onClick: () => openView("settings") }]} />}
      {!answer && yourJobs}
      </>}
      </BareScreen>
      </SiteProofCodeContext.Provider>
      </div>
    </MinimalSiteLayout>
  );
}


/**
 * The banner for the company picked on the post page (owner, 2026-12-16; `PickedCompanyBanner`), downloaded only in a tab
 * that holds a pick: read once the page wakes, so the drawn page and its first render agree.
 */
const PickedCompanyBanner = lazy(() => import("@/components/site/PickedCompanyBanner").then(module => ({ default: module.PickedCompanyBanner })));
function PickedCompanySlot(props: { token: string; pilot: SitePilotOffers | undefined; onChanged?: () => void }) {
  const [held, setHeld] = useState(false);
  useEffect(() => { setHeld(readPickedCompany() !== null); }, []);
  return held ? <Suspense fallback={null}><PickedCompanyBanner {...props} /></Suspense> : null;
}
