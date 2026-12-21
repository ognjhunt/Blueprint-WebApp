/**
 * "The site saw your application" (owner, 2026-12-07; as LinkedIn's "Application viewed"): the company is told, once per
 * application, that the site opened its own job page after the application was recorded and before any introduction with
 * that company. An application is an answer the site can accept (`answerConsentsToIntroduction`: Apply, and "Send my offer",
 * which records one). Not for Not a fit or Need more details. It identifies nothing of the site: a date and the job's link.
 *
 * - Marked: the answer's transaction (`companyAnswer.ts`) sets the job's `application_unseen = { sinceIso }` when an answer
 *   becomes an application that was not seen yet. The site's own page read (`GET /api/site-task-brief/:token/status`, owner
 *   link, as `recordSiteOfferNoticeSeen`) finds the marker on the job it already loaded, so a read with nothing to record
 *   costs nothing more.
 * - Recorded (`recordSiteSawApplications`), one transaction: for each application with no `siteSeenAtIso` and no standing
 *   introduction, `siteSeenAtIso` is written once on that company's response (kept when the answer changes, `companyAnswer.ts`),
 *   its one email is queued (`company_application_seen:{jobId}:{companyId}`, so it can exist once) and the marker is cleared.
 *   While the job is not listed, nothing is recorded and the marker stays.
 *   Nothing is written for a job that is withdrawn, whose consent is revoked, or an internal test job, or in a preview.
 * - The email goes to the company's own address unless it is suppressed (`requestEmailRecipient`), and the outbox checks
 *   again at dispatch (`siteSawApplicationIsCurrent`): the job is still listed and not withdrawn, the answer still an
 *   application, no introduction yet, the address still the company's.
 * - The company's job page says it under its response; its overview marks the job "Seen".
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { INTRODUCIBLE_RESPONSE_STATES } from "../../client/src/lib/companyResponses";

export const SITE_SAW_APPLICATION_KIND = "company_application_seen" as const;
export const siteSawApplicationKey = (jobId: string, companyId: string) => `${SITE_SAW_APPLICATION_KIND}:${jobId}:${companyId}`;
/** On the company's response: when the site first opened its page after the application. */
export const SITE_SEEN_FIELD = "siteSeenAtIso";
/** On the job: an application was recorded that the site has not seen yet. */
export const APPLICATION_UNSEEN_FIELD = "application_unseen";
const JOBS = "inboundRequests";
const RESPONSES = "robotTeamInterest";
const COMPANY_ID = /^[a-f0-9]{64}$/;
/** Far above the companies one job is ever sent to; one bounded read. */
const READ_LIMIT = 1000;
type Tx = FirebaseFirestore.Transaction;
type Data = Record<string, any>;

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";
const instant = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;

/** The email's words: the job's one title for companies when there is one, no word of the site, and the company's link. */
export function siteSawApplicationEmail(params: { jobUrl: string; title?: string | null }): { subject: string; body: string } {
  const title = params.title?.trim();
  return { subject: title ? `The site saw your application: ${title}` : "The site saw your application",
    body: `The site opened its job page and saw your application.\n\nOpen the job:\n${params.jobUrl}` };
}

/** The answer is an application the site has seen, as the company's page and overview say it (never for another answer). */
export function siteSeenAtOf(answer: Data | null | undefined): string | null {
  return answer && INTRODUCIBLE_RESPONSE_STATES.includes(answer.state) ? instant(answer[SITE_SEEN_FIELD]) : null;
}

/** What the answer's transaction writes on the job when a new application waits to be seen; null when it need not. */
export function applicationUnseenWrite(prior: Data | undefined, state: string, atIso: string): { [APPLICATION_UNSEEN_FIELD]: { sinceIso: string } } | null {
  if (!INTRODUCIBLE_RESPONSE_STATES.includes(state as never) || INTRODUCIBLE_RESPONSE_STATES.includes(prior?.state)
    || instant(prior?.[SITE_SEEN_FIELD])) return null;
  return { [APPLICATION_UNSEEN_FIELD]: { sinceIso: atIso } };
}

/**
 * The recording under way for each job in this process. The site's page makes several status reads at once when it loads;
 * each found the marker and ran its own transaction on the same job, and the copies held the job document against each
 * other and against Accept. A read that comes while one is under way shares its result. An application recorded during
 * it sets the marker again, and the page's next status read records it.
 */
const recordingByJob = new Map<string, Promise<number>>();

/**
 * The site's own job page read: when an application was recorded that it has not seen, records that it saw each one now
 * (see the top). `record` is the job as the read loaded it. Best effort: never throws. Returns how many companies were told.
 */
export async function recordSiteSawApplications(jobId: string, record: Data | null | undefined, now: () => Date = () => new Date()):
  Promise<number> {
  if (!db || isPullRequestPreview() || !record?.[APPLICATION_UNSEEN_FIELD]) return 0;
  const underWay = recordingByJob.get(jobId);
  if (underWay) return underWay;
  const recording = recordOnce(db, jobId, record, now);
  recordingByJob.set(jobId, recording);
  try { return await recording; } finally { recordingByJob.delete(jobId); }
}

