/**
 * A video added to a job check on the home page (owner, 2026-12-20).
 *
 * It is not a job's video. It is stored under its own prefix, away from the capture path that frame extraction watches,
 * so nothing downstream ever picks it up, and no deployment company can see it. What is kept is a copy without sound: the
 * sound is removed before anything is stored or sent to the reader.
 *
 * One request stores the video and starts one reading of it. The reading is sealed with the video's record and handed to
 * the job check as observations (`server/utils/jobAdvice.ts`). A video no check has used is deleted after a day; one a
 * check has used is kept as long as the check, a year, then deleted with its file (`purgeJobCheckVideos`).
 *
 * The reader is a paid call and the job check has no limit of its own, so videos have theirs: a number a day in all and a
 * smaller number from one visitor, counted before any bytes are accepted (`admitJobCheckVideo`). Setting the daily limit
 * to 0 turns videos off.
 */
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { dbAdmin, storageAdmin } from "../../client/src/lib/firebaseAdmin";
import { ADVICE_VERSION } from "../../client/src/lib/jobAdvice";
import {
  JOB_CHECK_VIDEO_MAX_BYTES, JOB_CHECK_VIDEO_MAX_SECONDS, JOB_CHECK_VIDEO_STATEMENT_VERSIONS, jobCheckVideoExtension, type JobCheckVideoState,
} from "../../client/src/lib/jobCheckVideo";
import { GeminiVideoError, analyseAgenticVideo } from "../agents/adapters/gemini-video";
import { normalizeSiteAssessmentUsage } from "../agents/adapters/site-assessment-budget";
import { audioStripFailureCode, stripVideoAudio, type AudioFreeVideo, type VideoBytes } from "../agents/adapters/video-audio-strip";
import { JOB_CHECK_VIDEO_READING_LIMIT, jobCheckVideoInstructions } from "../agents/job-check-video-instructions";
import { getGeminiVideoApiKey, isGeminiVideoConfigured } from "../agents/provider-config";
import { logger } from "../logger";
import { consumeDailyCaps, readDailyCapUsage, type DailyCapOptions } from "./durableDailyCaps";
import { decryptBoundFieldValue, encryptBoundFieldValue } from "./field-encryption";
import { trackBackgroundWork } from "./gracefulShutdown";
import { screened } from "./jobAdvice";
import { jobCheckLifetime } from "./jobEmailLinks";
import { probeCaptureVideo } from "./selfCaptureMediaMetadata";
import { VIDEO_SIGNATURE_BYTES, isAcceptedVideoHeader } from "./videoMagicBytes";

export const jobCheckVideoCollection = "privateJobCheckVideos";
/**
 * What each reading used, for the cost on the staff Numbers page. A video no check used is deleted after a day and one can
 * be taken back sooner, so the count is kept apart: when, which model and how many tokens, with nothing that says whose
 * video it was. Kept as long as a check, then deleted with them (`purgeJobChecks`).
 */
