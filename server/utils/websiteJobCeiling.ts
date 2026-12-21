/**
 * One cap per website job (owner decision 2026-11-19, "One cap at $40"; raised to $75 on 2026-12-16 for SpAItial Proxima-1).
 *
 * A job may spend at most `WEBSITE_JOB_SPEND_CAP_USD` in total, across every paid provider (Gemini, Meta
 * SAM, World Labs, OpenAI including ARTISAN, Vast, SpAItial) and every retry. The figure has one source, the
 * Pipeline's `config/website_job_spend_cap.v1.json`, mirrored here byte for byte
 * (`contracts/pipeline/website-job-spend-cap.v1.json`, checked by `npm run pipeline:website-job-spend-cap:verify`).
 * The account's monthly limit (Pipeline `account_monthly_spend`) still applies on top.
 *
 * Every WebApp admission of new spend for a job (a preparation reservation, a scene intake, a video reading, a model
 * lane's call) counts what the job's ledgers already hold, each row at its settled cost where known and otherwise at
 * its held quote (preparation reservations, scene intakes, screening runs, the model lanes' rows, and the video
 * readings of each of the job's captures), adds
 * the new quote, and refuses past the cap with `website_scene_preparation_budget_exhausted`, which the
 * Pipeline reads as `spending_cap_reached`: no further paid call starts, and the job ships what it has,
 * flagged. Nothing raises the cap: owner grants, Atlas authorization figures, grant policies, the old $100
 * safety limit and the automatic budget extension are gone.
 *
 * A job in flight across the switch is counted the same way: every row it holds or settled before counts
 * against the cap, read exactly as before. A job already past it admits nothing more.
 *
 * Owner decision 2026-11-23: the build plan's first object is built inside the scene intake's allowance, and each
 * further object it generates (ARTISAN, its $12 per-object cap) reserves that cap as one more OpenAI preparation
 * reservation, in the plan's order (Pipeline `website_build_budget`). This check admits each while it fits; one
 * refused here, or by the native ledger's paid-request count (which refuses with the same code), and every
 * lower-ranked generated one, the Pipeline keeps as filmed, named, as "the job reached its limit on paid work".
 * The Pipeline reserves them before the scan is reconstructed, so each names what the scored object still needs
 * (`held_ahead_usd`: its scene intake's allowance and the scan's share left), which the reservation counts beside its
 * quote here and never holds (`reserveWebsitePreparationSpend`): a further object never takes the scored one's money.
 */
import capContract from "../../contracts/pipeline/website-job-spend-cap.v1.json";
import { parseBetaPolicyScreeningPublication, screeningMoneyMicros, SCREENING_LEGACY_SITE_LIMIT_USD } from "./betaPolicyScreeningContract";
import { publicationFromResultRecord } from "./taskEvaluationRunPublicationStorage";
import { isNavigationStrategy } from "./navigationSceneIntake";
import { humanDecisionDigest } from "./human-reply-admission";

/** The most one website job may spend, in dollars: the committed figure, never a hosting setting. */
export const WEBSITE_JOB_SPEND_CAP_USD = (() => {
  const figure = (capContract as { per_job_cap_usd?: unknown }).per_job_cap_usd;
  const value = typeof figure === "string" && /^[1-9][0-9]{0,3}(\.[0-9]{1,2})?$/.test(figure) ? Number(figure) : NaN;
  if (!Number.isFinite(value)) throw new Error("website_job_spend_cap_unavailable");
  return value;
})();

const micros = (usd: number) => Math.ceil(usd * 1_000_000);
const dollars = (value: number) => value / 1_000_000;
const amount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** The job's cap. One number for every job; nothing raises it. */
export function websiteJobCeiling(): { maximum_cost_usd: number; source: "job_spending_cap" } {
  return { maximum_cost_usd: WEBSITE_JOB_SPEND_CAP_USD, source: "job_spending_cap" };
}

/** The job's small model lanes' holds and settlements (`jobLaneSpend.ts`), one row per call. */
export const JOB_LANE_RESERVATIONS_COLLECTION = "modelLaneReservations";
/** Read at most this many lane rows; a job with more is counted as unbounded (nothing more is admitted). */
const LANE_ROWS_READ_LIMIT = 1_000;

/** Where each capture's video readings are reserved and recorded (`captureCoverageInferenceBudget.ts`). */
export const VIDEO_READINGS_COLLECTION = "captureCoverageReviews";
/** One capture's video readings ledger: its running figure, with one `calls` row per paid call. */
export const videoReadingsBudgetId = (captureId: string) => `budget-${humanDecisionDigest({ capture_id: captureId })}`;
/** Read at most this many of one capture's calls; a capture with more is counted at its ledger's running figure. */
const VIDEO_READING_CALLS_READ_LIMIT = 200;

