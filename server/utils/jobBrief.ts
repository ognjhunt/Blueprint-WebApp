/**
 * The job brief on a site's job (`job_brief`, `client/src/lib/jobBrief.ts`): written at posting, from the site's
 * description and place before any video (owner, 2026-11-30: the site's quick questions adapt to its job, from the moment
 * it posts), again when the video reading lands, and again only when what it was written from changes. Its rows are the
 * company's "At a glance" and its own questions are among the site's optional ones on its job page
 * (`client/src/lib/adaptiveTaps.ts`).
 *
 * What it is written from is only what the job record already holds: the site's description and success rule, the city
 * and state it gave, the video reading when there is one (kind, object, other items, the link reading's summary and what
 * it could not see, the estimates), the site's quick answers and the catalog of quick questions; and the lessons from
 * companies' answers on earlier jobs of the same kind (`jobBriefLessons.ts`; with no reading yet, the top lessons of every
 * kind, each named by its kind, and the brief reads those of the kind it gives). Text only, on the small tier at low
 * effort. The digest of those inputs (`jobBriefDigest`) is stored with the brief; a brief whose digest no longer matches
 * is not used, and a new one is written. The site's quick answers are sent as context but are not in the digest, so
 * answering a question never rewrites the questions being answered. Nor are the lessons or the place: a brief already
 * written stays as it is when the lessons of its kind change; the next brief written reads them. A video reading, when it
 * lands, is in the digest, so it wins over the kind and object the brief read from the description: the brief is written
 * again from it.
 *
 * When it runs: the posting route starts it once the job is saved (`inbound-request.ts`), without waiting; the coverage
 * review starts it once the walkthrough's reading is stored (`captureCoverageReview.ts`); the company's job page, the
 * site's job page and its quick questions start it, without waiting, for a job with no current brief (an older job, a
 * changed description, a new reading, a run that was lost). One run per job at a time, in this process and across
 * processes (the claim on the job record); a lost claim is taken again after three minutes.
 *
 * Money (a hard stop): before each run, its most possible cost is held against the job's one $75 cap with every ledger of
 * the job counted, in the transaction that claims it (`jobLaneSpend.ts`), and settled at the cost the run reports. A run
 * the cap leaves no room for does not start; the job pages show the catalog's rows and today's questions, as without a
 * brief. A job has at most `JOB_BRIEF_RUNS_PER_JOB` runs ever, and each set of inputs at most
 * `JOB_BRIEF_ATTEMPTS_PER_INPUT`. A run from the description alone for a job whose poster is not proven yet also counts
 * against a daily limit across all such jobs (`jobBriefUnprovenDailyLimit`), since anyone can post. With no provider the
 * policy permits configured, or `BLUEPRINT_JOB_BRIEF_AT_POSTING` set to exactly "off" for a job with no reading, no run
 * starts and nothing is held or counted.
 *
 * The same call also names, for the heaviest item, the size, how often, the hours, where the load is picked up and the four
 * business facts (when, approved, the site's part in the decision, people on a job; owner, 2026-12-07), the
 * exact words of the description that state each (owner, 2026-12-02: remove friction). Plain code keeps a value only when
 * those words are in the description the model read, word for word, and the value parses from them
 * (`readDescriptionFacts` in `client/src/lib/descriptionFacts.ts`), and stores it as the site's answer, marked as read from
 * its description, in the same transaction as the brief (never over an answer the site gave itself). The site sees it as
 * "We read" and can change or remove it; the taps after posting never ask it. A business fact read is stored only there:
 * never in the brief's rows, summary or title, never in the model's input on a later run, never sent to the Pipeline.
 *
 * The brief also names the line drawing for the job's picture, in the same call (owner, 2026-12-01). Plain code keeps it
 * only from the closed list, and not when it clearly disagrees with the job's own words and its kind
 * (`checkJobDrawing` in `client/src/lib/jobDrawings.ts`): then the pages draw the job by today's rules, and the run
 * records the disagreement for staff (`drawingDisagreement` on `job_brief_run`). It never holds anything up.
 *
 * Privacy (a hard stop): nothing is written for a job whose site withdrew its permission, and the site's words go to the
 * model only after the deterministic pass took out what the website knows of its identity. What a company reads of the
 * brief, its title included, is screened again on its page (`server/utils/companyJobPage.ts`).
 */
