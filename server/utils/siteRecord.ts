/**
 * A site's record on Blueprint, for an approved deployment company reading one of its jobs (spec 2026-12-09, "The site
 * profile comes back"; the shape and the words in `client/src/lib/siteRecord.ts`).
 *
 * - Only where the job being read was posted under Terms that tell the site companies see it (`termsCoverSiteRecord`,
 *   read from the Terms version the job records, `terms_acceptance.terms_version`), and never on an internal test job.
 * - Counted jobs: the jobs of the same proven poster (`provenPosterKeys`, the key rule of `loadListedSiteGroup`), listed,
 *   withdrawn and closed alike, each itself under such Terms, internal test jobs out, at most `SITE_GROUP_SCAN_CAP` read.
 *   The month of the first only when every job of the poster that was found is counted.
 * - Companies met (an introduction that stands, each company once), the site visits the site marked, deployments agreed
 *   exactly as the company's job page counts them today (`siteAgreedCount`).
 * - "Would work with them again": the companies' answers under words that say a site's record counts them
 *   (`reviewCompanyCounted`), on deployments agreed under the `.2` statements, once revealed; one per company, its first
 *   revealed, counted only in whole groups of three (`firstRevealedPerKey`, `againInWholeGroups`, as a company's page counts
 *   sites' answers).
 * - "Usually looks at an application within …": from `siteFirstSeenAtIso`, written once on the company's answer the first
 *   time the site's own page carries its application (`recordSiteFirstSeen`), and the time the site accepted it.
 *
 * The result holds numbers, one month and one label only: no name, address, email, job id or company id, and never one
 * company's answer. A read that fails gives no record (null), never a zero that was not counted.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { termsCoverSiteRecord } from "../../client/src/lib/legalAcceptance";
import { INTRODUCIBLE_RESPONSE_STATES, companyAliasName } from "../../client/src/lib/companyResponses";
import { reviewCompanyCounted, reviewRevealed, reviewRevealedAtMs, sanitizeDeploymentReviews, MIN_ANSWERS_SHOWN } from "../../client/src/lib/deploymentRecord";
import { finalTermsShowsEnding } from "../../client/src/lib/finalTerms";
import { siteHasForOffer, type SiteHas } from "../../client/src/lib/siteFactsForOffer";
import type { SiteLooksWithin, SiteRecord } from "../../client/src/lib/siteRecord";
import { isInternalTestJob } from "./internalTestJob";
import { INTRODUCTIONS_SUBCOLLECTION, againInWholeGroups, firstRevealedPerKey } from "./introductionRecord";
import { SITE_GROUP_SCAN_CAP, jobsWithKey, provenPosterKeys } from "./sitePoster";
import { ANSWER_SPEED_MIN_ANSWERED, ANSWER_SPEED_MIN_SHARE, ANSWER_SPEED_STEPS, ANSWER_SPEED_WINDOW_DAYS } from "./companyAnswerSpeed";
import { DEPLOYMENT_AGREEMENTS_COLLECTION, agreementId, siteAgreedCount } from "./finalTerms";
import { agreementListable } from "./finalTermsRecord";

type Data = Record<string, any>;

const JOBS = "inboundRequests";
const RESPONSES = "robotTeamInterest";
/** On the company's answer to a job (beside `firstAppliedAtIso`): when the site's own page first carried its application. */
export const SITE_FIRST_SEEN_FIELD = "siteFirstSeenAtIso";
/** Far above the companies one job is ever sent to; one bounded read per job. */
const READ_LIMIT = 1000;
const HOUR_MS = 3_600_000;
const COMPANY_ID = /^[a-f0-9]{64}$/;

const instantMs = (value: unknown): number => typeof value === "string" ? Date.parse(value) : NaN;
const jobCovered = (record: Data | null | undefined): boolean =>
  Boolean(record) && !isInternalTestJob(record) && termsCoverSiteRecord(record!.terms_acceptance?.terms_version);

/** When the job was created, as stored (a Firestore time, a date or an instant), or NaN. */
function createdMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  const stored = value as { toMillis?: () => number; toDate?: () => Date } | null | undefined;
  if (typeof stored?.toMillis === "function") return stored.toMillis();
  if (typeof stored?.toDate === "function") return stored.toDate().getTime();
  return instantMs(value);
}

/**
 * The jobs of this job's proven poster, the job itself first, found by its proven keys and then by the keys of each job
 * found, internal test jobs out, at most `SITE_GROUP_SCAN_CAP` read. `complete`: the scan was not cut at its cap.
 */
