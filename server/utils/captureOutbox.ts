import { jobAlertIsCurrent, type JobAlertContext } from "./newJobAlerts";
import { companyIntroductionEmailEnd, HELD_STATUS, introductionEmailCheck, settleHeldSiteIntroductions } from "./jobIntroductionGate";
import { outcomeQuestionIsCurrent } from "./jobOutcomeGate";
import { withdrawalNoticeIsCurrent } from "./withdrawalCompanyNotice";
import { simulationReadyNoticeIsCurrent } from "./simulationReadyNotice";
import { pilotRequestEmailIsCurrent } from "./pilotOffers";
import { siteOfferNoticeIsCurrent } from "./siteOfferNotice";
import { siteSawApplicationIsCurrent } from "./siteSawApplication";
/**
 * Durable delivery for site lifecycle and evaluation notices once enqueued.
 *
 * The document id deduplicates notification intent. A transactional claim
 * fences concurrent request, scheduler and pump callers; a separate dispatch
 * marker consumes an attempt before the provider call. Expired pre-dispatch
 * claims can recover.
 *
 * Every send carries a provider idempotency key derived from the document id,
 * so the provider sends one row at most once however often it is asked inside
 * its 24-hour window (captureOutboxRetry.ts). What happens after a try:
 *
 * | Outcome of the try                          | Row afterwards                          |
 * | ------------------------------------------- | --------------------------------------- |
 * | accepted                                    | `sent`                                  |
 * | unknown (5xx, timeout, restart mid-send)    | `unknown`, sent again with the same key |
 * |                                             | after a backoff until confirmed; once   |
 * |                                             | the window closes it is not sent again  |
 * |                                             | and the monitor alerts                  |
 * | transient refusal (429, account at fault)   | `pending`, retried after a backoff for  |
 * |                                             | up to 36 hours, then `failed`           |
 * | permanent refusal (bad recipient, payload)  | `failed` at once                        |
 * | the check before dispatch could not be read | `pending`, deferred with the same       |
 * |                                             | backoff and age bound; nothing was sent |
 *
 * A `pending` row was definitely never delivered, so the two digests are built again on it, tried or not; words that
 * differ from those a key was asked with go under another key. An `unknown` row keeps the words and key it went with.
 *
 * A row that has had an unknown outcome stays `unknown` until a send is
 * confirmed: it is never recast as pending, failed or cancelled, because the
 * site may already have the email. A row left `unknown` by a dispatch that
 * carried no key (every such row from before keys existed) is never sent again.
 *
 * This does not make producer state changes atomic with enqueueOutbox: callers
 * must retain their own pending intent for recovery. enqueueOutbox reports both
 * duplicate intent and storage failure as enqueued:false; the second also as
 * failed:true.
 */

import { createHash, randomUUID } from "node:crypto";
import { automationBatch } from "./automationBatch";
import { taskLifecycleNotificationIsCurrent } from "./taskLifecycleNotificationAuthority";
import { clarificationNoticeIsCurrent } from "./jobClarifications";
import { replyReminderIsCurrent, SITE_QUESTION_WAIT_MAX_MS, siteQuestionNoticeWaits } from "./siteReplyReminders";
import { applicationReminderIsCurrent } from "./siteApplicationReminders";
import { answersDigestCheck, isAnswersDigestKey } from "./siteAnswerDigest";
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { sendEmail } from "./email";
import { brandedEmail, CUSTOMER_JOB_EMAIL_IDENTITY } from "./emailLayout";
import { isValidEmailAddress } from "./validation";
import { commercialUnsubscribeUrl, emailAddressIsBlocked } from "./email-suppression";
import { getOpsAutomationLeaderLease } from "./automationLeaderLease";
import { trackBackgroundWork } from "./gracefulShutdown";
import { readWorkerHeartbeat } from "./workerHeartbeat";
import { accountNoticeDigest, accountNoticeDispatchBlocker, type AccountNoticeContext } from "./accountNotice";
import { robotTeamAccessNotificationAuthority, type RobotTeamAccessNoticeContext } from "./robotTeamAccessNotificationAuthority";
import { loadIsInternalTestJob } from "./internalTestJob";
import { internalTestRowMayBeDelivered } from "./internalTestCompany";
import { attemptIsDue, MAX_UNDELIVERED_AGE_MS, providerIdempotencyKey, RESEND_WINDOW_MS, retryDelayMs,
  undeliveredAgeMs, unknownRowState, WAITING_FOR_QUESTION_CHECK } from "./captureOutboxRetry";

export const CAPTURE_OUTBOX_COLLECTION = "captureOutbox";

/**
 * What the message is about (owner, 2026-11-19: 43 kinds down to the 12 the one job needs). Drives nothing here;
 * for the record and metrics.
 */