import { createHash, randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import {
  JOB_BRIEF_MIN_ROWS, JOB_BRIEF_SCHEMA_VERSION, estimateFieldsMade, jobBriefShowable, sanitizeJobBriefDoneDraft, sanitizeJobBriefRows, sanitizeJobBriefTitle,
  readerKindOfBriefKind, sanitizeDescriptionKind, sanitizeSentenceReading, sanitizeStoredJobBrief, siteJobBriefPayload, type JobBriefEstimateField, type JobBriefEstimates, type JobBriefRow, type StoredJobBrief,
} from "../../client/src/lib/jobBrief";
// The catalog the brief is written from is the one before the three every job is asked (`DECISION_JOB_FACT_KEYS`): no
// brief's digest moves for them. The model is also never shown the four business questions or the site's answers to them
// (`BUSINESS_JOB_FACT_KEYS`, owner 2026-12-07): they are stored only as the site's answer, never read into the brief.
import { KIND_JOB_FACT_KEYS as JOB_FACT_KEYS, JOB_FACT_QUESTIONS, JOB_FACT_SHORT_LABELS, NOT_SURE_LABEL, isBusinessJobFactKey, jobFactLabel,
  type JobReading } from "../../client/src/lib/jobFacts";
import type { JobBriefInput } from "../agents/tasks/job-brief";
import { checkJobDrawing, type JobDrawingDisagreement, type JobDrawingKind } from "../../client/src/lib/jobDrawings";
import { mergeDescriptionReads, readDescriptionFacts, type DescriptionRead } from "../../client/src/lib/descriptionFacts";
import { anonymizedOpportunityDraft } from "../../client/src/types/taskBrowse";
import { logger } from "../logger";
import { jobCityState, siteSentenceSource, siteSuccessRuleSource } from "./companyJobPage";
import { posterProven } from "./describedJob";
import { siteWordsDeterministic } from "./freeTextScreening";
import { JOB_FACTS_FIELD, jobPostedMs, readJobFacts } from "./jobFacts";
import { oneJobLaneClaimAtATime } from "./jobLaneClaims";
import { knownSiteIdentity } from "./siteIdentity";
import { jobReadingOf, usableReading, videoEvidence } from "./siteRobotFit";
import { getBrief, isPlaceholderSummary } from "./siteTaskBrief";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";

export const JOB_BRIEF_FIELD = "job_brief";
/** The claim on the job record: which inputs the last run read, how it ended, and how many runs the job has had. */
export const JOB_BRIEF_RUN_FIELD = "job_brief_run";
/** The most runs one job may have ever (a site that edits its sentence often gets a new brief each time, up to this). */
export const JOB_BRIEF_RUNS_PER_JOB = 20;
/** The most runs for one set of inputs: a failed run, or an answer with fewer than three usable rows, is tried again. */
export const JOB_BRIEF_ATTEMPTS_PER_INPUT = 3;
/** A claimed run that has not ended in this long is taken as lost (the process stopped) and may be claimed again. */
const CLAIM_LOST_AFTER_MS = 3 * 60_000;
/** After a failed run, the next for the same inputs is allowed after one minute, then four, then sixteen. */
const retryAfterMs = (attempts: number) => Math.min(60_000 * 4 ** Math.max(0, attempts - 1), 6 * 60 * 60_000);
/** After the job's spending cap (or the daily limit) left no room, it is looked at again after this long (costs no paid call). */
const CAP_RECHECK_AFTER_MS = 60 * 60_000;

/**
 * Whether a job with no video reading gets its brief from its description (owner, 2026-11-30): on unless
 * `BLUEPRINT_JOB_BRIEF_AT_POSTING` is exactly "off", read at each call. Off: such a job has no brief, its site is asked
 * today's questions for its kind and its companies read the catalog's rows, exactly as before; a job with a video reading
 * still gets its brief as before.
 */
export function jobBriefAtPosting(): boolean {
  return process.env.BLUEPRINT_JOB_BRIEF_AT_POSTING !== "off";
}

/**
 * The most runs a day, across all jobs, of a brief written from a description alone for a job whose poster is not proven
 * yet (`posterProven`): anyone can post, and an unproven guest's posts count only toward the per-address intake caps.
 * 40 by default, the number of first emails a day the intake may send to addresses not yet proven
 * (`INTAKE_EMAIL_CAP_DEFAULTS.global`): a poster who is not sent its link today cannot be proven today either. Each run
 * stays held against its own job's $75 cap too. `BLUEPRINT_JOB_BRIEF_UNPROVEN_DAILY_LIMIT` sets it (0 closes it). Past
 * it the job gets today's questions until its poster is proven, or the next day.
 */
export const JOB_BRIEF_UNPROVEN_DAILY_DEFAULT = 40;
export function jobBriefUnprovenDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  const raw = String(env.BLUEPRINT_JOB_BRIEF_UNPROVEN_DAILY_LIMIT ?? "").trim();
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : JOB_BRIEF_UNPROVEN_DAILY_DEFAULT;
}
const UNPROVEN_DAILY_CAP = "job_brief_unproven";

/* ------------------------------------------------------------------------------------------------- what it reads */

/** What a brief is written from, as the job record holds it now. */
interface JobBriefSources {
  /** The site's sentence and success rule as stored ("" for none, or for the placeholder a video-drafted job starts with). */
  sentence: string;
  successRule: string;
  reading: JobReading;
  estimates: JobBriefEstimates | null;
  /** A usable link reading's summary and what it could not see; absent on walkthrough readings. */
  summary: string | null;
  notEvidenced: string[];
  /** No video was read: the brief is written from the description alone (and reads the kind and object from it). */
  descriptionOnly: boolean;
}

/**
 * Whether the video was read and the reading named neither a kind of job nor an object: a walkthrough of a room with the
 * work not shown in it, as a site films a cleaning job (stress test, 2026-11-27: "Mop the hard floors …" had a reading
 * of all nulls, so it never got a brief and At a glance stayed the catalog's rows for whatever the keywords said). The
 * brief is then written from the site's own words, as it is beside a reading; before any reading, it still waits.
 */
