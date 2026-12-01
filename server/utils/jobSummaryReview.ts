/**
 * The summary line's check by a second small model (owner, 2026-12-01: "some of the icons on the cards seem 'off'
 * (itself until 5am — like whats going on here) — we should be using AI/agents wherever possible / for checking as well
 * as doing work"). The picker (`job_summary_line`) picks up to four chips out of the site's sentence and plain code keeps
 * the ones that are the site's own words and read as short labels (`jobSummaryCheck`). Then this reviewer
 * (`job_summary_review`, `server/agents/tasks/job-summary-review.ts`) reads the same text and those chips and says, for
 * each, whether it reads as a sensible short label for what it claims to be, with a one-line reason. Plain code drops
 * each chip it rejects, and the whole summary when it rejects the action or the item (`applySummaryReview`).
 *
 * Privacy (a hard stop). It reads only what the picker read, the sentence exactly as a deployment company already reads
 * it (after the name check), and the chips plain code kept from it, which are words of that text; before the call the
 * job is read again, and the call is made only while the job is listed, that is still the text a company reads and the
 * site has not removed its summary (`stillCurrent`). Its reasons are stored for staff in one line, and a reason holding a
 * contact detail or a detail the screening takes out is stored as withheld.
 *
 * Money (a hard stop). Before the call, its most possible cost is held against the job's one $40 cap with every ledger
 * of the job counted (`holdJobLaneSpend`), and settled at the cost the run reports, or whole when that cannot be told (a
 * throw, or past the deadline). At most one review per pick (`jobSummaryLine.ts` runs it once, after a pick plain code
 * kept), so at most `SUMMARY_LINE_PASSES_PER_JOB` reviews per job, and never for a summary only read from the store.
 *
 * Fail-safe: when the reviewer is off (`BLUEPRINT_JOB_SUMMARY_REVIEW` set to exactly `off`), has no model, its call is
 * over the cap, throws, does not answer, answers past `SUMMARY_REVIEW_DEADLINE_MS` or answers in a shape plain code
 * cannot read, the plain-code result stands: a summary is never dropped because the reviewer is unavailable. Each result
 * is stored with the summary (`StoredSummaryReview`), where staff see what was checked and why a chip went.
 */
import { containsContactDetails, identifyingDetailsRemoved, type KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import type { JobSummaryFields } from "../../client/src/lib/jobSummaryLine";
import { logger } from "../logger";

export const SUMMARY_REVIEW_SCHEMA = "job-summary-review.v1" as const;
/** How long the reviewer's call may take; past it the plain-code result stands and the call's hold is settled whole. */
export const SUMMARY_REVIEW_DEADLINE_MS = 15_000;
/** The longest reason kept, in characters, on one line. */
export const SUMMARY_REVIEW_REASON_MAX = 160;
export const SUMMARY_REVIEW_REASON_WITHHELD = "(withheld: the reason held a detail the screening takes out)";

type Slot = keyof JobSummaryFields;
const SLOTS: readonly Slot[] = ["action", "item", "from", "to"];

export type SummaryReviewVerdict = { sensible: boolean; reason: string };
export type SummaryReviewVerdicts = Partial<Record<Slot, SummaryReviewVerdict>>;
/**
 * How a review ended: `reviewed` (verdicts read; `rejected` names the chips dropped), or why the plain-code result stands:
 * `off`, `not_configured` (no model the policy permits, or a scripted pick with no scripted reviewer), `not_current` (the
 * job or its text changed before the call), `limit` (the job's cap left no room), `error`, `timeout`, `no_answer`, or
 * `unusable` (an answer without a yes or no for every chip).
 */
export type SummaryReviewStatus = "reviewed" | "off" | "not_configured" | "not_current" | "limit" | "error" | "timeout"
  | "no_answer" | "unusable";

/** What is stored with the summary (`jobSummaryLines/{digest}.review`) for staff. */
export type StoredSummaryReview = {
  schemaVersion: typeof SUMMARY_REVIEW_SCHEMA;
  status: SummaryReviewStatus;
  /** The chips the reviewer was given: those plain code kept, words of the text a company reads. */
  candidates: JobSummaryFields;
  verdicts: SummaryReviewVerdicts | null;
  rejected: Slot[];
  reviewedAtIso: string;
};

/** A scripted reviewer: its answer (unchecked), or null when it did not answer; it may say what it cost. */
export type SummaryLineReviewer = (input: { text: string; chips: JobSummaryFields; requestId: string }) =>
  Promise<Record<string, unknown> | { verdicts: Record<string, unknown> | null; costUsd?: number } | null>;

let reviewerOverride: SummaryLineReviewer | null = null;
let deadlineMs = SUMMARY_REVIEW_DEADLINE_MS;
/** Unit tests and the local journey harness only: a scripted reviewer in place of the model. Null puts the model back. */
export function useSummaryLineReviewer(reviewer: SummaryLineReviewer | null, options: { deadlineMs?: number } = {}) {
  reviewerOverride = reviewer;
  deadlineMs = options.deadlineMs ?? SUMMARY_REVIEW_DEADLINE_MS;
}

/** On unless `BLUEPRINT_JOB_SUMMARY_REVIEW` is exactly "off", read at each call. Off: the plain-code result stands. */
export function jobSummaryReviewOn(): boolean {
  return process.env.BLUEPRINT_JOB_SUMMARY_REVIEW !== "off";
}

/**
 * Whether a reviewer may be asked: a scripted one; else the model, when a provider the policy permits is configured and
 * the pick was the model's. A scripted pick (tests, the harness) is never reviewed by a real model.
 */
async function reviewerAvailable(scriptedPick: boolean): Promise<boolean> {
  if (reviewerOverride) return true;
  if (scriptedPick) return false;
  const { getStructuredProviderOrder } = await import("../agents/provider-config");
  return getStructuredProviderOrder("job_summary_review").length > 0;
}

/** A reason as stored: one line, at most `SUMMARY_REVIEW_REASON_MAX` characters, withheld when it holds a detail. */
function storedReason(value: unknown, known: KnownSiteIdentity | null): string {
  if (typeof value !== "string") return "";
  const line = value.normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]+/g, " ")
    .replace(/\s+/g, " ").trim();
  if (!line) return "";
  if (containsContactDetails(line) || (known && identifyingDetailsRemoved(line, known))) return SUMMARY_REVIEW_REASON_WITHHELD;
  return line.length > SUMMARY_REVIEW_REASON_MAX ? `${line.slice(0, SUMMARY_REVIEW_REASON_MAX - 1).trimEnd()}…` : line;
}

