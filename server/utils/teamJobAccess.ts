/**
 * Whether approved deployment companies may see a site's job. One answer, asked the same way on every surface.
 *
 * ## The rule (package E, E2, owner direction of 2026-11-12)
 *
 * Sharing is the service: a job is listed for every approved deployment company if and only if ALL hold:
 * - it is not an internal test job (`internal_test`, checked before anything else). The one exception is Fullshift's own
 *   internal test company (owner, 2026-11-25; `internalTestCompany.ts`), read with `internalTestCompany` in the context:
 *   for it every real job is closed and a test job is open through the same stops;
 * - EITHER the video rule: the site accepted recording statement `2026-11-12.v4` or later, the grant stands
 *   (`RECORDING_VERSIONS_THAT_SHARE`), and a verified company video for the current capture is available;
 * - OR the described-job rule (owner, 2026-11-29; `describedJob.ts`): the site posted, or later agreed on its page, under
 *   description authority `2026-11-29.v7`; the site is in the United States; and the sentence passes the deterministic
 *   screening (a contact detail or a street address holds the job). No video is needed. Its poster need not be proven
 *   first (owner, 2026-12-02: "post and done"): before an introduction a company reads only the city, the state and the
 *   screened words, and every press that shares the site's contact details or records a billable event still needs the
 *   proven browser (`siteProof.ts`); companies are told whether the poster's email is verified (`jobValidated.ts`);
 *   A job posted under v7 that adds a video is listed by the video rule only once its sentence passes the hold, as the
 *   described rule requires (owner, 2026-11-30; finding D-12);
 * - OR the older job's card (owner, 2026-12-02; `olderJobCard.ts`): its own agreement covered an anonymized job card
 *   (the Terms' card clause with its card authorized and not hidden, or description statement v5). Listed as that card
 *   only (`job_card_only`): its name-screened description, its kind and the country; no video, simulation or answers;
 * - the listing record is `job-shared-2026-11-12` (`sharedJobListing`); an older card gets it from `sweepOlderJobCards`;
 * - the job sentence exists (the site's brief holds a real sentence);
 * and none of: the site's withdrawal, Fullshift's operator hold, a rights hold, an authority end (the Pipeline's
 * preparation `authority_ended`), the site closing its job (`website_run_closures`, or `workspace_task` paused/closed),
 * the job ended because what was needed from the site never came (the no-grant ending, a wait on the site).
 * A first look or a simulation is NOT required. Nor is an upload-time privacy decision: no screen has held a capture
 * since 2026-09-24 (`capturePrivacyScreen.ts` always proceeds), so waiting for its record only stranded jobs.
 *
 * The brief and the capture session supply the remaining facts. A caller that holds only the job record can check
 * its stored restrictions. Company-facing surfaces use `loadCompanyJobAccess` for the full rule.
 *
 * ## Who
 *
 * Who counts as an approved company is the account gate each route enforces (`companyViewerForRequest`); this
 * module answers only for the job and never widens that gate.
 *
 * ## Which record to pass
 *
 * Every field read here is stored in plaintext, so pass the record as stored.
 */
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { thumbnailAddress } from "./jobThumbnailTicket";
import type { TaskListingDetails, TeamEvaluationTerms } from "../../client/src/types/taskBrowse";
import type { InboundRequest } from "../types/inbound-request";
import { storedAnonymizedOpportunityDraft } from "../../client/src/types/taskBrowse";
import { listingDetailsForSentence, sharedJobListing } from "./taskListingDetails";
import { SHARING_RECORDING_STATEMENT_VERSIONS } from "../../client/src/lib/recordingRightsStatement";
import { recordingStatementShares } from "./jobSharedListing";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { operatorListingHold } from "./operatorListing";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { isInternalTestJob, isInternalTestRecordingGrant } from "./internalTestJob";
import { recordedWebsiteJobNoGrantEnding } from "./websiteJobWindowEnding";
import { siteWalkthroughIdentity } from "./siteWalkthrough";
import { describedJobSentenceHold, describedJobShares, postedAsDescribedJob } from "./describedJob";
import { olderJobCardBasis } from "./olderJobCard";
import { recheckAfterMs } from "./dueSweep";