/** One capture's video readings ledger as read: the ledger, and its call rows (at most the read limit, plus one). */
export type VideoReadingsLedger = { capture_id: string; budget: Record<string, any>; calls: Array<Record<string, any>> };

/** Reads the job's other ledgers; the caller supplies the transaction. */
export type WebsiteJobLedgerReader = {
  sceneIntakes(): Promise<Array<Record<string, any>>>;
  screeningRuns(): Promise<Array<{ run: Record<string, any>; result: Record<string, any> | null }>>;
  /** The job's model lane rows (`JOB_LANE_RESERVATIONS_COLLECTION`): one per call of a lane `jobLaneSpend.ts` names. */
  laneReservations(): Promise<Array<Record<string, any>>>;
  /** The video readings ledger of each of the job's captures that has one (the walkthrough and every supplement). */
  videoReadings(): Promise<VideoReadingsLedger[]>;
};

type Store = { collection(name: string): any };
type Transaction = { get(reference: any): Promise<any> };

/**
 * The same job queries the job pages already run (and index), inside the admission transaction. `captureIds`: captures
 * whose video readings the caller knows are the job's (the one a video reading is admitted for), read whether or not
 * the job's own records list them.
 */
export function transactionJobLedgerReader(store: Store, transaction: Transaction, requestId: string,
  options: { captureIds?: readonly string[] } = {}): WebsiteJobLedgerReader {
  return {
    sceneIntakes: async () => (await transaction.get(store.collection("taskEvaluationSceneIntakes")
      .where("website_request_id", "==", requestId))).docs.map((row: any) => row.data()),
    screeningRuns: async () => {
      const runs = (await transaction.get(store.collection("taskEvaluationPolicyRuns")
        .where("job_evidence_binding.job_id", "==", requestId))).docs.map((row: any) => row.data())
        .filter((run: Record<string, any>) => run?.run_kind === "beta_policy_screening");
      return Promise.all(runs.map(async (run: Record<string, any>) => ({ run,
        result: typeof run.result_record_id === "string" && run.result_record_id
          ? (await transaction.get(store.collection("captureTaskEvaluationRuns").doc(run.result_record_id))).data() ?? null
          : null })));
    },
    laneReservations: async () => {
      const rows = (await transaction.get(store.collection("inboundRequests").doc(requestId)
        .collection(JOB_LANE_RESERVATIONS_COLLECTION).limit(LANE_ROWS_READ_LIMIT))).docs.map((row: any) => row.data());
      // More rows than were read: what the rest hold is not known, so it counts as unbounded.
      return rows.length >= LANE_ROWS_READ_LIMIT ? [...rows, { admission: { maximum_cost_usd: null }, truncated: true }] : rows;
    },
    videoReadings: async () => {
      // The job's captures: its walkthrough, and every supplement issued for it (`captureSupplement.ts`; the query the
      // job's deletion runs, here without its scene filter, so none is missed). Each capture id is the job's own, so
      // its ledger is this job's alone.
      const supplements = (await transaction.get(store.collection("captureSupplements").where("requestId", "==", requestId)))
        .docs.map((row: any) => String(row.id));
      const captures = new Set([`walkthrough-${requestId}`, ...supplements, ...(options.captureIds ?? [])]);
      const ledgers = await Promise.all([...captures].map(async captureId => {
        const ref = store.collection(VIDEO_READINGS_COLLECTION).doc(videoReadingsBudgetId(captureId));
        const budget = (await transaction.get(ref)).data();
        if (!budget) return null;
        const calls = (await transaction.get(ref.collection("calls").limit(VIDEO_READING_CALLS_READ_LIMIT + 1)))
          .docs.map((row: any) => row.data());
        return { capture_id: captureId, budget, calls };
      }));
      return ledgers.filter((ledger): ledger is VideoReadingsLedger => ledger !== null);
    },
  };
}

/**
 * One capture's video readings (2026-11-24): each paid call at the cost its response was priced at where the ledger
 * recorded one, nothing for a call recorded as never billed (`refused`), else at its full reservation (in flight, or its usage unknown), as a preparation row is counted. The
 * ledger's running figure (`exposure_usd`: every call's reservation, raised by any cost above it, lowered only for a call that was never billed) bounds
 * what its calls hold or spent, so it is what counts when its calls cannot all be read or one cannot be. Unreadable
 * either way: unbounded.
 */