function readingFoundNothing(record: Record<string, any>): boolean {
  const walkthrough = record.walkthrough_job_estimates;
  return Boolean(walkthrough && typeof walkthrough === "object" && typeof walkthrough.reviewed_at_iso === "string"
    && walkthrough.job_estimates && typeof walkthrough.job_estimates === "object") || Boolean(usableReading(record.site_video_evidence));
}

function sourcesOf(record: Record<string, any> | null | undefined, brief: { summary?: unknown; successCriteria?: any } | null | undefined):
  JobBriefSources | null {
  if (!record) return null;
  const sentence = siteSentenceSource(brief);
  const described = Boolean(sentence.trim()) && !isPlaceholderSummary(sentence);
  const read = jobReadingOf(record);
  const foundNothing = !read && readingFoundNothing(record);
  // With no reading at all, the brief is written from the site's description (owner, 2026-11-30), unless switched off.
  const descriptionOnly = !read && !foundNothing;
  const reading = read ?? (described && (foundNothing || jobBriefAtPosting()) ? { kind: null, object: null, others: [] } : null);
  if (!reading) return null;
  const found = videoEvidence({ request: record, brief: null, measurements: null })?.estimates ?? null;
  const link = usableReading(record.site_video_evidence);
  const words = (value: unknown, max: number) => typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
  return {
    sentence: isPlaceholderSummary(sentence) ? "" : sentence,
    successRule: siteSuccessRuleSource(brief),
    reading,
    estimates: found ? { largestSideM: found.largestSideM, massKg: found.massKg, surface: found.surface, pickToPlaceM: found.pickToPlaceM,
      pickHeightM: found.pickHeightM, placeHeightM: found.placeHeightM, frontClearanceM: found.frontClearanceM, cycleSeconds: found.cycleSeconds }
      : null,
    summary: words(link?.summary, 2000),
    notEvidenced: (Array.isArray(link?.not_evidenced) ? link.not_evidenced : []).map(item => words(item, 300))
      .filter((item): item is string => Boolean(item)).slice(0, 12),
    descriptionOnly,
  };
}

/**
 * The digest of what a brief is written from: the site's sentence and success rule as stored, the reading, its
 * estimates, the link reading's words and the catalog's questions. A change to any of them is a new brief. The site's
 * quick answers are not in it, and neither are the lessons (`JobBriefInput.lessons`): existing briefs are not written
 * again when the lessons change.
 */
export function jobBriefDigest(sources: JobBriefSources): string {
  return createHash("sha256").update(JSON.stringify([JOB_BRIEF_SCHEMA_VERSION, sources.sentence, sources.successRule,
    sources.reading.kind, sources.reading.object, sources.reading.others, sources.estimates, sources.summary, sources.notEvidenced,
    JOB_FACT_KEYS])).digest("hex");
}

const count = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 ? value as number : 0;

/**
 * Why no run may start now for these inputs, from the claim on the record, or null when one may: a run under way, a
 * failed run waiting for its retry or out of attempts, or a limit (the job's runs, or its spending cap, looked at again
 * after an hour). Read before anything is decrypted or held, and again inside the claim's transaction.
 */
function runWaits(run: Record<string, any> | null | undefined, digest: string, nowMs: number, proven = false): "busy" | "limit" | null {
  if (!run || typeof run !== "object") return null;
  const same = run.inputDigest === digest;
  const attempts = same ? count(run.attempts) : 0;
  if (same && run.status === "running" && nowMs - Number(run.claimedAtMs ?? 0) < CLAIM_LOST_AFTER_MS) return "busy";
  if (same && run.status === "failed" && (attempts >= JOB_BRIEF_ATTEMPTS_PER_INPUT || nowMs - Number(run.endedAtMs ?? 0) < retryAfterMs(attempts)))
    return "busy";
  // The job's runs are a limit for good; its spending cap is looked at again after an hour, as an earlier hold may
  // have settled lower.
  if (count(run.total) >= JOB_BRIEF_RUNS_PER_JOB) return "limit";
  // The daily limit for unproven posters is looked at again at once when the poster is proven since.
  if (same && run.status === "limit" && !(run.limit === "unproven_daily" && proven)
    && nowMs - Date.parse(String(run.limitAtIso ?? "")) < CAP_RECHECK_AFTER_MS) return "limit";
  return null;
}

/** The stored brief as the job record holds it, checked again (`sanitizeStoredJobBrief`), current or not. */
export function storedJobBriefOf(record: Record<string, any> | null | undefined): StoredJobBrief | null {
  return sanitizeStoredJobBrief(record?.[JOB_BRIEF_FIELD]);
}

/**
 * The job's brief as both pages read it: the stored brief only while it was written from what the record holds now
 * (`current`), with what its values are written from (the reading's estimates and the stored sentence). `wanted` is true
 * when a reading exists, no current brief does and nothing on the claim stops a run now (`runWaits`): a run may be
 * started (`requestJobBrief`).
 */
