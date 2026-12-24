// @vitest-environment node
/**
 * "Send a new video" pressed twice gives two links from one video (finding F7-5). Once one link's video is the job's,
 * the other can never be used: it says so before any byte is taken, and never offers a retry. Against the fake Firestore
 * with the real upload routes. Faked: the permission read and the video source's reading. TEST DATA ONLY.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
  default: { firestore: { FieldValue: { serverTimestamp: () => "timestamp" } } }, storageAdmin: null,
}));
vi.mock("../utils/captureUploadAuthorization", () => ({ authorizeCaptureUpload: vi.fn(async () => ({ allowed: true })) }));
vi.mock("../utils/websiteCaptureSource", async importOriginal => ({ ...await importOriginal<typeof import("../utils/websiteCaptureSource")>(),
  websiteSessionSource: vi.fn(() => ({ identity: { raw_bundle_digest: "sha256:parent", raw_manifest_uri: "gs://fixture/manifest.json" } })) }));

const { default: router } = await import("../routes/self-capture-uploads");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { retainedProcessingFailure } = await import("../utils/browserCaptureProcessing");

const OLD = `supplement-${"a".repeat(40)}`, NEWER = `supplement-${"b".repeat(40)}`;
const supplement = { parent_capture_id: "walkthrough-job", parent_bundle_digest: "sha256:parent",
  parent_manifest_uri: "gs://fixture/manifest.json", coverage_digest: "sha256:coverage" };
const REPLACED = "A newer video already replaced this one. Open your job and choose Send a new video.";
const FILMER = "A newer video already replaced this one. Ask whoever sent you this link for a new one.";
const link = (scope: "owner" | "film" = "owner") =>
  createCaptureUploadToken({ requestId: "job", captureId: OLD, sceneId: "site-job", scope, supplement });

let server: Server, origin = "";
beforeEach(async () => {
  state.docs.clear();
  state.docs.set("inboundRequests/job", { requestId: "job", active_capture_id: NEWER });
  state.docs.set(`captureSupplements/${OLD}`, { requestId: "job", sceneId: "site-job", captureId: OLD, supplement });
  const app = express(); app.use(express.json()); app.use("/api/self-capture/uploads", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/self-capture/uploads`;
});
afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });

const refused = async (response: Response, sentence = REPLACED) => {
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body).toMatchObject({ code: "capture_update_superseded", error: sentence, processingRetryAvailable: false });
  expect(body.captureReceived).toBeUndefined();
};
const json = (path: string, body: unknown = {}) => fetch(`${origin}/${path}`,
  { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const video = () => { const form = new FormData(); form.append("video", new Blob(["x"]), "a.mp4"); return form; };

it("refuses the replaced link at its status, before any byte, at the finish and at a retry", async () => {
  await refused(await fetch(`${origin}/${link()}/status`));
  await refused(await fetch(`${origin}/${link()}`));
  await refused(await fetch(`${origin}/${link()}`, { method: "POST", body: video() }));
  const form = new FormData(); form.append("part", new Blob(["x"]), "part-0");
  await refused(await fetch(`${origin}/${link()}/parts/0?extension=mp4`, { method: "PUT", body: form }));
  await refused(await json(`${link()}/parts/complete`, { parts: 1, extension: "mp4", sizeBytes: 1 }));
  await refused(await json(`${link()}/processing-retry`));
  await refused(await fetch(`${origin}/${link("film")}/status`), FILMER);
});

it("leaves a link whose video is still to come, or is the job's, as it was", async () => {
  for (const selected of ["walkthrough-job", OLD]) {
    state.docs.set("inboundRequests/job", { requestId: "job", active_capture_id: selected });
    expect((await fetch(`${origin}/${link()}/status`)).status).toBe(200);
  }
});

it("still opens the job from a link whose own video was used and later replaced, and takes no more video through it", async () => {
  const parentOf = (captureId: string, parent: string) => state.docs.set(`captureSupplements/${captureId}`,
    { requestId: "job", sceneId: "site-job", captureId, supplement: { ...supplement, parent_capture_id: parent } });
  parentOf(NEWER, OLD);
  expect((await fetch(`${origin}/${link()}/status`)).status).toBe(200);
  expect((await fetch(`${origin}/${link("film")}/status`)).status).toBe(200);
  // Replaced twice since.
  const LATEST = `supplement-${"c".repeat(40)}`;
  parentOf(LATEST, NEWER);
  state.docs.set("inboundRequests/job", { requestId: "job", active_capture_id: LATEST });
  expect((await fetch(`${origin}/${link()}/status`)).status).toBe(200);
  await refused(await fetch(`${origin}/${link()}`, { method: "POST", body: video() }));
  await refused(await json(`${link()}/parts/complete`, { parts: 1, extension: "mp4", sizeBytes: 1 }));
  // One whose video never became the job's is refused, however many came since.
  parentOf(NEWER, "walkthrough-job");
  await refused(await fetch(`${origin}/${link()}/status`));
});

it("answers a failed send when the job cannot be read, instead of leaving the request open", async () => {
  vi.spyOn(sharedFakeFirestore, "collection").mockImplementationOnce(() => { throw new Error("unavailable"); });
  const outcome = await retainedProcessingFailure({ object_name: "o", generation: "1", size_bytes: 1, crc32c: "AAAAAA==" }, true,
    { requestId: "job", sceneId: "site-job", captureId: OLD, supplement } as never);
  expect(outcome).toMatchObject({ status: 502, body: { state: "status_unavailable" } });
});

it("never offers a retry for a video that lost the race while it was being sent", async () => {
  const outcome = await retainedProcessingFailure({ object_name: "o", generation: "1", size_bytes: 1, crc32c: "AAAAAA==" }, true,
    { requestId: "job", sceneId: "site-job", captureId: OLD, supplement } as never);
  expect(outcome).toMatchObject({ status: 409, body: { code: "capture_update_superseded", error: REPLACED, processingRetryAvailable: false } });
});
