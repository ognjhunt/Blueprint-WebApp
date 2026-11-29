/**
 * The text outbox: durable delivery of the optional text alerts (owner, 2026-11-28), a sibling of the email outbox
 * (`captureOutbox.ts`) with the same guarantees, in its own collection (`textOutbox`).
 *
 * ## Why a sibling and not a row in the email outbox
 *
 * The email outbox is keyed to sending an email: its rows carry an address, a subject and a body, its dispatch calls
 * the email provider with an idempotency key, and many readers (the monitor, the admin console, the internal test
 * company) read every row as an email. A text has none of that: it has no address of its own on the row (the number is
 * read from the record, encrypted, at the moment of the send), no body until then (the private link is made at send
 * time, so the store never holds it), and Twilio's Messages API takes no idempotency key. A separate collection keeps
 * every existing email reader and test unchanged and keeps the number out of any email row.
 *
 * ## The guarantees
 *
 * - Queued in the same transaction as its event, and only beside the email it mirrors: `planTextAlert` reads the row's
 *   id (one per email row, so once per event) inside the producer's transaction and returns the write. A job or company
 *   whose texts are not on, verified, gets no row. Nothing at all while the feature is off.
 * - Still true at dispatch: the same check the mirrored email gets (`taskLifecycleNotificationIsCurrent`,
 *   `siteOfferNoticeIsCurrent`, `pilotRequestEmailIsCurrent`), against the record as it stands, plus: the mirrored email
 *   is not cancelled, texts are still on for the same number, the job is not withdrawn and not an internal test job.
 *   Otherwise the row is cancelled.
 * - Quiet hours: an alert goes only between 08:00 and 21:00 in the job's own time zone (its US state's principal zone),
 *   or 09:00 to 20:00 Central when that is unknown (every company). Outside, it waits for the window to open. A link
 *   texted because the person just asked for it is not held.
 * - Bounded: per kind and recipient a day (`ALERTS_PER_RECIPIENT_PER_DAY`), per number a day and every text a day
 *   (`sendCaps`), fail closed; over a cap the row is cancelled (the email still says it).
 * - Never sent twice: a transactional claim moves the row to `dispatching` (and counts the attempt) before the provider
 *   call. Twilio has no idempotency key, so a send whose outcome is unknown (no answer, a timeout, a 5xx, a restart
 *   mid-send) is `unknown` for good and never sent again. A refusal (Twilio answered 4xx: nothing was sent) is retried
 *   with a backoff, at most `MAX_ATTEMPTS` tries, then `failed`.
 * - STOP: Twilio refuses a number that replied STOP with 21610: the row is `stopped` and the recipient's texts are
 *   stopped, its number deleted (`stopTextAlertsInTransaction`). Another permanent refusal of the number does the same
 *   with its own reason.
 *
 * Rows hold kind, ids, the keyed hash of the number it was queued for, status, times and receipts: never the number
 * and never a link.
 */
import { randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { sendSms, type SendSmsResult } from "./sms";
import { consumeDailyCaps } from "./durableDailyCaps";
import { numberRefusalOf, openAlertPhone, sendCaps, stopTextAlertsInTransaction, TEXT_ALERTS_FIELD, textAlertsAreOn,
  textAlertsEnabled, type TextAlertsScope } from "./textAlerts";
import { companySiteAskedText, siteCompanyAppliedText, siteLinkByPhoneText, siteOfferFitsText } from "../../client/src/lib/textAlerts";
import { usStateCodeOf } from "../../client/src/lib/pilotOffers";

export const TEXT_OUTBOX_COLLECTION = "textOutbox";

/** The four texts. Three mirror an email; the link by phone mirrors none. */
export type TextKind = "site_company_applied" | "site_offer_fits" | "company_site_asked" | "site_link_by_phone";
export type TextStatus = "pending" | "dispatching" | "sent" | "unknown" | "failed" | "cancelled" | "stopped";

/** The email each alert is the twin of. */
const MIRRORS: Readonly<Record<Exclude<TextKind, "site_link_by_phone">, string>> = {
  site_company_applied: "company_answered", site_offer_fits: "site_offers_fit", company_site_asked: "pilot_requested_company",
};
const RECIPIENT: Readonly<Record<TextKind, TextAlertsScope>> = {
  site_company_applied: "site", site_offer_fits: "site", company_site_asked: "company", site_link_by_phone: "site",
};

export const MAX_ATTEMPTS = 3;
/** Alerts of one kind to one job (or company) in a UTC day. */
export const ALERTS_PER_RECIPIENT_PER_DAY = 4;
/** An alert not sent within this long of its event is stale and cancelled. */
const MAX_ALERT_AGE_MS = 48 * 60 * 60 * 1000;
/** Checks that could not be read, before the row fails. */
const MAX_DEFERRALS = 6;
/** A claim not finished in this long was interrupted mid-send: its outcome is unknown. */
const DISPATCH_LEASE_MS = 5 * 60 * 1000;

type Tx = FirebaseFirestore.Transaction;
type Data = Record<string, any>;
const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";
const textRowId = (emailKey: string) => `text:${emailKey}`;

/* ------------------------------------------------------------------ queueing */

/**
 * The text twin of an email row, planned inside the producer's transaction (call after its reads, before its writes):
 * reads only whether the row exists, and returns its write, or null when there is nothing to queue (the feature is off,
 * texts are not on for the recipient, it is an internal test job, or the row exists).
 */
export async function planTextAlert(tx: Tx, input: { kind: Exclude<TextKind, "site_link_by_phone">; requestId: string;
  recipientId: string; recipientRecord: Data | null | undefined; emailKey: string }, now: () => Date = () => new Date()):
  Promise<(() => void) | null> {
  if (!textAlertsEnabled() || !db || isPullRequestPreview()) return null;
  const stored = input.recipientRecord?.[TEXT_ALERTS_FIELD];
  if (!textAlertsAreOn(stored)) return null;
  if (RECIPIENT[input.kind] === "site") {
    const { isInternalTestJob } = await import("./internalTestJob");
    if (isInternalTestJob(input.recipientRecord)) return null;
  }
  const ref = db.collection(TEXT_OUTBOX_COLLECTION).doc(textRowId(input.emailKey));
  if ((await tx.get(ref)).exists) return null;
  const at = now();
  return () => tx.create(ref, { schemaVersion: 1, kind: input.kind, requestId: input.requestId, recipient: RECIPIENT[input.kind],
    recipientId: input.recipientId, mirrors: { kind: MIRRORS[input.kind], key: input.emailKey }, phoneHash: stored.phoneHash,
    status: "pending", attempts: 0, deferrals: 0, createdAtIso: at.toISOString(), createdAtMs: at.getTime(), nextAttemptAtMs: null,
    sentAtIso: null, lastError: null });
}

/** A fresh owner link for a job, asked for by phone (`findJobsByPhoneSoon`): one row per ask and job. */
export async function queueLinkByPhoneText(jobId: string, phoneHash: string, at: Date): Promise<void> {
  if (!textAlertsEnabled() || !db) return;
  await db.collection(TEXT_OUTBOX_COLLECTION).doc(`text:link:${jobId}:${randomUUID()}`).create({ schemaVersion: 1,
    kind: "site_link_by_phone", requestId: jobId, recipient: "site", recipientId: jobId, mirrors: null, phoneHash,
    status: "pending", attempts: 0, deferrals: 0, createdAtIso: at.toISOString(), createdAtMs: at.getTime(), nextAttemptAtMs: null,
    sentAtIso: null, lastError: null });
}

/* ------------------------------------------------------------------ quiet hours */

/** One principal zone per state (enough for the window); DC with the East. */
const STATE_ZONES: Readonly<Record<string, string>> = Object.fromEntries([
  ...["CT", "DE", "DC", "FL", "GA", "IN", "KY", "ME", "MD", "MA", "MI", "NH", "NJ", "NY", "NC", "OH", "PA", "RI", "SC", "VT", "VA", "WV"]
    .map(code => [code, "America/New_York"]),
  ...["AL", "AR", "IL", "IA", "KS", "LA", "MN", "MS", "MO", "NE", "ND", "OK", "SD", "TN", "TX", "WI"].map(code => [code, "America/Chicago"]),
  ...["CO", "ID", "MT", "NM", "UT", "WY"].map(code => [code, "America/Denver"]),
  ["AZ", "America/Phoenix"],
  ...["CA", "NV", "OR", "WA"].map(code => [code, "America/Los_Angeles"]),
  ["AK", "America/Anchorage"], ["HI", "Pacific/Honolulu"],
]);

export interface QuietWindow { zone: string; openHour: number; closeHour: number }
/** The window for a US state: 08:00 to 21:00 in its zone; unknown, 09:00 to 20:00 Central. */
export function quietWindowFor(stateCode: string | null): QuietWindow {
  const zone = stateCode ? STATE_ZONES[stateCode] : undefined;
  return zone ? { zone, openHour: 8, closeHour: 21 } : { zone: "America/Chicago", openHour: 9, closeHour: 20 };
}

function minutesOfDayIn(zone: string, atMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(atMs));
  const hour = Number(parts.find(part => part.type === "hour")?.value ?? 0) % 24;
  return hour * 60 + Number(parts.find(part => part.type === "minute")?.value ?? 0);
}

