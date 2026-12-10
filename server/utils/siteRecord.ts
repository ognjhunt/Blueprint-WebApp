/**
 * A site's record on Blueprint, for an approved deployment company reading one of its jobs (spec 2026-12-09, "The site
 * profile comes back"; the shape and the words in `client/src/lib/siteRecord.ts`).
 *
 * - Only once the Terms that describe it are in force (`legalEffectiveAtMs(SITE_RECORD_VERSION)`), only where the job being
 *   read was posted under such Terms, and never on an internal test job. "Posted under" is the job's first recorded
 *   acceptance (`firstAcceptanceOf`, among `terms_acceptance` and `terms_acceptance_earlier`): coverage is decided once and
 *   never changes, whatever the job records later (fix wave 2, F3: the agent's reading of the Terms' words "the jobs you
 *   post under these Terms").
 * - Counted jobs: the jobs of the same proven poster (`provenPosterKeys`, the key rule of `loadListedSiteGroup`) that were
 *   posted to companies (the automatic send began: `company_auto_send`), listed, withdrawn and closed alike, each itself
 *   under such Terms, internal test jobs out, at most `SITE_GROUP_SCAN_CAP` read; the job being read always counts. A draft
 *   never sent is not a job posted. The month of the first only when every posted job of the poster that was found is
 *   counted.
 * - Companies met (an introduction that stands, each company once), the site visits the site marked, and deployments agreed
 *   on the counted jobs (`siteAgreedJobIds`): all four numbers count the same jobs.
 * - No "would work with them again" count in this build (re-review R-C1, 2026-12-09): the set of jobs counted can grow when
 *   a poster's keys join two sets of jobs, and a count of answers could then let one company work out another's. This
 *   module reads no company's answer to the end questions.
 * - "Usually looks at an application within …" (`looksWithinOf`): from the site's first look at an application
 *   (`siteSeenAtIso`, written once by `siteSawApplication.ts`) or its acceptance, whichever is earlier. A never-seen
 *   application is left out when it arrived before its job first came under covering Terms (`coveredSinceMs`; no mark was
 *   set for it then) or when its job is withdrawn or closed (the site's page records no look there). Nothing is written
 *   here.
 *
 * The result holds numbers, one month and one label only: no name, address, email, job id or company id, and never one
 * company's answer. A read that fails gives no record (null), never a zero that was not counted. The record is the same
 * for every reader, so it is kept per job for `SITE_RECORD_KEPT_MS`, then dropped on the next read of any job; a failed
 * read is not kept.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { SITE_RECORD_VERSION, legalEffectiveAtMs, termsCoverSiteRecord } from "../../client/src/lib/legalAcceptance";
import { INTRODUCIBLE_RESPONSE_STATES } from "../../client/src/lib/companyResponses";
import { siteHasForOffer, type SiteHas } from "../../client/src/lib/siteFactsForOffer";
import type { SiteLooksWithin, SiteRecord } from "../../client/src/lib/siteRecord";
import { isInternalTestJob } from "./internalTestJob";
import { INTRODUCTIONS_SUBCOLLECTION } from "./introductionRecord";
import { SITE_GROUP_SCAN_CAP, jobsWithKey, provenPosterKeys } from "./sitePoster";
import { ANSWER_SPEED_MIN_ANSWERED, ANSWER_SPEED_MIN_SHARE, ANSWER_SPEED_STEPS, ANSWER_SPEED_WINDOW_DAYS } from "./companyAnswerSpeed";
import { siteAgreedJobIds } from "./finalTerms";
import { forgetWithSharedReads } from "./sharedRead";
import { closedBySite } from "./teamJobAccess";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";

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
const isAcceptance = (item: unknown): item is Data => Boolean(item) && typeof item === "object" && !Array.isArray(item);
/**
 * The job's first recorded Terms acceptance, the one it was posted under: the earliest `accepted_at` among the current one
 * and each earlier one kept (`terms_acceptance_earlier`, which only grows, oldest first). Where a time cannot be read, the
 * oldest by position: the first kept earlier one when there is one, else the current one. Null with none.
 */
export function firstAcceptanceOf(record: Data): Data | null {
  const earlier = (Array.isArray(record.terms_acceptance_earlier) ? record.terms_acceptance_earlier : []).filter(isAcceptance);
  const all = [...earlier, ...(isAcceptance(record.terms_acceptance) ? [record.terms_acceptance] : [])];
  if (!all.length) return null;
  const times = all.map(item => timeMs(item.accepted_at));
  if (!times.every(Number.isFinite)) return all[0];
  // The earliest time; on a tie, the first by position.
  return all.reduce((first, item, index) => times[index] < timeMs(first.accepted_at) ? item : first, all[0]);
}
/** The job was posted under Terms that cover the site's record: its first recorded acceptance says so. Decided once. */
const jobCovered = (record: Data | null | undefined): boolean =>
  Boolean(record) && !isInternalTestJob(record) && termsCoverSiteRecord(firstAcceptanceOf(record!)?.terms_version);
/** The site withdrew or closed the job (as `finalTerms.ts` `withdrawn` and the listing's own close read it). */
const jobEnded = (record: Data): boolean => Boolean(record.capture_withdrawal) || projectWebsiteCaptureRights(record).consent_revoked
  || closedBySite(record) || record.workspace_task?.archived === true;