/** Why a job is closed to robot teams, in the order the checks run. */
export type TeamJobClosedReason =
  /** An internal test job (`internalTestJob.ts`): never shown to any company, whatever else it holds. Checked first. */
  | "internal_test_job"
  /**
   * Asked for Fullshift's internal test company (`internalTestCompany.ts`) about a job that is not an internal test job:
   * that company never sees a real job. Checked first, on that flag only.
   */
  | "internal_test_company"
  /** Not a site's job: a robot team's own request, or no buyer type at all. */
  | "not_a_site_job"
  /** A placeholder the Pipeline created, not a site's submission. */
  | "pipeline_placeholder"
  /** No current card grant: the site kept the job private, hid the card, or a material change awaits its review. */
  | "not_listed"
  /** The retired dossier recorded the job as private. */
  | "kept_private"
  /** The retired dossier shared the job only with named teams. */
  | "restricted_to_named_teams"
  /** The site paused or closed the job. */
  | "operator_paused"
  /** The job was not submitted under a recording statement that shares it (v4 or later), or the grant does not stand. */
  | "older_statement"
  /** The site has not given the job's sentence yet. */
  | "no_job_sentence"
  /** The Pipeline ended Fullshift's authority to work on the job. */
  | "authority_ended"
  /** The site closed its job. */
  | "closed_by_site"
  /** The site withdrew its recording permission. */
  | "consent_withdrawn"
  /** Fullshift stopped showing the job to companies from the job console (`operator_listing_hold`). */
  | "blueprint_hold"
  /** A development capture, never a site's live job. */
  | "development_only"
  /** The rights review blocked the capture. */
  | "rights_blocked"
  /** The rights review has not cleared the capture. */
  | "rights_needs_review"
  /** No current recording grant covers building and evaluating the scene. */
  | "recording_consent_missing"
  /** Listed, but the company simulation of the current capture is not stored yet (`storedCompanySimulation`). */
  | "simulation_not_ready"
  /** The required company video is not available for this capture (a job with no v7 agreement: `describedJobShares`). */
  | "video_required"
  /** A described job whose sentence holds a contact detail or a street address (`describedJobSentenceHold`): reworded first. */
  | "described_words_held"
  /** Listed as a described job (v7): no video yet, so no simulation and no "Ready". */
  | "no_video_yet"
  /**
   * Listed as its anonymized job card only (owner, 2026-12-02; `olderJobCard.ts`): an older job whose own agreement (the
   * Terms' card clause, or description statement v5) covered the card and nothing more: its name-screened description,
   * its kind and the country. No video, no simulation, no answers.
   */
  | "job_card_only"
  /**
   * The job ended because what was needed from the site never came (`websiteJobWindowSweep`'s no-grant ending, a wait
   * on the site): its page says so and asks for a new job, so no company sees it either.
   */
  | "job_ended";

export type TeamJobAccess =
  | { listed: false; evaluationAvailable: false; reason: TeamJobClosedReason; details: null }
  /**
   * `described`: listed by the described-job rule, not the video rule; a company then reads it as `describedJob.ts` says.
   * `card` (always with `described`): listed as an older job's card only (`olderJobCard.ts`): read as a described job,
   * narrowed to the card (no answers, no "Ask for a video", no media).
   */
  | { listed: true; evaluationAvailable: false; reason: TeamJobClosedReason; details: TaskListingDetails; described?: true; card?: true }
  | { listed: true; evaluationAvailable: true; reason: null; details: TaskListingDetails };

type RecordLike = InboundRequest | Record<string, unknown> | null | undefined;

/** A retired-dossier choice narrower than the beta's card, if the record carries one. */
function legacyRestriction(raw: Record<string, any>): TeamJobClosedReason | null {
  const dossier = raw.request?.pilotOpportunity;
  if (!dossier || dossier.requested !== true || dossier.visibility === "anonymized") return null;
  // Anything other than the anonymized audience is narrower than the card:
  // named teams, private, or a value we do not recognize.
  return dossier.visibility === "approved_robot_teams" ? "restricted_to_named_teams" : "kept_private";
}

