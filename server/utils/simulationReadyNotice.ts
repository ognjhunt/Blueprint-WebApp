/**
 * "The simulation of the site is ready" (owner, 2026-11-25). A job is shared as soon as its sound-free video, the site's
 * sentence and its brief (or the catalog's rows, `jobBrief.ts`) exist; its simulation follows later. When the simulation
 * of a job already shared becomes ready, each company that already answered the job (`robotTeamInterest`) or opened it
 * (`companyViews`), or asked for the simulation (`simulationRequests`, owner 2026-11-28), gets ONE email saying so, ever: outbox kind `company_simulation_ready`, document id
 * `company_simulation_ready:{jobId}:{companyId}`, so a second revision, a second capture or a second pass sends nothing more.
 *
 * - Owed: `recordWebsiteCompanySimulation` marks it on the job (`company_simulation_ready_notice.owed`) in the same
 *   transaction that first stores a simulation for the job's capture. A newer revision of a stored simulation owes
 *   nothing.
 * - Queued: `queueSimulationReadyNotices`, called by the Pipeline's acceptance route at once and by the automatic-send
 *   worker's sweep for a marker a lost call left owed. One transaction reads the whole sharing rule (`loadCompanyJobAccess`:
 *   the job must be listed and its simulation stored, `evaluationAvailable`), the companies that answered or opened it,
 *   and queues a row for each that may still see jobs, has not turned job emails off and is not suppressed (the new-job
 *   email's own rules, `newJobAlerts.ts`); then it closes the marker. A job not listed when its simulation arrives owes no
 *   one: no company could have opened it, and each that opens it later sees the simulation there.
 * - Sent: the outbox re-checks the same rules at dispatch (`simulationReadyNoticeIsCurrent`), so a withdrawal, a hold or a
 *   company's approval ending after the row was queued stops it.
 * - Internal test jobs (`internalTestJob.ts`, `internalTestCompany.ts`): on a test job the only recipient is Fullshift's
 *   internal test company, at the internal test inbox; the outbox lets this kind through to that inbox only
 *   (`internalTestRowMayBeDelivered`). A real company is never sent one about a test job, nor the test company about a
 *   real job.
 *
 * Switched off (owner, 2026-12-24; `simulationOn`): neither email is queued, and a row already queued is not current,
 * so the outbox cancels it at dispatch.
 *
 * Nothing about the site: the job's title as its page leads with it (`companyJobTitle.ts`) and the job's link.
 *
 * "The simulation of the site could not be built" (owner, 2026-12-02): a company that asked for a job's simulation reads
 * on the job's page "Ready by <date> at the latest, or we'll tell you it can't be built." Once it cannot
 * (`askedSimulationNotBuilt`: the request's push stopped, or the job's stage says nothing more will be built), each company
 * that asked gets ONE email saying so: kind `company_simulation_not_built`, id `company_simulation_not_built:{jobId}:{companyId}`,
 * found by the automatic-send worker's sweep over jobs with a request on record (`sweepSimulationNotBuiltNotices`) and
 * marked done on the job (`company_simulation_not_built_notice`), under the same rules as the ready email: only while the
 * job is listed for the company and nothing is stored for it, re-checked at dispatch.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { jobTitleForDisplay } from "../../client/src/types/taskBrowse";
import { logger } from "../logger";
import { companyMaySeeJobs } from "./companyTerms";
import { isInternalTestCompanyRow } from "./internalTestCompany";
import { isInternalTestJob } from "./internalTestJob";
import { companyWantsJobEmails, suppressedForJobAlerts } from "./newJobAlerts";
import { accessRecordId, ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";
import { loadCompanyJobAccess } from "./teamJobAccess";
import { askedSimulationNotBuilt, resendSimulationRequestForCurrentVideo, SIMULATION_REQUESTS_COLLECTION,
  storedSimulationRequest } from "./simulationRequest";
import { automationBatch } from "./automationBatch";
import { simulationOn } from "../../client/src/lib/simulationRequest";

import { SIMULATION_READY_NOTICE_FIELD, type SimulationReadyNoticeMarker } from "./simulationReadyNoticeMarker";
export { owedSimulationReadyNotice, SIMULATION_READY_NOTICE_FIELD, type SimulationReadyNoticeMarker } from "./simulationReadyNoticeMarker";

export const SIMULATION_READY_NOTICE_KIND = "company_simulation_ready" as const;
export const simulationReadyNoticeKey = (jobId: string, companyId: string) => `${SIMULATION_READY_NOTICE_KIND}:${jobId}:${companyId}`;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Tx = FirebaseFirestore.Transaction;

/**
 * The company's address when it may be sent this notice about this job, else null: on an internal test job only the
 * internal test company; on any other job an approved deployment company under the current Terms (`companyMaySeeJobs`),
 * at the address its record is keyed by, that has not turned job emails off and is not suppressed. Reads inside `tx`.
 */
