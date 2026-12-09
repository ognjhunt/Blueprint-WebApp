/**
 * When an outcome question is owed (PACKAGE_E E8), as pure rules plus the dispatch check the outbox
 * runs before it sends one. Kept apart from `jobOutcomes.ts` so `captureOutbox.ts` can import the
 * check without an import cycle.
 *
 * A question is owed 14, 45 and 90 days after the introduction (the dates `AGENTS.md` states), once per side per date,
 * and never after day 90. A date's question is skipped (design "Emails", 2026-12-09) once final terms are agreed on the
 * introduction (the record takes over), or for a side that recorded anything, an answer or a mark, since the previous
 * date (`outcomeQuestionDayApplies`); a skipped question is never sent later;
 * none to a side once it answered "Not going ahead" (or, while it was offered, "Installed") itself (the other side's
 * answer never ends its questions), and none queued after the site withdrew ("Stop using my video"); the company's
 * questions already queued then still go (G-11, owner, 2026-11-30), the site's do not. A site closing its job, or the job
 * leaving the companies' list, does not end them: the introduction was already made.
 *
 * An internal test job (owner, 2026-11-25) takes questions only about its introduction to Blueprint's internal test
 * company (`introductionTakesOutcomeQuestions`); both sides of that introduction are the internal test inbox, and the
 * outbox delivers a test job's question to that inbox only (`internalTestRowMayBeDelivered`). An answer is never a
 * billable event and changes none.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { FINAL_OUTCOME_STATES, isNotGoingAheadReason, isOutcomeState, type NotGoingAheadReason,
  type OutcomeState } from "../../client/src/lib/jobOutcomeStates";
import { isStoppedEarlyReason, isStoppedEnding, type StoppedEarlyReason, type StoppedEnding } from "../../client/src/lib/deploymentRecord";
import { isApprovedDeploymentCompanyRecord } from "./companyTerms";
import { reviewDueAtMs } from "./deploymentReviews";
import { storedVersionsOf } from "./finalTermsRecord";
import { isInternalTestPair } from "./internalTestCompany";
import { isInternalTestJob } from "./internalTestJob";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import type { OutcomeSide } from "./jobOutcomeToken";

export const JOB_OUTCOME_QUESTION_KIND = "job_outcome_question" as const;
export const OUTCOME_QUESTION_DAYS = [14, 45, 90] as const;
export type OutcomeQuestionDay = (typeof OUTCOME_QUESTION_DAYS)[number];
export const INTRODUCTIONS_SUBCOLLECTION = "introductions";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * One recorded answer. `reason` only on "Not going ahead", and only when the side chose one (`NOT_GOING_AHEAD_REASONS`).
 * `ending` only on "Robot stopped" under `.2` final terms, and `stoppedReason` only with the ending "early"
 * (`deploymentRecord.ts`).
 */
export interface OutcomeRecord { by: OutcomeSide; state: OutcomeState; atIso: string; reason?: NotGoingAheadReason;
  ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason }

/** The fields of an introduction (E6) this module reads. */
export interface IntroductionLike {
  requestedAtIso?: unknown;
  siteShared?: unknown;
  companyShared?: unknown;
  outcomes?: unknown;
  /** Set when the introduction was cancelled at dispatch (G3): neither side is asked anything about it. */
  cancelledAtIso?: unknown;
  /** Final terms (`finalTermsRecord.ts`): once a version is agreed, no calendar question is asked. */
  finalTerms?: unknown;
}

/** The recorded answers that are well formed, in the order they were recorded. */
export function outcomesOf(introduction: IntroductionLike | null | undefined): OutcomeRecord[] {
  const list = Array.isArray(introduction?.outcomes) ? introduction!.outcomes as unknown[] : [];
  return list.filter((item): item is OutcomeRecord => Boolean(item) && typeof item === "object"
    && ((item as OutcomeRecord).by === "site" || (item as OutcomeRecord).by === "company")
    && isOutcomeState((item as OutcomeRecord).state) && typeof (item as OutcomeRecord).atIso === "string")
    // Only these fields: the stored link digest (one record per link) is never read back out.
    .map(item => ({ by: item.by, state: item.state, atIso: item.atIso,
      ...(item.state === "not_going_ahead" && isNotGoingAheadReason(item.reason) ? { reason: item.reason } : {}),
      ...stoppedFieldsOf(item) }));
}

