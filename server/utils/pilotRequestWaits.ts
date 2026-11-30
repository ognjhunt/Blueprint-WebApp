/**
 * The wait on a site's "Request this deployment" (owner-approved 2026-11-30, finding X-5). A request the company has not
 * answered (it still reads `requested`: no Confirm, no question, no "not a fit") gets one reminder email to the company
 * `PILOT_REQUEST_REMINDER_AFTER_DAYS` (3) days after it, with the company's one-use sign-in link to the job (`jobEmailUrl`,
 * G-6). Still unanswered `PILOT_REQUEST_ENDS_AFTER_DAYS` (14) days after the request, the request ends: it is stored as
 * `ended`, the site's card says the company did not answer and the site can ask another company
 * (`pilotNoAnswerLine`), and the company is told nothing more: no email, and its page reads no request (its Confirm finds
 * none). Nothing is shared and nothing billable is written by either step.
 *
 * A wait is recorded where the request is written (`requestPilot`, in its transaction), in
 * `pilotRequestWaits/{jobId}__{companyId}` (`{ schemaVersion: 1, jobId, companyId, requestedAtIso, remindAtIso, endAtIso,
 * state: "open" | "reminded" | "ended" | "closed" }`), so the sweep reads open waits rather than every job's requests. A
 * wait closes with no email when its request no longer waits on the company (answered, introduced, asked again), or the
 * job is withdrawn, held, no longer listed or an internal test job.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { PILOT_REQUEST_EMAIL_LINE, PILOT_REQUEST_ENDS_AFTER_DAYS, PILOT_REQUEST_REMINDER_AFTER_DAYS, PILOT_REQUEST_REMINDER_SUBJECT,
  pilotRequestReminderBody } from "../../client/src/lib/pilotOffers";
import { logger } from "../logger";

export const PILOT_REQUEST_WAITS = "pilotRequestWaits";
export const PILOT_REQUEST_REMINDER_KIND = "pilot_request_reminder" as const;
const DAY_MS = 24 * 60 * 60 * 1000;
export const PILOT_REQUEST_REMINDER_AFTER_MS = PILOT_REQUEST_REMINDER_AFTER_DAYS * DAY_MS;
export const PILOT_REQUEST_ENDS_AFTER_MS = PILOT_REQUEST_ENDS_AFTER_DAYS * DAY_MS;
const COMPANY_ID = /^[a-f0-9]{64}$/;
const PAGE_SIZE = 200;
const MAX_PAGES = 10;
const PER_PASS = 20;
type Tx = FirebaseFirestore.Transaction;

/** The reminder's outbox id: one per request (the job, the company and when the site asked). */
export function pilotRequestReminderKey(jobId: string, companyId: string, requestedAtIso: string): string {
  return `${PILOT_REQUEST_REMINDER_KIND}:${jobId}:${companyId}:${createHash("sha256").update(requestedAtIso).digest("hex").slice(0, 16)}`;
}

/** The company and the request a reminder's id names, for the job it was queued for, or null. */
function parseReminderKey(jobId: string, key: string | undefined): { companyId: string; digest: string } | null {
  const prefix = `${PILOT_REQUEST_REMINDER_KIND}:${jobId}:`;
  const match = key?.startsWith(prefix) ? /^([a-f0-9]{64}):([a-f0-9]{16})$/.exec(key.slice(prefix.length)) : null;
  return match ? { companyId: match[1], digest: match[2] } : null;
}

/** The reminder to the company: no figure, no site detail, the job's one-use link. */
export function pilotRequestReminderEmail(params: { jobUrl: string; requestedAtIso: string }): { subject: string; body: string } {
  const endsAtIso = new Date(Date.parse(params.requestedAtIso) + PILOT_REQUEST_ENDS_AFTER_MS).toISOString();
  return { subject: PILOT_REQUEST_REMINDER_SUBJECT,
    body: [pilotRequestReminderBody(params.requestedAtIso, endsAtIso), "", "Open the job:", params.jobUrl, "", PILOT_REQUEST_EMAIL_LINE].join("\n") };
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
  const due: Array<{ id: string; atIso: string }> = [];
  for (const state of ["open", "reminded"] as const) {
    let after: string | null = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      let query = store.collection(PILOT_REQUEST_WAITS).where("state", "==", state).orderBy("__name__").limit(PAGE_SIZE);
      if (after) query = query.startAfter(after);
      const { docs } = await query.get();
      for (const doc of docs) {
        const wait = doc.data();
        const next = state === "open" ? String(wait.remindAtIso ?? "") : String(wait.endAtIso ?? "");
        if (Date.parse(next) <= nowMs) due.push({ id: doc.id, atIso: next });
      }
      if (docs.length < PAGE_SIZE) break;
      after = docs[docs.length - 1].id;
    }
  }
  const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION }, { jobEmailUrl }, { companyJobUrl }, { CUSTOMER_JOB_EMAIL_IDENTITY },
    { PILOT_REQUESTS_COLLECTION, companyMayOffer, pilotRequestStillWaits, requestEmailRecipient }, { ROBOT_TEAM_ACCESS_COLLECTION }]
    = await Promise.all([
    import("./captureOutbox"), import("./jobAutoSend"), import("./jobCompanies"), import("./emailLayout"), import("./pilotOffers"),
    import("./robotTeamEarlyAccess")]);
  for (const { id } of due.sort((a, b) => a.atIso.localeCompare(b.atIso)).slice(0, PER_PASS)) {
    try {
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
        // Every read is above; the writes follow.
        if (!waiting) {
          tx.set(waitRef, { state: "closed", closedAtIso: atIso }, { merge: true });
          return null;
        }
        if (ends) {
          tx.set(store.collection("inboundRequests").doc(jobId).collection(PILOT_REQUESTS_COLLECTION).doc(companyId),
            { state: "ended", endedAtIso: atIso }, { merge: true });
          tx.set(waitRef, { state: "ended", endedAtIso: atIso }, { merge: true });
          return "ended";
        }
        if (!reminds) return null;
        if (recipient && !already) {
          const message = pilotRequestReminderEmail({ requestedAtIso, jobUrl: jobEmailUrl(companyJobUrl(jobId), jobId,
            { id: companyId, email: recipient, revision: typeof company?.decidedAtIso === "string" ? company.decidedAtIso : null }) });
          tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: jobId, kind: PILOT_REQUEST_REMINDER_KIND,
            to: recipient, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
        }
        tx.set(waitRef, { state: "reminded", remindedAtIso: atIso }, { merge: true });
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