export type OutboxKind =
  | "fleet_camera"
  /** Fleet: any trouble at a station, its end, or a station gone silent, to each person who turned on alerts (`fleetWatch.ts`). */
  | "fleet_watch"
  /** Reviewed account notices: Terms and Privacy Policy updates, which the law asks us to tell account holders. */
  | "account_notice"
  /** Site: we have its job, with the private link to its job page. */
  | "task_received"
  /** Site: the retired reminder of an unopened job link (stress test X-1, 2026-11-30; retired by the owner, 2026-12-02).
   * Kept so a row queued before is read and cancelled at dispatch (`taskLifecycleNotificationAuthority.ts`). */
  | "job_link_reminder"
  /** Site: a fresh private link to its job page, asked for from an expired one (its way back in, like a password reset). */
  | "fresh_link"
  /** Site: its older job is not fully in front of companies; once, asking it to agree to the current statement on its page
   * (owner, 2026-12-02; `olderJobAgreementEmail.ts`). */
  | "older_job_agreement"
  /** Site: the link to its list of all its jobs, asked for from one job's page; to the job's own email, no job detail
   * (owner, 2026-11-28; `posterJobsToken.ts`). */
  | "your_jobs"
  /** Site: its job went to the approved deployment companies (package E, E4): once per job, with the count. */
  | "job_sent"
  /** Site: a deployment company answered about its job: once per company and answer; the answers given within 15 minutes
   * after the last one go as one digest row of this kind (`siteAnswerDigest.ts`, X-2). */
  | "company_answered"
  /** Site: it asked to meet a company; the company's details (E6): once per introduction. */
  | "introduction_made_site"
  /** Site: its job cannot continue without it (a new video, the job's sentence): once per distinct ask
   * (owner, 2026-11-19; `siteActionNeeded.ts`). Never a status or progress email. */
  | "site_action_needed"
  /** Company: its application to see jobs was approved. */
  | "robot_team_access_approved"
  /** Company: its application was declined; one fixed email, no reasons (owner, 2026-11-23). */
  | "robot_team_access_declined"
  /** Company: a sign-in link it asked for on the sign-in page; single use, 15 minutes (`companySignInLink.ts`). */
  | "robot_team_sign_in_link"
  /** Company: its application is saved (or it asked for its link on the sign-in page), with its private 30-day status link
   * (owner, 2026-12-02; `applicationReceipt.ts`). At most three a day to one address. */
  | "robot_team_application_status"
  /** Company: a new job, to an approved deployment company that asked for job emails (E4): once per job. */
  | "robot_team_new_task"
  /** Company: the site answered its question on the job page. */
  | "job_clarification"
  /** Site: a company's question is still unanswered at its reply date; once per question (`siteReplyReminders.ts`). */
  | "site_reply_reminder"
  /** Site: companies' applications have waited three days on its press; once per job and waiting set
   * (`siteApplicationReminders.ts`). */
  | "site_application_reminder"
  /** Company: the site asked to meet it; the site's details (E6): once per introduction. */
  | "introduction_made_company"
  /** Both sides, at 14, 45 and 90 days after an introduction: what happened (E8); the site one email per round per job (X-3). */
  | "job_outcome_question"
  /** Company: a job it was sent was withdrawn; delete any copy (the site's recording statement asks it; `withdrawalCompanyNotice.ts`). */
  | "job_withdrawn_company"
  /** Company: the simulation of a job it answered or opened is ready; once per job (owner, 2026-11-25; `simulationReadyNotice.ts`). */
  | "company_simulation_ready"
  /** Company: the simulation it asked for cannot be built; once per job (owner, 2026-12-02; `simulationReadyNotice.ts`). */
  | "company_simulation_not_built"
  /** Company: a site asked for the pilot its standing offer describes; once per job (owner, 2026-11-28; `pilotOffers.ts`). */
  | "pilot_requested_company"
  /** Company: the site's request still unanswered after 3 days; once per request (owner-approved 2026-11-30; `pilotRequestWaits.ts`). */
  | "pilot_request_reminder"
  /** Site: its request ended unanswered at 14 days and another company's offer fits its job; once per request
   * (owner-approved 2026-11-30, X2-8; `pilotRequestWaits.ts`). */
  | "pilot_request_ended_site"
  /** Company: the site opened its job page and saw the company's application; once per application, no site detail
   * (owner, 2026-12-07; `siteSawApplication.ts`). */
  | "company_application_seen"
  /** Site: a deployment offer first fits its job; once per job, no company named (owner, 2026-11-28; `siteOfferNotice.ts`). */
  | "site_offers_fit"
  /** Site: a company first asked to see a video of its described job; once per job, no company named (owner, 2026-11-29;
   * `videoAsks.ts`). */
  | "site_video_asked"
  /** Company: the site added a video to a job it asked about; once per company and job (`videoAsks.ts`). */
  | "company_video_added"
  /** Site: a company sent or changed its final terms after they met; once per version (owner, 2026-12-08; `finalTerms.ts`). */
  | "final_terms_site"
  /** Company: the site agreed to its final terms, asked for a change or is not going ahead (owner, 2026-12-08; `finalTerms.ts`). */
  | "final_terms_company"
  /** Site: the company reported a problem on an agreed deployment; once per problem (spec 2026-12-09; `deploymentProblems.ts`). */
  | "deployment_problem_site"
  /** Company: the site reported a problem on an agreed deployment; once per problem (`deploymentProblems.ts`). */
  | "deployment_problem_company"
  /** Site: "How did the deployment go?" once the deployment stopped or its agreed end passed; once per deployment
   * (spec 2026-12-09; `deploymentReviews.ts`). */
  | "deployment_review_site"
  /** Company: "How did the deployment go?"; once per deployment (`deploymentReviews.ts`). */
  | "deployment_review_company"
  /** Site: a company proposed a site visit, or the visit was confirmed, changed or cancelled (owner, 2026-12-08; `siteVisit.ts`). */
  | "site_visit_site"
  /** Company: the site picked or suggested times, or the visit was confirmed, changed or cancelled (`siteVisit.ts`). */
  | "site_visit_company"
  /** Both sides, the day before a confirmed visit: its time, arrival line and rules; once per side and visit change. */
  | "site_visit_reminder"
  /** Both sides, the day after a confirmed visit: "Did the visit happen?" with signed one-press answers. */
  | "site_visit_followup"
  /** Fullshift's ops address only: a deployment company applied, or its application still waits on a working day (at most
   * ten reminders); once per application and notice, link-only, with one-press links (`ownerApplicationNotice.ts`). */
  | "ops_access_application";

/**
 * `held`: the site's "Meet {company}" email, waiting for the company's introduction email to be sent (H2). `combined`: a
 * site's answer email told in the window's one digest instead (`siteAnswerDigest.ts`, X-2); never sent itself.
 */
export type OutboxStatus = "pending" | "claimed" | "dispatching" | "unknown" | "sent" | "failed" | "cancelled" | "review_required" | "held"
  | "combined";

export interface OutboxAttachment { filename: string; contentBase64: string; contentType: string }

export interface OutboxEntry {
  idempotencyKey: string;
  requestId: string;
  kind: OutboxKind;
  to: string;
  subject: string;
  body: string;
  replyTo?: string | null;
  jobAlert?: JobAlertContext;
  accountNotice?: AccountNoticeContext;
  robotTeamAccessNotice?: RobotTeamAccessNoticeContext;
  /** Files the email carries (a site visit's calendar invite, `.ics`), as base64; cleared once the row is sent or cancelled. */
  attachments?: OutboxAttachment[] | null;
  status: OutboxStatus;
  attempts: number;
  createdAtIso: string;
  sentAtIso: string | null;
  lastError: string | null;
  /** Earliest time of the next automatic try. Absent or null: due now. */
  nextAttemptAtMs?: number | null;
  /** Times the check before dispatch could not be evaluated. Nothing was sent on those passes. */
  deliveryDeferrals?: number;
  /** The provider idempotency key of this row's latest dispatch (`providerIdempotencyKey`). */
  deliveryIdempotencyKey?: string;
  /** `outboxMessageDigest` of the words the key went with. Absent on rows stored before words were built again. */
  deliveryKeyMessageDigest?: string;
  /** When the first dispatch that carried the key was marked: the start of the provider's window. */
  deliveryKeyFirstUsedAtMs?: number;
  /** `attempts` as of the latest dispatch that carried the key. An `unknown` row is sent again only while this equals `attempts`. */
  deliveryKeyAttempt?: number;
  /** Why an `unknown` row is no longer sent automatically. Such a row needs a person. */
  deliveryRetryEnded?: string;
}

/** Kinds whose email is gone. A stored row of one is cancelled at dispatch, never sent. Owner, 2026-11-19: only the
 * emails the one job needs stay (`OutboxKind`); everything else a site or company could be told is on its page. */
export const RETIRED_KINDS: ReadonlySet<string> = new Set(["pilot_recommended", "pilot_booked", "pilot_scheduled",
  "team_pilot_recommended", "team_pilot_booked", "team_pilot_scheduled",
  "results_ready", "run_no_result", "awaiting_evaluations", "no_team_passed", "no_qualified_evaluation",
  "robot_access_question", "progress_update", "video_received", "scene_ready", "scene_tests_started",
  "preparation_needs_attention", "preparation_ended", "preparation_resumed", "listing_live", "screening_cleared",
  "screening_not_now", "screening_started", "evaluation_outcome", "scene_outcome", "footage_before_account", "answer_ready",
  "video_too_large", "pilot_request", "brief_confirmed", "coverage_shortfall", "assessment_ready", "input_needed",
  "team_run_result", "team_run_no_result", "robot_team_access_received", "robot_team_access_not_yet"]);

