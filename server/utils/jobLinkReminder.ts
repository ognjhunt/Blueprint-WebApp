/**
 * One reminder for a site that never opened its first email (stress test X-1, owner-approved 2026-11-30).
 *
 * A guest's described job is listed only once its poster opens a link we emailed to its address
 * (`describedJob.posterProven`). A job whose first email was never opened stayed unlisted for good, and nobody told the
 * site again. Now, 24 hours after posting, while the poster still has not opened it, ONE reminder goes to the job's
 * address with a fresh emailed link (`job_link_reminder`):
 *
 * - Owed: the intake writes `job_link_reminder_due_at_ms` (posting + 24 hours) and `job_link_reminder_until_ms` (a day
 *   later) on a guest's described job (`jobLinkReminderFields`); a change of address here sets them again
 *   (`siteLinkEmail.ts`). The sweep reads only jobs whose due time has come (one single-field range query).
 * - Skipped, and no longer owed: the poster is proven, the job is withdrawn, deleted or an internal test job, it no longer
 *   shares as a described job, it has no usable address, its reminder was queued already, or the day after its due time
 *   has passed.
 * - Bounded by the limits one address has: three an hour (`siteLinkEmailLimit.ts`) and the daily first-touch limit for an
 *   address nobody has proven (`admitIntakeMessage`, keyed by the reminder so a retry counts once). Held back, it waits an
 *   hour and is tried again, until its last day ends.
 * - Once: the outbox row's id is `{jobId}:job_link_reminder` and the job keeps `job_link_reminder.queued_at_iso`, both
 *   written in one transaction. A job whose first email was held at posting no longer reads as held then
 *   (`intake_message_suppression` is removed in that transaction): the reminder carries its link and a code (X2-2).
 * - Sent: the outbox checks at dispatch that the poster is still unproven, the job still shares and is not withdrawn, and
 *   the address is still the job's (`jobLinkReminderIsCurrent`).
 *
 * Run by the automatic-send worker beside the offer-fits notice (`jobAutoSend.ts`). Nothing here logs an address.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { admitIntakeMessage } from "./betaAbuseCaps";
import { describedJobShares, posterProven } from "./describedJob";
import { decryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { takeSiteLinkEmail } from "./siteLinkEmailLimit";
import { emailProvenOnAJob } from "./sitePoster";
import { SITE_PRIVATE_LINK_LINE } from "./emailLayout";
import { newPosterEmailCode, POSTER_EMAIL_CODES_FIELD, posterEmailCodeEntry, withPosterEmailCode } from "./posterEmailCode";
import { withPosterCode } from "./taskLifecycleNotifications";

export const JOB_LINK_REMINDER_KIND = "job_link_reminder" as const;
export const jobLinkReminderKey = (jobId: string) => `${jobId}:${JOB_LINK_REMINDER_KIND}`;
export const JOB_LINK_REMINDER_DUE_FIELD = "job_link_reminder_due_at_ms";
export const JOB_LINK_REMINDER_UNTIL_FIELD = "job_link_reminder_until_ms";
/** `{ queued_at_iso }`, once the reminder is queued. */
export const JOB_LINK_REMINDER_FIELD = "job_link_reminder";
export const JOB_LINK_REMINDER_AFTER_MS = 24 * 60 * 60 * 1000;
/** How long after its due time a held-back reminder may still go. */
export const JOB_LINK_REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;
export const JOB_LINK_REMINDER_RETRY_MS = 60 * 60 * 1000;
const PER_PASS = 20;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Data = Record<string, any>;

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

/** The fields that make the reminder owed, from `nowMs` (posting, or a change of address). */
export function jobLinkReminderFields(nowMs: number): Record<string, number> {
  return { [JOB_LINK_REMINDER_DUE_FIELD]: nowMs + JOB_LINK_REMINDER_AFTER_MS,
    [JOB_LINK_REMINDER_UNTIL_FIELD]: nowMs + JOB_LINK_REMINDER_AFTER_MS + JOB_LINK_REMINDER_WINDOW_MS };
}

/**
 * The reminder's words: that the job is not in front of companies yet, the one thing to do, and the private link, with the
 * 6-digit code it carries (S-2) just before it.
 */
export function jobLinkReminderCopy(url: string, code?: string | null): { subject: string; body: string } {
  return { subject: "Your job is not in front of companies yet",
    body: withPosterCode("Your job is not in front of deployment companies yet. Open your job from the link below to put it in front of "
      + `approved deployment companies. Nothing is shared until you do.\n\n${SITE_PRIVATE_LINK_LINE}\n\nOpen your job:\n${url}`, url, code) };
}

/** Whether the job still waits for its poster's link, as the reminder says: a guest's described job, unproven, not withdrawn. */
function stillWaiting(record: Data | undefined): record is Data {
  return Boolean(record) && !isInternalTestJob(record) && describedJobShares(record) && !posterProven(record);
}