async function recordOnce(store: NonNullable<typeof db>, jobId: string, record: Data, now: () => Date): Promise<number> {
  try {
    const [{ isInternalTestJob }, { projectWebsiteCaptureRights }, { loadCompanyJobAccess }, { companyMayActOnJob },
      { ROBOT_TEAM_ACCESS_COLLECTION }, { requestEmailRecipient }, { introductionOutcomeOf }, { answerConsentsToIntroduction },
      { companyJobTitleFor }, { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION }, { jobEmailUrl }, { companyJobUrl },
      { CUSTOMER_JOB_EMAIL_IDENTITY }] = await Promise.all([
      import("./internalTestJob"), import("./websiteCaptureRights"), import("./teamJobAccess"), import("./companyTerms"),
      import("./robotTeamEarlyAccess"), import("./pilotOffers"), import("./pilotOffers"), import("./jobCompanies"),
      import("./companyJobTitle"), import("./captureOutbox"), import("./jobAutoSend"), import("./jobCompanies"), import("./emailLayout")]);
    if (isInternalTestJob(record) || record.capture_withdrawal || projectWebsiteCaptureRights(record).consent_revoked) return 0;
    const title = await companyJobTitleFor(jobId);
    const atIso = now().toISOString();
    const jobRef = store.collection(JOBS).doc(jobId);
    return await store.runTransaction(async tx => {
      const job = (await tx.get(jobRef)).data();
      if (!job?.[APPLICATION_UNSEEN_FIELD]) return 0;
      const { access } = await loadCompanyJobAccess(jobId, job, tx);
      // Not listed just now (a hold): nothing is recorded, so the mark stays for the read after it is listed again.
      if (!access.listed) return 0;
      const answers = (await tx.get(jobRef.collection(RESPONSES).limit(READ_LIMIT))).docs;
      const plans: Array<{ companyId: string; email: { to: string; company: Data } | null }> = [];
      for (const doc of answers) {
        const answer = doc.data() as Data;
        if (!COMPANY_ID.test(doc.id) || !answerConsentsToIntroduction(answer) || instant(answer[SITE_SEEN_FIELD])) continue;
        // After an introduction the company has the site's details: it was not "seen" before one.
        if (introductionOutcomeOf((await tx.get(jobRef.collection("introductions").doc(doc.id))).data()).kind === "stands") continue;
        const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(doc.id))).data();
        const to = companyMayActOnJob(job, doc.id, company as never) ? await requestEmailRecipient(tx, doc.id, company) : null;
        const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(siteSawApplicationKey(jobId, doc.id));
        plans.push({ companyId: doc.id, email: to && company && !(await tx.get(outboxRef)).exists ? { to, company } : null });
      }
      // Every read is above; the writes follow.
      for (const plan of plans) {
        tx.set(jobRef.collection(RESPONSES).doc(plan.companyId), { [SITE_SEEN_FIELD]: atIso }, { merge: true });
        if (!plan.email) continue;
        const message = siteSawApplicationEmail({ title, jobUrl: jobEmailUrl(companyJobUrl(jobId), jobId, { id: plan.companyId,
          email: plan.email.to, revision: typeof plan.email.company.decidedAtIso === "string" ? plan.email.company.decidedAtIso : null }) });
        tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(siteSawApplicationKey(jobId, plan.companyId)),
          buildOutboxEntry({ idempotencyKey: siteSawApplicationKey(jobId, plan.companyId), requestId: jobId, kind: SITE_SAW_APPLICATION_KIND,
            to: plan.email.to, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
      }
      tx.update(jobRef, { [APPLICATION_UNSEEN_FIELD]: admin.firestore.FieldValue.delete() });
      return plans.filter(plan => plan.email).length;
    });
  } catch (error) {
    logger.warn({ error, requestId: jobId }, "Could not record that the site saw its applications");
    return 0;
  }
}

/**
 * The outbox's check before it sends one (every other kind passes): the row's id names this job and a company whose
 * answer is still an application the site saw, no introduction stands, the job is still listed and not withdrawn, and the
 * address is still the company's own and not suppressed. Reads only.
 */
export async function siteSawApplicationIsCurrent(entry: { kind: string; requestId: string; to: string; idempotencyKey?: string }, tx: Tx):
  Promise<boolean> {
  if (entry.kind !== SITE_SAW_APPLICATION_KIND) return true;
  const prefix = `${SITE_SAW_APPLICATION_KIND}:${entry.requestId}:`;
  const companyId = entry.idempotencyKey?.startsWith(prefix) ? entry.idempotencyKey.slice(prefix.length) : "";
  if (!db || !COMPANY_ID.test(companyId)) return false;
  const store = db;
  const [{ isInternalTestJob }, { projectWebsiteCaptureRights }, { loadCompanyJobAccess }, { companyMayActOnJob },
    { ROBOT_TEAM_ACCESS_COLLECTION }, { requestEmailRecipient, introductionOutcomeOf }, { answerConsentsToIntroduction }] = await Promise.all([
    import("./internalTestJob"), import("./websiteCaptureRights"), import("./teamJobAccess"), import("./companyTerms"),
    import("./robotTeamEarlyAccess"), import("./pilotOffers"), import("./jobCompanies")]);
  const jobRef = store.collection(JOBS).doc(entry.requestId);
  const job = (await tx.get(jobRef)).data();
  if (!job || isInternalTestJob(job) || job.capture_withdrawal || projectWebsiteCaptureRights(job).consent_revoked) return false;
  const { access } = await loadCompanyJobAccess(entry.requestId, job, tx);
  const answer = (await tx.get(jobRef.collection(RESPONSES).doc(companyId))).data();
  const standing = introductionOutcomeOf((await tx.get(jobRef.collection("introductions").doc(companyId))).data()).kind === "stands";
  const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  const recipient = await requestEmailRecipient(tx, companyId, company);
  return access.listed && !standing && answerConsentsToIntroduction(answer) && instant(answer?.[SITE_SEEN_FIELD]) !== null
    && companyMayActOnJob(job, companyId, company as never) && recipient !== null && recipient === String(entry.to ?? "").trim().toLowerCase();
}
