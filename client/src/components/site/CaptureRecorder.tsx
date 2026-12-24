/**
 * Filming the workcell without leaving the page.
 *
 * ## Why in-page rather than the phone's camera app
 *
 * Handing someone off to their camera roll and asking them to come back and
 * pick a file works, and it is what this page did. What it cannot do is show
 * them what we still need while they are standing in front of it — which is the
 * whole reason a checklist exists. So the guided path keeps the stream in the
 * page, and the file picker stays as the fallback for every case below.
 *
 * ## The format constraint, stated rather than assumed
 *
 * `MediaRecorder` gives Safari `video/mp4` and Chrome mostly `video/webm`. The
 * upload route accepts `mov` and `mp4`, and whether the extractor and the
 * reconstruction path handle webm is **not something this component gets to
 * decide** — assuming they do would be the same mistake as applying one
 * provider's capture requirements to another.
 *
 * So the guided recorder offers itself only where an mp4 variant is actually
 * supported, and everywhere else the page says plainly that recording in the
 * phone's own camera and uploading the file is the way through. That is a
 * narrower feature than it could be and an honest one.
 *
 * ## Parts, because the connection will drop
 *
 * `MediaRecorder` is given a timeslice, so it emits the recording in pieces
 * while filming rather than one blob at the end. Each piece is uploaded as it
 * arrives and is durable the moment it lands, so a connection that dies at 80%
 * costs the remaining 20% rather than the walk back to the pallet.
 *
 * Only the composed object is a video. A piece on its own is a fragment, which
 * is why nothing downstream reads one — see `captureParts.ts`.
 *
 * ## What it does not do
 *
 * It does not listen, talk, or send frames anywhere. There is no microphone
 * request and no third-party stream, which means it introduces no consent
 * question beyond the one the site already answered at intake. A coach is a
 * later, separate decision with its own boundary.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { withCsrfHeader } from "@/lib/csrf";
import { withAppCheckHeader } from "@/lib/appCheck";
import { FILM_AROUND_THE_JOB } from "@/lib/footageNotice";
import { receivedVideoResult, type VideoUploadResult } from "@/lib/selfCaptureVideo";

/** Emitted often enough that a dropped connection costs seconds, not minutes. */
const TIMESLICE_MS = 4_000;

/**
 * A stalled part upload aborts here so its retry is a fresh attempt rather than a
 * hang. This is the fix for "0 pieces saved" on a flaky connection: without a
 * timeout a `fetch` PUT can wait forever on a half-open socket, and the operator
 * sees a recording that uploads nothing and then "connection dropped".
 */
const PART_TIMEOUT_MS = 60_000;

/**
 * The longest the finish waits for its answer before asking the status instead: the server joins and reads the whole film
 * first, which takes a while for a large one.
 */
const COMPLETE_TIMEOUT_MS = 5 * 60_000;
const STATUS_TIMEOUT_MS = 15_000;

/** Attempts per part, with backoff, before the recording waits for a resume. */
const MAX_PART_ATTEMPTS = 4;

const STILL_FILMING_OFFLINE = "Your connection dropped. Keep filming; we send the rest when it is back.";

/**
 * Client errors that say nothing about this video: a request check that may pass
 * next time (401, 403), a slow request (408) and a request limit (429). Any
 * other 4xx refuses the video, and sending it again cannot help.
 */
const PASSING_STATUSES = new Set([401, 403, 408, 429]);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The longest wait sat out with the page open: the request limit's own window. A day's limit is longer. */
const MAX_LIMIT_WAIT_MS = 15 * 60_000;

/** How long a 429 asks us to wait, or null when it is not one worth sitting out. */
function limitWaitMs(response: Response): number | null {
  if (response.status !== 429) return null;
  const header = response.headers.get("Retry-After");
  const seconds = header === null ? 30 : Number(header);
  if (!Number.isFinite(seconds)) return 30_000;
  return seconds * 1000 <= MAX_LIMIT_WAIT_MS ? Math.max(1, seconds) * 1000 : null;
}