function videoReadingMicros(ledger: VideoReadingsLedger): { counted: number; readable: number } {
  const { budget, calls } = ledger;
  const exposure = budget?.capture_id === ledger.capture_id && amount(budget.exposure_usd) ? micros(budget.exposure_usd) : Infinity;
  const complete = budget?.capture_id === ledger.capture_id && Number.isSafeInteger(budget.calls)
    && calls.length === budget.calls && calls.length <= VIDEO_READING_CALLS_READ_LIMIT;
  if (complete) {
    const each = calls.map(call => call?.state === "refused" && call.cost_estimate_usd === 0 ? 0
      : call?.state === "recorded" && amount(call.cost_estimate_usd) ? micros(call.cost_estimate_usd)
      : amount(call?.reserved_usd) && call.reserved_usd > 0 ? micros(call.reserved_usd) : Infinity);
    if (each.every(Number.isFinite)) {
      const sum = each.reduce((total, value) => total + value, 0);
      return { counted: sum, readable: sum };
    }
  }
  return { counted: exposure, readable: Number.isFinite(exposure) ? exposure : 0 };
}

/** One preparation row: its settlement, else its full reservation (per-row rounding as admission always did). */
function preparationRowMicros(row: any) {
  const settled = row?.settlement?.actual_cost_usd, held = row?.admission?.maximum_cost_usd;
  if (row?.settlement !== undefined) return amount(settled) ? micros(settled) : Infinity;
  return amount(held) ? micros(held) : Infinity;
}
/** One preparation or model lane row as the cap counts it, for the owner's spend by lane (`marketplaceNumbers.ts`). */
export const ledgerRowMicros = preparationRowMicros;
/** The part of a row that can be read: an unreadable settlement is bounded by its readable hold (a settlement never passes it). */
function readablePreparationRowMicros(row: any) {
  const value = preparationRowMicros(row), held = row?.admission?.maximum_cost_usd;
  return Number.isFinite(value) ? value : amount(held) ? micros(held) : 0;
}

/** The Pipeline's own status shows the intent can start no further attempt. A terminal outcome (the job's
 * spending cap reached among them) ends it: the Pipeline starts nothing after one, so the intent's allowance is
 * released down to what its attempts still hold. */
function pipelineEnded(status: Record<string, any> | undefined) {
  return ["completed", "expired", "revoked"].includes(status?.status)
    || status?.outcome?.terminal === true
    || status?.status === "blocked" && status.phase === "policy_canary_blocked"
    || Array.isArray(status?.blockers) && status!.blockers.some((blocker: unknown) =>
      blocker === "scene_intake_authority_expired" || blocker === "scene_intake_authority_revoked");
}

/**
 * What the Pipeline still holds for one attempt row: a live row its full
 * reservation, a never-started cancellation nothing. A row the Pipeline settled
 * after a terminal attempt also reads `cancelled_before_execution`, but keeps the
 * hold its evidence cannot prove unspent (capture-447ae4f4, 2026-11-03: $21.63
 * of a $31 row counted here as nothing). Newer statuses report that hold as
 * `retained_spend_usd`, the figure the Pipeline's own reservation counts; it only
 * raises the row. An older status without it counts the row as before.
 */
function attemptMicros(attempt: any) {
  const live = attempt?.status === "cancelled_before_execution" ? 0
    : amount(attempt?.maximum_spend_usd) ? micros(attempt.maximum_spend_usd) : Infinity;
  if (attempt?.retained_spend_usd === undefined) return live;
  return Math.max(live, amount(attempt.retained_spend_usd) ? micros(attempt.retained_spend_usd) : Infinity);
}
function readableAttemptMicros(attempt: any) {
  const finite = (value: number) => Number.isFinite(value) ? value : 0;
  const live = attempt?.status === "cancelled_before_execution" ? 0
    : amount(attempt?.maximum_spend_usd) ? micros(attempt.maximum_spend_usd) : 0;
  return Math.max(live, amount(attempt?.retained_spend_usd) ? finite(micros(attempt.retained_spend_usd)) : 0);
}

