/**
 * The daily digest of new jobs (owner-approved, 2026-11-30; finding C-18): a deployment company that chose "Daily digest
 * instead of one email per job" in Settings gets one email a day listing the day's new jobs, each with its one-use sign-in
 * link to the job, instead of one email per job.
 *
 * - The automatic send (`jobAutoSend.ts`) holds each job for the company's digest of that day (UTC) instead of queueing
 *   its new-job email: `companyJobDigests/{companyId}:{YYYY-MM-DD}` = `{ schemaVersion: 1, companyId, day, status:
 *   "collecting", jobs: [{ jobId, kind, country, title, facts }], more, fits }`, the lines its own email would carry, at
 *   most `OPEN_JOBS_ALERT_MAX_JOBS` jobs and a count of the rest. A job that does not fit the offer of a company that chose
 *   only jobs that fit, or does not match the job preferences of one that chose only those (`matchesPreferences`), is never
 *   held (`jobAutoSend.ts` skips it before).
 * - Once the day is over, the worker's sweep (`sweepJobDigests`) queues one email per company and day (and then, till the
 *   next day, reads only its note that the day is done, `JOB_DIGEST_SWEEP_DOC`), idempotent on
 *   `robot_team_job_digest:{companyId}:{day}`, naming only the jobs still listed then, through the new-job email's own
 *   dispatch gate (`jobAlertIsCurrent`), which re-checks the company's approval, its job-email choice and suppression,
 *   and, for a digest, that every job it names is still listed.
 * - At dispatch the email is built again from the jobs it names that are still listed (`jobDigestNow`, the round 2
 *   friction audit, X2-1, 2026-11-30): a job withdrawn or held since it was queued is left out, instead of the whole
 *   digest being cancelled; the gate then reads the jobs the rebuilt email names, and cancels it only with none left.
 *
 * Bounded by the existing limits: one email per company per day, at most `OPEN_JOBS_ALERT_MAX_JOBS` jobs named in it.
 * Nothing identifying a site is held or sent: the title, kind, how often and the country, as the new-job email says them;
 * the title is the job's one title for companies (`companyJobTitle.ts`), read again as the digest goes. The description's
 * first lines and the summary's chips (owner, 2026-12-02) are never held: each is read as the digest goes, exactly as a
 * company reads it on the job's page then (`newJobEmailWords`), and left out until the name check has passed.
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
import { posterVerifiedForCompanies } from "./jobValidated";
import type { OutboxEntry } from "./captureOutbox";

export const JOB_DIGESTS_COLLECTION = "companyJobDigests";
export const jobDigestKey = (companyId: string, day: string) => `robot_team_job_digest:${companyId}:${day}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Far above the companies that choose a digest; one single-field query. */
const DIGEST_READ_LIMIT = 500;
/**
 * The last UTC day on which every digest due was queued or closed (`doneDay`): nothing more falls due until the next day,
 * so the passes in between read this one document instead of every digest still collecting (finding E3).
 */
export const JOB_DIGEST_SWEEP_DOC = "automationState/companyJobDigestSweep";
/** A day counts as done only this far into it: a send that held a job for the day before has committed by then. */
const DIGEST_DAY_SETTLED_MS = 10 * 60_000;

type Tx = FirebaseFirestore.Transaction;
export type DigestJob = { jobId: string; kind: string | null; country: string | null; title: string | null; facts: string[];
  /** Read when the digest is built, never stored with the held job: whether the poster's email is verified then. */
  posterEmailVerified?: boolean | null };

/** Whether a listed job's poster's email is verified, as its card says it (owner, 2026-12-02; `jobValidated.ts`). */
function posterEmailOf(record: Record<string, any>, access: { listed: boolean; described?: true }): { posterEmailVerified: boolean | null } {
  return { posterEmailVerified: posterVerifiedForCompanies(record, access.described === true) };
}
export type DigestHold = { ref: FirebaseFirestore.DocumentReference; companyId: string; day: string; held: Record<string, any> | undefined };

/** The company's digest of the day `atIso` falls in, read in the send's transaction before any write. */
export async function readDigestHold(tx: Tx, companyId: string, atIso: string): Promise<DigestHold> {
  if (!db) throw new Error("job_digest_store_unavailable");
  const day = atIso.slice(0, 10);
  const ref = db.collection(JOB_DIGESTS_COLLECTION).doc(`${companyId}:${day}`);
  return { ref, companyId, day, held: (await tx.get(ref)).data() };
}

/**
 * Each held job's title for companies as it reads now (`companyJobTitle.ts`): the one settled when it was sent, which is
 * the one held, unless the site changed its description since. Read before the transaction; a job no company can read
 * keeps the title held (it is left out anyway).
 */