/**
 * The kinds that go even to a blocked address (`emailAddressBlocked`): what a person has just asked for, Fullshift's own
 * to its ops address, and the request to delete a withdrawn job's copies, which the Terms promise every company it was
 * sent to (`withdrawalCompanyNotice.ts`). Every other kind is stopped there, and so is a new one until it is named here.
 */
const SENT_TO_BLOCKED_KINDS: ReadonlySet<string> = new Set<OutboxKind>(["task_received", "fresh_link", "your_jobs",
  "robot_team_sign_in_link", "robot_team_application_status", "ops_access_application", "job_withdrawn_company"]);

const DELIVERY_LEASE_MS = 5 * 60 * 1000;

/**
 * The two introduction emails carry both sides' names and contact details in their body (and the other side's email as
 * the reply address). The introduction record holds them encrypted at rest; the outbox row holds them in plain text
 * only until it is sent or cancelled (`clearedIntroductionDetails`, which clears every kind's row). A row not yet sent
 * keeps its body, because the sender needs it.
 */
const INTRODUCTION_KINDS: ReadonlySet<string> = new Set(["introduction_made_company", "introduction_made_site"]);

/**
 * Who a message is from and where a reply goes. An introduction email's reply goes to the other side, whose address the
 * row stores (and the body already gives); every other message, or a row without a valid address, replies to Fullshift.
 */
export function outboxSendIdentity(entry: { kind: string; replyTo?: string | null }) {
  const replyTo = INTRODUCTION_KINDS.has(entry.kind) && typeof entry.replyTo === "string" && isValidEmailAddress(entry.replyTo)
    ? entry.replyTo : CUSTOMER_JOB_EMAIL_IDENTITY.replyTo;
  return { ...CUSTOMER_JOB_EMAIL_IDENTITY, replyTo };
}
/**
 * The HTML footer's line about replies. An introduction's reply goes to the other side (`outboxSendIdentity`), so its
 * footer must not say a reply reaches Fullshift (stress test 2026-11-29, lanes G and J); every other email keeps the
 * default line.
 */
export function outboxFooterNote(entry: { kind: string; replyTo?: string | null }): string | undefined {
  const { replyTo } = outboxSendIdentity(entry);
  return replyTo === CUSTOMER_JOB_EMAIL_IDENTITY.replyTo ? undefined
    : `A reply to this email goes to the ${entry.kind === "introduction_made_site" ? "company" : "site"} you agreed to meet, not to Fullshift. `
      + `Questions for Fullshift: write to ${CUSTOMER_JOB_EMAIL_IDENTITY.replyTo}.`;
}

/**
 * The text and HTML parts of a row's email. A commercial footer (the new-job email's) stays in the text part; the HTML
 * part shows its link as "Unsubscribe", and its reply line is `outboxFooterNote`'s.
 */
export function outboxEmailParts(entry: { kind: string; replyTo?: string | null; subject: string; body: string }) {
  return brandedEmail({ subject: entry.subject, text: entry.body, footerNote: outboxFooterNote(entry),
    unsubscribeUrl: commercialUnsubscribeUrl(entry.body) });
}

/** The digest a sent or cancelled row keeps in place of its recipient, so an identity check can still match it. */
export function outboxRecipientDigest(to: string): string {
  return createHash("sha256").update(`captureOutbox.to:${to}`).digest("hex");
}

/** Whether a row was addressed to `to`: its address while it has one, its digest once that is cleared. */
export function outboxRecipientMatches(row: { to?: unknown; toDigest?: unknown }, to: string): boolean {
  return row.to === to || (row.to === "" && row.toDigest === outboxRecipientDigest(to));
}

/** The digest a sent or cancelled row keeps in place of its subject and body, so a changed message is still told apart. */
export function outboxMessageDigest(subject: string, body: string): string {
  return createHash("sha256").update(`captureOutbox.message:${JSON.stringify([subject, body])}`).digest("hex");
}

/**
 * Every row, once sent or cancelled, gives up what only the send needed: the recipient's address (kept as a digest),
 * the subject (the site's "Meet {company}" names the company), the body (a site's email ends with its signed job link)
 * and the reply address. The subject and body are kept only as one digest. Kind, job, status, attempts, times and
 * receipts stay.
 */
export function clearedIntroductionDetails(entry: Pick<OutboxEntry, "to"> & Partial<Pick<OutboxEntry, "subject" | "body">>): Row {
  return { to: "", toDigest: outboxRecipientDigest(String(entry.to ?? "")),
    messageDigest: outboxMessageDigest(String(entry.subject ?? ""), String(entry.body ?? "")), subject: "", body: "",
    replyTo: null, attachments: null, detailsClearedAtIso: nowIso() };
}

// Render previews inherit the application's bindings, but must never consume
// shared customer delivery intents, including through opportunistic callers.
function isPullRequestPreview(): boolean {
  return process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";
}

function deliveryRuntime() {
  const revision = process.env.RENDER_GIT_COMMIT;
  const serviceId = process.env.RENDER_SERVICE_ID;
  const instanceId = process.env.RENDER_INSTANCE_ID;
  return {
    revision: revision && /^[a-f0-9]{40}$/.test(revision) ? revision : null,
    serviceId: serviceId && /^srv-[a-z0-9]+$/.test(serviceId) ? serviceId : null,
    instanceId: instanceId && /^[a-zA-Z0-9_-]{1,160}$/.test(instanceId) ? instanceId : null,
  };
}

