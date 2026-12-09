/**
 * A site's record on Blueprint, for an approved deployment company reading one of its jobs (spec 2026-12-09, "The site
 * profile comes back"; the shape and the words in `client/src/lib/siteRecord.ts`).
 *
 * - Only once the Terms that describe it are in force (`legalEffectiveAtMs(SITE_RECORD_VERSION)`), only where the job being
 *   read was posted under such Terms (`termsCoverSiteRecord`, read from the Terms version the job records,
 *   `terms_acceptance.terms_version`), and never on an internal test job.
 * - Counted jobs: the jobs of the same proven poster (`provenPosterKeys`, the key rule of `loadListedSiteGroup`) that were
 *   posted to companies (the automatic send began: `company_auto_send`), listed, withdrawn and closed alike, each itself
 *   under such Terms, internal test jobs out, at most `SITE_GROUP_SCAN_CAP` read; the job being read always counts. A draft
 *   never sent is not a job posted. The month of the first only when every posted job of the poster that was found is
 *   counted.
 * - Companies met (an introduction that stands, each company once), the site visits the site marked, deployments agreed
 *   exactly as the company's job page counts them today (`siteAgreedCount`).
 * - "Would work with them again": the companies' answers under words that say a site's record counts them
 *   (`reviewCompanyCounted`), on deployments agreed under the `.2` statements, once revealed; one per company, its first,
 *   counted only in whole groups of three (`firstRevealedPerKey`, `againInWholeGroups`, as a company's page counts sites'
 *   answers). An answer is placed at the later of its reveal and the moment its job first came under covering Terms
 *   (`coveredSinceMs`), so a job that joins the counted set late brings its answers in at the end, never into a group
 *   already shown. None when the job scan was cut at its cap: the set of jobs read is not stable there.
 * - "Usually looks at an application within …" (`looksWithinOf`): from the site's first look at an application
 *   (`siteSeenAtIso`, written once by `siteSawApplication.ts`) or its acceptance, whichever is earlier. Nothing is written
 *   here.
 *
 * The result holds numbers, one month and one label only: no name, address, email, job id or company id, and never one
 * company's answer. A read that fails gives no record (null), never a zero that was not counted. The record is the same
 * for every reader, so it is kept per job for `SITE_RECORD_KEPT_MS` (`sharedRead`); a failed read is not kept.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { SITE_RECORD_VERSION, legalEffectiveAtMs, termsCoverSiteRecord } from "../../client/src/lib/legalAcceptance";
import { INTRODUCIBLE_RESPONSE_STATES } from "../../client/src/lib/companyResponses";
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
import { sharedRead, type SharedRead } from "./sharedRead";

type Data = Record<string, any>;

const JOBS = "inboundRequests";
const RESPONSES = "robotTeamInterest";
/** On the company's answer (`siteSawApplication.ts`): when the site first opened its page after the application. */
const SITE_SEEN_FIELD = "siteSeenAtIso";
/** The automatic send's marks on a job (`jobAutoSend.ts`): it was posted to companies. */
const AUTO_SEND_FIELD = "company_auto_send";
const AUTO_SEND_FANOUT_FIELD = "company_auto_send_fanout";
/** Far above the companies one job is ever sent to; one bounded read per job. */
const READ_LIMIT = 1000;
const HOUR_MS = 3_600_000;
const COMPANY_ID = /^[a-f0-9]{64}$/;
/** How long one job's record is kept for every reader. */
export const SITE_RECORD_KEPT_MS = 10 * 60 * 1000;

/** A stored time (a Firestore time, a date or an instant) in milliseconds, or NaN. */
function timeMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  const stored = value as { toMillis?: () => number; toDate?: () => Date } | null | undefined;
  if (typeof stored?.toMillis === "function") return stored.toMillis();
  if (typeof stored?.toDate === "function") return stored.toDate().getTime();
  return typeof value === "string" ? Date.parse(value) : NaN;
}
const jobCovered = (record: Data | null | undefined): boolean =>
  Boolean(record) && !isInternalTestJob(record) && termsCoverSiteRecord(record!.terms_acceptance?.terms_version);