/**
 * The reviewer's verdicts as plain code reads them, or null when the answer cannot be read: every chip given needs a
 * `sensible` of true or false (anything else, and the review counts for nothing). Verdicts for a chip not given are ignored.
 */
export function summaryReviewVerdictsOf(raw: unknown, chips: JobSummaryFields, known: KnownSiteIdentity | null = null):
  SummaryReviewVerdicts | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const answer = raw as Record<string, unknown>;
  const out: SummaryReviewVerdicts = {};
  for (const slot of SLOTS) {
    if (chips[slot] === null) continue;
    const given = answer[slot] as Record<string, unknown> | null | undefined;
    if (!given || typeof given !== "object" || Array.isArray(given) || typeof given.sensible !== "boolean") return null;
    out[slot] = { sensible: given.sensible, reason: storedReason(given.reason, known) };
  }
  return out;
}

/** The chips plain code keeps after the review: each rejected one dropped; none when the action or the item is rejected. */
export function applySummaryReview(chips: JobSummaryFields, verdicts: SummaryReviewVerdicts | null):
  { fields: JobSummaryFields | null; rejected: Slot[] } {
  if (!verdicts) return { fields: chips, rejected: [] };
  const rejected = SLOTS.filter(slot => chips[slot] !== null && verdicts[slot]?.sensible === false);
  if (rejected.includes("action") || rejected.includes("item")) return { fields: null, rejected };
  return { fields: { ...chips, ...Object.fromEntries(rejected.map(slot => [slot, null])) }, rejected };
}

type ReviewRun = { answer: unknown; costUsd: number | null; basis: "reported_usage" | "no_provider_request" | "scripted";
  ended: "answered" | "no_answer" | "error" | "timeout" };