async function titlesNow(jobs: unknown): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  const { companyJobTitleFor } = await import("./companyJobTitle");
  for (const job of (Array.isArray(jobs) ? jobs : []).slice(0, OPEN_JOBS_ALERT_MAX_JOBS) as DigestJob[]) {
    const title = typeof job?.jobId === "string" ? await companyJobTitleFor(job.jobId) : null;
    if (title) titles.set(job.jobId, title);
  }
  return titles;
}
const withTitle = (job: DigestJob, titles: ReadonlyMap<string, string>): DigestJob => ({ ...job, title: titles.get(job.jobId) ?? job.title });

/** Each held job's words as a company reads them now (`newJobEmailWords`), read before the transaction; none held. */
type JobWords = import("./jobSummaryLine").NewJobEmailWords;
async function wordsNow(jobs: unknown): Promise<Map<string, JobWords>> {
  const words = new Map<string, JobWords>();
  const { newJobEmailWords } = await import("./jobSummaryLine");
  for (const job of (Array.isArray(jobs) ? jobs : []).slice(0, OPEN_JOBS_ALERT_MAX_JOBS) as DigestJob[])
    if (typeof job?.jobId === "string") words.set(job.jobId, await newJobEmailWords(job.jobId));
  return words;
}
const withWords = (job: DigestJob, words: ReadonlyMap<string, JobWords>) =>
  ({ ...job, sentence: words.get(job.jobId)?.sentence ?? null, summary: words.get(job.jobId)?.summary ?? null });

/** Hold one job for that digest, in the send's transaction: once, at most `OPEN_JOBS_ALERT_MAX_JOBS` named, the rest counted. */
export function holdForDigest(tx: Tx, hold: DigestHold, job: DigestJob, fits: boolean, matchesPreferences = false): void {
  const jobs: DigestJob[] = Array.isArray(hold.held?.jobs) ? hold.held!.jobs : [];
  if (jobs.some(entry => entry?.jobId === job.jobId)) return;
  const more = Number.isInteger(hold.held?.more) ? Number(hold.held!.more) : 0;
  const named = jobs.length < OPEN_JOBS_ALERT_MAX_JOBS;
  tx.set(hold.ref, { schemaVersion: 1, companyId: hold.companyId, day: hold.day, status: hold.held?.status ?? "collecting",
    jobs: named ? [...jobs, job] : jobs, more: named ? more : more + 1, fits,
    // Only jobs that match the company's job preferences (2026-12-14): its line says so. Absent otherwise.
    ...(matchesPreferences ? { matchesPreferences: true } : {}) }, { merge: true });
}

/**
 * Queue each digest whose day is over (UTC), once per company and day. A digest none of whose jobs is still listed, or
 * whose company may no longer see jobs, is closed with nothing sent. Best effort per digest: a failure is retried on the
 * next pass.
 */
