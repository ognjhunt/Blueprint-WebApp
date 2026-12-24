import { destinationPictureUrl } from "../utils/websiteDestinationPicture";
import { appOrigin } from "../utils/appOrigin";
import { placeKindOf } from "../utils/taskTargetChoiceContract";
import { readJobFacts } from "../utils/jobFacts";
import { robotPreferenceOf } from "../../client/src/lib/robotPreference";
import { openToOf } from "../../client/src/lib/openTo";
import { jobDatesOf } from "../utils/jobDates";
import { visitRulesOf } from "../utils/siteVisit";
import { SITE_VISIT_FAILED, SITE_VISIT_INVALID, SITE_VISIT_REFUSALS } from "../../client/src/lib/siteVisit";
import { JOB_DESCRIPTION_MAX_LENGTH, JOB_DESCRIPTION_TOO_LONG } from "../../client/src/lib/jobDescriptionLimit";
import { DESCRIBED_JOB_AUTHORITY_VERSIONS, publicPageStatementVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { SITE_REPLY_ONLY_CONTACT_DETAILS } from "../../client/src/lib/companiesRead";
import { jobReadingOf } from "../utils/siteRobotFit";
import { jobBriefOfRecord, jobBriefPending, jobDrawingOfRecord, requestJobBrief, siteJobBriefOf, successRuleDraftOfRecord } from "../utils/jobBrief";
import { siteJobBriefPayload } from "../../client/src/lib/jobBrief";
import { loadFirstLookWords } from "../utils/firstLookTable";
import { INTRODUCTION_FAILED, INTRODUCTION_REFUSAL_SENTENCES, INTRODUCTION_STATEMENT_CHANGED, isIntroductionStatementVersion,
  isIntroductionRefusalReason, SITE_PROOF_REQUIRED, SITE_PROOF_REQUIRED_CODE, type IntroductionRefusalReason } from "../../client/src/lib/siteIntroductions";
import { addressProofCookieFor, addressProofCookieOptions, browserHoldsSiteProof, siteProofCookieFor, siteProofCookieOptions,
  siteProofHolds } from "../utils/siteProof";
import { siteWalkthroughIdentity } from "../utils/siteWalkthrough";
import { isWebsiteCaptureId } from "../utils/websiteCaptureIdentity";
import { loadCurrentSiteAdvisory } from "../utils/siteAssessmentPublic";
import { largeVideoAskOutcome, projectAtlasPreparationOutcome } from "../utils/taskPreparationOutcome";
import { closeWebsiteRun, projectWebsiteRunClosure } from "../utils/websiteRunClosure";
import { selectWebsiteAtlasPreview } from "../utils/websiteAtlasPreview";
import type { TaskOutcome } from "../../client/src/types/taskOutcome";
/**
 * The brief an operator reads, and the confirmation that makes it binding.
 *
 * ## Why the signed capture link is the credential here too
 *
 * There is no account, deliberately. The same signed link that opens the camera
 * opens the brief, because they are two things the same person does about the
 * same submission, and a password between them would be a toll on someone who
 * has already proved they hold the link we sent to their address.
 *
 * That is also why this route never takes a request id directly: the token
 * names the submission, and a caller cannot ask about one they were not sent.
 *
 * ## What a confirmation is
 *
 * An attestation. `confirmBrief` writes the gate answers as `operator_stated`,
 * which is the provenance that lets a verdict stand — so this is the one call
 * on the site side that can move a submission from "our reading of your
 * evidence" to "your answers". It is the replacement for the six-question
 * screen, and it is a smaller act because we did the reading first.
 */

import { Router, type Request, type Response } from "express";
import { readSiteClarification, submitSiteClarification } from "../utils/siteTaskClarifications";
import { z } from "zod";
import { csrfProtection } from "../middleware/csrf";
import { STOPPED_EARLY_REASON_CODES, STOPPED_ENDING_CODES } from "../../client/src/lib/deploymentRecord";
import { PROBLEM_INVALID, PROBLEM_REFUSED, pressProblemFor, problemBodyComplete, problemBodySchema, type ProblemRefusal } from "../utils/deploymentProblems";
import { REVIEW_INVALID, REVIEW_REFUSED, siteReviewBodySchema, type ReviewRefusal } from "../utils/deploymentReviews";

import { logger } from "../logger";
import { captureUploadUrlFor, filmLinkFor, requestIdFromExpiredCaptureUploadToken, verifyCaptureUploadToken } from "../utils/captureUploadToken";
import { jobOutsideApprovedRegion } from "../utils/descriptionAuthority";
import {
  BriefSummaryRequiredError,
  BriefPilotScopeLockedError,
  confirmBrief,
  confirmedAtSubmission,
  getBrief,
  isPlaceholderSummary,
  nameUnnamedTask,
  reviseBriefTask,
  type SiteTaskBriefRecord,
} from "../utils/siteTaskBrief";
import {
  REQUESTED_ITEM_SHOTS,
  deriveItemInventory,
  getItemInventory,
  presentInventory,
  removeItem,
  initializeItemInventory,
  upsertItem,
} from "../utils/taskItemInventory";
import {
  MeasurementInputError,
  MeasurementRevisionConflict,
  getMeasurements,
  measurementSaveSchema,
  presentMeasurements,
  saveMeasurements,
} from "../utils/siteTaskMeasurements";
import { gateFields } from "../../client/src/data/siteTaskQualification";
import { assessReadiness } from "../../client/src/lib/siteTaskReadiness";
import {
  projectTaskStatus,
  safeSceneViewUrl,
  taskStatusInputFrom,
} from "../utils/taskStatusProjection";
import { loadCurrentWebsitePreparationStatus } from "../utils/websitePreparationStatus";
import { answerTaskTargetChoice, currentTaskTargetChoiceAnswer, currentPlaceAnswer, taskTargetSelection } from "../utils/websiteTaskTargetChoice";
import { taskTargetChoiceRequestSchema } from "../utils/taskTargetChoiceContract";
import { decideOwnerSuccessProposal, loadOwnerSuccessView, ownerSuccessDecisionRequestSchema } from "../utils/websiteOwnerSuccessConfirmation";
import { websitePreparationOverdue } from "../utils/websitePreparationWatch";
import { loadWebsiteSceneProgression } from "../utils/websiteSceneProgression";
import { storedCompanySimulation } from "../utils/websiteCompanySimulation";
import { storedCompanyClip } from "../utils/websiteCompanyClip";
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { simulationContentsOf } from "../../client/src/lib/simulationContents";

/** What the capture's delivered package holds, or null when none is stored and verified. */
const deliveredSimulationContents = (session: Record<string, any> | undefined, captureId: string) => {
  const stored = storedCompanySimulation(session, captureId);
  return stored ? simulationContentsOf(stored) : null;
};
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { isInternalTestJob, loadIsInternalTestJob } from "../utils/internalTestJob";
import { deliverOutboxRow, enqueueOutbox } from "../utils/captureOutbox";
import { trackBackgroundWork } from "../utils/gracefulShutdown";
import { decryptFieldValue } from "../utils/field-encryption";
import { taskBriefUnclear, UNCLEAR_BRIEF_ASK } from "../utils/siteTaskScope";
import type { SiteTaskTriageSummary } from "../types/inbound-request";
import { footageArrivedBeforeAccount, savedWalkthrough } from "../utils/siteWalkthrough";
import { projectWebsiteCaptureRights } from "../utils/websiteCaptureRights";
import { handoffEmailValid, sendFilmLinkHandoff } from "../utils/filmLinkHandoff";
import { takeSiteLinkEmail } from "../utils/siteLinkEmailLimit";
import { changeJobContactEmail, emailedLinkProves, firstEmailHeld, releaseHeldFirstEmails, sendJobLinkAgain } from "../utils/siteLinkEmail";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "../../client/src/lib/emailAddress";
import { CHANGE_EMAIL_FAILED, CHANGE_EMAIL_REFUSALS, PROOF_CODE_FAILED, PROOF_CODE_REFUSALS } from "../../client/src/lib/jobLinkEmail";
import { loadSceneScreening } from "../utils/sceneScreening";
import { teamJobAccess } from "../utils/teamJobAccess";
import { passMarkForJob } from "../utils/pilotRecommendationEvidence";
import { FOLLOW_UP_IDS, FOLLOW_UP_QUESTIONS, selectFollowUps, type FollowUpId } from "../utils/siteTaskFollowUp";
import { createSiteClaimToken } from "../utils/request-review-auth";
import { disclosedUnknownGates, gateAnswersOnFile } from "../utils/gateAnswersOnFile";
import { bookingUrl } from "../utils/bookingLink";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "../utils/emailLayout";
import { storedWebsiteScenePreview, websiteScenePreviewViewerUrl } from "../utils/websiteScenePreview";
import { sceneScreenGateEnded } from "../utils/sceneScreenGate";
import { taskStatementNeeded } from "../utils/jobSentenceWait";
import { YOUR_JOBS_SENT } from "../../client/src/lib/siteJobs";
import { registerSiteTextAlertRoutes } from "./site-text-alerts";
import { textAlertsEnabled, textAlertsViewOf, TEXT_ALERTS_FIELD } from "../utils/textAlerts";

const router = Router();
// Optional text alerts (owner, 2026-11-28): every route 404s while the feature is off. Before the token middleware, so a
// bare path such as `/find-by-phone` is never read as a job link.
registerSiteTextAlertRoutes(router);

// Status and same-inbox renewal remain inspectable after withdrawal. Every
// other signed-link operation reads or derives capture material, or changes
// its review. Mixed-source brief/item data cannot safely be separated here.
router.use("/:token", async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  // A company's icon answers a withdrawn job with the same bare 404 as any other refusal (`/offer-marks/:offerRef`).
  // Accept and "Request this deployment" read no capture material and refuse a withdrawn job themselves, in words about
  // the job with their reason (stress test lane E, finding E-7: this guard said "your video" on a job with none, and the
  // card fell back to "Try again shortly").
  if (req.path === "/status" || req.path === "/fresh-link" || req.path.startsWith("/offer-marks/")
    || req.path.startsWith("/offer-profiles/") || (req.method === "POST" && (req.path === "/pilot-requests" || req.path === "/introductions")))
    return next();
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return next(); // Existing handlers retain invalid/scope errors.
  try {
    // One read of the job: its rights, and whether it is there at all (below).
    if (!db) throw new Error("website_capture_rights_store_unavailable");
    const snapshot = await db.collection("inboundRequests").doc(payload.requestId).get();
    const rights = projectWebsiteCaptureRights(snapshot.exists ? snapshot.data() : undefined);
    if (rights.consent_revoked) return res.status(409).json({
      code: "capture_processing_not_authorized",
      error: "You withdrew permission to use your video, so this job can't be changed. Email hello@tryblueprint.io if you need help.",
    });
    // A genuine link to a job that is not there (its records deleted, or never made): nothing is read from it, written for
    // it or sent, and the answer is 404 (stress test I-12, owner-approved 2026-11-30: follow-up answers, items and the
    // filming link's counter were written again, and two routes answered 503). "Your jobs" answers the same whatever
    // happens, so a press tells nobody whether a job is there; it writes nothing for a job that is not.
    if (req.path !== "/your-jobs" && !snapshot.exists)
      return res.status(404).json({ code: "request_missing", error: "We can't find a job for this link." });
    return next();
  } catch {
    return res.status(503).json({ code: "capture_authorization_unavailable",
      error: "Recording permission could not be checked. Keep your original files and try again shortly." });
  }
});

/** Closing a run preserves its recording and rights; it grants no resume authority. */
router.post("/:token/run-closure", csrfProtection, async (req, res) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner") return res.status(403).json({ code: "run_closure_owner_required" });
  if (!z.object({ decision: z.literal("conservative_abstention"), confirmed: z.literal(true) }).strict().safeParse(req.body).success)
    return res.status(400).json({ code: "run_closure_decision_required" });
  try {
    const closure = await closeWebsiteRun(payload.requestId, payload.captureId);
    return res.json({ accepted: true, closure });
  } catch (error) {
    const code = error instanceof Error ? error.message : "website_run_closure_unavailable";
    const conflict = ["website_run_request_missing", "website_run_source_unavailable", "website_run_source_changed",
      "website_run_closure_invalid"].includes(code);
    return res.status(conflict ? 409 : 503).json({ code: conflict ? code : "website_run_closure_unavailable" });
  }
});


router.get("/:token/clarification", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token));
  if (!payload) return res.status(404).json({ error: "This link has expired." });
  if (payload.scope !== "owner") return res.status(403).json({ error: "Use the owner's link to answer questions." });
  if (req.query.mode !== undefined && req.query.mode !== "assessment") return res.status(400).json({ error: "Invalid question mode." });
  try { return res.json(await readSiteClarification(payload.requestId, req.query.mode === "assessment" ? "assessment" : undefined)); }
  catch { return res.status(503).json({ error: "Questions could not be loaded. Please retry." }); }
});
router.post("/:token/clarification", async (req, res) => {
  const payload = verifyCaptureUploadToken(String(req.params.token));
  if (!payload) return res.status(404).json({ error: "This link has expired." });
  if (payload.scope !== "owner") return res.status(403).json({ error: "Use the owner's link to answer questions." });
  const parsed = z.object({ revision: z.string().regex(/^[a-f0-9]{64}$/), explanation: z.string().trim().min(1).max(4000), mode: z.literal("assessment").optional() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please write an answer (1–4000 characters)." });
  try { return res.json(await submitSiteClarification(payload.requestId, parsed.data.revision, parsed.data.explanation, parsed.data.mode)); }
  catch (error) { return res.status(error instanceof Error && error.message === "clarification_revision_changed" ? 409 : 503)
    .json({ error: "The questions may have changed. Reload this page and try again." }); }
});

/** The site confirms or corrects the guessed object to move; "none of these" leads to the same-job walkthrough update. */
router.post("/:token/task-target-choice", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "task_target_choice_owner_required",
    error: "Open the owner's job link to answer this question." });
  const parsed = z.object({ questionDigest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    choice: taskTargetChoiceRequestSchema }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ code: "task_target_choice_invalid", error: "Confirm our pick, choose another object, or None of these." });
  try {
    const request = await readRequestForStatus(verified.requestId, verified.captureId, verified.sceneId);
    if (!request || request.captureRights.consent_revoked)
      return res.status(409).json({ code: "task_target_choice_unavailable", error: "This job can no longer be prepared from its recording." });
    const captureId = request.active_capture_id ?? verified.captureId;
    const answer = await answerTaskTargetChoice(verified.requestId, captureId, parsed.data);
    return res.json({ ok: true, choice: answer.choice.kind });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "task_target_choice_question_changed" || code === "task_target_choice_candidate_unknown")
      return res.status(409).json({ code, error: "This question has changed. Refresh your job to see the current one." });
    if (code === "task_target_choice_already_answered")
      return res.status(409).json({ code, error: "You already answered this question. Refresh your job to see where it stands." });
    logger.error({ error, requestId: verified.requestId }, "Could not record a task object choice");
    return res.status(503).json({ code: "task_target_choice_unavailable", error: "Your answer could not be saved. Try again shortly." });
  }
});

/**
 * The owner confirms the job's proposed success thresholds, or says they are
 * wrong with a typed reason (which holds the job). Owner link only; no number
 * is a field, so nothing here can change a threshold.
 */
router.post("/:token/success-thresholds", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "success_thresholds_owner_required",
    error: "Open the owner's job link to confirm how success is judged." });
  const parsed = ownerSuccessDecisionRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ code: "success_thresholds_invalid",
    error: "Confirm these goals, or say what is wrong with them." });
  try {
    const request = await readRequestForStatus(verified.requestId, verified.captureId, verified.sceneId);
    if (!request || request.captureRights.consent_revoked)
      return res.status(409).json({ code: "success_thresholds_unavailable", error: "This job can no longer be prepared from its recording." });
    // Switched off (owner, 2026-12-24): the goals only judge a simulation, and confirming them lets the Pipeline score one.
    if (!simulationOn())
      return res.status(409).json({ code: "success_thresholds_unavailable", error: "This question is closed. Refresh your job to see where it stands." });
    const captureId = request.active_capture_id ?? verified.captureId;
    const decision = await decideOwnerSuccessProposal(verified.requestId, captureId, parsed.data);
    if (decision.decision === "held")
      logger.warn({ requestId: verified.requestId, reason: decision.reason }, "Site owner held the job's success thresholds");
    return res.json({ ok: true, decision: decision.decision, reason: decision.reason, decidedAt: decision.decided_at });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "website_owner_success_proposal_changed")
      return res.status(409).json({ code, error: "These goals have changed. Refresh your job to see the current ones." });
    if (code === "website_owner_success_already_confirmed")
      return res.status(409).json({ code, error: "You already confirmed these goals. Refresh your job to see where it stands." });
    if (code === "website_owner_success_capture_withdrawn" || code === "website_owner_success_consent_revoked")
      return res.status(409).json({ code, error: "This job can no longer be prepared from its recording." });
    logger.error({ error, requestId: verified.requestId }, "Could not record a success-threshold decision");
    return res.status(503).json({ code: "success_thresholds_unavailable", error: "Your answer could not be saved. Try again shortly." });
  }
});

