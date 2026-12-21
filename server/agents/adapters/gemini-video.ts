/**
 * Native video understanding, as an agent-runtime provider.
 *
 * ## Why an adapter and not a helper
 *
 * Because the safety value in this repo is not in the model call — it is in
 * everything `runAgentTask` wraps around one: the pre-run cost stop, the rolling
 * spend guardrail, run persistence, checkpoints, runtime events, dedupe
 * fingerprints and outcome grading. A standalone `analyseVideo()` utility would
 * sit outside all of it. Registering as a provider means video inference is
 * budgeted, logged and replayable exactly like every other lane.
 *
 * ## Why Gemini specifically
 *
 * It is the only provider in this stack whose API ingests video directly. The
 * others take pre-extracted frames, which loses what this lane is for: real
 * elapsed time between frames, the whole basis of the cycle measurement.
 * Gemini returns timestamps that refer to the actual clip. Agentic requests
 * require a paired media-tool trace; short website reviews use a fixed static
 * frame sample.
 *
 * ## No sound
 *
 * The lane does not use audio, and phone footage of a workplace records what
 * people nearby say. Every upload goes through `uploadVideoFile`, which accepts
 * only a video-only copy made by `stripVideoAudio` (remuxed without the audio
 * track, then read back to prove it holds no audio). If sound cannot be
 * removed, the video is not sent and the run fails with an `audio_strip_*`
 * code. See `video-audio-strip.ts`.
 *
 * Gemini is already a provider in this repo. The explicit REST request retains
 * media-processing fields unsupported by the older text SDK dependency.
 *
 * ## Fetching the footage
 *
 * Sites give us a link and keep custody. That link is fetched here, in the
 * worker, bounded by size and content type, and the bytes are handed to the
 * model through its Files API, deleted there once read, and then dropped. Nothing is copied into Fullshift storage: the
 * site revokes by unsharing, exactly as `taskVideoField` promises, and that
 * promise stays true only if we never keep a second copy. The video-only copy
 * made for the upload is a temporary file, deleted when the run ends.
 */
import { reserveCaptureCoverageInference } from "../../utils/captureCoverageInferenceBudget";
import { GEMINI_VIDEO_CALL_RESERVATION_USD, GEMINI_VIDEO_PRICED_MODEL, priceSiteAssessmentUsage } from "./site-assessment-budget";
import { createHash } from "node:crypto";
import type { ZodType } from "zod";

import type { AgentResult, NormalizedAgentTask } from "../types";
import { getGeminiVideoApiKey } from "../provider-config";
import { outputCorrectionEvidence, outputCorrectionPrompt, usageCount } from "./output-correction";
import { fetchPublicVideo } from "./public-video-fetch";
import { AudioStripError, isAudioFreeVideo, stripVideoAudio, type AudioFreeVideo } from "./video-audio-strip";

/**
 * Bounds what the worker holds in memory for a link that does not declare its length. A link that declares it (every
 * stored upload's signed URL) is streamed to a temporary file instead and is bounded by `MAX_STREAMED_VIDEO_BYTES`.
 */
const MAX_VIDEO_BYTES = 64 * 1024 * 1024;
/**
 * The largest streamed video the reading takes: `SELF_CAPTURE_MAX_UPLOAD_BYTES` when set, else 2 GiB, the upload limit
 * until 2026-12-02 (`server/routes/self-capture-uploads.ts` now takes 1,000,000,000 bytes by default), so a video stored
 * under the old limit is still read. It bounds the temporary file on disk.
 */
const maxStreamedVideoBytes = () => {
  const configured = Number(process.env.SELF_CAPTURE_MAX_UPLOAD_BYTES);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 2 * 1024 * 1024 * 1024;
};
/**
 * Above this size the copy sent to the provider is a smaller sound-free reading copy (`stripVideoAudio`): fewer
 * frames and pixels than a phone records, still more than the video tasks sample. A smaller video is sent as uploaded,
 * without its sound. What a reading costs depends on the video's length, not its bytes.
 */
export const READING_COPY_ABOVE_BYTES = 64 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60_000;
const ANALYSIS_TIMEOUT_MS = 5 * 60_000;
const MAX_OUTPUT_TOKENS = 32_768;

