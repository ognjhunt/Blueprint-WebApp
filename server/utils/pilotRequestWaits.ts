/**
 * The wait on a site's "Ask to meet" ("Request this deployment" until 2026-12-01; owner-approved 2026-11-30, finding X-5). A request the company has not
 * answered (it still reads `requested`: no Confirm, no question, no "not a fit") gets one reminder email to the company
 * `PILOT_REQUEST_REMINDER_AFTER_DAYS` (3) days after it, with the company's one-use sign-in link to the job (`jobEmailUrl`,
 * G-6), naming the job by its one title for companies and the offer the site asked for (C2-8, `companyJobTitle.ts`).
 * Still unanswered `PILOT_REQUEST_ENDS_AFTER_DAYS` (14) days after the request, the request ends: it is stored as `ended`,
 * the site's card says the company did not answer and the site can ask another company (`pilotNoAnswerLine`), and the
 * company is told nothing more: no email, and its page reads no request (its Confirm finds none). Nothing is shared and
 * nothing billable is written by either step.
 *
 * The site is told once, by email, in the transaction that ends the request (owner-approved 2026-11-30, finding X2-8):
 * "A company did not answer your request" (naming no company, as no site email does before an introduction; its job page
 * shows which), with its owner link to the offers on its job page (`#offers`), only when
 * another company's offer fits its job and the site has not asked that company yet (`endedNoticeHolds`); with no such
 * offer, no email. One per request (`pilotRequestEndedSiteKey`), to the site's own unsuppressed address, and checked again
 * at dispatch (`pilotRequestEndedNoticeIsCurrent`): cancelled once the job is withdrawn, held or no longer listed, the
 * request no longer stands ended, or no other offer fits.
 *
 * A wait is recorded where the request is written (`requestPilot`, in its transaction), in
 * `pilotRequestWaits/{jobId}__{companyId}` (`{ schemaVersion: 1, jobId, companyId, requestedAtIso, remindAtIso, endAtIso,
 * state: "open" | "reminded" | "ended" | "closed" }`), so the sweep reads open waits rather than every job's requests. A
 * wait closes with no email when its request no longer waits on the company (answered, introduced, asked again), or the
 * job is withdrawn, held, no longer listed or an internal test job.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { PILOT_REQUEST_EMAIL_LINE, PILOT_REQUEST_ENDS_AFTER_DAYS, PILOT_REQUEST_REMINDER_AFTER_DAYS, pilotRequestAboutLine,
  pilotRequestReminderBody, pilotRequestReminderSubject, sanitizePilotOfferBody, type OfferJobType } from "../../client/src/lib/pilotOffers";
import { logger } from "../logger";
import { SITE_PRIVATE_LINK_LINE } from "./emailLayout";
import { emailAddressBlocked } from "./email-suppression";
import { clearSpentDates } from "./dueSweep";

export const PILOT_REQUEST_WAITS = "pilotRequestWaits";
export const PILOT_REQUEST_REMINDER_KIND = "pilot_request_reminder" as const;
/** The site's one email when its request ended unanswered and another offer fits its job (X2-8). */
export const PILOT_REQUEST_ENDED_SITE_KIND = "pilot_request_ended_site" as const;
const DAY_MS = 24 * 60 * 60 * 1000;
export const PILOT_REQUEST_REMINDER_AFTER_MS = PILOT_REQUEST_REMINDER_AFTER_DAYS * DAY_MS;
export const PILOT_REQUEST_ENDS_AFTER_MS = PILOT_REQUEST_ENDS_AFTER_DAYS * DAY_MS;
const COMPANY_ID = /^[a-f0-9]{64}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Far above any real count of published offers; one bounded read (as `siteOfferNotice.ts`). */
const OFFER_READ_LIMIT = 2000;
const PAGE_SIZE = 200;
const PER_PASS = 20;
type Tx = FirebaseFirestore.Transaction;
/** The dates a wait no longer owes: a reminded one still ends at `endAtIso`; a finished one owes neither. */
const spentDates = (wait: FirebaseFirestore.DocumentData): string[] =>
  wait.state === "open" ? [] : wait.state === "reminded" ? ["remindAtIso"] : ["remindAtIso", "endAtIso"];

