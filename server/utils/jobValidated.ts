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
 * What a company is told of the poster's email (owner, 2026-12-02): for a job posted from its description (a described
 * job, or one that now has a video), whether its poster is proven, true or false, so an unproven poster's job reads
 * "Poster's email not verified yet" and flips once it is proven; null (nothing said) for a video job posted before that
 * rule (never wider than is shared).
 */
export function posterVerifiedForCompanies(record: Record<string, any>, described: boolean): boolean | null {
  return described || postedAsDescribedJob(record) ? posterProven(record) : null;
}

export function companyValidatedFacts(record: Record<string, any>, input: { described: boolean; taskFamily: string;
  reading: Pick<JobReading, "kind" | "object"> | null; video: boolean }): ValidatedFacts {
  return validatedFactsOf({ facts: readJobFacts(record), taskFamily: input.taskFamily, reading: input.reading,
    emailVerified: posterVerifiedForCompanies(record, input.described), video: input.video });
}