/** The job was posted to companies: the automatic send began on it. */
const jobPosted = (record: Data): boolean => Boolean(record[AUTO_SEND_FANOUT_FIELD]) || typeof record[AUTO_SEND_FIELD]?.sentAtIso === "string";

/**
 * When the job first came under Terms that cover the site's record: the earliest `accepted_at` among its acceptances, the
 * current one and every earlier one kept (`terms_acceptance_earlier`, which only grows), whose version covers it. A later
 * acceptance never moves it. NaN when one of them has no readable time.
 */
export function coveredSinceMs(record: Data): number {
  const earlier = Array.isArray(record.terms_acceptance_earlier) ? record.terms_acceptance_earlier : [];
  const times = [record.terms_acceptance, ...earlier].filter(item => item && termsCoverSiteRecord(item.terms_version))
    .map(item => timeMs(item.accepted_at));
  return times.length && times.every(Number.isFinite) ? Math.min(...times) : NaN;
}

/**
 * The posted jobs of this job's proven poster, the job itself first, found by its proven keys and then by the keys of each
 * job found, internal test jobs out, at most `SITE_GROUP_SCAN_CAP` read. `complete`: the scan was not cut at its cap.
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
      for (const next of provenPosterKeys(data)) if (!keys.has(next)) { keys.add(next); queue.push(next); }
      if (jobPosted(data)) jobs.push({ id: doc.id, record: data });
    }
  }
  return { jobs, complete: !capped };
}

/**
 * One application as `looksWithinOf` reads it: `delayMs` from the application to the earlier of the site's first look and
 * its acceptance (null when neither happened), `waitingMs` from the application to now, and whether the answer is still an
 * application the site can accept (`open`).
 */
export interface ApplicationLook { delayMs: number | null; waitingMs: number; open: boolean }

/**
 * The label for how quickly the site looks at an application, or null. For each step of `ANSWER_SPEED_STEPS` in turn
 * (a day, three days, a week), the applications counted are those the site looked at or accepted (a delay of zero or
 * more; a look dated before the application is left out), and those still open to it and never looked at that have waited
 * at least that step. One never looked at that is no longer an application, or that has waited less than the step, is
 * left out of that step. The label is the first step with at least `ANSWER_SPEED_MIN_ANSWERED` counted, at least
 * `ANSWER_SPEED_MIN_SHARE` of them looked at within it.
 */
export function looksWithinOf(applications: readonly ApplicationLook[]): SiteLooksWithin | null {
  for (const step of ANSWER_SPEED_STEPS) {
    const windowMs = step.withinHours * HOUR_MS;
    const looked = applications.filter(item => item.delayMs !== null && item.delayMs >= 0);
    const waiting = applications.filter(item => item.delayMs === null && item.open && item.waitingMs >= windowMs);
    const counted = looked.length + waiting.length;
    if (counted < ANSWER_SPEED_MIN_ANSWERED) continue;
    if (looked.filter(item => item.delayMs! <= windowMs).length >= counted * ANSWER_SPEED_MIN_SHARE) return step.speed;
  }
  return null;
}