/** The job was posted to companies: the automatic send began on it. */
const jobPosted = (record: Data): boolean => Boolean(record[AUTO_SEND_FANOUT_FIELD]) || typeof record[AUTO_SEND_FIELD]?.sentAtIso === "string";

/**
 * When the job came under Terms that cover the site's record: the time of its first recorded acceptance, when that one covers
 * it. A later acceptance never moves it. NaN when it is not covered or the time cannot be read.
 */
export function coveredSinceMs(record: Data): number {
  const first = firstAcceptanceOf(record);
  return first && termsCoverSiteRecord(first.terms_version) ? timeMs(first.accepted_at) : NaN;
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

  const [perJob, agreedJobIds] = await Promise.all([Promise.all(counted.map(async job => {
    const jobRef = store.collection(JOBS).doc(job.id);
    const [introductions, responses] = await Promise.all([jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).limit(READ_LIMIT).get(),
      jobRef.collection(RESPONSES).limit(READ_LIMIT).get()]);
    return { id: job.id, coveredSinceMs: coveredSinceMs(job.record), ended: jobEnded(job.record),
      introductions: introductions.docs.map(doc => ({ companyId: doc.id, data: doc.data() as Data })),
      responses: responses.docs.map(doc => ({ companyId: doc.id, data: doc.data() as Data })) };
  })), siteAgreedJobIds(record)]);
  const countedIds = new Set(counted.map(job => job.id));
  const deployments = agreedJobIds.filter(id => countedIds.has(id)).length;

  const met = new Set<string>();
  let visits = 0;
  for (const job of perJob) for (const { companyId, data } of job.introductions) {
    if (!COMPANY_ID.test(companyId) || typeof data.cancelledAtIso === "string") continue;
    met.add(companyId);
    if (Number.isFinite(timeMs(data.progress?.visitAtIso))) visits += 1;
  }

  const since = nowMs - ANSWER_SPEED_WINDOW_DAYS * 24 * HOUR_MS;
  const applications: ApplicationLook[] = [];
  for (const job of perJob) {
    const acceptedMs = new Map(job.introductions.map(({ companyId, data }) => [companyId, timeMs(data.requestedAtIso)]));
    for (const { companyId, data } of job.responses) {
      const appliedMs = timeMs(data.firstAppliedAtIso);
      if (!COMPANY_ID.test(companyId) || !Number.isFinite(appliedMs) || appliedMs < since || appliedMs > nowMs) continue;
      const looked = [timeMs(data[SITE_SEEN_FIELD]), acceptedMs.get(companyId) ?? NaN].filter(Number.isFinite);
      // Never seen, on a job the site's page records no look for: from before the job was covered (no mark was set for it;
      // an unreadable cover time counts as that), or on a job withdrawn or closed. Left out, not counted as not looked at.
      if (!looked.length && (job.ended || !(appliedMs >= job.coveredSinceMs))) continue;
      applications.push({ delayMs: looked.length ? Math.min(...looked) - appliedMs : null, waitingMs: nowMs - appliedMs,
        open: INTRODUCIBLE_RESPONSE_STATES.includes(data.state) });
    }
  }
  const looksWithin = looksWithinOf(applications);

  return { jobsPosted: counted.length,
    ...(Number.isFinite(sinceMs) ? { sinceIso: new Date(sinceMs).toISOString().slice(0, 7) } : {}),
    companiesMet: met.size, visits, deployments,
    ...(looksWithin ? { looksWithin } : {}) };
}

/** One job's record as counted, for every reader, from `atMs`; a read in flight is shared. */
const kept = new Map<string, { atMs: number; value: Promise<SiteRecord | null> }>();
forgetWithSharedReads(() => kept.clear());

/** How many jobs' records are kept now (for tests). */
export function siteRecordsKept(): number {
  return kept.size;
}

/** The kept record of this job while younger than `SITE_RECORD_KEPT_MS`, else a new count; every older one is dropped first. */
function keptRecord(requestId: string, nowMs: number): Promise<SiteRecord | null> {
  for (const [id, entry] of kept) if (nowMs - entry.atMs >= SITE_RECORD_KEPT_MS || nowMs < entry.atMs) kept.delete(id);
  const current = kept.get(requestId);
  if (current) return current.value;
  const entry = { atMs: nowMs, value: Promise.resolve().then(() => countSiteRecord(requestId, nowMs)) };
  kept.set(requestId, entry);
  // A failed read is not kept: the next reader counts again. Each reader still gets the failure.
  entry.value.catch(() => { if (kept.get(requestId) === entry) kept.delete(requestId); });
  return entry.value;
}

/** The record of the site that posted this job, for an approved company reading it; null when the job's own Terms do not cover it. */
export async function siteRecordFor(requestId: string, now: () => Date = () => new Date()): Promise<SiteRecord | null> {
  if (!db) return null;
  const nowMs = now().getTime();
  // Nothing the 2026-12-10.1 Terms describe is shown before they take effect.
  if (nowMs < legalEffectiveAtMs(SITE_RECORD_VERSION)) return null;
  try {
    return await keptRecord(requestId, nowMs);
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
