import { describe, expect, it, vi } from "vitest";
import { removeJobCheckVideo, sendJobCheckVideo, type VideoTransport } from "@/lib/jobCheckVideoSend";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "csrf" }) }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (headers: Record<string, string>) => headers }));

const VIDEO = "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11";
const file = new File(["made-up bytes"], "clip.mp4", { type: "video/mp4" });
const signal = () => new AbortController().signal;

function transport(over: Partial<VideoTransport> = {}): VideoTransport {
  return {
    upload: vi.fn(async (_file, onPercent) => { onPercent(40); onPercent(100); return { status: 201, body: { video: VIDEO } }; }),
    status: vi.fn(async () => ({ status: 200, body: { status: "read" } })),
    wait: vi.fn(async () => undefined),
    ...over,
  };
}

describe("sending a video for a job check", () => {
  it("uploads, says how far it is, waits for the reading and answers with the video's id", async () => {
    const steps: unknown[] = [];
    const status = vi.fn()
      .mockResolvedValueOnce({ status: 200, body: { status: "reading" } })
      .mockResolvedValueOnce({ status: 200, body: { status: "read" } });
    const t = transport({ status });
    expect(await sendJobCheckVideo(file, { onProgress: step => steps.push(step), signal: signal(), transport: t })).toEqual({ id: VIDEO });
    expect(steps).toEqual([{ phase: "uploading", percent: 0 }, { phase: "uploading", percent: 40 }, { phase: "uploading", percent: 100 }, { phase: "reading" }]);
    expect(vi.mocked(t.upload).mock.calls[0][0]).toBe(file);
    // It asks only after a pause, each time, for the id the upload returned.
    expect(status.mock.calls.map(call => call[0])).toEqual([VIDEO, VIDEO]);
    expect(t.wait).toHaveBeenCalledTimes(2);
    expect(vi.mocked(t.wait).mock.calls[0][0]).toBe(3000);
  });

  it.each([
    [413, "too_large"], [415, "not_video"], [422, "too_long"], [429, "limit"], [503, "unavailable"], [500, "failed"], [400, "failed"], [403, "failed"],
  ])("says why an upload answered %i was not taken", async (status, problem) => {
    const t = transport({ upload: vi.fn(async () => ({ status, body: { code: "anything" } })) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: t })).toEqual({ problem });
    expect(t.status).not.toHaveBeenCalled();
  });

  it("counts an upload that broke off, or an answer without an id, as not uploaded", async () => {
    const broken = transport({ upload: vi.fn(async () => { throw new Error("network"); }) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: broken })).toEqual({ problem: "failed" });
    const odd = transport({ upload: vi.fn(async () => ({ status: 201, body: { video: 7 } })) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: odd })).toEqual({ problem: "failed" });
  });

  it("says a video was not read when the server says so, when it is no longer held, and when the wait runs out", async () => {
    const unread = transport({ status: vi.fn(async () => ({ status: 200, body: { status: "unread" } })) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: unread })).toEqual({ problem: "unread" });
    const gone = transport({ status: vi.fn(async () => ({ status: 404, body: null })) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: gone })).toEqual({ problem: "unread" });
    // Four minutes of asking every three seconds, then it stops.
    const never = transport({ status: vi.fn(async () => ({ status: 200, body: { status: "reading" } })) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: never })).toEqual({ problem: "unread" });
    expect(never.status).toHaveBeenCalledTimes(80);
  });

  it("rides out a failed ask or two while the reading goes on", async () => {
    const status = vi.fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ status: 502, body: null })
      .mockResolvedValueOnce({ status: 200, body: { status: "read" } });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: signal(), transport: transport({ status }) })).toEqual({ id: VIDEO });
  });

  it("stops asking once the page has moved on", async () => {
    const controller = new AbortController();
    const t = transport({ status: vi.fn(async () => { controller.abort(); return { status: 200, body: { status: "reading" } }; }) });
    expect(await sendJobCheckVideo(file, { onProgress: () => undefined, signal: controller.signal, transport: t })).toEqual({ problem: "failed" });
    expect(t.status).toHaveBeenCalledTimes(1);
  });

  it("sends nothing at all when the page has already moved on", async () => {
    const controller = new AbortController();
    controller.abort();
    const steps: unknown[] = [];
    const t = transport();
    expect(await sendJobCheckVideo(file, { onProgress: step => steps.push(step), signal: controller.signal, transport: t })).toEqual({ problem: "failed" });
    expect(t.upload).not.toHaveBeenCalled();
    expect(steps).toEqual([]);
  });

  it("says which video was stored as soon as the upload answers, so it can be taken back while it is being read", async () => {
    const stored: string[] = [];
    await sendJobCheckVideo(file, { onProgress: () => undefined, onStored: id => stored.push(id), signal: signal(), transport: transport() });
    expect(stored).toEqual([VIDEO]);
  });

  it("asks the server to delete a video, and never throws when that fails", async () => {
    const request = vi.fn(async () => ({ ok: true, status: 204 }));
    vi.stubGlobal("fetch", request);
    try {
      await removeJobCheckVideo(VIDEO);
      expect(request).toHaveBeenCalledWith(`/api/job-check/video/${VIDEO}`, expect.objectContaining({ method: "DELETE", cache: "no-store",
        headers: expect.objectContaining({ "X-CSRF-Token": "csrf" }) }));
      // A failed ask is made once more; after that it stops, and the video is deleted at the end of its time instead.
      request.mockClear();
      request.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ ok: true, status: 204 });
      await expect(removeJobCheckVideo(VIDEO, 0)).resolves.toBeUndefined();
      expect(request).toHaveBeenCalledTimes(2);
      request.mockClear();
      request.mockResolvedValue({ ok: false, status: 503 });
      await expect(removeJobCheckVideo(VIDEO, 0)).resolves.toBeUndefined();
      expect(request).toHaveBeenCalledTimes(2);
      // Already gone is done: not asked again.
      request.mockClear();
      request.mockResolvedValue({ ok: false, status: 404 });
      await removeJobCheckVideo(VIDEO, 0);
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