/**
 * The Pipeline reports its rights verdict on `evaluation_readiness`; older
 * records and fixtures carry it on `pipeline`. Either one blocking is enough.
 */
export function pipelineRightsVerdict(raw: Record<string, any>): "blocked" | "needs_review" | "cleared" | null {
  const verdicts = [raw.pipeline?.rights_review_status, raw.evaluation_readiness?.rights_review_status];
  return (["blocked", "needs_review", "cleared"] as const).find((verdict) => verdicts.includes(verdict)) ?? null;
}

function rightsHold(raw: Record<string, any>): TeamJobClosedReason | null {
  const verdict = pipelineRightsVerdict(raw);
  if (verdict === "blocked") return "rights_blocked";
  if (verdict === "needs_review") return "rights_needs_review";
  return null;
}

/** Recording statement versions whose wording shares the job with approved deployment companies (`recordingRightsStatement.ts`). */
export const RECORDING_VERSIONS_THAT_SHARE: readonly string[] = SHARING_RECORDING_STATEMENT_VERSIONS;

/**
 * How much of the place a company may see, by the recording statement version the site accepted: "state" shows the
 * state and country, "city" the city, state and country. A version not listed shows the country alone (`companyPlaceOf`).
 * Recording statement 2026-11-23.v6 names "the city and state it is in" (owner, 2026-11-23); v4 and older do not.
 * 2026-11-30.v8, the sentence at "Add a video" (owner, 2026-11-30), names them as v6 does, and so does 2026-12-24.v12, v8
 * without its simulation (owner, 2026-12-24).
 */
export const RECORDING_VERSION_PLACE_LEVEL: Readonly<Record<string, "state" | "city">> = { "2026-11-23.v6": "city", "2026-11-30.v8": "city",
  "2026-12-24.v12": "city" };

/** The facts `teamJobAccess` needs that live outside the job record. Absent fields are not checked (see the header). */
export interface TeamJobAccessContext {
  /** Verified on production reads from the current capture's stored company clip. */
  companyVideoReady?: boolean;
  /** The site's brief (`siteTaskBriefs/{id}`), or null when it has none. */
  brief?: { summary?: string | null; confirmedAtIso?: string | null } | null;
  /** The stored preparation state of the job's current capture (`website_preparation.status.state`), or null. */
  preparationState?: string | null;
  /** The company simulation of the current capture is stored (`storedCompanySimulation`). Absent reads as not ready. */
  companySimulationReady?: boolean;
  /**
   * Asked for Fullshift's internal test company (`internalTestCompany.ts`; the caller has checked the company). Only an
   * internal test job may then be listed: every other job is closed (`internal_test_company`). A test job runs every
   * safety stop below, with three of its own facts in place of a site's: its internal recording grant stands in for a
   * sharing statement, the job's own sentence for the listing record a test job never gets, and its internal clip counts
   * as the company video (`loadCompanyJobAccess`). Without it, nothing here changes.
   */
  internalTestCompany?: boolean;
}

/** The internal test job's own grant (`isInternalTestRecordingGrant`), not withdrawn: what stands in for a sharing statement. */
function internalTestGrantStands(raw: Record<string, any>): boolean {
  const grant = raw.request?.consent_attestation;
  return isInternalTestRecordingGrant(grant) && !grant.revoked_at_iso && !grant.withdrawn_at_iso;
}

/** The site closed its job: a run closure on record for any capture. */
export function closedBySite(raw: Record<string, any>): boolean {
  const closures = raw.website_run_closures;
  return Boolean(closures) && typeof closures === "object"
    && Object.values(closures as Record<string, unknown>).some(value => Boolean(value) && typeof value === "object");
}

const PLACEHOLDER_SUMMARY = "Your site task";
function briefHasSentence(brief: TeamJobAccessContext["brief"]): boolean {
  const text = (brief?.summary ?? "").trim();
  return Boolean(text) && text !== PLACEHOLDER_SUMMARY;
}

/**
 * The one predicate: may approved deployment companies see this job? `listed` decides whether it appears anywhere a
 * company looks (the library, the job's page, every media route, the response route, introductions and the automatic
 * send). `evaluationAvailable` (a job card's "Ready") is true once a listed job's company simulation is stored.
 */