/** Answer one company's current question from the site's private owner link. */
router.post("/:token/clarifications", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified || verified.scope !== "owner")
    return res.status(403).json({ error: "Open the owner's job link to answer this question." });
  const { SITE_CLARIFICATION_LIMIT } = await import("../../client/src/lib/companyResponses");
  const body = z.object({ alias: z.string().regex(/^[A-Z]{1,3}$/), questionId: z.string().regex(/^[a-f0-9]{64}$/),
    answer: z.string().trim().min(2).max(SITE_CLARIFICATION_LIMIT) }).strict().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Enter a short answer about the job." });
  try {
    const { answerCompanyQuestion } = await import("../utils/jobClarifications");
    const result = await answerCompanyQuestion({ jobId: verified.requestId, ...body.data });
    // The reply as the company reads it, or `pending` while its names and contact details are being taken out.
    if (result.status === "saved") return res.json({ ok: true, answer: result.answer, ...(result.answer === null ? { pending: true } : {}) });
    if (result.status === "needs_detail") return res.status(400).json({ error: "Add a detail about the job, such as a size, rate, or requirement." });
    if (result.status === "only_contact_details") return res.status(400).json({ error: SITE_REPLY_ONLY_CONTACT_DETAILS });
    return res.status(409).json({ error: "This question is no longer open. Refresh the job to see the latest responses." });
  } catch {
    return res.status(503).json({ error: "Your answer could not be saved. Please try again." });
  }
});

/** Introduce the site to one eligible company by alias. The signed owner link is required. */
router.post("/:token/introductions", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "introduction_owner_required",
    error: "Open the owner's job link to ask for this." });
  const body = z.object({ alias: z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/),
    statementVersion: z.string().trim().max(100).optional(),
    // The time of the company's answer shown beside the button (`requestIntroduction`).
    answerAtIso: z.string().trim().max(40).optional() }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "introduction_invalid", error: "Press the button beside the company on your job page." });
  // Pressing the button is the agreement its sentence records (planner, 18:25Z): a page without a recorded sentence is
  // refused before anything is recorded, and one with another wording than this job's (an old tab) inside
  // `requestIntroduction`, which knows which sentence is true for the job (2026-11-24).
  if (!isIntroductionStatementVersion(body.data.statementVersion))
    return res.status(409).json({ ok: false, code: "introduction_statement_changed", error: INTRODUCTION_STATEMENT_CHANGED });
  const alias = body.data.alias.replace(/^Company /, "");
  try {
    // Only the browser that opened a link we emailed to the job's address presses for it (owner, 2026-11-30; `siteProof.ts`).
    if (!await siteProofHolds(req, verified.requestId))
      return res.status(403).json({ ok: false, code: SITE_PROOF_REQUIRED_CODE, error: SITE_PROOF_REQUIRED });
    const { requestIntroduction } = await import("../utils/jobIntroductions");
    const result = await requestIntroduction({ requestId: verified.requestId, alias, actor: "site",
      statementVersion: body.data.statementVersion, answerAtIso: body.data.answerAtIso });
    if (result.ok) return res.json({ ok: true, introducedAtIso: result.introducedAtIso });
    if ((result.reason as string) === "statement_not_current")
      return res.status(409).json({ ok: false, code: "introduction_statement_changed", error: INTRODUCTION_STATEMENT_CHANGED,
        ...(isIntroductionStatementVersion(result.statementVersion) ? { statementVersion: result.statementVersion } : {}) });
    let reason: IntroductionRefusalReason = isIntroductionRefusalReason(result.reason) ? result.reason : "not_listed";
    // A withdrawn job is said for good, never "right now" (review S8).
    if (reason === "not_listed") {
      const record = (await db?.collection("inboundRequests").doc(verified.requestId).get().catch(() => null))?.data();
      if (record) {
        const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
        if (projectWebsiteCaptureRights(record).consent_revoked || record.capture_withdrawal) reason = "withdrawn";
      }
    }
    return res.status(409).json({ ok: false, code: "introduction_refused", reason, error: INTRODUCTION_REFUSAL_SENTENCES[reason] });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record an introduction");
    return res.status(503).json({ ok: false, code: "introduction_unavailable", error: INTRODUCTION_FAILED });
  }
});

/**
 * "Request this pilot" (owner, 2026-11-28): the site asks one company for the pilot its offer describes. The signed owner
 * link is required, as for Accept. The press carries the offer's opaque reference (never a company id) and the version of
 * the introduction sentence shown beside the button, which is recorded for the introduction made when the company
 * confirms (`requestPilot`). A second press changes nothing.
 */
router.post("/:token/pilot-requests", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "pilot_request_owner_required",
    error: "Open the owner's job link to ask for this." });
  const { PILOT_REQUEST_FAILED, PILOT_REQUEST_REFUSAL_SENTENCES } = await import("../../client/src/lib/pilotOffers");
  // With the revision of the offer the page showed (finding E-6); a page without one is refused as the offer changed.
  const body = z.object({ offerRef: z.string().regex(/^p-[a-f0-9]{32}$/), statementVersion: z.string().trim().max(100),
    offerRevision: z.string().trim().max(100).optional() }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "pilot_request_invalid", error: "Press the button beside the deployment offer on your job page." });
  if (!isIntroductionStatementVersion(body.data.statementVersion))
    return res.status(409).json({ ok: false, code: "pilot_request_refused", reason: "statement_not_current",
      error: PILOT_REQUEST_REFUSAL_SENTENCES.statement_not_current });
  try {
    // As for Accept: only the browser that opened a link we emailed to the job's address (`siteProof.ts`).
    if (!await siteProofHolds(req, verified.requestId))
      return res.status(403).json({ ok: false, code: SITE_PROOF_REQUIRED_CODE, error: SITE_PROOF_REQUIRED });
    const { requestPilot } = await import("../utils/pilotOffers");
    const result = await requestPilot({ requestId: verified.requestId, offerRef: body.data.offerRef, statementVersion: body.data.statementVersion,
      offerRevision: body.data.offerRevision, siteProofHeld: true });
    // The site accepted an offer the company sent, or the company introduces as soon as a site asks: the introduction
    // was made now, or the sentence says why not.
    // A refusal with no sentence of its own (an introduction the gate cancelled, for its reason) carries none: the card
    // then reads its own line for an introduction that was not made.
    if (result.ok && result.introduced !== undefined) return res.json({ ok: true, requestedAtIso: result.requestedAtIso,
      introduced: result.introduced, ...(result.introducedAtIso ? { introducedAtIso: result.introducedAtIso } : {}), ...(result.refusal ? { refusal: result.refusal,
        ...(result.refusal === "statement_not_current" ? { error: PILOT_REQUEST_REFUSAL_SENTENCES.statement_not_current }
          : isIntroductionRefusalReason(result.refusal) ? { error: INTRODUCTION_REFUSAL_SENTENCES[result.refusal] } : {}) } : {}) });
    if (result.ok) return res.json({ ok: true, requestedAtIso: result.requestedAtIso });
    return res.status(409).json({ ok: false, code: "pilot_request_refused", reason: result.reason,
      error: PILOT_REQUEST_REFUSAL_SENTENCES[result.reason],
      ...(result.statementVersion && isIntroductionStatementVersion(result.statementVersion) ? { statementVersion: result.statementVersion } : {}) });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record a pilot request");
    return res.status(503).json({ ok: false, code: "pilot_request_unavailable", error: PILOT_REQUEST_FAILED });
  }
});

/**
 * A company's own website icon beside its deployment offer (owner, 2026-11-28; `companyMark.ts`), served from Fullshift so
 * the site's browser never calls the company's server. The same link checks as the status read (an owner link, the
 * job's permission not withdrawn), the opaque `offerRef` resolved as the request route resolves it, and an answer only
 * for an offer the status read shows this job right now with `mark` (published, fits, company may offer, statement
 * names the icon, a copy for the website's current host) whose stored digest is the one the page was given. Anything
 * else is a bare 404. No company id in the URL or any header.
 */
router.get("/:token/offer-marks/:offerRef", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const notFound = () => res.status(404).end();
  try {
    const verified = verifyCaptureUploadToken(String(req.params.token || ""));
    const offerRef = String(req.params.offerRef || "");
    if (!verified || verified.scope !== "owner" || !/^p-[a-f0-9]{32}$/.test(offerRef)) return notFound();
    const [brief, request] = await Promise.all([getBrief(verified.requestId),
      readRequestForStatus(verified.requestId, verified.captureId, verified.sceneId)]);
    if (!request || request.captureRights.consent_revoked) return notFound();
    const payload = request.active_capture_id ? { ...verified, captureId: request.active_capture_id } : verified;
    const walkthrough = await savedWalkthrough(payload);
    if (!walkthrough) return notFound();
    const params: StatusAnswerParams = { requestId: verified.requestId, request: request.answerSource, brief,
      videoReceived: walkthrough.received, robotFit: null };
    const offers = await siteOffersFor(params, await siteOfferScope(params));
    const digest = offers?.offers.find(offer => offer.offerRef === offerRef)?.mark?.digest;
    if (!digest) return notFound();
    const { COMPANY_MARK_HEADERS, companyMarkBytesForOffer } = await import("../utils/companyMark");
    const bytes = await companyMarkBytesForOffer(verified.requestId, offerRef, digest);
    if (!bytes) return notFound();
    res.status(200).set({ ...COMPANY_MARK_HEADERS, "Content-Length": String(bytes.length) });
    return res.end(bytes);
  } catch (error) {
    logger.warn({ error }, "A company's icon could not be served; the page shows its initials");
    return notFound();
  }
});

/**
 * The company behind one deployment offer on this job (spec 10): its page, opened from the offer card's company name and
 * from an applicant row that has an offer. The same link checks as the icon above (an owner link, the job's permission
 * not withdrawn) and only for an offer the status read shows this job right now (`siteOffersFor`); anything else is a
 * bare 404. The offer's terms and button are the card's own, already on the page: this adds the company's header, and,
 * for a company listed under the offer statement that says so, the jobs it takes, where it works, its robots, its own
 * past work and what sites marked on Fullshift (`companyProfiles.ts`). No company id in the URL or the answer.
 */
router.get("/:token/offer-profiles/:offerRef", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const notFound = () => res.status(404).json({ error: "Not found." });
  try {
    const verified = verifyCaptureUploadToken(String(req.params.token || ""));
    const offerRef = String(req.params.offerRef || "");
    if (!verified || verified.scope !== "owner" || !/^p-[a-f0-9]{32}$/.test(offerRef)) return notFound();
    const [brief, request] = await Promise.all([getBrief(verified.requestId),
      readRequestForStatus(verified.requestId, verified.captureId, verified.sceneId)]);
    if (!request || request.captureRights.consent_revoked) return notFound();
    const payload = request.active_capture_id ? { ...verified, captureId: request.active_capture_id } : verified;
    const walkthrough = await savedWalkthrough(payload);
    if (!walkthrough) return notFound();
    const params: StatusAnswerParams = { requestId: verified.requestId, request: request.answerSource, brief,
      videoReceived: walkthrough.received, robotFit: null };
    const offers = await siteOffersFor(params, await siteOfferScope(params));
    const shown = offers?.offers.find(offer => offer.offerRef === offerRef);
    if (!shown) return notFound();
    const { companyMarkUrl } = await import("../../client/src/lib/pilotOffers");
    const { siteOfferProfile } = await import("../utils/companyProfiles");
    const profile = await siteOfferProfile(verified.requestId, offerRef,
      shown.mark ? companyMarkUrl(String(req.params.token), offerRef, shown.mark.digest) : null);
    if (!profile) return notFound();
    return res.json({ profile });
  } catch (error) {
    logger.warn({ error }, "A company's page could not be read for a site");
    return res.status(503).json({ error: "This company's page could not be loaded. Go back to your job and try again." });
  }
});

/**
 * After an introduction, the site marks how it went: a visit happened, a pilot was agreed (or takes the mark back).
 * The signed owner link is required, as for the introduction itself.
 */
router.post("/:token/introductions/progress", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "introduction_owner_required",
    error: "Open the owner's job link to mark this." });
  const body = z.object({ alias: z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/), step: z.enum(["visit", "pilot"]),
    done: z.boolean() }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "introduction_progress_invalid", error: "Press the button beside the company on your job page." });
  try {
    const { markIntroductionProgress } = await import("../utils/jobIntroductions");
    const result = await markIntroductionProgress({ requestId: verified.requestId, ...body.data, alias: body.data.alias.replace(/^Company /, "") });
    if (result.ok) return res.json({ ok: true, progress: result.progress });
    return res.status(409).json({ ok: false, code: "introduction_progress_refused", reason: result.reason,
      error: result.reason === "withdrawn" ? "This job was withdrawn." : "You can mark this once you and this company have agreed to meet." });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record how an introduction went");
    return res.status(503).json({ ok: false, code: "introduction_progress_unavailable", error: "That could not be saved. Please try again." });
  }
});

/** The job page's link to its scene preview in the vendored viewer, held to the same rule as a world link. */
/**
 * The site's answer to a company's final terms (owner, 2026-12-08): agree, ask for a change or not going ahead. The signed
 * owner link is required, exactly as for the marks after a meeting (`/introductions/progress`): no other gate.
 */
router.post("/:token/final-terms/answer", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "final_terms_owner_required", error: "Open the owner's job link to answer this." });
  const alias = z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/);
  const body = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("agree"), alias, n: z.number().int().positive(), statementVersion: z.string().trim().max(100) }).strict(),
    z.object({ kind: z.literal("change"), alias, n: z.number().int().positive(), note: z.string().trim().min(1).max(1000) }).strict(),
    z.object({ kind: z.literal("decline"), alias, n: z.number().int().positive(), reason: z.string().trim().max(40).optional() }).strict(),
  ]).safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "final_terms_invalid", error: "Press a button on the company's final terms on your job page." });
  try {
    const { answerFinalTerms } = await import("../utils/finalTerms");
    const data = body.data;
    const answer = data.kind === "agree" ? { kind: "agree" as const, statementVersion: data.statementVersion }
      : data.kind === "change" ? { kind: "change" as const, note: data.note }
      : { kind: "decline" as const, reason: (data.reason || null) as never };
    const result = await answerFinalTerms({ requestId: verified.requestId, alias: data.alias.replace(/^Company /, ""), n: data.n, answer });
    if (result.ok) return res.json({ ok: true, answer: result.answer });
    const error = result.reason === "withdrawn" ? "This job was withdrawn."
      : result.reason === "statement" ? "The wording on this page has changed. Reload the page, read it, then press again."
      : result.reason === "not_open" ? "These terms changed. Reload the page to read the company's latest."
      : result.reason === "invalid" ? "Check what you typed and try again." : "You can answer once you and this company have agreed to meet.";
    return res.status(409).json({ ok: false, code: "final_terms_refused", reason: result.reason, error });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record the site's answer to final terms");
    return res.status(503).json({ ok: false, code: "final_terms_unavailable", error: "That could not be saved. Please try again." });
  }
});

/** Once agreed, the site marks "Robots on site", "Doing the job" or "Stopped" with a date; same owner-link rule. */
router.post("/:token/final-terms/mark", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "final_terms_owner_required", error: "Open the owner's job link to mark this." });
  const body = z.object({ alias: z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/),
    state: z.enum(["robot_on_site", "robot_working", "robot_stopped"]), date: z.string().trim().max(10).optional(),
    ending: z.enum(STOPPED_ENDING_CODES).optional(), stoppedReason: z.enum(STOPPED_EARLY_REASON_CODES).optional() }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "final_terms_invalid", error: "Pick a mark and a date." });
  try {
    const { companyIdForAlias, markDeployment } = await import("../utils/finalTerms");
    const companyId = await companyIdForAlias(verified.requestId, body.data.alias.replace(/^Company /, ""));
    if (!companyId) return res.status(409).json({ ok: false, code: "final_terms_refused", reason: "not_met", error: "You can mark this once you and this company have agreed to meet." });
    const result = await markDeployment({ requestId: verified.requestId, companyId, side: "site", state: body.data.state, date: body.data.date,
      ending: body.data.ending, stoppedReason: body.data.stoppedReason });
    if (result.ok) return res.json({ ok: true, atIso: result.atIso });
    return res.status(409).json({ ok: false, code: "final_terms_refused", reason: result.reason,
      error: result.reason === "not_agreed" ? "You can mark this once you have agreed the terms."
        : result.reason === "invalid" ? "Pick a date that is not in the future." : result.reason === "withdrawn" ? "This job was withdrawn."
        : "You have said you are not going ahead." });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record a deployment mark");
    return res.status(503).json({ ok: false, code: "final_terms_unavailable", error: "That could not be saved. Please try again." });
  }
});

const SITE_PROBLEM_REFUSALS: Readonly<Record<Exclude<ProblemRefusal, "invalid">, string>> = { ...PROBLEM_REFUSED,
  not_met: "You can report a problem once you and this company have agreed to meet.",
  not_agreed: "You can report a problem once you have agreed the terms.", withdrawn: "This job was withdrawn." };
