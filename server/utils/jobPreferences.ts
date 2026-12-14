/**
 * A deployment company's job preferences on the server (the "first yes" design, section 4, 2026-12-14;
 * `client/src/lib/jobPreferences.ts`). Kept on the company's own account record, beside its email choices
 * (`users/{uid}.updatePreferences`), so they go with that record when the account's data is deleted. Read only for that
 * account (its Settings, its Find jobs and home) and by Blueprint's own send; never for a site, another company or a
 * public page.
 */
import { jobMatchesPreferences, jobPreferencesStated, savedJobPreferences, type JobPreferences,
  type PreferenceJob } from "../../client/src/lib/jobPreferences";
import type { CompanyJobStanding } from "../../client/src/lib/companyHome";
import type { PilotFitJob } from "../../client/src/lib/pilotOfferFit";
import { JOB_FACTS_FIELD } from "./jobFacts";
import { olderJobCardBasis } from "./olderJobCard";

/** `users/{uid}.jobPreferences`: the saved preferences, or null once cleared. */
export const JOB_PREFERENCES_FIELD = "jobPreferences";
/**
 * `users/{uid}.jobPreferencesAskClosedAtIso`: when Find jobs' card was closed for good, by Skip, by a save or by clearing
 * them in Settings. Absent while the card has not been answered.
 */
export const JOB_PREFERENCES_ASK_CLOSED_FIELD = "jobPreferencesAskClosedAtIso";

type Data = Record<string, any>;

/** The account's saved preferences, when they state anything; null otherwise. */
export function statedJobPreferencesOf(user: Data | null | undefined): JobPreferences | null {
  const saved = savedJobPreferences(user?.[JOB_PREFERENCES_FIELD]);
  return jobPreferencesStated(saved) ? saved : null;
}

/** Whether Find jobs asks this account "What jobs should we send you?": a deployment company that has neither saved nor skipped. */
export function jobPreferencesAskOpen(user: Data | null | undefined): boolean {
  return user?.buyerType === "robot_team" && !savedJobPreferences(user?.[JOB_PREFERENCES_FIELD])
    && typeof user?.[JOB_PREFERENCES_ASK_CLOSED_FIELD] !== "string";
}

/**
 * The site's hours-a-week answer as stored on the job, read as a plain string where its other answers are stored; null
 * for none. An older job listed as its card only (`olderJobCard.ts`) shares no answers, so none is read, as the fit reads
 * none (`pilotFitJobOf`).
 */
export function hoursPerWeekOf(record: Data | null | undefined): string | null {
  if (olderJobCardBasis(record) !== null) return null;
  const value = record?.[JOB_FACTS_FIELD]?.hoursPerWeek;
  return typeof value === "string" && value ? value : null;
}

/** The job as the preference match reads it. */
export function preferenceJobOf(record: Data | null | undefined, fitJob: PilotFitJob): PreferenceJob {
  return { ...fitJob, hoursPerWeek: hoursPerWeekOf(record) };
}

/**
 * A company's home's "New jobs that fit" from its job preferences (2026-12-14): a listed job on which nothing has passed
 * between them (no standing, no tag of what the company did, nothing on an offer) and that matches its preferences is
 * `new`, as a job that fits its published offer is. With both, a job is new when it fits either. Find jobs itself is not
 * filtered by them; its "Fits your offer" tag stays the offer's own. Blueprint's internal test jobs are never marked.
 */
export async function preferenceStanding(record: Data, taskFamily: string,
  marks: { standing?: CompanyJobStanding; tag?: string; offerState?: string }, preferences: JobPreferences):
  Promise<{ standing?: "new" }> {
  if (marks.standing || marks.tag || marks.offerState || !jobPreferencesStated(preferences)) return {};
  const [{ isInternalTestJob }, { pilotFitJobOf }] = await Promise.all([import("./internalTestJob"), import("./pilotOffers")]);
  if (isInternalTestJob(record)) return {};
  return jobMatchesPreferences(preferences, preferenceJobOf(record, await pilotFitJobOf(record, taskFamily))) ? { standing: "new" } : {};
}