export function teamJobAccess(record: RecordLike, context: TeamJobAccessContext = {}): TeamJobAccess {
  const raw = (record ?? {}) as Record<string, any>;
  const closed = (reason: TeamJobClosedReason): TeamJobAccess =>
    ({ listed: false, evaluationAvailable: false, reason, details: null });
  // The internal test company sees internal test jobs only (owner, 2026-11-25): any other job is closed to it first.
  const internalTestCompany = context.internalTestCompany === true;
  if (internalTestCompany && !isInternalTestJob(raw)) return closed("internal_test_company");
  // An internal test job stays internal (owner, 2026-11-15): refused before every other stop, with its own reason, to
  // every company but Fullshift's own internal test company.
  if (!internalTestCompany && isInternalTestJob(raw)) return closed("internal_test_job");
  if (raw.request?.buyerType !== "site_operator") return closed("not_a_site_job");
  if (raw.debug?.autoCreatedByPipeline === true) return closed("pipeline_placeholder");
  const rights = projectWebsiteCaptureRights(raw);
  // The stops come first, so a withdrawn or held job is reported as such whatever else it lacks.
  // A withdrawal is found by its own fields (it also sets `workspace_task.paused`, which no longer closes on its own).
  if (rights.consent_revoked || raw.capture_withdrawal) return closed("consent_withdrawn");
  if (operatorListingHold(raw)) return closed("blueprint_hold");
  const hold = rightsHold(raw);
  if (hold) return closed(hold);
  // An ended authority closes the listing only for a source revocation (the recorded grant no longer allows scene
  // building); a withdrawal is caught above and an owner close just below. The Pipeline also ends authority when
  // Fullshift's own work window runs out (`consent_expired`): that stops further work only, so the job stays listed
  // and Introduce us keeps working (finding G-01).
  if (context.preparationState === "authority_ended" && !rights.derived_scene_generation_allowed) return closed("authority_ended");
  // The site closing its job: a run closure, or the old workspace "close" (`workspace_task.archived`). A site-set
  // `workspace_task.paused` from the retired pause control does NOT close: under E2 there is no site pause, and a job
  // paused before 2026-11-12 must not be stranded (planner, 15:07Z).
  if (closedBySite(raw) || raw.workspace_task?.archived === true) return closed("closed_by_site");
  // The job's page and its listing say the same: a job ended for want of the site's step is not shown to companies. A
  // wait on Fullshift that ran out holds only the simulation; the job stays listed (`jobNoGrantEndingMessage`).
  if (recordedWebsiteJobNoGrantEnding(raw)?.waiting_on === "site") return closed("job_ended");
  if (raw.evidence_tier === "development_only" || raw.pipeline?.evidence_tier === "development_only")
    return closed("development_only");
  const legacy = legacyRestriction(raw);
  if (legacy) return closed(legacy);
  // For the internal test company, a test job's own grant stands in for the sharing statement, and its sentence for the
  // listing record (a test job never gets one): the details are the closed category the brief's sentence names.
  // The video rule's statement, or the described-job rule's (v7, US). A test job is never a described job.
  const byRecording = internalTestCompany ? internalTestGrantStands(raw) : recordingStatementShares(raw);
  const described = !internalTestCompany && describedJobShares(raw);
  // An older job whose own agreement covered its anonymized job card only (owner, 2026-12-02; `olderJobCard.ts`).
  const card = !internalTestCompany && !byRecording && !described && olderJobCardBasis(raw) !== null;
  if (!byRecording && !described && !card) return closed("older_statement");
  const listing = internalTestCompany ? { details: storedAnonymizedOpportunityDraft(undefined) } : sharedJobListing(raw);
  if (!listing) return closed("not_listed");
  if (context.brief !== undefined && !briefHasSentence(context.brief)) return closed("no_job_sentence");
  // A job whose video rule holds is read exactly as before. A job without it is listed only by the described-job rule.
  if (!byRecording || context.companyVideoReady === false) {
    if (card) return olderJobCardAccess(listing.details, context);
    if (!described) return closed("video_required");
    // The sentence is screened wherever the caller read the brief (every company-facing read does, `loadCompanyJobAccess`).
    if (context.brief !== undefined && describedJobSentenceHold(context.brief?.summary)) return closed("described_words_held");
    return { listed: true, evaluationAvailable: false, reason: "no_video_yet", described: true,
      details: listingDetailsForSentence(listing.details, context.brief?.summary) };
  }
  // A job posted from its description (owner, 2026-11-29) keeps its sentence's hold once its video would list it (finding
  // D-12): a sentence holding a contact detail or a street address keeps the job held,
  // and its page asking for a reword, after a video is added, as it does without one.
  if (postedAsDescribedJob(raw) && context.brief !== undefined && describedJobSentenceHold(context.brief?.summary))
    return closed("described_words_held");
  const details = listingDetailsForSentence(listing.details, context.brief?.summary);
  if (!rights.derived_scene_generation_allowed)
    return { listed: true, evaluationAvailable: false, reason: "recording_consent_missing", details };
  // A job card's "Ready" is the company simulation itself, never the retired trial's runnable proof.
  // Never while simulation is switched off (owner, 2026-12-24), whatever is stored.
  if (context.companySimulationReady !== true || !simulationOn())
    return { listed: true, evaluationAvailable: false, reason: "simulation_not_ready", details };
  return { listed: true, evaluationAvailable: true, reason: null, details };
}

