/**
 * "Email the rest once" (owner, 2026-12-02). A site whose older job is not fully in front of companies is asked, once, to
 * open its job page and agree to the current statement there (the existing "Agree and send my job", or "Post my job" for
 * a job with no video), which shares the job in full, video included:
 *
 * - Owed (`olderJobAgreementOwed`): a site's job that its own older statement does not let us share
 *   (`teamJobAccess` closes it as `older_statement`: not listable as its card by `olderJobCard.ts`), or that is listed as
 *   its card only and has a video, which the card leaves out; and whose page offers an agreement now: the recording one
 *   for a job holding an older recording grant, unless its site is in a country Blueprint takes no video from; the
 *   described-job one for a job with no video in the United States. Never a withdrawn, closed, held, ended or internal test job (each closes the job before its
 *   statement is read), never a job whose site kept it private or for named teams, never one already shared.
 * - Only once at least one approved deployment company under the current Terms can see jobs (`anyCompanyMaySeeJobs`):
 *   there is no point asking before a company can see them.
 * - Within the limits one address has: three an hour (`siteLinkEmailLimit.ts`) and the daily first-touch limits
 *   (`admitIntakeMessage`, keyed by this email so a retry counts once). Held back, it is tried at a later pass.
 * - Once: the outbox row's id is `{jobId}:older_job_agreement` and the job keeps `older_job_agreement_email` (when it was
 *   queued and which case it said), both written in one transaction.
 * - Sent: the outbox checks at dispatch that the job is still owed it as it was queued (not shared since, withdrawn, closed
 *   or held) and that the address is still the job's (`olderJobAgreementIsCurrent`).
 *
 * Plain words, no new promise, no company named, "meet" and never "introduction". Run by the automatic-send worker after
 * the card sweep (`jobAutoSend.ts`), at most once an hour (`opsSweeps/older_jobs`). Nothing here logs an address.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { admitIntakeMessage } from "./betaAbuseCaps";
import { takeSiteLinkEmail } from "./siteLinkEmailLimit";
import { SITE_PRIVATE_LINK_LINE } from "./emailLayout";
import { decryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { teamJobAccess } from "./teamJobAccess";
import { hasCurrentRecordingConsent } from "./recordingConsent";
import { jobOutsideApprovedRegion } from "./descriptionAuthority";
import { postedAsDescribedJob } from "./describedJob";
import { claimOlderJobsSweep } from "./olderJobCard";

export const OLDER_JOB_AGREEMENT_KIND = "older_job_agreement" as const;
export const olderJobAgreementKey = (jobId: string) => `${jobId}:${OLDER_JOB_AGREEMENT_KIND}`;
/** On the job once its email is queued: `{ queued_at_iso, listed_as_card }`. */
export const OLDER_JOB_AGREEMENT_FIELD = "older_job_agreement_email";
/** How often the sweep may run: an email held back by an address's limits is tried again at a later pass. */
export const OLDER_JOB_AGREEMENT_SWEEP_EVERY_MS = 60 * 60 * 1000;
const PER_PASS = 20;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Data = Record<string, any>;
const isRecord = (value: unknown): value is Data => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

/**
 * The email's words, for the two cases: the job is not in front of companies, or it is in front of them as its card
 * without the video it has. The private link last, as the site's other link emails carry it.
 */
export function olderJobAgreementCopy(url: string, listedAsCard: boolean): { subject: string; body: string } {
  const lead = listedAsCard
    ? "Approved deployment companies can see your job on Blueprint as a job card: your description, the kind of job and "
      + "the country. They do not see your video."
    : "Your job on Blueprint is not in front of deployment companies. You posted it before we changed how jobs are shared, "
      + "and the statement you agreed to then does not let us share it.";
  const ask = listedAsCard
    ? "To share it in full, video included, open your job page and agree to the current statement there."
    : "To share it with the deployment companies we've approved, open your job page and agree to the current statement there.";
  return {
    subject: listedAsCard ? "Companies see your job without its video" : "Your job is not in front of companies yet",
    body: `${lead}\n\n${ask} When a company answers, you see it on your job page and decide whether to meet it. If you do `
      + `nothing, your job stays as it is.\n\n${SITE_PRIVATE_LINK_LINE}\n\nOpen your job:\n${url}`,
  };
}

/**
 * Whether the site of this job is owed the one email, by its record and whether it has a video (read beside it), and
 * which case it says; null when not owed. Pure.
 */
export function olderJobAgreementOwed(record: unknown, hasVideo: boolean): { listedAsCard: boolean } | null {
  if (!isRecord(record) || !isRecord(record.request) || record.request.buyerType !== "site_operator" || isInternalTestJob(record))
    return null;
  if (record[OLDER_JOB_AGREEMENT_FIELD]) return null;
  // The one listing rule, read from the record: a withdrawn, held, closed or ended job, or one kept private, is closed for
  // that reason first; a shared job is listed by its own statement.
  const access = teamJobAccess(record);
  const listedAsCard = access.listed && access.reason === "job_card_only";
  if (!listedAsCard && (access.listed || access.reason !== "older_statement")) return null;
  if (listedAsCard && !hasVideo) return null;
  // The page offers an agreement that shares it: "Agree and send my job" for an older recording grant (unless the site is
  // in a country Blueprint takes no video from), or "Post my job" for a job with no video in the United States.
  const recording = hasCurrentRecordingConsent(record.request.consent_attestation) && !jobOutsideApprovedRegion(record);
  const described = !hasVideo && !postedAsDescribedJob(record) && record.request.capture_region === "us";
  return recording || described ? { listedAsCard } : null;
}