/** Null when a text may go now; else the first moment, on a five-minute step, the window is open. */
export function quietUntil(window: QuietWindow, atMs: number): number | null {
  const open = (ms: number) => { const minutes = minutesOfDayIn(window.zone, ms);
    return minutes >= window.openHour * 60 && minutes < window.closeHour * 60; };
  if (open(atMs)) return null;
  const step = 5 * 60 * 1000;
  let next = Math.ceil(atMs / step) * step;
  for (let i = 0; i < 26 * 12 && !open(next); i += 1) next += step;
  return next;
}

async function jobStateCode(record: Data | undefined): Promise<string | null> {
  const stored = record?.request?.siteLocationMetadata?.state;
  if (!stored) return null;
  try {
    const { decryptFieldValue } = await import("./field-encryption");
    return usStateCodeOf(String(await decryptFieldValue(stored) ?? "").trim());
  } catch { return null; }
}

/* ------------------------------------------------------------------ dispatch */

/** How pending rows are read on one pass: pages of this many, to a ceiling far above a day's cap of texts. */
let TEXT_OUTBOX_PAGE = 100;
const TEXT_OUTBOX_MAX_PAGES = 20;
export function setTextOutboxPageSizeForTests(size: number): void { TEXT_OUTBOX_PAGE = Math.max(1, Math.floor(size)); }

export interface TextDeliverySummary { examined: number; sent: number; held: number; cancelled: number; failed: number }

/** Best effort, never throws: a pass soon after a row was queued by a person's own ask. */
export function deliverTextOutboxSoon(): void {
  void deliverTextOutbox({ limit: 5 }).catch(() => undefined);
}

/** Send what is due. Nothing at all while the feature is off or in a preview. */
export async function deliverTextOutbox(params?: { limit?: number; now?: () => number }): Promise<TextDeliverySummary> {
  const summary: TextDeliverySummary = { examined: 0, sent: 0, held: 0, cancelled: 0, failed: 0 };
  if (!textAlertsEnabled() || isPullRequestPreview() || !db) return summary;
  const now = params?.now ?? Date.now;
  const limit = Math.max(1, Math.min(params?.limit ?? 20, 100));
  await reconcileInterruptedSends(now(), limit);
  // Pending rows are read a page at a time until enough are due: rows held for quiet hours or a retry must not hide
  // the due ones behind them (found in review: a lost-link text could wait hours behind held alerts).
  const due: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const pending = db.collection(TEXT_OUTBOX_COLLECTION).where("status", "==", "pending").orderBy("__name__");
  let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (let page = 0; page < TEXT_OUTBOX_MAX_PAGES && due.length < limit; page += 1) {
    const rows = await (last ? pending.startAfter(last.id) : pending).limit(TEXT_OUTBOX_PAGE).get();
    for (const doc of rows.docs) if (due.length < limit && !(Number(doc.data()?.nextAttemptAtMs) > now())) due.push(doc);
    last = rows.docs[rows.docs.length - 1];
    if (rows.docs.length < TEXT_OUTBOX_PAGE) break;
  }
  for (const doc of due) {
    summary.examined += 1;
    try { await deliverTextRow(doc.ref, now, summary); }
    catch (error) {
      logger.warn({ err: error instanceof Error ? error.message : "unknown", key: doc.id }, "A text was not delivered on this pass");
    }
  }
  return summary;
}