export async function sweepJobDigests(now: () => Date = () => new Date()): Promise<{ queued: number; closed: number }> {
  if (!db) return { queued: 0, closed: 0 };
  const store = db;
  const at = now();
  const today = at.toISOString().slice(0, 10);
  const sweepRef = store.doc(JOB_DIGEST_SWEEP_DOC);
  if ((await sweepRef.get()).data()?.doneDay === today) return { queued: 0, closed: 0 };
  const collecting = (await store.collection(JOB_DIGESTS_COLLECTION).where("status", "==", "collecting").limit(DIGEST_READ_LIMIT).get()).docs;
  const due = collecting.filter(doc => DAY.test(String(doc.data()?.day ?? "")) && String(doc.data()?.day) < today);
  let queued = 0, closed = 0, failed = false;
  const [{ jobEmailUrl, findJobsEmailUrl }] = await Promise.all([import("./jobAutoSend")]);
  for (const doc of due) {
    try {
      const titles = await titlesNow(doc.data()?.jobs);
      const words = await wordsNow(doc.data()?.jobs);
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
        for (const job of jobs) {
          const { record, access } = await loadCompanyJobAccess(job.jobId, undefined, tx);
          if (record && access.listed) listed.push({ ...withTitle(job, titles), ...posterEmailOf(record, access) });
        }
        const close = (status: "sent_to_outbox" | "closed") => tx.set(doc.ref, { status, closedAtIso: now().toISOString() }, { merge: true });
        if (queuedBefore) { close("sent_to_outbox"); return "skip"; }
        if (!company || !companyMaySeeJobs(company as never) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !listed.length) {
          close("closed"); return "closed";
        }
        const revision = typeof company.decidedAtIso === "string" ? company.decidedAtIso : null;
        // A held job withdrawn since is simply not named; the jobs counted beyond the list stay a count, read on Find jobs.
        const more = Number.isInteger(held.more) ? Number(held.more) : 0;
        const message = jobDigestEmail({ to: email, day, more, fits: held.fits === true, matchesPreferences: held.matchesPreferences === true,
          findJobsUrl: findJobsEmailUrl({ id: companyId, email, revision }),
          jobs: listed.map(job => ({ ...withWords(job, words), jobUrl: jobEmailUrl(companyJobUrl(job.jobId), job.jobId, { id: companyId, email, revision }) })) });
        tx.create(outboxRef, buildOutboxEntry({ idempotencyKey: outboxRef.id, requestId: listed[0].jobId, kind: "robot_team_new_task",
          to: email, subject: message.subject, body: message.body, replyTo: "hello@tryblueprint.io",
          jobAlert: { schema: NEW_JOB_ALERT_SCHEMA, jobId: listed[0].jobId, companyId, jobIds: listed.map(job => job.jobId), digest: true } }));
        close("sent_to_outbox");
        return "queued";
      });
      if (result === "queued") queued += 1;
      if (result === "closed") closed += 1;
    } catch (error) {
      failed = true;
      logger.warn({ error }, "A company's daily job digest was not queued; the next pass will try again");
    }
  }
  if (!failed && collecting.length < DIGEST_READ_LIMIT && at.getTime() - Date.parse(`${today}T00:00:00.000Z`) >= DIGEST_DAY_SETTLED_MS)
    await sweepRef.set({ doneDay: today, updatedAtIso: at.toISOString() }, { merge: true })
      .catch(error => logger.warn({ error }, "Could not note the day's digests as done; the next pass reads them again"));
  return { queued, closed };
}

/**
 * The digest as it goes now (X2-1): built again from the jobs its row names that are still listed, as the site's answers
 * email is (`answersDigestNow`). Null when it is not a digest row, when every job it names is still listed (it goes as
 * queued), or when none is (its gate cancels it). Read outside the dispatch transaction, before the claim; the gate
 * re-checks inside it that every job the rebuilt email names is listed.
 */
export async function jobDigestNow(entry: OutboxEntry): Promise<{ subject: string; body: string; extra: Record<string, unknown> } | null> {
  const alert = entry.jobAlert;
  if (!db || entry.kind !== "robot_team_new_task" || alert?.digest !== true || !Array.isArray(alert.jobIds)) return null;
  const key = /^robot_team_job_digest:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(String(entry.idempotencyKey ?? ""));
  if (!key) return null;
  const [, companyId, day] = key;
  const [heldDoc, companyDoc] = await Promise.all([db.collection(JOB_DIGESTS_COLLECTION).doc(`${companyId}:${day}`).get(),
    db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get()]);
  const held = heldDoc.data(), company = companyDoc.data();
  if (!held || !company) return null;
  const named = new Set<string>(alert.jobIds.filter((id: unknown): id is string => typeof id === "string"));
  const jobs = (Array.isArray(held.jobs) ? held.jobs as DigestJob[] : []).filter(job => named.has(job?.jobId));
  const listed: DigestJob[] = [];
  for (const job of jobs) {
    const { record, access } = await loadCompanyJobAccess(job.jobId);
    if (record && access.listed) listed.push({ ...job, ...posterEmailOf(record, access) });
  }
  if (!listed.length || listed.length === named.size) return null;
  const [titles, words] = [await titlesNow(listed), await wordsNow(listed)];
  listed.splice(0, listed.length, ...listed.map(job => withTitle(job, titles)));
  const email = String(entry.to ?? "").trim().toLowerCase();
  const revision = typeof company.decidedAtIso === "string" ? company.decidedAtIso : null;
  const { jobEmailUrl, findJobsEmailUrl } = await import("./jobAutoSend");
  const more = Number.isInteger(held.more) ? Number(held.more) : 0;
  const message = jobDigestEmail({ to: email, day, more, fits: held.fits === true, matchesPreferences: held.matchesPreferences === true,
    findJobsUrl: findJobsEmailUrl({ id: companyId, email, revision }),
    jobs: listed.map(job => ({ ...withWords(job, words), jobUrl: jobEmailUrl(companyJobUrl(job.jobId), job.jobId, { id: companyId, email, revision }) })) });
  return { subject: message.subject, body: message.body,
    extra: { jobAlert: { ...alert, jobId: listed[0].jobId, jobIds: listed.map(job => job.jobId) } } };
}