/** The reminder's outbox id: one per request (the job, the company and when the site asked). */
export function pilotRequestReminderKey(jobId: string, companyId: string, requestedAtIso: string): string {
  return `${PILOT_REQUEST_REMINDER_KIND}:${jobId}:${companyId}:${createHash("sha256").update(requestedAtIso).digest("hex").slice(0, 16)}`;
}

const requestDigest = (requestedAtIso: string) => createHash("sha256").update(requestedAtIso).digest("hex").slice(0, 16);

/** The site's email's outbox id when a request ended unanswered: one per request. */
export function pilotRequestEndedSiteKey(jobId: string, companyId: string, requestedAtIso: string): string {
  return `${PILOT_REQUEST_ENDED_SITE_KIND}:${jobId}:${companyId}:${requestDigest(requestedAtIso)}`;
}

/**
 * The site's email when its request ended unanswered (X2-8): the company's name as the site's offer card shows it, the
 * one thing to do, and the private owner link to the offers that fit. No figure, no other company named.
 */
/**
 * The site's email that its request ended. It names no company: before an introduction a site's emails name none
 * (`email-kinds-audit.test.ts`), and the site's job page, which the link opens, shows which company it asked.
 */
export function pilotRequestEndedSiteEmail(params: { jobUrl: string }): { subject: string; body: string } {
  return { subject: "A company did not answer your request",
    body: "The deployment company you asked to meet did not answer. Other deployment offers "
      + `fit your job: open it to ask another company.\n\n${SITE_PRIVATE_LINK_LINE}\n\nOpen your job:\n${params.jobUrl}` };
}

/**
 * Whether the site is told that its request to `companyId` ended (reads only, inside `tx`): the job is still listed, not
 * withdrawn and not an internal test job; another company's published offer fits it on paper (`offerChosenForJob`), that
 * company may offer and is shown to the site, has not said Not a fit, and the site has not asked it (a request from before
 * the emailed-link rule reads as none) nor met it; and the site has a usable, unsuppressed address. The address and the ended company's name as
 * the site's card shows it, or null.
 */
async function endedNoticeHolds(tx: Tx, jobId: string, companyId: string): Promise<{ to: string; name: string } | null> {
  const store = db!;
  const jobRef = store.collection("inboundRequests").doc(jobId);
  const stored = (await tx.get(jobRef)).data();
  const [{ isInternalTestJob }, { projectWebsiteCaptureRights }, { loadCompanyJobAccess }, { offerChosenForJob, publishedOfferRecords },
    { PILOT_REQUESTS_COLLECTION, answerSaysNotAFit, companyMayOffer, introductionOutcomeOf, offerCompanyShownToSite, pilotFitJobOf,
      pressedBeforeEmailedLinkRule }, { ROBOT_TEAM_ACCESS_COLLECTION }, { decryptFieldValue }, { COMPANY_RESPONSES_COLLECTION }] = await Promise.all([
    import("./internalTestJob"), import("./websiteCaptureRights"), import("./teamJobAccess"), import("./companyOffers"),
    import("./pilotOffers"), import("./robotTeamEarlyAccess"), import("./field-encryption"), import("./jobCompanies")]);
  if (!stored || isInternalTestJob(stored) || stored.capture_withdrawal || projectWebsiteCaptureRights(stored).consent_revoked) return null;
  const { record, access } = await loadCompanyJobAccess(jobId, stored, tx);
  if (!record || !access.listed) return null;
  const fitJob = await pilotFitJobOf(record, access.details.taskFamily);
  let other = false;
  for (const doc of await publishedOfferRecords(store, OFFER_READ_LIMIT, tx)) {
    if (doc.id === companyId || !COMPANY_ID.test(doc.id) || !offerChosenForJob(doc.data(), fitJob)) continue;
    const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(doc.id))).data();
    if (!companyMayOffer(doc.id, company) || !offerCompanyShownToSite(company)) continue;
    const request = (await tx.get(jobRef.collection(PILOT_REQUESTS_COLLECTION).doc(doc.id))).data();
    if (request && !pressedBeforeEmailedLinkRule(request, record)) continue;
    if (introductionOutcomeOf((await tx.get(jobRef.collection("introductions").doc(doc.id))).data()).kind === "stands") continue;
    // A company that said Not a fit cannot be asked (S2-5), so its offer is no other offer to ask (a review of PR #1491).
    if (answerSaysNotAFit((await tx.get(jobRef.collection(COMPANY_RESPONSES_COLLECTION).doc(doc.id))).data())) continue;
    other = true;
    break;
  }
  if (!other) return null;
  const to = String(await decryptFieldValue(record.contact?.email ?? "").catch(() => "") ?? "").trim().toLowerCase();
  if (!EMAIL.test(to)) return null;
  const blocked = (await tx.get(store.collection("email_suppressions").doc(to))).data();
  if (emailAddressBlocked(blocked)) return null;
  const ended = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  return { to, name: offerCompanyShownToSite(ended)?.name ?? "A deployment company" };
}

