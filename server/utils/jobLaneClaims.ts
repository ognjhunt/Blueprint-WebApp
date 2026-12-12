/**
 * One claim against a job's spending cap at a time, per job, in this process.
 *
 * Every transaction that holds a model lane's call against the job's one cap (`planJobLaneReservation` in
 * `jobLaneSpend.ts`) reads the job's record and every ledger of the job, and writes its hold. Right after a site posts a
 * job, two of them start within milliseconds: the free-text pass claimed by the posting and the summary line claimed by
 * the first status read. They held the same documents against each other until one aborted and waited out the SDK's
 * backoff, and the site's first tap on the job page, which writes the job's record, waited behind both (1.2 to 1.9 s
 * instead of about 11 ms in about half the measured passes). The same had happened between two free-text claims alone.
 *
 * So each such claim, whatever its lane, now starts when the job's previous one has ended, however it ended; what a
 * claim reads, counts, holds and returns is unchanged. A claim that fails fails only for its own caller. Claims of
 * different jobs never wait for each other. The entry goes when the job's last queued claim ends.
 *
 * Wrap only the claim's transaction, and never start another claim from inside one: it would wait for itself.
 * This module imports nothing, so every lane can use it without an import cycle.
 */

/** The last claim queued for each job in this process: it settles when that claim has ended, however it ended. */
const claimsByJob = new Map<string, Promise<void>>();

/** Runs `claim` once the job's previous claim in this process has ended; its result or error goes to this caller only. */
export function oneJobLaneClaimAtATime<T>(jobId: string, claim: () => Promise<T>): Promise<T> {
  const mine = (claimsByJob.get(jobId) ?? Promise.resolve()).then(claim);
  const ended = mine.then(() => undefined, () => undefined);
  claimsByJob.set(jobId, ended);
  void ended.then(() => { if (claimsByJob.get(jobId) === ended) claimsByJob.delete(jobId); });
  return mine;
}

/** How many jobs have a claim queued or running now (tests: the entry goes when the last claim ends). */
export function jobsWithLaneClaimsForTests(): number {
  return claimsByJob.size;
}