export function jobBriefOfRecord(record: Record<string, any> | null | undefined,
  brief: { summary?: unknown; successCriteria?: any } | null | undefined):
  { current: StoredJobBrief | null; wanted: boolean; estimates: JobBriefEstimates | null; sentence: string } {
  const sources = sourcesOf(record, brief);
  if (!sources) return { current: null, wanted: false, estimates: null, sentence: "" };
  const stored = storedJobBriefOf(record);
  const digest = jobBriefDigest(sources);
  const current = stored && stored.inputDigest === digest ? stored : null;
  return { current, wanted: !current && runWaits(record?.[JOB_BRIEF_RUN_FIELD], digest, Date.now(), posterProven(record)) === null,
    estimates: sources.estimates, sentence: sources.sentence };
}

/**
 * The drawing the job's current brief chose and kept for its picture (`StoredJobBrief.drawing`), or null: the pages then
 * draw the job by today's rules (`jobDrawingFor`). One kind from a closed list, so it says nothing a company does not
 * already read on the job; never read from a brief written from other words than the job holds now.
 */
export function jobDrawingOfRecord(record: Record<string, any> | null | undefined,
  brief: { summary?: unknown; successCriteria?: any } | null | undefined): JobDrawingKind | null {
  try { return jobBriefOfRecord(record, brief).current?.drawing ?? null; } catch { return null; }
}

/**
 * The draft of what counts as done the job's current brief wrote from the description (`StoredJobBrief.doneDraft`), or
 * null. For the site's own page only: never a company's or a public page's.
 */
export function successRuleDraftOfRecord(record: Record<string, any> | null | undefined,
  brief: { summary?: unknown; successCriteria?: any } | null | undefined): string | null {
  try { return jobBriefOfRecord(record, brief).current?.doneDraft ?? null; } catch { return null; }
}

/**
 * Whether the job's brief may still land (the quick taps after posting read the questions quickly meanwhile, for what it
 * reads from the description, `QuickTaps`; they never wait for it): no current brief, a model it may be written by, and a
 * run under way or one that may start now. False when none can come now (no description, switched off, a limit, a failed
 * run waiting its retry).
 */
export async function jobBriefPending(record: Record<string, any> | null | undefined,
  brief: { summary?: unknown; successCriteria?: any } | null | undefined): Promise<boolean> {
  const sources = sourcesOf(record, brief);
  if (!sources || !record || projectWebsiteCaptureRights(record).consent_revoked) return false;
  const digest = jobBriefDigest(sources);
  if (storedJobBriefOf(record)?.inputDigest === digest || !(await writerAvailable())) return false;
  const run = record[JOB_BRIEF_RUN_FIELD];
  const running = run?.inputDigest === digest && run.status === "running" && Date.now() - Number(run.claimedAtMs ?? 0) < CLAIM_LOST_AFTER_MS;
  return running || runWaits(run, digest, Date.now(), posterProven(record)) === null;
}

/**
 * The brief's questions for the site's own page, or null when the brief is not used (none current, or fewer than three
 * rows it could show): the site is then asked the catalog's questions.
 */
export function siteJobBriefOf(record: Record<string, any> | null | undefined,
  brief: { summary?: unknown; successCriteria?: any } | null | undefined): StoredJobBrief | null {
  const read = jobBriefOfRecord(record, brief);
  return read.current && jobBriefShowable(read.current, read) ? read.current : null;
}

/**
 * The site's quick questions as its page reads them quickly (`GET /api/job-facts/:token/questions`): the brief's while it
 * is current and used (`siteJobBriefOf`), whether one may still land (`jobBriefPending`), and the answers so far. A job
 * with no current brief gets one started, without waiting, as the status read does. Null for no such job; nothing for a
 * site that withdrew.
 */
export async function siteQuestionsRead(requestId: string): Promise<{ jobBrief: ReturnType<typeof siteJobBriefPayload> | null;
  jobBriefPending: boolean; jobFacts: ReturnType<typeof readJobFacts> } | null> {
  if (!db) throw new Error("store_unavailable");
  const [snapshot, brief] = await Promise.all([db.collection("inboundRequests").doc(requestId).get(), getBrief(requestId)]);
  const record = snapshot.data() as Record<string, any> | undefined;
  if (!record) return null;
  if (projectWebsiteCaptureRights(record).consent_revoked) return { jobBrief: null, jobBriefPending: false, jobFacts: null };
  if (jobBriefOfRecord(record, brief).wanted) requestJobBrief(requestId);
  const shown = siteJobBriefOf(record, brief);
  return { jobBrief: shown ? siteJobBriefPayload(shown) : null, jobBriefPending: shown ? false : await jobBriefPending(record, brief),
    jobFacts: readJobFacts(record) };
}

/* ------------------------------------------------------------------------------------------------- the model's input */