interface VideoResponsePart {
  text?: string;
  thought?: boolean;
  toolCall?: { toolType?: string };
  toolResponse?: { toolType?: string };
  tool_call?: { tool_type?: string };
  tool_response?: { tool_type?: string };
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
}

const GEMINI_API = "https://generativelanguage.googleapis.com";
const FILE_ACTIVE_TIMEOUT_MS = 3 * 60_000;
const FILE_POLL_INTERVAL_MS = 2_000;

type UploadedVideo = { name: string; uri: string; mimeType: string };
/**
 * Hand the clip to Gemini's Files API and wait until it can be read.
 *
 * The Pipeline's working Gemini video lanes all go this way; sending a phone
 * clip inline never completed in production (the 60MB dishwasher upload sat
 * until the analysis timeout). The file is deleted once the analysis is done,
 * so the only copy that outlives the call is the one the site uploaded to us.
 */
/**
 * The clip as it is read from its source. Linked clips with a declared length
 * stream from storage; the source-verified SDK path retains one Buffer. It is
 * never uploaded as is: `stripVideoAudio` writes the video-only copy that is.
 */
export interface VideoSource {
  body: Buffer | ReadableStream<Uint8Array>;
  byteLength: number;
  contentType: string;
}

/** The only place video bytes leave for Gemini, and it takes only audio-free copies. */
async function uploadVideoFile(input: {
  apiKey: string; video: AudioFreeVideo;
}, fetcher: typeof fetch, sleep: (ms: number) => Promise<void>): Promise<UploadedVideo> {
  if (!isAudioFreeVideo(input.video)) {
    throw new AudioStripError("audio_strip_required", "Only a video-only copy may be sent to Gemini");
  }
  const start = await fetcher(`${GEMINI_API}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": input.apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(input.video.byteLength),
      "X-Goog-Upload-Header-Content-Type": input.video.contentType,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body: JSON.stringify({ file: { display_name: "blueprint-site-capture" } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!start.ok || !uploadUrl) {
    throw new GeminiVideoError("gemini_video_upload_failed", `Gemini file upload start returned HTTP ${start.status}`);
  }
  const finish = await fetcher(uploadUrl, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Command": "upload, finalize",
      "X-Goog-Upload-Offset": "0",
      "Content-Type": input.video.contentType,
      // Declared so a streamed body goes out at a fixed length, not chunked.
      "Content-Length": String(input.video.byteLength),
    },
    signal: AbortSignal.timeout(ANALYSIS_TIMEOUT_MS),
    body: input.video.open(),
    duplex: "half",
  } as RequestInit);
  if (!finish.ok) {
    throw new GeminiVideoError("gemini_video_upload_failed", `Gemini file upload returned HTTP ${finish.status}`);
  }
  let file = ((await finish.json()) as { file?: { name?: string; uri?: string; mimeType?: string; state?: string } }).file;
  const deadline = Date.now() + FILE_ACTIVE_TIMEOUT_MS;
  while (file?.name && file.state !== "ACTIVE") {
    if (file.state === "FAILED") {
      throw new GeminiVideoError("gemini_video_file_failed", "Gemini could not process the uploaded video");
    }
    if (Date.now() >= deadline) {
      throw new GeminiVideoError("gemini_video_file_timeout", "Gemini did not finish processing the uploaded video");
    }
    await sleep(FILE_POLL_INTERVAL_MS);
    const poll = await fetcher(`${GEMINI_API}/v1beta/${file.name}`, {
      headers: { "x-goog-api-key": input.apiKey },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!poll.ok) {
      throw new GeminiVideoError("gemini_video_file_failed", `Gemini file status returned HTTP ${poll.status}`);
    }
    file = (await poll.json()) as typeof file;
  }
  if (!file?.name || !file.uri) {
    throw new GeminiVideoError("gemini_video_upload_failed", "Gemini did not return the uploaded file");
  }
  return { name: file.name, uri: file.uri, mimeType: file.mimeType || input.video.contentType };
}

async function deleteVideoFile(apiKey: string, name: string, fetcher: typeof fetch) {
  // Best effort: the Files API also expires uploads on its own after 48 hours.
  await fetcher(`${GEMINI_API}/v1beta/${name}`, {
    method: "DELETE",
    headers: { "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch(() => undefined);
}

/**
 * Explicit REST fields avoid silently dropping new fields in the old SDK.
 *
 * A raw source is stripped of sound here, before anything is uploaded, and its
 * copy is deleted afterwards. A caller that already holds an audio-free copy
 * (to strip before reserving budget) passes it and keeps ownership of it.
 */
export async function analyseAgenticVideo(input: {
  apiKey: string;
  model: string;
  prompt: string;
  video: VideoSource | AudioFreeVideo;
  processingMode?: "AGENTIC" | "STATIC";
  samplingFps?: number;
  maxOutputTokens?: number;
  /** Recheck source/consent after upload, immediately before generation. */
  beforeGenerate?: () => Promise<void>;
  /** The billable request: "sent" just before it goes, "rejected" when it is answered with an error status. */
  onGenerate?: (request: "sent" | "rejected") => void;
}, fetcher: typeof fetch = fetch, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
strip: (video: VideoSource) => Promise<AudioFreeVideo> = (video) => stripVideoAudio(video, { readingCopyAboveBytes: READING_COPY_ABOVE_BYTES })) {
  const owned = isAudioFreeVideo(input.video) ? null : await strip(input.video as VideoSource);
  const providerVideo = owned ?? (input.video as AudioFreeVideo);
  try {
    const video = await uploadVideoFile({ apiKey: input.apiKey, video: providerVideo }, fetcher, sleep);
    try {
      const result = await generateFromVideo(input, video, fetcher);
      return { ...result, processing: { ...result.processing, audio: "removed" as const },
        provider_video: { bytes: providerVideo.byteLength, sha256: providerVideo.sha256, content_type: providerVideo.contentType } };
    } finally {
      await deleteVideoFile(input.apiKey, video.name, fetcher);
    }
  } finally {
    await owned?.cleanup();
  }
}

async function generateFromVideo(input: { apiKey: string; model: string; prompt: string;
  processingMode?: "AGENTIC" | "STATIC"; samplingFps?: number; maxOutputTokens?: number;
  beforeGenerate?: () => Promise<void>; onGenerate?: (request: "sent" | "rejected") => void },
  video: UploadedVideo, fetcher: typeof fetch) {
  const processingMode = input.processingMode ?? "AGENTIC";
  const model = input.model, apiKey = input.apiKey;
  // Source rechecks cannot change the frozen generation request.
  const generationRequest = {
    contents: [{ role: "user", parts: [
      { text: input.prompt },
      { file_data: { mime_type: video.mimeType, file_uri: video.uri }, media_processing: processingMode,
        ...(processingMode === "STATIC" && input.samplingFps ? { video_metadata: { fps: input.samplingFps } } : {}) },
    ] }],
    // 8192 truncated a retained real review; preserve the existing combined
    // answer/reasoning allowance rather than shrinking it to fit a test budget.
    generationConfig: { responseMimeType: "application/json", temperature: 0,
      maxOutputTokens: input.maxOutputTokens ?? MAX_OUTPUT_TOKENS },
  };
  const generationBody = JSON.stringify(generationRequest);
  await input.beforeGenerate?.();
  input.onGenerate?.("sent");
  const response = await fetcher(
    `${GEMINI_API}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(ANALYSIS_TIMEOUT_MS),
      body: generationBody,
    },
  );
  // Do not include upstream error bodies: they can echo source URLs or tokens.
  if (!response.ok) {
    input.onGenerate?.("rejected");
    throw new GeminiVideoError("gemini_video_provider_failed", `Gemini returned HTTP ${response.status}`);
  }
  const payload = await response.json() as {
    candidates?: Array<{ finishReason?: string; content?: { parts?: VideoResponsePart[] } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
    modelVersion?: string;
  };
  const candidate = payload.candidates?.[0];
  const evidence = { text: (candidate?.content?.parts ?? []).filter(part => !part.thought && typeof part.text === "string").map(part => part.text).join("\n"), usage: payload.usageMetadata };
  if (candidate?.finishReason !== "STOP") {
    // The reason and token counts, never content: enough to tell a budget
    // from a safety stop without a second paid call to find out.
    const usage = payload.usageMetadata;
    throw new GeminiVideoError("gemini_video_incomplete",
      `Gemini did not finish the video analysis (finishReason=${candidate?.finishReason ?? "none"}, `
      + `candidatesTokens=${usage?.candidatesTokenCount ?? "?"}, totalTokens=${usage?.totalTokenCount ?? "?"})`, evidence);
  }
  const parts = candidate.content?.parts ?? [];
  const calls = parts.filter((part) =>
    (part.toolCall?.toolType ?? part.tool_call?.tool_type) === "MEDIA_PROCESSING").length;
  const responses = parts.filter((part) =>
    (part.toolResponse?.toolType ?? part.tool_response?.tool_type) === "MEDIA_PROCESSING").length;
  if (processingMode === "AGENTIC" && (!calls || !responses)) {
    throw new GeminiVideoError("gemini_video_agentic_trace_missing", "Video navigation was requested but not evidenced by the response", evidence);
  }
  return {
    text: parts.filter((part) => !part.thought && typeof part.text === "string").map((part) => part.text).join("\n"),
    usage: payload.usageMetadata,
    content: candidate.content,
    processing: { mode: processingMode.toLowerCase(), media_tool_calls: calls, media_tool_responses: responses,
      ...(processingMode === "STATIC" ? { sampling_fps_requested: input.samplingFps ?? null } : {}),
      model_version: payload.modelVersion ?? model },
  };
}