/** The record as counted now; throws when a read fails. */
async function countSiteRecord(requestId: string, nowMs: number): Promise<SiteRecord | null> {
  const store = db!;
  const record = (await store.collection(JOBS).doc(requestId).get()).data();
  if (!record || !jobCovered(record)) return null;
  const found = await postersJobs(requestId, record);
  const counted = found.jobs.filter(job => jobCovered(job.record));
  const created = counted.map(job => timeMs(job.record.createdAt));
  const sinceMs = found.complete && counted.length === found.jobs.length && created.every(Number.isFinite) ? Math.min(...created) : NaN;

  const [perJob, deployments] = await Promise.all([Promise.all(counted.map(async job => {
    const jobRef = store.collection(JOBS).doc(job.id);
    const [introductions, responses] = await Promise.all([jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).limit(READ_LIMIT).get(),
      jobRef.collection(RESPONSES).limit(READ_LIMIT).get()]);
    return { id: job.id, coveredSinceMs: coveredSinceMs(job.record),
      introductions: introductions.docs.map(doc => ({ companyId: doc.id, data: doc.data() as Data })),
      responses: responses.docs.map(doc => ({ companyId: doc.id, data: doc.data() as Data })) };
  })), siteAgreedCount(record)]);

  const met = new Set<string>();
  let visits = 0;
  const answered: Array<{ jobId: string; companyId: string; again: string; atMs: number }> = [];
  for (const job of perJob) for (const { companyId, data } of job.introductions) {
    if (!COMPANY_ID.test(companyId) || typeof data.cancelledAtIso === "string") continue;
    met.add(companyId);
    if (Number.isFinite(timeMs(data.progress?.visitAtIso))) visits += 1;
    // A job whose covering acceptance has no readable time: its answers are not counted.
    if (!found.complete || !Number.isFinite(job.coveredSinceMs)) continue;
    const reviews = sanitizeDeploymentReviews(data.deploymentReviews);
    if (!reviews.company || !reviewCompanyCounted(reviews.company.statementVersion) || !reviewRevealed(reviews, nowMs)) continue;
    const revealedMs = reviewRevealedAtMs(reviews, "company") ?? Infinity;
    // A job that came under covering Terms after the answer was revealed brings it in at that moment, at the end.
    answered.push({ jobId: job.id, companyId, again: reviews.company.again, atMs: Math.max(revealedMs, job.coveredSinceMs) });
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
  const applications: ApplicationLook[] = [];
  for (const job of perJob) {
    const acceptedMs = new Map(job.introductions.map(({ companyId, data }) => [companyId, timeMs(data.requestedAtIso)]));
    for (const { companyId, data } of job.responses) {
      const appliedMs = timeMs(data.firstAppliedAtIso);
      if (!COMPANY_ID.test(companyId) || !Number.isFinite(appliedMs) || appliedMs < since || appliedMs > nowMs) continue;
      const looked = [timeMs(data[SITE_SEEN_FIELD]), acceptedMs.get(companyId) ?? NaN].filter(Number.isFinite);
      applications.push({ delayMs: looked.length ? Math.min(...looked) - appliedMs : null, waitingMs: nowMs - appliedMs,
        open: INTRODUCIBLE_RESPONSE_STATES.includes(data.state) });
    }
  }
  const looksWithin = looksWithinOf(applications);

  return { jobsPosted: counted.length,
    ...(Number.isFinite(sinceMs) ? { sinceIso: new Date(sinceMs).toISOString().slice(0, 7) } : {}),
    companiesMet: met.size, visits, deployments,
    ...(looksWithin ? { looksWithin } : {}),
    ...(again.m >= MIN_ANSWERS_SHOWN ? { wouldWorkAgain: again } : {}) };
}

const kept = new Map<string, { read: SharedRead<SiteRecord | null>; nowMs: number }>();

/** The record of the site that posted this job, for an approved company reading it; null when the job's own Terms do not cover it. */
export async function siteRecordFor(requestId: string, now: () => Date = () => new Date()): Promise<SiteRecord | null> {
  if (!db) return null;
  const nowMs = now().getTime();
  // Nothing the 2026-12-10.1 Terms describe is shown before they take effect.
  if (nowMs < legalEffectiveAtMs(SITE_RECORD_VERSION)) return null;
  let entry = kept.get(requestId);
  if (!entry) {
    const created: { read: SharedRead<SiteRecord | null>; nowMs: number } = { nowMs, read: null as never };
    created.read = sharedRead(() => countSiteRecord(requestId, created.nowMs), SITE_RECORD_KEPT_MS);
    kept.set(requestId, created);
    entry = created;
  }
  entry.nowMs = nowMs;
  try {
    return await entry.read.get(nowMs);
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