const ESTIMATE_VALUES: ReadonlyArray<[JobBriefEstimateField, (estimates: JobBriefEstimates) => number | string | null]> = [
  ["object_largest_side_m", e => e.largestSideM], ["object_mass_kg_low", e => e.massKg?.low ?? null],
  ["object_mass_kg_high", e => e.massKg?.high ?? null], ["object_surface", e => e.surface], ["pick_to_place_m", e => e.pickToPlaceM],
  ["pick_height_m", e => e.pickHeightM], ["place_height_m", e => e.placeHeightM], ["front_clearance_m", e => e.frontClearanceM],
  ["cycle_seconds", e => e.cycleSeconds],
];

/**
 * The lane's input: only data already held, the site's words and the reading's names through the deterministic pass, and
 * the lessons of the job's kind as read (context only: not in the digest).
 */
function taskInputOf(record: Record<string, any>, sources: JobBriefSources, known: Parameters<typeof siteWordsDeterministic>[1],
  lessons: JobBriefInput["lessons"], place: JobBriefInput["place"] = null): JobBriefInput {
  const plain = (text: string) => siteWordsDeterministic(text, known).replace(/\s+/g, " ").trim();
  const facts = readJobFacts(record);
  const videoEstimates: JobBriefInput["videoEstimates"] = {};
  if (sources.estimates) for (const [field, value] of ESTIMATE_VALUES) {
    const found = value(sources.estimates);
    if (found !== null) videoEstimates[field] = found;
  }
  return {
    sentence: plain(sources.sentence),
    successRule: plain(sources.successRule) || null,
    place,
    reading: { kind: sources.reading.kind, object: sources.reading.object ? plain(sources.reading.object) || null : null,
      others: sources.reading.others.map(plain).filter(Boolean), summary: sources.summary ? plain(sources.summary) || null : null,
      notEvidenced: sources.notEvidenced.map(plain).filter(Boolean) },
    videoEstimates,
    siteAnswers: JOB_FACT_KEYS.filter(key => !isBusinessJobFactKey(key)).flatMap(key => {
      const code = facts?.[key];
      const answer = code === "unsure" ? NOT_SURE_LABEL : code ? jobFactLabel(key, code) : null;
      return answer ? [{ key, answer }] : [];
    }),
    catalog: JOB_FACT_KEYS.filter(key => !isBusinessJobFactKey(key)).map(key => ({ key, label: JOB_FACT_SHORT_LABELS[key], question: JOB_FACT_QUESTIONS[key] })),
    lessons,
  };
}

/* ------------------------------------------------------------------------------------------------- the writer */

/**
 * One run of the lane: the rows the model returned (unchecked), or null when it did not answer. A scripted writer may
 * also say what it cost (`costUsd`); otherwise it costs nothing.
 */
export type JobBriefWriter = (input: JobBriefInput, requestId: string) =>
  Promise<unknown[] | { rows: unknown; kind?: unknown; object?: unknown; title?: unknown; drawing?: unknown;
    /** The facts the description states, with the words that state them (`job_facts_read`). */
    factsRead?: unknown;
    /** A one-sentence draft of what counts as done (`job_done_draft`), or nothing. */
    doneDraft?: unknown; costUsd?: number } | null>;

let writerOverride: JobBriefWriter | null = null;
/** Unit tests and the local journey harness only: a scripted writer in place of the model. Null puts the model back. */
export function useJobBriefWriter(writer: JobBriefWriter | null) {
  writerOverride = writer;
}

async function writerAvailable(): Promise<boolean> {
  if (writerOverride) return true;
  const { getStructuredProviderOrder } = await import("../agents/provider-config");
  return getStructuredProviderOrder("job_brief").length > 0;
}

type RunResult = { rows: unknown; kind?: unknown; object?: unknown; title?: unknown; drawing?: unknown; factsRead?: unknown; doneDraft?: unknown;
  costUsd: number | null; basis: "reported_usage" | "no_provider_request" | "scripted" };

async function runWriter(input: JobBriefInput, requestId: string): Promise<RunResult> {
  if (writerOverride) {
    const answer = await writerOverride(input, requestId);
    if (Array.isArray(answer) || !answer || typeof answer !== "object") return { rows: Array.isArray(answer) ? answer : null, costUsd: 0, basis: "scripted" };
    return { rows: answer.rows, kind: answer.kind, object: answer.object, title: answer.title, drawing: answer.drawing,
      factsRead: answer.factsRead, doneDraft: answer.doneDraft, costUsd: typeof answer.costUsd === "number" ? answer.costUsd : 0, basis: "scripted" };
  }
  const [{ runAgentTask }, { runCostUsd }] = await Promise.all([import("../agents/runtime"), import("./jobLaneSpend")]);
  const result = await runAgentTask<JobBriefInput, { job_brief?: unknown; job_kind?: unknown; job_object?: unknown; job_title?: unknown;
    job_drawing?: unknown; job_facts_read?: unknown; job_done_draft?: unknown }>({
    kind: "job_brief", input, metadata: { request_id: requestId },
  }, { dispatchQueuedOnFinish: false, privacyRequestBinding: { request_id: requestId } });
  const costUsd = runCostUsd(result as { artifacts?: Record<string, unknown> });
  const output = result.status === "completed" ? result.output : null;
  return { rows: output?.job_brief ?? null, kind: output?.job_kind, object: output?.job_object, title: output?.job_title,
    drawing: output?.job_drawing, factsRead: output?.job_facts_read, doneDraft: output?.job_done_draft, costUsd, basis: costUsd === 0 ? "no_provider_request" : "reported_usage" };
}