/** A claim older than its lease was interrupted mid-send: Twilio may have sent it, so it is never sent again. */
async function reconcileInterruptedSends(nowMs: number, limit: number) {
  const store = db!;
  const rows = await store.collection(TEXT_OUTBOX_COLLECTION).where("status", "==", "dispatching").limit(limit).get();
  for (const doc of rows.docs) {
    await store.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (current?.status !== "dispatching" || !(Number(current.dispatchedAtMs) + DISPATCH_LEASE_MS <= nowMs)) return;
      tx.set(doc.ref, { status: "unknown", lastError: "send_interrupted_outcome_unknown" }, { merge: true });
    }).catch(() => undefined);
  }
}

const recipientRef = (row: Data) => db!.collection(row.recipient === "company" ? "robotTeamAccess" : "inboundRequests")
  .doc(String(row.recipientId));

type Check = { go: true; record: Data } | { go: false; fields: Data | null; outcome: "cancelled" | "held" | "none" };

/**
 * Everything that must hold for the row to go now, read inside `tx` (reads only; the caller writes `fields`). Throws
 * when a check cannot be read: the caller defers the row.
 */
async function checkTextRow(tx: Tx, ref: FirebaseFirestore.DocumentReference, nowMs: number): Promise<Check> {
  const store = db!;
  const row = (await tx.get(ref)).data();
  if (!row || row.status !== "pending" || Number(row.nextAttemptAtMs) > nowMs) return { go: false, fields: null, outcome: "none" };
  const cancel = (reason: string): Check => ({ go: false, fields: { status: "cancelled", lastError: reason, nextAttemptAtMs: null },
    outcome: "cancelled" });
  const kind = row.kind as TextKind;
  if (!(kind in RECIPIENT) || RECIPIENT[kind] !== row.recipient) return cancel("kind_unknown");
  if (kind !== "site_link_by_phone" && nowMs - Number(row.createdAtMs) > MAX_ALERT_AGE_MS) return cancel("too_old");
  const record = (await tx.get(recipientRef(row))).data();
  const stored = record?.[TEXT_ALERTS_FIELD];
  if (!textAlertsAreOn(stored) || stored.phoneHash !== row.phoneHash) return cancel("texts_not_on");
  const jobRef = store.collection("inboundRequests").doc(String(row.requestId));
  const job = row.recipient === "site" ? record : (await tx.get(jobRef)).data();
  const [{ projectWebsiteCaptureRights }, { isInternalTestJob }] = await Promise.all([import("./websiteCaptureRights"),
    import("./internalTestJob")]);
  if (!job || projectWebsiteCaptureRights(job).consent_revoked || job.capture_withdrawal) return cancel("job_withdrawn");
  if (isInternalTestJob(job)) return cancel("internal_test_job");
  if (kind !== "site_link_by_phone") {
    const mirrorKey = String(row.mirrors?.key ?? "");
    const email = (await tx.get(store.collection("captureOutbox").doc(mirrorKey))).data();
    if (!email || email.kind !== MIRRORS[kind] || email.requestId !== row.requestId) return cancel("email_missing");
    if (email.status === "cancelled" || email.status === "review_required") return cancel("email_cancelled");
    if (!await mirroredEmailIsCurrent(tx, kind, row, mirrorKey, record!, job)) return cancel("notice_not_current");
    const window = row.recipient === "site" ? quietWindowFor(await jobStateCode(job)) : quietWindowFor(null);
    const opensAtMs = quietUntil(window, nowMs);
    if (opensAtMs !== null) return { go: false, fields: { nextAttemptAtMs: opensAtMs, lastError: "quiet_hours" }, outcome: "held" };
  }
  return { go: true, record: record! };
}

