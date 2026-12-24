// @vitest-environment node
/**
 * A deploy and the worker's work in flight (2026-12-24): every loop's stop returned nothing, so the worker exited with
 * passes half done, and a video reading cut that way is paid for again. Each stop now settles when the pass under way
 * does, and the loop's lease is handed back only then.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ gate: Promise.resolve() as Promise<void>, reads: 0 }));
vi.mock("../../client/src/lib/firebaseAdmin", () => {
  const empty = { docs: [], empty: true, size: 0, exists: false, data: () => undefined };
  const held = () => { store.reads += 1; return store.gate.then(() => empty); };
  const chain = (): any => new Proxy(function () {}, { get: (_target, key) => key === "then" ? undefined
    : key === "get" ? held : key === "runTransaction" ? () => held().then(() => null)
      : ["set", "create", "update", "delete"].includes(String(key)) ? () => Promise.resolve() : () => chain() });
  return { default: {}, dbAdmin: chain(), authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const lease = () => ({ instanceId: "test", isLeader: () => true, tick: async () => true, start: vi.fn(),
  stop: vi.fn(async () => undefined) });
let release: () => void;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  store.gate = new Promise<void>(resolve => { release = resolve; });
  store.reads = 0;
});
afterEach(() => { release(); vi.useRealTimers(); vi.unstubAllEnvs(); });

/** Runs a loop to its first read, stops it, and says whether the stop waited for the pass. */
async function stoppedMidPass(stop: () => unknown, afterMs: number) {
  await vi.advanceTimersByTimeAsync(afterMs);
  await vi.waitFor(() => expect(store.reads).toBeGreaterThan(0));
  let settled = false;
  const stopping = Promise.resolve(stop()).then(() => { settled = true; });
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  const early = settled;
  return { early, finish: async () => { release(); await stopping; } };
}

describe("a worker loop's stop", () => {
  it.each([
    ["deletion", async (held: ReturnType<typeof lease>) =>
      (await import("../utils/websiteCaptureDeletion")).startWebsiteCaptureDeletionWorker({ lease: held }), 10_000],
    ["window sweep", async (held: ReturnType<typeof lease>) =>
      (await import("../utils/websiteJobWindowSweep")).startWebsiteJobWindowSweepWorker({ lease: held }), 15_000],
    ["automatic send", async (held: ReturnType<typeof lease>) =>
      (await import("../utils/jobAutoSend")).startAutomaticSendWorker({ lease: held }), 20_000],
    ["outcome questions", async (held: ReturnType<typeof lease>) =>
      (await import("../utils/jobOutcomes")).startJobOutcomeQuestionWorker({ lease: held }), 30_000],
  ])("waits for the %s pass under way, then hands back its lease", async (_name, start, delayMs) => {
    const held = lease();
    const run = await stoppedMidPass(await start(held), delayMs);
    expect(run.early).toBe(false);
    expect(held.stop).not.toHaveBeenCalled();
    await run.finish();
    expect(held.stop).toHaveBeenCalledOnce();
  }, 30_000);

  it("waits for the withdrawal pass under way", async () => {
    const { startWebsiteCaptureWithdrawalWorker } = await import("../utils/websiteCaptureWithdrawal");
    const run = await stoppedMidPass(startWebsiteCaptureWithdrawalWorker(), 5_000);
    expect(run.early).toBe(false);
    await run.finish();
  }, 30_000);

  it("waits for the launch forwarder's lanes under way", async () => {
    vi.stubEnv("BLUEPRINT_TASK_EVALUATION_LAUNCH_FORWARD_WORKER_ENABLED", "true");
    const { startTaskEvaluationLaunchForwardWorker } = await import("../utils/taskEvaluationLaunchForwardWorker");
    const run = await stoppedMidPass(startTaskEvaluationLaunchForwardWorker(), 5_000);
    expect(run.early).toBe(false);
    await run.finish();
  }, 30_000);
});

describe("the video reading tick", () => {
  it("answers with its pass, which a stop can wait for", async () => {
    vi.stubEnv("BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED", "true");
    const { tickCoverageReviews } = await import("../utils/captureCoverageQueue");
    let settled = false;
    const pass = tickCoverageReviews(2);
    expect(pass).toBeInstanceOf(Promise);
    void pass!.then(() => { settled = true; });
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
    expect(settled).toBe(false);
    release();
    await pass;
  }, 30_000);
});