/** Once agreed, the site reports a problem, says "We're on it" or marks one fixed (`deploymentProblems.ts`); same owner-link rule. */
router.post("/:token/final-terms/problem", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "final_terms_owner_required", error: "Open the owner's job link to mark this." });
  const body = problemBodySchema.extend({ alias: z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/) }).strict().safeParse(req.body ?? {});
  if (!body.success || !problemBodyComplete(body.data)) return res.status(400).json({ code: "final_terms_invalid", error: PROBLEM_INVALID });
  try {
    const { companyIdForAlias } = await import("../utils/finalTerms");
    const companyId = await companyIdForAlias(verified.requestId, body.data.alias.replace(/^Company /, ""));
    if (!companyId) return res.status(409).json({ ok: false, code: "final_terms_refused", reason: "not_met", error: SITE_PROBLEM_REFUSALS.not_met });
    const result = await pressProblemFor({ requestId: verified.requestId, companyId, side: "site" }, body.data);
    if (result.ok) return res.json({ problems: result.problems });
    if (result.reason === "invalid") return res.status(400).json({ code: "final_terms_invalid", error: PROBLEM_INVALID });
    return res.status(409).json({ ok: false, code: "final_terms_refused", reason: result.reason, error: SITE_PROBLEM_REFUSALS[result.reason] });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record a deployment problem");
    return res.status(503).json({ ok: false, code: "final_terms_unavailable", error: "That could not be saved. Please try again." });
  }
});

/** Sharing and reporting use the same owner link as deployment marks. The alias belongs to this job only. */
router.post("/:token/final-terms/shift", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "final_terms_owner_required", error: "Open the owner's job link to share shifts." });
  const parsed = z.object({ alias: z.string().trim().regex(/^(?:Company )?[A-Z]{1,3}$/) }).passthrough().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose the company you agreed to meet." });
  const { alias: label, ...body } = parsed.data;
  const alias = label.replace(/^Company /, "");
  try {
    const [{ companyIdForAlias }, { pressShift }] = await Promise.all([import("../utils/finalTerms"), import("../utils/deploymentShifts")]);
    const companyId = await companyIdForAlias(verified.requestId, alias);
    if (!companyId) return res.status(409).json({ ok: false, reason: "not_met", error: "Choose the company you agreed to meet." });
    const result = await pressShift({ requestId: verified.requestId, companyId, side: "site", alias }, body);
    return res.status(result.ok ? 200 : result.reason === "invalid" ? 400 : 409).json(result);
  } catch {
    return res.status(503).json({ ok: false, code: "final_terms_unavailable", error: "That could not be saved. Please try again." });
  }
});

const SITE_REVIEW_REFUSALS: Readonly<Record<Exclude<ReviewRefusal, "invalid">, string>> = { ...REVIEW_REFUSED,
  not_met: "You can answer once you and this company have agreed to meet.", withdrawn: "This job was withdrawn." };
/** The end questions, once the deployment stopped or its agreed end passed (`deploymentReviews.ts`); same owner-link rule. */
router.post("/:token/final-terms/review", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "final_terms_owner_required", error: "Open the owner's job link to answer this." });
  const body = siteReviewBodySchema.extend({ alias: z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/) }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "deployment_review_invalid", error: REVIEW_INVALID });
  try {
    const [{ companyIdForAlias }, { recordReview, reviewViewOf }] = await Promise.all([import("../utils/finalTerms"), import("../utils/deploymentReviews")]);
    const companyId = await companyIdForAlias(verified.requestId, body.data.alias.replace(/^Company /, ""));
    if (!companyId) return res.status(409).json({ ok: false, code: "deployment_review_refused", reason: "not_met", error: SITE_REVIEW_REFUSALS.not_met });
    const target = { requestId: verified.requestId, companyId, side: "site" as const };
    const result = await recordReview({ ...target, successRule: body.data.successRule, again: body.data.again, statementVersion: body.data.statementVersion });
    if (result.ok) return res.json({ review: await reviewViewOf(target) });
    if (result.reason === "invalid") return res.status(400).json({ code: "deployment_review_invalid", error: REVIEW_INVALID });
    return res.status(409).json({ ok: false, code: "deployment_review_refused", reason: result.reason, error: SITE_REVIEW_REFUSALS[result.reason] });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record the site's answer to the end questions");
    return res.status(503).json({ ok: false, code: "final_terms_unavailable", error: "That could not be saved. Please try again." });
  }
});

/**
 * The site's side of the site visit (owner, 2026-12-08; `siteVisit.ts`): pick one of the company's times, say none work and
 * suggest others, record a time agreed outside Fullshift, cancel, or answer "Did the visit happen?". The signed owner link is
 * required, exactly as for the marks after a meeting: no other gate.
 */
router.post("/:token/site-visit/:action", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const verified = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verified) return res.status(404).json({ code: "capture_token_invalid", error: "That link is not valid any more." });
  if (verified.scope !== "owner") return res.status(403).json({ code: "site_visit_owner_required", error: "Open the owner's job link to plan a visit." });
  const action = String(req.params.action);
  if (!["pick", "suggest", "record", "cancel", "happened"].includes(action)) return res.status(404).json({ error: "Not found." });
  const body = z.object({ alias: z.string().trim().regex(/^Company [A-Z]{1,3}$|^[A-Z]{1,3}$/), start: z.string().max(40).optional(),
    times: z.unknown().optional(), zone: z.string().max(40).optional(), agreed: z.unknown().optional(), answer: z.enum(["yes", "no"]).optional() }).strict().safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ code: "site_visit_invalid", error: SITE_VISIT_INVALID });
  try {
    const visit = await import("../utils/siteVisit");
    const companyId = await visit.companyIdForAlias(verified.requestId, body.data.alias.replace(/^Company /, ""));
    if (!companyId) return res.status(409).json({ ok: false, code: "site_visit_refused", reason: "not_met", error: SITE_VISIT_REFUSALS.not_met });
    const base = { requestId: verified.requestId, companyId };
    const result = action === "pick" ? await visit.pickVisitTime({ ...base, startIso: body.data.start ?? "" })
      : action === "suggest" ? await visit.suggestVisitTimes({ ...base, times: body.data.times, zone: body.data.zone })
      : action === "record" ? await visit.recordAgreedVisit({ ...base, side: "site", agreed: body.data.agreed })
      : action === "cancel" ? await visit.cancelVisit({ ...base, side: "site" })
      : await visit.answerVisitHappened({ ...base, side: "site", answer: body.data.answer ?? "yes" });
    if (result.ok) return res.json({ ok: true });
    return res.status(result.reason === "invalid" ? 400 : 409).json({ ok: false, code: "site_visit_refused", reason: result.reason,
      error: SITE_VISIT_REFUSALS[result.reason] ?? SITE_VISIT_FAILED });
  } catch (error) {
    logger.error({ error, requestId: verified.requestId }, "Could not record a site visit step");
    return res.status(503).json({ ok: false, code: "site_visit_unavailable", error: SITE_VISIT_FAILED });
  }
});

function scenePreviewViewUrl(requestId: string, captureId: string): string | null {
  const viewer = websiteScenePreviewViewerUrl(requestId, captureId);
  if (!viewer) return null;
  try {
    return safeSceneViewUrl(new URL(viewer, `${appOrigin()}/`));
  } catch {
    return null;
  }
}

/** Just the fields status needs, so this route does not decrypt a whole lead. */
async function readRequestForStatus(requestId: string, captureId = `walkthrough-${requestId}`, sceneId = `site-${requestId}`): Promise<{
  active_capture_id?: string;
  siteTaskGates?: Record<string, string> | null;
  site_task_brief_confirmed_at?: unknown;
  capture_coverage?: {
    covers_scene?: boolean | null;
    missing_coverage?: string[] | null;
    supplement_would_finish?: boolean | null;
  } | null;
  contactEmail?: string | null;
  contactFirstName?: string | null;
  /** Set once the operator has claimed the site into an account. */
  account_owner_uid?: string | null;
  capture_owner_uid?: string;
  capture_owner_bound_at_iso?: string;
  /** When the claim saved the job to that account; absent for a job started signed in. */
  claimed_at_iso?: string | null;
  site_task_triage?: { disposition?: string | null } | null;
  /** The job was filmed after the screen stopped gating (2026-11-11 marker). */
  screenGateEnded?: boolean;
  site_task_scope?: { supported?: unknown; reason?: unknown } | null;
  siteName?: string | null;
  captureRights: ReturnType<typeof projectWebsiteCaptureRights>;
  /** Until when Fullshift can keep working on the job; null when it cannot be read. */
  jobWorkWindow: { untilEpoch: number | null; ended: boolean; endingRecorded?: boolean;
    noGrantWaitingOn?: "site" | "blueprint"; noGrantReason?: "video_over_ingest_limit" } | null;
  visualReconstructionReady: boolean;
  preparationOutcome: TaskOutcome | null;
  ownerClosureOutcome: TaskOutcome | null;
  /** Whether robot teams can see the job and request an evaluation. */
  jobAccess: ReturnType<typeof teamJobAccess> | null;
  recommended: boolean;
  /** The job's own targets, which set the pass mark. */
  workspace_task: { terms?: unknown } | null;
  /** The stored record, server side only, for the site's answer; never sent to the page. */
  answerSource: Record<string, unknown>;
} | null> {
  if (!db) return null;
  const snap = await db.collection("inboundRequests").doc(requestId).get();
  if (!snap.exists) return null;
  const data = snap.data() as Record<string, unknown>;
  const websiteIdentity = siteWalkthroughIdentity(requestId, data);
  // Only an explicitly selected website revision supersedes a website job
  // link. Legacy/app links retain the scene and capture they authenticated.
  const selectedCaptureId = data.active_capture_id === websiteIdentity.captureId
    && isWebsiteCaptureId(requestId, sceneId, captureId) ? websiteIdentity.captureId : captureId;
  const contact = data.contact as { email?: unknown; firstName?: unknown } | undefined;
  // Contact fields may be stored encrypted. Reading only plain strings meant an
  // encrypted address came back null and every email from this route was
  // silently skipped; decrypt first, as the lifecycle notices already do.
  const plain = async (value: unknown) => {
    if (value === null || value === undefined || value === "") return null;
    try { return String(await decryptFieldValue(value as never)).trim() || null; }
    catch { return null; }
  };
  const contactEmail = await plain(contact?.email);
  const contactFirstName = await plain(contact?.firstName);
  const captureRights = projectWebsiteCaptureRights(data);
  const preview = captureRights.derived_scene_generation_allowed
    ? selectWebsiteAtlasPreview(data, selectedCaptureId) : null;
  return {
    active_capture_id: selectedCaptureId,
    captureRights,
    // No date is ever guessed: an unreadable window shows none.
    jobWorkWindow: await import("../utils/websiteSceneSponsorship")
      .then(({ websiteJobWorkWindow }) => websiteJobWorkWindow(data)).catch(() => null),
    visualReconstructionReady: preview?.state === "ready",
    // A closure record that does not read is unknown: the status shows no closure rather than failing the read.
    ownerClosureOutcome: (() => { try { return projectWebsiteRunClosure(data, requestId, selectedCaptureId); } catch { return null; } })(),
    preparationOutcome: largeVideoAskOutcome(data, requestId, selectedCaptureId) ?? projectAtlasPreparationOutcome(preview),
    siteTaskGates: gateAnswersOnFile(data),
    site_task_brief_confirmed_at: data.site_task_brief_confirmed_at,
    capture_coverage: (data.capture_coverage as never) ?? null,
    contactEmail,
    contactFirstName,
    siteName: await plain((data.request as { siteName?: unknown } | undefined)?.siteName),
    account_owner_uid:
      typeof data.account_owner_uid === "string" && data.account_owner_uid
        ? data.account_owner_uid
        : null,
    ...(typeof data.capture_owner_uid === "string" ? {capture_owner_uid: data.capture_owner_uid,
      capture_owner_bound_at_iso: data.capture_owner_bound_at_iso as string} : {}),
    claimed_at_iso: typeof data.claimed_at_iso === "string" ? data.claimed_at_iso : null,
    site_task_triage: (data.site_task_triage as SiteTaskTriageSummary | undefined) ?? null,
    // The screen gates nothing for a job filmed after 2026-11-11: its status follows the outlook, not the screen.
    screenGateEnded: sceneScreenGateEnded(data, requestId),
    // Stored plaintext fields, which is what the access predicate reads.
    jobAccess: await (async () => {
      // Whether the company simulation is stored decides "open" (a job card's Ready); an unreadable session reads as not.
      const companySimulationReady = await Promise.all([import("../utils/websiteCompanySimulation"),
        db.collection("captureUploadSessions").doc(websiteIdentity.captureId).get()])
        .then(([{ storedCompanySimulation }, session]) => Boolean(storedCompanySimulation(session.data(), websiteIdentity.captureId)))
        .catch(() => false);
      try { return teamJobAccess(data, { companySimulationReady }); } catch { return null; }
    })(),
    recommended: Boolean(data.pilot_recommendation),
    workspace_task: (data.workspace_task as { terms?: unknown } | undefined) ?? null,
    site_task_scope: (data.site_task_scope as { supported?: unknown; reason?: unknown } | undefined) ?? null,
    answerSource: data,
  };
}

/**
 * What a confirmed site hears when our screen does not clear it yet.
 *
 * Fullshift builds a scene only for a `qualified` site, so the email, the
 * confirmation response and the task page all say the same thing about the
 * other two verdicts. Null for `qualified`, which proceeds as before.
 */
function screeningOutcome(disposition: string, screenGateEnded = false): {
  headline: string;
  detail: string;
  bookingUrl: string | null;
} | null {
  // A job uploaded after the owner's decision of 2026-11-11: the screen's
  // reading is a note, and holds nothing. Only what is always true is said:
  // the job goes ahead, and a job packet may carry no robot test.
  if (screenGateEnded && disposition === "not_now") {
    return {
      headline: "Noted: one of your answers may affect whether a robot suits this site.",
      detail: "This does not hold up your job. Your job page shows the answer we noted; if it changes, update your job description.",
      bookingUrl: null,
    };
  }
  if (screenGateEnded && disposition === "needs_conversation") {
    return {
      headline: "A few questions about your site are still open.",
      detail: "They do not hold up your job. Answering them in writing below adds them to your job packet; you can "
        + "leave anything you don't know.",
      bookingUrl: null,
    };
  }
  // Older jobs, from before that decision: said as the job page says them, with no call offered and no person
  // reviewing the answers (no person stands between a site's video and an introduction).
  if (disposition === "not_now" && !simulationOn()) {
    return { headline: "Noted: one of your answers may affect whether a robot suits this site.",
      detail: "Your job page shows which one. If it changes, update your job description.", bookingUrl: null };
  }
  if (disposition === "not_now") {
    return {
      headline: "We aren't building a simulation of your site for now, because of one of your answers.",
      detail: "Your job page shows which one. If it changes, update your job description.",
      bookingUrl: null,
    };
  }
  if (disposition === "needs_conversation") {
    return {
      headline: "A few questions about your site are still open.",
      detail: "Answer them in writing below; you can leave anything you don't know.",
      bookingUrl: null,
    };
  }
  return null;
}

/** What a site hears when its brief gives no sentence about the job: the job page's own words (`UNCLEAR_BRIEF_ASK`). */
const BRIEF_UNCLEAR_OUTCOME = { headline: UNCLEAR_BRIEF_ASK.headline,
  detail: `${UNCLEAR_BRIEF_ASK.detail} ${UNCLEAR_BRIEF_ASK.nextStep}`, bookingUrl: null };

/**
 * Whether the site is saved to an account yet, for the owner link only.
 *
 * Confirming the brief is where the operator saves the site to an account:
 * Fullshift spends money on a scene only once a site has one. The claim token
 * lets the confirmation screen attach the site in place; it binds to the
 * submission's own email, so a forwarded owner link still cannot transfer it.
 */
async function siteAccountFor(requestId: string): Promise<{
  claimed: boolean;
  email: string | null;
  claimToken: string | null;
} | null> {
  const request = await readRequestForStatus(requestId).catch(() => null);
  if (!request) return null;
  const claimed = Boolean(request.account_owner_uid);
  return {
    claimed,
    email: request.contactEmail?.toLowerCase() ?? null,
    claimToken: claimed ? null : createSiteClaimToken(requestId),
  };
}

/** The gate ids a client is allowed to answer. Anything else is ignored. */
const GATE_IDS = new Set(gateFields.map((field) => field.id));

const confirmSchema = z
  .object({
    /** Who is confirming. An attestation with nobody behind it is not one. */
    confirmedBy: z.string().trim().min(1).max(200),
    /** Corrections, keyed by gate id. */
    answers: z.record(z.string(), z.string().trim().max(200)).optional(),
    /** Gates they do not know. Recorded as outstanding, never looped on. */
    unknown: z.array(z.string().trim().min(1).max(100)).max(40).optional(),
    /** Optional, as the review form says: an absent value keeps what is on file. */
    successCriteria: z.object({
      successDefinition: z.string().trim().max(1000).nullable(),
      successRate: z.number().finite().min(0).max(100).nullable(),
      cycleTimeSeconds: z.number().finite().positive().max(86400).nullable(),
      unknown: z.boolean(),
    }).strict().refine((value) => value.unknown || Boolean(value.successDefinition)).optional(),
    pilotIntent: z.object({
      pilotConsideration: z.enum(["yes", "subject_to_review", "evaluation_only", "undecided"]),
      deploymentPath: z.enum(["this_site", "multiple_sites", "pilot_only", "undecided"]),
    }).strict().optional(),
    /** The job in the site's own words, as long as the start form takes. Required while the drafted summary is a placeholder. */
    summary: z.string().trim().min(1).max(JOB_DESCRIPTION_MAX_LENGTH).optional(),
  })
  .strict();