/**
 * At dispatch (`pilotRequestEmailIsCurrent` hands this kind here): the very request it was queued for still stands ended,
 * and the email still holds, to the address the row holds (`endedNoticeHolds`). Reads only.
 */
export async function pilotRequestEndedNoticeIsCurrent(entry: { requestId: string; to: string; idempotencyKey?: string }, tx: Tx): Promise<boolean> {
  const prefix = `${PILOT_REQUEST_ENDED_SITE_KIND}:${entry.requestId}:`;
  const match = entry.idempotencyKey?.startsWith(prefix) ? /^([a-f0-9]{64}):([a-f0-9]{16})$/.exec(entry.idempotencyKey.slice(prefix.length)) : null;
  if (!match || !db) return false;
  const { PILOT_REQUESTS_COLLECTION } = await import("./pilotOffers");
  const request = (await tx.get(db.collection("inboundRequests").doc(entry.requestId).collection(PILOT_REQUESTS_COLLECTION).doc(match[1]))).data();
  if (request?.state !== "ended" || typeof request.requestedAtIso !== "string" || requestDigest(request.requestedAtIso) !== match[2]) return false;
  const holds = await endedNoticeHolds(tx, entry.requestId, match[1]);
  return holds !== null && holds.to === String(entry.to ?? "").trim().toLowerCase();
}

/** The company and the request a reminder's id names, for the job it was queued for, or null. */
function parseReminderKey(jobId: string, key: string | undefined): { companyId: string; digest: string } | null {
  const prefix = `${PILOT_REQUEST_REMINDER_KIND}:${jobId}:`;
  const match = key?.startsWith(prefix) ? /^([a-f0-9]{64}):([a-f0-9]{16})$/.exec(key.slice(prefix.length)) : null;
  return match ? { companyId: match[1], digest: match[2] } : null;
}

/**
 * The reminder to the company: no figure, no site detail, the job's one-use link. As the request's own email (C2-8): its
 * subject names the job by its one title for companies, and its first line says which job and which offer.
 */
export function pilotRequestReminderEmail(params: { jobUrl: string; requestedAtIso: string; title?: string | null;
  kinds?: readonly OfferJobType[] }): { subject: string; body: string } {
  const endsAtIso = new Date(Date.parse(params.requestedAtIso) + PILOT_REQUEST_ENDS_AFTER_MS).toISOString();
  const about = pilotRequestAboutLine(params.title, params.kinds ?? []);
  return { subject: pilotRequestReminderSubject(params.title),
    body: [...(about ? [about, ""] : []), pilotRequestReminderBody(params.requestedAtIso, endsAtIso), "", "Open the job:", params.jobUrl, "",
      PILOT_REQUEST_EMAIL_LINE].join("\n") };
}

