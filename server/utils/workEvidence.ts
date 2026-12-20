/**
 * Read-only coverage of the site's submitted brief and the parties' agreed rule.
 * These are statements about work, never measured results. No inferred video
 * estimates, private checks, quotes, identifiers or prices leave this reader.
 */
import { finalTermsListable } from "../../client/src/lib/finalTerms";
import { statedWorkOf, workCriteriaOf, type WorkCriteria, type WorkRate } from "../../client/src/lib/workCriteria";
import { sanitizeJobFacts } from "../../client/src/lib/jobFacts";
import { storedVersionsOf } from "./introductionRecord";
import { jobNumberBands, jobNumbersOf, type JobNumbers } from "./jobNumbers";

export interface WorkEvidence extends WorkCriteria {
  /** The calculator's times per hour need not be individual pieces or accepted units. */
  numbers: JobNumbers;
  baseline?: WorkRate;
}

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

// Keep the site's number only beside its still-current answer, as jobHoursMarksOf does.
function currentNumbers(typed: JobNumbers, facts: ReturnType<typeof sanitizeJobFacts>): JobNumbers {
  const bands = jobNumberBands(typed);
  const out: JobNumbers = {};
  if (bands.peopleOnJob && bands.peopleOnJob === facts?.peopleOnJob && !facts.fromDescription?.peopleOnJob) out.people = typed.people;
  if (bands.hoursPerWeek && bands.hoursPerWeek === facts?.hoursPerWeek) out.weekHours = typed.weekHours;
  if (bands.perHour && bands.perHour === facts?.perHour && !facts.fromDescription?.perHour) out.perHour = typed.perHour;
  return out;
}

export function workEvidenceOf(record: unknown, brief?: unknown): WorkEvidence {
  const facts = sanitizeJobFacts(object(record).job_facts), typed = jobNumbersOf(record);
  const submitted = object(brief), rule = object(submitted.successCriteria);
  const { baseline, criteria } = statedWorkOf(submitted.summary, rule.unknown ? "" : rule.successDefinition, rule.unknown ? {} : rule);
  const result: WorkEvidence = { numbers: currentNumbers(typed, facts), ...criteria };
  if (!baseline || facts?.removedFromDescription?.perHour) return result;
  // Do not reintroduce an hourly figure the site removed or contradicted.
  if (baseline.period === "hour") {
    if (typed.perHour !== undefined && result.numbers.perHour !== baseline.count) return result;
    if (facts?.perHour && jobNumberBands({ perHour: baseline.count }).perHour !== facts.perHour) return result;
  }
  return { ...result, baseline };
}

export function agreedWorkEvidenceOf(intro: unknown): WorkCriteria {
  const record = object(intro);
  if (record.cancelledAtIso) return {};
  const agreed = storedVersionsOf(record).reverse().find(v => v.status === "agreed");
  if (!agreed?.agreedAtIso || !finalTermsListable(agreed.companyStatementVersion, agreed.siteStatementVersion)) return {};
  return workCriteriaOf(agreed.terms.work, agreed.terms.successRule);
}
