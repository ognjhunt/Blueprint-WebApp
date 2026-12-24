/**
 * A wrong or ignored email no longer strands a job (stress test S-1, owner-approved 2026-11-30).
 *
 * A job is listed as soon as it is posted (owner, 2026-12-02: "post and done"); what needs a proven browser is the press
 * that shares the site's contact details or records a billable event (`siteProof.ts`): opening a link we emailed to the
 * job's address, or typing the 6-digit code that email carries (`posterEmailCode.ts`). Two presses keep a wrong or
 * ignored email from stranding those presses:
 *
 * - "Email me a code" (`sendJobLinkAgain`): the job's link email (`task_received`) with a fresh code, queued again, from
 *   any browser without the job's proof, whether or not the poster is proven (owner, 2026-12-02: how Accept works on a
 *   second device);
 * - "Wrong address? Change it" (`changeJobContactEmail`): only while the poster is unproven and only from that page,
 *   never from an emailed link and never on an account's job. It sets the job's contact email (encrypted, as the intake
 *   stores it) and its keyed hash, records when it changed (`CONTACT_EMAIL_CHANGED_AT_FIELD`), and sends the link email
 *   to the new address. A link proves only for the address the job holds: an emailed link made before the change went to
 *   the old address and proves nothing from then on (`emailedLinkProves`), its browser mark no longer matches (the mark
 *   is keyed by the job's current address, `siteProof.ts`), and a link email still queued to the old address is
 *   cancelled when it would go (`taskLifecycleNotificationAuthority.ts`). After proof the address cannot change here.
 *
 * A job's first email held back at posting by the daily first-touch limit for an unproven address (the job keeps
 * `intake_message_suppression`) goes as soon as that address is proven on another of its jobs, by its emailed link or its
 * 6-digit code (`releaseHeldFirstEmails`; stress test X2-2, owner-approved 2026-11-30): a proven address passes that
 * limit per recipient, so the email that limit held is queued then, as the job's first email with its code, and the job
 * no longer reads as held. Each job still needs its own proof. Until a link email with a code has gone, the job's page
 * says no code was sent yet (`firstEmailHeld`), and "Email me a code" sends one within the limits; a held email never
 * holds the job's listing.
 *
 * Every email here is bounded by the limits one address has: three an hour across every job and kind
 * (`siteLinkEmailLimit.ts`) and the daily first-touch limit for an address nobody has proven (`admitIntakeMessage`,
 * which an address proven on another of its jobs passes per recipient, as at posting). Each press answers the same
 * whether its email went or was held back, so it tells nobody anything about an address. Nothing here logs an address.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { admitIntakeMessage, intakeMessageSuppression } from "./betaAbuseCaps";
import { deliverOutboxRow } from "./captureOutbox";
import { trackBackgroundWork } from "./gracefulShutdown";
import { posterProven, posterProvenByAccount } from "./describedJob";
import { decryptFieldValue, encryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { POSTER_EMAIL_CODES_FIELD } from "./posterEmailCode";
import { takeSiteLinkEmail } from "./siteLinkEmailLimit";
import { POSTER_EMAIL_KEY_FIELD, POSTER_EMAIL_PROOF_FIELD, emailProvenOnAJob, posterEmailKey } from "./sitePoster";
import { enqueueTaskLifecycleNotification } from "./taskLifecycleNotifications";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";

/** When the job's contact email last changed here, in milliseconds. Emailed links made before it prove nothing. */
export const CONTACT_EMAIL_CHANGED_AT_FIELD = "contact_email_changed_at_ms";
/** How many times the job's contact email changed here. */
export const CONTACT_EMAIL_CHANGES_FIELD = "contact_email_changes";
/** An honest site corrects a typo once or twice; each change sends an email to an address nobody has proven. */
export const CONTACT_EMAIL_CHANGES_MAX = 3;

type Data = Record<string, any>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Whether an owner link proves the poster's address: it went only to the job's email (`via: "email"`), and it was made
 * after the job's contact email last changed (its `iat`). A job whose email never changed here proves as before, whatever
 * the link's age; a link with no `iat` is older than any change.
 */
export function emailedLinkProves(payload: { via?: "email"; iat?: number }, record: Data | null | undefined): boolean {
  if (payload.via !== "email") return false;
  const changedAt = record?.[CONTACT_EMAIL_CHANGED_AT_FIELD];
  if (typeof changedAt !== "number" || !Number.isFinite(changedAt)) return true;
  return typeof payload.iat === "number" && payload.iat > changedAt;
}

