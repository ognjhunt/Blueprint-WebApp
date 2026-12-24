import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { receivedVideoResult, retrySelfCaptureProcessing, uploadSelfCaptureVideo } from "@/lib/selfCaptureVideo";

const token = "synthetic-upload-token";
const pending = { captureReceived: true, state: "processing_pending", processingRetryAvailable: true };
const xhrOutcome = { status: 502, body: pending as Record<string, unknown>, event: "load" };
const requests: UploadRequest[] = [];

class UploadRequest extends EventTarget {
  constructor() { super(); requests.push(this); }
  upload = new EventTarget();
  status = xhrOutcome.status;
  responseText = JSON.stringify(xhrOutcome.body);
  timeout = 0;
  open = vi.fn();
  send = vi.fn((_body?: Document | XMLHttpRequestBodyInit | null) => queueMicrotask(() => this.dispatchEvent(new Event(xhrOutcome.event))));
}

beforeEach(() => {
  requests.length = 0;
  vi.useFakeTimers();
  xhrOutcome.status = 502; xhrOutcome.body = pending; xhrOutcome.event = "load";
  vi.stubGlobal("XMLHttpRequest", UploadRequest);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, state: "ready", uploadState: "processing_pending", ...pending }) }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const originalCreateElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((name: string, ...args: unknown[]) => {
    if (name !== "video") return originalCreateElement(name, ...args as []);
    let frame = 0;
    return {
      videoWidth: 1920, videoHeight: 1080, duration: 10,
      set onloadedmetadata(callback: () => void) { queueMicrotask(callback); },
      requestVideoFrameCallback(callback: (now: number, metadata: { mediaTime: number; presentedFrames: number }) => void) {
        callback(0, { mediaTime: frame, presentedFrames: 1 + frame++ * 30 }); return frame;
      },
      play: () => Promise.resolve(), pause: () => undefined,
    } as unknown as HTMLVideoElement;
  }) as typeof document.createElement);
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("verified receipt versus processing", () => {
  it("sends the original bytes without browser playback or frame-rate callbacks", async () => {
    // This is the unsupported-codec/no-frame-callback browser regression: any
    // attempt to open a decoder fails, but sending the file must still work.
    vi.mocked(document.createElement).mockImplementation(() => { throw new Error("no video decoder"); });
    vi.mocked(URL.createObjectURL).mockImplementation(() => { throw new Error("no playback support"); });
    const file = new File(["original camera bytes"], "original.MOV", { type: "application/octet-stream" });
    expect(await uploadSelfCaptureVideo(token, file)).toMatchObject({ status: "processing_pending" });
    expect(document.createElement).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    const sent = requests[0].send.mock.calls[0][0] as FormData;
    expect(sent.get("video")).toBe(file);
    expect(sent.has("metadata")).toBe(false);
  });

  it("does not interpret an unsupported retained claim as receipt", () => {
    expect(receivedVideoResult({ state: "processing_pending", processingRetryAvailable: true })).toBeNull();
    expect(receivedVideoResult({ ok: true })).toBeNull();
  });

  it("preserves a current authorization hold even when a pending receipt exists", () => {
    expect(receivedVideoResult({ ...pending, state: "held", uploadState: "processing_pending", detail: "Consent is on hold." }))
      .toEqual({ status: "held", message: "Consent is on hold." });
  });

  it("handles non-2xx storage proof without asking for another upload", async () => {
    expect(await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mov")))
      .toMatchObject({ status: "processing_pending", processingRetryAvailable: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("preserves a refused replacement message alongside the original successful receipt", async () => {
    const message = "Your original recording is saved. No new recording was accepted. Start a new job with help from Fullshift.";
    xhrOutcome.status = 409;
    xhrOutcome.body = { code: "capture_replacement_requires_new_job", captureReceived: true,
      uploadState: "processing_ready", message };
    expect(await uploadSelfCaptureVideo(token, new File(["different"], "replacement.mov")))
      .toEqual({ status: "done", message });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the original processing retry available after refusing different footage", () => {
    const message = "Your original recording is saved. No new recording was accepted.";
    expect(receivedVideoResult({ code: "capture_replacement_requires_new_job", captureReceived: true,
      uploadState: "processing_pending", processingRetryAvailable: true, message }))
      .toEqual({ status: "processing_pending", processingRetryAvailable: true, message });
  });

  it.each(["error", "abort", "timeout"])("checks receipt with GET only after %s", async (event) => {
    xhrOutcome.event = event;
    expect(await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mp4")))
      .toMatchObject({ status: "processing_pending" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(`/api/self-capture/uploads/${token}/status`);
  });

  it("keeps receipt uncertainty explicit when an interrupted upload cannot be checked", async () => {
    xhrOutcome.event = "error";
    vi.mocked(fetch).mockRejectedValue(new Error("offline"));
    const outcome = await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mov"));
    expect(outcome.status).toBe("failed");
    expect("message" in outcome && outcome.message).toMatch(/^We couldn't confirm your video arrived\. Keep the original file and check this page before you send it again\.$/);
    expect("message" in outcome && outcome.message).not.toMatch(/Nothing was saved|Nothing was lost/);
  });

  it("does not treat a bare 2xx response as proof of receipt", async () => {
    xhrOutcome.status = 201; xhrOutcome.body = { ok: true };
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response);
    expect((await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mp4"))).status).toBe("failed");
  });

  it("makes a processing retry explicit and never reuploads file bytes", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ captureReceived: true, state: "processing_ready" }) } as Response);
    expect(await retrySelfCaptureProcessing(token)).toEqual({ status: "done" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(`/api/self-capture/uploads/${token}/processing-retry`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    });
  });

  // Finding F7-5: a "Send a new video" link whose job has since taken another. The page then offers a new one.
  it("says a newer video replaced this one, after an upload or a retry, and asks nothing more", async () => {
    const replaced = "A newer video already replaced this one. Open your job and choose Send a new video.";
    const body = { code: "capture_update_superseded", error: replaced };
    const result = { status: "failed", message: replaced, final: true, replaced: true };
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 409, json: async () => body } as Response);
    expect(await retrySelfCaptureProcessing(token)).toEqual(result);
    expect(fetch).toHaveBeenCalledTimes(1);
    xhrOutcome.status = 409; xhrOutcome.body = body;
    expect(await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mp4"))).toEqual(result);
    expect(fetch).toHaveBeenCalledTimes(1);
    // The answer was lost: the one status read says so.
    xhrOutcome.event = "error";
    expect(await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mp4"))).toEqual(result);
  });

  it("rechecks current consent after a retry is refused", async () => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, json: async () => ({ state: "held", error: "Consent changed." }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ captureReceived: true, state: "held", detail: "Consent changed." }) } as Response);
    expect(await retrySelfCaptureProcessing(token)).toEqual({ status: "held", message: "Consent changed." });
    expect(fetch).toHaveBeenLastCalledWith(`/api/self-capture/uploads/${token}/status`);
  });
});


const transportCases = [
  ...["error", "abort", "timeout"].flatMap(event => ["absent", "held", "processing_pending", "processing_ready"].map(receipt => ({ event, http: 0, receipt }))),
  ...[400, 409, 413, 422, 429, 500].flatMap(http => ["absent", "held", "processing_pending"].map(receipt => ({ event: "load", http, receipt }))),
].map((parameters, index) => ({ caseId: `A-U-${String(index + 1).padStart(3, "0")}`, ...parameters }));
it.each(transportCases)("$caseId transport $event HTTP $http receipt $receipt", async ({ event, http, receipt }) => {
  xhrOutcome.event = event; xhrOutcome.status = http;
  const body = receipt === "absent" ? { error: `transport-${http}` }
    : { captureReceived: true, state: receipt, processingRetryAvailable: true };
  xhrOutcome.body = body;
  vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => body } as Response);
  const result = await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mp4"));
  expect(result.status).toBe(receipt === "absent" ? "failed" : receipt === "processing_ready" ? "done" : receipt);
  if (event !== "load" || receipt === "absent") expect(fetch).toHaveBeenCalledExactlyOnceWith(`/api/self-capture/uploads/${token}/status`);
  else expect(fetch).not.toHaveBeenCalled();
});