/**
 * Count one run from a description alone for a job whose poster is not proven against the day's limit
 * (`jobBriefUnprovenDailyLimit`), once per job and set of inputs a day. False when the limit is reached or cannot be
 * read (it fails closed: the job gets today's questions); the claim then records the limit, looked at again in an hour,
 * or at once when the poster is proven.
 */
async function takeUnprovenDailyRun(requestId: string, digest: string): Promise<boolean> {
  const { consumeDailyCaps } = await import("./durableDailyCaps");
  const decision = await consumeDailyCaps({ scope: "job_brief_unproven", idempotencyKey: `${requestId}:${digest.slice(0, 32)}`,
    failClosed: true, caps: [{ name: UNPROVEN_DAILY_CAP, limit: jobBriefUnprovenDailyLimit() }] });
  return decision.allowed;
}

/** The daily limit for unproven posters left no room: recorded on the claim, unless a run is under way for these inputs. */
async function recordUnprovenLimit(requestId: string, digest: string, nowMs: number) {
  const store = db!;
  const ref = store.collection("inboundRequests").doc(requestId);
  await store.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!record) return;
    const run = record[JOB_BRIEF_RUN_FIELD] ?? {};
    if (run.inputDigest === digest && run.status === "running") return;
    tx.set(ref, { [JOB_BRIEF_RUN_FIELD]: { ...run, inputDigest: digest, status: "limit", limit: "unproven_daily",
      limitAtIso: new Date(nowMs).toISOString() } }, { mergeFields: [JOB_BRIEF_RUN_FIELD] });
  });
}

type Claim = { state: "claimed"; token: string; reservationId: string } | { state: "current"; brief: StoredJobBrief }
  | { state: "busy" | "limit" | "gone" };

/**
 * In one transaction on the job record: a new run claimed for these inputs, counted, and held against the job's one
 * spending cap; or why not (a current brief exists, a run is under way or waiting its retry, a limit, a withdrawn site).
 */
async function claimRun(requestId: string, digest: string, maximumUsd: number, nowMs: number): Promise<Claim> {
  const store = db!;
  const { planJobLaneReservation } = await import("./jobLaneSpend");
  const ref = store.collection("inboundRequests").doc(requestId);
  // One claim against the job's cap at a time, of any lane (`jobLaneClaims.ts`): two at once hold the job's record and
  // ledgers against each other, and one aborts and waits out the SDK's backoff.
  return oneJobLaneClaimAtATime(requestId, () => store.runTransaction(async (tx): Promise<Claim> => {
    const record = (await tx.get(ref)).data();
    if (!record || projectWebsiteCaptureRights(record).consent_revoked) return { state: "gone" };
    const stored = storedJobBriefOf(record);
    if (stored?.inputDigest === digest) return { state: "current", brief: stored };
    const run = record[JOB_BRIEF_RUN_FIELD] ?? {};
    const waits = runWaits(run, digest, nowMs, posterProven(record));
    if (waits) return { state: waits };
    const attempts = run.inputDigest === digest ? count(run.attempts) : 0, total = count(run.total);
    const atIso = new Date(nowMs).toISOString();
    const limited = (limit: "job_spending_cap"): Claim => {
      tx.set(ref, { [JOB_BRIEF_RUN_FIELD]: { ...run, inputDigest: digest, status: "limit", limit, limitAtIso: atIso } },
        { mergeFields: [JOB_BRIEF_RUN_FIELD] });
      return { state: "limit" };
    };
    const reservationId = `job_brief-${digest.slice(0, 16)}-${total + 1}`;
    const hold = await planJobLaneReservation(tx, requestId, { lane: "job_brief", reservationId, maximumUsd });
    if (hold.state === "no_job") return { state: "gone" };
    if (hold.state !== "fits") return limited("job_spending_cap");
    const token = randomUUID();
    hold.write(tx);
    tx.set(ref, { [JOB_BRIEF_RUN_FIELD]: { inputDigest: digest, status: "running", attempts: attempts + 1, total: total + 1,
      claimedAtMs: nowMs, claimedAtIso: atIso, claimToken: token, reservationId } }, { mergeFields: [JOB_BRIEF_RUN_FIELD] });
    return { state: "claimed", token, reservationId };
  }));
}

type AskedQuestion = { question: string; choices: string[] };
/** The brief's own questions by id: each row that asks the site, and each follow-up. */
function askedById(rows: readonly JobBriefRow[] | undefined): Map<string, AskedQuestion> {
  const asked = new Map<string, AskedQuestion>();
  for (const row of rows ?? []) if (row.evidence === "ask_site") {
    asked.set(row.id, row);
    if (row.follow_up) asked.set(row.follow_up.id, row.follow_up);
  }
  return asked;
}

/** Whether an answer to a question of the old brief still means the same in the new one: same id, question and choices. */
function sameQuestion(before: AskedQuestion | undefined, after: AskedQuestion | undefined): boolean {
  return Boolean(before && after) && before!.question === after!.question
    && before!.choices.length === after!.choices.length && before!.choices.every((choice, index) => choice === after!.choices[index]);
}