const SUPPORTED_VIDEO_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
  "video/mpeg",
] as const;

export class GeminiVideoError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly evidence?: { text: string; usage?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number } },
  ) {
    super(message);
  }
}

const resolveApiKey = getGeminiVideoApiKey;

/**
 * Reject anything that is not a plain public https link before fetching it.
 *
 * The URL arrives from a public form, so it is attacker-controlled. Blocking
 * non-https, embedded credentials and loopback/private hosts keeps this from
 * becoming an SSRF primitive that reads the worker's own network.
 */
export function assertFetchableVideoUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new GeminiVideoError("video_url_invalid", "Task video URL is not a valid URL");
  }

  if (url.protocol !== "https:") {
    throw new GeminiVideoError("video_url_not_https", "Task video URL must be https");
  }
  if (url.username || url.password) {
    throw new GeminiVideoError(
      "video_url_has_credentials",
      "Task video URL must not embed credentials",
    );
  }

  const host = url.hostname.toLowerCase();
  const isPrivate =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "[::1]" ||
    host === "0.0.0.0";
  if (isPrivate) {
    throw new GeminiVideoError(
      "video_url_private_host",
      "Task video URL must point at a public host",
    );
  }

  return url;
}

const GENERIC_CONTENT_TYPES = new Set(["", "application/octet-stream", "binary/octet-stream"]);
const VIDEO_TYPE_BY_EXTENSION: Record<string, string> = {
  mov: "video/quicktime", mp4: "video/mp4", m4v: "video/x-m4v", webm: "video/webm", mpeg: "video/mpeg", mpg: "video/mpeg",
};