// Bind the claim to the exact message, including the private owner link.
function messageDigest(entry: OutboxEntry): string {
  const fields = [
    entry.idempotencyKey, entry.requestId, entry.kind, entry.to,
    entry.subject, entry.body, entry.replyTo ?? null,
  ];
  if (entry.jobAlert !== undefined) fields.push(JSON.stringify(entry.jobAlert));
  if (entry.accountNotice !== undefined) fields.push(accountNoticeDigest(entry.accountNotice));
  if (entry.robotTeamAccessNotice !== undefined) fields.push(JSON.stringify(entry.robotTeamAccessNotice));
  if (entry.attachments) fields.push(JSON.stringify(entry.attachments));
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

type Row = Record<string, unknown>;

/** Tries and deferrals so far: the step of the backoff. */
const failuresOf = (row: Row) => (Number(row.attempts) || 0) + (Number(row.deliveryDeferrals) || 0);

/** An `unknown` row that is not sent again automatically. It keeps its status: the site may have the email. */
function retryEnded(reason: string) {
  return { status: "unknown" as const, deliveryRetryEnded: reason,
    lastError: `delivery_outcome_unknown_${reason}`, nextAttemptAtMs: null };
}

/** After a dispatch whose outcome is unknown: the next try with the same key, or the end of automatic sending. */
function unknownOutcomeFields(row: Row, nowMs: number) {
  const state = unknownRowState(row, nowMs);
  // Dispatched without a provider key (before keys existed, or by an older build): never sent again.
  if (state === "needs_person") return { status: "unknown" as const, lastError: "delivery_outcome_unknown" };
  const next = nowMs + retryDelayMs(failuresOf(row));
  if (state === "window_closed" || next >= Number(row.deliveryKeyFirstUsedAtMs) + RESEND_WINDOW_MS) return retryEnded("window_closed");
  return { status: "unknown" as const, lastError: "delivery_outcome_unknown", nextAttemptAtMs: next };
}

/** After a try that sent nothing and can be repeated: wait, or fail once the row is too old. */
function retryLaterFields(row: Row, nowMs: number, lastError: string) {
  const next = nowMs + retryDelayMs(failuresOf(row));
  return undeliveredAgeMs(row, next) > MAX_UNDELIVERED_AGE_MS
    ? { status: "failed" as const, lastError: `delivery_retry_age_exceeded: ${lastError}`, nextAttemptAtMs: null }
    : { status: "pending" as const, lastError, nextAttemptAtMs: next };
}

/** Expiry permits another claim only before the durable dispatch marker.
 * Once dispatch could have happened the outcome is unknown: a dispatch that
 * carried the provider key is sent again with it, any other is left alone. */
export async function reconcileOutboxDeliveries(limit = 20): Promise<void> {
  if (!db) return;
  for (const status of ["claimed", "dispatching"] as const) {
    const rows = await automationBatch(db, db.collection(CAPTURE_OUTBOX_COLLECTION)
      .where("status", "==", status), `capture_outbox_${status}`, limit);
    for (const row of rows.docs) {
      try {
        await db.runTransaction(async tx => {
          const current = (await tx.get(row.ref)).data();
          if (current?.status !== status || !(current.deliveryLeaseUntilMs <= Date.now())) return;
          tx.set(row.ref, status === "claimed"
            ? { status: "pending", lastError: "delivery_claim_expired_before_dispatch" }
            : unknownOutcomeFields(current, Date.now()), { merge: true });
        });
      } catch (error) {
        logger.warn({ error, key: row.id }, "Could not reconcile an expired outbox claim; it stays for a later pass");
      }
    }
  }
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * Write the intent to notify, durably, before anything is sent.
 *
 * Returns whether a *new* entry was written. A duplicate key is not an error --
 * it means the event was already recorded, and the caller has done its job by
 * asking. Delivery retries use the same durable intent. A write that failed (or no store) never throws either, and
 * says `failed`, so a sweep does not move its due time on as if the row were there.
 */
export type OutboxInput = Pick<OutboxEntry,
  "idempotencyKey" | "requestId" | "kind" | "to" | "subject" | "body" | "replyTo" | "jobAlert" | "accountNotice" | "robotTeamAccessNotice" | "attachments">;

/** Build a durable intent for an owning business transaction. This function
 * performs no I/O; callers create the row atomically with their state change. */
export function buildOutboxEntry(entry: OutboxInput): OutboxEntry & {
  createdAt: FirebaseFirestore.FieldValue;
} {
  return {
    ...entry,
    replyTo: entry.replyTo ?? null,
    status: "pending",
    attempts: 0,
    createdAtIso: nowIso(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    sentAtIso: null,
    lastError: null,
  };
}

export async function enqueueOutbox(entry: OutboxInput): Promise<{ enqueued: boolean; failed?: true }> {
  if (!db) return { enqueued: false, failed: true };

  const ref = db.collection(CAPTURE_OUTBOX_COLLECTION).doc(entry.idempotencyKey);

  // `create` fails if the doc exists, which is the dedup: a retried enqueue of
  // the same event is a no-op rather than a second row and eventually a second
  // email.
  try {
    await ref.create(buildOutboxEntry(entry));
    return { enqueued: true };
  } catch (error) {
    // Already queued. The only expected error, and not one worth surfacing.
    // Firestore reports it as gRPC code 6; some clients as the string
    // "already-exists". Either is the dedup working, not a failure.
    const code = (error as { code?: number | string }).code;
    if (code === 6 || code === "already-exists") return { enqueued: false };
    logger.warn({ error, key: entry.idempotencyKey }, "Could not enqueue an outbox message");
    return { enqueued: false, failed: true };
  }
}

export interface OutboxDeliverySummary {
  /** Rows that were due on this pass. */
  examined: number;
  sent: number;
  /** Rows tried or deferred without a delivery, and due again later. */
  failed: number;
  /** Rows that are not tried again automatically: failed, or unknown with re-sending ended. */
  exhausted: number;
}

/** Rows of each status the pump reads in one pass (`startOutboxPump`). */
export const PUMP_DELIVERY_BATCH = 50;

/**
 * How many rows the pump sends at once. Each row keeps its own transactional claim and lease, so two lanes, two passes
 * or two processes never send one row twice; `sendEmail` keeps this process to Resend's rate. 4 unless
 * BLUEPRINT_OUTBOX_SEND_CONCURRENCY says otherwise (1 to 8).
 */
export function outboxSendConcurrency(): number {
  const value = Number(process.env.BLUEPRINT_OUTBOX_SEND_CONCURRENCY);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, 8) : 4;
}

/**
 * Send what is due, and retry what was not delivered.
 *
 * A transactional claim fences overlapping passes. The dispatch marker and its
 * attempt are persisted before the send, and the send carries the row's
 * provider idempotency key. What each outcome does to the row is the table at
 * the top of this file. One row's failure never stops the rows after it.
 * Up to `concurrency` rows (1 unless asked) are delivered at once, each under
 * its own claim; once `shouldStop` says so, no further row is started.
 */
export async function deliverOutbox(params?: {
  limit?: number; concurrency?: number; shouldStop?: () => boolean;
}): Promise<OutboxDeliverySummary> {
  const summary: OutboxDeliverySummary = { examined: 0, sent: 0, failed: 0, exhausted: 0 };
  if (isPullRequestPreview()) return summary;
  if (!db) return summary;

  const runtime = deliveryRuntime();

  const limit = Math.max(1, Math.min(params?.limit ?? 20, 100));
  await reconcileOutboxDeliveries(limit);
  // Held "Meet {company}" rows are decided from the facts every pass (J1), before the due rows are read, so a row
  // released here goes in this same pass.
  try { await settleHeldSiteIntroductions(limit, Date.now(), MAX_UNDELIVERED_AGE_MS, undeliveredAgeMs); }
  catch (error) { logger.warn({ error }, "Could not decide the held introduction emails; the next pass will"); }
  const nowMs = Date.now();
  const rows = await dueRows("pending", limit, nowMs);
  // A sign-in link expires 15 minutes after it is asked for and sorts behind every job alert by id, so one still waiting
  // (its own send failed) goes first. Two equality filters: no composite index.
  try {
    const links = await db.collection(CAPTURE_OUTBOX_COLLECTION).where("status", "==", "pending")
      .where("kind", "==", "robot_team_sign_in_link").limit(limit).get();
    rows.unshift(...links.docs.filter(doc => attemptIsDue(doc.data(), nowMs)));
  } catch (error) { logger.warn({ error }, "Could not read the waiting sign-in links first"); }
  // Re-sends come after first sends, and a failure to read them stops neither.
  try { rows.push(...await dueRows("unknown", limit, nowMs)); }
  catch (error) { logger.warn({ error }, "Could not read the outbox rows that await a re-send"); }
  // A row read twice (its status changed between the two reads) is still one row; its claim would refuse a second try.
  const seen = new Set<string>();
  const queue = rows.filter(doc => !seen.has(doc.id) && Boolean(seen.add(doc.id)));
  const lanes = Math.max(1, Math.min(params?.concurrency ?? 1, 8, queue.length));
  let next = 0;
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (next < queue.length && !params?.shouldStop?.()) {
      const doc = queue[next++];
      summary.examined += 1;
      try {
        await deliverRow(doc, runtime, summary);
      } catch (error) {
        // Whatever this row durably recorded (a claim, a dispatch marker) is
        // reconciled on a later pass. The rows after it are still delivered now.
        logger.warn({ error, key: doc.id }, "Outbox row was not delivered on this pass");
      }
    }
  }));

  return summary;
}