async function noticeRecipient(tx: Tx, job: Record<string, any>, companyId: string, company: Record<string, any> | undefined):
  Promise<{ email: string; revision: string | null } | null> {
  if (!db) return null;
  const eligible = isInternalTestJob(job) ? isInternalTestCompanyRow(companyId, company) : companyMaySeeJobs(company as never);
  if (!eligible || !company) return null;
  const email = String(company.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || accessRecordId(email) !== companyId) return null;
  const user = company.preferencesAccountUid
    ? (await tx.get(db.collection("users").doc(String(company.preferencesAccountUid)))).data()?.updatePreferences : undefined;
  if (!companyWantsJobEmails(company, user)) return null;
  if (suppressedForJobAlerts((await tx.get(db.collection("email_suppressions").doc(email))).data())) return null;
  return { email, revision: typeof company.decidedAtIso === "string" ? company.decidedAtIso : null };
}

/** The job's access as the notice reads it: for an internal test job, as the internal test company reads it. */
const accessOptions = (job: Record<string, any>) => isInternalTestJob(job) ? { internalTestCompany: true } : undefined;

export type SimulationReadyQueueResult = { queued: number; closed: boolean; reason?: string };

/**
 * Queue the owed notices of one job, once (see the header). Idempotent: without an owed marker it does nothing, and each
 * row's id is fixed by job and company.
 */
