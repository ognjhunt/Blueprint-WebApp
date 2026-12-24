/**
 * The reply window on a company's question (owner, 2026-11-23, after freight marketplaces: a pending step carries its
 * date, and a reminder goes before it is missed). When a company asks the site a question (a "Need more details" note,
 * or the question with an application), the site is asked to reply within three days (`REPLY_WINDOW_MS`). At that date,
 * if the question is still the company's current one and still unanswered, one email reminds the site. Nothing is held
 * or closed: the site can still reply and the company can still change its answer (only privacy, rights and money stop
 * anything).
 *
 * A window is recorded where the question is first asked (`site-worlds.ts`, the answer route's transaction), in
 * `siteReplyWindows/{jobId}__{companyId}`, so the sweep reads open windows rather than every job's answers.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { replyByIso } from "../../client/src/lib/companyResponses";
import { clearSpentDates } from "./dueSweep";
import { SITE_RESPONSES_SECTION, toSection } from "../../client/src/lib/jobPageSections";
import { logger } from "../logger";
import type { OutboxEntry } from "./captureOutbox";
import { clarificationOnReply, questionOnReply } from "./jobClarifications";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { momentInWords, SERVER_ZONE } from "../../client/src/lib/dateWords";

export const SITE_REPLY_WINDOWS = "siteReplyWindows";
export const SITE_REPLY_REMINDER_KIND = "site_reply_reminder";
export const siteReplyReminderKey = (jobId: string, questionId: string) => `${jobId}:${SITE_REPLY_REMINDER_KIND}:${questionId}`;
const RESPONSES = "robotTeamInterest";
const PAGE_SIZE = 200;
const MAX_PAGES = 10;
const PER_PASS = 10;

/**
 * The reminder's words: no company's name or words, only that one is waiting, and the private link. It names the day the
 * question was asked (`askedAtIso`), as the reminder can go later than three days after it, and claims no time when that
 * day cannot be read (finding J-29, owner 2026-11-29).
 */
export function siteReplyReminderCopy(url: string, askedAtIso?: string | null): { subject: string; body: string } {
  const asked = askedAtIso ? momentInWords(askedAtIso, { month: "long", day: "numeric" }, SERVER_ZONE) : null;
  const day = asked ? ` on ${asked}` : "";
  return { subject: "A company is waiting for your reply",
    body: `A deployment company asked a question about your job${day} and is waiting for your reply. `
      + `Answer it on your job page.\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen your job:\n${url}` };
}

/** The window for a question asked now: written in the answer route's transaction, after its reads. */
export function recordReplyWindow(tx: FirebaseFirestore.Transaction, input: { jobId: string; companyId: string; questionId: string;
  askedAtIso: string }) {
  if (!db) return;
  tx.set(db.collection(SITE_REPLY_WINDOWS).doc(`${input.jobId}__${input.companyId}`), { schemaVersion: 1, jobId: input.jobId,
    companyId: input.companyId, questionId: input.questionId, askedAtIso: input.askedAtIso, replyByIso: replyByIso(input.askedAtIso),
    state: "open" });
}

/**
 * The ops monitor's pass (`betaOpsMonitor.ts`, step 11): every open window whose date has come, at most ten a pass,
 * the earliest first. A question no longer current, answered, or on a job no longer shown to companies closes its window
 * with no email. Returns how many reminders were queued.
 */
