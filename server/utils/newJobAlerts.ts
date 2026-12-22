/**
 * The dispatch gate for the new-job email to approved deployment companies (package E, E4). The automatic send
 * (`jobAutoSend.ts`) queues it; this re-checks, in the dispatch transaction, everything that must still hold: the job
 * is listed under the whole sharing rule, the company is still an approved deployment company at that address, it
 * has not turned job emails off, and the address is not suppressed.
 */
import { dbAdmin as db } from '../../client/src/lib/firebaseAdmin';
import type { OutboxEntry } from './captureOutbox';
import { emailAddressBlocked } from './email-suppression';
import { savedUpdatePreferences } from './updatePreferences';
import { accessRecordId, type RobotTeamAccessRecord } from './robotTeamEarlyAccess';
import { loadCompanyJobAccess } from './teamJobAccess';
import { companyMaySeeJobs } from './companyTerms';
import { isInternalTestCompanyRow } from './internalTestCompany';

/** The context a new-job email carries. Rows queued before 2026-11-12 carry another shape and are never sent. */
export const NEW_JOB_ALERT_SCHEMA = 'job-alert-2026-11-12';
/**
 * `jobIds`: the open-jobs email only (`emailOpenJobsToCompany`), every job open to the company when it was queued; it
 * stands while any of them is still listed for it (finding G-08, owner 2026-11-29). `jobId` is the first of them.
 */
export type JobAlertContext = { schema: typeof NEW_JOB_ALERT_SCHEMA; jobId: string; companyId: string; jobIds?: string[];
  /**
   * The daily digest (`jobDigest.ts`, owner-approved 2026-11-30): it names each job, so it stands only while every job it
   * names is still listed for the company (a withdrawn job's title is never emailed after its withdrawal).
   */
  digest?: true };
/** The most jobs an open-jobs email names on its row, and so reads at dispatch. */
export const OPEN_JOBS_ALERT_MAX_JOBS = 25;

/** One new-job email per company per job, ever. */
export const newJobAlertKey = (jobId: string, companyId: string) => `robot_team_new_task:${jobId}:${companyId}`;

/**
 * Whether the automatic new-job email sends (owner, 2026-11-12: "all 11 steps should be automated and not need a
 * human in the loop"). It does: a job is shared with every approved deployment company as soon as it is listed, and
 * each is emailed unless it turned job emails off (owner, 2026-11-20). The gate below still decides each email at dispatch.
 */
export const AUTOMATIC_NEW_JOB_ALERTS_SEND = true;

/**
 * Whether an approved deployment company gets job emails (owner, 2026-11-20): yes, unless it turned them off. Job emails
 * are the service a company applied for, so they start on. Only a choice saved in Settings turns them off here (the
 * unsubscribe link in every job email is the other way, through `suppressedForJobAlerts`). A preference saved at
 * application or account setup came from one box that bundled job emails with Fullshift updates and defaulted to off,
 * so it is not read as a refusal of job emails.
 */
export function companyWantsJobEmails(record: { preferencesAccountUid?: string | null; updatePreferences?: unknown },
  userPreferences?: unknown): boolean {
  const saved = savedUpdatePreferences(record.preferencesAccountUid ? userPreferences : record.updatePreferences);
  return saved?.source === 'settings' ? saved.newJobAlerts === true : true;
}

/**
 * Which new jobs, and how (owner-approved, 2026-11-30; finding C-18): only a choice saved in Settings counts, as for
 * `companyWantsJobEmails`. `jobs`: every new job (the default) or only jobs that fit the company's published deployment
 * offer on paper, or (2026-12-14) only jobs that match its job preferences (`jobPreferences.ts`); `digest`: one email a day
 * listing the day's new jobs (`jobDigest.ts`) instead of one per job.
 */
export type JobEmailChoice = { jobs: 'every' | 'fits_offer' | 'fits_preferences'; digest: boolean };
export function companyJobEmailChoice(record: { preferencesAccountUid?: string | null; updatePreferences?: unknown },
  userPreferences?: unknown): JobEmailChoice {
  const saved = savedUpdatePreferences(record.preferencesAccountUid ? userPreferences : record.updatePreferences);
  if (saved?.source !== 'settings') return { jobs: 'every', digest: false };
  return { jobs: saved.jobEmailJobs ?? 'every', digest: saved.jobEmailDigest === true };
}

/** The suppression scopes that stop an optional job email. */
export function suppressedForJobAlerts(blocked: Record<string, any> | undefined): boolean {
  return emailAddressBlocked(blocked) || (blocked?.suppressed_scopes ?? []).some((scope: string) =>
    ['lifecycle', 'growth_campaign', 'optional_updates'].includes(scope));
}

/** Shared dispatch gate. Every read participates in the transaction. Other kinds pass. */
export async function jobAlertIsCurrent(entry: Pick<OutboxEntry, 'kind' | 'to' | 'jobAlert'>,
  tx: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== 'robot_team_new_task') return true;
  if (!AUTOMATIC_NEW_JOB_ALERTS_SEND) return false;
  const alert = entry.jobAlert as Partial<JobAlertContext> | undefined;
  if (!db || !alert || alert.schema !== NEW_JOB_ALERT_SCHEMA || typeof alert.jobId !== 'string' || typeof alert.companyId !== 'string')
    return false;
  const email = entry.to.trim().toLowerCase();
  if (accessRecordId(email) !== alert.companyId) return false;
  const [contact, suppression] = await Promise.all([
    tx.get(db.collection('robotTeamAccess').doc(alert.companyId)),
    tx.get(db.collection('email_suppressions').doc(email)),
  ]);
  if (suppressedForJobAlerts(suppression.data())) return false;
  const record = contact.data() as RobotTeamAccessRecord | undefined;
  // Fullshift's internal test company (`internalTestCompany.ts`): its job read below closes every real job to it.
  const internalTestCompany = isInternalTestCompanyRow(alert.companyId, record);
  // An approved deployment company that has accepted the current Terms (`companyMaySeeJobs`): no link it cannot open.
  if (!record || !(internalTestCompany || companyMaySeeJobs(record))
    || String(record.email ?? '').trim().toLowerCase() !== email) return false;
  const user = record.preferencesAccountUid
    ? (await tx.get(db.collection('users').doc(record.preferencesAccountUid))).data() : null;
  if (!companyWantsJobEmails(record, user?.updatePreferences)) return false;
  // The open-jobs email names every job open to the company when it was queued: it stands while any is still listed.
  const jobIds = Array.isArray(alert.jobIds) && alert.jobIds.every(id => typeof id === 'string')
    ? [...new Set(alert.jobIds)].slice(0, OPEN_JOBS_ALERT_MAX_JOBS) : [alert.jobId];
  for (const jobId of jobIds) {
    const { access } = await loadCompanyJobAccess(jobId, undefined, tx, internalTestCompany ? { internalTestCompany } : undefined);
    if (access.listed && alert.digest !== true) return true;
    if (!access.listed && alert.digest === true) return false;
  }
  return alert.digest === true;
}