/** The wait for a request just written: in `requestPilot`'s transaction, after its reads. */
export function recordPilotRequestWait(tx: Tx, input: { jobId: string; companyId: string; requestedAtIso: string }) {
  if (!db) return;
  const atMs = Date.parse(input.requestedAtIso);
  if (!Number.isFinite(atMs)) return;
  tx.set(db.collection(PILOT_REQUEST_WAITS).doc(`${input.jobId}__${input.companyId}`), { schemaVersion: 1, jobId: input.jobId,
    companyId: input.companyId, requestedAtIso: input.requestedAtIso,
    remindAtIso: new Date(atMs + PILOT_REQUEST_REMINDER_AFTER_MS).toISOString(),
    endAtIso: new Date(atMs + PILOT_REQUEST_ENDS_AFTER_MS).toISOString(), state: "open" });
}

/**
 * The ops monitor's pass (`betaOpsMonitor.ts`): every open wait whose reminder or end has come, at most twenty a pass, the
 * earliest first. Returns how many reminders were queued and how many requests ended.
 */
export async function sweepPilotRequestWaits(nowMs = Date.now()): Promise<{ reminded: number; ended: number }> {
  const summary = { reminded: 0, ended: 0 };
  if (!db) return summary;
  const store = db;
  // Only the waits whose reminder or end has come, the earliest first: a wait with neither due costs nothing.
  const due = new Map<string, { id: string; atIso: string; jobId: string; remind: boolean }>();
  const nowIso = new Date(nowMs).toISOString();
  for (const field of ["remindAtIso", "endAtIso"] as const) {
    const { docs } = await store.collection(PILOT_REQUEST_WAITS).where(field, "<=", nowIso).orderBy(field).limit(PAGE_SIZE).get();
    for (const doc of docs) {
      const wait = doc.data();
      if (wait.state !== "open" && wait.state !== "reminded") await clearSpentDates(doc.ref, spentDates);
      else if (field === "remindAtIso" && wait.state !== "open") await clearSpentDates(doc.ref, spentDates);
      else if (!due.has(doc.id)) due.set(doc.id, { id: doc.id, atIso: String(wait[field]), jobId: String(wait.jobId ?? ""),
        remind: wait.state === "open" });
    }
  }
  const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION }, { jobEmailUrl }, { companyJobUrl }, { CUSTOMER_JOB_EMAIL_IDENTITY },
    { PILOT_REQUESTS_COLLECTION, companyMayOffer, pilotRequestStillWaits, requestEmailRecipient }, { ROBOT_TEAM_ACCESS_COLLECTION },
    { captureUploadUrlFor }, { SITE_OFFERS_SECTION, toSection }, { companyJobTitleFor }] = await Promise.all([
    import("./captureOutbox"), import("./jobAutoSend"), import("./jobCompanies"), import("./emailLayout"), import("./pilotOffers"),
    import("./robotTeamEarlyAccess"), import("./captureUploadToken"), import("../../client/src/lib/jobPageSections"),
    import("./companyJobTitle")]);
  for (const { id, jobId: dueJobId, remind } of [...due.values()].sort((a, b) => a.atIso.localeCompare(b.atIso)).slice(0, PER_PASS)) {
    try {
      // The job's one title for companies, for a reminder (C2-8; `companyJobTitle.ts`): read before the transaction.
      const title = remind && dueJobId ? await companyJobTitleFor(dueJobId) : null;
      const done = await store.runTransaction(async (tx): Promise<"reminded" | "ended" | null> => {
        const waitRef = store.collection(PILOT_REQUEST_WAITS).doc(id);
        const wait = (await tx.get(waitRef)).data();
        if (!wait || (wait.state !== "open" && wait.state !== "reminded") || !COMPANY_ID.test(String(wait.companyId))) return null;
        const { jobId, companyId, requestedAtIso } = wait as { jobId: string; companyId: string; requestedAtIso: string };
        const atIso = new Date(nowMs).toISOString();
        const ends = Date.parse(String(wait.endAtIso)) <= nowMs;
        const reminds = wait.state === "open" && Date.parse(String(wait.remindAtIso)) <= nowMs && !ends;
        // The request still waits on the company, as it was when this wait was written (any address: read below).
        const waiting = await pilotRequestStillWaits(tx, jobId, companyId, null, requestedAtIso);
        const company = reminds && waiting ? (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data() : undefined;
        // Reminded only while the company may still offer, at its own unsuppressed address; the end comes either way.
        const recipient = company && companyMayOffer(companyId, company) ? await requestEmailRecipient(tx, companyId, company) : null;
        const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(pilotRequestReminderKey(jobId, companyId, requestedAtIso));
        const already = recipient ? (await tx.get(outboxRef)).exists : false;
        // Ending: the site is told once, when another company's offer fits its job (X2-8).
        const endedRef = waiting && ends ? store.collection(CAPTURE_OUTBOX_COLLECTION).doc(pilotRequestEndedSiteKey(jobId, companyId, requestedAtIso)) : null;
        const endedNotice = endedRef && !(await tx.get(endedRef)).exists ? await endedNoticeHolds(tx, jobId, companyId) : null;
        // The offer the site asked for, as its request holds it: its kinds name it in the reminder's first line.
        const request = recipient && !already
          ? (await tx.get(store.collection("inboundRequests").doc(jobId).collection(PILOT_REQUESTS_COLLECTION).doc(companyId))).data() : undefined;
        // Every read is above; the writes follow.
        if (!waiting) {
          tx.set(waitRef, { state: "closed", closedAtIso: atIso, remindAtIso: null, endAtIso: null }, { merge: true });
          return null;
        }
        if (ends) {
          tx.set(store.collection("inboundRequests").doc(jobId).collection(PILOT_REQUESTS_COLLECTION).doc(companyId),
            { state: "ended", endedAtIso: atIso }, { merge: true });
          tx.set(waitRef, { state: "ended", endedAtIso: atIso, remindAtIso: null, endAtIso: null }, { merge: true });
          if (endedRef && endedNotice) {
            const message = pilotRequestEndedSiteEmail({
              jobUrl: toSection(captureUploadUrlFor(jobId, "owner", { via: "email" }), SITE_OFFERS_SECTION) });
            tx.create(endedRef, buildOutboxEntry({ idempotencyKey: endedRef.id, requestId: jobId, kind: PILOT_REQUEST_ENDED_SITE_KIND,
              to: endedNotice.to, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
          }
          return "ended";
        }
        if (!reminds) return null;
        if (recipient && !already) {
          const message = pilotRequestReminderEmail({ requestedAtIso, title: dueJobId === jobId ? title : null,
            kinds: sanitizePilotOfferBody(request?.offerSnapshot)?.kinds ?? [], jobUrl: jobEmailUrl(companyJobUrl(jobId), jobId,
            { id: companyId, email: recipient, revision: typeof company?.decidedAtIso === "string" ? company.decidedAtIso : null }) });
          tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: jobId, kind: PILOT_REQUEST_REMINDER_KIND,
            to: recipient, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
        }
        tx.set(waitRef, { state: "reminded", remindedAtIso: atIso, remindAtIso: null }, { merge: true });
        return recipient && !already ? "reminded" : null;
      });
      if (done) summary[done] += 1;
    } catch (error) {
      logger.warn({ error, waitId: id }, "Could not remind or end a deployment request; the next pass tries again");
    }
  }
  return summary;
}

/**
 * At dispatch (`pilotRequestEmailIsCurrent` hands this kind here): the reminder's request still waits on the company, the
 * very request it was queued for, at the address the row holds. Reads only.
 */
export async function pilotRequestWaitIsCurrent(entry: { requestId: string; to: string; idempotencyKey?: string }, tx: Tx): Promise<boolean> {
  const parsed = parseReminderKey(entry.requestId, entry.idempotencyKey);
  if (!parsed || !db) return false;
  const wait = (await tx.get(db.collection(PILOT_REQUEST_WAITS).doc(`${entry.requestId}__${parsed.companyId}`))).data();
  const requestedAtIso = typeof wait?.requestedAtIso === "string" ? wait.requestedAtIso : "";
  if (!requestedAtIso || pilotRequestReminderKey(entry.requestId, parsed.companyId, requestedAtIso) !== entry.idempotencyKey) return false;
  const { pilotRequestStillWaits } = await import("./pilotOffers");
  return pilotRequestStillWaits(tx, entry.requestId, parsed.companyId, entry.to, requestedAtIso);
}