/** How a stopped deployment ended, as a record keeps it: only on "Robot stopped", and a reason only after "early". */
export function stoppedFieldsOf(item: { state: OutcomeState; ending?: unknown; stoppedReason?: unknown }):
  { ending?: StoppedEnding; stoppedReason?: StoppedEarlyReason } {
  if (item.state !== "robot_stopped" || !isStoppedEnding(item.ending)) return {};
  return { ending: item.ending, ...(item.ending === "early" && isStoppedEarlyReason(item.stoppedReason) ? { stoppedReason: item.stoppedReason } : {}) };
}

/** The introduction's latest answer from either side (a later entry wins a tie on time), or null. */
export function latestAnswerOf(introduction: IntroductionLike | null | undefined): OutcomeRecord | null {
  let latest: OutcomeRecord | null = null;
  for (const record of outcomesOf(introduction))
    if (!latest || Date.parse(record.atIso) >= Date.parse(latest.atIso)) latest = record;
  return latest;
}

/** The introduction's start: the instant the site and the company agreed to meet, which the question days count from. */
function introductionStartMs(introduction: IntroductionLike | null | undefined): number {
  return typeof introduction?.requestedAtIso === "string" ? Date.parse(introduction.requestedAtIso) : NaN;
}

/**
 * This side's question for this date may go: no final terms are agreed on the introduction, under any statement version
 * (the record takes over), and the side has recorded nothing, from the page or an email, since the previous question's
 * date (for day 14, since they agreed to meet). Read as the introduction is now: a question queued before is dropped at
 * the outbox when either becomes true.
 */
export function outcomeQuestionDayApplies(introduction: IntroductionLike | null | undefined, side: OutcomeSide,
  day: OutcomeQuestionDay): boolean {
  if (storedVersionsOf(introduction as Record<string, unknown> | null | undefined).some(version => version.status === "agreed")) return false;
  const index = OUTCOME_QUESTION_DAYS.indexOf(day);
  const sinceMs = introductionStartMs(introduction) + (index > 0 ? OUTCOME_QUESTION_DAYS[index - 1] : 0) * DAY_MS;
  return !outcomesOf(introduction).some(record => record.by === side && Date.parse(record.atIso) >= sinceMs);
}

/**
 * Nothing more is asked of this side: it said "Not going ahead" (or "Installed", while offered) itself, or the
 * introduction was cancelled. Each side's questions end on its own answer, never on the other side's (stress test round 2, 2026-11-24:
 * a company's "Not going ahead" on day 14 threw away the site's "Installed" and its day-45 and day-90 questions).
 */
export function outcomeQuestionsEnded(introduction: IntroductionLike | null | undefined, side: OutcomeSide): boolean {
  if (typeof introduction?.cancelledAtIso === "string") return true;
  return outcomesOf(introduction).some(record => record.by === side && FINAL_OUTCOME_STATES.has(record.state));
}

/**
 * The question owed to this side now: the latest of 14, 45 and 90 days that has passed since the introduction, when it
 * applies (`outcomeQuestionDayApplies`), or null. A date missed by the sweep, or skipped, is not asked late once a later
 * one is due, so a side never gets two questions at once and a skipped question is never sent.
 */
export function dueOutcomeQuestionDay(introduction: IntroductionLike | null | undefined, nowMs: number,
  side: OutcomeSide): OutcomeQuestionDay | null {
  if (outcomeQuestionsEnded(introduction, side)) return null;
  const startMs = introductionStartMs(introduction);
  if (!Number.isFinite(startMs)) return null;
  let due: OutcomeQuestionDay | null = null;
  for (const day of OUTCOME_QUESTION_DAYS) if (nowMs >= startMs + day * DAY_MS) due = day;
  return due !== null && outcomeQuestionDayApplies(introduction, side, due) ? due : null;
}

/**
 * The next moment after `afterMs` that one of these introductions is owed a question: the next of its 14, 45 and 90 days
 * for each side still asked that applies as the introduction is now, or the agreed end of `.2` terms while a side has
 * neither answered nor been asked the end questions (`reviewDueAtMs`, `deploymentReviews.ts`). Null when none is left.
 * The sweep reads a job again only then (`OUTCOME_QUESTIONS_DUE_FIELD`).
 */