export async function remindUnansweredQuestions(nowMs = Date.now()): Promise<number> {
  if (!db) return 0;
  const store = db;
  // Read at call time: the outbox imports this module for its dispatch check.
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  let queued = 0, decided = 0;
  // Only the windows whose date has come, the earliest first. A further page is read only while the ones before it
  // gave nothing to decide (questions the site's page does not show yet).
  let after: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  for (let page = 0; page < MAX_PAGES && decided < PER_PASS; page += 1) {
  let query = store.collection(SITE_REPLY_WINDOWS).where("replyByIso", "<=", new Date(nowMs).toISOString())
    .orderBy("replyByIso").limit(PAGE_SIZE);
  if (after) query = query.startAfter(after);
  const { docs } = await query.get();
  for (const doc of docs) {
    const row = doc.data();
    if (row.state !== "open") { await clearSpentDates(doc.ref, current => current.state === "open" ? [] : ["replyByIso"]); continue; }
    const window = { id: doc.id, jobId: String(row.jobId), companyId: String(row.companyId), questionId: String(row.questionId) };
    if (decided >= PER_PASS) break;
    try {
      const sent = await store.runTransaction(async (tx): Promise<boolean | "not_shown"> => {
        const windowRef = store.collection(SITE_REPLY_WINDOWS).doc(window.id);
        const replyRef = store.collection("inboundRequests").doc(window.jobId).collection(RESPONSES).doc(window.companyId);
        const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(siteReplyReminderKey(window.jobId, window.questionId));
        // The window as it stands now: a company that asked a new question since the sweep read it has a new window
        // under the same id, which this pass leaves alone (its own date comes).
        const current = (await tx.get(windowRef)).data();
        if (current?.state !== "open" || current.questionId !== window.questionId) return false;
        const { record, access } = await loadCompanyJobAccess(window.jobId, undefined, tx);
        const reply = (await tx.get(replyRef)).data();
        const already = (await tx.get(outboxRef)).exists;
        const question = questionOnReply(reply);
        // "Answer it on your job page" is true only while the asking company may still act on the job (the page shows no
        // box to answer once Fullshift withdrew its approval; stress test lane G, 2026-11-29).
        const asking = await companyMayStillAsk(tx, record, window.companyId);
        const open = Boolean(record) && access.listed && question?.id === window.questionId && !clarificationOnReply(reply, window.questionId)
          && asking;
        if (!open || already) {
          tx.set(windowRef, { state: "closed", closedAtIso: new Date(nowMs).toISOString(), replyByIso: null }, { merge: true });
          return false;
        }
        // The site sees a company's question only once names and contact details are out of it (`companyWordsForSite`):
        // it is never reminded about one it cannot read. The window stays open, and a later pass reminds it once shown.
        if (!await questionShownToSite(tx, window.jobId, window.companyId, reply!, question!.text)) return "not_shown";
        const { decryptFieldValue } = await import("./field-encryption");
        const to = String(await decryptFieldValue(record!.contact?.email ?? "")).trim();
        const atIso = new Date(nowMs).toISOString();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
          const { captureUploadUrlFor } = await import("./captureUploadToken");
          // To Applicants, where the question waits (`#responses`; owner, 2026-11-30; X-8).
          const { subject, body } = siteReplyReminderCopy(toSection(captureUploadUrlFor(window.jobId, "owner", { via: "email" }),
            SITE_RESPONSES_SECTION),
            typeof current?.askedAtIso === "string" ? current.askedAtIso : null);
          tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: window.jobId, kind: SITE_REPLY_REMINDER_KIND,
            to, subject, body }));
          tx.set(replyRef, { replyReminder: { questionId: window.questionId, queuedAtIso: atIso } }, { merge: true });
        } else {
          logger.warn({ requestId: window.jobId }, "The site has no usable email; its reply reminder is not queued");
        }
        tx.set(windowRef, { state: "reminded", remindedAtIso: atIso, replyByIso: null }, { merge: true });
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to);
      });
      if (sent !== "not_shown") decided += 1;
      if (sent === true) queued += 1;
    } catch (error) {
      logger.warn({ error, requestId: window.jobId }, "Could not remind the site about a company's question");
    }
  }
  if (docs.length < PAGE_SIZE) break;
  after = docs[docs.length - 1];
  }
  return queued;
}

/**
 * Whether the site's page shows this company's question: its words through the deterministic pass with the company's
 * held identity, and the model pass over them succeeded (`companyWordsForSite`). Reads only, inside the transaction.
 */