/**
 * Send the one row just queued for someone who is waiting for it, without waiting for the pump or for the rows that sort
 * ahead of it. The same claim, checks and provider key as a pass, so a pass running at the same moment sends nothing twice.
 */
export async function deliverOutboxRow(key: string): Promise<void> {
  if (isPullRequestPreview() || !db) return;
  const row = await db.collection(CAPTURE_OUTBOX_COLLECTION).doc(key).get();
  if (!row.exists) return;
  await deliverRow(row as FirebaseFirestore.QueryDocumentSnapshot, deliveryRuntime(),
    { examined: 0, sent: 0, failed: 0, exhausted: 0 });
}

/**
 * Rows of one status whose next try is due. Reads the first page; when that
 * page is full and holds rows that are not due, also reads the next page of a
 * durable rotating scan, so waiting rows cannot starve the rows behind them.
 */
async function dueRows(status: "pending" | "unknown", limit: number, nowMs: number) {
  const query = db!.collection(CAPTURE_OUTBOX_COLLECTION).where("status", "==", status);
  const due = (doc: FirebaseFirestore.QueryDocumentSnapshot) => {
    const row = doc.data();
    if (status === "pending") return attemptIsDue(row, nowMs);
    const state = unknownRowState(row, nowMs);
    // A closed window is due at once: the pass records that sending has ended.
    return state === "window_closed" || (state === "retrying" && attemptIsDue(row, nowMs));
  };
  const head = await query.limit(limit).get();
  const rows = head.docs.filter(due);
  if (head.docs.length < limit || rows.length === head.docs.length) return rows;
  const seen = new Set(rows.map(doc => doc.id));
  const rotated = await automationBatch(db!, query, `capture_outbox_${status}_waiting`, limit);
  return [...rows, ...rotated.docs.filter(doc => !seen.has(doc.id) && due(doc))];
}

type DeliveryOutcome = "sent" | "transient" | "permanent" | "unknown";

/** Read a provider answer as one of the outcomes in the table at the top of this file. */
function deliveryOutcome(result: Awaited<ReturnType<typeof sendEmail>>): DeliveryOutcome {
  if (result.sent) return "sent";
  if (result.outcome === "unknown" || result.failure === "unknown") return "unknown";
  if (result.failure) return result.failure;
  // An adapter that answered without saying what happened may have sent it.
  if (result.provider !== null && result.outcome !== "not_sent") return "unknown";
  // Nothing was sent and nothing says why (for example no transport configured): try again later.
  return "transient";
}

