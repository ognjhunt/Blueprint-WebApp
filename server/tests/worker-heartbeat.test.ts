// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: {} }));

import {
  noteSiteVideoReading,
  readWorkerHeartbeat,
  recordWorkerLoopPass,
  workerHeartbeatWriterEnabled,
  workerLoopHeartbeatDoc,
  workerLoopStaleAfterMs,
  writeWorkerHeartbeat,
} from "../utils/workerHeartbeat";

function memoryStore() {
  const docs = new Map<string, Record<string, unknown>>();
  return {
    docs,
    collection: (collection: string) => ({
      doc: (id: string) => ({
        set: async (data: Record<string, unknown>) => { docs.set(`${collection}/${id}`, { ...docs.get(`${collection}/${id}`), ...data }); },
        get: async () => ({ exists: docs.has(`${collection}/${id}`), data: () => docs.get(`${collection}/${id}`) }),
      }),
    }),
  };
}

describe("worker heartbeat", () => {
  it("reads fresh after a beat, stale after the window, and missing before the first beat", async () => {
    const store = memoryStore();
    const t0 = Date.parse("2026-10-15T12:00:00Z");
    await expect(readWorkerHeartbeat({ store, now: () => t0 })).resolves.toMatchObject({ status: "missing", ageMs: null });
    await writeWorkerHeartbeat({ store, now: () => t0 });
    expect(store.docs.get("opsHeartbeats/blueprint-webapp-worker")).toMatchObject({ beat_at_iso: "2026-10-15T12:00:00.000Z" });
    await expect(readWorkerHeartbeat({ store, now: () => t0 + 60_000, staleAfterMs: 300_000 })).resolves.toMatchObject({ status: "fresh", ageMs: 60_000 });
    await expect(readWorkerHeartbeat({ store, now: () => t0 + 301_000, staleAfterMs: 300_000 })).resolves.toMatchObject({ status: "stale" });
    await expect(readWorkerHeartbeat({ store: null })).resolves.toMatchObject({ status: "unavailable" });
  });

  it("says it reads the sites' videos only when its loop runs, the reading is on and the key is there", async () => {
    const store = memoryStore();
    const env = { BLUEPRINT_TASK_EVALUATION_LAUNCH_FORWARD_WORKER_ENABLED: "true" } as NodeJS.ProcessEnv;
    const beat = async () => { await writeWorkerHeartbeat({ store, env }); return (await readWorkerHeartbeat({ store })).siteVideoReading; };
    vi.stubEnv("BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED", "true");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    try {
      await expect(beat()).resolves.toBe(true);
      env.BLUEPRINT_TASK_EVALUATION_LAUNCH_FORWARD_WORKER_ENABLED = "false";
      await expect(beat()).resolves.toBeUndefined();
      env.BLUEPRINT_TASK_EVALUATION_LAUNCH_FORWARD_WORKER_ENABLED = "true";
      vi.stubEnv("BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED", "false");
      await expect(beat()).resolves.toBeUndefined();
    } finally { vi.unstubAllEnvs(); }
  });

  // A reading that never ends would otherwise leave every other video unread until the worker restarts.
  it("stops saying so once one video has taken half an hour, when its claim has lapsed too, until the queue moves on", async () => {
    const store = memoryStore();
    const env = { BLUEPRINT_TASK_EVALUATION_LAUNCH_FORWARD_WORKER_ENABLED: "true" } as NodeJS.ProcessEnv;
    const nowMs = Date.parse("2026-12-24T12:00:00Z");
    const beat = async () => { await writeWorkerHeartbeat({ store, env, now: () => nowMs });
      return (await readWorkerHeartbeat({ store, now: () => nowMs })).siteVideoReading; };
    vi.stubEnv("BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED", "true");
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    try {
      noteSiteVideoReading(nowMs - 29 * 60_000);
      await expect(beat()).resolves.toBe(true);
      noteSiteVideoReading(nowMs - 31 * 60_000);
      await expect(beat()).resolves.toBeUndefined();
      noteSiteVideoReading(null);
      await expect(beat()).resolves.toBe(true);
    } finally { noteSiteVideoReading(null); vi.unstubAllEnvs(); }
  });

  it("is written only by a deployed production worker, never a preview", () => {
    expect(workerHeartbeatWriterEnabled({ NODE_ENV: "production" })).toBe(true);
    expect(workerHeartbeatWriterEnabled({ NODE_ENV: "production", IS_PULL_REQUEST: "true" })).toBe(false);
    expect(workerHeartbeatWriterEnabled({ NODE_ENV: "production", BLUEPRINT_WORKER_HEARTBEAT_ENABLED: "0" })).toBe(false);
    expect(workerHeartbeatWriterEnabled({ NODE_ENV: "development" })).toBe(false);
  });

  it("records each loop's finished pass in its own record, only from the deployed worker", async () => {
    const store = memoryStore();
    const t0 = Date.parse("2026-10-15T12:00:00Z");
    const production = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
    await expect(recordWorkerLoopPass("deletion", { store, now: () => t0, env: { NODE_ENV: "production", IS_PULL_REQUEST: "true" } })).resolves.toBe(false);
    expect(store.docs.size).toBe(0);
    await expect(recordWorkerLoopPass("deletion", { store, now: () => t0, env: production })).resolves.toBe(true);
    expect(store.docs.get("opsHeartbeats/blueprint-webapp-worker--deletion")).toMatchObject({ loop: "deletion", beat_at_ms: t0 });
    const doc = workerLoopHeartbeatDoc("deletion");
    await expect(readWorkerHeartbeat({ store, doc, now: () => t0 + 60_000, staleAfterMs: workerLoopStaleAfterMs("deletion") }))
      .resolves.toMatchObject({ status: "fresh" });
    await expect(readWorkerHeartbeat({ store, doc: workerLoopHeartbeatDoc("withdrawal"), now: () => t0 })).resolves.toMatchObject({ status: "missing" });
    expect(workerLoopStaleAfterMs("outcome-questions")).toBe(45 * 60_000);
    const failing = { collection: () => ({ doc: () => ({ set: async () => { throw new Error("down"); }, get: async () => ({ exists: false, data: () => undefined }) }) }) };
    await expect(recordWorkerLoopPass("withdrawal", { store: failing, env: production })).resolves.toBe(false);
  });
});