/**
 * What to film, in the operator's terms.
 *
 * Derived from the gates the footage can actually settle (`settledByFootage`)
 * rather than from the whole gate list, because a shot list that included "when
 * would you want a robot running" would be asking somebody to point a camera at
 * a business decision.
 *
 * The first item is unconditional: every reconstruction needs the work area
 * whatever the gates say, and a list that could come back empty would leave the
 * camera screen with no instruction at all.
 */
function shotListFor(brief: SiteTaskBriefRecord): { id: string; label: string }[] {
  const items = [{ id: "work-area", label: "The whole work area, from a few steps back" }];

  for (const field of gateFields) {
    if (!field.settledByFootage) continue;
    const label = SHOT_LABELS[field.id];
    if (label) items.push({ id: field.id, label });
  }

  return items;
}

/**
 * One line per gate, phrased as a thing to point a camera at.
 *
 * Separate from the gate's own `question`, which is phrased for someone reading
 * a form. "Between shifts, how much does this work area change?" is not an
 * instruction anybody can act on while filming.
 */
// Every label is a still thing to point a camera at, never an action to film.
// The reconstruction fuses many frames of a *static* scene. The Pipeline erases
// people and moving things from one video of work in progress, but every erased
// pixel is generated, so the job's motion is settled from the brief, not from
// filming it happening. What to film is where the job lives, not the job being done.
const SHOT_LABELS: Record<string, string> = {
  sceneStability: "The equipment and layout, so we can see what is fixed in place",
  taskShape: "Where the job starts and where it ends — the spots, with nothing moving through them",
  objectVariety: "The different items this job handles, if they vary",
  accessWindow: "The space around the station, and how someone gets to it",
  humanProximity: "Where people usually stand or pass — the spots, with no one in frame",
  cycleTime: "The whole stretch the job runs across, end to end, with it stopped",
  lighting: "The area under its normal lighting",
};

/**
 * What the operator is shown.
 *
 * Deliberately omits nothing about our own reasoning: each proposed answer
 * carries what it rests on and why we read it that way, because an answer the
 * operator cannot see the basis of is one they cannot meaningfully correct.
 */
function presentBrief(brief: SiteTaskBriefRecord) {
  return {
    requestId: brief.requestId,
    confirmedBy: brief.confirmedBy,
    summary: brief.summary,
    shotList: shotListFor(brief),
    captureMode: brief.captureMode,
    proposed: brief.proposed.map((answer) => ({
      fieldId: answer.fieldId,
      value: answer.value,
      basis: answer.basis,
      reading: answer.reading,
      ...(answer.confidence !== undefined ? { confidence: answer.confidence } : {}),
      ...(answer.atSeconds !== undefined ? { atSeconds: answer.atSeconds } : {}),
      ...(answer.sourceQuote ? { sourceQuote: answer.sourceQuote } : {}),
    })),
    unresolved: brief.unresolved,
    draftedFrom: brief.draftedFrom,
    confirmedAtIso: brief.confirmedAtIso,
    // The site confirmed this task when it submitted it; `confirmedBy` is then
    // the submitter's identity on the job, not a name to show back to them.
    confirmedAtSubmission: confirmedAtSubmission(brief),
    // What the operator stated last time, so editing starts from their own
    // answers rather than from our draft.
    operatorAnswers: brief.operatorAnswers ?? null,
    operatorUnknown: brief.operatorUnknown ?? null,
    successCriteria: brief.successCriteria ?? null,
    pilotIntent: brief.pilotIntent ?? null,
  };
}

/**
 * What a film-scope link is shown.
 *
 * A film link is a forwardable credential: the owner hands it to whoever is
 * on the floor, and from there we do not control who holds it. The
 * proposed/unresolved lists are our reading of the OPERATOR's screening
 * answers — business facts the filmer has no need of and should not receive
 * just because the link got forwarded. What a filmer needs is the shot list,
 * the mode, and the one-line task. The owner payload keeps everything.
 */
function presentBriefForFilming(brief: SiteTaskBriefRecord) {
  return {
    summary: brief.summary,
    shotList: shotListFor(brief),
    captureMode: brief.captureMode,
  };
}

router.get("/:token", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({
      error: "That link is not valid any more.",
      code: "capture_token_invalid",
    });
  }

  try {
    const brief = await getBrief(payload.requestId);
    if (!brief) {
      // Not an error. It means we have not read the submission yet, and saying
      // so beats a 404 that reads as "your submission is gone".
      return res.status(200).json({
        ready: false,
        scope: payload.scope,
        note: "We have not finished reading what you sent. This page will have a draft shortly.",
      });
    }
    // The scope travels with the brief so the client shows the confirm UI only
    // for an owner link -- a film-only colleague sees the shot list to record
    // against, not a button that would 403. The film payload is also filtered:
    // our reading of the operator's answers stays with the owner's link.
    const recorded = payload.scope === "owner" && db
      ? (await db.collection("inboundRequests").doc(payload.requestId).get()).data() : null;
    const recordedAnswers = { ...gateAnswersOnFile(recorded ?? {}), ...brief.operatorAnswers };
    for (const id of brief.operatorUnknown ?? []) delete recordedAnswers[id];
    const presented = payload.scope === "owner" ? presentBrief({ ...brief, operatorAnswers: recordedAnswers }) : presentBriefForFilming(brief);
    if (payload.supplement && db) {
      const supplement = (await db.collection("captureSupplements").doc(payload.captureId).get()).data();
      const views = supplement?.parent_coverage?.missing_coverage;
      if (Array.isArray(views) && views.length) presented.summary = `Additional views: ${views.join("; ")}. ${presented.summary}`;
    }
    return res.status(200).json({
      ready: true,
      scope: payload.scope,
      brief: presented,
      account: payload.scope === "owner" ? await siteAccountFor(payload.requestId) : null,
      // Asked once the footage was read and showed no job to draft, or when the Pipeline says the job has no sentence
      // to prepare from (`website_task_not_named`) and the site has not given one since.
      ...(payload.scope === "owner" ? { taskStatementNeeded: await taskStatementNeeded(payload.requestId, recorded, brief) } : {}),
    });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not load a task brief");
    return res.status(503).json({
      error: "The brief could not be loaded",
      code: "task_brief_unavailable",
    });
  }
});

/** Short, owner-only questions while footage is reviewed. The model chooses topics, never answers. */
router.get("/:token/follow-up", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "This link is not valid or has expired." });
  if (payload.scope !== "owner") return res.status(403).json({ error: "This link is for filming only." });
  if (!db) return res.status(503).json({ error: "Questions are temporarily unavailable." });

  try {
    const [brief, inventory, requestSnap, followUpSnap] = await Promise.all([
      getBrief(payload.requestId),
      getItemInventory(payload.requestId),
      db.collection("inboundRequests").doc(payload.requestId).get(),
      db.collection("siteTaskFollowups").doc(payload.requestId).get(),
    ]);
    if (!brief || !requestSnap.exists) return res.status(200).json({ questions: [], answers: {} });

    const stored = followUpSnap.data() as { questionIds?: FollowUpId[]; answers?: Record<string, string> } | undefined;
    const answers = stored?.answers ?? {};
    const items = inventory?.items ?? [];
    const photosMissing = items.length === 0 || items.some((item) => item.images.length < 2);
    const eligible = FOLLOW_UP_IDS.filter((id) => {
      if (id === "success_target") return !brief.successCriteria?.successDefinition && !brief.successCriteria?.unknown;
      if (id === "item_photos") return photosMissing;
      if (id === "item_weight" || id === "item_make_model") return !brief.operatorTaskDetails?.[id];
      return true;
    });

    let questionIds = stored?.questionIds;
    if (!Array.isArray(questionIds)) {
      const request = requestSnap.data()?.request as { taskStatement?: unknown } | undefined;
      const taskStatement = request?.taskStatement
        ? await decryptFieldValue(request.taskStatement as never)
        : "";
      questionIds = await selectFollowUps({
        requestId: payload.requestId,
        taskStatement: taskStatement || "",
        briefSummary: brief.summary,
        itemLabels: items.map((item) => item.label),
        eligible,
      });
      await db.collection("siteTaskFollowups").doc(payload.requestId).set({
        requestId: payload.requestId,
        questionIds,
        createdAtIso: new Date().toISOString(),
      }, { merge: true });
    }
    const questions = questionIds
      .filter((id): id is FollowUpId => FOLLOW_UP_IDS.includes(id))
      .filter((id) => eligible.includes(id) && (!answers[id] || answers[id] === "__unknown__"))
      .map((id) => ({ id, ...FOLLOW_UP_QUESTIONS[id] }));
    return res.status(200).json({ questions, answers });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not load task follow-up questions");
    return res.status(503).json({ error: "Questions are temporarily unavailable." });
  }
});

const followUpAnswerSchema = z.object({
  questionId: z.enum(FOLLOW_UP_IDS),
  defer: z.boolean().optional(),
  answer: z.string().trim().max(1000),
}).strict();

router.post("/:token/follow-up", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "This link is not valid or has expired." });
  if (payload.scope !== "owner") return res.status(403).json({ error: "This link is for filming only." });
  const parsed = followUpAnswerSchema.safeParse(req.body);
  if (!parsed.success || !db) {
    return res.status(400).json({ error: "That answer could not be saved." });
  }
  try {
    const { questionId, answer, defer } = parsed.data;
    const storedAnswer = defer ? "__unknown__" : questionId === "item_photos" ? "__reviewed__" : answer || "__unknown__";
    await db.collection("siteTaskFollowups").doc(payload.requestId).set({
      answers: { [questionId]: storedAnswer },
      updatedAtIso: new Date().toISOString(),
    }, { merge: true });
    if (!defer && answer && questionId !== "item_photos") {
      const brief = await getBrief(payload.requestId);
      if (brief) {
        const successCriteria = { successDefinition: answer, successRate: null, cycleTimeSeconds: null, unknown: false };
        if (questionId === "success_target" && brief.submissionConsent) {
          // A brief confirmed at submission (owner decision 2026-11-07): a new
          // success target changes the task, so it needs the site's click again.
          await reviseBriefTask({ requestId: payload.requestId, successCriteria, revisedBy: "signed_owner_link" });
        } else if (questionId === "success_target" && !brief.confirmedAtIso) {
          await db.collection("siteTaskBriefs").doc(payload.requestId).set({
            successCriteria,
          }, { merge: true });
        } else if (questionId === "item_weight" || questionId === "item_make_model") {
          await db.collection("siteTaskBriefs").doc(payload.requestId).set({
            operatorTaskDetails: { [questionId]: answer },
          }, { merge: true });
        }
      }
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not save task follow-up answer");
    return res.status(503).json({ error: "We could not save that. Try again." });
  }
});

/**
 * Mint a record-only link for a colleague, from an owner link.
 *
 * The least-privilege path the audit asked for: an owner who is handing the
 * filming to someone else gets a film-scoped link that can record, upload and
 * check status but cannot confirm the brief. Only an owner token can mint one --
 * a film link cannot widen itself or spawn more.
 *
 * The film token points at the same request and the same storage prefix, so a
 * colleague's upload lands exactly where the owner's would. What it lacks is the
 * attestation capability, and nothing else.
 */
router.get("/:token/film-link", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  }
  if (payload.scope !== "owner") {
    return res.status(403).json({
      error: "Only the site operator's own link can create a record-only link for someone else.",
      code: "capture_token_film_only",
    });
  }
  return res.status(200).json({ ok: true, filmUrl: filmLinkFor(payload) });
});

/** An owner link can hand the film link to a few people, not spam a number. */
const MAX_HANDOFF_SENDS = 25;

const filmLinkSendSchema = z
  .object({
    channel: z.enum(["email", "sms"]),
    to: z.string().trim().min(3).max(320),
  })
  .strict();

/**
 * Send the record-only link straight to whoever is doing the filming.
 *
 * The common shape once outreach is involved: the person we reach is a site ops
 * lead at a desk, and the person who can actually walk the floor with a phone is
 * someone else. This turns the manual copy-and-forward into one step — the owner
 * enters a number or an email and we deliver the film-scoped link with a
 * one-line instruction.
 *
 * Owner scope only, like minting the link itself. The message is fixed and
 * carries only the link and the task, so this cannot be driven into sending
 * arbitrary content; a per-request cap bounds how many destinations one link can
 * reach, and one address gets at most three emails an hour from job pages
 * (`siteLinkEmailLimit.ts`). SMS is best effort: Twilio is not part of this repo's approved primary
 * stack and is unconfigured by default, so when it is off this says so plainly
 * and returns the link to share rather than pretending to have texted it. Email
 * always works.
 */
router.post("/:token/film-link/send", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  }
  if (payload.scope !== "owner") {
    return res.status(403).json({
      error: "Only the site operator's own link can send a record-only link to someone else.",
      code: "capture_token_film_only",
    });
  }
  // Nothing about an internal test job leaves Fullshift; an unreadable job is taken as one here.
  if (await loadIsInternalTestJob(db, payload.requestId).catch(() => true)) return res.status(409).json({ code: "internal_test_job" });

  const parsed = filmLinkSendSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "That request is invalid", code: "film_link_send_invalid" });
  }
  const { channel, to } = parsed.data;

  // Check the relay cap before sending; the counter is incremented only on a
  // successful send below, so a config error or a bad number does not burn a
  // slot. A race could let a few extra through, which is fine: this is a soft
  // abuse bound, not a security control.
  const requestRef = db ? db.collection("inboundRequests").doc(payload.requestId) : null;
  if (requestRef) {
    try {
      const snap = await requestRef.get();
      const sends = Number(
        (snap.data() as { site_capture_handoff_sends?: number } | undefined)?.site_capture_handoff_sends ?? 0,
      );
      if (sends >= MAX_HANDOFF_SENDS) {
        return res.status(429).json({
          error: "This capture has shared its link with a lot of people already. Copy the link and send it directly.",
          code: "handoff_send_limit",
        });
      }
    } catch (error) {
      logger.warn({ error, requestId: payload.requestId }, "Could not read the handoff send counter; sending anyway");
    }
  }

  // The filmer's address is as unverified as at intake, so each send takes the same daily message caps as the intake's
  // own film-link handoff (`admitIntakeMessage`): a few a day to one address, inside the day's budget.
  const { admitIntakeMessage } = await import("../utils/betaAbuseCaps");
  const admission = await admitIntakeMessage({ requestId: payload.requestId, recipient: to, kind: "filmer_handoff", idempotencyKey: null });
  // An address's daily count includes the emails of its own jobs, so a refusal for that address would tell anyone holding
  // a job link that it posted jobs today: held back by it, the answer is the one a sent email gets and nothing is sent, as
  // with the hourly limit below (lead's review 2026-11-30). The day's whole budget says nothing about the address.
  if (!admission.send && admission.reason === "recipient_daily_limit") return res.status(200).json({ ok: true, channel, sent: true });
  if (!admission.send) {
    return res.status(admission.reason === "cap_store_unavailable" ? 503 : 429).json({
      ok: false,
      code: admission.reason === "cap_store_unavailable" ? "handoff_failed" : "handoff_daily_limit",
      error: admission.reason === "cap_store_unavailable" ? "That could not be sent. Copy the link and share it directly."
        : "We can't send this link there again today. Copy the link and send it directly.",
      filmUrl: filmLinkFor(payload),
    });
  }

  const requestId = payload.requestId;
  // One address gets at most three emails an hour from job pages, counted with "Your jobs" and new links across every job
  // (`siteLinkEmailLimit.ts`; stress test B-3 and I-3, owner-approved 2026-11-30). Held back here, nothing is sent and the
  // answer is the one a sent email gets, so the press tells nobody anything about the address.
  const sentAnswer = () => res.status(200).json({ ok: true, channel, sent: true });
  const giveBack = channel === "email" && handoffEmailValid(to) ? await takeSiteLinkEmail(to) : undefined;
  if (giveBack === null) return sentAnswer();
  const brief = await getBrief(requestId).catch(() => null);

  let result;
  try {
    result = await sendFilmLinkHandoff({ requestId, channel, to, taskSummary: brief?.summary ?? null, filmUrl: filmLinkFor(payload) });
  } catch (error) {
    await giveBack?.();
    logger.error({ error, requestId, channel }, "Could not send the film-link handoff");
    return res.status(502).json({
      ok: false,
      code: "handoff_failed",
      error: "That could not be sent. Copy the link and share it directly.",
      filmUrl: filmLinkFor(payload),
    });
  }

  if (result.sent) {
    // Count only a successful send against the relay cap, so a config error or
    // a bad number never burns a slot.
    if (requestRef) {
      try {
        await requestRef.set(
          { site_capture_handoff_sends: admin.firestore.FieldValue.increment(1) },
          { merge: true },
        );
      } catch (error) {
        logger.warn({ error, requestId }, "Could not increment the handoff send counter");
      }
    }
    return sentAnswer();
  }
  await giveBack?.();

  // A bad destination or a channel that is off. Bad input is a 400; a channel
  // being unavailable is a 503, and either way the link comes back to share.
  const status =
    result.code === "sms_unavailable" || result.code === "email_unavailable" ? 503 : 400;
  const messages: Record<string, string> = {
    invalid_email: "That does not look like an email address.",
    invalid_number: "Enter the number in full international form, like +15551234567.",
    sms_send_failed: "We could not text that number. Check it, or send it by email instead.",
    sms_unavailable: "Text messaging is not set up here yet. Send it by email, or copy the link and share it.",
    email_unavailable: "We could not send that email right now. Copy the link and share it directly.",
  };
  return res.status(status).json({
    ok: false,
    code: result.code,
    error: messages[result.code ?? ""] || "That could not be sent. Copy the link and share it directly.",
    filmUrl: result.filmUrl,
  });
});