async function deliverRow(doc: FirebaseFirestore.QueryDocumentSnapshot,
  runtime: ReturnType<typeof deliveryRuntime>, summary: OutboxDeliverySummary): Promise<void> {
  const store = db!;
  const token = randomUUID();
  // The job link email is queued before the start form's video uploads; it says "We have your video." when the video
  // is saved by the time it goes (`jobLinkBodyNow`). Read outside the claim: it reads storage. Never for a row tried before.
  const queued = doc.data() as OutboxEntry;
  const bodyNow = queued.kind === "task_received" && queued.status === "pending"
    ? await import("./taskLifecycleNotifications").then(module => module.jobLinkBodyNow(queued)).catch(() => null) : null;
  // The answers' digest is built again from the answers still true when it goes (`siteAnswerDigest.ts`, X-2).
  const digestNow = queued.kind === "company_answered" && queued.status === "pending" && isAnswersDigestKey(queued.requestId, queued.idempotencyKey)
    ? await import("./siteAnswerDigest").then(module => module.answersDigestNow(queued)).catch(() => null) : null;
  // A company's daily digest of new jobs is built again from its jobs still listed when it goes (`jobDigest.ts`, X2-1).
  const jobDigestNow = queued.kind === "robot_team_new_task" && queued.status === "pending" && queued.jobAlert?.digest === true
    ? await import("./jobDigest").then(module => module.jobDigestNow(queued)).catch(() => null) : null;
  const messageNow: { subject?: string; body: string; extra?: Row } | null = bodyNow !== null ? { body: bodyNow } : digestNow ?? jobDigestNow;
  const claim = await store.runTransaction(async tx => {
    const current = (await tx.get(doc.ref)).data() as OutboxEntry | undefined;
    const nowMs = Date.now();
    if (current?.status === "pending") {
      if (!attemptIsDue(current, nowMs)) return null;
      // Only over the exact words it was read from. A digest on any `pending` row (never delivered); the job link's words
      // only on a row never tried.
      const entry = messageNow && current.body === queued.body && current.subject === queued.subject
        && (bodyNow === null || !current.attempts)
        ? { ...current, subject: messageNow.subject ?? current.subject, body: messageNow.body, ...(messageNow.extra ?? {}) } : current;
      tx.set(doc.ref, { status: "claimed", ...(entry === current ? {} : { subject: entry.subject, body: entry.body, ...(messageNow?.extra ?? {}),
        // A key stored without its words: they are the ones being replaced here.
        ...(current.deliveryIdempotencyKey && !current.deliveryKeyMessageDigest
          ? { deliveryKeyMessageDigest: outboxMessageDigest(current.subject, current.body) } : {}) }), deliveryToken: token,
        deliveryDigest: messageDigest(entry), deliveryLeaseUntilMs: nowMs + DELIVERY_LEASE_MS }, { merge: true });
      return { entry, uncertain: false };
    }
    if (current?.status !== "unknown") return null;
    const state = unknownRowState(current, nowMs);
    if (state === "window_closed") {
      tx.set(doc.ref, retryEnded("window_closed"), { merge: true });
      return { entry: current, ended: true };
    }
    if (state !== "retrying" || !attemptIsDue(current, nowMs)) return null;
    // An earlier dispatch may have reached the site, so the row stays `unknown`
    // while claimed: nothing that reads `pending` or `claimed` (an older build
    // included) can send it without the key. Until the lease ends no other
    // pass takes it; if this pass dies first, it is due again then.
    tx.set(doc.ref, { deliveryToken: token, deliveryDigest: messageDigest(current),
      deliveryLeaseUntilMs: nowMs + DELIVERY_LEASE_MS, nextAttemptAtMs: nowMs + DELIVERY_LEASE_MS }, { merge: true });
    return { entry: current, uncertain: true };
  });
  if (!claim) return;
  const { entry } = claim;
  if ("ended" in claim) {
    summary.exhausted += 1;
    logger.error({ key: doc.id, requestId: entry.requestId, attempts: entry.attempts },
      "Outbox message with an unknown outcome is past the provider's idempotency window; it will not be sent again");
    return;
  }
  const { uncertain } = claim;
  // The site's ask for a video has lost its reason once its video is saved, while the clip may still be being made
  // (`videoAsks.siteVideoSaved`). Read outside the dispatch transaction: it reads storage, as the job link's body does.
  const siteVideoAlreadySaved = entry.kind === "site_video_asked"
    ? await import("./videoAsks").then(({ siteVideoSaved }) => siteVideoSaved(entry.requestId)).catch(() => false) : false;
  const claimedStatus = uncertain ? "unknown" : "claimed";
  // Set with the dispatch mark below: the key this send carries.
  let idempotencyKey = providerIdempotencyKey(doc.id);
  const message = outboxEmailParts(entry);
  let dispatched: boolean;
  try {
    dispatched = await store.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (current?.status !== claimedStatus || current.deliveryToken !== token
        || current.deliveryLeaseUntilMs <= Date.now()) return false;
      if (messageDigest(current as OutboxEntry) !== messageDigest(entry)) {
        tx.set(doc.ref, uncertain ? { nextAttemptAtMs: null }
          : { status: "pending", lastError: "delivery_message_changed" }, { merge: true });
        return false;
      }
      // A row whose earlier dispatch may have reached the site is not recast as
      // held or cancelled: it stays `unknown` and is not sent again.
      const stop = (fields: Row, reason: string) => {
        tx.set(doc.ref, uncertain ? retryEnded(reason) : fields, { merge: true });
        return false;
      };
      // The last check before any send, however the row was queued: nothing about an internal test job is sent, but for
      // the internal test company's own emails (owner, 2026-11-25): a row of a kind the pair uses, to exactly the
      // configured internal test inbox (`internalTestRowMayBeDelivered`). Such a row still meets every check below.
      if (await loadIsInternalTestJob(store, entry.requestId, tx) && !internalTestRowMayBeDelivered(entry))
        return stop({ status: "cancelled", lastError: "internal_test_job", ...clearedIntroductionDetails(entry) }, "internal_test_job");
      const accountBlocker = await accountNoticeDispatchBlocker(entry);
      if (accountBlocker) return stop({ status: "review_required", lastError: accountBlocker }, accountBlocker);
      const accessNotice = await robotTeamAccessNotificationAuthority(entry, tx);
      if (accessNotice === "review_required") return stop({ status: "review_required",
        lastError: "robot_team_access_notice_revision_unverified" }, "robot_team_access_notice_revision_unverified");
      // A retired notice is cancelled without consuming a send attempt, before anything about it is read.
      if (RETIRED_KINDS.has(entry.kind)) return stop({ status: "cancelled", ...clearedIntroductionDetails(entry) }, "notice_retired");
      // No email to an address marked as spam, bounced or suppressed, but for the kinds named above. A company's introduction
      // email stopped here was never sent, so the introduction ends as a definite failure ends it (read before writes).
      if (!SENT_TO_BLOCKED_KINDS.has(entry.kind) && await emailAddressIsBlocked(entry.to, tx)) {
        const end = uncertain ? null : await companyIntroductionEmailEnd(entry, tx);
        stop({ status: "cancelled", lastError: "recipient_suppressed", ...clearedIntroductionDetails(entry) }, "recipient_suppressed");
        end?.failed(tx);
        return false;
      }
      // Withdrawal can race a retained producer or a claim. Read its current
      // authority before the durable dispatch marker; in-flight receipts below
      // still describe the provider effect and are never recast as cancelled.
      const currentCaptureNotice = await taskLifecycleNotificationIsCurrent(entry, tx);
      const currentJobAlert = await jobAlertIsCurrent(entry, tx);
      const currentClarification = await clarificationNoticeIsCurrent(entry, tx);
      const currentReplyReminder = await replyReminderIsCurrent(entry, tx) && await applicationReminderIsCurrent(entry, tx);
      const introduction = await introductionEmailCheck(entry, tx);
      const currentIntroduction = introduction.current;
      // The site's "Meet {company}" waits for the company's email to be sent (H2). Not an attempt, not a cancellation.
      if (introduction.hold) {
        if (!uncertain) tx.set(doc.ref, { status: HELD_STATUS, lastError: "waiting_for_company_email", nextAttemptAtMs: null }, { merge: true });
        return false;
      }
      const currentOutcomeQuestion = await outcomeQuestionIsCurrent(entry, tx);
      const currentWithdrawalNotice = await withdrawalNoticeIsCurrent(entry, tx);
      const currentSimulationNotice = await simulationReadyNoticeIsCurrent(entry, tx);
      const currentPilotRequest = await pilotRequestEmailIsCurrent(entry, tx);
      const currentOfferNotice = await siteOfferNoticeIsCurrent(entry, tx);
      const currentApplicationSeen = await siteSawApplicationIsCurrent(entry, tx)
        && await import("./siteVisit").then(({ siteVisitEmailIsCurrent }) => siteVisitEmailIsCurrent(entry, tx));
      const currentVideoAskNotice = !siteVideoAlreadySaved
        && await import("./videoAsks").then(({ videoAskNoticeIsCurrent }) => videoAskNoticeIsCurrent(entry, tx));
      // "How did the deployment go?" and a problem's email (`deploymentReviews.ts`): not after the job is withdrawn; the ask
      // not after that side answered or the questions closed.
      const currentDeploymentEmail = await import("./deploymentReviews").then(({ deploymentEmailIsCurrent }) => deploymentEmailIsCurrent(entry, tx));
      const currentFleetNotice = !["fleet_camera", "fleet_watch"].includes(entry.kind) ||
        await import("./fleetNotices").then(({fleetNoticeCurrent}) => fleetNoticeCurrent(entry,tx));
      if (!currentFleetNotice || accessNotice === "obsolete" || !currentCaptureNotice || !currentJobAlert || !currentClarification || !currentReplyReminder
        || !currentIntroduction || !currentOutcomeQuestion || !currentWithdrawalNotice || !currentSimulationNotice || !currentPilotRequest
        || !currentOfferNotice || !currentApplicationSeen || !currentVideoAskNotice || !currentDeploymentEmail) {
        // An introduction that may no longer go ahead is cancelled as a whole (G3): the other email, the record and its
        // billable event, in this transaction. Not from a row whose earlier dispatch may already have reached someone.
        if (!currentIntroduction && !uncertain) introduction.cancel?.(tx);
        return stop({ status: "cancelled", ...clearedIntroductionDetails(entry) }, "notice_not_current");
      }
      // The answers' digest says exactly what is true when it goes (X-2; `answersDigestCheck`): built again on the next pass
      // when an answer changed, cancelled when none is left. A question it carries that is not on the site's page yet
      // leaves it, with this write, and is its own email again, which waits below as before (X2-4): the ready answers go.
      let digestLeaves = () => undefined as void;
      if (!uncertain) {
        const digest = await answersDigestCheck(entry, tx);
        if (digest.check === "none") {
          digest.leave();
          return stop({ status: "cancelled", ...clearedIntroductionDetails(entry) }, "notice_not_current");
        }
        if (digest.check === "changed") {
          // A wait like any other: counted, and ended at the age limit whatever keeps changing.
          const deferred = { ...current, deliveryDeferrals: (Number(current.deliveryDeferrals) || 0) + 1 };
          tx.set(doc.ref, { deliveryDeferrals: deferred.deliveryDeferrals,
            ...retryLaterFields(deferred, Date.now(), "answers_changed_since_built") }, { merge: true });
          return false;
        }
        digestLeaves = digest.leave;
      }
      // The site's question email waits until its page shows the company's question (G-03; `siteQuestionNoticeWaits`):
      // not an attempt, not a cancellation, checked again in a minute; past its longest wait it is cancelled, never sent.
      if (!uncertain && await siteQuestionNoticeWaits(entry, tx)) {
        const queuedMs = Date.parse(String((entry as { createdAtIso?: unknown }).createdAtIso ?? ""));
        if (Number.isFinite(queuedMs) && Date.now() - queuedMs < SITE_QUESTION_WAIT_MAX_MS) {
          tx.set(doc.ref, { status: "pending", lastError: WAITING_FOR_QUESTION_CHECK, nextAttemptAtMs: Date.now() + 60_000 }, { merge: true });
          return false;
        }
        return stop({ status: "cancelled", lastError: "question_never_shown", ...clearedIntroductionDetails(entry) }, "question_never_shown");
      }
      const nowMs = Date.now();
      // One provider key never goes with two bodies (the provider refuses it). An unknown outcome is asked again exactly
      // as it was; words that changed since the key was used get a key of their own, and its window starts here.
      const words = outboxMessageDigest(entry.subject, entry.body);
      const changed = !uncertain && typeof current.deliveryKeyMessageDigest === "string" && current.deliveryKeyMessageDigest !== words;
      const stored = typeof current.deliveryIdempotencyKey === "string" ? current.deliveryIdempotencyKey : null;
      idempotencyKey = changed ? providerIdempotencyKey(`${doc.id}\n${words}`) : stored ?? idempotencyKey;
      digestLeaves();
      tx.set(doc.ref, { status: "dispatching", attempts: entry.attempts + 1,
        deliveryRuntime: runtime, requestedSender: CUSTOMER_JOB_EMAIL_IDENTITY,
        deliveryLeaseUntilMs: nowMs + DELIVERY_LEASE_MS,
        // The key this dispatch carries, and the attempt it belongs to. The
        // first use starts the provider's window and is never moved later.
        deliveryIdempotencyKey: idempotencyKey, deliveryKeyAttempt: entry.attempts + 1, deliveryKeyMessageDigest: words,
        deliveryKeyFirstUsedAtMs: typeof current.deliveryKeyFirstUsedAtMs === "number" && (!stored || stored === idempotencyKey)
          ? current.deliveryKeyFirstUsedAtMs : nowMs }, { merge: true });
      return true;
    });
  } catch (error) {
    // The check could not be evaluated (for example the Pipeline is
    // unreachable). Nothing was dispatched. Defer the row with a backoff
    // instead of holding its claim until the lease expires and trying again.
    logger.warn({ error, key: doc.id }, "Outbox dispatch check could not be evaluated; the row is deferred");
    await store.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (current?.status !== claimedStatus || current.deliveryToken !== token) return;
      const deferred = { ...current, deliveryDeferrals: (Number(current.deliveryDeferrals) || 0) + 1 };
      const fields = uncertain ? unknownOutcomeFields(deferred, Date.now()) : retryLaterFields(deferred, Date.now(), "delivery_check_unavailable");
      // A company introduction email that ages out here was never sent: the introduction is cancelled as a whole (J1).
      const introductionEnd = fields.status === "failed" ? await companyIntroductionEmailEnd(entry, tx) : null;
      tx.set(doc.ref, { deliveryDeferrals: deferred.deliveryDeferrals, ...fields }, { merge: true });
      introductionEnd?.failed(tx);
    });
    summary.failed += 1;
    return;
  }
  if (!dispatched) return;
  let result: Awaited<ReturnType<typeof sendEmail>>;
  try {
    result = await sendEmail({ to: entry.to, subject: entry.subject,
      text: message.text, html: message.html, ...outboxSendIdentity(entry), idempotencyKey,
      ...(entry.attachments?.length ? { attachments: entry.attachments.map(file => ({ filename: file.filename, content: file.contentBase64,
        contentType: file.contentType })) } : {}) });
    // Provider adapters cross an untrusted response boundary. A truthy
    // acceptance without a usable provider receipt is not a completed send.
    // Keep that possible effect unknown rather than allowing malformed/null
    // output to strand an unobserved dispatch exception.
    if (!result || typeof result.sent !== "boolean"
      || (result.sent && (typeof result.provider !== "string" || !result.provider.trim()
        || typeof result.messageId !== "string" || !result.messageId.trim()))) {
      result = { sent: false, provider: null, messageId: null,
        outcome: "unknown", error: new Error("delivery_provider_receipt_invalid") };
    }
  } catch (error) {
    result = { sent: false, provider: null, messageId: null, error, outcome: "unknown" };
  }
  const attempts = entry.attempts + 1;
  const outcome = deliveryOutcome(result);
  const refusal = result.error instanceof Error ? result.error.message : String(result.error ?? "send failed");
  let releasedSiteRow: FirebaseFirestore.DocumentReference | null = null;
  const applied = await store.runTransaction(async tx => {
    const current = (await tx.get(doc.ref)).data();
    // The company's introduction email: what its end means for the introduction, read now (reads before writes).
    const introductionEnd = outcome === "sent" || outcome === "permanent" || outcome === "transient"
      ? await companyIntroductionEmailEnd(entry, tx) : null;
    releasedSiteRow = null;
    // Keep the old effect's receipt even if a successor changed the message.
    // The digest binds private bytes without copying them into the receipt.
    tx.set(doc.ref.collection("deliveryReceipts").doc(token), {
      token, messageDigest: messageDigest(entry), attempt: attempts, outcome,
      status: outcome === "sent" ? "sent" : outcome === "unknown" ? "unknown" : outcome === "permanent" ? "failed" : "pending",
      provider: result.provider, messageId: result.messageId, idempotencyKey,
      runtime, requestedSender: CUSTOMER_JOB_EMAIL_IDENTITY,
      observedAtIso: nowIso(),
    });
    if (!current || !["dispatching", "unknown"].includes(current.status)
      || current.deliveryToken !== token || current.deliveryDigest !== messageDigest(entry)
      || messageDigest(current as OutboxEntry) !== messageDigest(entry)) return null;
    const nowMs = Date.now();
    const next: Row = outcome === "sent" ? { status: "sent", lastError: null, nextAttemptAtMs: null }
      // Once any dispatch of this row had an unknown outcome, a later refusal
      // does not prove the earlier one was not delivered.
      : outcome === "unknown" || (uncertain && outcome === "transient") ? unknownOutcomeFields(current, nowMs)
        : uncertain ? { ...retryEnded("provider_refused"), lastError: `delivery_outcome_unknown_provider_refused: ${refusal}` }
          : outcome === "permanent" ? { status: "failed", lastError: refusal, nextAttemptAtMs: null }
            : retryLaterFields(current, nowMs, refusal);
    tx.set(doc.ref, { ...next, ...(next.status === "sent" ? clearedIntroductionDetails(entry) : {}), sentAtIso: outcome === "sent" ? nowIso() : null,
      deliveryProvider: result.provider, deliveryMessageId: result.messageId }, { merge: true });
    // One commit point (H2): the company's email is sent, so the introduction is made and the site's email is released.
    if (introductionEnd && next.status === "sent" && introductionEnd.sent(tx)) releasedSiteRow = introductionEnd.siteRow;
    // Definitely not sent and not tried again: the company never got the site's details, so nothing was introduced.
    if (introductionEnd && next.status === "failed") introductionEnd.failed(tx);
    return next;
  });
  if (!applied) return;
  if (releasedSiteRow) {
    // The released "Meet {company}" goes in this same pass.
    const released = await (releasedSiteRow as FirebaseFirestore.DocumentReference).get();
    if (released.exists) {
      summary.examined += 1;
      await deliverRow(released as FirebaseFirestore.QueryDocumentSnapshot, runtime, summary)
        .catch(error => logger.warn({ error, key: released.id }, "The released introduction email waits for the next pass"));
    }
  }
  if (applied.status === "sent") {
    summary.sent += 1;
  } else if (applied.status === "failed" || applied.deliveryRetryEnded) {
    summary.exhausted += 1;
    logger.error({ key: entry.idempotencyKey, requestId: entry.requestId, attempts, status: applied.status },
      "Outbox message will not be retried automatically");
  } else {
    summary.failed += 1;
  }
}