const readAddress = async (record: Data) =>
  String(await decryptFieldValue(record.contact?.email ?? "").catch(() => "") ?? "").trim().toLowerCase();

/** Whether the job has a video on record (`describedVideoSaved`: its walkthrough was received). */
async function hasVideoOf(jobId: string, record: Data): Promise<boolean> {
  const { describedVideoSaved } = await import("./videoAsks");
  return describedVideoSaved(jobId, record);
}

/**
 * One pass: at most twenty emails queued. Returns how many jobs were owed one and how many were queued. Nothing is queued
 * until an approved company under the current Terms can see jobs.
 */
export async function sweepOlderJobAgreementEmails(nowMs = Date.now(), options: { force?: boolean } = {}):
  Promise<{ examined: number; queued: number }> {
  const summary = { examined: 0, queued: 0 };
  if (!db || isPullRequestPreview()) return summary;
  const store = db;
  const { anyCompanyMaySeeJobs } = await import("./jobAutoSend");
  if (!await anyCompanyMaySeeJobs({ nowMs, confirmNo: true })) return summary;
  if (!options.force && !await claimOlderJobsSweep("emails_swept_at_iso", nowMs, OLDER_JOB_AGREEMENT_SWEEP_EVERY_MS)) return summary;
  const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION, deliverOutbox }, { captureUploadUrlFor }, { emailProvenOnAJob }] = await Promise.all([
    import("./captureOutbox"), import("./captureUploadToken"), import("./sitePoster")]);
  const { docs } = await store.collection("inboundRequests").where("request.buyerType", "==", "site_operator").get();
  for (const doc of docs) {
    if (summary.queued >= PER_PASS) break;
    const data = doc.data() as Data;
    // Read the video only for a job that may be owed it either way.
    if (!olderJobAgreementOwed(data, true) && !olderJobAgreementOwed(data, false)) continue;
    try {
      const hasVideo = await hasVideoOf(doc.id, data);
      if (!olderJobAgreementOwed(data, hasVideo)) continue;
      summary.examined += 1;
      const to = await readAddress(data);
      if (!EMAIL.test(to)) continue;
      const giveBack = await takeSiteLinkEmail(to);
      const admitted = giveBack ? await admitIntakeMessage({ requestId: doc.id, recipient: to, kind: "confirmation",
        idempotencyKey: olderJobAgreementKey(doc.id), addressProven: () => emailProvenOnAJob(to) }) : null;
      if (!giveBack || !admitted?.send) { if (giveBack) await giveBack(); continue; }
      const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(olderJobAgreementKey(doc.id));
      const queued = await store.runTransaction(async tx => {
        const current = (await tx.get(doc.ref)).data();
        const already = (await tx.get(outboxRef)).exists;
        const owed = current ? olderJobAgreementOwed(current, hasVideo) : null;
        if (!current || already || !owed || await readAddress(current) !== to) return false;
        const { subject, body } = olderJobAgreementCopy(captureUploadUrlFor(doc.id, "owner", { via: "email" }), owed.listedAsCard);
        tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: doc.id, kind: OLDER_JOB_AGREEMENT_KIND, to,
          subject, body }));
        tx.set(doc.ref, { [OLDER_JOB_AGREEMENT_FIELD]: { queued_at_iso: new Date(nowMs).toISOString(), listed_as_card: owed.listedAsCard } },
          { merge: true });
        return true;
      });
      if (queued) summary.queued += 1;
      else await giveBack();
    } catch (error) {
      logger.warn({ error, requestId: doc.id }, "Could not decide an older job's agreement email; the next pass will");
    }
  }
  if (summary.queued) void deliverOutbox({ limit: 5 }).catch(() => undefined);
  return summary;
}

/**
 * The outbox's check before it sends this email (every other kind passes): the job is still owed it as it was queued
 * (still not shared by a statement, or still listed as its card; not withdrawn, closed or held since), and the row's
 * address is still the job's. Reads only.
 */
export async function olderJobAgreementIsCurrent(entry: { kind: string; requestId: string; to?: string },
  tx?: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== OLDER_JOB_AGREEMENT_KIND) return true;
  if (!db) throw new Error("older_job_agreement_authority_unavailable");
  const ref = db.collection("inboundRequests").doc(entry.requestId);
  const record = (tx ? await tx.get(ref) : await ref.get()).data();
  if (!record || isInternalTestJob(record)) return false;
  const access = teamJobAccess(record);
  const queuedAsCard = record[OLDER_JOB_AGREEMENT_FIELD]?.listed_as_card === true;
  const stillTrue = queuedAsCard ? access.listed && access.reason === "job_card_only" : !access.listed && access.reason === "older_statement";
  return stillTrue && await readAddress(record) === String(entry.to ?? "").trim().toLowerCase();
}