/** Closed to companies for good, by the job record alone: nothing written later lists the job. */
const CLOSED_FOR_GOOD: ReadonlySet<TeamJobClosedReason> = new Set(["internal_test_job", "not_a_site_job", "pipeline_placeholder",
  "consent_withdrawn"]);

/**
 * When a sweep that waits for a job to be listed (its thumbnail, its site company research) looks at an unlisted job
 * again: never once the job is closed for good; otherwise by how long its listing record has existed (`recheckAfterMs`),
 * every five minutes in its first eight days, as the ops monitor did for every job.
 */
export function unlistedJobRecheckAtMs(record: RecordLike, nowMs: number): number | null {
  const access = teamJobAccess(record);
  if (!access.listed && CLOSED_FOR_GOOD.has(access.reason)) return null;
  const listing = (record as { public_task_listing?: { wentLiveIso?: unknown; approvedAtIso?: unknown } } | null)?.public_task_listing;
  const listedAtMs = Date.parse(String(listing?.wentLiveIso ?? listing?.approvedAtIso ?? ""));
  return nowMs + recheckAfterMs(Number.isFinite(listedAtMs) ? nowMs - listedAtMs : 0);
}

/**
 * An older job listed as its card (`olderJobCard.ts`): read as a described job with no video, its sentence held for a
 * contact detail or a street address as a described job's is (`describedJobSentenceHold`).
 */
function olderJobCardAccess(details: TaskListingDetails, context: TeamJobAccessContext): TeamJobAccess {
  if (context.brief !== undefined && describedJobSentenceHold(context.brief?.summary))
    return { listed: false, evaluationAvailable: false, reason: "described_words_held", details: null };
  return { listed: true, evaluationAvailable: false, reason: "job_card_only", described: true, card: true,
    details: listingDetailsForSentence(details, context.brief?.summary) };
}

/** Whether a job's access lists it as an older job's card only (`olderJobCard.ts`). */
export function listedAsCardOnly(access: TeamJobAccess): boolean {
  return access.listed && "card" in access && access.card === true;
}

/**
 * The whole E2 rule for one job, on every company-facing request: reads the job (unless given), the brief and the
 * stored preparation state. Inside a transaction, pass `tx` so every read participates.
 */