/** Brief reviews per pump pass. Each claim may call a model, so it stays small. */
export const PUMP_BRIEF_REVIEW_BATCH = 2;

/** How long one pump pass keeps taking further pages of a backlog: under the minute until the next tick. */
const PUMP_BACKLOG_MS = 45_000;

async function deliverPendingNotifications(shouldStop?: () => boolean): Promise<OutboxDeliverySummary> {
  const summary: OutboxDeliverySummary = { examined: 0, sent: 0, failed: 0, exhausted: 0 };
  const startedMs = Date.now();
  let page: OutboxDeliverySummary;
  // A further page only after a full one that sent something: with the provider or the store failing, one page a tick.
  do {
    page = await deliverOutbox({ limit: PUMP_DELIVERY_BATCH, concurrency: outboxSendConcurrency(), shouldStop }).catch(error => {
      logger.warn({ error }, "Outbox pump pass failed");
      return { examined: 0, sent: 0, failed: 0, exhausted: 0 };
    });
    for (const key of ["examined", "sent", "failed", "exhausted"] as const) summary[key] += page[key];
  } while (page.examined >= PUMP_DELIVERY_BATCH && page.sent > 0 && !shouldStop?.() && Date.now() - startedMs < PUMP_BACKLOG_MS);
  if (shouldStop?.()) return summary;
  // The optional text alerts' own outbox (`textOutbox.ts`), after the emails they mirror; nothing while the feature is off.
  const { textAlertsEnabled } = await import("./textAlerts");
  if (textAlertsEnabled()) await import("./textOutbox").then(module => module.deliverTextOutbox({ limit: 25 }))
    .catch(() => logger.warn({ event: "text_outbox_pass_failed" }, "Text outbox pump pass failed"));
  return summary;
}

