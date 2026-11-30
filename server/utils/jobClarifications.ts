import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { COMPANY_RESPONSE_STATEMENT_VERSIONS, COMPANY_QUESTION_LIMIT, SITE_CLARIFICATION_LIMIT,
  isCompanyResponseState } from "../../client/src/lib/companyResponses";
import { REMOVED, asWritten, removeIdentifyingDetails } from "../../client/src/lib/contactRedaction";
import { type OutboxEntry } from "./captureOutbox";
import { companyMayActOnJob, companyMaySeeJobs } from "./companyTerms";
import { internalTestPairAccessOptions, isInternalTestCompanyRow } from "./internalTestCompany";
import { isInternalTestJob } from "./internalTestJob";
import { companyJobUrl, COMPANY_RESPONSES_COLLECTION, siteReasonOf, knownCompanyIdentity, storedAliases } from "./jobCompanies";
import { knownSiteIdentity } from "./siteIdentity";
import type { KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { accessRecordId, ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";
import { logger } from "../logger";

type Data = FirebaseFirestore.DocumentData;
type ClarificationNotice = Pick<OutboxEntry, "kind" | "to" | "requestId" | "idempotencyKey">;

export function questionOnReply(reply: Data | undefined): { id: string; text: string } | null {
  if (reply?.recordedBy !== "company" || !COMPANY_RESPONSE_STATEMENT_VERSIONS.includes(String(reply.statementVersion))
    || !isCompanyResponseState(reply.state) || reply.state === "declined") return null;
  const value = reply.state === "needs_something" ? reply.inputs : reply.details?.question;
  const text = typeof value === "string" ? value.trim().slice(0, reply.state === "needs_something" ? 2000 : COMPANY_QUESTION_LIMIT) : "";
  if (!text) return null;
  if (typeof reply.updatedAtIso !== "string") return null;
  const id = typeof reply.questionId === "string" && /^[a-f0-9]{64}$/.test(reply.questionId)
    ? reply.questionId : createHash("sha256").update(`legacy-question:${reply.updatedAtIso}`).digest("hex");
  return { id, text };
}

export function clarificationOnReply(reply: Data | undefined, questionId: string): string | undefined {
  const saved = reply?.siteClarification;
  return saved?.questionId === questionId && typeof saved.text === "string" ? saved.text : undefined;
}

/** The company's email when the site answers its question: the answer stays on the job page. */
export const CLARIFICATION_SUBJECT = "The site answered your question";
export const clarificationEmailBody = (jobUrl: string) => `Read it on the job page.\n\nOpen the job:\n${jobUrl}`;

/**
 * The email's link (G-6, owner, 2026-11-30): the job's page with this company's one-use sign-in link for it, minted as the
 * new-job email mints it (`jobEmailUrl`: bound to the company's approved record and its decision, and to this job).
 */
const clarificationJobUrl = (mint: typeof import("./jobAutoSend").jobEmailUrl, jobId: string, companyId: string, email: string,
  company: Data | undefined) => mint(companyJobUrl(jobId), jobId, { id: companyId, email,
  revision: typeof company?.decidedAtIso === "string" ? company.decidedAtIso : null });

const noticeKey = (jobId: string, companyId: string, questionId: string) =>
  `job_clarification:${jobId}:${companyId}:${questionId}`;

/**
 * The site's reply to a company's question, saved once (2026-11-24: then screened). The reply is stored after the
 * deterministic pass with the site's identity; the company reads it only once the model pass over that stored text has
 * succeeded (`siteReplyForCompany`). The pass runs right after the save, waiting at most `SCREENING_WAIT_MS`, so the
 * site is answered with its reply exactly as the company reads it, or `null` while the pass has not finished (the next
 * read of either page starts it again).
 */
export async function answerCompanyQuestion(input: { jobId: string; alias: string; questionId: string; answer: string }) {
  if (!db) throw new Error("firestore_unavailable");
  const store = db;
  let known: KnownSiteIdentity | null = null;
  const saved = await store.runTransaction(async tx => {
    // An internal test job is read for Blueprint's internal test company when that is the company asked about
    // (`internalTestCompany.ts`); every other job and company exactly as before.
    const stored = (await tx.get(store.collection("inboundRequests").doc(input.jobId))).data() ?? null;
    const asked = stored ? Object.entries(storedAliases(stored)).find(([, letter]) => letter === input.alias)?.[0] : undefined;
    const pairOptions = asked && isInternalTestJob(stored) ? internalTestPairAccessOptions(stored, asked,
      (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(asked))).data()) : undefined;
    const { record, access } = await loadCompanyJobAccess(input.jobId, stored, tx, pairOptions);
    if (!record || !access.listed) return { status: "closed" } as const;
    const companyId = Object.entries(storedAliases(record)).find(([, letter]) => letter === input.alias)?.[0];
    if (!companyId) return { status: "changed" } as const;
    const replyRef = store.collection("inboundRequests").doc(input.jobId).collection(COMPANY_RESPONSES_COLLECTION).doc(companyId);
    const [replySnap, companySnap] = await Promise.all([
      tx.get(replyRef), tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId)),
    ]);
    const reply = replySnap.data(), company = companySnap.data();
    const question = questionOnReply(reply);
    if (!companyMayActOnJob(record, companyId, company) || !question || question.id !== input.questionId
      || !siteReasonOf({ ...reply, inputs: question.text }, knownCompanyIdentity(company, reply)))
      return { status: "changed" } as const;
    known = await knownSiteIdentity(record);
    const existing = clarificationOnReply(reply, question.id);
    if (existing) return { status: "saved", answer: existing, companyId, described: "described" in access && access.described === true } as const;
    // A name the record does not hold is the model pass's to judge before the company reads it (owner, 2026-11-27).
    const sanitized = asWritten(input.answer, removeIdentifyingDetails(input.answer, known))
      .trim().slice(0, SITE_CLARIFICATION_LIMIT);
    if (sanitized.split(REMOVED).join("").replace(/\bthe site\b/gi, "").replace(/[^\p{L}\p{N}]+/gu, "").length < 2)
      // A reply that was only contact details ("612 345 678") is said so: the company would read nothing of it.
      return { status: sanitized.includes(REMOVED) ? "only_contact_details" : "needs_detail" } as const;
    // The company's email is queued once it can read the reply (G-8, `queueClarificationNotice`), not here.
    tx.update(replyRef, { siteClarification: { questionId: question.id, text: sanitized, answeredAtIso: new Date().toISOString() } });
    return { status: "saved", answer: sanitized, companyId, described: "described" in access && access.described === true } as const;
  });
  if (saved.status !== "saved") return saved;
  // With the name check off, a described job spends nothing: the reply is read as its company reads it, with no model pass,
  // With it on (`describedJobModelScreening`, the default): as a video job's reply below.
  const { describedJobModelScreening, describedJobWordsForCompany } = await import("./describedJob");
  if (saved.described && !describedJobModelScreening()) {
    const answer = describedJobWordsForCompany(saved.answer, known) || null;
    if (answer !== null) await queueClarificationNotice(input.jobId, saved.companyId);
    return { status: "saved", answer } as const;
  }
  const { screenText, screeningsFrom, screeningKey, siteReplyForCompany, SCREENING_WAIT_MS } = await import("./freeTextScreening");
  // The pass, then the company's email once the company can read the reply (G-8): before the site is answered when the
  // pass ends within the wait, else when it ends. A pass that fails queues nothing; the next read of either page that
  // finds the reply readable queues it (`queueClarificationNotice`).
  const pass = screenText(input.jobId, "site", saved.answer).then(async screened => {
    const shown = screened === null ? null
      : siteReplyForCompany(saved.answer, known, screeningsFrom(new Map([[screeningKey("site", saved.answer), screened]])));
    if (shown !== null) await queueClarificationNotice(input.jobId, saved.companyId);
    return shown;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), SCREENING_WAIT_MS); });
  const shown = await Promise.race([pass, late]).finally(() => clearTimeout(timer));
  return { status: "saved", answer: shown } as const;
}

