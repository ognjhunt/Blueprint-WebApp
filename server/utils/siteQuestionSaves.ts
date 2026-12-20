/**
 * The posting calculator can fill the same answer as a later tap. Retain the most recent
 * explicit save time per answer so even a site choosing the same band can be distinguished
 * from a prefill. The job also gets updated by the brief writer, so job_facts.updatedAtIso
 * alone cannot identify a site save. No client events, question text or generated IDs.
 */
import { JOB_FACT_KEYS, type JobFactKey, type JobFacts } from "../../client/src/lib/jobFacts";
import { openToOf } from "../../client/src/lib/openTo";
import { describedJobShares } from "./describedJob";
import { isInternalTestJob } from "./internalTestJob";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";

const FIELD = "site_question_saves";
type Job = Record<string, any>;
type Slot = JobFactKey | "custom" | "openTo";
type SaveTimes = Partial<Record<Slot, string>>;

export function questionJobEligible(job: Job): boolean {
  return describedJobShares(job) && !isInternalTestJob(job) && !projectWebsiteCaptureRights(job).consent_revoked;
}

export function saveTime(value: unknown): string | null {
  return typeof value === "string" && value.length === 24 && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString() === value ? value : null;
}

/** Bounded by the catalog. Dropping a question drops its provenance as well. */
export function questionSaveTimes(job: Job, facts: JobFacts | null, hasOpenTo = openToOf(job).length > 0): SaveTimes {
  const saved = job[FIELD];
  const times: SaveTimes = {};
  if (saved?.version !== 1) return times;
  const keep = (key: Slot) => {
    const at = saveTime(saved.at?.[key]);
    if (at) times[key] = at;
  };
  for (const key of JOB_FACT_KEYS) if (facts?.[key] && !Object.hasOwn(facts.fromDescription ?? {}, key)) keep(key);
  if (facts?.custom) keep("custom");
  if (hasOpenTo) keep("openTo");
  return times;
}

/** Inside the same transaction as a successful owner save. The caller replaces this field in full. */
export function questionSaveFields(job: Job, facts: JobFacts | null, key: Slot, now: Date, hasOpenTo = openToOf(job).length > 0) {
  if (!questionJobEligible(job)) return {};
  const at = questionSaveTimes(job, facts, hasOpenTo);
  if (key === "openTo" ? hasOpenTo : facts?.[key] !== undefined) at[key] = now.toISOString();
  return { [FIELD]: { version: 1, at } };
}