export function nextOutcomeQuestionDueAtMs(introductions: ReadonlyArray<IntroductionLike | null | undefined>, afterMs: number): number | null {
  let next: number | null = null;
  for (const introduction of introductions) {
    const endMs = reviewDueAtMs(introduction as Record<string, unknown> | null | undefined);
    if (endMs !== null && endMs > afterMs && (next === null || endMs < next)) next = endMs;
    const startMs = introductionStartMs(introduction);
    if (!Number.isFinite(startMs)) continue;
    for (const side of ["site", "company"] as const) {
      if (outcomeQuestionsEnded(introduction, side)) continue;
      const day = OUTCOME_QUESTION_DAYS.find(candidate => startMs + candidate * DAY_MS > afterMs
        && outcomeQuestionDayApplies(introduction, side, candidate));
      if (day !== undefined && (next === null || startMs + day * DAY_MS < next)) next = startMs + day * DAY_MS;
    }
  }
  return next;
}

/**
 * The job's due time once an introduction is made at `requestedAtMs`: its first question's day, or sooner if another
 * introduction is owed one first. A job whose due time was never written (made before it existed) is due at once, so the
 * sweep reads every introduction on it.
 */
export function outcomeQuestionsDueOnIntroduction(stored: unknown, requestedAtMs: number): number {
  const first = requestedAtMs + OUTCOME_QUESTION_DAYS[0] * DAY_MS;
  if (typeof stored === "number" && Number.isFinite(stored)) return Math.min(stored, first);
  return stored === null ? first : requestedAtMs;
}

/**
 * The job still takes questions: it exists, is not an internal test job, and the site has not withdrawn (a privacy stop). Whether companies
 * can still see the job does not matter here: closing it, a hold or an authority end leaves the questions owed. An
 * internal test job's introduction to the internal test company is decided by `introductionTakesOutcomeQuestions`.
 */
export async function jobTakesOutcomeQuestions(_requestId: string, record: Record<string, unknown> | null | undefined,
  _tx?: FirebaseFirestore.Transaction): Promise<boolean> {
  if (!record || isInternalTestJob(record)) return false;
  return !projectWebsiteCaptureRights(record).consent_revoked && !record.capture_withdrawal;
}

/**
 * The introduction to this company takes questions: on a real job, whenever the job does (`jobTakesOutcomeQuestions`);
 * on an internal test job, only when the company is Blueprint's internal test company (the pair, `isInternalTestPair`)
 * and the job is not withdrawn. `company` is the company's access record.
 */
export function introductionTakesOutcomeQuestions(record: Record<string, unknown> | null | undefined, companyId: string,
  company: Record<string, unknown> | null | undefined): boolean {
  if (!record || projectWebsiteCaptureRights(record).consent_revoked || record.capture_withdrawal) return false;
  return !isInternalTestJob(record) || isInternalTestPair(companyId, company, record);
}

/** The outbox document id of one question: fixed by job, company, side and date, so it is queued once. */
export function outcomeQuestionKey(requestId: string, companyId: string, side: OutcomeSide, day: OutcomeQuestionDay): string {
  return `job-outcome-question:${requestId}:${companyId}:${side}:d${day}`;
}

/**
 * The site's one email for a round that asks about several introductions on one job (owner-approved 2026-11-30, X-3): its
 * id is fixed by the job and the set of introductions and dates it asks about (`outcomeRound` on its row), so it is
 * queued once. A round about one introduction keeps that introduction's own key (`outcomeQuestionKey`).
 */
export function siteOutcomeRoundKey(requestId: string, round: ReadonlyArray<{ companyId: string; day: OutcomeQuestionDay }>): string {
  const set = round.map(item => `${item.companyId}:d${item.day}`).sort().join("\n");
  return `job-outcome-question:${requestId}:site-round:${createHash("sha256").update(set).digest("hex").slice(0, 32)}`;
}
export function isSiteOutcomeRoundKey(requestId: string, key: string): boolean {
  return /^[a-f0-9]{32}$/.test(key.slice(`job-outcome-question:${requestId}:site-round:`.length))
    && key.startsWith(`job-outcome-question:${requestId}:site-round:`);
}
/** A round row's introductions and dates, as written on it; only well-formed entries. */
export function outcomeRoundOf(value: unknown): Array<{ companyId: string; day: OutcomeQuestionDay }> {
  return (Array.isArray(value) ? value : []).filter((item): item is { companyId: string; day: OutcomeQuestionDay } =>
    Boolean(item) && typeof item.companyId === "string" && item.companyId.length > 0 && !item.companyId.includes("/")
    && (OUTCOME_QUESTION_DAYS as readonly number[]).includes(item.day));
}