/** The job is a site's, not a test, not withdrawn, and not saved to an account. */
function guestSiteJob(record: Data | undefined): record is Data {
  return Boolean(record) && record!.request?.buyerType === "site_operator" && !isInternalTestJob(record)
    && !record!.capture_withdrawal && !projectWebsiteCaptureRights(record).consent_revoked;
}
const accountJob = (record: Data) => typeof record.account_owner_uid === "string" && Boolean(record.account_owner_uid.trim());

type Held = Parameters<typeof intakeMessageSuppression>[1];
const heldNow = (reason: Held["reason"]): Held => ({ send: false, reason, day: new Date().toISOString().slice(0, 10) });

/**
 * Queue the job's link email to `to` again (`task_received`, the kind of its first email, under its own key; with no
 * `eventId`, the job's first email itself), within the limits one address has. `queued` when a new email was queued;
 * `held` says why one a limit or a failed write kept back did not go. The hourly slot goes back when nothing was queued; the daily admission is keyed by the row, so a second press in the same
 * minute counts once.
 */
async function queueLinkEmail(requestId: string, to: string, eventId: string | null): Promise<{ queued: boolean; held?: Held }> {
  const giveBack = await takeSiteLinkEmail(to);
  if (!giveBack) return { queued: false, held: heldNow("recipient_daily_limit") };
  let queued = false;
  let held: Held | undefined;
  let rowKey = "";
  try {
    const safeEvent = eventId === null ? null : eventId.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
    rowKey = `${requestId}:task_received${safeEvent === null ? "" : `:${safeEvent}`}`;
    const admission = await admitIntakeMessage({ requestId, recipient: to, kind: "confirmation",
      idempotencyKey: rowKey, addressProven: () => emailProvenOnAJob(to) });
    if (!admission.send) held = admission;
    else {
      const written = await enqueueTaskLifecycleNotification({ requestId, milestone: "task_received",
        ...(safeEvent === null ? {} : { eventId: safeEvent }) });
      queued = written.enqueued;
      if (written.failed) held = heldNow("cap_store_unavailable");
    }
  } finally {
    if (!queued) await giveBack();
  }
  if (queued) void trackBackgroundWork(deliverOutboxRow(rowKey)).catch(() => undefined);
  return { queued, held };
}

const minuteSlot = (now = new Date()) => now.toISOString().slice(0, 16);

/**
 * The job's first email was held back at posting by the daily email limits, and no link email with a code has gone since:
 * its typed record is on the job (`betaAbuseCaps.intakeMessageSuppression`). Its page then says so and offers no 6-digit
 * code, since none was sent (X2-2).
 */
export function firstEmailHeld(record: Data | null | undefined): boolean {
  const held = record?.intake_message_suppression;
  return Boolean(held) && typeof held === "object";
}

/**
 * `email` was just proven on one of its jobs (its emailed link opened, or its 6-digit code typed): the held first emails of
 * its other unproven jobs are queued now (X2-2), since a proven address passes the daily first-touch limit per recipient.
 * Each goes as the job's first email, with its code, within every limit one address has (`queueLinkEmail`: three an hour,
 * and the day's limit across addresses, which nothing passes); one still held stays as it was, for "Email me a code". A
 * released job no longer reads as held. Each job still needs its own proof. Every job of the address is
 * read, page by page. Read by the address's keyed hash only; the email goes only to that address, the job's own; nothing is logged with an address. Returns how many went.
 */
export async function releaseHeldFirstEmails(email: string): Promise<number> {
  const to = email.trim().toLowerCase();
  const key = posterEmailKey(to);
  if (!db || !key) return 0;
  const store = db;
  // Every job of the address, page by page (`posterOwnedJobs`, as "Your jobs" reads them; a review of PR #1491: a first
  // page alone left a held email on a later job unsent for good). The emails themselves stay within every limit.
  const { posterOwnedJobs } = await import("./posterJobsList");
  let released = 0;
  for (const { id, record: owned } of await posterOwnedJobs(key)) {
    const doc = { id, ref: store.collection("inboundRequests").doc(id) };
    try {
      const record = owned as Data;
      if (!guestSiteJob(record) || posterProven(record) || !firstEmailHeld(record)
        || record.intake_message_suppression.kind !== "task_received") continue;
      // Only to the address the job holds now.
      if (String(await decryptFieldValue(record.contact?.email ?? "") ?? "").trim().toLowerCase() !== to) continue;
      // After a changed address the job's first email row is the old address's: this one has its own.
      const changes = Number(record[CONTACT_EMAIL_CHANGES_FIELD]) || 0;
      if (!(await queueLinkEmail(doc.id, to, changes ? `released-${changes}` : null)).queued) continue;
      await doc.ref.set({ intake_message_suppression: admin.firestore.FieldValue.delete() }, { merge: true });
      released += 1;
    } catch (error) {
      logger.warn({ error, requestId: doc.id }, "Could not release a job's held first email; it waits for its \"Email me a code\" press");
    }
  }
  return released;
}