describe("the browser never blocks an upload because it cannot read the video", () => {
  const sentBodies: FormData[] = [];
  class RecordingRequest extends UploadRequest {
    send = vi.fn((body: FormData) => { sentBodies.push(body); queueMicrotask(() => this.dispatchEvent(new Event("load"))); });
  }
  beforeEach(() => { sentBodies.length = 0; vi.stubGlobal("XMLHttpRequest", RecordingRequest); });

  it("sends the file with no metadata when the browser cannot decode it", async () => {
    vi.mocked(document.createElement).mockImplementation(((name: string) => {
      if (name !== "video") throw new Error(`unexpected element ${name}`);
      return { set onerror(callback: () => void) { queueMicrotask(callback); } } as unknown as HTMLVideoElement;
    }) as typeof document.createElement);
    const file = new File(["hevc"], "IMG_0001.MOV", { lastModified: 1_757_980_800_000 });
    expect(await uploadSelfCaptureVideo(token, file)).toMatchObject({ status: "processing_pending" });
    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0].get("video")).toBe(file);
    expect(sentBodies[0].has("metadata")).toBe(false);
    expect(document.createElement).not.toHaveBeenCalled();
  });

  it("sends a playable file immediately and leaves all measurement to the server", async () => {
    const file = new File(["mp4"], "walk.mp4", { lastModified: 1_757_980_800_000 });
    await uploadSelfCaptureVideo(token, file);
    expect(sentBodies[0].get("video")).toBe(file);
    expect(sentBodies[0].has("metadata")).toBe(false);
    expect(document.createElement).not.toHaveBeenCalled();
  });
});

