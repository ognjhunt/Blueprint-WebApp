/**
 * Internal coverage of current, stored answers across the quick questions and the job page.
 * A missing key says nothing about display, skips or abandonment. No browser analytics.
 */
import { readJobFacts } from "./jobFacts";
import { JOB_FACT_KEYS, type JobFactKey } from "../../client/src/lib/jobFacts";
import { openToOf } from "../../client/src/lib/openTo";
import { jobNumberBands, jobNumbersOf } from "./jobNumbers";
import { successRuleDraftOfRecord } from "./jobBrief";
import { questionJobEligible, questionSaveTimes, saveTime } from "./siteQuestionSaves";

type Question = JobFactKey | "openTo" | "custom" | "successDefinition" | "successRate" | "cycleTimeSeconds";
export interface SiteQuestionProgress {
  version: 1;
  /** Explicit answers on file. They remain self-reported, including targets. */
  confirmed: Question[];
  unsure: Question[];
  /** All explicit responses, including "Not sure". */
  saved: Question[];
  /** Parsed from the site's sentence by the brief writer. */
  inferred: Question[];
  /** Calculator inputs may themselves have been read from text. */
  estimate: Question[];
  draft: Question[];
  /** Latest known answer save or confirmation. Older jobs may have no such timestamp. */
  lastSavedAtIso: string | null;
}

/** Supply the matching siteTaskBriefs document to include success criteria. The workspace copy can be stale. */
export function readSiteQuestionProgress(job: Record<string, any> | null | undefined,
  brief?: Record<string, any> | null): SiteQuestionProgress | null {
  if (!job || !questionJobEligible(job)) return null;
  const facts = readJobFacts(job);
  const times = questionSaveTimes(job, facts);
  const bands: Partial<Record<JobFactKey, string>> = jobNumberBands(jobNumbersOf(job));
  const confirmed: Question[] = [], unsure: Question[] = [], inferred: Question[] = [], estimate: Question[] = [], draft: Question[] = [];
  for (const key of JOB_FACT_KEYS) {
    const answer = facts?.[key];
    if (answer === undefined) continue;
    if (Object.hasOwn(facts?.fromDescription ?? {}, key)) inferred.push(key);
    // An unchanged posting band on an older job is ambiguous. Treat it as an estimate.
    else if (!times[key] && answer === bands[key]) estimate.push(key);
    else if (answer === "unsure") unsure.push(key);
    else confirmed.push(key);
  }
  // Count custom questions as one group per job. Never return a generated question ID.
  const custom = Object.values(facts?.custom ?? {});
  if (custom.length) (custom.every(answer => answer === "unsure") ? unsure : confirmed).push("custom");
  if (openToOf(job).length) confirmed.push("openTo");
  const dates = Object.values(times);
  if (brief && (!job.requestId || !brief.requestId || job.requestId === brief.requestId)) {
    const criteria = brief.successCriteria;
    const confirmedAt = saveTime(brief.confirmedAtIso);
    const targets: Question[] = [];
    if (criteria?.unknown === false) {
      if (typeof criteria.successDefinition === "string" && criteria.successDefinition.trim() && criteria.successDefinition.length <= 1000)
        targets.push("successDefinition");
      if (Number.isFinite(criteria.successRate) && criteria.successRate >= 0 && criteria.successRate <= 100) targets.push("successRate");
      if (Number.isFinite(criteria.cycleTimeSeconds) && criteria.cycleTimeSeconds > 0 && criteria.cycleTimeSeconds <= 86400)
        targets.push("cycleTimeSeconds");
    }
    if (confirmedAt && (criteria?.unknown === true || targets.length)) {
      if (criteria.unknown) unsure.push("successDefinition");
      else confirmed.push(...targets);
      dates.push(confirmedAt);
    } else draft.push(...targets);
    if (!targets.includes("successDefinition") && !unsure.includes("successDefinition")
      && job.job_brief?.doneDraft && successRuleDraftOfRecord(job, brief)) draft.push("successDefinition");
  }
  return { version: 1, confirmed, unsure, inferred, estimate, draft, saved: [...confirmed, ...unsure],
    lastSavedAtIso: dates.sort().at(-1) ?? null };
}