/**
 * A sponsored scene intake grants native construction its own allowance
 * (`request.execution.max_total_spend_usd`, raised by any recorded budget
 * extension). It is held in full while the intake can still start an attempt.
 * Once closed, it counts what its attempts hold, the most the Pipeline
 * reports for native work. An unreadable allowance counts as unbounded.
 * Where the Pipeline reports settled holds, the count is never below what it
 * reports its rows hold, open or closed.
 *
 * The worker stores `forwarding_started` before every delivery POST. With no
 * receipt, a lost response may hide an intent the Pipeline accepted and can
 * still spend on, so it stays held in full whatever its local state says.
 * A local `blocked` only ends the WebApp's own retries or polls: it releases
 * when nothing was ever sent, or when the Pipeline's status shows it ended.
 *
 * A navigation intake keeps its scene as filmed and grants no construction
 * allowance (owner, 2026-11-07): it counts only what the Pipeline reports its
 * attempts hold, which is nothing, since the Pipeline reserves none for it.
 */
function nativeIntakeMicros(intake: Record<string, any>, readableOnly = false) {
  const status = intake.pipeline_status, attempts = Array.isArray(status?.attempts) ? status.attempts : [];
  // Readable only: what the readable figures alone say (an unreadable attempt figure or allowance adds nothing).
  const attemptValue = (attempt: any) => readableOnly ? readableAttemptMicros(attempt) : attemptMicros(attempt);
  const reserved = attempts.reduce((sum: number, attempt: any) => sum + attemptValue(attempt), 0);
  if (isNavigationStrategy(intake.request?.task?.strategy)) return reserved;
  const settledReported = attempts.some((attempt: any) => attempt?.retained_spend_usd !== undefined);
  const granted = intake.request?.execution?.max_total_spend_usd;
  const extended = status?.effective_execution_budget?.max_total_spend_usd;
  // The Pipeline refuses any reservation that would take the intent's holds past
  // this (extended) budget, so it bounds what native construction can spend.
  const budget = amount(granted) ? Math.max(micros(granted), amount(extended) ? micros(extended) : 0) : Infinity;
  if (readableOnly && !Number.isFinite(budget)) return reserved;
  const maySpend = !intake.receipt && intake.forwarding_started === true;
  const unissued = !intake.receipt && !maySpend && ["revoked", "expired", "blocked"].includes(intake.state);
  const ended = intake.closeout_complete === true || intake.state === "completed"
    || intake.state === "blocked" && pipelineEnded(status);
  // Reported holds are the Pipeline's own committed figure: the budget never trims them.
  if (!maySpend && (ended || unissued)) return settledReported ? reserved : Math.min(reserved, budget);
  return settledReported ? Math.max(budget, reserved) : budget;
}

/**
 * The screening site ledger is site-wide and every publication carries its
 * whole snapshot, so the latest one counts: its spent upper bound (charged at
 * the full reservation once allocated) plus its open reservations. A run with
 * no readable publication counts the full screening site limit, as before.
 */
function screeningMicros(rows: Array<{ run: Record<string, any>; result: Record<string, any> | null }>, unreadable: string[]) {
  if (rows.length === 0) return { counted: 0, readable: 0 };
  const publications = rows.map(row => row.result ? parseBetaPolicyScreeningPublication(publicationFromResultRecord(row.result)) : null);
  // The latest snapshot among the publications that can be read; it carries the whole site ledger.
  const valid = publications.filter((publication): publication is NonNullable<typeof publication> => publication !== null);
  const latest = valid.reduce<typeof valid[number] | null>((best, publication) => !best
    || Date.parse(publication.generated_at) > Date.parse(best.generated_at)
    || Date.parse(publication.generated_at) === Date.parse(best.generated_at) && publication.revision > best.revision
    ? publication : best, null);
  const readable = latest ? Number(screeningMoneyMicros(latest.budget.committed_upper_bound_usd)) : 0;
  if (valid.length < publications.length) {
    rows.forEach((row, index) => { if (publications[index] === null)
      unreadable.push(`screening result ${String(row.run?.result_record_id ?? row.run?.run_id ?? "with no record id")}`); });
    // Counted at the site limit as before, and never below what the latest valid publication commits: the cap
    // is the only stop, so an unreadable sibling must never lower the count (review of #1274: $120 committed).
    return { counted: Math.max(micros(SCREENING_LEGACY_SITE_LIMIT_USD), readable), readable };
  }
  return { counted: readable, readable };
}

/**
 * What the job holds or spent on each ledger (an unbounded hold is unbounded, so the cap refuses; an
 * unreadable screening result counts the $30 site limit). Beside it, `readable_total_micros` is what the
 * records that can be read add up to (the admin job page's figure), and `unreadable` names each record
 * whose figure cannot be read, so a person is told (`spend_unreadable`).
 */