async function postersJobs(requestId: string, record: Data): Promise<{ jobs: Array<{ id: string; record: Data }>; complete: boolean }> {
  const jobs = [{ id: requestId, record }];
  const start = provenPosterKeys(record);
  const keys = new Set(start);
  const queue = [...start];
  const read = new Set([requestId]);
  let capped = false;
  while (queue.length && !capped) {
    const snapshot = await jobsWithKey(queue.shift()!, SITE_GROUP_SCAN_CAP + 1).get();
    for (const doc of snapshot.docs) {
      if (read.has(doc.id)) continue;
      if (read.size >= SITE_GROUP_SCAN_CAP) { capped = true; break; }
      read.add(doc.id);
      const data = doc.data() as Data;
      if (isInternalTestJob(data)) continue;
      jobs.push({ id: doc.id, record: data });
      for (const next of provenPosterKeys(data)) if (!keys.has(next)) { keys.add(next); queue.push(next); }
    }
  }
  return { jobs, complete: !capped };
}

/**
 * The label for how quickly the site looks at an application, or null: over the applications in the last
 * `ANSWER_SPEED_WINDOW_DAYS` days, when there are at least `ANSWER_SPEED_MIN_ANSWERED`, the shortest window of
 * `ANSWER_SPEED_STEPS` within which at least `ANSWER_SPEED_MIN_SHARE` of them were looked at. `delaysMs`: one per
 * application, from it to the earlier of the site's first look and its acceptance; NaN when the site has not looked.
 */
export function looksWithinOf(delaysMs: readonly number[]): SiteLooksWithin | null {
  if (delaysMs.length < ANSWER_SPEED_MIN_ANSWERED) return null;
  return ANSWER_SPEED_STEPS.find(step => delaysMs.filter(delay => Number.isFinite(delay) && delay <= step.withinHours * HOUR_MS).length
    >= delaysMs.length * ANSWER_SPEED_MIN_SHARE)?.speed ?? null;
}

/** The record of the site that posted this job, for an approved company reading it; null when the job's own Terms do not cover it. */
export async function siteRecordFor(requestId: string, now: () => Date = () => new Date()): Promise<SiteRecord | null> {
  if (!db) return null;
  const store = db;
  try {
    const record = (await store.collection(JOBS).doc(requestId).get()).data();
    if (!record || !jobCovered(record)) return null;
    const nowMs = now().getTime();
    const found = await postersJobs(requestId, record);
    const counted = found.jobs.filter(job => jobCovered(job.record));
    const created = counted.map(job => createdMs(job.record.createdAt));
    const sinceMs = found.complete && counted.length === found.jobs.length && created.every(Number.isFinite) ? Math.min(...created) : NaN;

    const [perJob, deployments] = await Promise.all([Promise.all(counted.map(async job => {
      const jobRef = store.collection(JOBS).doc(job.id);
      const [introductions, responses] = await Promise.all([jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).limit(READ_LIMIT).get(),
        jobRef.collection(RESPONSES).limit(READ_LIMIT).get()]);
      return { id: job.id, introductions: introductions.docs.map(doc => ({ companyId: doc.id, data: doc.data() as Data })),
        responses: responses.docs.map(doc => ({ companyId: doc.id, data: doc.data() as Data })) };
    })), siteAgreedCount(record)]);

    const met = new Set<string>();
    let visits = 0;
    const answered: Array<{ jobId: string; companyId: string; again: string; atMs: number }> = [];
    for (const job of perJob) for (const { companyId, data } of job.introductions) {
      if (!COMPANY_ID.test(companyId) || typeof data.cancelledAtIso === "string") continue;
      met.add(companyId);
      if (Number.isFinite(instantMs(data.progress?.visitAtIso))) visits += 1;
      const reviews = sanitizeDeploymentReviews(data.deploymentReviews);
      if (!reviews.company || !reviewCompanyCounted(reviews.company.statementVersion) || !reviewRevealed(reviews, nowMs)) continue;
      answered.push({ jobId: job.id, companyId, again: reviews.company.again, atMs: reviewRevealedAtMs(reviews, "company") ?? Infinity });
    }
    // Only answers on deployments agreed under the `.2` statements, where the end questions are asked.
    const agreements = await Promise.all(answered.map(answer =>
      store.collection(DEPLOYMENT_AGREEMENTS_COLLECTION).doc(agreementId(answer.jobId, answer.companyId)).get().then(snap => snap.data())));
    const companies = firstRevealedPerKey(answered.flatMap((answer, index) => {
      const agreement = agreements[index];
      return agreement && agreementListable(agreement)
        && finalTermsShowsEnding(agreement.companyStatementVersion, agreement.siteStatementVersion)
        ? [[answer.companyId, { again: answer.again, atMs: answer.atMs }] as const] : [];
    }));
    const again = againInWholeGroups(companies);

    const since = nowMs - ANSWER_SPEED_WINDOW_DAYS * 24 * HOUR_MS;
    const delays: number[] = [];
    for (const job of perJob) {
      const acceptedMs = new Map(job.introductions.map(({ companyId, data }) => [companyId, instantMs(data.requestedAtIso)]));
      for (const { companyId, data } of job.responses) {
        const appliedMs = instantMs(data.firstAppliedAtIso);
        if (!COMPANY_ID.test(companyId) || !Number.isFinite(appliedMs) || appliedMs < since || appliedMs > nowMs) continue;
        const looked = [instantMs(data[SITE_FIRST_SEEN_FIELD]), acceptedMs.get(companyId) ?? NaN].filter(Number.isFinite);
        delays.push(looked.length ? Math.min(...looked) - appliedMs : NaN);
      }
    }
    const looksWithin = looksWithinOf(delays);

    return { jobsPosted: counted.length,
      ...(Number.isFinite(sinceMs) ? { sinceIso: new Date(sinceMs).toISOString().slice(0, 7) } : {}),
      companiesMet: met.size, visits, deployments,
      ...(looksWithin ? { looksWithin } : {}),
      ...(again.m >= MIN_ANSWERS_SHOWN ? { wouldWorkAgain: again } : {}) };
  } catch (error) {
    logger.warn({ error, requestId }, "A site's record could not be counted; the company's page shows none");
    return null;
  }
}