export async function loadCompanyJobAccess(requestId: string, given?: Record<string, any> | null,
  tx?: FirebaseFirestore.Transaction,
  /**
   * `internalTestCompany`: the read is for Fullshift's internal test company (the caller checked the company): only an
   * internal test job may be listed, and its internal clip counts as the company video (`teamJobAccess`).
   */
  options: { internalTestCompany?: boolean } = {}): Promise<{ record: Record<string, any> | null; access: TeamJobAccess;
    brief: FirebaseFirestore.DocumentData | undefined; session: FirebaseFirestore.DocumentData | undefined;
    /** The clip companies see and the capture it is of (`companyClipShown`), or null. */
    clipShown?: CompanyClipShown | null }> {
  if (!db) throw new Error("company_job_store_unavailable");
  let record = given ?? null;
  if (given === undefined) {
    const ref = db.collection("inboundRequests").doc(requestId);
    record = (tx ? await tx.get(ref) : await ref.get()).data() ?? null;
  }
  const internalTestCompany = options.internalTestCompany === true;
  if (!record) return { record: null, access: teamJobAccess(null, internalTestCompany ? { internalTestCompany } : {}), brief: undefined,
    session: undefined };
  const { captureId } = siteWalkthroughIdentity(requestId, record);
  const read = (ref: FirebaseFirestore.DocumentReference) => (tx ? tx.get(ref) : ref.get()).then(snapshot => snapshot.data());
  const [brief, session] = await Promise.all([read(db.collection("siteTaskBriefs").doc(requestId)),
    read(db.collection("captureUploadSessions").doc(captureId))]);
  const preparation = session?.website_preparation;
  const preparationState = preparation?.selector?.request_id === requestId && typeof preparation?.status?.state === "string"
    ? preparation.status.state : null;
  const briefForAccess = brief ? { summary: typeof brief.summary === "string" ? brief.summary : null,
    confirmedAtIso: typeof brief.confirmedAtIso === "string" ? brief.confirmedAtIso : null } : null;
  const clipShown = await companyClipShown(requestId, captureId, session, read);
  const clip = clipShown?.clip ?? null;
  const privateClip = clip?.permission_basis === "internal_test";
  // A test job's internal clip is the company video for the internal test company only.
  const companyVideoReady = Boolean(clip) && (!privateClip || internalTestCompany);
  const { storedCompanySimulation } = await import("./websiteCompanySimulation");
  const companySimulationReady = Boolean(storedCompanySimulation(session, captureId));
  return { record, access: teamJobAccess(record, { brief: briefForAccess, preparationState, companyVideoReady,
    companySimulationReady, ...(internalTestCompany ? { internalTestCompany } : {}) }), brief, session, clipShown };
}

export type CompanyClipShown = { captureId: string; clip: import("./websiteCompanyClip").WebsiteCompanyClip };
/** How many earlier videos a replacement's lineage is walked back to find the clip companies keep. */
const EARLIER_CLIP_STEPS = 3;

/**
 * The sound-free clip companies see (owner, 2026-11-30; finding D-8): the current capture's; while a new video replaces it
 * ("Send a new video": the current capture is a supplement with no clip yet), the clip of the video it replaces, found
 * through the supplement's own recorded lineage (`captureSupplements/{id}.supplement.parent_capture_id`, the same job).
 * Never another job's, never a clip that does not verify. Null when there is none.
 */
export async function companyClipShown(requestId: string, captureId: string, session: FirebaseFirestore.DocumentData | undefined,
  read: (ref: FirebaseFirestore.DocumentReference) => Promise<FirebaseFirestore.DocumentData | undefined>): Promise<CompanyClipShown | null> {
  const { storedCompanyClip } = await import("./websiteCompanyClip");
  const { isWebsiteCaptureId } = await import("./websiteCaptureIdentity");
  const own = storedCompanyClip(session, captureId);
  if (own) return { captureId, clip: own };
  let current = captureId;
  for (let step = 0; step < EARLIER_CLIP_STEPS && db && current.startsWith("supplement-"); step++) {
    const link = await read(db.collection("captureSupplements").doc(current));
    const parent = link?.supplement?.parent_capture_id;
    if (link?.requestId !== requestId || link?.captureId !== current || typeof parent !== "string" || parent === current
      || !isWebsiteCaptureId(requestId, `site-${requestId}`, parent)) return null;
    const clip = storedCompanyClip(await read(db.collection("captureUploadSessions").doc(parent)), parent);
    if (clip) return { captureId: parent, clip };
    current = parent;
  }
  return null;
}