/** What a run read from the site's description (`readDescriptionFacts`), and the description it was checked against. */
type RunReads = { reads: DescriptionRead[]; description: string };

/**
 * The run's end, written only while the claim is still this run's. A brief with enough rows is stored whole, with its
 * digest, and the run records any drawing the code's check did not keep (`drawingDisagreement`); the site's answers to
 * questions the new brief no longer asks in the same words are taken off `job_facts` (an answer is a choice's index, so
 * it would otherwise read as another choice). What the run read from the site's own description is added to `job_facts`
 * in the same write, marked as read (`mergeDescriptionReads`: never over an answer the site gave itself), whether or not
 * its rows were enough for a brief.
 */
async function endRun(requestId: string, token: string,
  end: ({ brief: StoredJobBrief; drawingDisagreement?: JobDrawingDisagreement | null } | { failed: string }) & { read?: RunReads | null }):
  Promise<boolean> {
  const store = db!;
  const ref = store.collection("inboundRequests").doc(requestId);
  return store.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    const run = record?.[JOB_BRIEF_RUN_FIELD];
    if (!record || run?.claimToken !== token || run.status !== "running") return false;
    const endedAtMs = Date.now(), endedAtIso = new Date(endedAtMs).toISOString();
    const facts = record[JOB_FACTS_FIELD];
    // Whenever the brief read the description, an empty reading included: the merge also takes off an answer read before
    // whose words the description no longer holds.
    const withReads = (value: unknown) => end.read
      ? mergeDescriptionReads(value, end.read.reads, end.read.description, endedAtIso, jobPostedMs(record)) : null;
    if ("failed" in end) {
      const read = withReads(facts);
      tx.set(ref, { [JOB_BRIEF_RUN_FIELD]: { ...run, status: "failed", reason: end.failed, endedAtMs, endedAtIso },
        ...(read ? { [JOB_FACTS_FIELD]: read } : {}) }, { mergeFields: [JOB_BRIEF_RUN_FIELD, ...(read ? [JOB_FACTS_FIELD] : [])] });
      return true;
    }
    const before = storedJobBriefOf(record);
    const custom = facts && typeof facts === "object" && facts.custom && typeof facts.custom === "object" ? facts.custom as Record<string, unknown> : null;
    const [was, now] = [askedById(before?.rows), askedById(end.brief.rows)];
    const kept = custom ? Object.fromEntries(Object.entries(custom).filter(([id]) => sameQuestion(was.get(id), now.get(id)))) : null;
    const pruned = custom && kept && Object.keys(kept).length !== Object.keys(custom).length;
    const prunedFacts = pruned ? { ...facts, custom: kept } : facts;
    const nextFacts = withReads(prunedFacts) ?? (pruned ? prunedFacts : null);
    tx.set(ref, {
      [JOB_BRIEF_FIELD]: end.brief,
      // A drawing the code's check did not keep is recorded for staff; a run that kept one clears an earlier record.
      [JOB_BRIEF_RUN_FIELD]: { ...run, status: "done", reason: null, endedAtMs, endedAtIso,
        drawingDisagreement: end.drawingDisagreement ?? null },
      ...(nextFacts ? { [JOB_FACTS_FIELD]: nextFacts } : {}),
    }, { mergeFields: [JOB_BRIEF_FIELD, JOB_BRIEF_RUN_FIELD, ...(nextFacts ? [JOB_FACTS_FIELD] : [])] });
    return true;
  });
}

const inFlight = new Map<string, Promise<StoredJobBrief | null>>();

/**
 * The job's current brief: the stored one when it was written from what the record holds now, else a new run (claimed,
 * counted, held, run, checked and stored). Null when there is none and none could be written now. Never throws for a
 * reason the job pages need to know: a page falls back to the catalog's rows either way.
 */
export async function ensureJobBrief(requestId: string): Promise<StoredJobBrief | null> {
  if (!db || !/^[A-Za-z0-9_-]{1,200}$/.test(requestId)) return null;
  let work = inFlight.get(requestId);
  if (!work) {
    work = writeOnce(requestId).catch(error => {
      logger.warn({ err: error, requestId }, "The job brief could not be written; the job pages show the catalog's rows");
      return null;
    }).finally(() => inFlight.delete(requestId));
    inFlight.set(requestId, work);
  }
  return work;
}

/** Start `ensureJobBrief` without waiting for it (the next read of the page shows the brief). */
export function requestJobBrief(requestId: string): void {
  void ensureJobBrief(requestId);
}

