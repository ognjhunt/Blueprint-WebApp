import { measurementHeaders } from "@/lib/visitMetrics";
/**
 * Sending a video added to a job check (owner, 2026-12-20): one upload, then asking every three seconds until the server
 * has read it. It never throws and never holds the check back: the caller gets the video's id once it is read, or one
 * fixed reason it was not. Loaded only after the press on "Check my job", so the home page's first load is as it was.
 */
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { JOB_CHECK_VIDEO_STATEMENT_VERSION, type JobCheckVideoProblem, type JobCheckVideoProgress } from "@/lib/jobCheckVideo";

type Answer = { status: number; body: unknown };
/** How the bytes and the questions travel; tests replace it. */
export type VideoTransport = {
  upload(file: File, onPercent: (percent: number) => void, signal: AbortSignal): Promise<Answer>;
  status(id: string, signal: AbortSignal): Promise<Answer>;
  wait(ms: number, signal: AbortSignal): Promise<void>;
};

const ASK_EVERY_MS = 3000;
/** Four minutes of asking. A reading takes well under that; past it the page stops waiting. */
const ASKS = 80;
const REFUSALS: Readonly<Record<number, JobCheckVideoProblem>> = { 413: "too_large", 415: "not_video", 422: "too_long", 429: "limit", 503: "unavailable" };

const browserTransport: VideoTransport = {
  async upload(file, onPercent, signal) {
    const headers = new Headers({ ...await withAppCheckHeader(await withCsrfHeader({}, { refresh: true })), ...measurementHeaders() });
    // The page may have moved on while those were fetched; an abort that already happened fires no listener.
    if (signal.aborted) throw new Error("upload");
    return new Promise<Answer>((resolve, reject) => {
      // XMLHttpRequest, not fetch: it reports how much of the upload has gone.
      const request = new XMLHttpRequest();
      request.open("POST", "/api/job-check/video");
      headers.forEach((value, name) => request.setRequestHeader(name, value));
      request.responseType = "json";
      request.timeout = 60 * 60_000;
      request.upload.onprogress = event => { if (event.lengthComputable && event.total > 0) onPercent(Math.floor(event.loaded / event.total * 100)); };
      request.onload = () => resolve({ status: request.status, body: request.response });
      request.onerror = request.ontimeout = request.onabort = () => reject(new Error("upload"));
      signal.addEventListener("abort", () => request.abort(), { once: true });
      const body = new FormData();
      // The statement the person saw when they chose the video, by its version, then the video.
      body.append("statement", JOB_CHECK_VIDEO_STATEMENT_VERSION);
      body.append("video", file, file.name);
      request.send(body);
    });
  },
  async status(id, signal) {
    const response = await fetch(`/api/job-check/video/${encodeURIComponent(id)}`, {
      headers: await withAppCheckHeader({}), cache: "no-store", referrerPolicy: "no-referrer", signal,
    });
    return { status: response.status, body: response.ok ? await response.json().catch(() => null) : null };
  },
  wait: (ms, signal) => new Promise<void>(resolve => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
  }),
};

export async function sendJobCheckVideo(file: File, options: {
  onProgress(step: JobCheckVideoProgress): void;
  /** Hears the video's id as soon as the upload answers, so the page can take the video back while it is being read. */
  onStored?(id: string): void;
  signal: AbortSignal; transport?: VideoTransport;
}): Promise<{ id: string } | { problem: JobCheckVideoProblem }> {
  const { onProgress, signal } = options;
  const transport = options.transport ?? browserTransport;
  if (signal.aborted) return { problem: "failed" };
  onProgress({ phase: "uploading", percent: 0 });
  let sent: Answer;
  try {
    sent = await transport.upload(file, percent => onProgress({ phase: "uploading", percent }), signal);
  } catch {
    return { problem: "failed" };
  }
  if (sent.status !== 201) return { problem: REFUSALS[sent.status] ?? "failed" };
  const id = (sent.body as { video?: unknown } | null)?.video;
  if (typeof id !== "string" || !id) return { problem: "failed" };
  options.onStored?.(id);
  onProgress({ phase: "reading" });
  for (let asked = 0; asked < ASKS; asked++) {
    await transport.wait(ASK_EVERY_MS, signal);
    if (signal.aborted) return { problem: "failed" };
    let answer: Answer;
    try {
      answer = await transport.status(id, signal);
    } catch {
      // One failed ask is not the reading's failure: ask again.
      continue;
    }
    if (signal.aborted) return { problem: "failed" };
    if (answer.status === 404) return { problem: "unread" };
    const state = answer.status === 200 ? (answer.body as { status?: unknown } | null)?.status : undefined;
    if (state === "read") return { id };
    if (state === "unread") return { problem: "unread" };
  }
  return { problem: "unread" };
}

/**
 * Ask the server to delete a video now. Silent: the video is already out of the person's checks. An ask that does not
 * get through is made once more; after that the video is deleted at the end of its time instead.
 */
export async function removeJobCheckVideo(id: string, againAfterMs = 1500): Promise<void> {
  for (let asked = 0; asked < 2; asked++) {
    if (asked) await new Promise(resolve => window.setTimeout(resolve, againAfterMs));
    try {
      const response = await fetch(`/api/job-check/video/${encodeURIComponent(id)}`, {
        method: "DELETE", headers: await withAppCheckHeader(await withCsrfHeader({}, { refresh: true })), cache: "no-store", referrerPolicy: "no-referrer",
      });
      // Deleted, or already gone.
      if (response.ok || response.status === 404) return;
    } catch {
      // Ask again.
    }
  }
}