async function questionShownToSite(tx: FirebaseFirestore.Transaction, jobId: string, companyId: string,
  reply: FirebaseFirestore.DocumentData, questionText: string): Promise<boolean> {
  const [{ knownCompanyIdentity, siteReasonOf }, { FREE_TEXT_SCREENING_COLLECTION, needsScreening, screeningKey }, { ROBOT_TEAM_ACCESS_COLLECTION }] =
    await Promise.all([import("./jobCompanies"), import("./freeTextScreening"), import("./robotTeamEarlyAccess")]);
  const company = (await tx.get(db!.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  const input = siteReasonOf({ ...reply, inputs: questionText }, knownCompanyIdentity(company, reply));
  if (!input) return false;
  if (!needsScreening(input)) return true;
  const row = (await tx.get(db!.collection("inboundRequests").doc(jobId).collection(FREE_TEXT_SCREENING_COLLECTION)
    .doc(screeningKey("company", input)))).data();
  return row?.status === "done";
}

/** How long the site's question email waits for its page to show the question before it is cancelled (G-03). */
export const SITE_QUESTION_WAIT_MAX_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * At dispatch: whether the site's "A deployment company needs more details … Read their question and answer it on your job
 * page" must wait (finding G-03, owner 2026-11-29; G-8 is the other direction): its company's current question is one the
 * site's page does not show yet, as the name check over it has not succeeded (`questionShownToSite`). The row is then
 * checked again later, neither sent nor cancelled, and the check is started again in the background (budgeted, with its
 * own back-off). A described job whose name check is off reads the question through the deterministic passes alone, so
 * it never waits. Any other row, or a question no longer current, is not this check's (`companyNoticeStillTrue` decides).
 */
export async function siteQuestionNoticeWaits(entry: Pick<OutboxEntry, "kind" | "requestId" | "idempotencyKey">,
  tx: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== "company_answered" || !db || !entry.requestId) return false;
  const prefix = `${entry.requestId}:company_answered:`;
  if (!entry.idempotencyKey.startsWith(prefix)) return false;
  const alias = /^([A-Z]{1,3})-needs_something$/.exec(entry.idempotencyKey.slice(prefix.length))?.[1];
  if (!alias) return false;
  const jobRef = db.collection("inboundRequests").doc(entry.requestId);
  const record = (await tx.get(jobRef)).data();
  const [{ storedAliases, screenCompanyWordsInBackground }, { describedJobModelScreening, describedJobShares }, { ROBOT_TEAM_ACCESS_COLLECTION }] =
    await Promise.all([import("./jobCompanies"), import("./describedJob"), import("./robotTeamEarlyAccess")]);
  if (!record || (describedJobShares(record) && !describedJobModelScreening())) return false;
  const companyId = Object.entries(storedAliases(record)).find(([, letter]) => letter === alias)?.[0];
  if (!companyId) return false;
  const reply = (await tx.get(jobRef.collection(RESPONSES).doc(companyId))).data();
  const question = questionOnReply(reply);
  if (!reply || reply.state !== "needs_something" || !question) return false;
  if (await questionShownToSite(tx, entry.requestId, companyId, reply, question.text)) return false;
  const company = (await tx.get(db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  // Started again in the background: one pass at a time per text, each within its budget and back-off.
  try { screenCompanyWordsInBackground(entry.requestId, companyId, reply, company, reply); } catch { /* the next turn tries again */ }
  return true;
}

/**
 * At dispatch: a reply reminder is still true only while the job is shown to companies and the company's question it
 * names is still current and unanswered. Every other kind is not this check's to decide.
 */
export async function replyReminderIsCurrent(entry: Pick<OutboxEntry, "kind" | "requestId" | "idempotencyKey">,
  tx: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== SITE_REPLY_REMINDER_KIND) return true;
  if (!db || !entry.requestId) return false;
  const prefix = `${entry.requestId}:${SITE_REPLY_REMINDER_KIND}:`;
  if (!entry.idempotencyKey.startsWith(prefix)) return false;
  const questionId = entry.idempotencyKey.slice(prefix.length);
  const { record, access } = await loadCompanyJobAccess(entry.requestId, undefined, tx);
  if (!record || !access.listed) return false;
  const replies = await tx.get(db.collection("inboundRequests").doc(entry.requestId).collection(RESPONSES)
    .where("questionId", "==", questionId).limit(1));
  const reply = replies.docs[0]?.data();
  const question = questionOnReply(reply);
  return question?.id === questionId && !clarificationOnReply(reply, questionId)
    && Boolean(replies.docs[0]) && await companyMayStillAsk(tx, record, replies.docs[0].id);
}

/** The company that asked may still act on the job (`companyMayActOnJob`): approved, a deployment company, current Terms. */
async function companyMayStillAsk(tx: FirebaseFirestore.Transaction, record: Record<string, any> | null | undefined,
  companyId: string): Promise<boolean> {
  const [{ companyMayActOnJob }, { ROBOT_TEAM_ACCESS_COLLECTION }] = await Promise.all([import("./companyTerms"), import("./robotTeamEarlyAccess")]);
  const company = (await tx.get(db!.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  return companyMayActOnJob(record, companyId, company as never);
}