/**
 * Email a fresh private link, from an expired one.
 *
 * Links last seven days, and the expired page used to say "reply to the
 * email". Now it offers a button. The answer is the same whatever the token
 * holds, so it reveals nothing; a genuine link gets one fresh link per hour,
 * sent to the address the task was submitted from, within the three emails an
 * hour one address may get from job pages (`siteLinkEmailLimit.ts`).
 */
router.post("/:token/fresh-link", async (req: Request, res: Response) => {
  const requestId = requestIdFromExpiredCaptureUploadToken(String(req.params.token || ""));
  const reply = () => res.status(202).json({
    ok: true,
    message: "If this is a Fullshift job link, a new one is on its way to the email address used for that job.",
  });
  if (!requestId || !db) return reply();
  try {
    await emailFreshOwnerLink(requestId);
  } catch (error) {
    logger.warn({ error, requestId }, "Could not queue a fresh task link");
  }
  return reply();
});

/**
 * One fresh owner link to the job's own address, marked as emailed (it proves the poster, `recordPosterEmailProof`), at
 * most one an hour per job. Used by the expired-link page and by the described-job agreement below.
 */
async function emailFreshOwnerLink(requestId: string): Promise<void> {
  const request = await readRequestForStatus(requestId).catch(() => null);
  if (!request?.contactEmail) return;
  // At most three such emails an hour to one address, across every job and kind (`siteLinkEmailLimit.ts`; stress test
  // B-3 and I-4, owner-approved 2026-11-30); the slot goes back when this hour's link was queued already.
  const giveBack = await takeSiteLinkEmail(request.contactEmail);
  if (!giveBack) return;
  const hour = new Date().toISOString().slice(0, 13);
  const rowKey = `${requestId}:fresh_link:${hour}`;
  const { enqueued } = await enqueueOutbox({
    idempotencyKey: rowKey,
    requestId,
    kind: "fresh_link",
    to: request.contactEmail,
    subject: "Your new Fullshift job link",
    // No greeting, like every other site job email (the start form asks for no name).
    body: [
      "Here is a fresh private link to your job. It opens your job without a password, so please don't forward it.",
      `Open your job:\n${captureUploadUrlFor(requestId, "owner", { via: "email" })}`,
    ].join("\n\n"),
    // The same reply address as every other email to a site (hello@), not the operators' inbox.
    replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo,
  });
  if (!enqueued) await giveBack();
  else void trackBackgroundWork(deliverOutboxRow(rowKey)).catch(() => undefined);
}

/**
 * "Your jobs" (owner, 2026-11-28): email the job's own address a link to the list of every job that address started
 * (`posterJobsToken.ts`). The answer is the same whatever happens, so it reveals nothing; at most three emails an hour per
 * job (one per twenty minutes), and three an hour to one address across every job (`siteLinkEmailLimit.ts`). The email
 * carries one line and the link, no job detail.
 */
// The email's words live beside the list link, so the sign-in page's "Email me links to my jobs" sends the same email.
import { YOUR_JOBS_EMAIL_LINE, YOUR_JOBS_EMAIL_SUBJECT } from "../utils/posterJobsToken";
export { YOUR_JOBS_EMAIL_LINE, YOUR_JOBS_EMAIL_SUBJECT };
router.post("/:token/your-jobs", async (req: Request, res: Response) => {
  const reply = () => res.status(202).json({ ok: true, message: YOUR_JOBS_SENT });
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner" || !db) return reply();
  try {
    const request = await readRequestForStatus(payload.requestId).catch(() => null);
    if (!request?.contactEmail || isInternalTestJob(request.answerSource)) return reply();
    const { rememberPosterEmailKey } = await import("../utils/sitePoster");
    const key = await rememberPosterEmailKey(payload.requestId, request.contactEmail, request.answerSource);
    if (!key) return reply();
    const { posterJobsUrlFor } = await import("../utils/posterJobsToken");
    // At most three such emails an hour to one address, across every job and kind (`siteLinkEmailLimit.ts`; stress test
    // B-3 and I-4, owner-approved 2026-11-30); the slot goes back when this job's list email was queued already.
    const giveBack = await takeSiteLinkEmail(request.contactEmail);
    if (!giveBack) return reply();
    const now = new Date();
    const slot = `${now.toISOString().slice(0, 13)}-${Math.floor(now.getUTCMinutes() / 20)}`;
    const rowKey = `${payload.requestId}:your_jobs:${slot}`;
    const { enqueued } = await enqueueOutbox({
      idempotencyKey: rowKey,
      requestId: payload.requestId,
      kind: "your_jobs",
      to: request.contactEmail,
      subject: YOUR_JOBS_EMAIL_SUBJECT,
      // The link labelled, so the email's button says it opens all the site's jobs, not "your job page" (finding J-27).
      body: [YOUR_JOBS_EMAIL_LINE, `Open all your jobs:\n${posterJobsUrlFor(key)}`].join("\n\n"),
      replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo,
    });
    if (!enqueued) await giveBack();
    else void trackBackgroundWork(deliverOutboxRow(rowKey)).catch(() => undefined);
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not queue a site's list of jobs");
  }
  return reply();
});

/**
 * "Email me a code" (stress test S-1, owner-approved 2026-11-30; owner, 2026-12-02: any time): the job's link email, with a
 * fresh 6-digit code, to its own address again, proven or not, within the limits one address has (`siteLinkEmail.ts`).
 * The code proves the browser that types it (`posterEmailCode.ts`): how Accept works on a second device. Any owner link
 * of the job; the answer is the same whatever happens, so it says nothing about the address or whether an email went.
 */
router.post("/:token/link-email", csrfProtection, async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  if (payload.scope !== "owner") return res.status(403).json({ error: "This link is for recording only.", code: "capture_token_film_only" });
  try {
    await sendJobLinkAgain(payload.requestId);
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not queue the job's link email again");
  }
  return res.status(202).json({ ok: true });
});

/**
 * "Got the email on another device? Enter the 6-digit code" (stress test S-2, owner-approved 2026-11-30). Any owner link of
 * the job. A correct code proves the poster exactly as opening the emailed link does (`posterEmailCode.ts`: the proof is
 * recorded in the same transaction that takes the code off the job), and this browser gets the same per-job and per-address
 * marks the status read sets for an emailed link, so it may press Accept, "Request this deployment" and "Agree to meet".
 * Five wrong tries per job per hour, then "Too many tries".
 */
const posterCodeSchema = z.object({ code: z.string().max(20) }).strict();
router.post("/:token/email-code", csrfProtection, async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  if (payload.scope !== "owner") return res.status(403).json({ error: "This link is for recording only.", code: "capture_token_film_only" });
  const body = posterCodeSchema.safeParse(req.body ?? {});
  try {
    const { confirmPosterEmailCode } = await import("../utils/posterEmailCode");
    const result = await confirmPosterEmailCode(payload.requestId, body.success ? body.data.code : "");
    if (!result.ok) {
      const code = result.reason === "too_many" ? "poster_code_too_many" as const : "poster_code_wrong" as const;
      return res.status(result.reason === "too_many" ? 429 : 400).json({ ok: false, code, error: PROOF_CODE_REFUSALS[code] });
    }
    const proof = siteProofCookieFor(payload.requestId, result.email);
    if (proof) res.cookie(proof.name, proof.value, siteProofCookieOptions());
    const addressProof = addressProofCookieFor(result.email);
    if (addressProof) res.cookie(addressProof.name, addressProof.value, addressProofCookieOptions());
    // As the emailed link's first open: a described job is sent to the approved companies at once, and the first emails
    // the daily limit held for the address's other unproven jobs go (X2-2).
    if (result.firstProof) {
      void import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId))
        .catch(error => logger.warn({ error, requestId: payload.requestId }, "Could not send the job to companies after its code"));
      void releaseHeldFirstEmails(result.email)
        .catch(error => logger.warn({ error, requestId: payload.requestId }, "Could not release the address's held first emails"));
    }
    return res.json({ ok: true });
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not check a job's emailed code");
    return res.status(503).json({ ok: false, code: "poster_code_unavailable", error: PROOF_CODE_FAILED });
  }
});

/**
 * "Wrong address? Change it" (stress test S-1, owner-approved 2026-11-30): only from the page the job was posted from (an
 * owner link handed to the browser, never an emailed one), only while the poster is unproven. The new address is checked
 * by the start form's own rule, becomes the job's contact email, and gets the link email within its limits; emailed links
 * made before it prove nothing from then on (`siteLinkEmail.ts`). The answer is the same whether its email went or not.
 */
const contactEmailSchema = z.object({ email: z.string().max(320) }).strict();
router.post("/:token/contact-email", csrfProtection, async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  if (payload.scope !== "owner") return res.status(403).json({ error: "This link is for recording only.", code: "capture_token_film_only" });
  if (payload.via === "email")
    return res.status(403).json({ ok: false, code: "contact_email_not_here", error: CHANGE_EMAIL_REFUSALS.contact_email_not_here });
  const body = contactEmailSchema.safeParse(req.body ?? {});
  const checked = checkEmail(body.success ? body.data.email : "");
  if (!checked.ok) return res.status(400).json({ ok: false, code: checked.reason, field: "email", error: EMAIL_REFUSAL_SENTENCES[checked.reason] });
  try {
    const result = await changeJobContactEmail(payload.requestId, checked.email);
    if (result.ok) return res.json({ ok: true, sentTo: checked.email });
    const code = `contact_email_${result.reason}` as const;
    return res.status(409).json({ ok: false, code, error: CHANGE_EMAIL_REFUSALS[code] });
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not change the job's contact email");
    return res.status(503).json({ ok: false, code: "contact_email_unavailable", error: CHANGE_EMAIL_FAILED });
  }
});

// Owner decision 2026-10-29: the job is drafted from the video; when the footage
// shows none, the site names it in one line. Only an unnamed, unconfirmed brief.
/**
 * A job started without a video under an older statement (v3, v5, or a recording agreement with no video yet) agrees on
 * its page to the described-job statement (owner, 2026-11-29; `SITE_START_CONSENT_DESCRIBED_V7`): one press, the
 * sentence beside the button. It records description authority v7 and the listing record (`describedConsentWrite`); the
 * job is then listed once its poster is proven. Only the owner's link, only for a site in the United States, never a
 * withdrawn or internal test job. Nothing about a video is agreed by it.
 */
// The described-job statements in force (`DESCRIBED_JOB_AUTHORITY_VERSIONS`), recorded as pressed.
const describedConsentSchema = z.object({ statementVersion: z.enum(DESCRIBED_JOB_AUTHORITY_VERSIONS) }).strict();
router.post("/:token/description-consent", csrfProtection, async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  if (payload.scope !== "owner") return res.status(403).json({ error: "This link is for recording only.", code: "capture_token_film_only" });
  const consent = describedConsentSchema.safeParse(req.body ?? {});
  if (!consent.success)
    return res.status(400).json({ error: "The wording on this page has changed. Reload it and press the button again.", code: "statement_not_current" });
  if (!db) return res.status(503).json({ error: "Your job could not be posted just now. Try again." });
  try {
    const { describedConsentWrite } = await import("../utils/jobSharedListing");
    const { posterProven } = await import("../utils/describedJob");
    const ref = db.collection("inboundRequests").doc(payload.requestId);
    const brief = await getBrief(payload.requestId).catch(() => null);
    let proven = true;
    const written = await db.runTransaction(async tx => {
      const record = (await tx.get(ref)).data();
      if (!record || isInternalTestJob(record)) return null;
      proven = posterProven(record);
      const update = describedConsentWrite({ record, atIso: new Date().toISOString(), statementVersion: consent.data.statementVersion,
        taskStatement: typeof brief?.summary === "string" ? brief.summary : null });
      if (update) tx.update(ref, update as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
      return update;
    });
    if (!written) return res.status(409).json({ error: "This job cannot be posted this way.", code: "description_consent_unavailable" });
    void import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId))
      .catch(() => undefined);
    // Not proven yet: a job started before 2026-11-29 holds only links that prove nothing (no `via`), so the press emails
    // one that does (lane B, B-01), for the presses that share contact details. The job is listed without it.
    if (!proven) await emailFreshOwnerLink(payload.requestId)
      .catch(error => logger.warn({ error, requestId: payload.requestId }, "Could not email the job's link after the agreement"));
    return res.json({ ok: true });
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not record the described-job statement");
    return res.status(503).json({ error: "Your job could not be posted just now. Try again." });
  }
});

/**
 * The site's "Wrong? Remove it" under its job's summary line (owner, 2026-11-29; `server/utils/jobSummaryLine.ts`): the
 * summary picked from that exact sentence is removed for every company at once, and stays removed (no new pass reads
 * that text); a changed sentence gets a new one. A correction only: nothing else about the job changes. The owner's
 * link only.
 */
const summaryLineRemoveSchema = z.object({ key: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
router.post("/:token/summary-line/remove", csrfProtection, async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  if (payload.scope !== "owner") return res.status(403).json({ code: "summary_line_owner_required", error: "Use the owner's link to change this." });
  const body = summaryLineRemoveSchema.safeParse(req.body ?? {});
  if (!body.success) return res.status(400).json({ error: "Reload the page and press the button again.", code: "summary_line_unknown" });
  try {
    const { removeSummaryLineBySite } = await import("../utils/jobSummaryLine");
    const removed = await removeSummaryLineBySite(payload.requestId, body.data.key);
    // A key that is not the job's own current summary writes nothing (I-11): the page is out of date.
    if (removed === "not_current") return res.status(409).json({ error: "Reload the page and press the button again.", code: "summary_line_unknown" });
    if (removed !== "removed") return res.status(503).json({ error: "We could not remove it just now. Try again." });
    return res.json({ ok: true });
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not remove the job's summary line");
    return res.status(503).json({ error: "We could not remove it just now. Try again." });
  }
});

router.post("/:token/task-statement", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  }
  if (payload.scope !== "owner") {
    return res.status(403).json({ error: "This link is for recording only.", code: "capture_token_film_only" });
  }
  const summary = typeof req.body?.summary === "string" ? req.body.summary.trim() : "";
  if (summary.length > JOB_DESCRIPTION_MAX_LENGTH) {
    return res.status(400).json({ error: JOB_DESCRIPTION_TOO_LONG, code: "task_statement_too_long" });
  }
  if (!summary || isPlaceholderSummary(summary)) {
    return res.status(400).json({ error: "Say what the robot should do.", code: "task_statement_invalid" });
  }
  try {
    const named = await nameUnnamedTask({ requestId: payload.requestId, summary });
    if (!named) {
      return res.status(409).json({ error: "This job already has a description.", code: "task_statement_already_named" });
    }
    // The sentence was the last thing a filmed job lacked: it goes to the approved companies now if it is listed, not at
    // the sweep's next turn. Fire and forget, as on confirming (the site never waits for the send).
    void import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId))
      .catch(() => undefined);
    return res.status(200).json({ brief: presentBrief(named) });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not name the job");
    return res.status(503).json({ error: "The job could not be saved", code: "task_brief_unavailable" });
  }
});