export const videoUsageCollection = "privateJobCheckVideoUsage";
/** Its own prefix: not `scenes/` or `targets/`, no `raw/`, and never named `walkthrough`, so frame extraction skips it. */
const OBJECT_PREFIX = "jobCheckVideos";
/** How long a video no check has used is kept. */
const UNUSED_MS = 24 * 60 * 60 * 1000;
/** A reading still marked as going after this long did not finish (the process stopped): it counts as not read. */
const READING_STALLED_MS = 10 * 60 * 1000;
const CONTENT_TYPES = { mov: "video/quicktime", mp4: "video/mp4" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Videos admitted a day, in all and from one visitor. `BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT=0` turns videos off. */
export const JOB_CHECK_VIDEO_CAP_DEFAULTS = { daily: 100, visitor: 5 } as const;
/** A whole number from a setting's text, or the default when it is unset or not one. */
const wholeNumber = (text: string | undefined, fallback: number) => {
  const value = text?.trim();
  return value && /^\d{1,6}$/.test(value) ? Number(value) : fallback;
};
export function jobCheckVideoLimits(env: NodeJS.ProcessEnv = process.env) {
  // Each setting is read by its own name, so the settings list test (`scripts/env/env-parity.test.ts`) sees both.
  return { daily: wholeNumber(env.BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT, JOB_CHECK_VIDEO_CAP_DEFAULTS.daily),
    visitor: wholeNumber(env.BLUEPRINT_JOB_CHECK_VIDEO_VISITOR_DAILY_LIMIT, JOB_CHECK_VIDEO_CAP_DEFAULTS.visitor) };
}

type RefusalCode = "video_statement_required" | "video_too_large" | "video_content_not_recognized" | "video_unreadable" | "video_too_long"
  | "video_daily_limit" | "video_unavailable" | "video_withdrawn";
/** A video that was not taken: the status to answer with and a fixed code. Never the file's name or contents. */
export class JobCheckVideoRefused extends Error {
  constructor(readonly status: 400 | 413 | 415 | 422 | 429 | 503, readonly code: RefusalCode) {
    super(code);
    this.name = "JobCheckVideoRefused";
  }
}

type VideoBucket = { file(name: string): {
  createWriteStream(options?: Record<string, unknown>): NodeJS.WritableStream;
  delete(options?: Record<string, unknown>): Promise<unknown>;
} };
/** What this module reaches outside itself for; tests replace each. */
export type JobCheckVideoDeps = {
  now: () => number;
  env: NodeJS.ProcessEnv;
  /** Whether a reader can run at all. */
  configured: () => boolean;
  bucket: () => VideoBucket;
  probe: (path: string) => Promise<{ durationSeconds: number }>;
  strip: (video: VideoBytes) => Promise<AudioFreeVideo>;
  read: (video: AudioFreeVideo) => Promise<{ text: string; model: string; usage?: unknown }>;
  caps: DailyCapOptions;
};

/**
 * The model that reads a job check's video: Gemini Neon (owner, 2026-12-20, "i think gemini neon is the move"), by the id
 * Google's model list prints. `BLUEPRINT_JOB_CHECK_VIDEO_MODEL` names another. It is its own setting: the model that reads
 * a posted job's video (`getGeminiVideoModel`) has a spending guard tied to it and is left alone.
 */
export const JOB_CHECK_VIDEO_MODEL = "gemini-4-neon";
export function jobCheckVideoModel(env: NodeJS.ProcessEnv = process.env): string {
  const named = env.BLUEPRINT_JOB_CHECK_VIDEO_MODEL?.trim();
  return named && /^[a-z0-9][a-z0-9.-]{2,63}$/.test(named) ? named : JOB_CHECK_VIDEO_MODEL;
}

/** One reading by the video model: the sound-free copy and the fixed instructions, nothing about the person. */
async function readWithProvider(video: AudioFreeVideo) {
  const apiKey = getGeminiVideoApiKey();
  if (!apiKey) throw new Error("video_reader_unconfigured");
  const model = jobCheckVideoModel();
  const result = await analyseAgenticVideo({ apiKey, model, prompt: jobCheckVideoInstructions(), video, processingMode: "STATIC",
    samplingFps: 2, maxOutputTokens: 8192 });
  return { text: result.text, model: result.processing.model_version, usage: result.usage };
}

function resolve(over: Partial<JobCheckVideoDeps> = {}): JobCheckVideoDeps {
  return {
    now: Date.now,
    env: process.env,
    configured: isGeminiVideoConfigured,
    bucket: () => {
      if (!storageAdmin) throw new Error("Video storage unavailable");
      return storageAdmin.bucket(process.env.FIREBASE_STORAGE_BUCKET || "blueprint-8c1ca.appspot.com") as unknown as VideoBucket;
    },
    probe: path => probeCaptureVideo(path),
    strip: video => stripVideoAudio(video),
    read: readWithProvider,
    caps: {},
    ...over,
  };
}

const records = () => {
  if (!dbAdmin) throw new Error("Video records unavailable");
  return dbAdmin.collection(jobCheckVideoCollection);
};
const sealPath = (id: string) => `${jobCheckVideoCollection}/${id}/reading`;
const warning = (phase: "store" | "read" | "record" | "cleanup", code?: string) =>
  logger.warn({ event: "job_check_video_failed", phase, code }, "Job check video step failed");
const errorCode = (error: unknown) => {
  const code = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  return typeof code === "string" && /^[a-z_]{1,60}$/.test(code) ? code : undefined;
};

/** Whether a video can be taken at all right now: a reader can run and videos are not switched off. Counts nothing. */
export function jobCheckVideoAvailable(deps?: Partial<JobCheckVideoDeps>): boolean {
  const d = resolve(deps);
  return jobCheckVideoLimits(d.env).daily > 0 && d.configured();
}

/** Uploads one visitor may start in a day, whatever becomes of them. It bounds bytes sent by one address; it closes nothing for anyone else. */
export const JOB_CHECK_VIDEO_TRIES_A_DAY = 20;

function refusedBy(decision: { allowed: boolean; reason?: string }): JobCheckVideoRefused {
  return decision.reason === "limit_reached" ? new JobCheckVideoRefused(429, "video_daily_limit") : new JobCheckVideoRefused(503, "video_unavailable");
}

/**
 * Before any of an upload's bytes are read: videos must be on, a reader must be able to run, this visitor must have a try
 * left today, and the day's videos must not already be used up. Only the visitor's own tries are counted here, so empty
 * or broken uploads from one address cannot use up the day for everyone (review, 2026-12-20).
 */
export async function admitJobCheckVideoTry(visitor: string, deps?: Partial<JobCheckVideoDeps>): Promise<void> {
  const d = resolve(deps);
  const limits = jobCheckVideoLimits(d.env);
  if (!limits.daily || !d.configured()) throw new JobCheckVideoRefused(503, "video_unavailable");
  const decision = await consumeDailyCaps({ scope: "job_check_video_try", failClosed: true, caps: [
    { name: "job_check_video_tries_visitor", limit: JOB_CHECK_VIDEO_TRIES_A_DAY, subject: visitor || "unknown" },
  ] }, d.caps);
  if (!decision.allowed) throw refusedBy(decision);
  // A look, not a count: when today's videos are already used up, the bytes are not accepted at all.
  const used = await readDailyCapUsage({ name: "job_check_video_daily" }, d.caps);
  if (used && used.used >= limits.daily) throw new JobCheckVideoRefused(429, "video_daily_limit");
}

/**
 * Count one video against today's limits: in all, and from this visitor. Called once the file is known to be a video the
 * box takes and before its sound is removed, so a paid reading is never started uncounted and a refused file costs the
 * visitor nothing. Refuses when a limit is reached, and when the count cannot be kept.
 */
async function countJobCheckVideo(visitor: string, d: JobCheckVideoDeps): Promise<void> {
  const limits = jobCheckVideoLimits(d.env);
  if (!limits.daily || !d.configured()) throw new JobCheckVideoRefused(503, "video_unavailable");
  const decision = await consumeDailyCaps({ scope: "job_check_video", failClosed: true, caps: [
    { name: "job_check_video_daily", limit: limits.daily },
    { name: "job_check_video_visitor", limit: limits.visitor, subject: visitor || "unknown" },
  ] }, d.caps);
  if (!decision.allowed) throw refusedBy(decision);
}

async function acceptedHeader(path: string): Promise<boolean> {
  const file = await open(path, "r");
  try {
    const head = Buffer.alloc(VIDEO_SIGNATURE_BYTES);
    const { bytesRead } = await file.read(head, 0, VIDEO_SIGNATURE_BYTES, 0);
    return isAcceptedVideoHeader(head.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

/**
 * Take one uploaded file: check it is a video the box takes, remove its sound, store that copy and start reading it.
 * `done` settles when the reading is over, read or not; a request does not wait for it.
 */
export async function storeJobCheckVideo(file: { path: string; size: number; originalname: string }, statement: string, visitor: string,
  deps?: Partial<JobCheckVideoDeps>, wanted: () => boolean = () => true): Promise<{ id: string; done: Promise<void> }> {
  const d = resolve(deps);
  // The line the person saw when they chose the video, by its version: the current one, or one still in force.
  if (!JOB_CHECK_VIDEO_STATEMENT_VERSIONS.some(version => version === statement)) throw new JobCheckVideoRefused(400, "video_statement_required");
  // `wanted` says whether the page that sent the video is still there. One that has gone (the person pressed "Remove
  // video" once the bytes were in) has taken it back: nothing is counted, kept or read (second review, 2026-12-21).
  if (!wanted()) throw new JobCheckVideoRefused(400, "video_withdrawn");
  const extension = jobCheckVideoExtension(file.originalname);
  if (!extension || file.size <= 0 || !(await acceptedHeader(file.path))) throw new JobCheckVideoRefused(415, "video_content_not_recognized");
  if (file.size > JOB_CHECK_VIDEO_MAX_BYTES) throw new JobCheckVideoRefused(413, "video_too_large");

  let seconds: number;
  try {
    seconds = (await d.probe(file.path)).durationSeconds;
  } catch (error) {
    // A file the tool cannot open is the visitor's to change; the tool being away or slow is ours.
    if (errorCode(error) === "video_unreadable") throw new JobCheckVideoRefused(415, "video_unreadable");
    warning("store", errorCode(error));
    throw new JobCheckVideoRefused(503, "video_unavailable");
  }
  if (!(seconds > 0)) throw new JobCheckVideoRefused(415, "video_unreadable");
  if (seconds > JOB_CHECK_VIDEO_MAX_SECONDS) throw new JobCheckVideoRefused(422, "video_too_long");
  // It is a video the box takes: now it counts against the day, before anything is stored or read.
  await countJobCheckVideo(visitor, d);

  let copy: AudioFreeVideo;
  try {
    copy = await d.strip({ body: Readable.toWeb(createReadStream(file.path)) as unknown as ReadableStream<Uint8Array>,
      byteLength: file.size, contentType: CONTENT_TYPES[extension] });
  } catch (error) {
    const code = audioStripFailureCode(error);
    warning("store", code ?? undefined);
    throw code === "audio_strip_unavailable" ? new JobCheckVideoRefused(503, "video_unavailable") : new JobCheckVideoRefused(415, "video_unreadable");
  }

  const id = randomUUID();
  const now = d.now();
  const object = `${OBJECT_PREFIX}/${id}/video.${copy.contentType === "video/quicktime" ? "mov" : "mp4"}`;
  // The record first, then the file: a record always knows where its file is, so the worker that deletes by record can
  // never miss one, whatever stops this request part way (review, 2026-12-20).
  const record = records().doc(id);
  try {
    await record.create({
      schemaVersion: 1, status: "reading" satisfies JobCheckVideoState, createdAt: now, expiresAt: now + UNUSED_MS, expires_at: new Date(now + UNUSED_MS),
      statement, notice: ADVICE_VERSION, object, bytes: copy.byteLength, seconds: Math.round(seconds), contentType: copy.contentType, sha256: copy.sha256,
    });
  } catch (error) {
    warning("store", errorCode(error));
    await copy.cleanup().catch(() => undefined);
    throw new JobCheckVideoRefused(503, "video_unavailable");
  }
  try {
    await pipeline(Readable.fromWeb(copy.open() as unknown as NodeReadableStream<Uint8Array>), d.bucket().file(object).createWriteStream({
      contentType: copy.contentType, resumable: false, metadata: { metadata: { job_check_video: id } }, preconditionOpts: { ifGenerationMatch: 0 },
    }));
  } catch (error) {
    warning("store", errorCode(error));
    await copy.cleanup().catch(() => undefined);
    await Promise.resolve().then(() => d.bucket().file(object).delete({ ignoreNotFound: true })).catch(() => undefined);
    await record.delete().catch(() => undefined);
    throw new JobCheckVideoRefused(503, "video_unavailable");
  }
  if (!wanted()) {
    // Taken back while it was being stored: out it comes, before any reading starts.
    await copy.cleanup().catch(() => undefined);
    await Promise.resolve().then(() => d.bucket().file(object).delete({ ignoreNotFound: true })).catch(() => warning("cleanup"));
    await record.delete().catch(() => warning("cleanup"));
    throw new JobCheckVideoRefused(400, "video_withdrawn");
  }
  const done = trackBackgroundWork(readStored(id, copy, d).finally(() => copy.cleanup().catch(() => undefined)));
  return { id, done };
}

const list = z.array(z.unknown()).nullish();
// Only these fields are read. A reader that adds a time or a count has it ignored: figures come from the person's words.
const readingSchema = z.object({ shows_work: z.boolean(), summary: z.string(), steps: list, items: list, hard_for_a_robot: list,
  people_visible: z.boolean().nullish() });
/** What is kept of one reading, sealed: the summary and three short lists. */
type Seen = { summary: string; steps: string[]; items: string[]; hard: string[] };
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
/** The lines of a list that are short text and pass the description's own screen; the rest are dropped, not the reading. */
function lines(values: unknown[] | null | undefined, most: number, longest: number): string[] {
  return (values ?? []).filter((value): value is string => typeof value === "string").map(tidy)
    .filter(line => line.length > 0 && line.length <= longest && screened(`Seen: ${line}`)).slice(0, most);
}
/** The reading as the check is handed it: the summary, then each list that holds anything, in plain sentences. */
function seenText(seen: Seen): string {
  const part = (label: string, values: string[]) => values.length ? `${label}: ${values.join("; ")}.` : "";
  return [seen.summary, part("Steps seen", seen.steps), part("Items handled", seen.items), part("Looks hard for a robot", seen.hard)].filter(Boolean).join(" ");
}
/** The reader is asked for JSON only; one wrapped in other text is still read. */
function parseReading(text: string) {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return readingSchema.safeParse(JSON.parse(text.slice(start, end + 1))).data ?? null;
  } catch {
    return null;
  }
}

/** Keep what one reading used. The model asked for is the one that is priced; counts not reported are left out, never 0. */
async function recordUsage(usage: unknown, d: JobCheckVideoDeps): Promise<void> {
  const { input_tokens: inputTokens, output_tokens: outputTokens } = normalizeSiteAssessmentUsage("gemini", usage);
  const at = d.now();
  try {
    if (!dbAdmin) throw new Error("Video records unavailable");
    await dbAdmin.collection(videoUsageCollection).doc(randomUUID()).set({ at, expires_at: new Date(at + jobCheckLifetime),
      model: jobCheckVideoModel(d.env), ...(inputTokens !== null && outputTokens !== null ? { inputTokens, cachedTokens: 0, outputTokens } : {}) });
  } catch { warning("record"); }
}

/** Read the stored copy once and record the outcome. What the video shows is kept sealed; a failure keeps only a fixed reason. */
async function readStored(id: string, copy: AudioFreeVideo, d: JobCheckVideoDeps): Promise<void> {
  let outcome: Record<string, unknown>;
  let used: unknown;
  try {
    const { text, model, usage } = await d.read(copy);
    used = usage;
    const reading = parseReading(text);
    const summary = tidy(reading?.summary ?? "").slice(0, JOB_CHECK_VIDEO_READING_LIMIT);
    if (!reading) outcome = { status: "unread", reason: "unparsed" };
    else if (!reading.shows_work) outcome = { status: "unread", reason: "not_work" };
    // The same screen the description passes: no contact details, nothing that identifies a person or a place.
    else if (!summary || !screened(summary)) outcome = { status: "unread", reason: "screened" };
    else {
      const seen: Seen = { summary, steps: lines(reading.steps, 8, 120), items: lines(reading.items, 8, 60), hard: lines(reading.hard_for_a_robot, 5, 160) };
      outcome = { status: "read", model, peopleVisible: reading.people_visible ?? null,
        sealedReading: await encryptBoundFieldValue(JSON.stringify(seen), sealPath(id)) };
    }
  } catch (error) {
    warning("read", errorCode(error));
    outcome = { status: "unread", reason: "reader_failed" };
    // An answer that was cut off is still billed, and says what it used.
    if (error instanceof GeminiVideoError) used = error.evidence?.usage;
  }
  await Promise.all([records().doc(id).update({ ...outcome, readAt: d.now() }).catch(() => warning("record")), recordUsage(used, d)]);
}

async function current(id: string, d: JobCheckVideoDeps) {
  if (!UUID.test(id)) return null;
  const row = (await records().doc(id).get()).data();
  return row && typeof row.expiresAt === "number" && row.expiresAt > d.now() ? row : null;
}

/** Where a video stands, for the page that sent it; null for an id this does not hold. */
export async function jobCheckVideoStatus(id: string, deps?: Partial<JobCheckVideoDeps>): Promise<JobCheckVideoState | null> {
  const d = resolve(deps);
  const row = await current(id, d);
  if (!row) return null;
  if (row.status === "read" || row.status === "unread") return row.status;
  return d.now() - row.createdAt > READING_STALLED_MS ? "unread" : "reading";
}

/** What the video shows, for the check; null unless it was read. */
export async function jobCheckVideoReading(id: string, deps?: Partial<JobCheckVideoDeps>): Promise<string | null> {
  const d = resolve(deps);
  const row = await current(id, d);
  if (row?.status !== "read" || !row.sealedReading) return null;
  return seenText(JSON.parse(await decryptBoundFieldValue(row.sealedReading, sealPath(id))) as Seen);
}

/** A check used this video: keep it as long as the check. The first use sets the date; later ones leave it. */
export async function claimJobCheckVideo(id: string, deps?: Partial<JobCheckVideoDeps>): Promise<boolean> {
  const d = resolve(deps);
  const row = await current(id, d);
  if (!row) return false;
  if (typeof row.claimedAt !== "number") {
    const now = d.now();
    await records().doc(id).update({ claimedAt: now, expiresAt: now + jobCheckLifetime, expires_at: new Date(now + jobCheckLifetime) });
  }
  return true;
}

/**
 * The person who sent a video takes it back: its file and its record are deleted now. The id is theirs alone (the upload
 * returned it to their page), so holding it is the right to do this. False when there is nothing to delete.
 */
export async function deleteJobCheckVideo(id: string, deps?: Partial<JobCheckVideoDeps>): Promise<boolean> {
  const d = resolve(deps);
  const row = await current(id, d);
  if (!row) return false;
  if (typeof row.object === "string" && row.object.startsWith(OBJECT_PREFIX + "/")) await d.bucket().file(row.object).delete({ ignoreNotFound: true });
  await records().doc(id).delete();
  return true;
}

/**
 * Delete videos past their time: the file first, then the record, so a record always points at a file that may still
 * exist and a failed deletion is tried again on the next pass. No TTL configuration is needed.
 */
export async function purgeJobCheckVideos(deps?: Partial<JobCheckVideoDeps>): Promise<void> {
  const d = resolve(deps);
  try {
    const expired = await records().where("expiresAt", "<=", d.now()).limit(50).get();
    for (const row of expired.docs) {
      const object = row.data().object;
      try {
        if (typeof object === "string" && object.startsWith(OBJECT_PREFIX + "/")) await d.bucket().file(object).delete({ ignoreNotFound: true });
        await row.ref.delete();
      } catch { warning("cleanup"); }
    }
  } catch { warning("cleanup"); }
}