/** The call, raced against the deadline. Past it, or thrown, its cost cannot be told: the hold stays whole. */
async function runReviewer(text: string, chips: JobSummaryFields, requestId: string): Promise<ReviewRun> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">(resolve => { timer = setTimeout(() => resolve("late"), deadlineMs); timer.unref?.(); });
  try {
    if (reviewerOverride) {
      const answer = await Promise.race([reviewerOverride({ text, chips, requestId }), late]);
      if (answer === "late") return { answer: null, costUsd: null, basis: "scripted", ended: "timeout" };
      const scripted = answer && typeof answer === "object" && "verdicts" in answer
        ? answer as { verdicts: unknown; costUsd?: number } : null;
      const output = scripted ? scripted.verdicts : answer;
      return { answer: output, costUsd: typeof scripted?.costUsd === "number" ? scripted.costUsd : 0, basis: "scripted",
        ended: output === null || output === undefined ? "no_answer" : "answered" };
    }
    const [{ runAgentTask }, { runCostUsd }] = await Promise.all([import("../agents/runtime"), import("./jobLaneSpend")]);
    const result = await Promise.race([runAgentTask<{ text: string; chips: JobSummaryFields }, Record<string, unknown>>({
      kind: "job_summary_review", input: { text, chips }, metadata: { request_id: requestId },
    }, { dispatchQueuedOnFinish: false, privacyRequestBinding: { request_id: requestId } }), late]);
    if (result === "late") return { answer: null, costUsd: null, basis: "reported_usage", ended: "timeout" };
    const costUsd = runCostUsd(result as { artifacts?: Record<string, unknown> });
    const answered = result.status === "completed" && result.output !== null && result.output !== undefined;
    return { answer: answered ? result.output : null, costUsd, basis: costUsd === 0 ? "no_provider_request" : "reported_usage",
      ended: answered ? "answered" : "no_answer" };
  } catch (error) {
    logger.warn({ err: error, requestId }, "The summary line's check did not answer; the chips plain code kept stand");
    return { answer: null, costUsd: null, basis: "reported_usage", ended: "error" };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** The most one review over this text and these chips can cost (`laneRunMaximumUsd`), or null: no call is admitted. */
async function reviewMaximumUsd(text: string, chips: JobSummaryFields): Promise<number | null> {
  const [{ jobSummaryReviewTask }, { laneRunMaximumUsd }] = await Promise.all([import("../agents/tasks/job-summary-review"),
    import("./jobLaneSpend")]);
  return laneRunMaximumUsd("job_summary_review", Buffer.byteLength(jobSummaryReviewTask.build_prompt({ text, chips }), "utf8"),
    { scripted: Boolean(reviewerOverride) });
}

/**
 * Review the chips plain code kept for `text` (see the header). Returns the chips to keep (null: no summary) and the
 * review to store with them. Never throws; whenever the review cannot be had, the chips stand as plain code kept them.
 * `stillCurrent` reads the job again just before the call: false, and no call is made.
 */
export async function reviewSummaryChips(input: { jobId: string; text: string; chips: JobSummaryFields;
  known: KnownSiteIdentity | null; scriptedPick: boolean; stillCurrent: () => Promise<boolean> }):
  Promise<{ fields: JobSummaryFields | null; review: StoredSummaryReview }> {
  const { jobId, text, chips, known } = input;
  const ended = (status: SummaryReviewStatus, verdicts: SummaryReviewVerdicts | null = null):
    { fields: JobSummaryFields | null; review: StoredSummaryReview } => {
    const applied = status === "reviewed" ? applySummaryReview(chips, verdicts) : { fields: chips, rejected: [] as Slot[] };
    return { fields: applied.fields, review: { schemaVersion: SUMMARY_REVIEW_SCHEMA, status, candidates: chips,
      verdicts: status === "reviewed" ? verdicts : null, rejected: applied.rejected, reviewedAtIso: new Date().toISOString() } };
  };
  try {
    if (!jobSummaryReviewOn()) return ended("off");
    if (!(await reviewerAvailable(input.scriptedPick))) return ended("not_configured");
    if (!(await input.stillCurrent())) return ended("not_current");
    const maximumUsd = await reviewMaximumUsd(text, chips);
    if (maximumUsd === null) return ended("not_configured");
    const { holdJobLaneSpend, settleJobLaneSpend } = await import("./jobLaneSpend");
    const hold = await holdJobLaneSpend(jobId, "job_summary_review", maximumUsd);
    if (hold.state !== "held") return ended("limit");
    const run = await runReviewer(text, chips, jobId);
    await settleJobLaneSpend(jobId, hold.reservationId, run.costUsd, run.basis).catch(error =>
      logger.warn({ err: error, requestId: jobId }, "The summary line check's hold could not be settled; it stays counted in full"));
    if (run.ended !== "answered") return ended(run.ended);
    const verdicts = summaryReviewVerdictsOf(run.answer, chips, known);
    return verdicts ? ended("reviewed", verdicts) : ended("unusable");
  } catch (error) {
    logger.warn({ err: error, requestId: jobId }, "The summary line's check could not run; the chips plain code kept stand");
    return ended("error");
  }
}

export function resetSummaryReviewForTests() {
  reviewerOverride = null;
  deadlineMs = SUMMARY_REVIEW_DEADLINE_MS;
}