router.post("/:token/confirm", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({
      error: "That link is not valid any more.",
      code: "capture_token_invalid",
    });
  }

  // Confirming the brief is an attestation, and a film-only link does not carry
  // the authority to make one. A colleague sent a narrowed link to record can
  // upload footage; they cannot state operating facts on the operator's behalf.
  if (payload.scope !== "owner") {
    return res.status(403).json({
      error:
        "This link is for recording only. Confirming the job brief has to be done from the "
        + "original link we sent the site's operator.",
      code: "capture_token_film_only",
    });
  }

  const parsed = confirmSchema.safeParse(req.body);
  // A description longer than the limit is said as that, not as an unreadable confirmation.
  if (!parsed.success && parsed.error.issues.some(issue => issue.path[0] === "summary" && issue.code === "too_big")) {
    return res.status(400).json({ error: JOB_DESCRIPTION_TOO_LONG, code: "task_brief_summary_too_long" });
  }
  if (!parsed.success) {
    return res.status(400).json({
      error: "That confirmation could not be read.",
      code: "task_brief_confirmation_invalid",
    });
  }

  // Unknown gate ids are dropped rather than rejected. A client sending a field
  // we retired should not fail a confirmation over it, and `confirmBrief`
  // ignores them anyway -- this just keeps the stored record honest about what
  // was actually accepted.
  const answers: Record<string, string> = {};
  for (const [fieldId, value] of Object.entries(parsed.data.answers ?? {})) {
    if (GATE_IDS.has(fieldId) && value) answers[fieldId] = value;
  }

  try {
    const result = await confirmBrief({
      requestId: payload.requestId,
      confirmedBy: parsed.data.confirmedBy,
      operatorAnswers: answers,
      operatorUnknown: parsed.data.unknown?.filter((id) => GATE_IDS.has(id)),
      successCriteria: parsed.data.successCriteria,
      pilotIntent: parsed.data.pilotIntent,
      summary: parsed.data.summary,
    }).catch((error: unknown) => {
      if (error instanceof BriefSummaryRequiredError) return "summary_required" as const;
      throw error;
    });

    // Footage alone does not say what the robot should do. The site is asked
    // to describe the job, and nothing is recorded until it does.
    if (result === "summary_required") {
      return res.status(400).json({
        error: "Describe the job, for example “Pick up each carton and place it at the end of the table.”",
        code: "task_brief_summary_required",
        field: "summary",
      });
    }

    if (!result) {
      return res.status(404).json({
        error: "There is no brief to confirm for that submission yet.",
        code: "task_brief_missing",
      });
    }

    if (!result.reusedConfirmation) void import("../utils/jobAutoSend")
      .then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId)).catch(() => undefined);

    // Every accepted job hears the same thing, whatever its kind or shape. Only a brief with no sentence about
    // the job is asked for one, by email too; the outbox can retry delivery without a timed check-in.
    const briefUnclear = taskBriefUnclear(result.scope);
    // A site that filmed first is never asked to film again. Unknown is not
    // "not filmed": the job page says which, and the reply does not guess.
    const walkthrough = await savedWalkthrough(payload).catch(() => null);
    let coverageMeasured = false;
    let screenGateEnded = false;
    try {
      const request = await readRequestForStatus(payload.requestId);
      coverageMeasured = typeof request?.capture_coverage?.covers_scene === "boolean";
      screenGateEnded = request?.screenGateEnded === true;
      // No email about the brief: the job page asks for the one sentence a brief that gives none needs (owner,
      // 2026-11-19). The four-conditions screen's verdict still gates the work, and a call it needs still reaches ops.
    } catch (error) {
      logger.error({ error, requestId: payload.requestId }, "Could not read the job for its screening reply");
    }

    // A job from before the owner's decision of 2026-11-11 that needs a call
    // gets no scene until ops records the call: the request carries the next
    // step (no Slack bell since 2026-11-22). For a marked job it is a note: its
    // scene is built whatever the screen says. Best-effort; it may not fail the
    // operator's confirmation.
    if (!result.reusedConfirmation && !briefUnclear && result.disposition === "needs_conversation" && db) {
      void db.collection("inboundRequests").doc(payload.requestId)
        .set({ ops: { next_step: screenGateEnded
          ? "Note only: the screen left questions open. The scene is built whatever it says; answers or a call can still sharpen the test."
          : "Review the owner’s written clarification or book a screening call, then record the outcome under Screening." } }, { merge: true })
        .catch((error) => logger.warn({ error, requestId: payload.requestId }, "Could not set screening call next step"));
    }

    return res.status(200).json({
      ok: true,
      screening: briefUnclear ? BRIEF_UNCLEAR_OUTCOME : screeningOutcome(result.disposition, screenGateEnded),
      // The verdict, and what it means for them next. Both, because a
      // disposition on its own tells an operator nothing they can act on.
      disposition: result.disposition,
      stage: result.readiness.stage,
      // The ladder reads unmeasured coverage as "film it"; a saved walkthrough
      // is being checked, and nothing more is asked of the site for it.
      nextAction: walkthrough?.received && !coverageMeasured
        ? "We have your recording and are checking whether it covers the work area. You do not need to film anything else."
        : result.readiness.nextAction,
      stillNeeded: result.readiness.blockingEvaluation,
      beforeRecording: result.readiness.blockingCapture,
    });
  } catch (error) {
    if (error instanceof BriefPilotScopeLockedError) return res.status(409).json({ code: "pilot_scope_locked", error: error.message });
    logger.error(
      { error, requestId: payload.requestId },
      "Could not confirm a task brief",
    );
    return res.status(503).json({
      error: "The confirmation could not be recorded",
      code: "task_brief_confirm_unavailable",
    });
  }
});

/**
 * Where the task stands, for the account-free operator who filmed it.
 *
 * The signed link is the credential, same as the brief and the camera. This is
 * the status view the workspace cannot serve, because the workspace needs an
 * account and the person who followed a link from an email does not have one.
 *
 * It projects status through the same `projectTaskStatus` the workspace uses,
 * so the two surfaces cannot tell one operator "we can assess this" while
 * telling another "in review" about the same task.
 */
/**
 * The site's answer on the status read. Reuses the request and brief the read
 * already holds; its one extra read is the site's own readings. Never fails the
 * status read: any error is logged and the answer is null.
 */
type StatusAnswerParams = { requestId: string; request: Record<string, unknown>; brief: unknown;
  videoReceived: boolean; robotFit: unknown };
/** The answer as composed from the job's records, before the company reads: all the outlook needs of it. */
function bareSiteAnswerForStatus(params: StatusAnswerParams | null) {
  if (!params) return Promise.resolve(null);
  return import("../utils/siteAnswer").then(({ loadSiteAnswer }) => loadSiteAnswer(params.requestId, { request: params.request,
    brief: (params.brief ?? null) as never, videoReceived: params.videoReceived, robotFit: (params.robotFit ?? null) as never }));
}
/**
 * Whether the site's page shows deployment offers, and for which kind of job: while companies can see the job, or on a
 * draft whose only missing piece is its video (owner, 2026-11-28). The status read and the offer-mark route share it, so
 * a mark is served exactly for the offers the status shows.
 */
async function siteOfferScope(params: StatusAnswerParams) {
  const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
  // An internal test job is shown to Fullshift's internal test company only, while that company exists
  // (`internalTestCompany.ts`): its page then says where the job stands with it, and offers Accept for it alone.
  const internalTestCompany = isInternalTestJob(params.request)
    && Boolean(await import("../utils/internalTestCompany").then(({ loadInternalTestCompany }) => loadInternalTestCompany(db))
      .catch(() => null));
  const { access } = await loadCompanyJobAccess(params.requestId, params.request, undefined,
    internalTestCompany ? { internalTestCompany } : undefined);
  // A draft whose only missing piece is its video (owner, 2026-11-28): the site sees the offers that fit from its own
  // words and answers, with no request until the video is in. Every other closed job (withdrawn, held, older statement,
  // internal test) has another reason and sees none. No company sees the job or is told.
  // A described job not listed yet (owner, 2026-11-29): its sentence must be reworded. Its page works in full meanwhile:
  // the offers that fit, with their buttons once the job is listed. Its poster's proof never holds the listing (owner,
  // 2026-12-02); it is asked for at the presses that share contact details (`siteProof.ts`).
  const describedWaiting = !access.listed && access.reason === "described_words_held";
  const draft = !access.listed && ((access.reason === "video_required" && !params.videoReceived) || describedWaiting) && !internalTestCompany
    && !isInternalTestJob(params.request);
  const draftTaskFamily = draft ? await import("../utils/taskListingDetails").then(({ listingDetailsForSentence, sharedJobListing }) => {
    const listing = sharedJobListing(params.request);
    const summary = (params.brief as { summary?: unknown } | null)?.summary;
    return listing ? listingDetailsForSentence(listing.details, typeof summary === "string" ? summary : null).taskFamily : null;
  }) : null;
  const offerTaskFamily = access.listed ? access.details.taskFamily : draftTaskFamily;
  return { access, internalTestCompany, draft, describedWaiting: draft && describedWaiting, offerTaskFamily };
}

/** The deployment offers the site's page shows (`pilotOffersForSite`), or null when it shows none. */
async function siteOffersFor(params: StatusAnswerParams, scope: Awaited<ReturnType<typeof siteOfferScope>>,
  activity?: import("../../client/src/lib/companyResponses").SiteCompanyActivity) {
  const { access, internalTestCompany, draft, describedWaiting, offerTaskFamily } = scope;
  if (offerTaskFamily === null || internalTestCompany) return null;
  const { pilotOffersForSite } = await import("../utils/pilotOffers");
  return pilotOffersForSite(params.requestId, params.request as Record<string, any>, { taskFamily: offerTaskFamily,
    listed: access.listed, draft: !access.listed && draft, describedWaiting, activity, brief: params.brief as never });
}

/**
 * What companies read of a described job's sentence and success rule (`describedJobWordsForCompany`): no model pass,
 * nothing spent. With the name check on (`describedJobModelScreening`, the default), what a video job's page shows
 * (`companiesReadSiteWords`): the words once the model pass has succeeded, else "being prepared" or the limit. In both
 * positions exactly what a described job's company page shows (`loadDescribedCompanyJobPage`), the success rule
 * included since companies read it (owner, 2026-11-29, C-2; stress test lane F's F-7: never more than they read).
 */
async function describedCompaniesRead(params: StatusAnswerParams,
  /** An older job listed as its card only (`olderJobCard.ts`): its sentence alone, as its company page shows. */
  card = false) {
  const [{ describedJobModelScreening, describedJobWordsForCompany }, { companiesReadSiteWords, knownSiteIdentity, siteSentenceSource,
    siteSuccessRuleSource, withSummaryLine }] = await Promise.all([import("../utils/describedJob"), import("../utils/companyJobPage")]);
  if (describedJobModelScreening())
    return companiesReadSiteWords(params.requestId, params.request as Record<string, any>, params.brief as never, undefined, card);
  const known = await knownSiteIdentity(params.request as Record<string, any>).catch(() => null);
  if (!known) return null;
  const text = describedJobWordsForCompany(siteSentenceSource(params.brief as never), known);
  if (card) return text ? { sentence: { text } } : {};
  const rule = describedJobWordsForCompany(siteSuccessRuleSource(params.brief as never), known);
  const view = { ...(text ? { sentence: { text } } : {}), ...(rule ? { successRule: { text: rule } } : {}) };
  // The job's summary line beside the words, as a company's page shows it (`jobSummaryLine.ts`).
  return text ? withSummaryLine(params.requestId, view, known, siteSentenceSource(params.brief as never)) : view;
}

/**
 * Where a described job stands, for its own page (owner, 2026-11-29; spec 12): posted under v7 and listed, or waiting
 * for its sentence to be reworded; how many companies asked for a video; and, for a job started without a video under an
 * older statement, that the one-press v7 agreement is offered. Null for every other job. A job is listed whether or not
 * its poster is proven (owner, 2026-12-02: "post and done"); `unproven` says the poster is not, so the page it was posted
 * from may still correct its address (the status read adds `sentTo` there).
 */
async function describedJobView(params: StatusAnswerParams, access: { listed: boolean; reason: string | null; described?: true;
  card?: true }) {
  const { describedJobHeldExcerpts, describedJobShares, postedAsDescribedJob, posterProven } = await import("../utils/describedJob");
  const { videoAskSummaryOf } = await import("../utils/videoAsks");
  const record = params.request as Record<string, any>;
  if (isInternalTestJob(record) || record.request?.buyerType !== "site_operator" || record.capture_withdrawal) return null;
  const askers = videoAskSummaryOf(record).askers;
  if (describedJobShares(record)) {
    const listed = access.listed && access.described === true;
    const waiting = access.reason === "described_words_held" ? "words" as const : null;
    // Held for a detail in its words: the parts that hold it, quoted from the site's own description for its own page (the
    // describe box's probes, 2026-11-30); the same words the page already shows the site, never sent to a company.
    const summary = (params.brief as { summary?: unknown } | null)?.summary;
    const heldAt = waiting === "words" ? describedJobHeldExcerpts(typeof summary === "string" ? summary : null) : [];
    // Once the job has a public page (owner, 2026-12-08), its address, for the site's own page. Only a job posted under the
    // statement that says so is looked up, so no other job's status read waits on the public index.
    const publicPage = listed && publicPageStatementVersion(record.request?.description_authority?.statement_version)
      ? await import("../utils/publicJobPages").then(({ publicJobPathFor }) => publicJobPathFor(params.requestId)).catch(() => null) : null;
    return { posted: true as const, listed, ...(waiting ? { waiting } : {}), ...(heldAt.length ? { heldAt } : {}), ...(publicPage ? { publicPage } : {}),
      ...(posterProven(record) ? {} : { unproven: true as const }), askers,
      videoReceived: params.videoReceived };
  }
  // A job started without a video under an older statement, in the United States: the page offers v7, once; also while
  // it is listed as its card only (owner, 2026-12-02; `olderJobCard.ts`), which v7 shares in full.
  const card = access.listed && access.card === true;
  if (!postedAsDescribedJob(record) && !params.videoReceived && record.request?.capture_region === "us"
    && !projectWebsiteCaptureRights(record).consent_revoked && (!access.listed || card))
    return { posted: false as const, listed: false, agreementAvailable: true as const, askers, videoReceived: false,
      ...(card ? { card: true as const } : {}) };
  return null;
}

/** Company replies belong to the job, even before there is evidence for a first look. */
async function siteCompanyStatus(params: StatusAnswerParams | null) {
  if (!params) return null;
  try {
    const [{ jobSharingOf }, { descriptionStatementShares, isJobSharedListing }] = await Promise.all([
      import("../utils/siteAnswer"), import("../utils/jobSharedListing"),
    ]);
    const scope = await siteOfferScope(params);
    const { access, internalTestCompany, offerTaskFamily } = scope;
    const sharing = jobSharingOf(params.request, access, { internalTestCompany });
    // A job outside the United States is saved and never listed: its page says so, never that a video would post it
    // (stress test 2026-11-29, J-10).
    if (sharing.state === "not_shared" && jobOutsideApprovedRegion(params.request as Record<string, any>)) sharing.outsideRegion = true;
    else if (sharing.state === "preparing" || (sharing.state === "not_shared" && !sharing.olderStatement && !params.videoReceived))
      sharing.videoReceived = params.videoReceived;
    // These reads depend only on the job and its listing, not on each other: they are made together.
    const [noCompanyCanSee, companies, companiesRead, otherListedJobs, described] = await Promise.all([
      // "Posted" only when at least one approved company may see jobs (the automatic send's own rule); for the test job,
      // the internal test company, read just above.
      sharing.state === "visible" && !internalTestCompany
        && import("../utils/jobAutoSend").then(({ anyCompanyMaySeeJobs }) => anyCompanyMaySeeJobs()).then(any => !any),
      // The job's record and listing as this read already holds them; an internal test job's listing is read for its
      // company (`internalTestJobAccessOptions`), so it is read there again.
      sharing.state === "not_shared" ? undefined
      : import("../utils/jobCompanies").then(({ loadSiteCompanyActivity }) => loadSiteCompanyActivity(params.requestId,
        isInternalTestJob(params.request) ? undefined : { record: params.request as Record<string, any>, access }))
        .catch(error => { logger.warn({ error, requestId: params.requestId }, "Could not read the job's company activity"); return undefined; }),
      // Exactly what companies read of the site's own words (2026-11-24), shown on the site's page, only while companies
      // can see the job (a review of PR #1437: no paid pass for words no company reads).
      // A described job's words, exactly as its company page reads them (`describedJob.ts`).
      access.listed && "described" in access && access.described ? describedCompaniesRead(params, "card" in access && access.card === true)
        .catch(error => { logger.warn({ error, requestId: params.requestId }, "Could not read what companies read of the site's words"); return null; })
      : access.listed ? import("../utils/companyJobPage").then(({ companiesReadSiteWords }) => companiesReadSiteWords(params.requestId,
        params.request as Record<string, any>, params.brief as never))
        .catch(error => { logger.warn({ error, requestId: params.requestId }, "Could not read what companies read of the site's words"); return null; })
        : null,
      // The site is told, once, that companies see its other listed jobs beside this one (`SITE_ALSO_SEEN`): only while
      // this job is listed and the same proven poster has another listed job (`sitePoster.ts`).
      sharing.state === "visible" && !sharing.card && access.listed && !internalTestCompany && !isInternalTestJob(params.request)
        && import("../utils/sitePoster").then(({ posterHasOtherListedJob }) => posterHasOtherListedJob(params.requestId,
          params.request as Record<string, any>)).catch(() => false),
      describedJobView(params, access)]);
    if (noCompanyCanSee) sharing.noCompanyCanSee = true;
    if (otherListedJobs) sharing.otherListedJobs = true;
    // Keep withdrawal available for old description-only listings, even though companies no longer see them.
    const descriptionOnly = isJobSharedListing(params.request) && descriptionStatementShares(params.request);
    // The pilot offers that fit the job on paper (owner, 2026-11-28), while companies can see the job, as Applicants.
    const pilotOffers = await siteOffersFor(params, scope, companies)
      .catch(error => { logger.warn({ error, requestId: params.requestId }, "Could not read the job's pilot offers"); return null; });
    // An applicant whose row already shows its name, and whose offer the page shows, opens that company's page (spec 10).
    const linked = companies && pilotOffers ? await import("../utils/pilotOffers")
      .then(({ linkApplicantsToOffers }) => linkApplicantsToOffers(params.requestId, params.request as Record<string, any>, companies, pilotOffers))
      .catch(() => companies) : companies;
    // "<n> deployments agreed on Fullshift" on each card whose company's name the page shows (owner, 2026-12-08).
    const annotated = await import("../utils/finalTerms").then(({ annotateDeployments }) =>
      annotateDeployments(params.request as Record<string, any>, linked));
    // The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`) are one of its answers: shown with its
    // words under "What companies read", only while companies can see the job, as they read it on its page.
    // Not on a card: companies read none of its answers (`olderJobCard.ts`).
    const robotsWanted = access.listed && !("card" in access && access.card) ? robotPreferenceOf(params.request as Record<string, any>) : [];
    // The job's dates (owner, 2026-12-08; `jobDates.ts`) the same way: the site's own words, as companies read them.
    const jobDates = access.listed && !("card" in access && access.card) ? jobDatesOf(params.request as Record<string, any>) : null;
    const read = robotsWanted.length || jobDates ? { ...(companiesRead ?? {}), ...(robotsWanted.length ? { robotsWanted } : {}),
      ...(jobDates ? { dates: jobDates } : {}) } : companiesRead;
    // A described job's kind as its offers are matched by it (`pilotJobTypeOfRecord`), for the site's own page only: it
    // shows "This kind of job today" by it (`JobKindToday.tsx`). No company page reads this status.
    const jobKind = described ? await import("../utils/pilotOffers").then(({ pilotJobTypeOfRecord }) =>
      pilotJobTypeOfRecord(params.request as Record<string, any>, offerTaskFamily ?? "")).catch(() => null) : null;
    return { sharing, companies: annotated.activity, descriptionOnly, ...(described ? { described } : {}), ...(read ? { companiesRead: read } : {}),
      ...(offerTaskFamily !== null ? { taskFamily: offerTaskFamily } : {}), ...(pilotOffers ? { pilotOffers } : {}),
      ...(jobKind ? { jobKind } : {}) };
  } catch (error) {
    logger.warn({ error, requestId: params.requestId }, "Could not read the job's company status");
    return null;
  }
}