/**
 * The served type, or the file's own extension when the host only said
 * "bytes". Storage serves an object under whatever type it was saved with, and
 * a browser upload the browser could not classify was saved as
 * `application/octet-stream`. A share page still reports `text/html` and is
 * still refused.
 */
function videoContentType(served: string | null, url: URL): string {
  const type = (served || "").split(";")[0].trim().toLowerCase();
  if (!GENERIC_CONTENT_TYPES.has(type)) return type;
  const extension = /\.([a-z0-9]+)$/i.exec(url.pathname)?.[1]?.toLowerCase() ?? "";
  return VIDEO_TYPE_BY_EXTENSION[extension] ?? type;
}

/**
 * Open the clip for reading, measured and hashed as it is read.
 *
 * Streamed when the link declares its length (storage signed URLs always do),
 * and bounded in memory otherwise. `receipt()` is complete once the body has
 * been read to the end.
 *
 * Many share links (Drive, Dropbox) return an HTML viewer page rather than
 * bytes. That is a normal and frequent outcome, and it is reported as its own
 * error code so the caller can tell "the site shared something we cannot read"
 * from "the model failed" — the first needs a note to the operator, the second
 * needs a retry.
 */
export async function openVideo(
  rawUrl: string,
  fetcher: typeof fetch = (input, init) => fetchPublicVideo(String(input), {
    signal: init?.signal, validateUrl: assertFetchableVideoUrl,
  }),
): Promise<VideoSource & { receipt: () => { bytes: number; sha256: string } }> {
  const url = assertFetchableVideoUrl(rawUrl);
  const controller = new AbortController();
  let timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let streaming = false;

  try {
    const response = await fetcher(url.toString(), {
      redirect: "follow",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new GeminiVideoError(
        "video_fetch_failed",
        `Task video link returned HTTP ${response.status}`,
      );
    }

    const contentType = videoContentType(response.headers.get("content-type"), url);
    if (!(SUPPORTED_VIDEO_TYPES as readonly string[]).includes(contentType)) {
      throw new GeminiVideoError(
        "video_not_directly_readable",
        `Task video link served ${contentType || "an unknown type"} rather than a video file. Share-page links need a direct-download URL.`,
      );
    }

    const declaredLength = Number(response.headers.get("content-length") || 0);
    // Streamed to disk, never held in memory: the bound is what the start form accepts.
    const streamLimit = maxStreamedVideoBytes();
    if (declaredLength > streamLimit) {
      throw new GeminiVideoError(
        "video_too_large",
        `Task video is ${Math.round(declaredLength / 1024 / 1024)}MB; the limit is ${Math.round(streamLimit / 1024 / 1024)}MB`,
      );
    }

    const hash = createHash("sha256");
    let read = 0;
    const receipt = () => ({ bytes: read, sha256: hash.copy().digest("hex") });

    if (declaredLength > 0 && response.body) {
      // The read now lasts as long as the upload it feeds, so it gets the
      // upload's bound rather than the header fetch's.
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(), ANALYSIS_TIMEOUT_MS);
      const measured = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, sink) {
          read += chunk.byteLength;
          if (read > declaredLength) {
            sink.error(new GeminiVideoError("video_length_mismatch", "Task video is longer than its link declared"));
            return;
          }
          hash.update(chunk);
          sink.enqueue(chunk);
        },
        flush(sink) {
          clearTimeout(timeout);
          if (read !== declaredLength) {
            sink.error(new GeminiVideoError("video_length_mismatch", "Task video is shorter than its link declared"));
          }
        },
      }));
      streaming = true;
      return { body: measured, byteLength: declaredLength, contentType, receipt };
    }

    // Without a declared length, enforce the cap before retaining each chunk.
    // arrayBuffer() would consume and allocate the entire response first.
    const chunks: Uint8Array[] = [];
    const reader = response.body?.getReader();
    if (reader) {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (read + value.byteLength > MAX_VIDEO_BYTES) {
            throw new GeminiVideoError("video_too_large", `Task video exceeds the ${MAX_VIDEO_BYTES / 1024 / 1024}MB limit`);
          }
          read += value.byteLength;
          // A producer can reuse its buffer on the next read. Retain the same
          // immutable bytes that the receipt hashes, after checking the cap.
          const retained = Buffer.from(value);
          hash.update(retained);
          chunks.push(retained);
        }
      } catch (error) {
        // Stop later data; cancellation failure must not replace the original
        // size, transport or timeout diagnosis.
        // Underlying cancellation can stall; do not await it before reporting
        // the original error. Abort the owned HTTP request as well.
        void reader.cancel().catch(() => undefined);
        controller.abort();
        throw error;
      } finally {
        reader.releaseLock();
      }
    }
    const bytes = Buffer.concat(chunks, read);
    if (bytes.byteLength === 0) {
      throw new GeminiVideoError("video_empty", "Task video link returned no data");
    }
    if (bytes.byteLength > MAX_VIDEO_BYTES) {
      throw new GeminiVideoError(
        "video_too_large",
        `Task video exceeds the ${MAX_VIDEO_BYTES / 1024 / 1024}MB limit`,
      );
    }

    return { body: bytes, byteLength: bytes.byteLength, contentType, receipt };
  } catch (error) {
    // Header/type rejection must stop the owned transport as well as reads.
    controller.abort();
    if (error instanceof GeminiVideoError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new GeminiVideoError("video_fetch_timeout", "Task video link timed out");
    }
    throw new GeminiVideoError(
      "video_fetch_failed",
      error instanceof Error ? error.message : "Task video link could not be read",
    );
  } finally {
    if (!streaming) clearTimeout(timeout);
  }
}