async function writeOnce(requestId: string): Promise<StoredJobBrief | null> {
  const store = db!;
  if (!(await writerAvailable())) return null;
  const [snapshot, brief] = await Promise.all([store.collection("inboundRequests").doc(requestId).get(), getBrief(requestId)]);
  const record = snapshot.data() as Record<string, any> | undefined;
  if (!record || projectWebsiteCaptureRights(record).consent_revoked) return null;
  const sources = sourcesOf(record, brief);
  if (!sources) return null;
  const digest = jobBriefDigest(sources);
  const stored = storedJobBriefOf(record);
  if (stored?.inputDigest === digest) return stored;
  const proven = posterProven(record);
  if (runWaits(record[JOB_BRIEF_RUN_FIELD], digest, Date.now(), proven)) return null;
  // Without the site's identity its words cannot go through the deterministic pass: nothing is sent this time.
  const known = await knownSiteIdentity(record).catch(() => null);
  if (!known) return null;
  const [{ jobBriefTask }, { laneRunMaximumUsd, settleJobLaneSpend }, { lessonsForJobBrief, lessonsForJobBriefOfAnyKind }] = await Promise.all([
    import("../agents/tasks/job-brief"), import("./jobLaneSpend"), import("./jobBriefLessons")]);
  // The lessons of the job's kind as they are now (with no kind yet, the top ones of every kind, each named by its kind):
  // read for this run only, never part of the digest.
  const lessons = sources.reading.kind ? await lessonsForJobBrief(sources.reading.kind) : await lessonsForJobBriefOfAnyKind();
  const input = taskInputOf(record, sources, known, lessons, await jobCityState(record));
  const maximumUsd = await laneRunMaximumUsd("job_brief", Buffer.byteLength(jobBriefTask.build_prompt(input), "utf8"),
    { scripted: Boolean(writerOverride) });
  if (maximumUsd === null) return null;
  // Anyone can post: a run from the description alone for a poster not proven yet counts against the day's limit too.
  if (sources.descriptionOnly && !proven && !(await takeUnprovenDailyRun(requestId, digest))) {
    await recordUnprovenLimit(requestId, digest, Date.now());
    return null;
  }
  const claim = await claimRun(requestId, digest, maximumUsd, Date.now());
  if (claim.state === "current") return claim.brief;
  if (claim.state !== "claimed") return null;
  let result: RunResult = { rows: null, costUsd: null, basis: "reported_usage" };
  let failure: string | null = null;
  try { result = await runWriter(input, requestId); } catch (error) { failure = error instanceof Error ? error.name : "error"; }
  // The hold settles at what the run cost, or stays whole when that is not known (a throw included).
  await settleJobLaneSpend(requestId, claim.reservationId, result.costUsd, result.basis).catch(error =>
    logger.warn({ err: error, requestId }, "The job brief's hold could not be settled; it stays counted in full"));
  if (result.rows === null || result.rows === undefined) { await endRun(requestId, claim.token, { failed: failure ?? "no_answer" }); return null; }
  // What the description itself states (owner, 2026-12-02), each kept only when its words are in the description the model
  // read and the value parses from them (`readDescriptionFacts`).
  const read: RunReads = { reads: readDescriptionFacts(result.factsRead, input.sentence), description: input.sentence };
  const rows = sanitizeJobBriefRows(result.rows, { sentence: input.sentence, estimates: new Set(estimateFieldsMade(sources.estimates)) });
  if (rows.length < JOB_BRIEF_MIN_ROWS) { await endRun(requestId, claim.token, { failed: "too_few_rows", read }); return null; }
  // With no kind and no object from a video, the kind and object the brief read from the description (the object only
  // as the description holds it), and for every job the title for companies; each left out when it does not pass.
  // A more exact kind (folding laundry, sorting, packing and kitting, food portioning) is kept as the reading's kind it is
  // a case of for the questions, and on its own (`descriptionKind`) for offer fit, wherever the video names no kind or only
  // "other" (`pilotJobTypeOf`).
  const sentenceReading = !sources.reading.kind && !sources.reading.object
    ? sanitizeSentenceReading({ kind: readerKindOfBriefKind(result.kind), object: result.object }, input.sentence) : null;
  const descriptionKind = !sources.reading.kind || sources.reading.kind === "other" ? sanitizeDescriptionKind(result.kind) : null;
  const title = sanitizeJobBriefTitle(result.title);
  // The drawing for the job's picture: kept only from the closed list, and only when it does not clearly disagree with
  // the job's own words, its category and its video reading's kind (plain code; the brief's own reading is the same call).
  const { drawing, disagreement } = checkJobDrawing(result.drawing, { sentence: input.sentence,
    taskFamily: anonymizedOpportunityDraft(sources.sentence).taskFamily, readerKind: sources.reading.kind });
  // A draft of what counts as done (design 2026-12-14), only for a job with no success rule yet: shown to the site alone.
  const doneDraft = sources.successRule.trim() ? null : sanitizeJobBriefDoneDraft(result.doneDraft);
  const written: StoredJobBrief = { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, rows, generatedAtIso: new Date().toISOString(), inputDigest: digest,
    ...(sentenceReading ? { sentenceReading } : {}), ...(descriptionKind ? { descriptionKind } : {}), ...(title ? { title } : {}),
    ...(drawing ? { drawing } : {}), ...(doneDraft ? { doneDraft } : {}) };
  return await endRun(requestId, claim.token, { brief: written, drawingDisagreement: disagreement, read }) ? written : null;
}

export function resetJobBriefForTests() {
  inFlight.clear();
  writerOverride = null;
}