/**
 * The page the job was posted from (stress test S-1, owner-approved 2026-11-30): an owner link that was handed to the
 * browser, never emailed, of a guest site's job with an address. Only there is the address shown in full (the site typed
 * it in this browser): with "Wrong address? Change it" while its poster is unproven, and in the line that asks for the
 * 6-digit code at Accept (owner, 2026-12-02). An emailed link proves the poster as it opens, or went to an address the job
 * no longer holds, so it is never shown the address.
 */
function postingPageOf(payload: { scope?: string; via?: "email" }, request: Awaited<ReturnType<typeof readRequestForStatus>>):
  request is NonNullable<typeof request> & { contactEmail: string } {
  return payload.scope === "owner" && payload.via !== "email" && Boolean(request?.contactEmail) && !request!.account_owner_uid
    && !isInternalTestJob(request!.answerSource) && !request!.captureRights.consent_revoked;
}

/**
 * Whether the job page takes the 6-digit code at Accept, "Ask to meet" and "Agree to meet", with "Email me a code"
 * beside it (stress test S-2, owner-approved 2026-11-30; owner, 2026-12-02: any browser without the job's proof, proven
 * poster or not): an owner link of a site's job with an address that needs the browser's mark (not proven by its signed-in
 * account, not a test, not withdrawn), from a browser that does not hold it. Not on an emailed link that proves as it
 * opens (this very read marks its browser). `held`: the job's first email was held back by the daily email limits, so no
 * code has gone yet (X2-2; `firstEmailHeld`); "Email me a code" sends one, within the limits one address has.
 * `unproven`: the job's poster is not proven yet, so the page it was posted from may show the address (S-1: never after).
 */
async function codeEntryOffered(req: Request, payload: { scope?: string; via?: "email"; iat?: number; requestId: string },
  request: Awaited<ReturnType<typeof readRequestForStatus>>): Promise<{ held: boolean; unproven: boolean } | null> {
  if (payload.scope !== "owner" || !request?.contactEmail || request.captureRights.consent_revoked
    || isInternalTestJob(request.answerSource) || request.answerSource.capture_withdrawal
    || emailedLinkProves(payload, request.answerSource)) return null;
  const { posterProven, posterProvenByAccount } = await import("../utils/describedJob");
  if (posterProvenByAccount(request.answerSource) || browserHoldsSiteProof(req, payload.requestId, request.contactEmail)) return null;
  return { held: firstEmailHeld(request.answerSource), unproven: !posterProven(request.answerSource) };
}

/**
 * One deadline, from the start of a status request, for the parts of its response the page renders without: the
 * site advisory, the first-look words and the outlook. When it passes, each part not ready yet is null and the
 * response goes out with the status. The status itself, the simulation link, the consent and rights fields and the
 * answer never wait on it.
 *
 * 8 seconds: the outlook starts only once the Pipeline's preparation status is read (that read is capped at 5 s) and
 * then needs only store reads, so 5 s plus about 3 s for those; the site advisory (capped at 4 s) starts at once and
 * fits inside it. It also leaves the page's 15-second poll timeout room for the required reads.
 */
export const STATUS_OPTIONAL_DEADLINE_MS = 8_000;

/** The deadline the status route reads per request; tests shorten it here so they need not wait it out. */
export const statusRouteTiming = { optionalDeadlineMs: STATUS_OPTIONAL_DEADLINE_MS };

/** An optional part of the status response: its value (null when it failed), or `late` once the deadline passes. */
function optionalByDeadline<T>(work: Promise<T | null>, deadlineAtMs: number): Promise<{ value: T | null; late: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<{ value: null; late: true }>(resolve => {
    timer = setTimeout(() => resolve({ value: null, late: true }), Math.max(0, deadlineAtMs - Date.now())); });
  return Promise.race([work.then(value => ({ value, late: false })), late]).finally(() => clearTimeout(timer));
}

