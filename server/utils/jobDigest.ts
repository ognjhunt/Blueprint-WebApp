/**
 * The daily digest of new jobs (owner-approved, 2026-11-30; finding C-18): a deployment company that chose "Daily digest
 * instead of one email per job" in Settings gets one email a day listing the day's new jobs, each with its one-use sign-in
 * link to the job, instead of one email per job.
 *
 * - The automatic send (`jobAutoSend.ts`) holds each job for the company's digest of that day (UTC) instead of queueing
 *   its new-job email: `companyJobDigests/{companyId}:{YYYY-MM-DD}` = `{ schemaVersion: 1, companyId, day, status:
 *   "collecting", jobs: [{ jobId, kind, country, title, facts }], more, fits }`, the lines its own email would carry, at
 *   most `OPEN_JOBS_ALERT_MAX_JOBS` jobs and a count of the rest. A job that does not fit the offer of a company that chose
 *   only jobs that fit is never held (`jobAutoSend.ts` skips it before).
 * - Once the day is over, the worker's sweep (`sweepJobDigests`) queues one email per company and day, idempotent on
 *   `robot_team_job_digest:{companyId}:{day}`, naming only the jobs still listed then, through the new-job email's own
 *   dispatch gate (`jobAlertIsCurrent`), which re-checks the company's approval, its job-email choice and suppression,
 *   and, for a digest, that every job it names is still listed.
 *
 * Bounded by the existing limits: one email per company per day, at most `OPEN_JOBS_ALERT_MAX_JOBS` jobs named in it.
 * Nothing identifying a site is held or sent: the title, kind, how often and the country, as the new-job email says them.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } from "./captureOutbox";
import { companyJobUrl } from "./jobCompanies";
import { NEW_JOB_ALERT_SCHEMA, OPEN_JOBS_ALERT_MAX_JOBS } from "./newJobAlerts";
import { jobDigestEmail } from "./robotTeamAccessEmails";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";
import { companyMaySeeJobs } from "./companyTerms";
import { loadCompanyJobAccess } from "./teamJobAccess";

export const JOB_DIGESTS_COLLECTION = "companyJobDigests";
export const jobDigestKey = (companyId: string, day: string) => `robot_team_job_digest:${companyId}:${day}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Far above the companies that choose a digest; one single-field query. */
const DIGEST_READ_LIMIT = 500;

type Tx = FirebaseFirestore.Transaction;
export type DigestJob = { jobId: string; kind: string | null; country: string | null; title: string | null; facts: string[] };
export type DigestHold = { ref: FirebaseFirestore.DocumentReference; companyId: string; day: string; held: Record<string, any> | undefined };

/** The company's digest of the day `atIso` falls in, read in the send's transaction before any write. */
export async function readDigestHold(tx: Tx, companyId: string, atIso: string): Promise<DigestHold> {
  if (!db) throw new Error("job_digest_store_unavailable");
  const day = atIso.slice(0, 10);
  const ref = db.collection(JOB_DIGESTS_COLLECTION).doc(`${companyId}:${day}`);
  return { ref, companyId, day, held: (await tx.get(ref)).data() };
}

/** Hold one job for that digest, in the send's transaction: once, at most `OPEN_JOBS_ALERT_MAX_JOBS` named, the rest counted. */
export function holdForDigest(tx: Tx, hold: DigestHold, job: DigestJob, fits: boolean): void {
  const jobs: DigestJob[] = Array.isArray(hold.held?.jobs) ? hold.held!.jobs : [];
  if (jobs.some(entry => entry?.jobId === job.jobId)) return;
  const more = Number.isInteger(hold.held?.more) ? Number(hold.held!.more) : 0;
  const named = jobs.length < OPEN_JOBS_ALERT_MAX_JOBS;
  tx.set(hold.ref, { schemaVersion: 1, companyId: hold.companyId, day: hold.day, status: hold.held?.status ?? "collecting",
    jobs: named ? [...jobs, job] : jobs, more: named ? more : more + 1, fits }, { merge: true });
}

/**
 * Queue each digest whose day is over (UTC), once per company and day. A digest none of whose jobs is still listed, or
 * whose company may no longer see jobs, is closed with nothing sent. Best effort per digest: a failure is retried on the
 * next pass.
 */
export async function sweepJobDigests(now: () => Date = () => new Date()): Promise<{ queued: number; closed: number }> {
  if (!db) return { queued: 0, closed: 0 };
  const store = db;
  const today = now().toISOString().slice(0, 10);
  const due = (await store.collection(JOB_DIGESTS_COLLECTION).where("status", "==", "collecting").limit(DIGEST_READ_LIMIT).get())
    .docs.filter(doc => DAY.test(String(doc.data()?.day ?? "")) && String(doc.data()?.day) < today);
  let queued = 0, closed = 0;
  const [{ jobEmailUrl, findJobsEmailUrl }] = await Promise.all([import("./jobAutoSend")]);
  for (const doc of due) {
    try {
      const result = await store.runTransaction(async (tx): Promise<"queued" | "closed" | "skip"> => {
        const held = (await tx.get(doc.ref)).data();
        if (!held || held.status !== "collecting") return "skip";
        const companyId = String(held.companyId ?? "");
        const day = String(held.day ?? "");
        const outboxRef = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(jobDigestKey(companyId, day));
        const [company, queuedBefore] = [(await tx.get(store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId))).data(),
          (await tx.get(outboxRef)).exists];
        const email = String(company?.email ?? "").trim().toLowerCase();
        const jobs: DigestJob[] = (Array.isArray(held.jobs) ? held.jobs : []).filter((job: DigestJob) => typeof job?.jobId === "string")
          .slice(0, OPEN_JOBS_ALERT_MAX_JOBS);
        const listed: DigestJob[] = [];
        for (const job of jobs) if ((await loadCompanyJobAccess(job.jobId, undefined, tx)).access.listed) listed.push(job);
        const close = (status: "sent_to_outbox" | "closed") => tx.set(doc.ref, { status, closedAtIso: now().toISOString() }, { merge: true });
        if (queuedBefore) { close("sent_to_outbox"); return "skip"; }
        if (!company || !companyMaySeeJobs(company as never) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !listed.length) {
          close("closed"); return "closed";
        }
        const revision = typeof company.decidedAtIso === "string" ? company.decidedAtIso : null;
        // A held job withdrawn since is simply not named; the jobs counted beyond the list stay a count, read on Find jobs.
        const more = Number.isInteger(held.more) ? Number(held.more) : 0;
        const message = jobDigestEmail({ to: email, day, more, fits: held.fits === true,
          findJobsUrl: findJobsEmailUrl({ id: companyId, email, revision }),
          jobs: listed.map(job => ({ ...job, jobUrl: jobEmailUrl(companyJobUrl(job.jobId), job.jobId, { id: companyId, email, revision }) })) });
        tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: listed[0].jobId, kind: "robot_team_new_task",
          to: email, subject: message.subject, body: message.body, replyTo: "hello@tryblueprint.io",
          jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId: listed[0].jobId, companyId, jobIds: listed.map(job => job.jobId), digest: true } }));
        close("sent_to_outbox");
        return "queued";
      });
      if (result === "queued") queued += 1;
      if (result === "closed") closed += 1;
    } catch (error) {
      logger.warn({ error }, "A company's daily job digest was not queued; the next pass will try again");
    }
  }
  return { queued, closed };
}