/**
 * Whether the company reads the site's reply now, exactly as its page reads it (G-8, owner, 2026-11-30): through the model
 * pass over the stored text and the deterministic pass again (`siteReplyStateForCompany`), or, on a described job with the
 * name check off, the deterministic passes alone (`describedJobWordsForCompany`). Reads only, inside the transaction: the
 * stored result of the pass for this exact text, as the reply reminder reads the company's question (`questionShownToSite`).
 */
async function replyReadableByCompany(tx: FirebaseFirestore.Transaction, jobId: string, record: Data | null | undefined,
  described: boolean, stored: string): Promise<boolean> {
  if (!record) return false;
  const [{ describedJobModelScreening, describedJobWordsForCompany }, screening] = await Promise.all([import("./describedJob"),
    import("./freeTextScreening")]);
  const key = screening.screeningKey("site", stored);
  const row = screening.needsScreening(stored) ? (await tx.get(db!.collection("inboundRequests").doc(jobId)
    .collection(screening.FREE_TEXT_SCREENING_COLLECTION).doc(key))).data() : undefined;
  const known = await knownSiteIdentity(record).catch(() => null);
  if (described && !describedJobModelScreening()) return Boolean(describedJobWordsForCompany(stored, known));
  const results = new Map<string, string>(row?.status === "done" && typeof row.text === "string" ? [[key, String(row.text)]] : []);
  return screening.siteReplyStateForCompany(stored, known, screening.screeningsFrom(results)).state === "shown";
}

/**
 * Whether the company's "The site answered your question" stands now, for `email`: not suppressed, the job listed for it,
 * the company may see jobs under that address, its question answered, and that answer readable by it. Reads only. The
 * question it answers, or null.
 */
