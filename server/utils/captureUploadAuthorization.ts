/**
 * Whether the person holding a capture link may upload *right now*.
 *
 * ## The token names a place, not a permission
 *
 * Until now a capture token was only ever minted for a request that had already
 * cleared the screen and been dispatched, so holding a valid token was the same
 * thing as being allowed to use it. That let the link be issued late — after the
 * verdict, in an email — which meant a site that already knew it had passed
 * still had to go and find an inbox.
 *
 * Issuing the link at submit to everyone breaks that equivalence, and this is
 * what replaces it: the token still names exactly one storage destination, and
 * whether writing there is allowed is re-read from the request every single
 * time. A link is a capability to a place; permission is a fact about the
 * request, and facts change.
 *
 * ## Which is also the feature
 *
 * Because permission is read live, a link issued to a site that did not clear
 * the screen is not dead — it is a status page that becomes an upload page the
 * moment the thing blocking it resolves. A call that settles a marginal answer,
 * an operator correcting a gate, footage evidence landing: any of them turn the
 * same URL live, with nobody sending a second email. That is the difference
 * between handing someone a handle and promising to come back to them.
 *
 * ## One rule, not a second opinion
 *
 * The decision is `decideCaptureDispatch`, the same function that decides
 * whether a capture is dispatched at all. This module does not re-derive it,
 * soften it, or add a case. If the rule says hold, the upload is refused with
 * the rule's own reason — so the sentence a site reads on the page and the
 * sentence in our logs are the same sentence, and there is no way for the two
 * to drift apart.
 *
 * ## Source ownership is independent of account setup
 *
 * A new website job has a server-assigned capture subject before it receives
 * bytes. Its signed owner/film link and current recording grant authorize an
 * upload. A later verified account claim adds access without changing that
 * source identity. Legacy ownerless captures keep their historical hold.
 */

import { hasCurrentRecordingConsent } from "./recordingConsent";
import { canGrantInitialRecordingConsent, jobOutsideApprovedRegion } from "./descriptionAuthority";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { bindingGateFieldIds, isCaptureMode } from "../../client/src/data/siteTaskQualification";
import type { InboundRequest } from "../types/inbound-request";
import { CAPTURE_REGION_UNAPPROVED_DETAIL, decideCaptureDispatch, type CaptureDispatchDecision } from "./captureDispatch";
import { footageArrivedBeforeAccount } from "./siteWalkthrough";
import { websiteCaptureOwnerUid } from "./websiteCaptureOwner";
import { FOOTAGE_BEFORE_ACCOUNT_SENTENCE } from "./taskPreparationOutcome";

export interface CaptureUploadAuthorization {
  /** Whether bytes may be written for this request right now. */
  allowed: boolean;
  /** Machine-readable hold reason, straight from the dispatch rule. */
  holdReason: string | null;
  /** The hold in a sentence a site can act on. */
  detail: string | null;
  /**
   * What the site itself told us that is standing in the way, in its own
   * words, each already carrying what would flip it. Empty when the hold is
   * not about a gate answer.
   */
  blockers: string[];
  /** Marginal answers a form could not settle — the agenda for a call. */
  openQuestions: string[];
  /** What the site chose at intake, when known (a stored `site_visit` stays readable). */
  captureMode?: string | null;
  /** Only an owner of a new prose-only job may make its first recording grant. */
  recordingConsentAvailable?: boolean;
}

/** The hold for footage sent before its job is saved to an account. */
export const SITE_ACCOUNT_REQUIRED = "site_account_required";
export const SITE_ACCOUNT_REQUIRED_DETAIL = "Save this job to your account before you send its video.";
/** The hold for a job whose video arrived before it was saved to an account. */
export const FOOTAGE_BEFORE_ACCOUNT = "footage_before_account";
export const FOOTAGE_BEFORE_ACCOUNT_DETAIL = FOOTAGE_BEFORE_ACCOUNT_SENTENCE;
/** The hold for a job its site withdrew: nothing is recorded on it again. The job page has its own view for it. */
export const RECORDING_CONSENT_WITHDRAWN = "recording_consent_withdrawn";
export const RECORDING_CONSENT_WITHDRAWN_DETAIL = "Recording permission was withdrawn. This link no longer accepts footage.";
/** The read-only hold for a stored site job that still has to be converted to self-capture. */
export const CAPTURE_MODE_NOT_CONVERTED = "capture_mode_not_converted";
export const CAPTURE_MODE_NOT_CONVERTED_DETAIL = "This job still asks for a filming visit, which is retired. It is switched to "
  + "the site filming the job itself the first time the site's link is checked or the video queue next considers the job.";

function held(
  holdReason: string,
  detail: string,
  request?: InboundRequest | null,
): CaptureUploadAuthorization {
  return {
    allowed: false,
    holdReason,
    detail,
    blockers: request?.site_task_triage?.blockers ?? [],
    openQuestions: request?.site_task_triage?.open_questions ?? [],
    captureMode: request?.request?.capture_mode ?? null,
  };
}

/**
 * Read the live verdict for a request behind a capture link.
 *
 * Fails closed on every path that cannot establish the answer — no store, no
 * request, a read that threw. An upload is a billed reconstruction downstream,
 * so "we could not tell" has to mean no.
 */
