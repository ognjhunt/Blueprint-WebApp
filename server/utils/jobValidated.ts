/**
 * The "Validated" line's facts for one listed job (owner-approved, 2026-11-30; `client/src/lib/jobValidated.ts`), read
 * only from what a company already reads on the job's page or what its listing implies. Nothing of the site: no name,
 * place, contact or words.
 */
import { validatedFactsOf, type ValidatedFacts } from "../../client/src/lib/jobValidated";
import type { JobReading } from "../../client/src/lib/jobFacts";
import { postedAsDescribedJob, posterProven } from "./describedJob";
import { readJobFacts } from "./jobFacts";

/**
 * Whether a company may be told the poster's email is verified: only when the job is listed by the rule that requires a
 * proven poster (a described job, or a job posted from its description that now has a video), so its listing already
 * says it, and the poster is proven. A video job listed before that rule is told nothing (never wider than is shared).
 */
export function posterVerifiedForCompanies(record: Record<string, any>, described: boolean): boolean {
  return (described || postedAsDescribedJob(record)) && posterProven(record);
}

export function companyValidatedFacts(record: Record<string, any>, input: { described: boolean; taskFamily: string;
  reading: Pick<JobReading, "kind" | "object"> | null; video: boolean }): ValidatedFacts {
  return validatedFactsOf({ facts: readJobFacts(record), taskFamily: input.taskFamily, reading: input.reading,
    emailVerified: posterVerifiedForCompanies(record, input.described), video: input.video });
}