/**
 * "Email me a code": the job's link email, with a fresh 6-digit code, to its own address again, whether or not its poster
 * is proven (owner, 2026-12-02), within the limits one address has. Nothing for a job proven by its signed-in account (it
 * needs no code), withdrawn, an internal test job or with no address. A first email held back by the daily limits counts
 * as gone once this one is queued (`firstEmailHeld`). The caller answers the same whatever happens.
 */
export async function sendJobLinkAgain(requestId: string): Promise<void> {
  if (!db) return;
  const ref = db.collection("inboundRequests").doc(requestId);
  const record = (await ref.get()).data();
  if (!guestSiteJob(record) || posterProvenByAccount(record)) return;
  const to = String(await decryptFieldValue(record.contact?.email ?? "") ?? "").trim().toLowerCase();
  if (!EMAIL.test(to)) return;
  if ((await queueLinkEmail(requestId, to, `again-${minuteSlot()}`)).queued && firstEmailHeld(record))
    await ref.set({ intake_message_suppression: admin.firestore.FieldValue.delete() }, { merge: true });
}

export type ContactEmailChange = { ok: true } | { ok: false; reason: "proven" | "not_here" | "too_many" };

/**
 * "Wrong address? Change it": the job's contact email becomes `email` (already checked by the start form's rule), and the
 * link email goes to it. Refused once the poster is proven, on an account's job or a job that is not a guest site's, and
 * after `CONTACT_EMAIL_CHANGES_MAX` changes. The same address as now is not a change: its link email is sent again.
 */
export async function changeJobContactEmail(requestId: string, email: string): Promise<ContactEmailChange> {
  if (!db) throw new Error("contact_email_store_unavailable");
  const store = db;
  const next = email.trim().toLowerCase();
  const key = posterEmailKey(next);
  if (!key) return { ok: false, reason: "not_here" };
  const ref = store.collection("inboundRequests").doc(requestId);
  const encrypted = await encryptFieldValue(next);
  let changeNumber = 0;
  const outcome = await store.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!guestSiteJob(record) || accountJob(record)) return "not_here" as const;
    if (posterProven(record)) return "proven" as const;
    const current = String(await decryptFieldValue(record.contact?.email ?? "") ?? "").trim().toLowerCase();
    if (current === next) return "same" as const;
    const changes = Number(record[CONTACT_EMAIL_CHANGES_FIELD]) || 0;
    if (changes >= CONTACT_EMAIL_CHANGES_MAX) return "too_many" as const;
    const remove = admin.firestore.FieldValue.delete();
    changeNumber = changes + 1;
    tx.set(ref, {
      contact: { email: encrypted },
      [POSTER_EMAIL_KEY_FIELD]: key,
      [CONTACT_EMAIL_CHANGED_AT_FIELD]: Date.now(),
      [CONTACT_EMAIL_CHANGES_FIELD]: changes + 1,
      // A proof recorded for any other address never counts for this one; the held-back first email was the old address's.
      [POSTER_EMAIL_PROOF_FIELD]: remove,
      intake_message_suppression: remove,
      // Codes went to the old address with its links: none counts for the new one (each is bound to its address anyway).
      [POSTER_EMAIL_CODES_FIELD]: remove,
    }, { merge: true });
    return "changed" as const;
  });
  if (outcome !== "changed" && outcome !== "same") return { ok: false, reason: outcome };
  // A link made in the same millisecond as the change would read as older than it: the new one is made after.
  if (outcome === "changed") await new Promise(resolve => setTimeout(resolve, 2));
  let held: Held | undefined;
  try {
    // Numbered, so a second change in the same minute is not taken for the first one's email.
    ({ held } = await queueLinkEmail(requestId, next,
      outcome === "changed" ? `changed-${minuteSlot()}-${changeNumber}` : `again-${minuteSlot()}`));
  } catch (error) {
    logger.warn({ error, requestId }, "The changed address's link email was not queued");
    held = heldNow("cap_store_unavailable");
  }
  // No email went to the new address: the job reads as held, as one held at posting does (`firstEmailHeld`).
  if (outcome === "changed" && held) {
    const record = intakeMessageSuppression("task_received", held);
    await store.runTransaction(async tx => {
      if ((await tx.get(ref)).data()?.[POSTER_EMAIL_KEY_FIELD] === key) tx.set(ref, { intake_message_suppression: record }, { merge: true });
    }).catch(error => logger.warn({ error, requestId }, "Could not record the changed address's email as held"));
  }
  return { ok: true };
}