/** The mirrored email's own check, against the record as it stands, with the address its email would go to now. */
async function mirroredEmailIsCurrent(tx: Tx, kind: Exclude<TextKind, "site_link_by_phone">, row: Data, key: string,
  recipient: Data, job: Data): Promise<boolean> {
  const requestId = String(row.requestId);
  if (kind === "site_company_applied") {
    const { taskLifecycleNotificationIsCurrent } = await import("./taskLifecycleNotificationAuthority");
    return taskLifecycleNotificationIsCurrent({ kind: "company_answered", requestId, idempotencyKey: key }, tx);
  }
  if (kind === "site_offer_fits") {
    const [{ siteOfferNoticeIsCurrent }, { decryptFieldValue }] = await Promise.all([import("./siteOfferNotice"), import("./field-encryption")]);
    const to = String(await decryptFieldValue(job.contact?.email ?? "")).trim().toLowerCase();
    return siteOfferNoticeIsCurrent({ kind: "site_offers_fit", requestId, to, idempotencyKey: key }, tx);
  }
  const { pilotRequestEmailIsCurrent } = await import("./pilotOffers");
  return pilotRequestEmailIsCurrent({ kind: "pilot_requested_company", requestId, idempotencyKey: key,
    to: String(recipient.email ?? "").trim().toLowerCase() }, tx);
}

async function bodyFor(kind: TextKind, requestId: string): Promise<string> {
  if (kind === "company_site_asked") {
    const { companyJobUrl } = await import("./jobCompanies");
    return companySiteAskedText(companyJobUrl(requestId));
  }
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const link = captureUploadUrlFor(requestId, "owner");
  return kind === "site_company_applied" ? siteCompanyAppliedText(link) : kind === "site_offer_fits" ? siteOfferFitsText(link)
    : siteLinkByPhoneText(link);
}

type Outcome = "sent" | "refused" | "unknown" | { stop: "replied_stop" | "number_failed" };
/** A Twilio answer as what it means for the row (see the header). */
export function textOutcomeOf(result: SendSmsResult): Outcome {
  if (result.sent) return "sent";
  const stop = numberRefusalOf(result);
  if (stop) return { stop };
  // Not attempted: nothing was sent.
  if (result.reason === "not_configured" || result.reason === "invalid_number") return "refused";
  // Twilio answered with a refusal: nothing was sent. A 5xx, or no answer at all, may have been sent.
  if (typeof result.httpStatus === "number" && result.httpStatus >= 400 && result.httpStatus < 500) return "refused";
  return "unknown";
}