/** The card image route, when the site approved a thumbnail with its card. */
/** What a job's thumbnail is (`jobThumbnail.ts`): a render of its simulation, or a frame of its video. */
export function thumbnailSourceOf(record: RecordLike): "simulation_render" | "company_clip_frame" {
  return (record as { public_task_listing?: { thumbnailSource?: unknown } } | null | undefined)?.public_task_listing?.thumbnailSource
    === "simulation_render" ? "simulation_render" : "company_clip_frame";
}

/** A render of the simulation is not shown while simulation is switched off (owner, 2026-12-24). */
export function thumbnailHidden(record: RecordLike): boolean {
  return !simulationOn() && thumbnailSourceOf(record) === "simulation_render";
}

export function taskThumbnailUrl(id: string, record: RecordLike): string | null {
  if (thumbnailHidden(record)) return null;
  const digest = (record as { public_task_listing?: { thumbnailDigest?: unknown } } | null | undefined)
    ?.public_task_listing?.thumbnailDigest;
  return typeof digest === "string" && /^[a-f0-9]{64}$/.test(digest)
    ? thumbnailAddress(id, digest) : null;
}

const POLICY_INTERFACE_SUMMARIES: Record<string, { robot: "droid_franka" | "team_declared"; summary: string }> = {
  "dreamlabs_dream1.v1": { robot: "team_declared",
    summary: "Your configured dual-arm robot and Dream account model: overview and two wrist views at 5 Hz, measured arm poses and the instruction in; independent end-effector poses and gripper commands at 20 Hz, executed by the 60 Hz simulator controller." },
  "openpi_droid_https.v1": { robot: "droid_franka",
    summary: "Fullshift's simulated DROID Franka with a Robotiq 2F-85: two 224×224 views, joint and gripper state and the instruction in; joint-position action chunks out." },
  "blueprint_policy_https.v1": { robot: "team_declared",
    summary: "Your own robot of any form (fixed or free base) and cameras, declared as a robot manifest with its USD model: your cameras, joint positions and velocities, gripper closure and base state in; a position per joint (a velocity per wheel) and gripper closure out, at 15, 30, 60 or 120 Hz." },
};

/**
 * The job's team evaluation terms from the Pipeline's published offer, or null
 * when the scene does not offer one yet. Only what a team needs to prepare:
 * the instruction, the scored families and their bounds, and the policy
 * interfaces. Never the site's geometry, and never a cell's draw.
 */
export function teamEvaluationTerms(record: RecordLike): TeamEvaluationTerms | null {
  const offer = (record as { agent_execution_offer?: { team_evaluation?: Record<string, any> } } | null | undefined)
    ?.agent_execution_offer?.team_evaluation;
  const contract = offer?.contract;
  if (!offer || !contract || typeof contract.instruction !== "string") return null;
  const bounds = contract.scored?.parameter_bounds && typeof contract.scored.parameter_bounds === "object"
    ? Object.fromEntries(Object.entries(contract.scored.parameter_bounds as Record<string, unknown>)
      .filter((entry): entry is [string, [number, number]] => Array.isArray(entry[1]) && entry[1].length === 2
        && entry[1].every(value => typeof value === "number" && Number.isFinite(value))).slice(0, 16)) : {};
  const interfaces = Array.isArray(contract.policy_interfaces) ? contract.policy_interfaces : [];
  return {
    instruction: contract.instruction.slice(0, 1000),
    taskKind: String(contract.task_kind || ""),
    scored: { available: offer.scored?.available === true,
      reason: typeof offer.scored?.reason === "string" ? offer.scored.reason : null,
      episodes: Number(offer.scored?.episodes) || 0, families: Array.isArray(contract.scored?.families)
      ? contract.scored.families.map(String).slice(0, 16) : [], parameterBounds: bounds },
    policyInterfaces: interfaces.map((row: Record<string, unknown>) => String(row.policy_interface_id || ""))
      .filter((key: string) => key in POLICY_INTERFACE_SUMMARIES)
      .map((key: string) => ({ policyInterfaceId: key, ...POLICY_INTERFACE_SUMMARIES[key] })),
  };
}
