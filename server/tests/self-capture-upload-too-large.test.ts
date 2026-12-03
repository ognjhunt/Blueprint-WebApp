// @vitest-environment node
/**
 * Outreach audit D1 (2026-11-27): a video over the upload limit. multer's size error carries no status, so the app's
 * own handler answered 500 "Something went wrong on our side" and the site read "We couldn't confirm your video
 * arrived". The route now answers 413 with a sentence the site can act on.
 */
import express from "express";
import multer from "multer";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore, default: null, storageAdmin: null, authAdmin: null,
}));
vi.mock("../utils/siteCaptureBundleService", () => ({ describeBundleLink: async () => null }));

const { capturePartField, PART_TOO_LARGE, walkthroughVideoField } = await import("../routes/self-capture-uploads");
const { VIDEO_TOO_LARGE, MAX_CAPTURE_VIDEO_BYTES } = await import("../../client/src/lib/captureVideoLimit");

let server: Server | undefined;
afterEach(async () => {
  if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined; }
});

async function post(bytes: number, field: "video" | "part" = "video") {
  const app = express();
  const uploader = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 } });
  app.post("/upload", field === "video" ? walkthroughVideoField(uploader) : capturePartField(uploader),
    (_req, res) => { res.json({ ok: true }); });
  // The app's own last handler, as server/index.ts has it: a size error that reached it would read as a 500.
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error.status || 500).json({ message: "Something went wrong on our side. Please try again." });
  });
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", () => resolve()));
  const body = new FormData();
  body.append(field, new Blob([new Uint8Array(bytes)], { type: "video/mp4" }), "clip.mp4");
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/upload`, { method: "POST", body });
  return { status: response.status, body: await response.json() };
}

describe("the walkthrough upload's size limit", () => {
  it("over the limit: 413 with the site's sentence, not the generic 500", async () => {
    expect(await post(4096)).toEqual({ status: 413, body: { error: VIDEO_TOO_LARGE, code: "video_too_large" } });
  });
  it("under the limit: the route goes on as before", async () => {
    expect(await post(512)).toEqual({ status: 200, body: { ok: true } });
  });
  // Owner, 2026-12-02: the limit is what frame extraction reads inline, 1,000,000,000 bytes, at both ends.
  it("the route's default limit is the one the form and the job page check (1,000,000,000 bytes)", () => {
    expect(MAX_CAPTURE_VIDEO_BYTES).toBe(1_000_000_000);
    expect(VIDEO_TOO_LARGE).toBe("This video is over 1 GB. Trim it or record at 1080p, then add it again.");
  });
  it("names the limit the route runs with when SELF_CAPTURE_MAX_UPLOAD_BYTES sets another", async () => {
    const { videoTooLargeMessage } = await import("../../client/src/lib/captureVideoLimit");
    expect(videoTooLargeMessage(5 * 1024 * 1024)).toBe("This video is over 5.2 MB. Trim it or record at 1080p, then add it again.");
    expect(videoTooLargeMessage(2_000_000_000)).toBe("This video is over 2 GB. Trim it or record at 1080p, then add it again.");
    expect(videoTooLargeMessage(Number.NaN)).toBe(VIDEO_TOO_LARGE);
  });
});

// Finding D-11 (owner, 2026-11-29): a part of a recording sent in parts over the part limit read as the app's 500 too.
describe("an upload part's size limit", () => {
  it("over the limit: 413 with a sentence, not the generic 500", async () => {
    expect(await post(4096, "part")).toEqual({ status: 413, body: { error: PART_TOO_LARGE, code: "part_too_large" } });
    expect(PART_TOO_LARGE).not.toMatch(/went wrong on our side/i);
  });
  it("under the limit: the route goes on as before", async () => {
    expect(await post(512, "part")).toEqual({ status: 200, body: { ok: true } });
  });
});