router.get("/:token/status", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const deadlineAtMs = Date.now() + statusRouteTiming.optionalDeadlineMs;
  const verifiedPayload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!verifiedPayload) {
    return res.status(404).json({ error: "That link is not valid any more.", code: "capture_token_invalid" });
  }

  let payload = verifiedPayload;
  try {
    const [brief, request] = await Promise.all([
      getBrief(payload.requestId), readRequestForStatus(payload.requestId, payload.captureId, payload.sceneId),
    ]);
    // The poster's email on this job is proven when this owner link went only to that address (`sitePoster.ts`): its
    // keyed hash and the moment, once. A link handed to the browser writes nothing here. Never the address itself.
    // A link made before the job's contact email last changed went to the old address: it proves nothing (stress test S-1,
    // owner-approved 2026-11-30; `siteLinkEmail.ts`).
    if (payload.scope === "owner" && emailedLinkProves(verifiedPayload, request?.answerSource) && request?.contactEmail
      && !request.captureRights.consent_revoked && !isInternalTestJob(request.answerSource)) {
      const email = request.contactEmail, stored = request.answerSource as Record<string, any>;
      // And this browser is the one that opened it: its presses for the job are the site's own (`siteProof.ts`).
      const proof = siteProofCookieFor(payload.requestId, email);
      if (proof) res.cookie(proof.name, proof.value, siteProofCookieOptions());
      // The address mark too: this browser may post more jobs for this address past the limits kept for one address.
      const addressProof = addressProofCookieFor(email);
      if (addressProof) res.cookie(addressProof.name, addressProof.value, addressProofCookieOptions());
      // A described job is listed once its poster is proven (owner, 2026-11-29; `describedJob.ts`): the first proof sends it
      // to the approved companies at once, not at the sweep's next turn.
      // The address is proven now: the first emails the daily limit held for its other unproven jobs go too (X2-2).
      const firstProof = !stored.poster_email_proof;
      void import("../utils/sitePoster").then(({ recordPosterEmailProof }) => recordPosterEmailProof(payload.requestId, email, stored))
        .then(() => firstProof ? Promise.all([
          import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId)),
          releaseHeldFirstEmails(email)]) : undefined)
        .catch(error => logger.warn({ error, requestId: payload.requestId }, "Could not save the job's poster key"));
    }
    // The site's own page shows the offers that fit: once its offer-fits email is queued, this read tells the outbox the
    // site saw them, so that email is not sent (X-4, `siteOfferNotice.ts`). Best effort; it never fails the read.
    if (payload.scope === "owner" && request && !request.captureRights.consent_revoked)
      void import("../utils/siteOfferNotice").then(({ recordSiteOfferNoticeSeen }) => recordSiteOfferNoticeSeen(payload.requestId, request.answerSource))
        .catch(() => undefined);
    // And its applications: the same read tells each company that applied that the site saw it (`siteSawApplication.ts`).
    if (payload.scope === "owner" && request && !request.captureRights.consent_revoked)
      void import("../utils/siteSawApplication").then(({ recordSiteSawApplications }) => recordSiteSawApplications(payload.requestId, request.answerSource))
        .catch(() => undefined);
    // A job link authenticates the same job after a video update. Current
    // progress follows the selected immutable revision; old receipts remain.
    if (request?.active_capture_id) payload = { ...payload, captureId: request.active_capture_id };
    // Optional parts that need only the request start now and never fail the read (`optionalByDeadline`).
    const optional = <T>(label: string, work: () => Promise<T | null>): Promise<T | null> => work().catch(error => {
      logger.warn({ error, requestId: payload.requestId }, `Could not read the status's ${label}`); return null; });
    const siteAdvisoryWork = payload.scope === "owner"
      ? optional("site advisory", () => loadCurrentSiteAdvisory(payload.requestId, payload.captureId,
        { expectedOwnerUid: request?.account_owner_uid ?? null })) : Promise.resolve(null);
    const firstLookWork = payload.scope === "owner" && request && !request.captureRights.consent_revoked
      ? optional("first look", () => loadFirstLookWords(payload.requestId, request.answerSource)) : Promise.resolve(null);
    // These reads depend only on the request, not on each other.
    const [captureSession, screening, walkthrough, footageArrivedFirst] = await Promise.all([
      db ? db.collection("captureUploadSessions").doc(payload.captureId).get().catch(() => null) : null,
      // Best-effort: an unreadable run queue is a missing rung, not a broken page.
      // Passes are counted against the pass mark the job itself set.
      request
        ? loadSceneScreening(payload.requestId, passMarkForJob(request as never, brief as never)).catch(() => null)
        : null,
      savedWalkthrough(payload),
      // A video that arrived before the job's account cannot be prepared after
      // the account exists; its status is never read as progress (2026-10-18).
      Boolean(request) && !request?.captureRights.consent_revoked
        ? footageArrivedBeforeAccount(payload.requestId, request) : false,
    ]);
    const footageBeforeAccount = footageArrivedFirst === true;

    // The readiness stage, when we can compute it. Absent when there is no
    // brief yet, which `projectTaskStatus` reads as "received".
    let stage: ReturnType<typeof assessReadiness>["stage"] | null = null;
    if (brief) {
      const gates = (request?.siteTaskGates as Record<string, string> | null) ?? {};
      stage = assessReadiness({
        answers: gates,
        captureMode: brief.captureMode,
        briefDrafted: true,
        briefConfirmed: Boolean(request?.site_task_brief_confirmed_at),
        evidence: {
          hasAny: true,
          hasVisual: Boolean(request?.capture_coverage),
          explainsTask: true,
          coversScene: request?.capture_coverage?.covers_scene ?? false,
          missingCoverage: request?.capture_coverage?.missing_coverage ?? undefined,
        },
        reconstructed: false,
        disclosedUnknown: disclosedUnknownGates(request),
      }).stage;
    }

    if (!walkthrough) {
      return res.status(503).json({ error: "The recording status could not be checked. Keep your original video and check again shortly.",
        code: "task_status_unavailable" });
    }
    const { upload, received: hasStoredCapture, uploadState } = walkthrough;

    const reconstruction = captureSession?.exists
      ? (captureSession.data()?.world_reconstruction as Record<string, any> | undefined)
      : undefined;
    // Simulation is switched off (owner, 2026-12-24): no 3D view, question, threshold or package of one is offered.
    const simulation = simulationOn();
    const sceneViewUrl =
      simulation && Boolean(request) && !request?.captureRights.consent_revoked && payload.scope !== "film" && reconstruction?.state === "ready"
        ? safeSceneViewUrl(reconstruction?.assets?.launchUrl)
          || safeSceneViewUrl(reconstruction?.assets?.panoUrl)
        : null;
    // The site's own scene preview (owner ask 2026-11-07), in every state of its job: owner
    // links only, only while its rights allow derived scenes, and only through a 15-minute
    // view ticket this owner link mints. It changes no status; it is a way to look.
    const scenePreviewUrl = simulation && payload.scope === "owner" && request?.captureRights.derived_scene_generation_allowed
      && !footageBeforeAccount && storedWebsiteScenePreview(captureSession?.data(), payload.captureId)
      ? scenePreviewViewUrl(payload.requestId, payload.captureId) : null;
    // Presence is only a readback hint. The stored failure itself is never
    // customer truth: verify current Pipeline/source/rights/context again.
    const preparationStatus = !footageBeforeAccount && payload.scope !== "film" && !request?.captureRights.consent_revoked
      && captureSession?.data()?.website_preparation
      ? await loadCurrentWebsitePreparationStatus(payload.requestId, payload.captureId) : null;
    // The WebApp's own watch (beta L3/L6): no status since the upload, or one
    // state too long. It covers uploads the Pipeline never reported on.
    const preparationOverdue = payload.scope !== "film" && !request?.captureRights.consent_revoked
      && websitePreparationOverdue(captureSession?.data()?.website_preparation_watch);
    // With simulation off and no video ready yet, the stored ending of the work is still the job's state.
    const companyClipStored = storedCompanyClip(captureSession?.data(), payload.captureId) !== null;
    const sceneProgressionWork = (simulation || !companyClipStored) && preparationStatus?.state === "handed_off"
      ? loadWebsiteSceneProgression(payload.requestId, payload.captureId) : Promise.resolve(null);
    // The site's answer needs only the preparation status read above (its robot fit).
    const answerParams = payload.scope === "owner" && request && !request.captureRights.consent_revoked
      ? { requestId: payload.requestId, request: request.answerSource, brief, videoReceived: hasStoredCapture,
        robotFit: preparationStatus?.robotFit ?? null } : null;
    // The outlook needs only the answer's state and reason: it gets the bare answer, not the company reads after it.
    const bareAnswerWork = optional("first-look assessment", () => bareSiteAnswerForStatus(answerParams));
    const companyStatusWork = siteCompanyStatus(answerParams);
    // The job's outlook, from the one shared loader every caller uses (review, 2026-11-11), given what this read
    // already holds so it reads the Pipeline no second time. Where this read did not read the preparation status
    // (a video before the account, withdrawn permission) or the capture session, the loader reads them itself. A
    // read that fails gives no outlook, and the page then shows the working screen. Reading it never queues or
    // sends anything. Optional: it waits on the response deadline only.
    const preparationRead = !footageBeforeAccount && !request?.captureRights.consent_revoked;
    const outlookWork = payload.scope === "owner" && request
      ? optional("outlook", () => import("../utils/jobOutlook").then(({ loadJobOutlook }) => loadJobOutlook(payload.requestId,
        preparationRead && captureSession ? { record: request.answerSource, captureId: payload.captureId,
          session: captureSession.data(), preparationStatus, sceneProgression: sceneProgressionWork, answer: bareAnswerWork,
          brief } : undefined)))
      : Promise.resolve(null);
    const [sceneProgression, successThresholds, ownerAnswer, companyStatus] = await Promise.all([
      sceneProgressionWork,
      // The job's proposed success thresholds, for the owner to confirm: they exist only once the scene is handed off.
      simulation && payload.scope === "owner" && preparationStatus?.state === "handed_off"
        ? loadOwnerSuccessView(payload.requestId, payload.captureId) : null,
      bareAnswerWork, companyStatusWork,
    ]);
    // The site's answer to the optional question about the guessed object to move, bound to this exact source.
    const targetChoiceAnswer = simulation && payload.scope === "owner" && preparationStatus
      ? currentTaskTargetChoiceAnswer(captureSession?.data(), preparationStatus) : null;
    // The place answer is kept apart from the object's (2026-11-12): it changes nothing the page says about the job.
    const placeAnswer = simulation && payload.scope === "owner" && preparationStatus
      ? currentPlaceAnswer(captureSession?.data(), preparationStatus) : null;
    const asked = preparationStatus?.state !== "authority_ended" ? preparationStatus?.question ?? null : null;
    const question = simulation && payload.scope === "owner" && asked && (asked.kind === "task_destination_choice" ? placeAnswer === null
      : !targetChoiceAnswer || targetChoiceAnswer === "none_of_these") ? asked : null;

    const destinationPicture = question?.kind === "task_destination_choice" && question.picture
      && request?.captureRights.derived_scene_generation_allowed && !request?.captureRights.consent_revoked
      ? destinationPictureUrl(payload.requestId, payload.captureId, question.picture.png_sha256) : null;
    const status = projectTaskStatus(
      taskStatusInputFrom({
        active_capture_id: request?.active_capture_id,
        site_task_brief_confirmed_at: request?.site_task_brief_confirmed_at,
        capture_coverage: request?.capture_coverage ?? null,
        briefDrafted: Boolean(brief),
        siteNamedTask: Boolean(brief) && !isPlaceholderSummary(brief!.summary),
        hasStoredCapture,
        footageBeforeAccount,
        consentRevoked: request?.captureRights.consent_revoked,
        // Withdrawn before it ever had a video: the job posted from its description alone (owner-approved, H-18).
        withdrawnWithoutVideo: (request?.answerSource.capture_withdrawal as { descriptionOnly?: unknown } | undefined)?.descriptionOnly === true,
        jobWorkWindow: request?.jobWorkWindow ?? null,
        scenePreviewReady: Boolean(sceneViewUrl),
        visualReconstructionReady: payload.scope === "owner" && request?.visualReconstructionReady === true,
        scenePreparationFailed: reconstruction?.state === "failed",
        ownerClosureOutcome: payload.scope === "owner" ? request?.ownerClosureOutcome : null,
        preparationOutcome: payload.scope === "owner" && request && !request.captureRights.consent_revoked
          ? request.preparationOutcome : null,
        preparationStatus,
        targetChoiceAnswer,
        targetChoiceRestoringGuess: payload.scope === 'owner' && targetChoiceAnswer === 'confirm_guess'
          && preparationStatus?.state === 'awaiting_inputs'
          && taskTargetSelection(captureSession?.data()).restoringGuess,
        preparationOverdue,
        sceneProgression,
        // The same stored fact as the job page's outlook and a company's download; never on a film-only link.
        videoReady: companyClipStored,
        simulationDelivered: simulation && payload.scope !== "film"
          && storedCompanySimulation(captureSession?.data(), payload.captureId) !== null,
        stage,
        screening: request?.captureRights.consent_revoked ? null : screening,
        site_task_triage: request?.screenGateEnded ? null : request?.site_task_triage ?? null,
        site_task_scope: request?.site_task_scope ?? null,
        bookingUrl: bookingUrl(),
        account_owner_uid: request?.account_owner_uid ?? null,
        capture_owner_uid: request?.capture_owner_uid,
        jobAccess: request?.jobAccess ?? null,
        ...(request ? { recommended: request.recommended } : {}),
      }),
    );

    // Retention alone is not an active review or permission to process. The
    // desktop must show the same hold as the phone while preserving the saved
    // receipt (and must never ask for a replacement recording in that state).
    // A specific hold still wins; an overdue watch keeps its own, newer message.
    if (!request?.captureRights.consent_revoked && reconstruction?.state !== "failed" && !preparationStatus
      // Switched off, a saved video with no copy for companies yet reads "assessing" (`videoStatus`): the hold still wins.
      && (status.decision === "footage_received" || (!simulation && status.decision === "assessing" && !companyClipStored))
      && (upload.processingHold || (uploadState !== "processing_ready" && !preparationOverdue))) {
      status.headline = upload.processingHold?.detail
        ?? "Your video is saved. Processing has not been confirmed. Keep your original video; you do not need to record or upload it again.";
      status.decision = "footage_received";
      status.operatorAction = null;
    }
    // A held recording still awaits the brief: the hold is the headline, and
    // confirming stays the site's one step.
    if (!request?.captureRights.consent_revoked && status.decision === "confirm_brief" && hasStoredCapture
      && upload.processingHold) {
      status.headline = upload.processingHold.detail;
    }
    // Footage waits for a saved job (`authorizeCaptureUpload`), so an unclaimed
    // owner link offers the claim from the start, not from brief confirmation
    // onward. A film-only link never receives one.
    const claimUrl = request && payload.scope !== "film" && !request.account_owner_uid
      ? `${appOrigin()}/claim/${createSiteClaimToken(payload.requestId)}`
      : null;

    // The optional parts: whatever is ready by the deadline; the rest is null and the status goes out without it.
    // The per-job site assessment ended (owner decision 2026-11-11): the
    // status never advertises a retry and wakes no queue. The fields stay,
    // constant, so older pages keep reading the same shape.
    const [{ value: siteAdvisory }, { value: firstLookTable }, outlookRead] = await Promise.all([
      optionalByDeadline(siteAdvisoryWork, deadlineAtMs), optionalByDeadline(firstLookWork, deadlineAtMs),
      optionalByDeadline(outlookWork, deadlineAtMs)]);
    const outlook = outlookRead.value;
    // The job's brief (`jobBrief.ts`): its questions replace the catalog's on the site's page while it is current and
    // used; a job with a reading and none gets one written in the background, never waited for.
    const ownerRecord = payload.scope === "owner" && request && !request.captureRights.consent_revoked ? request.answerSource : null;
    if (ownerRecord && jobBriefOfRecord(ownerRecord, brief).wanted) requestJobBrief(payload.requestId);
    const siteBrief = ownerRecord ? siteJobBriefOf(ownerRecord, brief) : null;
    // Whether the brief may still land: the quick taps after posting wait a few seconds for it (owner, 2026-11-30).
    const siteBriefPending = ownerRecord && !siteBrief ? await jobBriefPending(ownerRecord, brief).catch(() => false) : false;
    // The drawing the brief chose for the job's picture, as companies' cards show it (`jobDrawings.ts`), for the owner only.
    const jobDrawing = ownerRecord ? jobDrawingOfRecord(ownerRecord, brief) : null;
    // The brief's draft of what counts as done (design 2026-12-14), for the owner's box only; never a company's.
    const successRuleDraft = ownerRecord ? successRuleDraftOfRecord(ownerRecord, brief) : null;
    return res.status(200).json({
      ok: true,
      scope: payload.scope,
      siteAdvisory,
      assessment_retry_available: false,
      assessment_job_id: null,
      assessment_run_id: null,
      status,
      // Retention only: a saved recording does not prove processing started.
      captureReceived: hasStoredCapture,
      uploadState,
      processingHold: upload.processingHold ?? null,
      summary: request?.captureRights.consent_revoked ? null : brief?.summary ?? null,
      claimUrl,
      sceneViewUrl: scenePreviewUrl ?? (status.resultSuperseded ? null : sceneViewUrl),
      // Opaque ids and position labels only; no frame or person pixels.
      // The optional place question (2026-11-12): ids and place kinds only; the picture through its 15-minute ticket.
      // Answered: the page says only that it has the answer.
      destinationAnswered: payload.scope === "owner" && placeAnswer !== null,
      // Only with its picture (the places are told apart by the letters drawn on it): without one, nothing is asked.
      destinationChoice: destinationPicture && question?.kind === "task_destination_choice" ? {
        questionDigest: question.question_digest, objectLabel: question.semantic_label,
        guessedCandidateId: question.guessed_candidate_id,
        candidates: question.candidates.map(row => ({ id: row.candidate_id, place: placeKindOf(row.label) })),
        pictureUrl: destinationPicture } : null,
      targetChoice: question && question.kind === "task_target_choice" ? { questionDigest: question.question_digest, semanticLabel: question.semantic_label,
        ...(targetChoiceAnswer === 'none_of_these' ? {rejected: true} : {}),
        guessedCandidateId: question.guessed_candidate_id,
        candidates: question.candidates.map(row => ({ id: row.candidate_id, label: row.label,
          referenceTimeMs: row.reference_time_ms })) } : null,
      // Which robots fit the job by spec sheet: an estimate for the owner, never a physical test.
      robotFit: payload.scope === "owner" ? preparationStatus?.robotFit ?? null : null,
      // The robots checked before any spend and why none fits, for the owner only, while the job is held on it.
      robotFitHold: simulation && payload.scope === "owner" && preparationStatus?.state === "awaiting_inputs"
        && preparationStatus.robotFitPrecheck?.status === "no_fit" ? preparationStatus.robotFitPrecheck : null,
      // How the robots are scored, for the owner only: confirm, or say it is wrong. Never a number to edit.
      successThresholds: payload.scope === "owner" && !request?.captureRights.consent_revoked ? successThresholds : null,
      // Which robot most likely fits the job, for the owner only: a fit check against published specifications.
      answer: ownerAnswer && companyStatus ? { ...ownerAnswer, sharing: companyStatus.sharing, companies: companyStatus.companies } : ownerAnswer,
      // This browser does not hold the job's mark, and the job needs one: the page takes the 6-digit code at the presses
      // that need it, with "Email me a code" (S-2; owner, 2026-12-02). Not on an emailed link whose own open marks the
      // browser. The address the code goes to, in full, only on the page the job was posted from while its poster is
      // unproven (S-1).
      ...await codeEntryOffered(req, verifiedPayload, request).then(entry => entry ? { proofCodeEntry: true,
        ...(entry.held ? { proofCodeHeld: true } : {}),
        ...(entry.unproven && postingPageOf(verifiedPayload, request) ? { proofCodeTo: request.contactEmail } : {}) } : {}),
      // While its poster is unproven, the page it was posted from shows the job's address, to correct it (S-1).
      companyStatus: companyStatus?.described && "unproven" in companyStatus.described && companyStatus.described.unproven === true
        && postingPageOf(verifiedPayload, request)
        ? { ...companyStatus, described: { ...companyStatus.described, sentTo: request.contactEmail } } : companyStatus,
      // The site's tap answers to the few quick questions (PACKAGE_E E1), for the owner only.
      jobFacts: payload.scope === "owner" && request && !request.captureRights.consent_revoked ? readJobFacts(request.answerSource) : null,
      // The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), for its Job settings; none is any kind.
      robotKinds: payload.scope === "owner" && request && !request.captureRights.consent_revoked ? robotPreferenceOf(request.answerSource) : null,
      // What the site would be open to (design 2026-12-14; `openTo.ts`), for its job page; none is an empty list.
      openTo: payload.scope === "owner" && request && !request.captureRights.consent_revoked ? openToOf(request.answerSource) : null,
      // The job's dates (owner, 2026-12-08; `jobDates.ts`), for its Job settings; none when it has none.
      jobDates: payload.scope === "owner" && request && !request.captureRights.consent_revoked ? jobDatesOf(request.answerSource) : null,
      // The rules for visitors (owner, 2026-12-08; `siteVisit.ts`), for the owner's Job settings only.
      visitRules: payload.scope === "owner" && request && !request.captureRights.consent_revoked ? visitRulesOf(request.answerSource) : null,
      // What the video reading says the job is and handles: the quick questions choose themselves by its kind and name
      // its object ("How heavy is the cake batter?").
      jobReading: payload.scope === "owner" && request && !request.captureRights.consent_revoked ? jobReadingOf(request.answerSource) : null,
      // The job brief's questions, for the owner only, in place of the catalog's while the brief is used.
      jobBrief: siteBrief ? siteJobBriefPayload(siteBrief) : null,
      jobBriefPending: siteBriefPending,
      successRuleDraft,
      ...(jobDrawing ? { jobDrawing } : {}),
      // The first look as the Pipeline's published table words it (conditional rows said plainly), for the owner only.
      firstLookTable,
      // The job's outlook (`jobOutlook`): the one decision the page shows its screen from, for the owner only.
      outlook,
      // What the delivered simulation holds, for the owner only: the page says when it is the room without the job's
      // object or has no success rule, as a company is told (`simulationContentsOf`). Null before one is delivered.
      simulationContents: simulation && payload.scope === "owner" && request && !request.captureRights.consent_revoked
        ? deliveredSimulationContents(captureSession?.data(), payload.captureId) : null,
      // The outlook missed the deadline: the page keeps its last good one rather than show a phase it does not know.
      ...(outlookRead.late && payload.scope === "owner" && request ? { outlookLate: true } : {}),
      // Optional text alerts (owner, 2026-11-28), only while the feature is on, for the owner of a job not withdrawn:
      // the state and the number's last two digits, never the number.
      ...(textAlertsEnabled() && payload.scope === "owner" && request && !request.captureRights.consent_revoked
        && !request.answerSource.capture_withdrawal ? { textAlerts: textAlertsViewOf(request.answerSource[TEXT_ALERTS_FIELD]) } : {}),
    });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not load task status");
    return res.status(503).json({ error: "The status could not be loaded", code: "task_status_unavailable" });
  }
});


/* ------------------------------------------------------- task item inventory */

/**
 * The objects the robot has to handle, so the Pipeline can build sim-ready
 * versions of them rather than only the room.
 *
 * A walkthrough gives us the scene. It does not give us the tote a robot grasps
 * or the cartons it stacks -- and those are frequently filmed clear, because a
 * clear work area is the honest thing to capture. So we list the items and ask
 * for a few example photos of each. We suggest what we can read out of the task
 * description; the operator corrects and completes the list.
 *
 * Declaring an item is an operating statement about the site, so mutations need
 * an owner link -- the same boundary the brief confirmation draws. Reading is
 * open to any valid link, and photographing the items (on the uploads route) is
 * capture a film-only colleague can do.
 */
const itemSchema = z
  .object({
    /** Present when editing an existing item; absent to add a new one. */
    itemId: z.string().trim().max(120).optional(),
    label: z.string().trim().min(1).max(120),
    locationNote: z.string().trim().max(400).optional(),
    quantityHint: z.string().trim().max(120).optional(),
  })
  .strict();

/** The item list, seeded from the brief the first time it is read. */
router.get("/:token/items", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ ready: false, error: "This link is not valid or has expired." });
  }

  try {
    let inventory = await getItemInventory(payload.requestId);
    if (!inventory) {
      // First read: propose items from the drafted brief so the operator starts
      // from a list to correct rather than a blank one to fill. Seeded once so
      // the suggestions are real items that can receive photos.
      const brief = await getBrief(payload.requestId).catch(() => null);
      inventory = await initializeItemInventory(deriveItemInventory({
        requestId: payload.requestId,
        taskSummary: brief?.summary ?? null,
      }));
    }
    return res.status(200).json({
      ok: true,
      scope: payload.scope,
      requestedShots: REQUESTED_ITEM_SHOTS,
      ...presentInventory(inventory),
    });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not load the task item inventory");
    return res.status(503).json({ error: "The item list could not be loaded", code: "item_inventory_unavailable" });
  }
});

/** Add an item, or edit one. Owner scope: declaring an item is an attestation. */
router.post("/:token/items", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This link is not valid or has expired." });
  }
  if (payload.scope !== "owner") {
    return res.status(403).json({
      error:
        "This is a film-only link. Photographing the items is fine, but only an owner link can " +
        "change the item list.",
      code: "capture_token_film_only",
    });
  }

  const parsed = itemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "That item is invalid", code: "item_invalid" });
  }

  try {
    const record = await upsertItem(payload.requestId, parsed.data);
    return res.status(200).json({ ok: true, scope: payload.scope, ...presentInventory(record) });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not save a task item");
    return res.status(503).json({ error: "The item could not be saved", code: "item_inventory_unavailable" });
  }
});

/** Remove an item. Owner scope, same reason. */
router.delete("/:token/items/:itemId", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This link is not valid or has expired." });
  }
  if (payload.scope !== "owner") {
    return res.status(403).json({
      error: "This is a film-only link. Only an owner link can change the item list.",
      code: "capture_token_film_only",
    });
  }

  try {
    const record = await removeItem(payload.requestId, String(req.params.itemId || "").trim());
    return res.status(200).json({ ok: true, scope: payload.scope, ...presentInventory(record) });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not remove a task item");
    return res.status(503).json({ error: "The item could not be removed", code: "item_inventory_unavailable" });
  }
});

/** The job's tape-measure readings. Either link scope: measuring is capture, like item photos. */
router.get("/:token/measurements", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This link is not valid or has expired." });
  }
  try {
    const record = await getMeasurements(payload.requestId);
    return res.status(200).json({ ok: true, scope: payload.scope, ...presentMeasurements(record) });
  } catch (error) {
    logger.error({ error, requestId: payload.requestId }, "Could not load site measurements");
    return res.status(503).json({ error: "The measurements could not be loaded.", code: "measurements_unavailable" });
  }
});

/** Replace the readings. The body names the revision it read; a newer save wins and is returned. */
router.put("/:token/measurements", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This link is not valid or has expired." });
  }
  const parsed = measurementSaveSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ code: "measurements_invalid",
      error: "These measurements could not be read. Reload the page and try again." });
  }
  try {
    // The verifier reads an absent scope as owner; the record keeps that reading.
    const record = await saveMeasurements(payload.requestId, parsed.data,
      { scope: payload.scope === "film" ? "film" : "owner" });
    return res.status(200).json({ ok: true, scope: payload.scope, ...presentMeasurements(record) });
  } catch (error) {
    if (error instanceof MeasurementInputError) {
      return res.status(400).json({ code: "measurements_invalid", error: error.message });
    }
    if (error instanceof MeasurementRevisionConflict) {
      return res.status(409).json({ code: "measurements_changed",
        error: "Someone saved measurements for this job after this page loaded.",
        scope: payload.scope, ...presentMeasurements(error.latest) });
    }
    logger.error({ error, requestId: payload.requestId }, "Could not save site measurements");
    return res.status(503).json({ error: "The measurements could not be saved.", code: "measurements_unavailable" });
  }
});

export default router;