/**
 * The mp4 variants worth trying, best first.
 *
 * Checked at runtime rather than sniffed from the user agent: a browser that
 * says it can record mp4 is the only evidence that matters, and user-agent
 * strings have been wrong about this for years.
 */
const MP4_CANDIDATES = [
  'video/mp4;codecs="avc1.42E01E"',
  'video/mp4;codecs="avc1.4d002a"',
  "video/mp4;codecs=avc1",
  "video/mp4;codecs=h264",
  "video/mp4",
] as const;

function supportedMp4Type(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const type of MP4_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // A browser that throws on the question has answered it.
    }
  }
  return null;
}

/**
 * One press of "Start recording": its own name on the server, and its own queue.
 * Kept together so nothing left over from one take can touch another's pieces.
 */
type Take = {
  id: string;
  recorder: MediaRecorder;
  stream: MediaStream;
  /** Why the last piece did not send, in the server's words, when it said. */
  reason?: string;
  /** Resolves once the recorder has stopped and handed over its last piece. */
  stopped: Promise<void>;
  /** A finish is under way; another press or a second one must not start. */
  finishing: boolean;
  /** Refused by the server, or replaced by a new take: nothing more is sent. */
  closed: boolean;
  /** A finish was sent and its answer never read, so the server may hold this film already. */
  answerLost?: boolean;
  /** Pieces still to send, and the index the first of them will take. */
  queue: Blob[];
  nextIndex: number;
  sentBytes: number;
  sending: boolean;
  /**
   * The drain that is running, or the last one that ran. `finish` has to wait
   * for the drain that a chunk callback started — a second one would return at
   * once, and finish would report a failure the running drain was about to
   * resolve. Every recording ends with a piece in flight (the timeslice
   * guarantees it), so this is the happy path.
   */
  drain: Promise<void>;
  // Hints, not requirements: the camera track's reported frame rate and size
  // at record start, and wall-clock duration. A value the browser does not
  // report is left out rather than defaulted, and the upload goes ahead; the
  // pipeline measures the file it decodes.
  fps: number | null;
  startedAt: number;
  // Read when recording starts. By completion the stream is stopped, and on
  // iOS the preview element then reports 0x0.
  dimensions: { widthPx: number; heightPx: number } | null;
};

export type ChecklistItem = {
  id: string;
  /** What to show, in the operator's terms rather than a gate id. */
  label: string;
};

type State =
  /** No mp4 recording here. The file picker is the path, and we say so. */
  | { status: "unsupported" }
  | { status: "idle" }
  | { status: "requesting" }
  | { status: "ready" }
  /** `notice`: the last piece did not send. Filming goes on regardless. */
  | { status: "recording"; sentParts: number; pendingParts: number; notice?: string }
  | { status: "uploading"; sentParts: number; pendingParts: number }
  /** The phone ended the camera mid-take; what was filmed is still here. */
  | { status: "camera_stopped"; notice?: string }
  /** Server has the whole recording. Distinct from "accepted". */
  | { status: "saved"; message: string }
  /** Saved, and something in it needs a person or a retry. */
  | { status: "held"; message: string; retryable: boolean }
  /** `recoverable`: the upload can resume. `retryCamera`: filming can start over. */
  | { status: "failed"; message: string; recoverable: boolean; retryCamera?: boolean };

