// @vitest-environment node
/**
 * Memory for a thumbnail's frame (2026-12-24): ffmpeg held sixty full-size frames before shrinking one (about 128 MB at
 * 720p in the web process's 512 MB, 64 MB shrunk first on one decoder thread), and nothing stopped several at once.
 */
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

const spawned = vi.hoisted(() => [] as Array<{ finish: () => void }>);
vi.mock("node:child_process", async importOriginal => ({ ...await importOriginal<typeof import("node:child_process")>(),
  spawn: vi.fn(() => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: vi.fn() });
    spawned.push({ finish: () => { child.stdout.emit("data", Buffer.from("png")); child.emit("close", 0); } });
    return child;
  }) }));
vi.mock("../agents/adapters/video-audio-strip", () => ({ resolveFfmpegBinary: vi.fn(async () => "ffmpeg") }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null, storageAdmin: null }));

const { defaultExtractFrame, frameArguments } = await import("../utils/jobThumbnail");

describe("a thumbnail frame's memory", () => {
  it("shrinks each frame before comparing them, on one decoder thread", () => {
    const args = frameArguments("clip.mp4", 2);
    expect(args.indexOf("-threads")).toBeLessThan(args.indexOf("-i"));
    expect(args[args.indexOf("-threads") + 1]).toBe("1");
    expect(args[args.indexOf("-vf") + 1]).toBe("scale=480:300:force_original_aspect_ratio=decrease,thumbnail=60");
  });

  it("runs one ffmpeg at a time", async () => {
    const first = defaultExtractFrame("a.mp4", 0);
    const second = defaultExtractFrame("b.mp4", 0);
    await vi.waitFor(() => expect(spawned).toHaveLength(1));
    await new Promise(resolve => setImmediate(resolve));
    expect(spawned).toHaveLength(1);
    spawned[0].finish();
    expect(await first).toEqual(Buffer.from("png"));
    await vi.waitFor(() => expect(spawned).toHaveLength(2));
    spawned[1].finish();
    expect(await second).toEqual(Buffer.from("png"));
  });
});