export async function queueSimulationReadyNotices(jobId: string, now: () => Date = () => new Date()): Promise<SimulationReadyQueueResult> {
  if (!simulationOn()) return { queued: 0, closed: false, reason: "simulation_switched_off" };
  if (!db) return { queued: 0, closed: false, reason: "store_unavailable" };
  const store = db;
  const jobRef = store.collection("inboundRequests").doc(jobId);
  const first = (await jobRef.get()).data();
  if (first?.[SIMULATION_READY_NOTICE_FIELD]?.owed !== true) return { queued: 0, closed: false, reason: "not_owed" };
  const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION }, { companyJobHeadline, knownSiteIdentity }, { loadScreenings },
    { jobEmailUrl }, { companyJobUrl, COMPANY_RESPONSES_COLLECTION }, { COMPANY_JOB_VIEWS_COLLECTION }, { simulationReadyEmail },
    { CUSTOMER_JOB_EMAIL_IDENTITY }] = await Promise.all([import("./captureOutbox"), import("./companyJobPage"),
    import("./freeTextScreening"), import("./jobAutoSend"), import("./jobCompanies"), import("./companyJobViews"),
    import("./robotTeamAccessEmails"), import("./emailLayout")]);
  // The job's one title for companies, as its new-job email and its page name it (`companyJobTitle.ts`); else the title
  // from the reading, its object name only once the model pass over it has succeeded.
  const named = await import("./companyJobTitle").then(({ companyJobTitleFor }) => companyJobTitleFor(jobId));
  const known = await knownSiteIdentity(first).catch(() => null);
  const screenings = await loadScreenings(jobId);
  return store.runTransaction(async (tx): Promise<SimulationReadyQueueResult> => {
    const record = (await tx.get(jobRef)).data();
    const marker = record?.[SIMULATION_READY_NOTICE_FIELD];
    if (!record || marker?.owed !== true) return { queued: 0, closed: false, reason: "not_owed" };
    const { access } = await loadCompanyJobAccess(jobId, record, tx, accessOptions(record));
    const atIso = now().toISOString();
    const close = (fields: Partial<SimulationReadyNoticeMarker>) =>
      tx.set(jobRef, { [SIMULATION_READY_NOTICE_FIELD]: { ...marker, owed: false, ...fields } }, { merge: true });
    if (!access.listed || !access.evaluationAvailable) {
      const reason = access.reason ?? "not_listed";
      close({ closedAtIso: atIso, closedReason: reason });
      return { queued: 0, closed: true, reason };
    }
    const [answers, views] = [await tx.get(jobRef.collection(COMPANY_RESPONSES_COLLECTION).limit(5000)),
      await tx.get(jobRef.collection(COMPANY_JOB_VIEWS_COLLECTION).limit(5000))];
    // …and each company that asked for the simulation (owner, 2026-11-28; `simulationRequest.ts`), read only for a job
    // whose simulation was asked for, so every other job's reads are as before. An internal test job's own request row is
    // no company's and is left out by the id rule below.
    const asked = storedSimulationRequest(record)
      ? (await tx.get(jobRef.collection(SIMULATION_REQUESTS_COLLECTION).limit(5000))).docs : [];
    const companyIds = [...new Set([...answers.docs, ...views.docs, ...asked].map(doc => doc.id))].filter(id => /^[a-f0-9]{64}$/.test(id)).sort();
    const planned: Array<{ ref: FirebaseFirestore.DocumentReference; companyId: string; email: string; revision: string | null }> = [];
    for (const companyId of companyIds) {
      const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
      const recipient = await noticeRecipient(tx, record, companyId, company);
      if (!recipient) continue;
      const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(simulationReadyNoticeKey(jobId, companyId));
      if ((await tx.get(ref)).exists) continue;
      planned.push({ ref, companyId, ...recipient });
    }
    const title = named ?? companyJobHeadline(record, access.details.taskFamily, jobTitleForDisplay(access.details.title), known, screenings);
    for (const row of planned) {
      const message = simulationReadyEmail({ to: row.email, title,
        jobUrl: jobEmailUrl(companyJobUrl(jobId), jobId, { id: row.companyId, email: row.email, revision: row.revision }) });
      tx.create(row.ref, buildOutboxEntry({ idempotencyKey: row.ref.id, requestId: jobId, kind: SIMULATION_READY_NOTICE_KIND,
        to: row.email, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
    }
    close({ queuedAtIso: atIso, queued: planned.length });
    return { queued: planned.length, closed: true };
  });
}

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

/** Best effort, for the acceptance route the moment a simulation is stored: never throws; the sweep catches a lost call. */
export async function queueSimulationReadyNoticesSoon(jobId: string): Promise<SimulationReadyQueueResult | null> {
  // A pull request preview shares the production store and must never send anything.
  if (!simulationOn() || isPullRequestPreview()) return null;
  try { return await queueSimulationReadyNotices(jobId); }
  catch (error) {
    logger.warn({ error, requestId: jobId }, "The simulation-ready notices were not queued; the sweep will try again");
    return null;
  }
}

/** One sweep pass over jobs whose notice is still owed (a single-field equality query, no extra index). */
export async function sweepSimulationReadyNotices(limit = 50): Promise<{ examined: number; queued: number }> {
  const summary = { examined: 0, queued: 0 };
  if (!simulationOn() || !db || isPullRequestPreview()) return summary;
  const owed = await db.collection("inboundRequests").where(`${SIMULATION_READY_NOTICE_FIELD}.owed`, "==", true).limit(limit).get();
  for (const doc of owed.docs) {
    summary.examined += 1;
    const result = await queueSimulationReadyNoticesSoon(doc.id);
    summary.queued += result?.queued ?? 0;
  }
  return summary;
}

/** The company a row's id names, for the job it was queued for, or null. */
export function parseSimulationReadyNoticeKey(jobId: string, key: string | undefined): string | null {
  const prefix = `${SIMULATION_READY_NOTICE_KIND}:${jobId}:`;
  const companyId = key?.startsWith(prefix) ? key.slice(prefix.length) : "";
  return /^[a-f0-9]{64}$/.test(companyId) ? companyId : null;
}

/**
 * The outbox's check before it sends one (every other kind passes): the row's id names this job and the company its
 * address is keyed by; that company may still be sent it (`noticeRecipient`); and the job is still listed for it with
 * its simulation stored. Reads only.
 */
export async function simulationReadyNoticeIsCurrent(entry: { kind: string; requestId: string; to: string; idempotencyKey?: string },
  tx: Tx): Promise<boolean> {
  if (!simulationOn() && (entry.kind === SIMULATION_READY_NOTICE_KIND || entry.kind === SIMULATION_NOT_BUILT_NOTICE_KIND)) return false;
  if (entry.kind === SIMULATION_NOT_BUILT_NOTICE_KIND) return simulationNotBuiltNoticeIsCurrent(entry, tx);
  if (entry.kind !== SIMULATION_READY_NOTICE_KIND) return true;
  const companyId = parseSimulationReadyNoticeKey(entry.requestId, entry.idempotencyKey);
  if (!companyId || !db) return false;
  const job = (await tx.get(db.collection("inboundRequests").doc(entry.requestId))).data();
  if (!job) return false;
  const company = (await tx.get(db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  const recipient = await noticeRecipient(tx, job, companyId, company);
  if (!recipient || recipient.email !== String(entry.to ?? "").trim().toLowerCase()) return false;
  const { access } = await loadCompanyJobAccess(entry.requestId, job, tx, accessOptions(job));
  return access.listed && access.evaluationAvailable;
}

/* ----------------------------------------------------------------- the simulation could not be built (owner, 2026-12-02) */

export const SIMULATION_NOT_BUILT_NOTICE_KIND = "company_simulation_not_built" as const;
/** On the job, once: when the notices were queued (or why none could be), so the sweep passes it by. */
export const SIMULATION_NOT_BUILT_NOTICE_FIELD = "company_simulation_not_built_notice";
export const simulationNotBuiltNoticeKey = (jobId: string, companyId: string) => `${SIMULATION_NOT_BUILT_NOTICE_KIND}:${jobId}:${companyId}`;
const NOT_BUILT_CURSOR = "simulation_not_built_notice_sweep";

/**
 * Queue one job's "could not be built" notices, once (see the header): to each company that asked for its simulation and
 * may still be sent job emails, only while the job is listed for it and no simulation is stored. Idempotent: the job's
 * marker, and each row's id fixed by job and company. A job whose simulation can still be built owes nothing yet.
 */
export async function queueSimulationNotBuiltNotices(jobId: string, now: () => Date = () => new Date()): Promise<SimulationReadyQueueResult> {
  if (!simulationOn()) return { queued: 0, closed: false, reason: "simulation_switched_off" };
  if (!db) return { queued: 0, closed: false, reason: "store_unavailable" };
  const store = db;
  const jobRef = store.collection("inboundRequests").doc(jobId);
  const first = (await jobRef.get()).data();
  if (!first || first[SIMULATION_NOT_BUILT_NOTICE_FIELD] || !storedSimulationRequest(first)) return { queued: 0, closed: false, reason: "not_owed" };
  const { libraryJobStage } = await import("./taskBrowse");
  const stage = await libraryJobStage(jobId, first);
  if (!askedSimulationNotBuilt(first, jobId, stage, now().getTime() / 1000)) return { queued: 0, closed: false, reason: "not_owed" };
  const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION }, { jobEmailUrl }, { companyJobUrl }, { simulationNotBuiltEmail },
    { CUSTOMER_JOB_EMAIL_IDENTITY }, { companyJobTitleFor }] = await Promise.all([import("./captureOutbox"), import("./jobAutoSend"),
    import("./jobCompanies"), import("./robotTeamAccessEmails"), import("./emailLayout"), import("./companyJobTitle")]);
  const title = await companyJobTitleFor(jobId);
  return store.runTransaction(async (tx): Promise<SimulationReadyQueueResult> => {
    const record = (await tx.get(jobRef)).data();
    if (!record || record[SIMULATION_NOT_BUILT_NOTICE_FIELD] || !askedSimulationNotBuilt(record, jobId, stage, now().getTime() / 1000))
      return { queued: 0, closed: false, reason: "not_owed" };
    const { access } = await loadCompanyJobAccess(jobId, record, tx, accessOptions(record));
    const atIso = now().toISOString();
    const close = (fields: Record<string, unknown>) => tx.set(jobRef, { [SIMULATION_NOT_BUILT_NOTICE_FIELD]: { atIso, ...fields } }, { merge: true });
    // A job no company can see now is told to no one; one whose simulation is stored was built after all.
    if (!access.listed || access.evaluationAvailable) {
      const reason = access.evaluationAvailable ? "simulation_stored" : access.reason ?? "not_listed";
      close({ queued: 0, closedReason: reason });
      return { queued: 0, closed: true, reason };
    }
    const asked = (await tx.get(jobRef.collection(SIMULATION_REQUESTS_COLLECTION).limit(5000))).docs
      .map(doc => doc.id).filter(id => /^[a-f0-9]{64}$/.test(id)).sort();
    const planned: Array<{ ref: FirebaseFirestore.DocumentReference; companyId: string; email: string; revision: string | null }> = [];
    for (const companyId of asked) {
      const company = (await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
      const recipient = await noticeRecipient(tx, record, companyId, company);
      if (!recipient) continue;
      const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(simulationNotBuiltNoticeKey(jobId, companyId));
      if ((await tx.get(ref)).exists) continue;
      planned.push({ ref, companyId, ...recipient });
    }
    for (const row of planned) {
      const message = simulationNotBuiltEmail({ to: row.email, title: title ?? (access.details ? jobTitleForDisplay(access.details.title) : null),
        jobUrl: jobEmailUrl(companyJobUrl(jobId), jobId, { id: row.companyId, email: row.email, revision: row.revision }) });
      tx.create(row.ref, buildOutboxEntry({ idempotencyKey: row.ref.id, requestId: jobId, kind: SIMULATION_NOT_BUILT_NOTICE_KIND,
        to: row.email, subject: message.subject, body: message.body, replyTo: CUSTOMER_JOB_EMAIL_IDENTITY.replyTo }));
    }
    close({ queued: planned.length });
    return { queued: planned.length, closed: true };
  });
}

/**
 * One sweep pass over a few jobs with a simulation request on record (a single-field equality query, a rotating cursor),
 * passing by each already told, and sending again a request whose job changed video (`simulationRequest.ts`). Best effort
 * per job: a failure is tried again on a later pass.
 */
export async function sweepSimulationNotBuiltNotices(limit = 25): Promise<{ examined: number; queued: number }> {
  const summary = { examined: 0, queued: 0 };
  if (!simulationOn() || !db || isPullRequestPreview()) return summary;
  const query = db.collection("inboundRequests").where("simulation_request.schema_version", "==", "simulation_request.v1");
  const rows = await automationBatch(db, query, NOT_BUILT_CURSOR, limit);
  for (const doc of rows.docs) {
    if (doc.data()?.[SIMULATION_NOT_BUILT_NOTICE_FIELD]) continue;
    summary.examined += 1;
    try {
      // A request left behind by a new video is sent again before anything is said about it.
      if (await resendSimulationRequestForCurrentVideo(doc.id, doc.data() ?? {})) continue;
      summary.queued += (await queueSimulationNotBuiltNotices(doc.id)).queued;
    }
    catch (error) { logger.warn({ error, requestId: doc.id }, "The simulation-not-built notices were not queued; the sweep will try again"); }
  }
  return summary;
}

/**
 * The outbox's check before it sends one: the row's id names this job and the company its address is keyed by; that
 * company may still be sent it; the job is still listed for it, with no simulation stored, and still cannot be built
 * (its request on record). Reads only.
 */
async function simulationNotBuiltNoticeIsCurrent(entry: { kind: string; requestId: string; to: string; idempotencyKey?: string },
  tx: Tx): Promise<boolean> {
  const prefix = `${SIMULATION_NOT_BUILT_NOTICE_KIND}:${entry.requestId}:`;
  const companyId = entry.idempotencyKey?.startsWith(prefix) ? entry.idempotencyKey.slice(prefix.length) : "";
  if (!/^[a-f0-9]{64}$/.test(companyId) || !db) return false;
  const job = (await tx.get(db.collection("inboundRequests").doc(entry.requestId))).data();
  if (!job || !storedSimulationRequest(job)) return false;
  const company = (await tx.get(db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data();
  const recipient = await noticeRecipient(tx, job, companyId, company);
  if (!recipient || recipient.email !== String(entry.to ?? "").trim().toLowerCase()) return false;
  const { access } = await loadCompanyJobAccess(entry.requestId, job, tx, accessOptions(job));
  return access.listed && !access.evaluationAvailable;
}