/** The company and side a stored key names, given the job it was queued for. */
export function parseOutcomeQuestionKey(requestId: string, key: string): { companyId: string; side: OutcomeSide; day: OutcomeQuestionDay } | null {
  const prefix = `job-outcome-question:${requestId}:`;
  if (!key.startsWith(prefix)) return null;
  // A day-180 key stored while that question was built (removed 2026-12-09) matches nothing: it is not current.
  const match = /^(.+):(site|company):d(14|45|90)$/.exec(key.slice(prefix.length));
  if (!match || match[1].includes("/")) return null;
  return { companyId: match[1], side: match[2] as OutcomeSide, day: Number(match[3]) as OutcomeQuestionDay };
}

/**
 * The outbox's check before it sends a row: true for every other kind; for an outcome question, true
 * only while the introduction exists and the side it goes to has given no final answer; to the site, only while it has
 * not withdrawn; to the company, only while it is an approved deployment company. On an internal test job, only for its
 * introduction to the internal test company (both sides).
 */
export async function outcomeQuestionIsCurrent(entry: { kind: string; requestId: string; idempotencyKey?: string; outcomeRound?: unknown },
  tx?: FirebaseFirestore.Transaction): Promise<boolean> {
  if (entry.kind !== JOB_OUTCOME_QUESTION_KIND) return true;
  // The site's one email about several introductions (X-3): while the site may still be asked, and at least one of them
  // still takes its questions (an answer on a link of one that ended records nothing more, as for its own email).
  if (entry.idempotencyKey && isSiteOutcomeRoundKey(entry.requestId, entry.idempotencyKey)) {
    if (!db) throw new Error("job_outcome_store_unavailable");
    const round = outcomeRoundOf(entry.outcomeRound);
    if (!round.length || siteOutcomeRoundKey(entry.requestId, round) !== entry.idempotencyKey) return false;
    const jobRef = db.collection("inboundRequests").doc(entry.requestId);
    const job = tx ? await tx.get(jobRef) : await jobRef.get();
    const record = job.exists ? job.data() as Record<string, unknown> : null;
    if (!await jobTakesOutcomeQuestions(entry.requestId, record, tx)) return false;
    for (const { companyId, day } of round) {
      const introRef = jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).doc(companyId);
      const intro = tx ? await tx.get(introRef) : await introRef.get();
      const data = intro.data() as IntroductionLike | undefined;
      if (intro.exists && !outcomeQuestionsEnded(data, "site") && outcomeQuestionDayApplies(data, "site", day)) return true;
    }
    return false;
  }
  const parsed = entry.idempotencyKey ? parseOutcomeQuestionKey(entry.requestId, entry.idempotencyKey) : null;
  if (!parsed) return false;
  if (!db) throw new Error("job_outcome_store_unavailable");
  const jobRef = db.collection("inboundRequests").doc(entry.requestId);
  const introRef = jobRef.collection(INTRODUCTIONS_SUBCOLLECTION).doc(parsed.companyId);
  const [job, intro] = tx ? [await tx.get(jobRef), await tx.get(introRef)] : [await jobRef.get(), await introRef.get()];
  if (!job.exists || !intro.exists) return false;
  const record = job.data() as Record<string, unknown>;
  const testJob = isInternalTestJob(record);
  if (parsed.side === "company" || testJob) {
    // A company is asked only while it is still an approved deployment company. A stale Terms acceptance does not
    // stop the question: it is about an introduction already made (planner, 19:50Z, G4). The site's questions are
    // unaffected by the company's state, but on a test job either side is asked only about the internal test company.
    const companyRef = db.collection("robotTeamAccess").doc(parsed.companyId);
    const company = tx ? await tx.get(companyRef) : await companyRef.get();
    const companyRecord = company.exists ? company.data() as Record<string, unknown> : null;
    if (testJob) return introductionTakesOutcomeQuestions(record, parsed.companyId, companyRecord)
      && !outcomeQuestionsEnded(intro.data() as IntroductionLike, parsed.side);
    if (!isApprovedDeploymentCompanyRecord(companyRecord)) return false;
  }
  // After the site withdraws its job, the site is asked nothing more; a question already queued to the company about the
  // introduction already made still goes (G-11, owner, 2026-11-30): the company holds the site's details already, and its
  // answer is recorded (`recordOutcomeAnswer`). None is queued after the withdrawal (`introductionTakesOutcomeQuestions`).
  if (parsed.side === "site" && !await jobTakesOutcomeQuestions(entry.requestId, record, tx)) return false;
  // Not after terms are agreed, nor once this side recorded something since the previous date.
  return !outcomeQuestionsEnded(intro.data() as IntroductionLike, parsed.side)
    && outcomeQuestionDayApplies(intro.data() as IntroductionLike, parsed.side, parsed.day);
}