describe("a video over the upload limit (outreach audit D1, 2026-11-27)", () => {
  it("is refused before any byte is sent, in words the site can act on", async () => {
    const { MAX_CAPTURE_VIDEO_BYTES, VIDEO_TOO_LARGE } = await import("@/lib/selfCaptureVideo");
    const file = new File(["x"], "big.mp4", { type: "video/mp4" });
    Object.defineProperty(file, "size", { value: MAX_CAPTURE_VIDEO_BYTES + 1 });
    expect(await uploadSelfCaptureVideo(token, file)).toEqual({ status: "failed", message: VIDEO_TOO_LARGE, final: true });
    expect(requests).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the server's own refusal (413, video_too_large) is the whole answer, not 'we couldn't confirm'", async () => {
    const { VIDEO_TOO_LARGE } = await import("@/lib/selfCaptureVideo");
    xhrOutcome.status = 413;
    xhrOutcome.body = { error: VIDEO_TOO_LARGE, code: "video_too_large" };
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ok: true, captureReceived: false }) } as Response);
    expect(await uploadSelfCaptureVideo(token, new File(["small here"], "big.mp4"))).toEqual({ status: "failed", message: VIDEO_TOO_LARGE, final: true });
  });
});

describe("a file the route refuses outright is the whole answer, and final (stress test lane D, 2026-11-29)", () => {
  const notVideo = "This file does not look like a video. Upload the .mov or .mp4 straight from your phone's camera.";
  const notMovOrMp4 = "Upload a video straight from your phone — .mov or .mp4.";

  it("over the limit, in the browser: refused before any byte, and the same file is not offered again", async () => {
    const { MAX_CAPTURE_VIDEO_BYTES, VIDEO_TOO_LARGE } = await import("@/lib/selfCaptureVideo");
    const file = new File(["x"], "big.mp4", { type: "video/mp4" });
    Object.defineProperty(file, "size", { value: MAX_CAPTURE_VIDEO_BYTES + 1 });
    expect(await uploadSelfCaptureVideo(token, file)).toEqual({ status: "failed", message: VIDEO_TOO_LARGE, final: true });
  });

  it("over the limit, at the server (413, video_too_large)", async () => {
    const { VIDEO_TOO_LARGE } = await import("@/lib/selfCaptureVideo");
    xhrOutcome.status = 413;
    xhrOutcome.body = { error: VIDEO_TOO_LARGE, code: "video_too_large" };
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ok: true, captureReceived: false }) } as Response);
    expect(await uploadSelfCaptureVideo(token, new File(["small here"], "big.mp4"))).toEqual({ status: "failed", message: VIDEO_TOO_LARGE, final: true });
  });

  it.each([
    ["not a video inside (415, video_content_not_recognized)", { code: "video_content_not_recognized", error: notVideo }, notVideo],
    ["not a .mov or .mp4 (415)", { error: notMovOrMp4 }, notMovOrMp4],
  ])("%s: the server's sentence alone, never 'we couldn't confirm your video arrived'", async (_label, body, sentence) => {
    xhrOutcome.status = 415;
    xhrOutcome.body = body;
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ok: true, captureReceived: false }) } as Response);
    expect(await uploadSelfCaptureVideo(token, new File(["not a video"], "notes.mp4"))).toEqual({ status: "failed", message: sentence, final: true });
  });

  it("a video already received still wins over a refusal of a second file", async () => {
    xhrOutcome.status = 415;
    xhrOutcome.body = { error: notMovOrMp4 };
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ok: true, captureReceived: true, state: "processing_ready" }) } as Response);
    expect(await uploadSelfCaptureVideo(token, new File(["x"], "photo.png"))).toEqual({ status: "done" });
  });

  it("an interrupted upload stays uncertain and may be sent again (not final)", async () => {
    xhrOutcome.event = "error";
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ok: true, captureReceived: false }) } as Response);
    const outcome = await uploadSelfCaptureVideo(token, new File(["synthetic"], "original.mp4"));
    expect(outcome).toMatchObject({ status: "failed" });
    expect("final" in outcome).toBe(false);
  });
});

describe("a file the server does not take as a video (job-workflow stress test, 2026-11-29)", () => {
  // The route refuses it before anything is stored (415): its sentence says what to send instead. "We couldn't confirm
  // your video arrived. Keep the original file and check this page" after it would contradict it.
  it.each([
    ["not a video (video_content_not_recognized)", { code: "video_content_not_recognized",
      error: "This file does not look like a video. Upload the .mov or .mp4 straight from your phone's camera." }],
    ["an extension the route does not take", { error: "Upload a video straight from your phone — .mov or .mp4." }],
  ])("%s: the server's refusal is the whole answer", async (_name, body) => {
    xhrOutcome.status = 415;
    xhrOutcome.body = body;
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ ok: true, captureReceived: false }) } as Response);
    // Final: the same file is not offered again (this branch's D-2), another file is.
    expect(await uploadSelfCaptureVideo(token, new File(["notes"], "notes.mp4"))).toEqual({ status: "failed", message: body.error, final: true });
  });

  it("an earlier video the server already holds still wins over the refusal", async () => {
    xhrOutcome.status = 415;
    xhrOutcome.body = { code: "video_content_not_recognized", error: "This file does not look like a video." };
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ captureReceived: true, state: "processing_ready" }) } as Response);
    expect(await uploadSelfCaptureVideo(token, new File(["notes"], "notes.mp4"))).toEqual({ status: "done" });
  });
});