/**
 * For the reading company's own published offer that fits this job (`pilotOfferFit`), which of the things it asks the site
 * for the site says it has (`siteHasForOffer`); undefined with no such offer, or none it asks that an answer covers.
 */
export function siteHasOf(offerFit: { terms: { siteProvides?: readonly string[] } } | null | undefined,
  facts: object | null | undefined): Array<{ item: string; label: string; has: SiteHas }> | undefined {
  if (!offerFit) return undefined;
  const rows = siteHasForOffer(offerFit.terms.siteProvides ?? [], (facts ?? {}) as Record<string, unknown>);
  return rows.length ? rows : undefined;
}

/**
 * The site's own job page (owner scope) carries these applications: `siteFirstSeenAtIso` is written once on each company's
 * answer that is an application and has none, as a company's first open is (`companyJobViews.ts`). Only on a job whose
 * Terms cover the site's record. Never fails or slows the site's page: the caller does not wait, and a failed write is
 * logged.
 */
export async function recordSiteFirstSeen(requestId: string, record: Data | null | undefined,
  activity: { entries: ReadonlyArray<{ kind: string; alias?: unknown; state?: unknown }> } | null | undefined,
  now: () => Date = () => new Date()): Promise<void> {
  if (!db || !activity || !jobCovered(record)) return;
  const store = db;
  try {
    const { storedAliases } = await import("./jobCompanies");
    const idByAlias = new Map(Object.entries(storedAliases(record)).map(([id, letter]) => [companyAliasName(letter), id]));
    const ids = activity.entries.flatMap(entry => entry.kind === "answered" && INTRODUCIBLE_RESPONSE_STATES.includes(entry.state as never)
      && idByAlias.has(String(entry.alias)) ? [idByAlias.get(String(entry.alias))!] : []);
    const atIso = now().toISOString();
    await Promise.all(ids.map(async companyId => {
      const ref = store.collection(JOBS).doc(requestId).collection(RESPONSES).doc(companyId);
      try {
        await store.runTransaction(async tx => {
          const answer = (await tx.get(ref)).data();
          if (answer && INTRODUCIBLE_RESPONSE_STATES.includes(answer.state) && !Number.isFinite(instantMs(answer[SITE_FIRST_SEEN_FIELD])))
            tx.set(ref, { [SITE_FIRST_SEEN_FIELD]: atIso }, { merge: true });
        });
      } catch (error) {
        logger.warn({ error, requestId }, "Could not record when the site first saw an application");
      }
    }));
  } catch (error) {
    logger.warn({ error, requestId }, "Could not record when the site first saw its applications");
  }
}