async function recoverPendingBriefs(): Promise<void> {
  if (isPullRequestPreview()) return;
  try {
    const { recoverCaptureReviews } = await import("./captureReviewRecovery");
    await recoverCaptureReviews({ limit: PUMP_BRIEF_REVIEW_BATCH });
  } catch (error) {
    logger.warn({ error }, "Capture reviews will retry on the next pump pass");
  }
}

/**
 * One pump pass: deliver waiting notices, then drain pending brief reviews.
 *
 * `recoverCaptureReviews` claims each row in a transaction with a persisted
 * 30-minute lease and at most three attempts, so a scheduler lane that also
 * runs it (BLUEPRINT_RUN_OPS_AUTOMATION_IN_WEB=1) cannot double-process a row; the leader lease in
 * startOutboxPump additionally keeps two pumps from running at once. The
 * model gate (BLUEPRINT_SITE_TASK_BRIEF_READING_ENABLED) is applied inside
 * the recovery itself, exactly as on the scheduler lane.
 */
export async function runOutboxPumpPass(): Promise<OutboxDeliverySummary> {
  const summary = await deliverPendingNotifications();
  await recoverPendingBriefs();
  return summary;
}

/**
 * The video reading queue belongs to the worker: a large video is re-encoded wherever it is read, and this process has
 * the visitors to answer. It reads here only while the worker's heartbeat is not fresh or does not say it reads them.
 */
async function readVideosUnlessWorkerDoes(): Promise<void> {
  const worker = await readWorkerHeartbeat();
  if (worker.status === "fresh" && worker.siteVideoReading) return;
  await (await import("./captureCoverageQueue")).tickCoverageReviews();
}

/**
 * Deliver the outbox on a timer from the web process.
 *
 * The scheduler lane above only runs where the ops scheduler runs, and the
 * deployed topology runs it in neither the web process (opt-in) nor the
 * launch-forward worker. Without this, a message waited for someone to reopen
 * a capture page, and a robot team's result email waited forever. The shared
 * automation leader lease keeps two processes from delivering at once. For the
 * same reason the pump also drains pending brief reviews, and ticks the
 * coverage queue (which applies BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED itself)
 * when the worker cannot (`readVideosUnlessWorkerDoes`).
 *
 * The function it returns stops the pump: no new pass or row starts, and its
 * promise settles once the rows being sent and the review being read are done
 * (a review's model hold settles with it). The process's shutdown bounds that
 * wait (`gracefulShutdown.ts`).
 */
export function startOutboxPump(intervalMs = 60_000): () => Promise<void> {
  if (isPullRequestPreview()) {
    logger.info({ event: "preview_outbox_disabled" }, "Customer outbox pump disabled in pull request preview");
    return async () => undefined;
  }
  const lease = getOpsAutomationLeaderLease();
  lease.start();
  let delivering = false;
  let reviewing = false;
  let stopping = false;
  const inFlight = new Set<Promise<void>>();
  const track = (work: Promise<unknown>, done: () => void) => {
    const settled: Promise<void> = work.then(() => undefined, () => undefined).finally(() => { done(); inFlight.delete(settled); });
    inFlight.add(settled);
  };
  const timer = setInterval(() => {
    if (stopping || !lease.isLeader()) return;
    // A slow model review must not hold the next pass of invitation and response emails.
    if (!delivering) {
      delivering = true;
      track(deliverPendingNotifications(() => stopping), () => { delivering = false; });
    }
    if (!reviewing) {
      // Waited for at shutdown as background work, not by this pump's stop: a long reading must not hold the lease.
      void trackBackgroundWork(readVideosUnlessWorkerDoes()).catch(() => undefined);
      reviewing = true;
      track(recoverPendingBriefs(), () => { reviewing = false; });
    }
  }, Math.max(10_000, intervalMs));
  timer.unref?.();
  return () => {
    stopping = true;
    clearInterval(timer);
    return Promise.all([...inFlight]).then(() => undefined);
  };
}