export function CaptureRecorder(props: {
  token: string;
  /** Derived from the confirmed brief. Empty is valid and means "film the area". */
  checklist: readonly ChecklistItem[];
  /** The camera was asked for: from here the page must not put anything else where the recorder is. */
  onCameraOpen?: () => void;
  /** The server holds the recording: the page shows what it said, as it does for a file. */
  onSaved?: (result: VideoUploadResult) => void;
  /** A newer video took the job, so this link takes no more: the page says so and offers a new one. */
  onReplaced?: (message: string) => void;
}) {
  const [state, setState] = useState<State>({ status: "idle" });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const takeRef = useRef<Take | null>(null);
  /** False once the page has left the recorder: nothing may be opened after that. */
  const mountedRef = useRef(true);
  const mimeRef = useRef<string>("video/mp4");
  const { onReplaced } = props;
  const onReplacedRef = useRef(onReplaced);
  useEffect(() => { onReplacedRef.current = onReplaced; }, [onReplaced]);
  const tellReplaced = useCallback((code: unknown, message: unknown) => {
    if (code === "capture_update_superseded" && typeof message === "string" && message && mountedRef.current)
      onReplacedRef.current?.(message);
  }, []);

  useEffect(() => {
    if (!supportedMp4Type()) setState({ status: "unsupported" });
  }, []);

  const releaseWakeLock = useCallback(() => {
    // Released rather than left to the browser, and failure ignored: a lock we
    // cannot give back is not worth a visible error on a page that has just
    // finished the thing the operator came to do.
    wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
  }, []);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    releaseWakeLock();
  }, [releaseWakeLock]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // A take left while filming cannot be finished; one already finishing is left to finish.
      const take = takeRef.current;
      if (take && !take.finishing) take.closed = true;
      stopStream();
    };
  }, [stopStream]);

  /** Send queued parts in order, one at a time, retrying the one that failed. */
  const sendQueued = useCallback(async (take: Take) => {
    take.sending = true;

    try {
      while (!take.closed && take.queue.length) {
        const part = take.queue[0]!;
        const index = take.nextIndex;
        const body = new FormData();
        body.append("part", part, `part-${index}`);

        let ok = false;
        /** The server's own words for why the piece is still here, when it gave any. */
        let reason: string | undefined;
        // A few attempts with backoff and a per-attempt timeout, then leave it
        // queued: the recording is still in the page and the operator can resume,
        // which beats dropping a part and composing a video with a hole. The
        // timeout is the important part -- a stalled request aborts into a fresh
        // retry instead of hanging, which is what turned a marginal connection
        // into "0 pieces saved, connection dropped".
        for (let attempt = 0; attempt < MAX_PART_ATTEMPTS && !ok; attempt += 1) {
          if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));
          if (take.closed) return;
          const controller = new AbortController();
          const timer = window.setTimeout(() => controller.abort(), PART_TIMEOUT_MS);
          let wait: number | null = null;
          try {
            const response = await fetch(
              `/api/self-capture/uploads/${props.token}/parts/${index}?extension=mp4&recording=${take.id}`,
              { method: "PUT", credentials: "include", headers: await withAppCheckHeader(), body, signal: controller.signal },
            );
            ok = response.ok;
            wait = limitWaitMs(response);
            const { status } = response;
            if (!ok && wait === null && status >= 400 && status < 500) {
              const detail = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
              if (!PASSING_STATUSES.has(status)) {
                // Permission withdrawn, link expired, not a video. Stop rather than retry:
                // no more filming, no more camera, nothing left to send.
                take.closed = true;
                take.queue.length = 0;
                if (take.recorder.state !== "inactive") take.recorder.stop();
                stopStream();
                setState({
                  status: "failed",
                  message: detail.error || "This job can't take more video right now. Nothing more was uploaded.",
                  recoverable: false,
                });
                tellReplaced(detail.code, detail.error);
                return;
              }
              reason = detail.error;
              // A limit too long to sit out: asking again now cannot help.
              if (status === 429) break;
            }
          } catch {
            // Network, or the timeout aborted a stall. Retried after backoff.
          } finally {
            window.clearTimeout(timer);
          }
          if (wait !== null) {
            // A request limit, not a failure: wait as asked, then go on.
            await sleep(wait);
            attempt = -1;
          }
          if (take.closed) return;
        }

        if (!ok) {
          // The piece stays queued. While filming, the next piece's drain tries
          // again; after Finish, `finish` sees the queue and offers Resume.
          take.reason = reason;
          setState((current) => current.status === "recording"
            ? { ...current, notice: reason || STILL_FILMING_OFFLINE }
            : current);
          return;
        }

        take.reason = undefined;
        take.queue.shift();
        take.nextIndex = index + 1;
        take.sentBytes += part.size;
        setState((current) =>
          current.status === "recording" || current.status === "uploading"
            ? {
                ...current,
                sentParts: take.nextIndex,
                pendingParts: take.queue.length,
                notice: undefined,
              }
            : current,
        );
      }
    } finally {
      take.sending = false;
    }
  }, [props.token, stopStream, tellReplaced]);

  /** The running drain, or a new one. */
  const drainQueue = useCallback((take: Take) => {
    if (!take.sending) take.drain = sendQueued(take);
    return take.drain;
  }, [sendQueued]);

  /** A take with filmed pieces that Finish can still send: not sent, not refused, not replaced by a newer one. */
  const unfinished = () => {
    const take = takeRef.current;
    return Boolean(take && !take.closed && !take.finishing && (take.nextIndex || take.queue.length));
  };

  const cameraEnded = useCallback((stream: MediaStream) => {
    if (streamRef.current !== stream) return;
    const take = takeRef.current;
    if (take?.stream === stream) {
      // The recorder's stop handler takes it from here.
      if (take.recorder.state !== "inactive") take.recorder.stop();
      return;
    }
    stopStream();
    setState(unfinished() ? { status: "camera_stopped" }
      : { status: "failed", message: "The camera stopped.", recoverable: false, retryCamera: true });
  }, [stopStream]);

  const start = useCallback(async () => {
    const mime = supportedMp4Type();
    if (!mime) {
      setState({ status: "unsupported" });
      return;
    }
    mimeRef.current = mime;
    props.onCameraOpen?.();
    setState({ status: "requesting" });

    let stream: MediaStream;
    try {
      // Video only. No microphone is requested because nothing here listens,
      // and asking for a permission we have no use for is how a page teaches
      // someone to refuse the next one.
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
    } catch (error) {
      // Tell a blocked permission apart from a camera that could not open, so
      // the person is sent to the right fix rather than a generic dead end.
      const name = (error as { name?: string } | null)?.name;
      const blocked = name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError";
      const message = blocked
        ? "Camera access was blocked. Allow the camera for this page in your browser settings, "
          + "or record in your phone's camera app and upload the file below."
        : "We could not open the camera. You can record in your phone's camera app and upload "
          + "the file below.";
      // What was already filmed stays finishable.
      setState(unfinished() ? { status: "camera_stopped", notice: message }
        : { status: "failed", message, recoverable: false, retryCamera: true });
      return;
    }

    // Permission can be answered after the page has moved on.
    if (!mountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    streamRef.current = stream;
    // A call, another app or a withdrawn permission ends the track.
    stream.getTracks().forEach((track) => { track.onended = () => cameraEnded(stream); });
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => undefined);
    }

    // Best effort. A denied or released lock is not a failure -- it means the
    // screen may sleep, and the recording survives that on most browsers but
    // not all, which is why the copy below tells them to keep the page open.
    try {
      const wakeLock = (navigator as unknown as {
        wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
      }).wakeLock;
      if (wakeLock) {
        const lock = await wakeLock.request("screen");
        // The recorder may be gone, or the camera ended, while this was asked.
        if (streamRef.current === stream) wakeLockRef.current = lock;
        else lock.release().catch(() => undefined);
      }
    } catch {
      wakeLockRef.current = null;
    }

    // Unless the camera ended while the lock was being asked for.
    if (streamRef.current === stream) setState({ status: "ready" });
  }, [cameraEnded, props]);

  const record = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;

    // The camera's real frame rate, from the track settings — the same
    // measurement the file-picker path reads off the video element.
    const [track] = stream.getVideoTracks();
    const settings = track?.getSettings?.();
    const widthPx = settings?.width || videoRef.current?.videoWidth || 0;
    const heightPx = settings?.height || videoRef.current?.videoHeight || 0;

    const recorder = new MediaRecorder(stream, { mimeType: mimeRef.current });
    const take: Take = {
      id: crypto.randomUUID(),
      recorder,
      stream,
      stopped: new Promise<void>((resolve) => {
        recorder.onstop = () => {
          resolve();
          // Stopped without Finish: the phone did it. Never go on saying "Recording."
          if (take.finishing || take.closed) return;
          stopStream();
          setState(take.nextIndex || take.queue.length
            ? { status: "camera_stopped" }
            : { status: "failed", message: "The camera stopped.", recoverable: false, retryCamera: true });
        };
      }),
      finishing: false,
      closed: false,
      queue: [],
      nextIndex: 0,
      sentBytes: 0,
      sending: false,
      drain: Promise.resolve(),
      fps: settings?.frameRate && Number.isFinite(settings.frameRate) && settings.frameRate > 0
        ? Math.round(settings.frameRate * 100) / 100
        : null,
      startedAt: Date.now(),
      dimensions: widthPx && heightPx ? { widthPx, heightPx } : null,
    };
    if (takeRef.current) takeRef.current.closed = true;
    takeRef.current = take;

    recorder.ondataavailable = (event) => {
      if (!take.closed && event.data && event.data.size) {
        take.queue.push(event.data);
        void drainQueue(take);
      }
    };

    recorder.start(TIMESLICE_MS);
    setState({ status: "recording", sentParts: 0, pendingParts: 0 });
  }, [drainQueue, stopStream]);

  /** The end of a take: the last piece, the rest of the queue, then `complete`. */
  const completeTake = useCallback(async (take: Take) => {
    const { recorder } = take;
    // Shown before the wait below, so Finish leaves the screen with the press.
    setState({
      status: "uploading",
      sentParts: take.nextIndex,
      pendingParts: take.queue.length,
    });
    // Flush the final chunk if the recorder is still going. On a resume after a
    // completion that failed, the recorder is already stopped -- calling stop on
    // an inactive recorder throws -- so only stop a live one, and never bail out
    // here, because a resume still needs the drain and the complete call below.
    // An inactive recorder may not have handed over its last piece yet, so wait
    // for it either way.
    if (recorder.state !== "inactive") recorder.stop();
    await take.stopped;
    stopStream();

    // Wait out the drain that a chunk callback started, then run one more pass
    // for the recorder's final chunk.
    await take.drain;
    await drainQueue(take);
    // The refusal is already on screen, in the server's words.
    if (take.closed) return;

    if (take.queue.length) {
      setState({
        status: "failed",
        message: take.reason || "Some of your video has not uploaded yet. Press resume to finish sending it.",
        recoverable: true,
      });
      return;
    }

    const video = videoRef.current;
    // Bounded, so a half-open connection ends in a question to the status rather than "Uploading" for good. The headers
    // are awaited inside: a token read that fails is a failure of this step like any other, and must reach Resume below.
    const send = async () => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), COMPLETE_TIMEOUT_MS);
      let dispatched = false;
      try {
        const headers = await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }));
        dispatched = true;
        const response = await fetch(`/api/self-capture/uploads/${props.token}/parts/complete`, {
          method: "POST",
          credentials: "include",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            parts: take.nextIndex,
            extension: "mp4",
            recordingId: take.id,
            sizeBytes: take.sentBytes,
            // `JSON.stringify` drops the undefined fields: unknown stays absent.
            metadata: {
              widthPx: take.dimensions?.widthPx || video?.videoWidth || undefined,
              heightPx: take.dimensions?.heightPx || video?.videoHeight || undefined,
              fps: take.fps ?? undefined,
              durationSeconds: Math.max(1, Math.round((Date.now() - take.startedAt) / 1000)),
              recordedAtEpochMs: take.startedAt,
            },
          }),
        });
        const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
        return { response, body };
      } catch {
        return { response: null, body: null, dispatched };
      } finally {
        window.clearTimeout(timer);
      }
    };
    let answer = await send();
    for (let wait = answer.response && limitWaitMs(answer.response); wait; wait = answer.response && limitWaitMs(answer.response)) {
      await sleep(wait);
      answer = await send();
    }
    const { response, body } = answer;
    const code = body?.code;
    const error = typeof body?.error === "string" && body.error ? body.error : undefined;
    // No answer read, or one that cannot say whether the film was kept.
    const lost = response ? !response.ok && (!body || body.state === "status_unavailable") : answer.dispatched === true;

    // "Already saved" is this film only if an earlier finish of this take went unanswered. Otherwise another video got
    // there first: the server's sentence says so, and nothing may say this one was received.
    let result = code === "capture_already_saved" && !take.answerLost ? null : receivedVideoResult(body);
    if (lost) {
      take.answerLost = true;
      // Asked once, before Resume is offered.
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);
      try {
        const status = await fetch(`/api/self-capture/uploads/${props.token}/status`, { signal: controller.signal });
        result = receivedVideoResult(await status.json());
      } catch {
        // Still unknown: Resume asks again.
      } finally {
        window.clearTimeout(timer);
      }
    }
    if (!result && response?.ok) {
      const message = typeof body?.message === "string" ? body.message : "";
      result = body?.state === "held" ? { status: "held", message } : { status: "done", message };
    }

    if (!result || result.status === "failed") {
      const status = response?.status ?? 0;
      // Expired link, unreadable details, over the size limit, not a video, another video saved first, or permission
      // withdrawn: the same request would be refused again.
      const recoverable = ![400, 404, 413, 415, 422].includes(status)
        && code !== "capture_already_saved" && code !== "capture_update_superseded" && code !== "recording_consent_withdrawn";
      if (!recoverable) take.closed = true;
      setState({
        status: "failed",
        message: error || "We could not finish your upload. What we have is saved — press resume to retry.",
        recoverable,
        retryCamera: [413, 415, 422].includes(status),
      });
      tellReplaced(code, error);
      return;
    }

    take.closed = true;
    if (result.status === "done") {
      setState({ status: "saved", message: (typeof body?.message === "string" && body.message)
        || "Your video is saved. You can close this page." });
    } else {
      setState({ status: "held", message: result.message || "Your video is saved. We're checking it.",
        retryable: Boolean(body?.retryable) });
    }
    props.onSaved?.(result);
  }, [drainQueue, props, stopStream, tellReplaced]);

  const finish = useCallback(async () => {
    const take = takeRef.current;
    if (!take || take.finishing) return;
    take.finishing = true;
    try {
      await completeTake(take);
    } finally {
      take.finishing = false;
    }
  }, [completeTake]);

  const resume = useCallback(async () => {
    const take = takeRef.current;
    if (!take) return;
    setState({
      status: "uploading",
      sentParts: take.nextIndex,
      pendingParts: take.queue.length,
    });
    // Resync against what the server already holds before resending. A part can
    // save server-side even when its response never reached us, so without this
    // a resume re-sends parts that already landed -- and on a still-marginal
    // connection it fails on those same ones and never makes progress. The GET
    // is best-effort; if it cannot be read we fall back to resending what we
    // have. `stored` is the endpoint built exactly for this.
    try {
      const response = await fetch(
        `/api/self-capture/uploads/${props.token}/parts?extension=mp4&recording=${take.id}`,
        { credentials: "include" },
      );
      if (response.ok) {
        const data = (await response.json()) as { stored?: number[] };
        const stored = new Set(data.stored ?? []);
        // Skip the confirmed, contiguous prefix the server already has. A gap is
        // left to resend, because compose needs 0..n-1 with no holes.
        while (take.queue.length && stored.has(take.nextIndex)) {
          const part = take.queue.shift()!;
          take.sentBytes += part.size;
          take.nextIndex += 1;
        }
      }
    } catch {
      // Best effort. Fall through to resending what we hold.
    }
    // `finish` sends what is left and says so if some still will not go.
    await finish();
  }, [finish, props.token]);

  if (state.status === "unsupported") {
    return (
      <p className="ms-field-hint">
        This browser can't record here. Film with your phone's camera app, then upload the video below.
      </p>
    );
  }

  // What to show, as one line the person can glance at while filming. Nothing
  // here is ticked or verified; at one frame a second nothing we run could tell.
  const shotLine = props.checklist.length > 0 && (
    <p className="ms-field-hint">Show: {props.checklist.map((item) => item.label).join(" · ")}</p>
  );

  return (
    <div className="ms-form" aria-live="polite">
      <video
        ref={videoRef}
        playsInline
        muted
        style={{
          width: "100%",
          maxHeight: "60vh",
          background: "#000",
          display: state.status === "idle" || state.status === "requesting" ? "none" : "block",
        }}
      />

      {state.status === "idle" && (
        <button className="ms-button ms-button-large" type="button" onClick={start}>
          Open the camera
        </button>
      )}

      {state.status === "requesting" && <p className="ms-field-hint">Opening the camera…</p>}

      {state.status === "ready" && (
        <>
          <button className="ms-button ms-button-large" type="button" onClick={record}>
            Start recording
          </button>
          {/* What was filmed before the camera stopped, until a new recording replaces it. */}
          {unfinished() && <button className="ms-button" type="button" onClick={finish}>Finish</button>}
          <p className="ms-field-hint">
            {FILM_AROUND_THE_JOB} Film the work, not the worker. Keep this page open while it uploads.
          </p>
          {shotLine}
        </>
      )}

      {state.status === "recording" && (
        <>
          <button className="ms-button ms-button-large" type="button" onClick={finish}>
            Finish
          </button>
          <p className="ms-field-hint">
            Recording. Press Finish after one full round of the job.
          </p>
          {state.notice && <p className="ms-field-hint">{state.notice}</p>}
          {shotLine}
        </>
      )}

      {state.status === "camera_stopped" && (
        <>
          <p role="alert" style={{ color: "var(--ms-alert, #b00)" }}>
            The camera stopped. Press Finish to send what you filmed, or film again.
          </p>
          {state.notice && <p className="ms-field-hint">{state.notice}</p>}
          <button className="ms-button ms-button-large" type="button" onClick={finish}>
            Finish
          </button>
          <button className="ms-button" type="button" onClick={start}>
            Open the camera
          </button>
        </>
      )}

      {state.status === "uploading" && (
        <p className="ms-field-hint">
          Uploading — {state.pendingParts} piece{state.pendingParts === 1 ? "" : "s"} left. Keep
          this page open until it says saved.
        </p>
      )}

      {state.status === "saved" && (
        <>
          <h2 style={{ marginTop: 0 }}>Saved.</h2>
          {/* Deliberately not "accepted" and not "your scene is being built".
              Saved means the server has the bytes. Whether the footage can
              support a reconstruction is a later answer, and promising it here
              would be a claim we have not checked. */}
          <p className="ms-field-hint">{state.message}</p>
        </>
      )}

      {state.status === "held" && (
        <>
          <h2 style={{ marginTop: 0 }}>Saved, and we are checking it.</h2>
          <p className="ms-field-hint">{state.message}</p>
          {state.retryable && (
            <p className="ms-field-hint">
              Nothing for you to do. This page shows what happens next.
            </p>
          )}
        </>
      )}

      {state.status === "failed" && (
        <>
          <p role="alert" style={{ color: "var(--ms-alert, #b00)" }}>
            {state.message}
          </p>
          {state.recoverable && (
            <button className="ms-button" type="button" onClick={resume}>
              Resume upload
            </button>
          )}
          {state.retryCamera && (
            <button className="ms-button" type="button" onClick={start}>
              Open the camera
            </button>
          )}
        </>
      )}
    </div>
  );
}
