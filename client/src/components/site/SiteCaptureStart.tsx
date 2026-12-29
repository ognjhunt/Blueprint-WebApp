import { GuidedResult } from "./GuidedResult";
import { ClarifyWork, FirstRobotResult } from "./FirstRobotResult";
import { outside, publishedAssessment, publishedExplanation } from "@/lib/firstRobot";
import { measure, measurementHeaders, measureResponse } from "@/lib/visitMetrics";
import { isLikelyPhone } from "@/lib/device";
/** Show the work; explanatory text is optional when capture is authorized. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { CaptureHandoffQr } from "@/components/site/CaptureHandoffQr";
import { CaptureLiveStatus } from "@/components/site/CaptureLiveStatusLater";
import { LocationAutocomplete, type ChosenPlace, type LocationFieldHandle, type SettledPlace } from "@/components/site/LocationAutocomplete";
import { siteLocationParts, validSiteLocationParts, type SiteLocationParts } from "@/lib/placeParts";
import { typedUsAddress } from "@/lib/typedUsAddress";
import { currentArrivalSource } from "@/lib/arrivalSource";
import { clearEmailLink, currentEmailLink } from "./JobCheckNotice";
import { POSTING_OPEN } from "@/lib/client-env";
import { HERO_BOX_CONTINUE, HERO_EMPTY_PRESS_PHONE } from "@/lib/publicCopy";
import { SITE_PLACE_REQUIRED } from "@/lib/intakeFieldLimits";
import {
  captureRegionAheadLine,
  captureRegionHeldNotice,
  captureRegionNotice,
  isApprovedCaptureRegion,
  type CaptureRegion,
} from "@/data/captureResidency";
import { readRememberedJobEmail, rememberJobEmail } from "@/lib/rememberedJobEmail";
import { checkEmail, EMAIL_HINT_SENTENCES, EMAIL_REFUSAL_SENTENCES, isEmailRefusal } from "@/lib/emailAddress";
import { withCsrfHeader } from "@/lib/csrf";
import { withAppCheckHeader } from "@/lib/appCheck";
import { PRIVACY_URL, PRIVACY_VERSION, TERMS_URL, TERMS_VERSION } from "@/lib/legalAcceptance";
import { FILMING_NOTICE, FOOTAGE_UPLOAD_NOTICE } from "@/lib/footageNotice";
import { DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION, DESCRIPTION_AUTHORITY_SAVED_V9_VERSION, DESCRIPTION_AUTHORITY_STATEMENT, DESCRIPTION_AUTHORITY_VERSION, DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION } from "@/lib/siteSubmissionAuthority";
import { RECORDING_RIGHTS_STATEMENT, RECORDING_RIGHTS_STATEMENT_V6_VERSION, RECORDING_RIGHTS_STATEMENT_VERSION } from "@/lib/recordingRightsStatement";
import { taskConfirmationVersionFor } from "@/lib/taskConfirmationStatement";
import { AGREEING_ALSO_LINE, SITE_START_CONSENT_DESCRIBED_V11, SITE_START_CONSENT_SAVED_V9, START_FORM_SHORT_CONSENT } from "@/lib/siteStartConsent";
import { StartProgress } from "@/components/site/StartProgress";
import { SteadySection } from "@/components/site/SteadySection";
import { COMPANIES_PATH, CompaniesSection, EstimateSection, KindReadLine, useKindList, POST_PAGE_PRIVACY_LINE_PAY, POST_PAGE_STEPS, PostSectionHeading, bestYear,
  companyFigures, useJobOffers, type PickedRow } from "@/components/site/PostEstimate";
import { showsExampleNumbers, customerNumbers, exampleNumbersFor, jobStakes, numbersWithExample, paceMeaning, type EstimateNumbers } from "@/lib/jobEstimate";
import { jobCheck, hasMoney, minimumGap, withoutPay } from "@/lib/jobCheck";
import { readOnDevice, type Reading } from "@/lib/localJobReader";
import { JobAdvicePanel, JobVideoLine, useJobReview } from "./JobAdvicePanel";
import type { CheckSource } from "@/lib/jobAdvice";
import { jobOfferSummary, publishedRate } from "@/lib/jobOfferSummary";
import { rememberCheck } from "@/lib/checkedDraft";
import type { JobAdvice } from "@/lib/jobAdvice";
import { assessJob, updateFor } from "@/lib/jobAssessment";
import { JobDecision } from "./JobDecision";
import type { Goal } from "@/lib/checkModel";
import { parseJobNumbers, type JobNumbers } from "@/lib/jobNumbers";
import { clearDescribedJob, readDescribedJob, useDescribedJob, writeDescribedJob, writePickedCompany } from "@/lib/describedJob";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION, introduceSentence } from "@/lib/siteIntroductions";
import { JOB_DATES_INVALID, parseJobDates } from "@/lib/jobDates";
import { JobDatesFields } from "@/components/site/JobDatesFields";
import { ConsentWithLinks } from "@/components/site/ConsentLine";
import { PrivacyPanel, WHO_YOU_MEET_LINE, WHO_YOU_MEET_TITLE } from "@/components/site/PrivacyPanel";
import { AssemblyPlate, LineIcon } from "@/components/site/BenchArt";
import { BareBack, BareButton, BareGroup, BareLabel, BareLinks, BareNotice, BareScreen, BareTicks } from "@/components/bare/Bare";
import { BareCheck, BareField, BareFile, BareGrowingTextarea, BareInput, BareProgress, BareSubmit, describedBy } from "@/components/bare/BareForm";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { JOB_DESCRIPTION_MAX_LENGTH, jobDescriptionCount, jobDescriptionHasWords, jobDescriptionTooLong } from "@/lib/jobDescriptionLimit";
import { exampleFromLink, heldHomeVideo, homeCheck, homeTabStarter, homeVideoLost, jobFromHandoff, jobFromLink, suggestionSearch, takeHomeCheck, unusedHomeWords } from "@/lib/jobLink";
import { JobVisual, JobGoals, RelatedDemo, StarterVisual } from "./JobVisual";
import { SetupVideo } from "./SetupVideo";
import { setupForJob } from "@/data/deployableSetups";
import { starterPreview } from "@/lib/starterPreview";
import { relatedExample } from "@/data/companiesNotJoined";
import { ResultHeading, supportedHeading, TaskEvidence, workSteps } from "./TaskEvidence";
import { TaskUpdates } from "./TaskUpdates";
import { jobHeadline, MATCH_HEADING, type ReviewedTask } from "@/lib/taskUpdates";
import { JobExampleChips } from "@/components/site/JobExampleChips";
import { isUntouchedExample, jobExampleByKey } from "@/lib/jobExamples";
import { CHECK_MY_OWN_JOB, SAMPLE_ANSWERS, sampleForExample, sampleHeadline, sampleJob, sampleText } from "@/lib/sampleAnswers";
import { EXAMPLE_KIND, isJobKind, jobDetailHints, jobKindFromWords, jobKindLabel } from "@/lib/jobDetailKinds";
import { PILOT_OFFER_JOB_TYPES, US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import { JOB_DETAILS_LINE, JOB_DETAILS_TITLE, JOB_DETAIL_MAX_LENGTH, jobDetailFields, cleanJobDetails, composeJobDescription, composedLength, endsSentence, hasJobDetails, type JobDetails } from "@/lib/jobDetails";
import {
  CAPTURE_VIDEO_ACCEPT,
  captureTokenFromUrl,
  isCaptureVideoFile,
  isCaptureVideoTooLarge,
  VIDEO_TOO_LARGE,
  uploadSelfCaptureVideo,
  receivedVideoResult,
  retrySelfCaptureProcessing,
  type VideoUploadResult,
} from "@/lib/selfCaptureVideo";
import { useAuth } from "@/contexts/AuthContext";
import { newSiteCaptureRecovery, readSiteCaptureRecovery, hydrateSiteCaptureRecovery, writeSiteCaptureRecoveryDurably,
  replaceSiteCaptureRecoveryDurably, resetSiteCaptureRecoveryDurably, clearSiteCaptureCheckCopies, siteCaptureDraftKey, siteCaptureRecoveryFits, withSiteCaptureRecoveryLock, freezeSiteCaptureRecovery,
  writeSiteCaptureDraft, mirrorSiteCaptureDraft, type SiteCaptureDraft, type SiteCaptureRecovery } from "@/lib/siteCaptureDraft";

const CONTACT_IDENTITY_STORAGE_KEY = "bp-contact-identity";
/** The numbers a job may carry (`jobNumbers.ts`): never `payAnHour`. */
const JOB_NUMBER_KEYS = ["people", "weekHours", "perHour"] as const satisfies ReadonlyArray<keyof JobNumbers & keyof EstimateNumbers>;
const UNTOUCHED: Record<keyof EstimateNumbers, boolean> = { people: false, weekHours: false, payAnHour: false, perHour: false };
/** The box's words and each detail typed under it, one to a line, for `numbersFromWords`. */
const wordsForNumbers = (task: string, details: JobDetails) =>
  [task, ...Object.values(details).filter((value): value is string => typeof value === "string")].join("\n");
/** A reading as one string, in one key order, so two equal readings compare equal. */
const readingKey = (read: JobNumbers) => JSON.stringify({ people: read.people, weekHours: read.weekHours, perHour: read.perHour });
/**
 * How long typing pauses before the draft's durable mirror is brought up to date (`writeSiteCaptureDraft`): about a pause
 * between words, as long as the kind of job waits before it is read from them (`readKindLater`).
 */
export const DRAFT_MIRROR_PAUSE_MS = 400;

/**
 * The two development 3D-authoring consent boxes (recorded statements 2026-09-24.v1) and the consent fields
 * they send exist only in a development build (owner rule: "development-only consent boxes must never render in
 * production"). Vite replaces `import.meta.env.DEV` with `false` in a production build, so every place that reads this
 * folds away there and a public `?authoring=` link shows the ordinary form. The prerender runs outside Vite, where
 * `import.meta.env` does not exist: that reads as not development too.
 */
const DEVELOPMENT_AUTHORING_ENTRY = typeof import.meta.env === "object" && import.meta.env.DEV === true;
/**
 * The `?authoring=` values of the development entry link, one per development consent box: the Anthropic authoring
 * box (`start-claude-authoring`) and the OpenAI managed-agent box (`start-sol-agents-authoring`). The value also
 * scopes the local saved draft (`siteCaptureDraftKey`); it is never sent to the server.
 */
export const DEVELOPMENT_AUTHORING_LINKS = {
  anthropicAuthoringConsent: "anthropic-authoring",
  managedAgentAuthoringConsent: "openai-managed-agent-authoring",
} as const;

type State =
  | { status: "idle" }
  | { status: "working" }
  | {
      status: "done";
      captureUrl: string | null;
      claimUrl: string | null;
      workspaceUrl: string | null;
      // Set when a signed-in account could not own the site (it is not a site
      // workspace) and the save fell back to the emailed link instead.
      linkOnlyNote: string | null;
      selfRecording: boolean;
      email: string;
      regionApproved: boolean;
      hasFootage: boolean;
      // What became of the video attached to the form. "none" is no video, not
      // a failure; "failed" means the job is saved but receipt is unconfirmed.
      uploaded: "none" | VideoUploadResult["status"];
      uploadMessage: string | null;
      processingRetryAvailable: boolean;
    }
  // `reference: false` for a refusal the site fixes itself, which shows no job reference (a support handle).
  | { status: "failed"; message: string; reference?: false };

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}


type RestorableDraft = { location?: string; region: CaptureRegion | ""; regionManuallySet: boolean; regionFromPlace?: string;
  placeParts?: SiteLocationParts };
/**
 * The place label a restored country came from, when the draft's address still reads exactly that label: the country
 * was taken from a chosen suggestion or "Use my location" and the text has not been edited since. Typed text never
 * carries one, and an older draft (no label) cannot tell a place's country from a guess, so it has none.
 */
const restoredPlace = (draft: RestorableDraft) =>
  !draft.regionManuallySet && draft.region && draft.regionFromPlace && draft.regionFromPlace === draft.location ? draft.regionFromPlace : null;
/** That place's structured parts, restored exactly when its label is (`restoredPlace`). */
const restoredPlaceParts = (draft: RestorableDraft) => (restoredPlace(draft) ? validSiteLocationParts(draft.placeParts) : null);
/**
 * A restored country: a place's (`restoredPlace`), or one a person chose by hand in the country select an older form had
 * (owner, 2026-12-01: the form no longer shows one). Either stands while the address is not edited.
 */
const restoredRegion = (draft: RestorableDraft) => (draft.regionManuallySet || restoredPlace(draft) ? draft.region : "");
/** A picked place's country, as the form sends it: none when the provider gave none. */
const regionOfPlace = (place: ChosenPlace): CaptureRegion | "" => place.countryCode ? (place.countryCode === "US" ? "us" : "non_us") : "";

/** The draft store's refusal when another tab changed the draft (`freezeSiteCaptureRecovery`): plain, so shown as is. */
const DRAFT_CHANGED_IN_ANOTHER_TAB = /^This draft was changed in another tab\./;
/**
 * Said under the address when the button is pressed with an address typed and not picked, a provider has suggestions for
 * it (owner, 2026-12-01), and the typed text is not taken as it is: the suggestions open under the field. With
 * suggestions, a typed US address is taken only with a state beside a ZIP code that agrees with it (owner, 2026-12-09;
 * `typedUsAddress`), so the message names that other way.
 */
export const PLACE_CHOOSE_FROM_LIST = "Choose your address from the list, or add its state and ZIP code.";
/**
 * Typed text that no address provider could find or answer for, and that does not end as a US address does (owner,
 * 2026-12-02: a typed US address with a state or a ZIP code is then taken as typed, `typedUsAddress`): said under the
 * field, with what would let it through, and the draft stays as typed. A job with no country is saved but never listed,
 * so it is not posted half-way (owner, 2026-12-01).
 */
export const PLACE_NOT_FOUND = "We couldn't find that address. Add its ZIP code, or choose it from the list.";
/** Said under the description box when the button is pressed with nothing in it (owner, 2026-11-30: never "one sentence"). */
const TASK_MISSING = "Say what the robot should do.";
/**
 * The description field's words (owner, 2026-11-30: "the site should be able to be as descriptive as possible ... the more
 * details, the better"). Nothing here is required beyond saying what the robot should do.
 */
export const DESCRIBE_LABEL = "Describe the job";
export const DESCRIBE_HELPER = "The more you tell companies, the better they can answer.";
/** The same two lines while there is only the check (`POSTING_OPEN`): no company reads the job. */
export const CHECK_HELPER = "The more you say, the more specific the check.";
export const CHECK_DETAILS_LINE = "Optional. Each answer makes the check more specific.";
/**
 * What helps and the worked example open in place from one quiet line under the box (owner, 2026-11-30; friction audit
 * S2-8: they pushed "Post my job" below the fold at 390), and the placeholder is short (`DESCRIBE_PLACEHOLDER`).
 */
export const DESCRIBE_HELPS_TITLE = "What helps";
export const DESCRIBE_PLACEHOLDER = "What should the robot do?";
/** The empty box's height in lines; it grows with the text to 18 (S2-8: five lines pushed "Post my job" below the fold). */
export const DESCRIBE_ROWS = 3;
export const DESCRIBE_HELPS = [
  "What the robot handles: its size, its weight and how it is packed",
  "Where it picks things up and where it puts them down",
  "How often, and for how long",
  "Anything unusual",
] as const;
export const DESCRIBE_EXAMPLE_LABEL = "Example";
/** The worked example, one sentence a line, shown quoted under its "Example" caption (owner, 2026-12-07). */
export const DESCRIBE_EXAMPLE = [
  "Pick up each sealed carton (about 16 × 12 × 10 inches, up to 25 lb) from the end of the packing conveyor and stack it on the pallet by the dock door, five layers high, labels facing out.",
  "About 300 cartons an hour, over two 8-hour shifts.",
  "The conveyor stops if a carton is not taken off within 20 seconds.",
].join("\n");

export const STATEMENTS_CHANGED = "The wording on this form has changed since you last pressed the button. Read it, then press the button again.";

/**
 * The description authority this form records for a site's region (owner, 2026-11-29): a site in the United States posts
 * its job by describing it, under v11 (`SITE_START_CONSENT_DESCRIBED_V11`, v7 plus the public-page sentence, owner 2026-12-08; "our" for the name, owner 2026-12-15); a site outside it saves its job under v9
 * (`SITE_START_CONSENT_SAVED_V9`, owner 2026-11-30: "By saving" under "Save my job"; v3 before, which keeps its jobs).
 * `shortConsent` is the switch position (`START_FORM_SHORT_CONSENT`).
 */
export function startDescriptionVersion(region: unknown, shortConsent: boolean = START_FORM_SHORT_CONSENT): string {
  return !shortConsent ? DESCRIPTION_AUTHORITY_VERSION : region === "us" ? DESCRIPTION_AUTHORITY_DESCRIBED_V11_VERSION
    : DESCRIPTION_AUTHORITY_SAVED_V9_VERSION;
}

/**
 * The region whose line the form shows under its button (`consentLine`, `submitLabel`): a site outside the United States
 * sees its own line under "Save my job"; any other sees the United States' line under "Post my job", a job whose country
 * no provider could give included (owner, 2026-12-01: typed, with no suggestion to pick; such a job is saved with no
 * country and never listed, `describedJobShares`). The form records the version of the line it showed:
 * `startDescriptionVersion(shownLineRegion(region))`.
 */
export function shownLineRegion(region: unknown): "us" | "non_us" {
  return region === "non_us" ? "non_us" : "us";
}

/**
 * Whether a saved submission carries the statement versions this form sends now, for the kind of job it is. A saved
 * submission sent with a video (before 2026-11-29) still reads by its own versions. `shortConsent` is the switch position.
 */
export function pendingStatementsCurrent(body: string, shortConsent: boolean = START_FORM_SHORT_CONSENT): boolean {
  try {
    const sent = JSON.parse(body) as { descriptionOnly?: unknown; captureRegion?: unknown; descriptionAuthority?: { statementVersion?: unknown };
      consentAttestation?: { statementVersion?: unknown } | null };
    const withVideo = sent.descriptionOnly === false;
    const description = !shortConsent ? DESCRIPTION_AUTHORITY_VERSION
      : withVideo ? DESCRIPTION_AUTHORITY_WITH_VIDEO_V6_VERSION : startDescriptionVersion(shownLineRegion(sent.captureRegion), shortConsent);
    const recording = withVideo ? (shortConsent ? RECORDING_RIGHTS_STATEMENT_V6_VERSION : RECORDING_RIGHTS_STATEMENT_VERSION) : null;
    return sent.descriptionAuthority?.statementVersion === description && (sent.consentAttestation?.statementVersion ?? null) === recording;
  } catch {
    return false;
  }
}

