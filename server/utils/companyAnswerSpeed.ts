/**
 * How fast a company answers a site's "Ask to meet" (owner, 2026-12-07; as Indeed's Responsive Employer badge and
 * LinkedIn's "Review time"): one label on the company's offer card and applicant card, earned from Blueprint's own
 * records of the last `ANSWER_SPEED_WINDOW_DAYS` days, never a figure, never a count.
 *
 * A request counts as answered when it ends in a confirmation, a question or Not a fit. Its time is from the site's
 * request to the company's answer: `decidedAtIso` for a confirmation the company pressed, the company's own answer's
 * `updatedAtIso` for a question or Not a fit given after the request. Left out of the measure, both ways: an offer the
 * company sent first (the site never asked), a confirmation by the company's standing agreement (`auto`) or by an
 * application it had already given (`applied`), a refused introduction, and a request still waiting. An unanswered request
 * counts only once it has ended (`pilotRequestWaits.ts`).
 *
 * A label only with at least `ANSWER_SPEED_MIN_ANSWERED` answered requests in the window, at least half of the settled
 * requests (answered or ended) answered, and a median within a week. The label is the first of a day, three days, a week
 * that the median fits. The waits are read by company (`pilotRequestWaits`, equality query, paged by document id), kept in this process for
 * `ANSWER_SPEED_KEPT_MS`; a read that fails shows no label.
 */
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { sharedRead, type SharedRead } from "./sharedRead";

export const ANSWER_SPEED_WINDOW_DAYS = 90;
export const ANSWER_SPEED_MIN_ANSWERED = 3;
export const ANSWER_SPEED_MIN_SHARE = 0.5;
export const ANSWER_SPEED_KEPT_MS = 30 * 60 * 1000;
/** One page of the company's waits; every page is read. */
const WAIT_PAGE_SIZE = 500;
const HOUR_MS = 60 * 60 * 1000;
export type AnswerSpeed = "day" | "three_days" | "week";
/** The labels in the order of the thresholds: the median must be within the hours. */
export const ANSWER_SPEED_STEPS: ReadonlyArray<{ speed: AnswerSpeed; withinHours: number }> = [
  { speed: "day", withinHours: 24 }, { speed: "three_days", withinHours: 72 }, { speed: "week", withinHours: 7 * 24 }];

/** The label for a company's settled requests, or null: too few answered, under half answered, or slower than a week. */
export function answerSpeedOf(answeredMs: readonly number[], endedUnanswered: number): AnswerSpeed | null {
  const answered = answeredMs.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (answered.length < ANSWER_SPEED_MIN_ANSWERED) return null;
  if (answered.length / (answered.length + Math.max(0, endedUnanswered)) < ANSWER_SPEED_MIN_SHARE) return null;
  const middle = answered.length >> 1;
  const median = answered.length % 2 ? answered[middle] : (answered[middle - 1] + answered[middle]) / 2;
  return ANSWER_SPEED_STEPS.find(step => median <= step.withinHours * HOUR_MS)?.speed ?? null;
}

type Data = Record<string, any>;
const atMs = (value: unknown) => typeof value === "string" ? Date.parse(value) : NaN;

/** One request's settled outcome: how long the company took, "ended" when it never answered, or null when it is not counted. */
export function requestOutcomeOf(request: Data | undefined, answer: Data | undefined): number | "ended" | null {
  const asked = atMs(request?.requestedAtIso);
  if (!request || !Number.isFinite(asked) || request.origin === "company") return null;
  if (request.state === "ended") return "ended";
  if (request.state === "confirmed") {
    if (request.auto === true || request.applied === true) return null;
    const decided = atMs(request.decidedAtIso);
    return Number.isFinite(decided) && decided >= asked ? decided - asked : null;
  }
  if (request.state === "refused") return null;
  const answeredAt = atMs(answer?.updatedAtIso);
  return (answer?.state === "declined" || answer?.state === "needs_something") && Number.isFinite(answeredAt) && answeredAt >= asked
    ? answeredAt - asked : null;
}

async function readSpeed(companyId: string, nowMs: number): Promise<AnswerSpeed | null> {
  if (!db) return null;
  const store = db;
  const [{ PILOT_REQUESTS_COLLECTION }, { COMPANY_RESPONSES_COLLECTION }, { PILOT_REQUEST_WAITS }] = await Promise.all([
    import("./pilotOffers"), import("./jobCompanies"), import("./pilotRequestWaits")]);
  const since = nowMs - ANSWER_SPEED_WINDOW_DAYS * 24 * HOUR_MS;
  // Every wait of the company, in document-id order (equality plus id order needs no composite index), then the window.
  const all: Data[] = [];
  let last: string | null = null;
  for (;;) {
    let query = store.collection(PILOT_REQUEST_WAITS).where("companyId", "==", companyId)
      .orderBy(admin.firestore.FieldPath.documentId()).limit(WAIT_PAGE_SIZE);
    if (last !== null) query = query.startAfter(last);
    const page = (await query.get()).docs;
    for (const doc of page) all.push(doc.data());
    if (page.length < WAIT_PAGE_SIZE) break;
    last = page[page.length - 1].id;
  }
  const waits = all.filter(wait => atMs(wait.requestedAtIso) >= since && typeof wait.jobId === "string" && wait.jobId);
  if (waits.length === 0) return null;
  const jobs = store.collection("inboundRequests");
  const refs = waits.flatMap(wait => [jobs.doc(wait.jobId).collection(PILOT_REQUESTS_COLLECTION).doc(companyId),
    jobs.doc(wait.jobId).collection(COMPANY_RESPONSES_COLLECTION).doc(companyId)]);
  const docs = await store.getAll(...refs);
  const answered: number[] = [];
  let ended = 0;
  for (let i = 0; i < waits.length; i += 1) {
    const request = docs[2 * i].data(), answer = docs[2 * i + 1].data();
    // The wait's own request: a request the site asked again later is another wait's.
    if (request?.requestedAtIso !== waits[i].requestedAtIso) continue;
    const outcome = requestOutcomeOf(request, answer);
    if (outcome === "ended") ended += 1; else if (outcome !== null) answered.push(outcome);
  }
  return answerSpeedOf(answered, ended);
}

const kept = new Map<string, SharedRead<AnswerSpeed | null>>();

/** The company's label now, or null. Never throws. */
export async function companyAnswerSpeed(companyId: string, nowMs = Date.now()): Promise<AnswerSpeed | null> {
  let read = kept.get(companyId);
  if (!read) { read = sharedRead(() => readSpeed(companyId, Date.now()), ANSWER_SPEED_KEPT_MS); kept.set(companyId, read); }
  return read.get(nowMs).catch(() => null);
}