export async function websiteJobSpend(input: { record: Record<string, any>; reader: WebsiteJobLedgerReader }) {
  const unreadable: string[] = [];
  let readable = 0;
  const preparation = Object.entries(input.record.website_preparation_reservations ?? {})
    .reduce((sum: number, [key, row]) => {
      const value = preparationRowMicros(row);
      readable += readablePreparationRowMicros(row);
      if (!Number.isFinite(value)) unreadable.push(`preparation reservation ${key}`);
      return sum + value;
    }, 0);
  const native = (await input.reader.sceneIntakes()).reduce((sum, intake) => {
    const value = nativeIntakeMicros(intake);
    readable += Number.isFinite(value) ? value : nativeIntakeMicros(intake, true);
    if (!Number.isFinite(value)) unreadable.push(`scene intake ${String(intake?.command?.submission_id ?? intake?.request?.submission_id ?? "with no submission id")}`);
    return sum + value;
  }, 0);
  const screening = screeningMicros(await input.reader.screeningRuns(), unreadable);
  readable += screening.readable;
  // The job's small model lanes (2026-11-24, `jobLaneSpend.ts`): each call at its settlement, else its full hold, as a
  // preparation row is counted.
  const lanes = (await input.reader.laneReservations()).reduce((sum: number, row, index) => {
    const value = preparationRowMicros(row);
    readable += readablePreparationRowMicros(row);
    if (!Number.isFinite(value)) unreadable.push(`model lane reservation ${String(row?.lane ?? "")} #${index + 1}`);
    return sum + value;
  }, 0);
  // The job's video readings (2026-11-24, `captureCoverageInferenceBudget.ts`): each capture's ledger, each call at its
  // priced cost, else its full reservation. Its own admission adds only the new call to this.
  const videoReadings = (await input.reader.videoReadings()).reduce((sum: number, ledger) => {
    const value = videoReadingMicros(ledger);
    readable += value.readable;
    if (!Number.isFinite(value.counted)) unreadable.push(`video readings of capture ${ledger.capture_id}`);
    return sum + value.counted;
  }, 0);
  return { preparation_micros: preparation, native_construction_micros: native, screening_micros: screening.counted,
    model_lane_micros: lanes, video_reading_micros: videoReadings,
    total_micros: preparation + native + screening.counted + lanes + videoReadings, readable_total_micros: readable, unreadable };
}

/** The read-only projection returned with the Atlas configuration; it authorizes nothing. */
export function websiteJobCeilingSummary(ceiling: ReturnType<typeof websiteJobCeiling>,
  spend: Awaited<ReturnType<typeof websiteJobSpend>>) {
  const limit = Math.floor(ceiling.maximum_cost_usd * 1_000_000);
  // Unbounded (unreadable) holds report as the whole ceiling: nothing remains.
  const finite = (value: number) => Number.isFinite(value) ? dollars(value) : dollars(limit);
  return { schema_version: "website_job_ceiling.v1", maximum_cost_usd: ceiling.maximum_cost_usd,
    source: ceiling.source, preparation_cost_usd: finite(spend.preparation_micros),
    native_construction_cost_usd: finite(spend.native_construction_micros), screening_cost_usd: finite(spend.screening_micros),
    model_lane_cost_usd: finite(spend.model_lane_micros), video_reading_cost_usd: finite(spend.video_reading_micros),
    reserved_or_settled_cost_usd: finite(spend.total_micros),
    remaining_cost_usd: Number.isFinite(spend.total_micros) ? dollars(Math.max(0, limit - spend.total_micros)) : 0 };
}

type WebsiteJobCeilingInput = { record: Record<string, any>; reader: WebsiteJobLedgerReader; additionalCostUsd: number };

/** Whether new spend would take the job past its cap, counted as above. Reads only; the caller decides and writes. */
export async function checkWebsiteJobCeiling(input: WebsiteJobCeilingInput) {
  const ceiling = websiteJobCeiling();
  const spend = await websiteJobSpend(input);
  const exceeded = spend.total_micros + micros(input.additionalCostUsd) > Math.floor(ceiling.maximum_cost_usd * 1_000_000);
  return { ceiling, spend, exceeded };
}

/** Refuses new spend that would take the job past its cap. Reads only; the caller writes. */
export async function assertWithinWebsiteJobCeiling(input: WebsiteJobCeilingInput) {
  const { ceiling, spend, exceeded } = await checkWebsiteJobCeiling(input);
  if (exceeded) throw new Error("website_scene_preparation_budget_exhausted");
  return { ceiling, spend };
}