/** The job page a posted job opens on: its quick questions first (`?step=taps`), as one focused step. */
export function postedJobPageUrl(captureUrl: string, firstVisit: boolean): string {
  return firstVisit ? `${captureUrl}${captureUrl.includes("?") ? "&" : "?"}step=taps` : captureUrl;
}

/**
 * What this tab typed when it took up a job another tab saved or is sending: never sent, and said so (finding B-10, owner
 * 2026-11-29; lane B's second tab showed only "Your job is saved" and lost its own sentence without a word).
 */
export const DRAFT_NOT_SENT_HERE = "What you typed in this tab was not sent. The job saved is the one from your other tab.";

/** A job a daily limit refused was not saved: said first, before the server's sentence (finding B-09). */
export const JOB_NOT_SAVED = "Your job was not saved.";

/** Said on a saved job's screen when the home page handed over another job: what happens to it. */
export const NEW_JOB_KEPT = "Your new job is kept. It starts with “Start a new job”.";
export const NEW_JOB_AFTER_RECOVERY = "Your new job is kept. Recover the saved job first.";
/** The same words as the saved job, with a video: nothing here sends it. */
export const VIDEO_NOT_SENT_SAVED = "Your new video was not sent. You can add it on your job page.";

/** The words a home press handed over that are not the saved job's own; null when there are none. */
function newHomeWords(saved: SiteCaptureDraft): string | null {
  const words = unusedHomeWords();
  return words && withoutPay(words) !== withoutPay(saved.task.trim()) ? words : null;
}

/** Said under the description box when its words came from the link the person opened (`jobFromLink`; owner, 2026-12-05). */
export const JOB_FROM_LINK_LINE = "Suggested from your link. Is this the work you have in mind?";

/** Said above the box when a link brings an example (or words) and the person's own draft is kept: one press takes it. */
export const jobFromLinkOffer = (title: string | null) => title
  ? `You have a job you started. Use the example "${title}" instead?` : "You have a job you started. Use the words from your link instead?";
export const JOB_FROM_LINK_OFFER_BUTTON = "Use this example";
export const JOB_FROM_LINK_WORDS_BUTTON = "Use these words";

/**
 * Said above the box when the form opens holding words (or details) this visit did not bring: a draft this browser kept
 * from an earlier visit (owner, 2026-12-17: "why do i see previous job when i didnt have any previous job??", "but this is
 * an incognito new window...", then "Build all three"). "Start over" clears it from both of this browser's stores.
 */
export const RESTORED_DRAFT_LINE = "You wrote this here earlier. This browser saved a draft.";
export const RESTORED_DRAFT_START_OVER = "Start over";
/** A draft a link may replace: no description or only an example's untouched starter words, and no details under it. */
function draftReplaceableByLink(draft: SiteCaptureDraft): boolean {
  const words = draft.task.trim();
  return !draft.kindByHand && !hasJobDetails(draft.details) && (words === "" || isUntouchedExample(words));
}

export function SiteCaptureStart({ onSavedChange, onHeadingChange, reviewed }: { reviewed?: ReviewedTask; onSavedChange?: (saved: boolean) => void;
  /** The form's heading as it changes, for the page's title (`PostJob.tsx`). */
  onHeadingChange?: (heading: string) => void } = {}) {
  const { currentUser, loading } = useAuth();
  const authoring = typeof window === "undefined" ? "default"
    : new URLSearchParams(window.location.search).get("authoring") || "default";
  const storageKey = loading ? null : siteCaptureDraftKey(currentUser?.uid ?? null, authoring);
  // Whether this scope's saved copy has been checked since the page last came to it (a scope left and come back to is
  // checked again). The check never stops the form (owner, 2026-11-12): a copy it cannot use starts a fresh draft, and a
  // browser that cannot check at all still gets the form, whose saving and button say what this browser cannot keep.
  const [hydration, setHydration] = useState<{ scope: string | null; done: boolean; check?: string }>({ scope: storageKey, done: false });
  if (hydration.scope !== storageKey) setHydration({ scope: storageKey, done: false });
  useEffect(() => {
    let active = true;
    const done = async () => {
      if (!active || !storageKey) return;
      // The browser keeps one unposted draft, the last thing checked (owner, 2026-12-17: "why is this even a feature",
      // then "Remove the link"). Until then each check had a copy of its own (`<key>:<id>`, the id in the tab's history
      // as `bpCheck`). A tab still open on one: its words become the draft, unless a job was saved from it, which it
      // keeps showing from its own copy, or a job is saved in the draft's place.
      let check = window.history.state?.bpCheck;
      if (typeof check !== "string" || !/^[0-9a-f-]{36}$/.test(check)) check = undefined;
      if (check) {
        const copyKey = `${storageKey}:${check}`;
        await hydrateSiteCaptureRecovery(copyKey, () => active).catch(() => {});
        if (!active) return;
        const copy = readSiteCaptureRecovery(copyKey);
        if (!copy?.pending) {
          if (copy && draftHasContent(copy.draft)) await withSiteCaptureRecoveryLock(storageKey, async () => {
            if (active && !readSiteCaptureRecovery(storageKey)?.pending) await resetSiteCaptureRecoveryDurably(storageKey, { ...copy, savedAt: Date.now() });
          }).catch(() => {});
          const { bpCheck: _copy, ...state } = window.history.state ?? {};
          window.history.replaceState(state, "");
          check = undefined;
        }
      }
      // No unposted words stay behind in an old check's copy, in either store.
      if (active) await clearSiteCaptureCheckCopies(storageKey, check && `${storageKey}:${check}`);
      // A new check from the home page replaces an unposted draft with other words, in both stores, and opens as a
      // first-ever check would; the estimate's numbers go with it. A saved job, the same words, a reviewed task, a tab
      // already exploring its own words and a draft a link may replace anyway (`fillFromLink`) are left as they are. A
      // link's words never replace typed words: they are offered above the box (`linkOffer`).
      const prior = readSiteCaptureRecovery(storageKey);
      const handoff = jobFromHandoff();
      if (active && !reviewed && !window.history.state?.bpExploring && handoff && !jobFromLink(suggestionSearch())
          && !exampleFromLink(suggestionSearch()) && prior && !prior.pending && prior.draft.task.trim() !== handoff
          && !draftReplaceableByLink(prior.draft)) {
        const replaced = await withSiteCaptureRecoveryLock(storageKey, async () => {
          const latest = readSiteCaptureRecovery(storageKey);
          return Boolean(active && latest && !latest.pending && latest.requestId === prior.requestId
            && await resetSiteCaptureRecoveryDurably(storageKey, newSiteCaptureRecovery()));
        }).catch(() => false);
        if (replaced) clearDescribedJob();
      }
      if (active) setHydration({ scope: storageKey, done: true, check });
    };
    if (storageKey) void hydrateSiteCaptureRecovery(storageKey, () => active).then(done, done);
    return () => { active = false; };
  }, [storageKey]);
  const selectedKey = storageKey && hydration.check ? storageKey + ":" + hydration.check : storageKey;
  const checked = storageKey !== null && hydration.scope === storageKey && hydration.done ? selectedKey : null;
  useEffect(() => {
    if (!checked) onSavedChange?.(false);
  }, [checked, onSavedChange]);
  // The form is drawn at once, in the prerendered page too, and takes typing while the sign-in and the saved copy are
  // checked (walk finding F1, 2026-12-02: a phone on a slow network saw only "Loading…" for about 5 s). Until its
  // account's saved copy is checked it keeps nothing and sends nothing; it then takes that copy up in place
  // (`takeUpSavedCopy`), so the check finishing never redraws what was typed. The account it took up is its own: a
  // different one afterwards (signed in or out elsewhere) discards the form, its later updates and any upload it would
  // start, and a fresh form takes up the new account's copy.
  const [form, setForm] = useState<{ generation: number; scope: string | null }>({ generation: 0, scope: null });
  if (form.scope !== null && form.scope !== selectedKey) setForm({ generation: form.generation + 1, scope: null });
  else if (form.scope === null && checked !== null) setForm({ generation: form.generation, scope: checked });
  return <SiteCaptureStartForm key={form.generation} reviewed={form.generation === 0 ? reviewed : undefined} storageKey={form.scope} onSavedChange={onSavedChange} onHeadingChange={onHeadingChange} />;
}

/** The fields a person types or picks in, read from the form as it stands: whether any holds something. */
function typedInForm(form: HTMLFormElement | null, details?: JobDetails | null): boolean {
  if (!form) return false;
  const data = new FormData(form);
  return hasJobDetails(details)
    || ["startTask", "startLocation", "startEmail", "startDate", "endDate"].some(name => String(data.get(name) ?? "").trim() !== "");
}

/** The draft's description as the limit counts it: its words with its filled details joined to them. */
const draftLength = (draft: SiteCaptureDraft) => composedLength(draft.task.trim().length, endsSentence(draft.task), cleanJobDetails(draft.details), isJobKind(draft.kind) ? draft.kind : null);

/**
 * Whether a saved draft holds anything to put back in the form. A success answer or robot kinds an older draft holds are
 * not put back (first-yes design, 3 and 11: both left the form); the next save drops them (`draftFromForm`).
 */
function draftHasContent(draft: SiteCaptureDraft): boolean {
  return [draft.task, draft.location, draft.email, draft.startDate ?? "", draft.endDate ?? ""].some(value => value.trim() !== "")
    || hasJobDetails(draft.details) || Boolean(restoredRegion(draft));
}

/** Whether a draft has something in "Add more about the job": an answer, a date or a kind picked by hand. It opens then. */
const draftHasMore = (draft: SiteCaptureDraft) => hasJobDetails(draft.details) || draft.kindByHand === true
  || Boolean(draft.startDate?.trim()) || Boolean(draft.endDate?.trim());

/**
 * `storageKey` is the account's saved copy, once it is checked; null before then. The form starts the same either way
 * in the prerendered page and the browser's first draw (a fresh draft), so it can be typed in before the page's script
 * runs.
 */