async function clarificationNoticeStands(tx: FirebaseFirestore.Transaction, jobId: string, companyId: string, email: string):
  Promise<{ questionId: string; company: Data | undefined } | null> {
  const store = db!;
  const [company, replySnap, suppression] = await Promise.all([
    tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId)),
    tx.get(store.collection("inboundRequests").doc(jobId).collection(COMPANY_RESPONSES_COLLECTION).doc(companyId)),
    tx.get(store.collection("email_suppressions").doc(email)),
  ]);
  // Blueprint's internal test company (`internalTestCompany.ts`): its job read closes every real job to it.
  const internalTestCompany = isInternalTestCompanyRow(companyId, company.data());
  const { record, access } = await loadCompanyJobAccess(jobId, undefined, tx, internalTestCompany ? { internalTestCompany } : undefined);
  const reply = replySnap.data(), question = questionOnReply(reply);
  const stored = question ? clarificationOnReply(reply, question.id) : undefined;
  const blocked = suppression.data();
  const stands = blocked?.global_suppressed !== true && !(Array.isArray(blocked?.suppressed_scopes) && blocked.suppressed_scopes.includes("all"))
    && access.listed && (internalTestCompany || companyMaySeeJobs(company.data()))
    && String(company.data()?.email ?? "").trim().toLowerCase() === email
    && !!question && stored !== undefined && !!stored
    && await replyReadableByCompany(tx, jobId, record, "described" in access && access.described === true, stored);
  return stands ? { questionId: question!.id, company: company.data() } : null;
}

/**
 * Queue the company's "The site answered your question" once it can read the answer (G-8, owner, 2026-11-30): from the
 * point the name check over the site's reply succeeds, as the reply reminder waits for the site to see the question.
 * Called when the pass started by the site's answer succeeds, and by each read of either page that finds the reply
 * readable (a failed pass is started again by those reads). Every condition its dispatch check reads, once per answered
 * question. Never throws: a later read tries again. If the check never succeeds, nothing is queued.
 */
export async function queueClarificationNotice(jobId: string, companyId: string): Promise<boolean> {
  if (!db || !/^[a-f0-9]{64}$/.test(companyId)) return false;
  const store = db;
  try {
    const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION }, { jobEmailUrl }] = await Promise.all([import("./captureOutbox"),
      import("./jobAutoSend")]);
    const companyRef = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId);
    // Queued already (the common case on a page read): one read of the reply and one of the outbox, no transaction.
    const before = questionOnReply((await store.collection("inboundRequests").doc(jobId).collection(COMPANY_RESPONSES_COLLECTION)
      .doc(companyId).get()).data());
    if (!before || (await store.collection(CAPTURE_OUTBOX_COLLECTION).doc(noticeKey(jobId, companyId, before.id)).get()).exists) return false;
    return await store.runTransaction(async tx => {
      const email = String((await tx.get(companyRef)).data()?.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || accessRecordId(email) !== companyId) return false;
      const stands = await clarificationNoticeStands(tx, jobId, companyId, email);
      if (!stands) return false;
      const key = noticeKey(jobId, companyId, stands.questionId);
      const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key);
      if ((await tx.get(outboxRef)).exists) return false;
      tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: key, requestId: jobId, kind: "job_clarification", to: email,
        subject: CLARIFICATION_SUBJECT, body: clarificationEmailBody(clarificationJobUrl(jobEmailUrl, jobId, companyId, email, stands.company)) }));
      return true;
    });
  } catch (error) {
    logger.warn({ error, requestId: jobId }, "The company's 'The site answered your question' was not queued; the next read tries again");
    return false;
  }
}

/**
 * A read of the site's page found these replies (`robotTeamInterest` rows) as it shows them; each the company can now
 * read (`shown`, as the page decided) has its email queued if it is not yet (`queueClarificationNotice`, which decides
 * again).
 */
export async function queueClarificationNoticesShown(jobId: string, replies: ReadonlyArray<{ id: string; data: Data }>,
  shown: (stored: string) => boolean): Promise<void> {
  await Promise.all(replies.map(async reply => {
    const question = questionOnReply(reply.data);
    const stored = question ? clarificationOnReply(reply.data, question.id) : undefined;
    if (stored !== undefined && shown(stored)) await queueClarificationNotice(jobId, reply.id);
  }));
}

/**
 * Recheck sharing, approval and the same answered question before a notice can leave the outbox, and that the company
 * can read the answer (G-8): a row queued before the name check over the reply succeeded never goes.
 */
export async function clarificationNoticeIsCurrent(entry: ClarificationNotice, tx: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== "job_clarification") return true;
  if (!db) return false;
  const email = entry.to.trim().toLowerCase();
  const companyId = accessRecordId(email);
  const stands = await clarificationNoticeStands(tx, entry.requestId, companyId, email);
  return !!stands && entry.idempotencyKey === noticeKey(entry.requestId, companyId, stands.questionId);
}
