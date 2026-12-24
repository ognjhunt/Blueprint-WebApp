// @vitest-environment node
/**
 * The WebP copy beside a job's PNG picture is a convenience: whatever goes wrong while it is made or kept, the PNG is still
 * stored and still served.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const spawned = vi.hoisted(() => ({ fail: null as null | (() => never) }));
vi.mock("node:child_process", async importOriginal => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return { ...actual, spawn: ((...args: Parameters<typeof actual.spawn>) => spawned.fail ? spawned.fail() : actual.spawn(...args)) as typeof actual.spawn };
});
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: { firestore: { FieldValue: {} } }, dbAdmin: null, authAdmin: null, storageAdmin: null }));

const { jobThumbnailBytes, webpCopy } = await import("../utils/jobThumbnail");
const { PNG, pngDigest } = await import("../utils/taskThumbnail");

const png = PNG.sync.write({ width: 48, height: 30, data: Buffer.alloc(48 * 30 * 4, 120) });
const stored = { pngBase64: png.toString("base64"), digest: pngDigest(png) };

afterEach(() => { spawned.fail = null; vi.unstubAllEnvs(); });

describe("the smaller copy of a job's picture", () => {
  it("is left out, never a failure, when the converter cannot start or cannot read the picture", async () => {
    vi.stubEnv("BLUEPRINT_FFMPEG_PATH", process.execPath);
    expect(await webpCopy(stored.pngBase64)).toEqual({});
    spawned.fail = () => { throw Object.assign(new Error("spawn ENOMEM"), { code: "ENOMEM" }); };
    expect(await webpCopy(stored.pngBase64)).toEqual({});
  });

  it("gives way to the PNG when it does not match its own digest", () => {
    const webp = Buffer.from("a copy");
    const good = { ...stored, webpBase64: webp.toString("base64"), webpDigest: pngDigest(webp) };
    expect(jobThumbnailBytes(good, "image/webp")).toEqual({ type: "webp", bytes: webp });
    expect(jobThumbnailBytes(good, undefined)).toEqual({ type: "png", bytes: png });
    expect(jobThumbnailBytes({ ...good, webpDigest: "0".repeat(64) }, "image/webp")).toEqual({ type: "png", bytes: png });
    expect(jobThumbnailBytes({ ...good, webpDigest: undefined, digest: "0".repeat(64) }, "image/webp")).toBeNull();
  });
});