function SiteCaptureStartForm({ storageKey, onSavedChange, onHeadingChange, reviewed }: { reviewed?: ReviewedTask; storageKey: string | null;
  onSavedChange?: (saved: boolean) => void; onHeadingChange?: (heading: string) => void }) {
  const { currentUser, loading } = useAuth();
  const measuredTyping = useRef(false);
  const postStarted = useRef(false);
  function beginPost() {
    if (!postStarted.current) {
      postStarted.current = true;
      measure("post_started");
    }
  }
  const [initial] = useState(() => (storageKey ? readSiteCaptureRecovery(storageKey) : null) ?? newSiteCaptureRecovery());
  const recovery = useRef<SiteCaptureRecovery>(initial);
  const [pending, setPending] = useState(initial.pending);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [startingNew, setStartingNew] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  // This tab's own sentence, when it took up another tab's job in its place (B-10): said not sent.
  const [unsentHere, setUnsentHere] = useState(false);
  // The description box holds the words of a shared `?job=` link the person opened (`fillFromLink`): said under the box.
  // Words our own home page's box handed over are the person's own, and nothing is said (first-yes design, 3 and 11).
  const [fromLink, setFromLink] = useState(false);
  // An invitation opens a check even if the visitor types before recovery finishes.
  // In that case we keep their typing and deliberately skip fillFromLink.
  const [exploring, setExploring] = useState(() => Boolean(currentEmailLink()));
  const [reviewWords, setReviewWords] = useState(initial.draft.task);
  const [priority, choosePriority] = useState<Goal | null>(null);
  const [answer, setAnswer] = useState("");
  const [local, setLocal] = useState<{ text: string; reading: Reading } | null>(null);
  const suggestion = useRef<{ words: string; kind: OfferJobType | null } | null>(null);
  const [update, setUpdate] = useState(false);
  const [steps, setSteps] = useState(() => workSteps(initial.draft.task, cleanJobDetails(initial.draft.details) ?? {}));
  function resetComparison() {
    setPicked(null);
    setUpdate(false);
  }
  function reviewTask() {
    const box = formRef.current?.querySelector<HTMLTextAreaElement>("#start-task");
    const words = box?.value.trim().replace(/[\r\n\t]+/g, " ");
    if (!words) {
      box?.focus();
      return;
    }
    // An immediate press can beat the typing pause on a self-described job.
    const finalKind = kindTimer.current !== null && !kindByHandNow.current && !hasJobDetails(detailsNow.current)
      ? jobKindFromWords(words) : kind;
    if (finalKind !== kind) {
      setKind(finalKind);
      retainDraft();
    }
    setReviewWords(words);
    setUpdate(true);
  }
  /** Puts the cursor in the description box; `clear` empties it first. `keepEmailLink`: the outreach link stays. */
  function editSuggestion(clear: boolean, keepEmailLink = false) {
    const box = formRef.current?.querySelector<HTMLTextAreaElement>("#start-task");
    if (!box) return;
    if (clear) {
      if (!keepEmailLink) clearEmailLink();
      suggestion.current = null;
      clearDescribedJob();
      setDetails({});
      choosePriority(null);
      setAnswer("");
      setFromLink(false);
      setResetVersion(value => value + 1);
      refocus.current = "start-task";
      const { bpSuggestion, bpJob, ...rest } = window.history.state ?? {};
      // Only the job leaves the address: a paid ad's tags stay, so a visit that starts again still credits the ad.
      const url = new URL(window.location.href);
      url.searchParams.delete("job");
      url.searchParams.delete("example");
      window.history.replaceState({ ...rest, bpExploring: true }, "", url.pathname + url.search);
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, "");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
    box.focus();
    box.select();
  }
  // A link's example (or words) over a draft the person typed: offered above the box, never put in without a press.
  const [linkOffer, setLinkOffer] = useState<{ words: string; example: string | null; shared: boolean } | null>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  async function retain(next: SiteCaptureRecovery, releasePendingBody?: string, { autosave = false } = {}) {
    recovery.current = next;
    try {
      const result = await withSiteCaptureRecoveryLock(storageKey, async () => {
        if (!active.current) return {saved: false, latest: null};
        const waiting = Boolean(next.pending);
        // A change typed or picked in the form (`retainDraft`) writes this browser's copy now and leaves its durable mirror
        // to the pause after it (`writeSiteCaptureDraft`, `mirrorDraftAfterPause`). Every other save writes both first.
        const saved = autosave ? await writeSiteCaptureDraft(storageKey, next)
          : await writeSiteCaptureRecoveryDurably(storageKey, next, {releasePendingBody});
        // A draft saved with no submission waiting is stored under its own identity, and every writer holds this lock, so
        // reading it back could change nothing below: the saved copy is read again only when the save failed or a
        // submission is waiting.
        return { saved, latest: saved && !waiting ? null : readSiteCaptureRecovery(storageKey) };
      });
      if (!active.current) return;
      if (autosave && result.saved && storageKey) mirrorDraftAfterPause(storageKey);
      // A rejected stale autosave adopts the whole winner, not just its identity.
      if (result.latest && (result.latest.pending || result.latest.requestId !== next.requestId)) {
        if (!operationInFlight.current) adoptRecovery(result.latest);
        else recovery.current = result.latest;
      }
      setStorageAvailable(result.saved || Boolean(result.latest?.pending));
      return result.saved;
    } catch { if (active.current) setStorageAvailable(false); }
    return false;
  }
  // The draft's durable mirror is brought up to date `DRAFT_MIRROR_PAUSE_MS` after the last change saved, and at once when
  // the page is hidden or left. It holds the lock and writes the copy the store holds then, never one kept from a letter
  // (`mirrorSiteCaptureDraft`), and is dropped once this form is gone, as a queued save is.
  const mirrorPause = useRef<{ key: string; timer: number } | null>(null);
  function mirrorDraftAfterPause(key: string) {
    if (mirrorPause.current) window.clearTimeout(mirrorPause.current.timer);
    mirrorPause.current = { key, timer: window.setTimeout(mirrorDraftNow, DRAFT_MIRROR_PAUSE_MS) };
  }
  function mirrorDraftNow() {
    const pause = mirrorPause.current;
    if (!pause) return;
    window.clearTimeout(pause.timer);
    mirrorPause.current = null;
    // A mirror that fails says so now, as a save that failed says so; the next change then writes both stores at once.
    void withSiteCaptureRecoveryLock(pause.key, async () => { if (active.current) await mirrorSiteCaptureDraft(pause.key); })
      .catch(() => { if (active.current) setStorageAvailable(false); });
  }
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") mirrorDraftNow(); };
    window.addEventListener("pagehide", mirrorDraftNow);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", mirrorDraftNow);
      document.removeEventListener("visibilitychange", hidden);
      if (mirrorPause.current) window.clearTimeout(mirrorPause.current.timer);
      mirrorPause.current = null;
    };
  }, []);
  // The saved copy this form has taken up (`takeUpSavedCopy`), and what was typed before then when that copy held a saved
  // job: "Start a new job" starts from it (`startNewJob`).
  const takenUp = useRef<string | null>(storageKey);
  // Set in the same update as a restored draft, so the button never comes on over fields about to be redrawn.
  const [readyScope, setReadyScope] = useState<string | null>(storageKey);
  const ready = storageKey !== null && readyScope === storageKey;
  // The form opened holding a draft this visit did not bring (`RESTORED_DRAFT_LINE`), until anything is edited.
  const [restored, setRestored] = useState(false);
  const typedBeforeSavedJob = useRef<SiteCaptureDraft | null>(null);
  // The field a person was in when a restored draft redrew the form: focus goes back to it.
  const refocus = useRef<string | null>(null);
  // A layout effect: whether anything was typed (`typedInForm`) is read and a link's words redraw the form in the same
  // step, with no turn of the browser between them in which a keystroke could land and then be redrawn away (CI,
  // 2026-12-08: an address typed as the check finished was lost; `SiteCaptureStart.linkRedraw.test.tsx`).
  useLayoutEffect(() => {
    if (!storageKey) return;
    if (takenUp.current === storageKey) { void retain(recovery.current); return; }
    takenUp.current = storageKey;
    takeUpSavedCopy();
    setReadyScope(storageKey);
  }, [storageKey]);
  /**
   * The account's saved copy, checked, taken up by the form already on screen. A saved draft is put back only when
   * nothing has been typed or picked yet; what was typed is never overwritten: it is kept and saved under the saved
   * copy's identity. A saved job is offered as always (it is only ever sent again under its own identity), and what was
   * typed stays for "Start a new job".
   */
  function takeUpSavedCopy() {
    const saved = readSiteCaptureRecovery(storageKey);
    if (!typedInForm(formRef.current, detailsNow.current)) {
      if (!saved) { if (!fillFromLink(recovery.current)) void retain(recovery.current); return; }
      const restore = Boolean(saved.pending) || draftHasContent(saved.draft);
      const focused = typeof document === "undefined" ? null : document.activeElement;
      if (restore && focused instanceof HTMLElement && focused.id && formRef.current?.contains(focused)) refocus.current = focused.id;
      adoptRecovery(saved, restore);
      // Words or details this visit did not bring (not a link's, an example link's, the home page's or a reviewed
      // task's): said above the box, with "Start over".
      const brought = Boolean(reviewed || jobFromLink(suggestionSearch())
        || exampleFromLink(suggestionSearch()) || jobFromHandoff());
      setRestored(restore && !saved.pending && !brought && (saved.draft.task.trim() !== "" || hasJobDetails(saved.draft.details)));
      // A restored description over the limit says so at once (stress test A-7): the draft keeps it as typed.
      const length = draftLength(saved.draft);
      setTaskError(length > JOB_DESCRIPTION_MAX_LENGTH ? jobDescriptionTooLong(length) : null);
      if (saved.pending || !fillFromLink(saved)) void retain(saved);
      return;
    }
    if (saved) {
      recovery.current = saved;
      requestId.current = saved.requestId; retryToken.current = saved.retryToken;
    }
    if (saved?.pending) {
      const typed = draftFromForm();
      // An address or an email alone is no new job: words a home press handed over still are (`startNewJob`).
      typedBeforeSavedJob.current = typed.task.trim() || !unusedHomeWords() ? typed : null;
      adoptRecovery(saved, false);
      void retain(saved);
      return;
    }
    const next: SiteCaptureRecovery = { ...recovery.current, savedAt: Date.now(), draft: draftFromForm() };
    // Something else was typed before the home page's words could be put in: they still go in an empty box.
    if (!next.draft.task.trim() && jobFromHandoff() && fillFromLink(next)) return;
    // The person's own words stay. Their home press still waits, so the page offers the check.
    if (homeCheck() && next.draft.task.trim()) {
      setReviewWords(next.draft.task.trim());
      setExploring(true);
    }
    void retain(siteCaptureRecoveryFits(next) ? next : recovery.current);
  }
  /**
   * A link that carries a description (`jobFromLink`, or an example's key) replaces a draft that holds nothing or only an
   * example's untouched starter words (the first example taken is saved as this browser's draft and must not block the next
   * link), keeping its place and email; the form is redrawn with it. A draft with the person's own words is kept and the
   * link's example is offered above the box (`takeLinkWords`). Never over a saved job. The person still presses the button.
   * True when it filled.
   */
  function fillFromLink(base: SiteCaptureRecovery): boolean {
    // Words from a link, else words the home page's job box handed over in the history state (never in the URL).
    const linked = reviewed ? null : exampleFromLink(suggestionSearch());
    const shared = reviewed ? null : jobFromLink(suggestionSearch()) ?? (linked ? jobExampleByKey(linked)?.starter ?? null : null);
    const words = reviewed?.task ?? shared ?? jobFromHandoff();
    if (base.pending) return false;
    if (window.history.state?.bpExploring && base.draft.task && base.draft.task.trim() !== words) {
      setReviewWords(base.draft.task);
      if (shared) suggestion.current = { words: shared, kind: linked ? EXAMPLE_KIND[linked] : jobKindFromWords(shared) };
      setExploring(true);
      return false;
    }
    if (!words) {
      if (window.history.state?.bpExploring || currentEmailLink()) {
        setReviewWords(base.draft.task.trim());
        setExploring(true);
      }
      return false;
    }
    if (base.draft.task.trim() === words && (!reviewed || base.draft.kind === reviewed.kind)) {
      if (reviewed?.ask) setPicked({ slug: reviewed.slug, name: reviewed.company });
      window.history.replaceState({ ...window.history.state, bpExploring: true }, "");
      setReviewWords(words);
      setExploring(true);
      if (shared) {
        suggestion.current = { words, kind: linked ? EXAMPLE_KIND[linked] : jobKindFromWords(words) };
        setFromLink(true);
      }
      return false;
    }
    if (!draftReplaceableByLink(base.draft)) { setLinkOffer({ words, example: linked, shared: shared !== null }); return false; }
    return putLinkWords(base, words, linked, shared !== null);
  }
  function putLinkWords(base: SiteCaptureRecovery, words: string, linked: string | null, shared: boolean): boolean {
    const starter = !shared && !reviewed && homeCheck() === words ? starterPreview(words, homeTabStarter()) : undefined;
    const kind = reviewed?.kind ?? starter?.kind ?? (linked ? EXAMPLE_KIND[linked] : jobKindFromWords(words));
    const { example: _example, kind: _kind, kindByHand: _byHand, ...kept } = base.draft;
    const next: SiteCaptureRecovery = { ...base, savedAt: Date.now(), draft: { ...kept, task: words, ...(linked ? { example: linked } : {}), ...(kind ? { kind } : {}) } };
    if (!siteCaptureRecoveryFits(next)) return false;
    window.history.replaceState({ ...window.history.state, bpExploring: true }, "");
    clearDescribedJob();
    setTaskLength(words.length, words);
    // The link may name an example whose hints go under the box (owner, 2026-12-07); the words stay in the box alone.
    exampleNow.current = linked; setExample(linked);
    setKind(kind ?? null);
    if (reviewed?.ask) setPicked({ slug: reviewed.slug, name: reviewed.company });
    suggestion.current = shared ? { words, kind: kind ?? null } : null;
    setReviewWords(words);
    setExploring(true);
    setFromLink(shared);
    setLinkOffer(null);
    // The redraw replaces every field: the one the person is in keeps the focus, or what they type next goes nowhere
    // (CI, 2026-12-09: an address typed as the saved copy's check finished never reached the redrawn field).
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.id && formRef.current?.contains(focused)) refocus.current = focused.id;
    setResetVersion(value => value + 1);
    void retain(next);
    return true;
  }
  /** The offer's press: the link's words, example and kind replace the description; place, email and the rest stay as typed. */
  function takeLinkWords() {
    if (!linkOffer || recovery.current.pending) return;
    putLinkWords({ ...recovery.current, draft: draftFromForm() }, linkOffer.words, linkOffer.example, linkOffer.shared);
  }
  useEffect(() => {
    if (!refocus.current) return;
    document.getElementById(refocus.current)?.focus();
    refocus.current = null;
  }, [resetVersion]);
  const [interactive, setInteractive] = useState(false);
  useEffect(() => setInteractive(true), []);
  // A second job from a browser that posted before keeps its email (owner, 2026-12-07). Read after the first draw, so the
  // prerendered page and that draw match; the field stays editable and is only filled while it is empty and not in use.
  const rememberedEmail = useRef("");
  useEffect(() => {
    rememberedEmail.current = readRememberedJobEmail();
    const field = document.getElementById("start-email");
    if (rememberedEmail.current && field instanceof HTMLInputElement && field.value === "" && document.activeElement !== field) {
      field.value = rememberedEmail.current;
    }
  }, [resetVersion]);
  // A scoped development entry link exposes the optional Claude disclosure, in a development build only: the
  // development consent boxes never render in production (owner rule; `DEVELOPMENT_AUTHORING_ENTRY`), whatever the URL.
  // Ordinary site captures keep the existing simple form and OpenAI route.
  const claudeAuthoringRequested = DEVELOPMENT_AUTHORING_ENTRY && typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("authoring") === DEVELOPMENT_AUTHORING_LINKS.anthropicAuthoringConsent;
  const solAgentsRequested = DEVELOPMENT_AUTHORING_ENTRY && typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("authoring") === DEVELOPMENT_AUTHORING_LINKS.managedAgentAuthoringConsent;
  // Which workspace the signed-in account holds. A robot-team account can
  // still start a site: it is saved to the emailed link rather than blocked.
  const [workspaceType, setWorkspaceType] = useState<string | null | undefined>(undefined);
  // An account with no workspace type yet becomes a site workspace by
  // submitting this form, unless it carries a legacy role.
  const [siteSetupAvailable, setSiteSetupAvailable] = useState(false);
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/workspace/setup", {
          credentials: "include",
          headers: await withFirebaseAuthHeaders(currentUser),
        });
        const data = (await response.json().catch(() => ({}))) as { workspaceType?: string | null; siteSetupAvailable?: boolean };
        if (!cancelled) {
          setWorkspaceType(response.ok ? data.workspaceType ?? null : null);
          setSiteSetupAvailable(response.ok && data.siteSetupAvailable === true);
        }
      } catch {
        if (!cancelled) setWorkspaceType(null);
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser]);
  const siteWorkspace = Boolean(currentUser)
    && (workspaceType === "site_operator" || (workspaceType === null && siteSetupAvailable));
  // The phone's recording has landed on the server. The laptop then stops
  // being a handoff and becomes the place to do the next step.
  const [captureReceived, setCaptureReceived] = useState(false);
  const requestId = useRef(initial.requestId);
  // Separate from the public record identifier: only this form can recover
  // the capture link if the server saved the job but its response was lost.
  const retryToken = useRef(initial.retryToken);
  const [state, setState] = useState<State>({ status: "idle" });
  useEffect(() => {
    onSavedChange?.(state.status === "done" || Boolean(pending?.acknowledged));
    return () => onSavedChange?.(false);
  }, [state.status, pending?.acknowledged, onSavedChange]);
  const operationInFlight = useRef(false);
  /** The draft as typed, behind the copy frozen for sending: what a refusal puts back. Never sent. */
  const typedBeforeSending = useRef<{ requestId: string; draft: SiteCaptureDraft } | null>(null);
  const [retryingProcessing, setRetryingProcessing] = useState(false);
  const [retryingVideo, setRetryingVideo] = useState(false);

  async function retryProcessing() {
    if (operationInFlight.current || state.status !== "done" || !state.captureUrl
      || !state.processingRetryAvailable) return;
    const token = captureTokenFromUrl(state.captureUrl);
    if (!token) return;
    operationInFlight.current = true;
    setRetryingProcessing(true);
    try {
      const outcome = await retrySelfCaptureProcessing(token);
      setState((current) => current.status === "done" ? {
        ...current,
        uploaded: outcome.status === "failed" ? "processing_pending" : outcome.status,
        uploadMessage: outcome.status === "done" ? null : outcome.message,
        processingRetryAvailable: outcome.status === "processing_pending" && outcome.processingRetryAvailable,
      } : current);
    } finally {
      operationInFlight.current = false;
      setRetryingProcessing(false);
    }
  }
  async function refreshReceivedVideo(captureUrl: string) {
    const token = captureTokenFromUrl(captureUrl);
    if (!token) return;
    try {
      const response = await fetch(`/api/self-capture/uploads/${encodeURIComponent(token)}/status`);
      if (!response.ok || !active.current) return;
      const outcome = receivedVideoResult(await response.json().catch(() => null));
      if (!outcome) return;
      setCaptureReceived(true);
      setState((current) => current.status === "done" ? {
        ...current, uploaded: outcome.status,
        uploadMessage: outcome.status === "done" ? null : outcome.message,
        processingRetryAvailable: outcome.status === "processing_pending" && outcome.processingRetryAvailable,
      } : current);
    } catch { /* A status hint cannot substitute for verified receipt. */ }
  }
  // One question decides how the site sends its own video: an upload now, or
  // its own phone right after the form. Fullshift filming visits are retired
  // (owner, 2026-11-11), so a draft saved with "visit" reopens as "phone".
  const [method, setMethod] = useState<"upload" | "phone">(initial.draft.method === "upload" ? "upload" : "phone");
  const selfRecording = method === "phone";
  // A restored draft keeps a country one a place gave while its address is unedited (`restoredPlace`), or one an older
  // form's country select was set to by hand. Anything else comes from the place picked next: an older draft may hold a
  // guess from typed text. The form shows no country select (owner, 2026-12-01).
  const [region, setRegion] = useState<CaptureRegion | "">(restoredRegion(initial.draft));
  const [regionManuallySet, setRegionManuallySet] = useState(initial.draft.regionManuallySet);
  // The label of the place whose country `region` holds, saved with the draft so a reload can keep it.
  const [regionPlace, setRegionPlace] = useState<string | null>(restoredPlace(initial.draft));
  // That place's structured city, state and country, sent as `siteLocationMetadata`. Typed text never sets it.
  const [placeParts, setPlaceParts] = useState<SiteLocationParts | null>(restoredPlaceParts(initial.draft));
  // The address field, asked on the button's press what it holds (`LocationFieldHandle.settle`), and whether it is asking.
  const locationField = useRef<LocationFieldHandle>(null);
  const [checkingPlace, setCheckingPlace] = useState(false);
  // Why we cannot send to the typed email, said under the field (checked here first, then by the server).
  const [emailError, setEmailError] = useState<string | null>(null);
  // A description, the place and an email (owner, 2026-11-30; S-7): the place is asked for under its field.
  const [placeError, setPlaceError] = useState<string | null>(null);
  // The job's optional dates under "Add more about the job" (owner, 2026-12-08): an end before the start is said under the
  // end date.
  const [datesError, setDatesError] = useState<string | null>(null);
  // "Add more about the job" (first-yes design, 3 and 11): closed, open by itself when a restored draft has something in it
  // (`draftHasMore`) or a date needs fixing, so an error is never inside a closed section.
  const [moreOpen, setMoreOpen] = useState(() => draftHasMore(initial.draft));
  // What the job needs, said under its field when the button is pressed without it.
  // A restored description over the limit says so at once (stress test A-7): the draft keeps it as typed.
  const [taskError, setTaskError] = useState<string | null>(() => {
    const length = draftLength(initial.draft);
    return length > JOB_DESCRIPTION_MAX_LENGTH ? jobDescriptionTooLong(length) : null;
  });
  // The description's length as the routes count it, and whether the box's words already end a sentence (with details
  // filled, the description joins them after a full stop), as just typed. The form keeps in state only what it shows from
  // them: whether the box is empty, and the counter near the limit (`taskCount`, below). A letter redraws the form only
  // when one of those changes; far from the limit it redraws nothing (a letter used to redraw the whole form).
  const taskLengthNow = useRef(initial.draft.task.trim().length);
  const taskClosedNow = useRef(endsSentence(initial.draft.task));
  const [taskEmpty, setTaskEmpty] = useState(() => initial.draft.task.trim().length === 0);
  function setTaskLength(length: number, words: string) {
    resetComparison();
    // Keep ordinary typing cheap. Refresh the reading when typing pauses,
    // immediately for a check, a new number or clearing the description.
    if (exploring || !length || taskEmpty || /\d/.test(words + taskWordsNow.current)) setReviewWords(words.trim());
    if (words.trim() !== taskWordsNow.current.trim()) { choosePriority(null); setAnswer(""); }
    if (!length) {
      if (exploring && taskWordsNow.current) clearDescribedJob();
      choosePriority(null);
      setAnswer("");
    }
    setSteps(workSteps(words, detailsNow.current));
    if (!length) {
      setKind(null);
      exampleNow.current = null;
      setExample(null);
    }
    taskLengthNow.current = length; taskClosedNow.current = endsSentence(words);
    setTaskEmpty(length === 0); showTaskCount();
    taskWordsNow.current = words;
  }
  const taskWordsNow = useRef(initial.draft.task);
  const [details, setDetailsShown] = useState<JobDetails>(() => cleanJobDetails(initial.draft.details) ?? {});
  const detailsNow = useRef<JobDetails>(details);
  const [example, setExample] = useState<string | null>(() => jobExampleByKey(initial.draft.example)?.key ?? null);
  const exampleNow = useRef<string | null>(example);
  function setDetails(next: JobDetails) {
    setSteps(workSteps(taskWordsNow.current, next));
    detailsNow.current = next; setDetailsShown(next); showTaskCount();
  }
  // The kind of job whose four questions are shown (`jobDetailKinds.ts`): the example's, else read from the words by plain
  // code while no answer is typed and the site has not picked one, else generic. Nothing is sent anywhere to read it.
  const [kind, setKindShown] = useState<OfferJobType | null>(() => isJobKind(initial.draft.kind) ? initial.draft.kind : jobKindFromWords(initial.draft.task));
  const kindNow = useRef<OfferJobType | null>(kind);
  const [kindByHand, setKindByHandShown] = useState(() => initial.draft.kindByHand === true);
  const kindByHandNow = useRef(kindByHand);
  // A change of task must clear conditions attached to the old category.
  // A late AI result for the same text must preserve an in-progress verification.
  const [updateScope, setUpdateScope] = useState(0);
  const [settlingDescription, setSettlingDescription] = useState(false);
  const detailsKind = useKindList(next => { setKind(next, true); retainDraft(); });
  function setKind(next: OfferJobType | null, byHand = false, fromReview = false) {
    // Settling the category early must not drop the words still waiting for the typing pause.
    if (kindTimer.current !== null) { window.clearTimeout(kindTimer.current); kindTimer.current = null; setReviewWords(taskWordsNow.current.trim()); }
    setSettlingDescription(false);
    if (next !== kindNow.current) {
      resetComparison();
      if (!fromReview) setUpdateScope(scope => scope + 1);
    }
    kindNow.current = next; setKindShown(next); kindByHandNow.current = byHand; setKindByHandShown(byHand); showTaskCount();
  }
  // The counter under the box, shown only near the limit (owner, 2026-11-30). The limit counts the description as sent:
  // the box's words with each filled detail joined to them, so it is set again whenever the words, a detail or the kind
  // (whose questions label the details) changes.
  const [taskCount, setTaskCount] = useState(() =>
    jobDescriptionCount(composedLength(initial.draft.task.trim().length, endsSentence(initial.draft.task), details, kind)));
  function showTaskCount() {
    setTaskCount(jobDescriptionCount(composedLength(taskLengthNow.current, taskClosedNow.current, detailsNow.current, kindNow.current)));
  }
  const kindTimer = useRef<number | null>(null);
  /** `retainDraft` as of the latest render, for the kind timer below (set beside `retainDraft`). */
  const retainDraftNow = useRef<(place?: ChosenPlace) => void>(() => {});
  useEffect(() => () => { if (kindTimer.current !== null) window.clearTimeout(kindTimer.current); }, []);
  /** Refresh suggestions immediately. Keep the short typing pause and protect detailed answers on an ordinary draft. */
  function readKindLater(box: HTMLTextAreaElement) {
    if (kindTimer.current !== null) { window.clearTimeout(kindTimer.current); kindTimer.current = null; }
    if (suggestion.current) {
      setSettlingDescription(false);
      const read = jobKindFromWords(box.value);
      if (read !== kindNow.current && !kindByHandNow.current) setKind(read);
      return;
    }
    setSettlingDescription(true);
    kindTimer.current = window.setTimeout(() => finishTyping(box), 400);
  }
  // Settle the category before a quick paste or autofill can start email verification.
  // Otherwise the delayed kind change can replace the form while a code is pending.
  function finishTyping(box: HTMLTextAreaElement) {
    if (kindTimer.current !== null) commitWords(box);
  }
  /** The page reads the box's words now, ahead of the typing pause. */
  function commitWords(box: HTMLTextAreaElement) {
    if (kindTimer.current !== null) { window.clearTimeout(kindTimer.current); kindTimer.current = null; }
    setSettlingDescription(false);
    setReviewWords(box.value.trim());
    if (kindByHandNow.current || hasJobDetails(detailsNow.current)) return;
    const read = jobKindFromWords(box.value);
    if (read !== kindNow.current) { setKind(read); retainDraftNow.current(); }
  }
  /** The box's words changed: everything the form shows from them follows. */
  function readWords(box: HTMLTextAreaElement) {
    const length = box.value.trim().length;
    setFromLink(false);
    setTaskLength(length, box.value);
    const total = composedLength(length, endsSentence(box.value), detailsNow.current, kindNow.current);
    readKindLater(box);
    if (total > JOB_DESCRIPTION_MAX_LENGTH) setTaskError(jobDescriptionTooLong(total));
    else if (taskError) setTaskError(null);
  }
  // Typed before the page's script ran: no change event told the form, which went on as if the box were empty.
  useLayoutEffect(() => {
    const box = formRef.current?.querySelector<HTMLTextAreaElement>("#start-task");
    if (box?.value.trim() && box.value !== taskWordsNow.current) readWords(box);
  }, []);
  const fields = jobDetailFields(kind);
  const hints = jobDetailHints(kind, example);
  // The estimate's numbers (owner, 2026-12-16): the example's until the person changes a box, kept in this browser only
  // (`describedJob.ts`), read from it once the page's script runs so the prerendered page and its first render agree.
  // A box the person has not changed shows the example for the kind read now ("BLS pay, empty pace", owner 2026-12-16),
  // so its pay follows the kind; a changed box keeps its number.
  const describedJob = useDescribedJob();
  const draftId = requestId.current;
  const storedJob = interactive && describedJob?.draftId === draftId ? describedJob : null;
  const allWords = wordsForNumbers(reviewWords, details);
  const preview = useMemo(() => jobCheck(allWords), [allWords]);
  const reading = local?.text === allWords ? local.reading : null;
  // Only use an already-installed device model after a deliberate check. A
  // suggestion opened from a link never needs a model session or a download.
  useEffect(() => {
    if (!ready || !exploring || pending || !reviewWords || (fromLink && !jobFromHandoff())) return;
    const controller = new AbortController();
    const pause = window.setTimeout(() => {
      void readOnDevice(allWords, controller.signal).then(result => {
        if (!result || controller.signal.aborted || document.activeElement?.closest(".dj-updates")) return;
        setLocal({ text: allWords, reading: result });
      });
    }, 450);
    const timeout = window.setTimeout(() => controller.abort(), 2700);
    return () => { controller.abort(); window.clearTimeout(pause); window.clearTimeout(timeout); };
  }, [ready, exploring, pending, allWords, fromLink]);
  const chooseGoal = (next: Goal) => { choosePriority(next); setAnswer(""); };

  const touched = storedJob?.touched ?? UNTOUCHED;
  const numbers: EstimateNumbers = numbersWithExample(storedJob?.numbers, touched, kind);
  /** The numbers that go with the job: only those the person changed, each as the server accepts it; never the pay. */
  function touchedJobNumbers(): JobNumbers {
    const sent: JobNumbers = {};
    for (const key of JOB_NUMBER_KEYS) {
      const value = numbers[key];
      if (touched[key] && value !== null && parseJobNumbers({ [key]: value }).ok) sent[key] = value;
    }
    return sent;
  }
  // A category correction must not wipe the review, nor can a late review edit a new draft.
  const overrides = touchedJobNumbers();
  // Only genuine edits can override the reviewed numbers. A provisional
  // reading must never re-enter the job as a correction from the owner.
  for (const key of JOB_NUMBER_KEYS)
    if (storedJob?.fromText?.[key] === overrides[key]) delete overrides[key];
  // Reading numbers from the submitted words is not a new edit.
  // Calculator edits change derived numbers, never the job or its reviewed workflow.
  const revision = JSON.stringify([draftId, allWords, priority, answer]);
  const [reviewedJob, setReviewedJob] = useState<{ revision: string; result: JobAdvice }>();
  useEffect(() => { setReviewedJob(old => old?.revision === revision ? old : undefined); }, [revision]);
  const review = reviewedJob?.revision === revision ? reviewedJob.result : undefined;
  // While posting is off the page is the private check alone. A site that opened a match our staff checked still posts to
  // meet that company, and a job already saved or on its way is still recovered (`pending`).
  const canPost = POSTING_OPEN || Boolean(reviewed) || Boolean(pending);
  const checkOnly = exploring || !canPost;
  const assessment = assessJob(allWords, kind, { priority, answer }, overrides, preview, reading?.goal, review);
  function applyReview(result: JobAdvice) {
    setReviewedJob({ revision, result });
    if (result.facts && result.kind && (!result.uncertain || result.kind === "other") && !kindByHandNow.current && !hasJobDetails(detailsNow.current) && kindNow.current !== result.kind) {
      setKind(result.kind, false, true);
      retainDraft();
    }
  }
  const { check, goal, follow, choice, task: privateWords, limitedSavings } = assessment;
  const wordsReading = readingKey(check.figures);
  // A paid helper, a future hire or unknown duties cannot establish savings
  // from replacing an entire crew. Offers may still show their own rates.
  const comparisonNumbers = review?.facts ? { ...customerNumbers(numbers, touched), payAnHour: null }
    : limitedSavings ? { ...numbers, payAnHour: null } : numbers;
  function setNumber(key: keyof EstimateNumbers, value: number | null) {
    writeDescribedJob({ draftId, payFromText: check.pay, kind: kindNow.current, numbers: { ...numbers, [key]: value },
      fromText: JSON.parse(wordsReading), touched: { ...touched, [key]: true }, atIso: new Date().toISOString() });
  }
  // Wait for draft recovery. A blank first paint must not erase the previous reading.
  // New explicit figures replace stale estimates. Keep manual corrections to unchanged
  // figures, including a cleared pace, and keep calculator edits separate from the submitted text.
  useEffect(() => {
    if (!interactive || !ready) return;
    const read = JSON.parse(wordsReading) as JobNumbers;
    const last = readDescribedJob();
    const stored = last?.draftId === draftId ? last : null;
    const previous = stored?.fromText ?? {};
    const nextTouched = { ...(stored?.touched ?? UNTOUCHED) };
    const nextNumbers = numbersWithExample(stored?.numbers, nextTouched, kind);
    if (stored?.kind === kind && readingKey(previous) === wordsReading && stored.payFromText === check.pay) {
      if (stored !== last) writeDescribedJob(stored);
      return;
    }
    // A correction for the same reviewed job must keep the manager's pace.
    // Clearing it would change the input revision and drop the review itself.
    const reviewedPace = review?.kind === kind && !kindByHand && stored?.draftId === draftId && nextTouched.perHour;
    if (stored?.kind && kind && stored.kind !== kind && read.perHour === undefined && !reviewedPace) {
      nextNumbers.perHour = null;
      nextTouched.perHour = false;
    }
    const correctedPay = review?.basis && nextTouched.payAnHour && nextNumbers.payAnHour !== stored?.payFromText;
    if (!correctedPay && stored?.payFromText !== check.pay && (check.pay !== undefined || nextNumbers.payAnHour === stored?.payFromText)) {
      nextNumbers.payAnHour = check.pay ?? exampleNumbersFor(kind).payAnHour;
      nextTouched.payAnHour = check.pay !== undefined;
    }
    for (const key of JOB_NUMBER_KEYS) {
      const value = read[key];
      if (previous[key] === value || (review?.basis && nextTouched[key] && nextNumbers[key] !== previous[key])) continue;
      if (value !== undefined) {
        nextNumbers[key] = value;
        nextTouched[key] = true;
      } else if (nextNumbers[key] === previous[key]) {
        nextNumbers[key] = exampleNumbersFor(kind)[key];
        nextTouched[key] = false;
      }
    }
    writeDescribedJob({ draftId, payFromText: check.pay, kind, numbers: nextNumbers, touched: nextTouched, fromText: read, atIso: new Date().toISOString() });
  }, [wordsReading, interactive, ready, kind, draftId, check.pay, review?.kind, review?.basis, kindByHand]);
  // The companies whose published offer takes the kind of job, and the one picked to ask to meet (one at a time).
  const listings = useJobOffers(kind, canPost);
  const summary = jobOfferSummary(listings.rows, assessment.state, check.maximum,
    assessment.limit?.exceeds ? undefined : assessment.targetPace, check.setupMaximum);
  const offers = review?.facts && checkOnly ? { ...listings, rows: summary.rows } : listings;
  const [picked, setPicked] = useState<PickedRow | null>(null);
  // A pick holds only while its company is among the rows shown for the kind.
  const pickedShown = picked && offers.rows.some(row => row.slug === picked.slug) ? picked : null;
  // A returning manager already reviewed this offer. Keep the editable task and
  // posting consent, and restore the comparison as soon as the work changes.
  const [showComparison, setShowComparison] = useState(false);
  const returning = Boolean(!showComparison && !pending && reviewed?.ask && pickedShown?.slug === reviewed.slug
    && kind === reviewed.kind && taskWordsNow.current.trim() === reviewed.task);
  const pickedCompanyNow = useRef<PickedRow | null>(null);
  pickedCompanyNow.current = pickedShown;
  const gap = !limitedSavings && offers.status === "ready" && !offers.rows.length && (!goal || goal === "cost") ? minimumGap(kind, numbers) : undefined;
  const suggestedCondition = gap && !check.maximum && !check.setupMaximum && !review?.facts ? { barrier: "minimum" as const } : assessment.suggested;
  const best = bestYear(companyFigures(offers.rows, comparisonNumbers));
  const needsProof = kind === "packing_kitting" && (choice === "Sealing and labeling" || /\b(?:kits|fragile|carton|check|slip|label|tape)\b/.test(steps));
  const emphasizeUpdates = !pickedShown && (!best || needsProof);
  const showPostChoice = checkOnly && !pending && !taskEmpty && !pickedShown;
  const canCheck = showPostChoice && ready && !reviewed && !taskError;
  const { status, refused, checking, exampleOnly, tabStarter, send, video: checkVideo, checkAgain, removeVideo: removeCheckVideo,
    forgetWaitingVideo } = useJobReview(ready, canCheck, allWords, revision, assessment.reviewTask, assessment.reviewDescription, applyReview, reviewWords);
  const [editingJob, setEditingJob] = useState(false);
  /** An untouched example checked here: its own picture and answer, with nothing sent, as from the home page. */
  const [exampleChecked, setExampleChecked] = useState(false);
  const fallback = status === "local" || status === "failed" || status === "timeout";
  const compact = canCheck && !editingJob && !checking && (!!review?.facts || fallback || (exampleOnly && (!!jobFromHandoff() || exampleChecked) && !fromLink));
  const shoes = review?.illustration === "shoe_sizes";
  // An untouched example's own result (owner, 2026-12-28): the example's job and answer, never an availability heading.
  const exampleResult = compact && exampleOnly && !review && !fallback;
  // A server switch launches Office intake. A failed live lookup must never
  // fall back to a setup that has since been withdrawn in Office.
  const newCheck = !canPost && compact && !exampleOnly && !!review?.facts && !fallback;
  const managedResult = newCheck && (review?.managedReview === true || outside(allWords, review));
  const publishedResult = newCheck && !managedResult;
  const sample = exampleResult ? sampleForExample(reviewWords) : undefined;
  const starter = exampleOnly && !fromLink && !review && !reviewed ? starterPreview(allWords, tabStarter) : undefined;
  const relevant = !fallback && !shoes && (!starter || starter.kind === kind) && (!review || (review.related === true && !review.uncertain && review.kind === kind));
  const report = relatedExample(relevant ? kind : null);
  // A category-only offer cannot establish a fit for inspection or other
  // specialized work. Keep broad offers available separately from the answer.
  const showListings = !compact || (!fallback && !review?.uncertain && kind !== "other");
  const broadOnly = compact && !relevant;
  const place = US_STATE_NAMES[assessment.state];
  const needsTask = compact && review?.uncertain && review.question && !review.facts?.steps.length;
  const hideEditor = compact || (checking && !editingJob);
  const offerCount = showListings && offers.status === "ready" ? offers.rows.length : 0;
  const offerLabel = offerCount === 1 ? "View offer" : "View offers";
  const hasOffers = !publishedResult && offerCount > 0 && !broadOnly;
  const directUpdates = compact && !needsTask && !hasOffers && !fallback && !!review?.facts &&
    (publishedResult || broadOnly || !showListings || offers.status === "ready");
  const match = !fallback && !review?.uncertain && review?.kind === kind && review?.match;
  const comparable = hasOffers && offers.rows.some(row => publishedRate(row.offer.terms));
  // Use the review immediately, before the calculator's local draft catches up.
  // Only deliberate edits and current facts, never placeholder inputs.
  const staff = overrides.people ?? check.figures.people;
  const hours = overrides.weekHours ?? check.figures.weekHours;
  const work = review?.focus?.trim();
  const sameJob = review?.kind === kind;
  const paceNeeded = assessment.targetPace ?? check.figures.perHour;
  const eligible = compact && !needsTask && !fallback && sameJob && !assessment.limit?.exceeds;
  const published = eligible && publishedResult && review ? publishedAssessment(allWords, review, paceNeeded) : null;
  const setup = eligible && canPost ? setupForJob(review, paceNeeded) : published?.match ?? null;
  const headline = publishedResult && review?.verdict === "likely" && !assessment.limit?.exceeds && !review.uncertain
    ? published?.gap ? "Not yet at your target" : !setup ? MATCH_HEADING : published?.required ? "Yes, a robot has done this." : "A similar task has been demonstrated"
    : sameJob ? jobHeadline(review, assessment.limit?.exceeds) : undefined;
  // The comparison is computed from the run that qualifies, never from
  // generated prose. Keep the original review (and any follow-up) intact.
  const resultSummary = publishedExplanation(published);
  const siteCity = review?.siteState === assessment.state ? review?.siteCity : undefined;
  const jobPlace = [siteCity, place].filter(Boolean).join(", ");
  const matchContext = [work && work[0].toUpperCase() + work.slice(1), jobPlace].filter(Boolean).join(" · ");
  const clarifyFirst = review?.verdict === "unclear" && !!review.question;

  // A check is asked for here and sent after the next render, with the words the page has then: once for each press.
  const [checkAsked, setCheckAsked] = useState<CheckSource | null>(null);
  useLayoutEffect(() => {
    if (!checkAsked) return;
    setCheckAsked(null);
    if (canCheck) send(checkAsked);
  }, [checkAsked]);
  function pressCheck() {
    const box = formRef.current?.querySelector<HTMLTextAreaElement>("#start-task");
    if (box) finishTyping(box);
    setCheckAsked(status === "failed" || status === "timeout" ? "retry" : "post");
  }
  // Apply a clarification to the original draft, then check it once.
  // The same length and privacy checks apply to answers and descriptions.
  function clarify(answerText: string) {
    const box = formRef.current?.querySelector<HTMLTextAreaElement>("#start-task");
    if (!box || !review?.question) return;
    const words = [box.value.trim(), review.question, answerText].join("\n");
    const length = composedLength(words.length, endsSentence(words), detailsNow.current, kindNow.current);
    if (length > JOB_DESCRIPTION_MAX_LENGTH) return jobDescriptionTooLong(length);
    box.value = words;
    setTaskLength(words.length, words);
    commitWords(box);
    choosePriority(priority);
    setAnswer(choice);
    setFromLink(false);
    setEditingJob(false);
    retainDraft();
    setCheckAsked("clarification");
  }

  // Only for this page's own press, held in memory: after a reload there is none, and the first draw is the built page.
  const waiting = !ready && !!homeCheck();
  // The heading names what the visitor is doing ("Check the job first", owner, 2026-12-16); the form's name and the tab's
  // title follow it.
  const heading = compact ? "Your results" : !canPost || (!pending && !taskEmpty && !pickedShown) ? "Check your job" : "Post a job";
  useEffect(() => onHeadingChange?.(heading), [heading, onHeadingChange]);
  const suggested = suggestion.current;
  const updateTask = updateFor(assessment, kind,
    !suggested ? "self" : suggested.words === privateWords && suggested.kind === kind ? "accepted" : "edited");
  const inlineTask = showPostChoice && reviewWords && ready ? updateTask : null;
  // An explicit shared example link still includes the source and its opt-in.
  // A visitor previewing a starter on the home page has made no such choice.
  const linkedExample = !canPost && fromLink && !compact && !checking && !editingJob && !review
    && !!inlineTask && isUntouchedExample(reviewWords ?? "");
  const source = ready && !pending && reviewWords ? updateTask.source : null;
  const guided = publishedResult && directUpdates && !!inlineTask && !!review;
  useEffect(() => {
    if (storageKey && source) rememberCheck(storageKey, draftId, { priority, answer: choice }, source,
      review && { task: privateWords, review });
  }, [storageKey, draftId, priority, review, privateWords, choice, source]);
  // An address we accept but that is likely mistyped (a Gmail name of an unusual length): said in the helper's place,
  // never blocking. Shown when the person leaves the field or presses the button.
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const hintFor = (value: string) => { const checked = checkEmail(value); return checked.ok && checked.hint ? EMAIL_HINT_SENTENCES[checked.hint] : null; };
  // Asked because it changes what we say next, not to route them into a
  // different funnel. Existing footage gets assessed for both purposes -- does
  // it explain the job, does it cover the scene -- and reused wherever it can be.
  // When it is ticked the video is attached right here, so the form is the
  // whole submission rather than a step before another upload page.
  // A video is added on the job page (owner, 2026-11-29: the video is optional): this form never takes one.
  const hasFootage = false;
  // The signed job link and server-bound source identity let a guest upload
  // immediately. Saving to an account remains available after the job exists.
  const [footage, setFootage] = useState<File | null>(null);
  const [footageError, setFootageError] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  async function retrySelectedVideo() {
    if (operationInFlight.current || state.status !== "done" || state.uploaded !== "failed"
      || !state.captureUrl || !footage) return;
    const token = captureTokenFromUrl(state.captureUrl);
    if (!token) return;
    operationInFlight.current = true;
    setRetryingVideo(true);
    try {
      const outcome = await uploadSelfCaptureVideo(token, footage, setUploadPercent);
      if (outcome.status !== "failed") setCaptureReceived(true);
      setState((current) => current.status === "done" ? {
        ...current, uploaded: outcome.status,
        uploadMessage: outcome.status === "done" ? null : outcome.message,
        processingRetryAvailable: outcome.status === "processing_pending" && outcome.processingRetryAvailable,
      } : current);
    } finally {
      operationInFlight.current = false;
      setRetryingVideo(false);
      setUploadPercent(null);
    }
  }
  // The video is only taken from a site we are cleared to receive it from.
  const footageWanted = hasFootage && region !== "non_us";
  const [claudeConsent, setClaudeConsent] = useState(false);
  const [solAgentsConsent, setSolAgentsConsent] = useState(false);
  // Owner direction 2026-11-29: a sentence, the place and an email post a job; a video is optional and added on the job
  // page. Pressing the button under the one line is the confirmation (owner, 2026-12-01).
  const formRef = useRef<HTMLFormElement>(null);
  function adoptRecovery(other: SiteCaptureRecovery, resetChanged = true) {
    const changed = recovery.current.requestId !== other.requestId
      || recovery.current.pending?.body !== other.pending?.body;
    // Another tab's job taken up in place of what this tab typed: that sentence was not sent (B-10). What was typed before
    // this browser's saved job was found is not another tab's: it waits for "Start a new job" (`takeUpSavedCopy`).
    const typedHere = String(formRef.current?.querySelector<HTMLTextAreaElement>("#start-task")?.value ?? "").trim();
    if (other.pending && typedHere && typedHere !== String(other.draft.task ?? "").trim() && !typedBeforeSavedJob.current) setUnsentHere(true);
    recovery.current = other;
    requestId.current = other.requestId; retryToken.current = other.retryToken;
    setMethod(other.draft.method === "upload" ? "upload" : "phone"); setRegion(restoredRegion(other.draft));
    setRegionManuallySet(other.draft.regionManuallySet); setRegionPlace(restoredPlace(other.draft));
    setPlaceParts(restoredPlaceParts(other.draft));
    setPending(other.pending);
    if (changed && resetChanged) {
      setClaudeConsent(false); setSolAgentsConsent(false);
      setTaskLength(String(other.draft.task ?? "").trim().length, String(other.draft.task ?? "")); setDraftDetails(other.draft);
      setFootage(null); suggestion.current = null; resetComparison(); setFromLink(false); setLinkOffer(null); setRestored(false); setResetVersion(value => value + 1);
    }
  }
  function setDraftDetails(draft: SiteCaptureDraft) {
    setDetails(cleanJobDetails(draft.details) ?? {});
    setMoreOpen(draftHasMore(draft));
    const key = jobExampleByKey(draft.example)?.key ?? null;
    exampleNow.current = key; setExample(key);
    setKind(isJobKind(draft.kind) ? draft.kind : jobKindFromWords(draft.task), draft.kindByHand === true);
  }
  /** The draft as the form holds it now (a place picked in this press given as `place`). */
  function draftFromForm(place?: ChosenPlace): SiteCaptureDraft {
    const data = new FormData(formRef.current ?? undefined);
    const field = (name: string) => String(data.get(name) ?? "");
    return {
      task: field("startTask"), location: place ? place.label : field("startLocation"), email: field("startEmail"),
      ...(field("startDate") ? { startDate: field("startDate") } : {}), ...(field("endDate") ? { endDate: field("endDate") } : {}),
      ...(cleanJobDetails(detailsNow.current) ? { details: cleanJobDetails(detailsNow.current)! } : {}),
      ...(exampleNow.current ? { example: exampleNow.current } : {}),
      ...(kindNow.current ? { kind: kindNow.current } : {}), ...(kindByHandNow.current ? { kindByHand: true } : {}),
      ...(recovery.current.draft.company !== undefined ? { company: recovery.current.draft.company } : {}),
      method, region: place ? (place.countryCode ? (place.countryCode === "US" ? "us" : "non_us") : "") : region,
      regionManuallySet: place ? false : regionManuallySet,
      ...((place ? (place.countryCode ? place.label : null) : regionManuallySet ? null : regionPlace) ? {
        regionFromPlace: place ? place.label : regionPlace! } : {}),
      ...((place ? siteLocationParts(place) : placeParts) ? { placeParts: place ? siteLocationParts(place)! : placeParts! } : {}),
    };
  }
  function retainDraft(place?: ChosenPlace) {
    // Nothing is kept before the account's saved copy is checked: taking it up keeps what was typed (`takeUpSavedCopy`).
    if (!interactive || !ready || recovery.current.pending || !formRef.current) return;
    const next: SiteCaptureRecovery = { ...recovery.current, savedAt: Date.now(), draft: draftFromForm(place) };
    // A sentence over the limit is kept as typed (stress test A-7, owner-approved): the limit's own line under the box
    // says what to do and nothing is sent until it is within it. Only a copy past the store's own bound is not saved, and
    // that is not a browser that cannot save: the last copy that fits stays, and nothing blames the browser.
    if (!siteCaptureRecoveryFits(next)) return;
    void retain(next, undefined, { autosave: true });
  }
  retainDraftNow.current = retainDraft;
  useEffect(() => { retainDraft(); }, [interactive, method, region, regionManuallySet, regionPlace, placeParts]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!storageKey || event.key !== storageKey || operationInFlight.current) return;
      const other = readSiteCaptureRecovery(storageKey);
      if (other && (other.pending || other.requestId !== requestId.current)) adoptRecovery(other);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);
  /** The old job's words leave this tab's history and address, so a reload cannot put them back. */
  function forgetOldJob() {
    const { bpJob, bpReview, bpSuggestion, bpExploring, bpVideo, ...rest } = window.history.state ?? {};
    const url = new URL(window.location.href);
    url.searchParams.delete("job");
    url.searchParams.delete("example");
    window.history.replaceState(rest, "", `${url.pathname}${url.search}${url.hash}`);
  }
  // A job this browser already saved stays one button away. Starting a different one replaces only this device's copy
  // of it: the saved job is not touched, and its private link still opens it. Nothing is shown until both stores hold
  // the fresh draft, and a failure part way puts the saved job's copy back, so "Return to saved job" still works.
  // "Start over" beside a draft written here earlier (`RESTORED_DRAFT_LINE`) is the same reset: its words leave both
  // stores, or, when they cannot, stay as they are and the line goes (it could no longer say where they are kept).
  async function startNewJob() {
    const overRestored = restored && !recovery.current.pending;
    if (operationInFlight.current || !(recovery.current.pending?.acknowledged || overRestored)) return;
    operationInFlight.current = true;
    setStartingNew(true);
    const fresh = newSiteCaptureRecovery();
    // What was typed here before this saved job was found (`takeUpSavedCopy`) starts the new job, never lost.
    const typed = typedBeforeSavedJob.current;
    // Else the words the home page handed over beside a saved job.
    const home = !typed && recovery.current.pending ? newHomeWords(recovery.current.draft) : null;
    const kindOfHome = home ? jobKindFromWords(home) : null;
    const draft = typed ?? (home ? { ...fresh.draft, task: home, ...(kindOfHome ? { kind: kindOfHome } : {}) } : null);
    if (draft && siteCaptureRecoveryFits({ ...fresh, draft })) fresh.draft = draft;
    try {
      const saved = await withSiteCaptureRecoveryLock(storageKey,
        () => active.current && replaceSiteCaptureRecoveryDurably(storageKey, recovery.current, fresh));
      if (!active.current) return;
      if (!saved) { setStorageAvailable(false); setRestored(false); return; }
      setStorageAvailable(true);
      typedBeforeSavedJob.current = null;
      setRestored(false);
      if (overRestored) refocus.current = "start-task";
      clearEmailLink();
      clearDescribedJob();
      setExploring(false);
      choosePriority(null);
      setAnswer("");
      measuredTyping.current = false;
      postStarted.current = false;
      recovery.current = fresh;
      requestId.current = fresh.requestId; retryToken.current = fresh.retryToken;
      const length = draftLength(fresh.draft);
      setPending(null); setState({ status: "idle" }); setEmailError(null); setEmailHint(null);
      setTaskError(length > JOB_DESCRIPTION_MAX_LENGTH ? jobDescriptionTooLong(length) : null); setTaskLength(fresh.draft.task.trim().length, fresh.draft.task);
      setDraftDetails(fresh.draft);
      setClaudeConsent(false); setSolAgentsConsent(false);
      setUnsentHere(false);
      setMethod("phone"); setRegion(restoredRegion(fresh.draft)); setRegionManuallySet(fresh.draft.regionManuallySet);
      setRegionPlace(restoredPlace(fresh.draft)); setPlaceParts(restoredPlaceParts(fresh.draft)); setPlaceError(null);
      setFootage(null); setFootageError(null); setCaptureReceived(false);
      setFromLink(false); setLinkOffer(null); setPicked(null);
      if (home) {
        // Its words are in the box now. The press stays for the check this page then runs; after a reload there is none.
        if (!homeCheck()) takeHomeCheck();
        window.history.replaceState({ ...window.history.state, bpExploring: true }, "");
        setExploring(true);
        setReviewWords(home);
      } else {
        // What was typed here starts the new job, and a video the home press brought goes with its first check. An empty
        // form takes nothing over.
        if (typed && homeCheck()) takeHomeCheck();
        else if (!typed) forgetWaitingVideo();
        forgetOldJob();
      }
      setResetVersion(value => value + 1);
    } catch {
      if (active.current) { setStorageAvailable(false); setRestored(false); }
    } finally {
      operationInFlight.current = false;
      if (active.current) setStartingNew(false);
    }
  }
  // Whether the phone handoff below is worth anything here. This form is
  // filled in from whatever device is at hand, including the phone that is
  // about to do the filming -- and a code pointing a phone at itself is not a
  // handoff, it is noise in front of the button that already works.
  const onAPhone = isLikelyPhone();

  async function submit(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (update || showPostChoice || !canPost) return;
    // Nothing is sent before the account's saved copy is taken up: a job saved before is only ever sent again as itself.
    if (!ready) return;
    // A saved submission the server has not acknowledged is resent byte for byte only under the statements the form
    // shows now. One recorded under other statements is not sent: the person reads the current ones and presses again.
    // A submission the server already acknowledged was accepted under the statements shown then: it goes to its saved
    // job exactly as before, never cleared or resent under this rule.
    if (recovery.current.pending && !recovery.current.pending.acknowledged && !pendingStatementsCurrent(recovery.current.pending.body)) {
      const stale = recovery.current.pending.body;
      await retain({ ...recovery.current, pending: null }, stale);
      setPending(null);
      setState({ status: "failed", message: STATEMENTS_CHANGED, reference: false });
      return;
    }
    const retained = recovery.current.pending;
    if (operationInFlight.current || state.status === "working" || loading
      || (!retained && claudeAuthoringRequested && !claudeConsent)
      || (!retained && solAgentsRequested && !solAgentsConsent)) return;
    beginPost();
    // Never guess a country: it comes only from a place the person picked (below).
    // The email is checked here with the server's own rule, so an address we cannot send to never creates a request.
    const typedEmail = !retained && !currentUser ? checkEmail(String(new FormData(formRef.current!).get("startEmail") ?? "")) : null;
    const emailRefusal = typedEmail && !typedEmail.ok ? typedEmail.reason : null;
    if (typedEmail) setEmailHint(typedEmail.ok && typedEmail.hint ? EMAIL_HINT_SENTENCES[typedEmail.hint] : null);
    // The form does every check itself (`noValidate`: no browser bubble), each said under its own field, and focus
    // goes to the first field to fix, in page order: the sentence, the place, the email.
    const videoMissing = false;
    const typedWords = String(new FormData(formRef.current!).get("startTask") ?? "").trim();
    // What is sent is the box's words with each filled detail joined to them (owner, 2026-12-07); the limit counts all of it.
    const typedTask = composeJobDescription(typedWords, detailsNow.current, kindNow.current);
    // A sentence with no letter in it ("...!!!???", emoji only) says nothing: asked for like an empty one (A-13).
    const taskMissing = !retained && !jobDescriptionHasWords(withoutPay(typedWords));
    // Over the one limit (`JOB_DESCRIPTION_MAX_LENGTH`): said under the box, never cut off.
    const taskTooLong = !retained && typedTask.length > JOB_DESCRIPTION_MAX_LENGTH;
    // The place is required (docs/decisions/owner-decisions.md: "a description, ... the place, an email"; owner, 2026-11-30, S-7).
    const typedPlace = String(new FormData(formRef.current!).get("startLocation") ?? "").trim();
    const placeMissing = !retained && !typedPlace;
    // The job's dates, optional: only an end before the start is refused (`parseJobDates`), said under the end date.
    const typedDates = new FormData(formRef.current!);
    const datesBad = !retained && !parseJobDates({ start: String(typedDates.get("startDate") ?? ""), end: String(typedDates.get("endDate") ?? "") }).ok;
    // Its country comes from a place the person picked, a suggestion or "Use my location" (owner, 2026-12-01), or from an
    // older form's country select while the address is unedited. Typed text not picked is asked about once more. A typed
    // US address (`typedUsAddress`) is taken as typed, sent with the country, the state and, in a full address, the city,
    // source "typed" (overriding the rule of 2026-12-01 for these cases alone): when no provider could answer for it, one
    // that ends with a ZIP code in a state (owner, 2026-12-02); with suggestions for it, one with a state typed beside a
    // ZIP code that agrees, when at least one suggestion is known to be in the US (unknown is not US) and the text did not
    // change while it was looked up (owner, 2026-12-09). A typed address that names another country is never taken. Anything else typed with
    // suggestions is chosen from the list ("Perth, WA" and "12 Main St 78701" still are).
    const pickedHere = Boolean(regionPlace) && regionPlace!.trim() === typedPlace;
    const chosenByHand = regionManuallySet && Boolean(region);
    let settled: SettledPlace | null = null;
    if (!retained && typedPlace && !pickedHere && !chosenByHand) {
      operationInFlight.current = true;
      setCheckingPlace(true);
      try { settled = await locationField.current?.settle() ?? { kind: "unanswered" }; }
      catch { settled = { kind: "unanswered" }; }
      finally { operationInFlight.current = false; if (active.current) setCheckingPlace(false); }
      if (!active.current) return;
    }
    const typedUs = settled?.kind === "unanswered" ? typedUsAddress(typedPlace)
      : settled?.kind === "choose" && !settled.changed && settled.countries?.includes("US")
        ? typedUsAddress(typedPlace, { stateWithZip: true }) : null;
    const placeToChoose = settled?.kind === "choose" && !typedUs;
    const placeNotFound = settled?.kind === "unanswered" && !typedUs;
    if (!retained && (emailRefusal || videoMissing || taskMissing || taskTooLong || placeMissing || placeToChoose || placeNotFound || datesBad)) {
      setEmailError(emailRefusal ? EMAIL_REFUSAL_SENTENCES[emailRefusal] : null);
      setTaskError(taskMissing ? TASK_MISSING : taskTooLong ? jobDescriptionTooLong(typedTask.length) : null);
      setPlaceError(placeMissing ? SITE_PLACE_REQUIRED : placeToChoose ? PLACE_CHOOSE_FROM_LIST : placeNotFound ? PLACE_NOT_FOUND : null);
      setDatesError(datesBad ? JOB_DATES_INVALID : null);
      if (datesBad) setMoreOpen(true);
      if (state.status === "failed") setState({ status: "idle" });
      window.setTimeout(() => {
        if (datesBad && !(emailRefusal || taskMissing || taskTooLong || placeMissing || placeToChoose || placeNotFound)) {
          document.querySelector<HTMLElement>("#start-dates-end")?.focus();
        } else if (taskMissing || taskTooLong) document.querySelector<HTMLElement>("#start-task")?.focus();
        else if (placeMissing || placeNotFound) document.querySelector<HTMLElement>("#start-location")?.focus();
        else if (placeToChoose) locationField.current?.showSuggestions();
        else document.querySelector<HTMLElement>("#start-email")?.focus();
      }, 0);
      return;
    }
    // The country and parts this press sends: a place settled just now gives its own, and a typed US address its own
    // (above); else the form's, whose parts go only with the place they came from.
    const pickedNow = settled?.kind === "picked" ? settled.place : null;
    const sendRegion: CaptureRegion | "" = pickedNow ? regionOfPlace(pickedNow) : typedUs ? "us" : settled ? "" : region;
    const sendParts = pickedNow?.countryCode ? siteLocationParts(pickedNow) : typedUs ?? (settled ? null : pickedHere ? placeParts : null);
    // A pick settled only now can change the line under the button (a site outside the United States saves under its own
    // line): the form shows it, and the person reads it and presses again.
    if (!retained && (sendRegion === "non_us") !== (region === "non_us")) return;
    setEmailError(null);
    setTaskError(null);
    setPlaceError(null);
    setDatesError(null);
    // Posting the job in the box deals with the home page's press.
    if (!retained) takeHomeCheck();
    // A job saved before the sentence was asked here (a retained submission) is sent as it was: the server still
    // accepts a job with no sentence and its page asks for one.
    if (!retained && footageWanted && !footage) return;

    const data = new FormData(formRef.current!);
    // A typed US address sends the country "us": the saved submission's draft carries it too, as the draft store requires,
    // with no place label, so a reload never reads the country back from the typed text.
    const operationRecovery: SiteCaptureRecovery = typedUs && !retained
      ? { ...recovery.current, draft: { ...recovery.current.draft, region: "us", regionManuallySet: false } }
      : recovery.current;
    const publicTask = withoutPay(typedTask);
    // Pending retries must describe exactly the same job as the frozen body.
    // Never alter the browser's original draft or a previously submitted body.
    const submission = !retained && typedTask !== publicTask
      ? { ...operationRecovery, draft: { ...operationRecovery.draft, task: publicTask, details: undefined } }
      : operationRecovery;
    let savedAnswers = retained ? JSON.parse(retained.body) as Record<string, unknown> : null;
    const savedFields: Record<string, string> = { startTask: "taskStatement", startLocation: "siteLocation", startEmail: "email" };
    const read = (key: string) => key === "startTask" && !savedAnswers ? publicTask
      : String(savedAnswers ? savedAnswers[savedFields[key]] ?? "" : data.get(key) ?? "").trim();
    let email = currentUser?.email || read("startEmail");
    const location = read("startLocation");
    operationInFlight.current = true;
    setState({ status: "working" });

    try {
      const owner = currentUser;
      const headers = await withAppCheckHeader(await withFirebaseAuthHeaders(owner, await withCsrfHeader({ "Content-Type": "application/json" })));
      // The line under the button, which pressing agrees to, and the job's confirmation it records (both its version).
      const lineVersion = startDescriptionVersion(shownLineRegion(sendRegion));
      const confirmedUnder = taskConfirmationVersionFor(lineVersion);
      let body = retained?.body ?? JSON.stringify({
          requestId: operationRecovery.requestId,
          retryToken: operationRecovery.retryToken,
          // No name field: emails open without one.
          firstName: "",
          lastName: "",
          email: email.toLowerCase(),
          roleTitle: "Site operator",
          buyerType: "site_operator",
          // No account: the capture link is the credential. Terms and Privacy
          // are accepted by starting, next to the button; the server records the
          // versions sent below when they still count as current, and refuses others.
          accountSignup: false,
          acceptedTerms: true,
          // The versions this form shows beside its line; the server records exactly these.
          termsVersion: TERMS_VERSION,
          privacyVersion: PRIVACY_VERSION,
          requestedLanes: [],
          // The place, as before: with no name of the site's own, the server reads a site name equal to its place as no name
          // (`introductionStatementVersionFor`), so the sentence beside Accept and what a company is given stay as agreed.
          // Its words are not removed alone from what companies read (`siteIdentity.ts`, owner, 2026-12-01: street address).
          siteName: location,
          siteLocation: location,
          // The picked place's city, state and country from the provider's own parts; from typed text only for a typed US
          // address no provider could answer for (source "typed", read again by the server, `typedPlaceMetadata`).
          ...(sendParts ? { siteLocationMetadata: sendParts } : {}),
          taskStatement: read("startTask"),
          taskDescription: read("startTask"),
          // Pressing the button under the one line posts the site's own words as the job, and is the brief's
          // confirmation (owner, 2026-12-01: the confirmation has no line of its own), recorded under that line's
          // version, the same as the description authority below (`taskConfirmationVersionFor`). No description, no
          // confirmation: the brief is drafted and the site confirms it later.
          ...(read("startTask") && confirmedUnder ? { taskConfirmation: { granted: true, statementVersion: confirmedUnder } } : {}),
          // The job's optional dates (owner, 2026-12-08): YYYY-MM-DD each, the end not before the start, checked above.
          ...(String(data.get("startDate") ?? "") || String(data.get("endDate") ?? "") ? { jobDates: {
            ...(String(data.get("startDate") ?? "") ? { start: String(data.get("startDate")) } : {}),
            ...(String(data.get("endDate") ?? "") ? { end: String(data.get("endDate")) } : {}) } } : {}),
          // The estimate's numbers the site changed (owner, 2026-12-16): people, hours a week and times an hour, each only
          // when touched and well formed; never the pay, which stays in this browser. Left out when none was touched.
          ...(Object.keys(touchedJobNumbers()).length ? { jobNumbers: touchedJobNumbers() } : {}),
          // No kind of robot and no success rule (first-yes design, 3 and 11): a new job takes any robot; both are set after
          // posting, on the job page.
          // Sharing is the service (2026-11-12): no share box. The job is shared with approved deployment companies
          // because description authority v7, the line under the button, says so; the server writes the listing record.
          siteTaskGates: {},
          siteTaskSpec: {},
          // The site films its own job: the only capture path (owner, 2026-11-11).
          captureMode: "self_capture",
          // "" when no provider could give the country: stored as none (null), and such a job is saved, never listed.
          captureRegion: sendRegion,
          hasExistingFootage: footageWanted,
          // This flag records that filming permission has not been granted
          // yet. Preparing a capture link does not start an assessment.
          descriptionOnly: !footageWanted,
          // Granted by starting: each statement is quoted verbatim next to the
          // button, like the Terms, and recorded with its version.
          // Granted by starting, under the one line the site reads under the button
          // (SITE_START_CONSENT_*); the full statements are one tap away, word for word.
          // A site in the United States posts under v7; a site outside it saves under v9 (`startDescriptionVersion`).
          descriptionAuthority: {
            granted: true,
            // The version of the line shown under the button (`shownLineRegion`).
            statementVersion: lineVersion,
          },
          consentAttestation: footageWanted ? {
            granted: true,
            statementVersion: START_FORM_SHORT_CONSENT ? RECORDING_RIGHTS_STATEMENT_V6_VERSION : RECORDING_RIGHTS_STATEMENT_VERSION,
          } : null,
          ...(DEVELOPMENT_AUTHORING_ENTRY && claudeAuthoringRequested ? { claudeAuthoringConsent: {
            granted: claudeConsent,
            statementVersion: "2026-09-24.v1",
          } } : {}),
          ...(DEVELOPMENT_AUTHORING_ENTRY && solAgentsRequested ? { solAgentsApiConsent: {
            granted: solAgentsConsent,
            statementVersion: "2026-09-24.v1",
          } } : {}),
          // Bot bait: hidden from people; a filled value is a bot and the
          // server answers it with a fake success.
          honeypot: read("honeypot") || undefined,
          context: {
            sourcePageUrl: typeof window === "undefined" ? null : window.location.origin + window.location.pathname,
            // Where the site arrived from, kept in this tab since it arrived (`arrivalSource.ts`); both endpoints keep it.
            // None is left out of the body (undefined is not sent).
            arrivalSource: currentArrivalSource() ?? undefined,
          },
      });
      if (!active.current) return;
      // Unknown type (the lookup is still in flight or failed) still tries the
      // workspace first; a refusal falls back with the same answers intact.
      let savedToWorkspace = retained ? retained.endpoint === "/api/workspace/capture-start"
        : siteWorkspace || (Boolean(currentUser) && workspaceType !== null && workspaceType !== "robot_team");
      let endpoint: "/api/workspace/capture-start" | "/api/inbound-request" = savedToWorkspace ? "/api/workspace/capture-start" : "/api/inbound-request";
      let frozen;
      try {
        frozen = await freezeSiteCaptureRecovery(storageKey, {...submission, pending:{body,endpoint,acknowledged:false}}, () => active.current);
      } catch (error) {
        setStorageAvailable(false);
        // A storage or durability error's own text is never shown: the site gets one plain sentence it can act on.
        // Only a draft changed in another tab keeps its own words, which say what to do.
        setState({status:"failed",message: error instanceof Error && DRAFT_CHANGED_IN_ANOTHER_TAB.test(error.message) ? error.message
          : "This browser can't save your job before sending it, so nothing was sent. Try another browser, or email hello@tryblueprint.io."});
        return;
      }
      if (!active.current) return;
      const recoveredSubmission = Boolean(retained) || frozen.adopted;
      if (!recoveredSubmission) typedBeforeSending.current = { requestId: frozen.value.requestId, draft: operationRecovery.draft };
      adoptRecovery(frozen.value, frozen.adopted);
      body = frozen.value.pending!.body; endpoint = frozen.value.pending!.endpoint;
      savedAnswers = JSON.parse(body); email = String(savedAnswers!.email ?? "");
      savedToWorkspace = endpoint === "/api/workspace/capture-start";
      const submissionRegion = frozen.value.draft.region;
      const submissionFootageWanted = frozen.value.draft.method === "upload" && submissionRegion !== "non_us";
      const post = (url: string) => fetch(url, { method: "POST", credentials: "include", headers: { ...headers, ...measurementHeaders(url === "/api/inbound-request" ? "conversion" : undefined) }, body });
      let response = await post(endpoint);
      if (!active.current) return;
      if (savedToWorkspace && response.status === 403) {
        savedToWorkspace = false;
        const fallbackSaved = await retain({ ...frozen.value, pending: { body, endpoint: "/api/inbound-request", acknowledged: false } });
        if (!fallbackSaved) {setState({status:"failed",message:"This draft changed in another tab. Reload and review the current draft before starting."});return;}
        setPending(recovery.current.pending);
        response = await post("/api/inbound-request");
        if (!active.current) return;
      }

      const result = (await response.json().catch(() => ({}))) as {
        captureUrl?: string | null;
        claimUrl?: string | null;
        message?: string;
        error?: string;
        field?: unknown;
        code?: unknown;
      };

      if (!active.current) return;
      if (!response.ok) {
        // Definitive validation refusal can be corrected. Uncertain 5xx/429
        // responses retain the original identity and exact accepted authority.
        // A daily intake limit (a 429 whose code ends in `_daily_limit`, `betaAbuseCaps.ts`) is definitive too: the
        // server made nothing, so the form is not held as "may already be saved" (stress test 2026-11-29, lane B).
        const dailyLimit = response.status === 429 && typeof result.code === "string" && /_daily_limit$/.test(result.code);
        if ([400, 401, 403, 422].includes(response.status) || dailyLimit) {
          // The frozen copy leaves pay out and joins the answers in: the draft goes back to what the site typed.
          const kept = typedBeforeSending.current;
          const typed = kept && kept.requestId === frozen.value.requestId ? kept.draft : frozen.value.draft;
          await retain({ ...frozen.value, draft: typed, pending: null }, body); setPending(recovery.current.pending);
        }
        // 409: the server already holds this job (started from another page or signed in elsewhere) and emailed its
        // private link. The saved submission is treated as the saved job, so "Start a new job" is offered and the
        // server's sentence points to the link, instead of asking to recover it again.
        if (response.status === 409 && recovery.current.pending && !recovery.current.pending.acknowledged) {
          await retain({ ...frozen.value, pending: { ...recovery.current.pending, acknowledged: true } }); setPending(recovery.current.pending);
        }
        // An email the server cannot send to: the sentence goes under the email field, which takes focus. The site
        // fixes it there, so no job reference is shown.
        if (result.field === "email" && isEmailRefusal(result.code) && !currentUser && [400, 422].includes(response.status)) {
          setEmailError(EMAIL_REFUSAL_SENTENCES[result.code]);
          setState({ status: "idle" });
          window.setTimeout(() => document.querySelector<HTMLElement>("#start-email")?.focus(), 0);
          return;
        }
        // A job with no place, refused by the server (S-7): said under the place, which takes focus.
        if (result.field === "siteLocation" && result.code === "site_location_required" && response.status === 400) {
          setPlaceError(SITE_PLACE_REQUIRED);
          setState({ status: "idle" });
          window.setTimeout(() => document.querySelector<HTMLElement>("#start-location")?.focus(), 0);
          return;
        }
        const said = (typeof result.message === "string" && result.message.trim() ? result.message.slice(0, 1000) : null)
          || (typeof result.error === "string" && result.error.trim() ? result.error.slice(0, 1000) : null);
        setState({
          status: "failed",
          // A daily limit saved nothing, so it says so plainly before the server's own words (finding B-09, owner
          // 2026-11-29); the form keeps what the site typed (above).
          message: dailyLimit ? `${JOB_NOT_SAVED} ${said ?? "Please try again tomorrow, or email hello@tryblueprint.io."}`
            : said || "We could not save that. Please try again, or email hello@tryblueprint.io.",
        });
        // A failure that keeps the saved submission disables the form under the keyboard: focus goes to the one thing
        // left to press, "Recover saved job" (or "Return to saved job"), not to the page's body.
        if (recovery.current.pending) window.setTimeout(() => document.querySelector<HTMLElement>("#start-saved-job button")?.focus(), 0);
        return;
      }

      measureResponse(response);
      const acknowledgementSaved = await retain({ ...frozen.value, pending: { ...recovery.current.pending!, acknowledged: true } });
      if (!active.current) return;
      if (!acknowledgementSaved) {
        setState({status: "failed", message: "Your job may already be saved. Open the private link we emailed you to check before you send the video."});
        return;
      }
      setPending(recovery.current.pending);
      // This browser keeps the address for the next job it posts (owner, 2026-12-07).
      rememberJobEmail(email);
      // The screening form lower on the page shares this storage: nobody
      // types their identity twice on one page.
      try {
        window.sessionStorage.setItem(
          CONTACT_IDENTITY_STORAGE_KEY,
          JSON.stringify({
            name: "",
            email,
          }),
        );
      } catch {
        // Storage can be full or blocked; the forms still work untied.
      }

      const captureUrl = typeof result.captureUrl === "string" ? result.captureUrl : null;
      const regionApproved = isApprovedCaptureRegion(submissionRegion);

      // The job is saved; now the video, through the same token route the
      // capture page uses. A failure here never loses the submission: the
      // success screen offers the link to send it again.
      let uploaded: "none" | VideoUploadResult["status"] = "none";
      let uploadMessage: string | null = null;
      let processingRetryAvailable = false;
      const captureToken = captureUrl ? captureTokenFromUrl(captureUrl) : null;
      // Both guest and account jobs already have a stable server-bound owner.
      if (!recoveredSubmission && submissionFootageWanted && footage && regionApproved && captureToken) {
        setUploadPercent(0);
        const outcome = await uploadSelfCaptureVideo(captureToken, footage, setUploadPercent);
        uploaded = outcome.status;
        uploadMessage = outcome.status === "done" ? null : outcome.message;
        processingRetryAvailable = outcome.status === "processing_pending" && outcome.processingRetryAvailable;
        if (outcome.status !== "failed") setCaptureReceived(true);
      }

      if (!active.current) return;
      if (recoveredSubmission && submissionFootageWanted) {
        uploaded = "failed";
        uploadMessage = "Check the saved video's status on your job page. If it was interrupted, select your original video there.";
      }
      setState({
        status: "done",
        workspaceUrl: savedToWorkspace ? "/app" : null,
        linkOnlyNote: currentUser && !savedToWorkspace
          ? `This account isn't set up for sites, so we saved this job to the private link we emailed to ${email}. You can save it to a site account from that link.`
          : null,
        captureUrl,
        claimUrl: typeof result.claimUrl === "string" && /^\/claim\/[A-Za-z0-9_.-]+$/.test(result.claimUrl) ? result.claimUrl : null,
        selfRecording: true,
        email,
        regionApproved,
        hasFootage: submissionFootageWanted,
        uploaded,
        uploadMessage,
        processingRetryAvailable,
      });
      // The company picked to ask to meet goes with this browser to the job page, which asks once the job is listed
      // (owner, 2026-12-16; `PickedCompanyBanner`). It lives in this tab's session storage only.
      const pickedCompany = pickedCompanyNow.current;
      if (pickedCompany && regionApproved && !recoveredSubmission) {
        // With the version of the sentence shown beside the button (`data-meet-line` below): the job page asks for the site
        // only under that same version, so the request records the sentence the person saw.
        writePickedCompany({ slug: pickedCompany.slug, name: pickedCompany.name, requestId: operationRecovery.requestId,
          statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
      }
      // A recovered job with a new one waiting beside it stays here, where "Start a new job" is.
      if (retained && !retained.acknowledged && newHomeWords(frozen.value.draft)) {
        setState({ status: "idle" });
        return;
      }
      // Posted (owner, 2026-11-29): the job page opens at once, on its few quick questions the first time.
      if (regionApproved && !submissionFootageWanted && captureUrl) {
        try {
          const nextPage = new URL(postedJobPageUrl(captureUrl, !recoveredSubmission), window.location.origin);
          if (nextPage.origin === window.location.origin && /^\/capture-upload\/[A-Za-z0-9_.-]+$/.test(nextPage.pathname)) {
            window.location.assign(nextPage.href);
          }
        } catch { /* The saved-job screen remains available if navigation fails. */ }
      }
      if (recoveredSubmission && captureUrl) void refreshReceivedVideo(captureUrl);
    } catch {
      if (!active.current) return;
      setState({
        status: "failed",
        message: "We could not reach Fullshift. Please try again shortly.",
      });
      if (recovery.current.pending) window.setTimeout(() => document.querySelector<HTMLElement>("#start-saved-job button")?.focus(), 0);
    } finally {
      operationInFlight.current = false;
      setUploadPercent(null);
    }
  }

  const savedLinks = (done: Extract<State, { status: "done" }>) => <>
    {unsentHere && <p role="status" className="bare-helper">{DRAFT_NOT_SENT_HERE}</p>}
    {done.workspaceUrl && <p className="bare-helper"><a href={done.workspaceUrl}>Saved to your account</a></p>}
    {done.linkOnlyNote && <p className="bare-helper">{done.linkOnlyNote}</p>}
    <BareLinks links={!done.workspaceUrl && done.claimUrl ? [{ key: "account", label: "Save to my account", href: done.claimUrl }] : []} />
  </>;
  const keepLink = (to: string) => `We also emailed this private link to ${to}. Please don't forward it.`;

  if (state.status === "done") {
    const done = state;
    // Bench `saved` (2026-12-11): the heading and why companies cannot see the job beside the assembly drawing. Bench's
    // "Review address" is left out: a saved job's address is not changed from here.
    if (!done.regionApproved) return (
      <BareScreen className="dj-saved">
        <section className="dj-jobsintro" aria-live="polite">
          <div className="dj-jobsintro-text">
            <h1>Your job is saved.</h1>
            <p className="dj-lead">{captureRegionHeldNotice}</p>
            {savedLinks(done)}
          </div>
          <div className="dj-diagram"><AssemblyPlate /></div>
        </section>
      </BareScreen>
    );
    if (done.selfRecording && done.captureUrl && captureReceived) return (
      <BareScreen>
        <div aria-live="polite" className="ms-intake-confirmation">
          <BareGroup><BareLabel>Sent</BareLabel><h1>We have your video.</h1></BareGroup>
          <BareGroup>
            <BareTicks label="Done" items={[
              { key: "job", state: "yes", text: "Job saved" },
              { key: "video", state: "yes", text: done.uploaded === "processing_pending" ? "Video saved" : "Video received" },
            ]} />
            {done.uploaded === "processing_pending"
              ? <p>We'll continue from your saved video and update your job. You can leave this page.</p>
              : <p>Next, we watch your video. Your job page shows what we find.</p>}
            {done.uploaded !== "done" && done.uploaded !== "processing_pending" && done.uploadMessage && <p className="bare-helper">{done.uploadMessage}</p>}
            {done.uploaded === "processing_pending" && (done.uploadMessage || done.processingRetryAvailable) && (
              <details aria-label="Processing status">
                <summary className="bare-inline-link">Processing status</summary>
                {done.uploadMessage && <p className="bare-helper">{done.uploadMessage}</p>}
                {done.processingRetryAvailable && <button type="button" className="bare-inline-link" disabled={retryingProcessing} onClick={() => void retryProcessing()}>
                  {retryingProcessing ? "Starting…" : "Start processing again"}
                </button>}
              </details>
            )}
            {done.uploaded === "done" && <CaptureLiveStatus compact captureUrl={done.captureUrl} />}
          </BareGroup>
          <BareGroup>
            <BareButton href={done.captureUrl} helper={keepLink(done.email)}>Open my job</BareButton>
          </BareGroup>
          {savedLinks(done)}
        </div>
      </BareScreen>
    );
    if (done.selfRecording && done.captureUrl) {
      const uploaderUrl = `${done.captureUrl}${done.captureUrl.includes("?") ? "&" : "?"}video=existing`;
      return (
        <BareScreen>
          <div aria-live="polite" className="ms-intake-confirmation">
            {done.uploaded === "failed" ? <>
              <BareGroup><BareLabel>Saved</BareLabel><h1>Your job is saved. Check your video upload.</h1></BareGroup>
              <BareGroup>
                {/* A video over the limit never left the browser, or the server refused it whole: no status to check, and the
                    same file cannot be sent again, so the way on is a smaller video on the job page. */}
                <BareNotice role="alert">{done.uploadMessage === VIDEO_TOO_LARGE ? VIDEO_TOO_LARGE
                  : `${done.uploadMessage ?? "We could not confirm the video upload."} Keep your original video and open your job page to check its status.`}</BareNotice>
              </BareGroup>
              <BareGroup>
                {footage && done.uploadMessage !== VIDEO_TOO_LARGE
                  ? <BareButton onClick={() => void retrySelectedVideo()} disabled={retryingVideo} helper={keepLink(done.email)}>
                    {retryingVideo ? uploadPercent === null ? "Checking selected video…" : `Uploading video… ${uploadPercent}%` : "Try the selected video again"}
                  </BareButton>
                  : <BareButton href={uploaderUrl} helper={keepLink(done.email)}>Upload the video</BareButton>}
              </BareGroup>
              {footage && done.uploadMessage !== VIDEO_TOO_LARGE && <BareLinks links={[{ key: "uploader", label: "Upload the video", href: uploaderUrl }]} />}
            </> : done.hasFootage ? <>
              <BareGroup><BareLabel>Saved</BareLabel><h1>Send us your video.</h1></BareGroup>
              <BareGroup>
                <p>Upload your video on your job page.</p>
              </BareGroup>
              <BareGroup>
                <BareButton href={uploaderUrl} helper={keepLink(done.email)}>Upload the video</BareButton>
              </BareGroup>
              {!onAPhone && <details className="bare-group">
                <summary className="bare-inline-link">Video on another device?</summary>
                <p className="bare-helper">Scan this code with that device to open this job there.</p>
                <CaptureHandoffQr url={uploaderUrl} label="Open this job on another device" />
              </details>}
            </> : <>
              {/* Posted (owner, 2026-11-29): the job page opens by itself; this is what shows if it does not. */}
              <StartProgress step={1} />
              <BareGroup><BareLabel>Saved</BareLabel><h1>Your job is saved.</h1></BareGroup>
              <BareGroup>
                <BareButton href={postedJobPageUrl(done.captureUrl, true)} helper={keepLink(done.email)}>Open my job</BareButton>
              </BareGroup>
            </>}
            {/* The laptop, watching the phone through the server's own status rather than guessing. Renders nothing
                until there is something real to say, and never blocks the capture happening elsewhere. */}
            <CaptureLiveStatus compact captureUrl={done.captureUrl} onCaptureReceived={() => void refreshReceivedVideo(done.captureUrl!)} />
            {savedLinks(done)}
          </div>
        </BareScreen>
      );
    }
    return (
      <BareScreen>
        <div aria-live="polite">
          <BareGroup><BareLabel>Saved</BareLabel><h1>Your job is saved.</h1></BareGroup>
          {/* The job link email ("Your Fullshift job link"): a job is posted from its description, a video optional. */}
          <BareGroup><p>We'll email your private job link to {done.email}.</p></BareGroup>
          {savedLinks(done)}
        </div>
      </BareScreen>
    );
  }

  // A video is added on the job page (owner, 2026-11-29). A site in the United States posts its job here, under v7; a
  // site outside it saves its job, under v9, whose line names its press, "Save my job" (owner, 2026-11-30).
  const consentLine = region === "non_us" ? SITE_START_CONSENT_SAVED_V9 : SITE_START_CONSENT_DESCRIBED_V11;
  const submitLabel = region === "non_us" ? "Save my job" : "Post my job";
  // owner, 2026-12-16 (the approved mockup): with a company picked, the press posts and asks to meet it.
  const shownSubmitLabel = pickedShown && region !== "non_us" ? "Post my job and ask to meet" : submitLabel;
  const busyLabel = "Posting…";

  /** "Check my own job": the example leaves the box and the page, and the visitor's outreach link stays theirs. */
  function checkOwnJob() {
    setExampleChecked(false);
    // The empty editor is shorter than the example's page: from the bottom, focus alone leaves the box's label above the screen.
    window.scrollTo(0, 0);
    editSuggestion(true, true);
  }
  const relatedDemo = !setup && compact && !needsTask && !fallback && review && review.kind === kind && !(report.current && report.example && report.example.video) &&
    <RelatedDemo review={review} />;
  const goals = compact && !needsTask && <JobGoals review={review} limit={assessment.limit} goal={goal} check={check} pace={numbers.perHour} target={assessment.targetPace} />;
  const panel = canCheck && !exampleOnly && !(editingJob && review) && <JobAdvicePanel key={revision} resultSummary={resultSummary} video={checkVideo} onRemoveVideo={removeCheckVideo} checkAgain={checkAgain} check={check} refused={refused} clarify={directUpdates && !clarifyFirst ? undefined : clarify} status={status} run={() => { setEditingJob(false); pressCheck(); }}
    advice={review} kind={kind} onKind={next => { setKind(next, true); retainDraft(); }} />;
  const stakes = review?.facts && !fallback ? [jobStakes({ people: touched.people ? numbers.people : null, weekHours: touched.weekHours ? numbers.weekHours : null,
              pay: touched.payAnHour ? numbers.payAnHour : null, dailyHours: check.dailyHours, costGoal: goal === "cost", gainGoal: goal === "output" || goal === "quality", after: review.basis?.after, 
              payroll: limitedSavings ? assessment.partialSavings ? "partial" : "unchanged" : "unknown" }),
              // The heading already says this under a related report.
              !supportedHeading(kind, relevant, !kindByHand && review.uncertain) && !assessment.limit && review.target ? paceMeaning(assessment.targetPace, assessment.outputUnit) : null].filter(Boolean).join(" ") : null;
  const estimate = <EstimateSection outputUnit={assessment.outputUnit}
    reviewedGoal={review?.facts || (compact && fallback) ? goal : undefined}
    limitedHours={limitedSavings ? assessment.partialSavings ? "Some of the shift" : "None" : undefined}
    serviceLimit={check.maximum}
    setupMaximum={check.setupMaximum} capacity={assessment.comparison} disabled={!ready} kind={kind}
    numbers={numbers} touched={touched} onNumber={setNumber} best={showListings && !broadOnly ? best : null} />;
  const companies = (
        <CompaniesSection kind={kind} offers={offers} numbers={comparisonNumbers} picked={pickedShown} onPick={canPost ? choice => { setUpdate(false); setPicked(choice); } : undefined}
          needsProof={needsProof} target={assessment.targetPace} noHiring={check.noHiring}
          updates={!showPostChoice && !pending && !taskEmpty && !update && <div className={emphasizeUpdates ? "dj-invite" : ""}>
            {emphasizeUpdates && <div><strong>Want to know when a robot can do this job?</strong>
              <p>Just your email.{POSTING_OPEN && " Nothing gets posted."}</p></div>}
            <button type="button" id="request-updates" data-measure-target="email_updates" className={emphasizeUpdates ? "dj-chip dj-chip-solid" : "dj-skip"} onClick={reviewTask}
              disabled={!ready || checkingPlace || state.status === "working"}>Email me when there’s a match</button>
          </div>} />
  );
  const comparison = <>{estimate}{companies}</>;
  const offerView = hasOffers && <details className="dj-offer-view">
    <summary className={exampleResult ? "dj-result-secondary" : "dj-result-button"}>{offerLabel}<LineIcon name="next" /></summary>
    {companies}
  </details>;
  const evidence = <TaskEvidence compact={compact} kind={kind} steps={steps} bottleneck={choice || review?.facts?.bottlenecks.join(", ") || check.bottleneck} pace={goal === "output" && check.required ? check.required : numbers.perHour} />;
  return (
    <div key={resetVersion} className="bare-start-form dj-start">
      {waiting && <div className="bare-screen dj-advice" role="status"><strong className="dj-thinking">Checking your job…</strong></div>}
      {/* The form is about a screen tall; holding that height while the saved copy is checked keeps the footer from being
          drawn on screen and then pushed off it by a restored draft (what the prerendered page shows first, too). */}
      <BareScreen className={waiting ? "dj-post dj-await" : hideEditor ? guided ? "dj-post dj-result dj-unmatched ge-page" : directUpdates ? "dj-post dj-result dj-unmatched" : "dj-post dj-result" : ready ? "dj-post" : "dj-post dj-start-pending"}>
        {/* Bench (2026-12-11): the page's side column, Back, the heading, the three steps, the United States line and who
            sees the site's details; the form beside it. On a phone the column comes first and the details panel after the
            form, so "Post my job" stays on the first screen (e2e/site-journey-fold-390.spec.ts). */}
        <div className="dj-post-side">
          <div className={hideEditor ? "dj-result-nav" : "contents"}>
            <BareBack href="/"><LineIcon name="prev" />Back</BareBack>
            {hideEditor && exampleOnly && <span className="dj-example-label">Example</span>}
            {hideEditor && <button type="button" className="dj-result-edit" onClick={() => {
              flushSync(() => setEditingJob(true));
              document.getElementById("start-task")?.focus();
            }}><LineIcon name="edit" />Edit job</button>}
          </div>
          {/* No line under the heading (owner, 2026-12-01): the fields say what the form asks. */}
          {guided && inlineTask && review ?
            <GuidedResult key={revision + ":" + updateScope} task={inlineTask} review={review} assessment={published}
              initialState={assessment.state} initialCity={siteCity} suggested={suggestedCondition}>
              {matchContext && <p className="dj-match-context">{place && <LineIcon name="location" />}{matchContext}</p>}
              <h1>{published?.gap ? "Not yet at your target" : setup ? headline : headline === MATCH_HEADING ? "Not yet for this job." : headline || "Not yet for this job."}</h1>
              {panel}
            </GuidedResult> :
            managedResult && inlineTask ? <FirstRobotResult key={revision} task={inlineTask} advice={review}
            capacityBlocked={!!assessment.limit?.exceeds} extra={<>
              {review?.question && <ClarifyWork key={review.question} question={review.question} clarify={clarify} />}
              {checkVideo && <JobVideoLine video={checkVideo} onRemoveVideo={removeCheckVideo} checkAgain={checkAgain}/>}
            </>}/> : hideEditor ? compact && <>
            {directUpdates ? <>
              {matchContext && <p className="dj-match-context">{place && <LineIcon name="location" />}{matchContext}</p>}
              <h1>{headline || MATCH_HEADING}</h1>
            </> : fallback ? <h1>{status === "timeout" ? "The review took too long." : "We couldn’t finish the check."}</h1> :
              sample ? <><p className="dj-example-job">“{sampleJob(sample)}”</p><h1>{sampleHeadline(sample)}</h1><p className="dj-result-source">{sampleText(sample)}</p></> :
              starter?.heading ? <><h1>{starter.heading}</h1><p className="dj-result-source">{starter.question}</p></> :
              <ResultHeading headline={headline} kind={kind} focus={review?.focus} related={relevant} targetPace={!assessment.limit && review?.target ? assessment.targetPace : undefined} uncertain={!kindByHand && review?.uncertain} />}
            {/* Before the picture, so it is on a phone's first screen. */}
            {exampleResult && <button type="button" className="dj-result-button dj-check-own" disabled={!ready} onClick={checkOwnJob}>{CHECK_MY_OWN_JOB}</button>}
            {!canPost && exampleResult && <StarterVisual kind={kind} poster={sample === SAMPLE_ANSWERS.sort ? null : starter?.poster} />}
            {exampleOnly && !exampleResult && <StarterVisual kind={kind} poster={starter?.poster} />}
            {review && !directUpdates && <JobVisual review={review} example={report.current && report.example || undefined} />}
          </> : <h1>{heading}</h1>}
          {/* The page's own three steps (owner, 2026-12-16); the job page keeps Describe, A few taps, Live. */}
          {canPost && !showPostChoice && <StartProgress step={0} steps={POST_PAGE_STEPS} />}
          {/* Before the site types (owner, 2026-12-02): jobs are shown to deployment companies only from the United States
              for now, said above the box rather than only under the button once the form is filled. */}
          {canPost && !showPostChoice && <p className="dj-region-line" id="start-region-line">{captureRegionAheadLine}</p>}
          {/* Drawn after the form on a phone though it comes first here: until the page's script has taken the form over
              (`interactive`), a phone keeps its place unseen (`dj-privacy-waits`, described-job.css), so a page painted
              while it is still read never shows it under half a form. */}
          {canPost && !showPostChoice && <PrivacyPanel className={interactive ? "dj-post-privacy" : "dj-post-privacy dj-privacy-waits"} title={WHO_YOU_MEET_TITLE}>{`${WHO_YOU_MEET_LINE} ${POST_PAGE_PRIVACY_LINE_PAY}`}</PrivacyPanel>}
        </div>
        <div className="dj-post-form">
        <form ref={formRef} className="contents" method="post" noValidate onSubmit={submit} onChange={() => { setRestored(false); retainDraft(); }} aria-label={heading}>
        {pending && state.status !== "working" && <div className="bare-group" aria-live="polite" id="start-saved-job">
          <BareNotice>{pending.acknowledged ? "Your job is saved. Return to it to see where it stands." : "Your job may already be saved. Recover it before you start another."}</BareNotice>
          {unsentHere && <p role="status" className="bare-helper">{DRAFT_NOT_SENT_HERE}</p>}
          {newHomeWords(recovery.current.draft) ? <p role="status" className="bare-helper">{pending.acknowledged ? NEW_JOB_KEPT : NEW_JOB_AFTER_RECOVERY}</p>
            : heldHomeVideo() && <p role="status" className="bare-helper">{VIDEO_NOT_SENT_SAVED}</p>}
          {homeVideoLost() && <JobVideoLine video={{ phase: "lost" }} />}
          <BareButton onClick={() => void submit()} disabled={!interactive || loading || startingNew}>
            {pending.acknowledged ? "Return to saved job" : "Recover saved job"}
          </BareButton>
          {pending.acknowledged && <button type="button" className="bare-inline-link" disabled={!interactive || startingNew}
            onClick={() => void startNewJob()}>{startingNew ? "Starting a new job…" : "Start a new job ›"}</button>}
        </div>}
        {state.status === "failed" && pending && <p role="alert" className="bare-field-error">{state.message}</p>}
        {!storageAvailable && <p role="status" className="bare-helper">This browser can't save your progress. Try another browser, or email hello@tryblueprint.io. If your job is already saved, open the private link we emailed you.</p>}
        {/* Typed in from the first paint, before the page's script runs (F1): only the button waits for it (below). */}
        <fieldset disabled={Boolean(pending)} className={pending?.acknowledged && state.status !== "working" ? "contents ms-intake-return-fields" : "contents"} style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}>
        {DEVELOPMENT_AUTHORING_ENTRY && claudeAuthoringRequested && (
          <BareCheck id="start-claude-authoring" name="startClaudeAuthoring" checked={claudeConsent} onChange={setClaudeConsent}>
            For this development test, I authorize Blueprint to send selected frames and task evidence
            from this recording to Anthropic for Claude Opus 5.5 3D authoring. Blueprint pays the
            bounded provider cost; this does not train a model on my recording. See Anthropic’s
            {" "}<a href="https://www.anthropic.com/legal/commercial-terms" target="_blank" rel="noreferrer">
              commercial API terms
            </a>.
          </BareCheck>
        )}
        {DEVELOPMENT_AUTHORING_ENTRY && solAgentsRequested && (
          <BareCheck id="start-sol-agents-authoring" name="startSolAgentsAuthoring" checked={solAgentsConsent} onChange={setSolAgentsConsent}>
            For this development test, I authorize Blueprint to send selected frames and task evidence
            to OpenAI for GPT-6.1 Sol managed-agent 3D authoring. The agent session can retain that evidence
            until it is deleted under the configured provider policy. Blueprint pays the bounded provider cost.
          </BareCheck>
        )}

        {/* The job, described (owner, 2026-11-20: a job reaches deployment companies only with it; 2026-11-30: "as descriptive
            as possible"). A box that grows with the text, what helps behind one quiet line (never required; S2-8), a counter
            only near the limit. Nothing under it asks to be agreed to: pressing the button under the one line confirms the
            description as the job (owner, 2026-12-01). */}
          <section className="dj-section dj-section-first" aria-labelledby={hideEditor ? undefined : "start-describe-heading"}>
          <div hidden={hideEditor}>
          {editingJob && canCheck && (review || fallback || exampleOnly) && <button type="button" className="dj-skip" onClick={() => setEditingJob(false)}>Back to results</button>}
          {/* Section 1 (owner, 2026-12-16): the box keeps its id, label and placeholder; the heading carries the new words. */}
          <PostSectionHeading n={1} id="start-describe-heading">Describe your job</PostSectionHeading>
          <div className="bare-field dj-describe">
            {restored && ready && !pending && !linkOffer && !fromLink && <p className="bare-helper" id="start-task-restored">
              {RESTORED_DRAFT_LINE}{" "}
              <button type="button" className="bare-inline-link" disabled={startingNew} onClick={() => void startNewJob()}>{RESTORED_DRAFT_START_OVER}</button>
            </p>}
            {linkOffer && !pending && <p className="bare-helper" id="start-task-link-offer">
              {jobFromLinkOffer(linkOffer.example ? jobExampleByKey(linkOffer.example)?.title ?? null : null)}{" "}
              <button type="button" className="bare-inline-link" onClick={takeLinkWords}>{linkOffer.example ? JOB_FROM_LINK_OFFER_BUTTON : JOB_FROM_LINK_WORDS_BUTTON}</button>
            </p>}
            <label className="bare-label" htmlFor="start-task">{DESCRIBE_LABEL}</label>
            <BareGrowingTextarea id="start-task" name="startTask" defaultValue={recovery.current.draft.task} rows={DESCRIBE_ROWS} maxRows={18} required
              aria-describedby={taskError ? "start-task-error" : taskCount ? "start-task-count" : fromLink ? "start-task-from-link" : undefined}
              aria-invalid={taskError ? true : undefined}
              onChange={event => {
                const length = event.currentTarget.value.trim().length;
                // An example button fills the box by itself: nobody has typed yet.
                if (length && !measuredTyping.current && !isUntouchedExample(event.currentTarget.value)) {
                  if (tabStarter || isUntouchedExample(reviewWords ?? "")) measure("example_edited");
                  measuredTyping.current = true;
                  measure("job_typing");
                }
                readWords(event.currentTarget);
              }}
              placeholder={DESCRIBE_PLACEHOLDER} />
            {taskError ? <p className="bare-field-error" role="alert" id="start-task-error">{taskError}</p>
              : taskCount && <p className="bare-helper dj-describe-count" id="start-task-count">{taskCount}</p>}
            {fromLink && <div className="dj-suggestion">
              <p id="start-task-from-link">{JOB_FROM_LINK_LINE}</p>
              <button type="button" className="dj-skip" onClick={() => {
                setFromLink(false);
                document.getElementById("today-heading")?.focus();
              }}>Use this</button>
              <button type="button" className="dj-skip" onClick={() => editSuggestion(false)}>Edit</button>
              <button type="button" className="dj-skip" onClick={() => editSuggestion(true)}>Start over</button>
            </div>}
            {/* The kind read from the words (owner, 2026-12-16): the same kind the "Add more about the job" questions use. */}
            {!taskEmpty && !editingJob && <KindReadLine kind={kind ?? "other"} onChange={next => { setKind(next, true); retainDraft(); }} />}
            {/* While the box is empty (2026-12-06 redesign): six example jobs, each filling the box to edit; no extra step. */}
            {taskEmpty && <JobExampleChips textareaId="start-task" onPick={key => { exampleNow.current = key; setExample(key); setKind(EXAMPLE_KIND[key] ?? null); }} />}
            {/* "What helps ›" opens the helper line, the four helps and the worked example in place, never required (owner,
                2026-11-30; S2-8). Beside it, once the box has text (typed, from an example, a link or a restored draft), "Add
                more about the job ›" (first-yes design, 3 and 11): the kind line, the four optional details, each a labelled
                field of its own so no label is ever text in the site's own box (owner, 2026-12-07; their hints are
                placeholders only, and they are joined to the description when it is sent, `composeJobDescription`), and the
                job's dates. It stays in the form while the box is empty, hidden, so dates typed are never lost, and a closed
                disclosure still sends its fields. */}
            <div className="dj-describe-links">
              <details className="dj-describe-more dj-describe-helps-more">
                <summary><span id="start-task-helps-title">{DESCRIBE_HELPS_TITLE}</span></summary>
                <div className="bare-helper dj-describe-more-body">
                  <p>{canPost ? DESCRIBE_HELPER : CHECK_HELPER}</p>
                  <ul className="dj-describe-helps" aria-labelledby="start-task-helps-title">
                    {DESCRIBE_HELPS.map(line => <li key={line}>{line}</li>)}
                  </ul>
                  <figure className="dj-describe-example">
                    <figcaption>{DESCRIBE_EXAMPLE_LABEL}</figcaption>
                    <blockquote>{DESCRIBE_EXAMPLE}</blockquote>
                  </figure>
                </div>
              </details>
              <details className="dj-describe-more dj-more" hidden={taskEmpty && !datesError} open={moreOpen}
                onToggle={event => setMoreOpen(event.currentTarget.open)}>
                <summary><span id="start-details-title">{JOB_DETAILS_TITLE}</span></summary>
                <div className="dj-reveal">
                <fieldset className="dj-details" aria-labelledby="start-details-title" aria-describedby="start-details-line">
                  <p className="bare-helper" id="start-details-line">{canPost ? JOB_DETAILS_LINE : CHECK_DETAILS_LINE}</p>
                  <p className="dj-details-kind" id="start-details-kind">
                    {detailsKind.choosing ? <>
                      <label htmlFor="start-details-kind-select">Questions for</label>
                      <select id="start-details-kind-select" className="bare-select" value={kind ?? "other"} {...detailsKind.list}>
                        {PILOT_OFFER_JOB_TYPES.map(item => <option key={item} value={item}>{jobKindLabel(item)}</option>)}
                      </select></>
                      : <><span>Questions for: <strong>{jobKindLabel(kind ?? "other")}</strong></span>
                        <button {...detailsKind.button}>Change</button></>}
                  </p>
                  {fields.map((field, index) => <div className="bare-field dj-detail" key={field.key}>
                    <label className="bare-label" htmlFor={`start-detail-${field.key}`}>{field.label}</label>
                    <BareGrowingTextarea id={`start-detail-${field.key}`} rows={1} maxRows={5} maxLength={JOB_DETAIL_MAX_LENGTH}
                      value={details[field.key] ?? ""} placeholder={hints[index]}
                      onChange={event => {
                        const next = { ...detailsNow.current, [field.key]: event.currentTarget.value };
                        resetComparison();
                        setDetails(next);
                        const total = composedLength(taskLengthNow.current, taskClosedNow.current, next, kindNow.current);
                        if (total > JOB_DESCRIPTION_MAX_LENGTH) setTaskError(jobDescriptionTooLong(total));
                        else if (taskError) setTaskError(null);
                      }} />
                  </div>)}
                </fieldset>
                {/* The job's start and end date, optional (owner, 2026-12-08): companies read them with the job. */}
                {canPost && <JobDatesFields idPrefix="start-dates" startName="startDate" endName="endDate"
                  defaultStart={recovery.current.draft.startDate} defaultEnd={recovery.current.draft.endDate}
                  error={datesError} onInput={() => { if (datesError) setDatesError(null); }} disabled={!interactive} />}
                </div>
              </details>
            </div>
          </div>
          </div>
          {!guided && !managedResult && (panel || (checkVideo && !pending && <JobVideoLine video={checkVideo} onRemoveVideo={removeCheckVideo}
            checkAgain={review ? checkAgain : undefined} />))}
          {/* Posting off: the page's one button, as in the home box, before there is a job of the person's own to check. */}
          {!canPost && (taskEmpty || (exampleOnly && !compact && !editingJob)) && <div className="dj-check-start">
            <button type="button" className="dj-chip dj-chip-solid" disabled={!ready} data-measure-target="check_job" onClick={() => {
              if (!taskEmpty) {
                measure("check_clicked");
                measure("example_preview");
                setFromLink(false);
                return setExampleChecked(true);
              }
              setTaskError(HERO_EMPTY_PRESS_PHONE);
              document.getElementById("start-task")?.focus();
            }}>{HERO_BOX_CONTINUE}</button>
          </div>}
          {canPost && match && review?.outlook && !assessment.limit?.exceeds && (directUpdates || headline) &&
            <p className="dj-outlook"><strong>{headline ? "We think that could change soon." : "What’s changing?"}</strong> {review.outlook}</p>}
          {canPost && (setup ? <SetupVideo match={setup} /> : !directUpdates && relatedDemo)}
          {linkedExample && evidence}
          {canPost && (!directUpdates || assessment.limit?.exceeds) && goals}
          {canPost && !checking && !needsTask && !returning && !taskEmpty && !compact && !editingJob && <JobDecision check={check} goal={goal} select={chooseGoal} facts={review?.facts} compact={compact}
            answer={choice} onAnswer={setAnswer} follow={follow} kind={kind} numbers={numbers}
            example={showsExampleNumbers(touched)} reading={review ? null : reading} gap={gap}>
            {!review && reading?.kind && !kind && !kindByHand && <button type="button" className="dj-skip"
              onClick={() => { setKind(reading.kind!, true); retainDraft(); }}>Use suggested category · {jobKindLabel(reading.kind)}</button>}
            {!compact && offers.status === "ready" && <p role="status">{offers.rows.length
              ? `${offers.rows.length} ${offers.rows.length === 1 ? "offer" : "offers"} in this category. Check coverage and requirements below.`
              : "No offer in this category on Fullshift yet."}
              {inlineTask && <> <button type="button" className="bare-inline-link"
                onClick={() => document.getElementById("updates-title")?.focus()}>Review private updates</button></>}</p>}
            {!compact && evidence}
          </JobDecision>}
          </section>

        {returning ? <button type="button" className="dj-skip" onClick={() => setShowComparison(true)}>Compare other options</button> : <>
        {canPost && !checking && !inlineTask && comparison}</>}
        {/* The post panel (owner, 2026-12-16): ask to meet the picked company, or post the job; the address, the email and
            the button as before. The offers load above it, so it keeps its place while it is filled in. */}
        {canPost && <SteadySection id="post-details" onInput={beginPost} hidden={Boolean(update) || showPostChoice} className="dj-post-panel" aria-labelledby="start-post-heading">
        <div className="dj-post-panel-head">
          {reviewWords && hasMoney(allWords) && <p>Check the description without pay before posting.</p>}
          {reviewWords && hasMoney(allWords) && <p>{withoutPay(composeJobDescription(reviewWords, details, kind))}</p>}
          <h2 id="start-post-heading" tabIndex={-1}>{returning ? `Connect with ${pickedShown!.name}` : pickedShown ? `Ask to meet ${pickedShown.name}` : "Post your job"}</h2>
          <p>{returning ? `We’ll list your job publicly without your name, address or contact details. Other approved companies can apply. If ${pickedShown!.name} agrees, we’ll exchange contact details. No call is required.`
            : pickedShown ? `We post your job and ask ${pickedShown.name} to meet. Every other approved company can see it and apply too.`
            : "Every approved company can see it and apply or send you an offer."}</p>
        </div>
        <div className="dj-address">
          {/* The site's street address (owner, 2026-12-01): it stays with the site; companies see the city and state only. */}
          <BareField label="Site address" htmlFor="start-location" helper="Companies see the city and state only." error={placeError}>
          <LocationAutocomplete
            fieldRef={locationField}
            id="start-location"
            name="startLocation"
            placeholder="Street address"
            defaultValue={recovery.current.draft.location}
            maxLength={300}
            invalid={Boolean(placeError)}
            describedBy={[describedBy("start-location", { helper: true, error: placeError }),
              region === "non_us" ? "start-location-region" : null].filter(Boolean).join(" ") || undefined}
            onSelectionChange={(place) => {
              if (place) setPlaceError(null);
              setRegionManuallySet(false);
              setRegion(place ? regionOfPlace(place) : "");
              setRegionPlace(place?.countryCode ? place.label : null);
              setPlaceParts(place?.countryCode ? siteLocationParts(place) : null);
              if (place) retainDraft(place);
            }}
            onInputChange={(text) => {
              // Typed text is not read for a country as it is typed ("Perth, WA" is not in the US). A place chosen from the
              // suggestions, or "Use my location", resolves it; an edit drops any country held before. Only at the press is
              // a typed US address read (`typedUsAddress`, owner 2026-12-02 and 2026-12-09).
              setRegionManuallySet(false);
              setRegion("");
              setRegionPlace(null);
              setPlaceParts(null);
              if (text.trim()) setPlaceError(null);
            }}
          />
          {/* No country select (owner, 2026-12-01): the country comes only from the address picked. An address picked
              outside the United States is said here, at the field, the moment it is picked (owner, 2026-12-02), not only
              by the button's "Save my job"; the live region is always there, so the line is announced when it appears. */}
          <div role="status" aria-live="polite" className="dj-region-status">
            {region === "non_us" && <p className="bare-notice" id="start-location-region">{captureRegionNotice}</p>}
          </div>
          </BareField>
        </div>

        {!currentUser && (
          <BareField label="Your email" htmlFor="start-email" helper={emailHint ?? "We send your private job link here."} error={emailError}>
            <BareInput id="start-email" name="startEmail" type="email" defaultValue={recovery.current.draft.email || rememberedEmail.current} required autoComplete="email" maxLength={320}
              placeholder="you@example.com"
              aria-describedby={describedBy("start-email", { helper: true, error: emailError })} aria-invalid={emailError ? true : undefined}
              onChange={() => { if (emailError) setEmailError(null); if (emailHint) setEmailHint(null); }}
              onBlur={(event) => setEmailHint(hintFor(event.currentTarget.value))} />
          </BareField>
        )}
        {currentUser && workspaceType !== undefined && <p className="bare-helper dj-account-line">{siteWorkspace
          ? "This job will be saved to your account."
          : "This account isn't set up for sites. We'll email you a private link to your job instead."}</p>}

        {/* Bot bait, honoured by the server. Rendered, so a script that fills every rendered input still fills it, but
            off-screen and clipped, out of the accessibility tree, off the Tab order, and with no text a person could
            copy (its name is an attribute, never a text node). Its name, id and label mean nothing to browser autofill, and password managers are told to skip it. */}
        <div data-bot-trap aria-hidden="true" style={{ position: "absolute", left: "-9999px", top: "auto", width: 1, height: 1,
          overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>
          <input id="start-hp" name="honeypot" type="text" tabIndex={-1} autoComplete="off" defaultValue="" aria-label="Leave empty"
            data-1p-ignore="" data-lpignore="true" data-bwignore="" data-form-type="other" />
        </div>

        {state.status === "failed" && !pending && <div className="bare-group">
          <p role="alert" className="bare-field-error">{state.message}</p>
          {/* Only where the site can do nothing itself and support would need it. */}
          {state.reference !== false && <p className="bare-helper">If this keeps happening, email hello@tryblueprint.io and include this reference: {requestId.current}</p>}
        </div>}

        {/* The meeting sentence for the picked company, beside the press that asks (owner, 2026-12-16). */}
        {pickedShown && region !== "non_us" && <p className="dj-meet-line" data-meet-line>{introduceSentence(pickedShown.name, INTRODUCTION_REQUEST_STATEMENT_VERSION)}</p>}
        <div className="bare-group dj-submit">
          <BareSubmit busy={state.status === "working" || checkingPlace} busyLabel={busyLabel}
            disabled={!interactive || loading || !ready}
            helper={START_FORM_SHORT_CONSENT ? <>
              <p data-consent-line><ConsentWithLinks line={consentLine} /></p>
              {/* The rest of what pressing agrees to opens in place, under the line it adds to (owner, 2026-11-12).
                  The line itself is the recorded statement, so it is not repeated inside. */}
              <details className="bare-disclosure" data-agreeing>
                <summary>What you're agreeing to</summary>
                <div className="bare-disclosure-body">
                  <BareLabel>Your details</BareLabel>
                  <p>{AGREEING_ALSO_LINE}</p>
                </div>
              </details>
            </> : <div data-consent-statements>
              {/* The recorded statements, word for word, set compactly under the button (the versions recorded today). */}
              <p>By pressing {submitLabel}, you agree to our <a href={TERMS_URL} target="_blank" rel="noreferrer">Terms</a> and{" "}
                <a href={PRIVACY_URL} target="_blank" rel="noreferrer">Privacy Policy</a> and confirm:</p>
              <ul className="bare-quote-list">
                <li>“{DESCRIPTION_AUTHORITY_STATEMENT}”</li>
              </ul>
            </div>}>{shownSubmitLabel}</BareSubmit>
          {/* Not part of the recorded line above (owner, 2026-12-16): the pay typed for the estimate never leaves this browser. */}
          <p className="dj-pay-line">If you post, the crew size, weekly hours and pace you give us go with the job. {POST_PAGE_PRIVACY_LINE_PAY}</p>
        </div>
        </SteadySection>}
        </fieldset>
        </form>
        {(canPost || linkedExample) && inlineTask && !needsTask && <div hidden={checking || editingJob || settlingDescription} className="dj-check-extras">
          {compact && !directUpdates && !exampleResult && !setup && <section className="dj-availability" aria-label="Availability">
            <h2>{fallback ? "Want us to look for a match?" : !showListings || broadOnly ? "No confirmed match yet" : offers.status === "ready" ? summary.title : offers.status === "loading" ? "Checking offers…" : "Availability unknown"}</h2>
            {showListings && offers.status === "ready" && hasOffers && <p>{summary.detail}</p>}
            {offerView}
          </section>}
          <div hidden={canPost && compact && !exampleResult && !setup && !broadOnly && showListings && offers.status === "loading"}
            className={directUpdates ? "dj-watch-updates" : undefined}>
            <TaskUpdates route={exampleOnly ? "example_signup" : review ? "result_signup" : "direct_signup"} compact={compact} key={draftId + ":" + updateScope} initialState={assessment.state} initialCity={siteCity} preferences={sameJob ? review?.preferences : undefined} task={inlineTask} suggested={suggestedCondition}
              setup={setup?.setup.id} setupGap={published?.gap} emailToggle={compact && !directUpdates && !setup ? exampleResult ? "example" : hasOffers ? "offers" : "match" : undefined}
              invitation={compact && match && (directUpdates || (hasOffers && review?.benefit)) ?
                { match, benefit: review?.benefit, clause: directUpdates ? review?.invitation : undefined } : undefined}
              watch={directUpdates ? {
                goal, question: clarifyFirst ? undefined : review?.question, clarify,
                baseline: check.conflict ? undefined : review?.baseline,
                currentPace: check.conflict ? undefined : overrides.perHour ?? check.figures.perHour,
                people: staff, teamHours: staff && hours ? staff * hours : undefined,
                pay: touched.payAnHour && numbers.payAnHour !== storedJob?.payFromText ? numbers.payAnHour ?? undefined : check.pay,
              } : undefined} />
          </div>
          {/* The example’s main action stays focused on checking the visitor’s own job. */}
          {exampleResult && offerView}
          {/* The parcel clip does not illustrate sorting returns. */}
          {compact ? <>
            {exampleResult && <StarterVisual kind={kind} poster={sample === SAMPLE_ANSWERS.sort ? null : starter?.poster} />}
            {!exampleResult && !directUpdates && !hasOffers && !setup && <div className="dj-result-private">
              {match && <p>We’ll check whether a robot can {match}.</p>}
              <p>Your request stays private.{POSTING_OPEN && " Nothing gets posted."}</p>
            </div>}
            {canPost && directUpdates && review && <>
              <JobVisual review={review} example={report.current && report.example || undefined} />
              {relatedDemo}
              {!assessment.limit?.exceeds && goals}
            </>}
            {comparable && <>
              {stakes && <p className="dj-stakes">{stakes}</p>}
              <details className="dj-describe-more"><summary>Compare costs</summary>{estimate}</details>
            </>}
            {broadOnly && offerCount > 0 && <details className="dj-describe-more">
              <summary>Related companies · fit unconfirmed</summary>
              <p>These companies work in the same category. We haven’t confirmed they can handle your job.</p>
              {offers.rows.map(row => <p key={row.slug}>
                <a href={`${COMPANIES_PATH}/${row.slug}`} target="_blank" rel="noreferrer">{row.name}</a>
              </p>)}
            </details>}
            {relevant && report.current && report.example && <details className="dj-describe-more">
              <summary>See the research</summary>{evidence}
            </details>}
          </> : canPost && comparison}
        </div>}
        {canPost && showPostChoice && !checking && !editingJob && !needsTask && !update && <button type="button" className="dj-skip dj-post-choice" aria-expanded="false"
          aria-controls="post-details" data-measure-target="post_job" onClick={() => {
            // Move focus in this press. A delayed focus can close a new address lookup.
            beginPost();
            flushSync(() => setExploring(false));
            document.getElementById("start-post-heading")?.focus();
          }}>Post a job</button>}
        {update && !pending && <SteadySection><TaskUpdates initialState={assessment.state} task={updateTask} suggested={suggestedCondition} close={() => {
          flushSync(() => setUpdate(false));
          document.getElementById("request-updates")?.focus();
        }} /></SteadySection>}
        <noscript><p>Enable JavaScript to start a job, or contact <a href="mailto:hello@tryblueprint.io">hello@tryblueprint.io</a> about your job.</p></noscript>
        </div>
      </BareScreen>
    </div>
  );
}