function extractJsonPayload(rawText: string) {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new GeminiVideoError("empty_response", "Gemini returned an empty response");
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new GeminiVideoError("non_json_response", "Gemini returned non-JSON output");
  }
}

/**
 * The video URL lives on the task input rather than in a dedicated field so the
 * adapter stays generic: any future task that needs footage supplies the same key.
 */
function readVideoUrl(input: unknown): string {
  const url =
    input && typeof input === "object"
      ? (input as Record<string, unknown>).taskVideoUrl ?? (input as Record<string, unknown>).videoUrl
      : null;
  if (typeof url !== "string" || !url.trim()) {
    throw new GeminiVideoError(
      "video_url_missing",
      "site_video_evidence requires taskVideoUrl on the task input",
    );
  }
  return url.trim();
}

export async function runGeminiVideoTask<TInput, TOutput>(
  task: NormalizedAgentTask<TInput, TOutput>,
): Promise<AgentResult<TOutput>> {
  const base: Pick<AgentResult<TOutput>, "provider" | "runtime" | "model" | "tool_mode"> = {
    provider: "gemini_video",
    runtime: "gemini_video",
    model: task.model,
    tool_mode: task.tool_policy.mode,
  };

  const apiKey = resolveApiKey();
  if (!apiKey) {
    return {
      ...base,
      status: "failed",
      error: "gemini_video_not_configured",
      requires_human_review: true,
      requires_approval: false,
      artifacts: { inference_not_invoked: true },
    };
  }

  let coverageAdmission: Awaited<ReturnType<typeof reserveCaptureCoverageInference>> | undefined;
  const coverageReservations: unknown[] = [];
  const receipts: Array<Record<string, unknown>> = [], usageSamples: Array<Record<string, unknown>> = [];
  // One sample for each request that may have been billed. It has no cost until the answer's usage prices it, and then
  // counts at its full reservation; a model with no price row has neither.
  const reservation = task.model === GEMINI_VIDEO_PRICED_MODEL ? GEMINI_VIDEO_CALL_RESERVATION_USD : null;
  // Whether any request was made, and whether the current one may have been billed: sent, and not refused.
  let requested = false, mayBeBilled = false;
  const onGenerate = (request: "sent" | "rejected") => {
    requested = true;
    mayBeBilled = request === "sent";
    if (mayBeBilled) usageSamples.push({ estimated_total_cost_usd: null, reserved_max_cost_usd: reservation });
    else usageSamples.pop();
  };
  const authorizeCoverage = async () => {
    mayBeBilled = false;
    if (task.kind !== "capture_coverage") return;
    coverageAdmission = await reserveCaptureCoverageInference(task.model, task.metadata);
    coverageReservations.push(coverageAdmission.receipt);
  };
  const artifacts: Record<string, unknown> = { output_repairs: receipts, usage_samples: usageSamples, coverage_inference_reservations: coverageReservations };
  let retainedVideo: Awaited<ReturnType<typeof openVideo>> | undefined;
  let providerVideo: AudioFreeVideo | undefined;
  let rawText = "", promptTokens = 0, completionTokens = 0, totalTokens = 0;
  let promptComplete = true, outputComplete = true, totalComplete = true, reasoningTokens = 0;
  const retainUsage = (usage: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number } | undefined) => {
    const cost = reservation === null ? null : priceSiteAssessmentUsage("gemini", usage, Date.now()).cost_usd;
    usageSamples[usageSamples.length - 1] = { ...(usage || {}), estimated_total_cost_usd: cost, reserved_max_cost_usd: reservation };
    const input = usageCount(usage?.promptTokenCount), visibleOutput = usageCount(usage?.candidatesTokenCount), thoughts = usage?.thoughtsTokenCount === undefined ? 0 : usageCount(usage.thoughtsTokenCount), total = usageCount(usage?.totalTokenCount);
    const output = visibleOutput !== null && thoughts !== null ? visibleOutput + thoughts : null;
    reasoningTokens += thoughts ?? 0;
    promptComplete &&= input !== null; outputComplete &&= output !== null; totalComplete &&= total !== null;
    promptTokens += input ?? 0; completionTokens += output ?? 0; totalTokens += total ?? 0;
  };
  /** The run's cost record, in the shape the other adapters write (`extractAgentCostTelemetry` reads it). */
  const account = () => {
    const unknown = usageSamples.filter(sample => typeof sample.estimated_total_cost_usd !== "number").length;
    // Requests went out and none was answered: how many tokens they used is not known either.
    const unanswered = usageSamples.length > 0 && usageSamples.every(sample => Object.keys(sample).length === 2);
    const known = Number(usageSamples.reduce((sum, sample) => sum + Number(sample.estimated_total_cost_usd ?? 0), 0).toFixed(12));
    const cost = unknown ? null : known;
    artifacts.usage = { prompt_tokens: promptComplete && !unanswered ? promptTokens : null,
      completion_tokens: outputComplete && !unanswered ? completionTokens : null,
      total_tokens: totalComplete && !unanswered ? totalTokens : null, reasoning_tokens: reasoningTokens,
      calls: usageSamples.length, cost_usd: cost, estimated_total_cost_usd: cost };
    artifacts.known_usage_subtotals = { estimated_total_cost_usd: known };
    if (!requested) artifacts.inference_not_invoked = true;
    if (reservation === null) return;
    const reserved = Number((unknown * reservation).toFixed(12));
    artifacts.inference_reservation = { known_reported_cost_usd: known, unknown_usage_reserved_cost_usd: reserved,
      reconciled_cost_usd: Number((known + reserved).toFixed(12)), projected_max_cost_per_call_usd: unknown ? reservation : null,
      reconciled_cost_status: unknown ? "includes_worst_case_reservations" : "reported_usage_pricing_estimate" };
  };
  try {
    const videoUrl = readVideoUrl(task.input);
    const video = await openVideo(videoUrl);
    retainedVideo = video;
    // Sound is removed before any budget is reserved or byte is sent; if it
    // cannot be, the run stops here with an audio_strip_* code.
    providerVideo = await stripVideoAudio(video, { readingCopyAboveBytes: READING_COPY_ABOVE_BYTES });
    artifacts.provider_video = { audio: "removed", bytes: providerVideo.byteLength,
      sha256: providerVideo.sha256, content_type: providerVideo.contentType, reading_copy: providerVideo.readingCopy === true };
    const prompt = task.definition.build_prompt(task.input);
    const deadline = Date.now() + ANALYSIS_TIMEOUT_MS;
    let remainingOutput = task.definition.video_max_output_tokens ?? MAX_OUTPUT_TOKENS;
    await authorizeCoverage();
    const response = await analyseAgenticVideo({ apiKey, model: task.model,
      prompt, video: providerVideo,
      processingMode: task.definition.video_processing_mode ?? "AGENTIC",
      samplingFps: task.definition.video_sampling_fps,
      maxOutputTokens: task.definition.video_max_output_tokens, onGenerate });
    await coverageAdmission?.record(response.usage);
    coverageAdmission = undefined;
    const { bytes: videoBytes, sha256: videoSha256 } = video.receipt();
    Object.assign(artifacts, { video_bytes: videoBytes, video_content_type: video.contentType,
      video_sha256: videoSha256, video_processing: response.processing,
      initial_analysis_sha256: createHash("sha256").update(JSON.stringify({ content: response.content, processing: response.processing })).digest("hex") });
    rawText = response.text;
    retainUsage(response.usage);
    remainingOutput -= outputComplete ? completionTokens : remainingOutput;
    const contents: Array<{ role: string; parts: VideoResponsePart[] }> = [{ role: "user", parts: [{ text: prompt }] }];
    let responseParts: VideoResponsePart[] = [{ text: rawText || "(empty response)" }];
    const continueText = async () => {
      if (!promptComplete || !outputComplete || !totalComplete) throw new GeminiVideoError("output_correction_usage_unavailable", "Retained input and output usage must be known before another request");
      if (Date.now() >= deadline || remainingOutput <= 0) throw new GeminiVideoError("output_correction_budget_exhausted", "Original runtime or aggregate output budget exhausted");
      await authorizeCoverage();
      try {
        onGenerate("sent");
        const continuation = await fetch(`${GEMINI_API}/v1beta/models/${encodeURIComponent(task.model)}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
          body: JSON.stringify({ contents,
            generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: remainingOutput } }),
        });
        if (!continuation.ok) {
          onGenerate("rejected");
          throw new GeminiVideoError("gemini_output_correction_provider_failed", `Gemini returned HTTP ${continuation.status}`);
        }
        const payload = await continuation.json() as { candidates?: Array<{ finishReason?: string; content?: { parts?: VideoResponsePart[] } }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number } };
        await coverageAdmission?.record(payload.usageMetadata);
        coverageAdmission = undefined;
        responseParts = payload.candidates?.[0]?.content?.parts ?? [];
        rawText = responseParts.filter(part => !part.thought && typeof part.text === "string").map(part => part.text).join("\n");
        retainUsage(payload.usageMetadata);
        remainingOutput = (task.definition.video_max_output_tokens ?? MAX_OUTPUT_TOKENS) - (outputComplete ? completionTokens : (task.definition.video_max_output_tokens ?? MAX_OUTPUT_TOKENS));
        if (payload.candidates?.[0]?.finishReason !== "STOP") throw new GeminiVideoError("gemini_output_correction_incomplete", "Text continuation did not finish");
      } catch (error) {
        if (error instanceof GeminiVideoError) throw error;
        throw new GeminiVideoError("gemini_output_correction_provider_failed", "Text continuation could not be read; retained analysis and paid usage remain available");
      }
    };
    let output: TOutput | undefined;
    let correctionAttempts = 0;
    while (true) {
      try { output = (task.definition.output_schema as ZodType<TOutput>).parse(extractJsonPayload(rawText)); break; }
      catch (error) {
        const receipt = outputCorrectionEvidence(rawText, error);
        receipts.push({ ...receipt, usage: usageSamples[usageSamples.length - 1] });
        if (correctionAttempts++ === 5) throw new GeminiVideoError("output_correction_limit", "Final output still fails validation after bounded correction");
        contents.push({ role: "model", parts: responseParts.length ? responseParts : [{ text: rawText || "(empty response)" }] },
          { role: "user", parts: [{ text: outputCorrectionPrompt(receipt.issues) }] });
        await continueText();
      }
    }

    account();
    return {
      ...base,
      status: "completed",
      output,
      raw_output_text: rawText,
      requires_human_review: false,
      requires_approval: false,
      error: null,
      artifacts,
      logs: [
        {
          event_type: "provider.video.analysed",
          status: "success",
          summary: `Read ${Math.round(videoBytes / 1024)}KB of ${video.contentType}`,
        },
      ],
    };
  } catch (error) {
    if (error instanceof GeminiVideoError && error.evidence) {
      await coverageAdmission?.record(error.evidence.usage).catch(() => undefined);
      rawText = error.evidence.text;
      retainUsage(error.evidence.usage);
    } else if (!mayBeBilled) {
      // A release that fails leaves the hold whole, and the run still reports what stopped it.
      await coverageAdmission?.release().catch(() => undefined);
    }
    if (retainedVideo && artifacts.video_sha256 === undefined) {
      const receipt = retainedVideo.receipt();
      const complete = receipt.bytes === retainedVideo.byteLength;
      Object.assign(artifacts, { video_read_complete: complete, video_content_type: retainedVideo.contentType,
        ...(complete ? { video_bytes: receipt.bytes, video_sha256: receipt.sha256 }
          : { video_partial_bytes: receipt.bytes, video_partial_sha256: receipt.sha256 }),
      });
    }
    account();
    const code = error instanceof GeminiVideoError || error instanceof AudioStripError ? error.code : "gemini_video_failed";
    return {
      ...base,
      status: "failed",
      error: `${code}: ${error instanceof Error ? error.message : "Gemini video task failed"}`,
      // A link we cannot read is the site's to fix, so somebody has to say so.
      requires_human_review: true,
      requires_approval: false,
      raw_output_text: rawText,
      artifacts,
    };
  } finally {
    await providerVideo?.cleanup().catch(() => undefined);
  }
}