const readAddress = async (record: Data) =>
  String(await decryptFieldValue(record.contact?.email ?? "").catch(() => "") ?? "").trim().toLowerCase();

/**
 * One pass: the jobs whose reminder is due, at most twenty. Returns how many were examined and how many reminders queued.
 */
export async function sweepJobLinkReminders(nowMs = Date.now()): Promise<{ examined: number; queued: number }> {
  const summary = { examined: 0, queued: 0 };
  if (!db || isPullRequestPreview()) return summary;
  const store = db;
  const due = await store.collection("inboundRequests").where(JOB_LINK_REMINDER_DUE_FIELD, "<=", nowMs)
    .orderBy(JOB_LINK_REMINDER_DUE_FIELD).limit(PER_PASS).get();
  const remove = () => admin.firestore.FieldValue.delete();
  const settle = (ref: FirebaseFirestore.DocumentReference) =>
    ref.set({ [JOB_LINK_REMINDER_DUE_FIELD]: remove(), [JOB_LINK_REMINDER_UNTIL_FIELD]: remove() }, { merge: true });
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION, deliverOutbox } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  for (const doc of due.docs) {
    summary.examined += 1;
    try {
      const record = doc.data() as Data;
      const until = Number(record[JOB_LINK_REMINDER_UNTIL_FIELD]);
      const to = stillWaiting(record) && !record[JOB_LINK_REMINDER_FIELD] ? await readAddress(record) : "";
      if (!EMAIL.test(to) || (Number.isFinite(until) && nowMs > until)) { await settle(doc.ref); continue; }
      const giveBack = await takeSiteLinkEmail(to);
      const admitted = giveBack ? await admitIntakeMessage({ requestId: doc.id, recipient: to, kind: "confirmation",
        idempotencyKey: jobLinkReminderKey(doc.id), addressProven: () => emailProvenOnAJob(to) }) : null;
      if (!giveBack || !admitted?.send) {
        if (giveBack) await giveBack();
        // Held back by the address's limits: tried again in an hour, while its last day lasts.
        await doc.ref.set({ [JOB_LINK_REMINDER_DUE_FIELD]: nowMs + JOB_LINK_REMINDER_RETRY_MS }, { merge: true });
        continue;
      }
      const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(jobLinkReminderKey(doc.id));
      const queued = await store.runTransaction(async tx => {
        const current = (await tx.get(doc.ref)).data();
        const already = (await tx.get(outboxRef)).exists;
        const fields = { [JOB_LINK_REMINDER_DUE_FIELD]: remove(), [JOB_LINK_REMINDER_UNTIL_FIELD]: remove() };
        if (!current) return false;
        if (already || current[JOB_LINK_REMINDER_FIELD] || !stillWaiting(current) || await readAddress(current) !== to) {
          tx.set(doc.ref, fields, { merge: true });
          return false;
        }
        // With a fresh 6-digit code (S-2), stored as its hash beside the job's other codes.
        const code = newPosterEmailCode();
        const entry = posterEmailCodeEntry(doc.id, to, code, nowMs);
        const url = captureUploadUrlFor(doc.id, "owner", { via: "email" });
        const { subject, body } = jobLinkReminderCopy(url, entry ? code : null);
        tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: doc.id, kind: JOB_LINK_REMINDER_KIND, to,
          subject, body }));
        // A first email held at posting is held no longer: this one carries the job's link and a code (X2-2).
        tx.set(doc.ref, { ...fields, [JOB_LINK_REMINDER_FIELD]: { queued_at_iso: new Date(nowMs).toISOString() },
          ...(current.intake_message_suppression ? { intake_message_suppression: remove() } : {}),
          ...(entry ? { [POSTER_EMAIL_CODES_FIELD]: withPosterEmailCode(current[POSTER_EMAIL_CODES_FIELD], entry, nowMs) } : {}) },
        { merge: true });
        return true;
      });
      if (queued) summary.queued += 1;
      else await giveBack();
    } catch (error) {
      logger.warn({ error, requestId: doc.id }, "Could not decide a job's link reminder; the next pass will");
    }
  }
  if (summary.queued) void deliverOutbox({ limit: 5 }).catch(() => undefined);
  return summary;
}

/**
 * The outbox's check before it sends a reminder (every other kind passes): the job is still there, still waits for its
 * poster's link, and the row's address is still the job's. Reads only.
 */
export async function jobLinkReminderIsCurrent(entry: { kind: string; requestId: string; to?: string },
  tx?: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== JOB_LINK_REMINDER_KIND) return true;
  if (!db) throw new Error("job_link_reminder_authority_unavailable");
  const ref = db.collection("inboundRequests").doc(entry.requestId);
  const record = (tx ? await tx.get(ref) : await ref.get()).data();
  if (!stillWaiting(record)) return false;
  return await readAddress(record) === String(entry.to ?? "").trim().toLowerCase();
}