async function deliverTextRow(ref: FirebaseFirestore.DocumentReference, now: () => number, summary: TextDeliverySummary) {
  const store = db!;
  const atMs = now();
  let check: Check;
  try {
    check = await store.runTransaction(async tx => {
      const result = await checkTextRow(tx, ref, atMs);
      if (!result.go && result.fields) tx.set(ref, result.fields, { merge: true });
      return result;
    });
  } catch {
    // A check could not be read: nothing was sent. Try again later, a bounded number of times.
    await store.runTransaction(async tx => {
      const row = (await tx.get(ref)).data();
      if (row?.status !== "pending") return;
      const deferrals = Number(row.deferrals ?? 0) + 1;
      tx.set(ref, deferrals >= MAX_DEFERRALS ? { status: "failed", deferrals, lastError: "check_unavailable", nextAttemptAtMs: null }
        : { deferrals, lastError: "check_unavailable", nextAttemptAtMs: atMs + 60_000 * 2 ** deferrals }, { merge: true });
    });
    summary.failed += 1;
    return;
  }
  if (!check.go) {
    if (check.outcome === "cancelled") summary.cancelled += 1;
    if (check.outcome === "held") summary.held += 1;
    return;
  }
  const row = (await ref.get()).data()!;
  const scope = row.recipient as TextAlertsScope;
  const e164 = await openAlertPhone(scope, String(row.recipientId), check.record[TEXT_ALERTS_FIELD]);
  if (!e164) {
    await ref.set({ status: "cancelled", lastError: "number_unreadable", nextAttemptAtMs: null }, { merge: true });
    summary.cancelled += 1;
    return;
  }
  // The caps, counted once per row however often it is tried (the row's id is the receipt).
  const kindCap = row.kind === "site_link_by_phone" ? [] : [{ name: `text_alert_${row.recipient}`, limit: ALERTS_PER_RECIPIENT_PER_DAY,
    subject: `${row.recipientId}:${row.kind}` }];
  const caps = await consumeDailyCaps({ scope: "text_sends", failClosed: true, idempotencyKey: ref.id,
    caps: [...kindCap, ...sendCaps(e164)] });
  if (!caps.allowed) {
    const fields = caps.reason === "limit_reached" ? { status: "cancelled", lastError: "cap_reached", nextAttemptAtMs: null }
      : { lastError: "cap_unavailable", nextAttemptAtMs: atMs + 5 * 60_000 };
    await ref.set(fields, { merge: true });
    if (fields.status === "cancelled") summary.cancelled += 1; else summary.failed += 1;
    return;
  }
  // The claim: from here on a send may happen, so the attempt is counted before it.
  const claimed = await store.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    const stored = (await tx.get(recipientRef(row))).data()?.[TEXT_ALERTS_FIELD];
    if (current?.status !== "pending" || current.attempts !== row.attempts) return false;
    if (!textAlertsAreOn(stored) || stored.phoneHash !== row.phoneHash) {
      tx.set(ref, { status: "cancelled", lastError: "texts_not_on", nextAttemptAtMs: null }, { merge: true });
      return false;
    }
    tx.set(ref, { status: "dispatching", attempts: Number(current.attempts ?? 0) + 1, dispatchedAtMs: now() }, { merge: true });
    return true;
  });
  if (!claimed) return;
  let result: SendSmsResult;
  try { result = await sendSms({ to: e164, body: await bodyFor(row.kind as TextKind, String(row.requestId)) }); }
  catch (error) { result = { sent: false, provider: "twilio", messageId: null, reason: "send_failed", error }; }
  const outcome = textOutcomeOf(result);
  const attempts = Number(row.attempts ?? 0) + 1;
  const atIso = new Date(now()).toISOString();
  await store.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.status !== "dispatching") return;
    const receipt = { httpStatus: result.httpStatus ?? null, errorCode: result.errorCode ?? null, providerMessageId: result.messageId ?? null };
    if (outcome === "sent") tx.set(ref, { status: "sent", sentAtIso: atIso, lastError: null, nextAttemptAtMs: null, ...receipt }, { merge: true });
    else if (outcome === "unknown") tx.set(ref, { status: "unknown", lastError: "outcome_unknown", nextAttemptAtMs: null, ...receipt }, { merge: true });
    else if (outcome === "refused") tx.set(ref, attempts >= MAX_ATTEMPTS
      ? { status: "failed", lastError: "refused", nextAttemptAtMs: null, ...receipt }
      : { status: "pending", lastError: "refused", nextAttemptAtMs: now() + 5 * 60_000 * 2 ** (attempts - 1), ...receipt }, { merge: true });
    else {
      tx.set(ref, { status: "stopped", lastError: outcome.stop, nextAttemptAtMs: null, ...receipt }, { merge: true });
      stopTextAlertsInTransaction(tx, scope, String(row.recipientId), outcome.stop, atIso);
    }
  });
  if (outcome === "sent") summary.sent += 1;
  else if (outcome === "refused" && attempts < MAX_ATTEMPTS) summary.failed += 1;
  else {
    summary.failed += 1;
    logger.warn({ key: ref.id, kind: row.kind, httpStatus: result.httpStatus ?? null, errorCode: result.errorCode ?? null },
      "A text will not be sent again");
  }
}