export async function authorizeCaptureUpload(
  requestId: string,
  /** `readOnly`: answer without writing anything; a job that would need converting is held instead of converted. */
  options: { readOnly?: boolean } = {},
): Promise<CaptureUploadAuthorization> {
  if (!db) {
    return held(
      "store_unavailable",
      "We cannot check this link right now. Keep your original video and try again shortly.",
    );
  }

  let request: InboundRequest | null = null;
  try {
    const snapshot = await db.collection("inboundRequests").doc(requestId).get();
    request = snapshot.exists ? (snapshot.data() as InboundRequest) : null;
  } catch {
    return held(
      "store_unavailable",
      "We cannot check this link right now. Keep your original video and try again shortly.",
    );
  }

  if (!request) {
    return held("request_missing", "We can't find a job for this link.");
  }

  // Filming visits are retired (owner, 2026-11-11). A stored site job that asked for one, or that
  // predates the question, is converted the way the site's own "I'll film it myself" switch always
  // did: the request and brief become self-capture and the gates are re-scored under that mode.
  // Offering the upload link alone is not enough: a recording under a stored visit is refused later
  // (`observeWebsiteCaptureOwner` requires self-capture), and visit-only blockers would stay in its triage.
  if (request.request?.buyerType === "site_operator" && request.request?.capture_mode !== "self_capture") {
    if (options.readOnly === true) return held(CAPTURE_MODE_NOT_CONVERTED, CAPTURE_MODE_NOT_CONVERTED_DETAIL, request);
    try {
      const { switchSiteToSelfCapture } = await import("./siteTaskBrief");
      await switchSiteToSelfCapture(requestId, "filming_visits_retired");
      const converted = await db.collection("inboundRequests").doc(requestId).get();
      request = converted.exists ? (converted.data() as InboundRequest) : request;
    } catch {
      return held(
        "store_unavailable",
        "We cannot check this link right now. Keep your original video and try again shortly.",
      );
    }
  }

  // The site's own withdrawal (`recordWebsiteCaptureWithdrawal`) is said as a withdrawal, the job page's
  // `recording_consent_withdrawn` view, never as a permission its owner could still give: the withdrawal also revokes the
  // grant, which read as "The site owner must confirm the current recording permission" (stress test, 2026-11-29).
  if ((request as Record<string, any>).capture_withdrawal) return held(RECORDING_CONSENT_WITHDRAWN, RECORDING_CONSENT_WITHDRAWN_DETAIL, request);

  if (!hasCurrentRecordingConsent(request.request?.consent_attestation)) {
    // Outside the approved region no recording agreement is offered: the page says plainly the video cannot be taken.
    if (jobOutsideApprovedRegion(request)) return held("capture_region_unapproved", CAPTURE_REGION_UNAPPROVED_DETAIL, request);
    return { ...held("recording_consent_required", "The site owner must confirm the current recording permission before uploading.", request),
      recordingConsentAvailable: canGrantInitialRecordingConsent(request) };
  }

  // Before the dispatch rule: what is already true of the footage outranks a
  // hold on sending more. Unreadable is not "yes"; the account rule below holds.
  if (await footageArrivedBeforeAccount(requestId, request) === true) {
    return held(FOOTAGE_BEFORE_ACCOUNT, FOOTAGE_BEFORE_ACCOUNT_DETAIL, request);
  }

  // `requiresHumanReview` is false here on purpose, and it is worth saying why:
  // the flag lives on a qualification result this path does not have. Passing
  // false asks the narrower question — "do the gates and provenance allow a
  // capture" — and a request that a human has parked is held by its stored
  // disposition rather than by a flag we would be inventing.
  const decision: CaptureDispatchDecision = decideDispatchForRequest(request, false);

  if (!decision.dispatch) {
    return held(decision.holdReason, decision.detail, request);
  }

  // Blueprint filming visits are retired (2026-11-11), so a job that once
  // asked for a visit is uploaded to through this same link like any other.

  const sourceOwner = websiteCaptureOwnerUid(request);
  if (typeof sourceOwner !== "string" || !sourceOwner) {
    return held(SITE_ACCOUNT_REQUIRED, SITE_ACCOUNT_REQUIRED_DETAIL, request);
  }

  return {
    allowed: true,
    holdReason: null,
    detail: null,
    blockers: [],
    openQuestions: [],
    captureMode: request.request?.capture_mode ?? null,
  };
}

/**
 * Decide whether capture starts for this submission, and on what terms.
 *
 * The inputs are all already computed: the deterministic gate verdict, the
 * review clamp, and the capture mode the site chose at intake. This adds no
 * judgement of its own — it is the existing one-way door applied at the moment
 * a submission is otherwise finished being screened.
 *
 * Capture mode comes off the stored request. Absent means the submission
 * predates the question, and `decideCaptureDispatch` holds rather than assuming
 * nobody has to travel.
 */
export function decideDispatchForRequest(
  request: InboundRequest,
  requiresHumanReview: boolean,
): CaptureDispatchDecision {
  const captureMode = isCaptureMode(request.request.capture_mode)
    ? request.request.capture_mode
    : null;

  return decideCaptureDispatch({
    disposition: request.site_task_triage?.disposition,
    requiresHumanReview,
    unanswered: request.site_task_triage?.unanswered_field_ids,
    captureMode,
    // Provenance is absent for every inbound submission, which reads as
    // operator-stated -- correct, because the site answered these itself. The
    // binding list still matters: it is what stops an outbound-converted
    // request dispatching on gates nobody confirmed.
    // Every job is self-filmed since 2026-11-11 (visits retired), so the
    // gates that bind are the self-capture ones whatever was stored.
    bindingFieldIds: bindingGateFieldIds("self_capture"),
    gateAnswerSources: request.site_task_gate_sources ?? null,
    captureRegion: request.request.capture_region ?? null,
  });
}
