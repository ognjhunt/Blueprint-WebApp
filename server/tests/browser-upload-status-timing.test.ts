// @vitest-environment node
/**
 * The status poll proves a published recording with several storage calls. The manifest and the two markers do not
 * depend on each other, so they are checked at once; each object's own meta, download, meta stays in order.
 */
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildBrowserDelivery } from "../utils/websiteCaptureDelivery";

const storage = vi.hoisted(() => ({ files: new Map<string, Buffer>(), calls: [] as string[], running: 0, most: 0,
  broken: new Set<string>() }));
const rows = vi.hoisted(() => ({ pending: null as any }));
vi.mock("../../client/src/lib/firebaseAdmin", () => {
  const slow = async <T>(label: string, value: () => T) => {
    storage.calls.push(label);
    storage.most = Math.max(storage.most, storage.running += 1);
    await new Promise(resolve => setTimeout(resolve, 5));
    storage.running -= 1;
    return value();
  };
  const found = (name: string) => {
    if (storage.broken.has(name)) throw new Error("storage failed");
    const bytes = storage.files.get(name);
    if (!bytes) throw Object.assign(new Error("missing"), { code: 404 });
    return bytes;
  };
  const file = (name: string) => ({
    getMetadata: () => slow(`meta ${name}`, () => [{ name, generation: "1", size: String(found(name).length), crc32c: "AAAAAA==" }]),
    download: () => slow(`download ${name}`, () => [found(name)]),
  });
  return { storageAdmin: { bucket: () => ({ file }) }, dbAdmin: null, authAdmin: null, default: null };
});
vi.mock("../utils/websiteBrowserPending", () => ({ loadBrowserPending: async () => rows.pending,
  loadBrowserStoredUpload: async () => null, loadBrowserUploadIntent: async () => null }));
vi.mock("../utils/websiteTaskContext", () => ({
  loadWebsiteCaptureRights: async () => ({ derived_scene_generation_allowed: true }) }));

const { describeBrowserUpload } = await import("../utils/websiteBrowserUploadStatus");

const identity = { requestId: "req-1", sceneId: "site-req-1", captureId: "walkthrough-req-1" };
const written = (name: string, bytes: Buffer) => ({ object_name: name, generation: "1", size_bytes: bytes.length, crc32c: "AAAAAA==" });
const PREFIX = "scenes/site-req-1/captures/walkthrough-req-1/raw";
const video = Buffer.from("video"), manifestBytes = Buffer.from(JSON.stringify({ capture_rights: {
  derived_scene_generation_allowed: true, consent_status: "granted", consent_revoked: false } }));
const manifest = { ...written(`${PREFIX}/manifest.json`, manifestBytes),
  sha256: `sha256:${createHash("sha256").update(manifestBytes).digest("hex")}` };
const pending = { request_id: "req-1", scene_id: "site-req-1", capture_id: "walkthrough-req-1", state: "published",
  video: written(`${PREFIX}/walkthrough.mp4`, video), manifest, completed_at_iso: "2026-12-01T00:00:00.000Z" };
const delivery = buildBrowserDelivery({ requestId: "req-1", sceneId: "site-req-1", captureId: "walkthrough-req-1", rawPrefix: PREFIX,
  video: pending.video, manifest, completedAtIso: pending.completed_at_iso });
const MARKER = `${PREFIX}/capture_upload_complete.json`, RECEIPT = delivery.objectName;

beforeEach(() => {
  rows.pending = pending;
  storage.files = new Map([[pending.video.object_name, video], [manifest.object_name, manifestBytes],
    [MARKER, delivery.markerBytes], [RECEIPT, delivery.recordBytes]]);
  storage.calls = []; storage.broken.clear(); storage.running = 0; storage.most = 0;
});

describe("checking a published browser recording", () => {
  it("checks the manifest and both markers at once, each in its own order", async () => {
    expect(await describeBrowserUpload(identity, true)).toMatchObject({ uploadState: "processing_ready" });
    expect(storage.most).toBe(3);
    for (const name of [manifest.object_name, MARKER, RECEIPT])
      expect(storage.calls.filter(call => call.endsWith(name))).toEqual([`meta ${name}`, `download ${name}`, `meta ${name}`]);
  });

  it("answers as one check after another would when something is missing or fails", async () => {
    const answer = async () => (await describeBrowserUpload(identity, true)).uploadState;
    storage.files.delete(RECEIPT);
    expect(await answer()).toBe("retained");
    // The manifest is wrong and a marker cannot be read: the manifest's answer stands.
    storage.files.delete(manifest.object_name);
    storage.broken.add(MARKER);
    expect(await answer()).toBe("retained");
    // The first marker fails: the second's absence does not hide it.
    storage.files.set(manifest.object_name, manifestBytes);
    expect(await answer()).toBe("status_unavailable");
    // The first marker is absent: the second's failure does not surface.
    storage.broken.clear(); storage.files.delete(MARKER); storage.broken.add(RECEIPT);
    expect(await answer()).toBe("retained");
  });
});
