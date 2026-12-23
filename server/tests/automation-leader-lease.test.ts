// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createAutomationLeaderLease,
  releaseAutomationLeases,
  type LeaseFirestoreClient,
} from "../utils/automationLeaderLease";

import { sendRateLimitedOpsAlert } from "../utils/opsProcessAlerts";

vi.mock("../utils/opsProcessAlerts", () => ({ sendRateLimitedOpsAlert: vi.fn() }));

function makeFakeFirestore(storeNow = Date.now) {
  const docs = new Map<string, Record<string, unknown>>();
  let txChain: Promise<unknown> = Promise.resolve();
  const firestore: LeaseFirestoreClient = {
    collection: (collectionName: string) => ({
      doc: (id: string) =>
        ({ __path: `${collectionName}/${id}` }) as unknown as FirebaseFirestore.DocumentReference,
    }),
    runTransaction: async (updateFunction) => {
      const run = txChain.then(async () => {
        const writes: Array<() => void> = [];
        const tx = {
          get: async (ref: { __path: string }) => {
            const data = docs.get(ref.__path);
            return {
              exists: Boolean(data),
              readTime: { toMillis: storeNow, toDate: () => new Date(storeNow()) },
              data: () => (data ? { ...data } : undefined),
            };
          },
          set: (
            ref: { __path: string },
            payload: Record<string, unknown>,
            options?: { merge?: boolean },
          ) => {
            writes.push(() => {
              const existing = options?.merge ? docs.get(ref.__path) || {} : {};
              docs.set(ref.__path, { ...existing, ...payload });
            });
          },
        } as unknown as FirebaseFirestore.Transaction;
        const result = await updateFunction(tx);
        for (const write of writes) {
          write();
        }
        return result;
      });
      txChain = run.catch(() => undefined);
      return run as ReturnType<typeof updateFunction>;
    },
  };
  return {
    firestore,
    docs,
    holder: () =>
      (docs.get("opsAutomationLeases/ops-automation-leader")?.holder_id as
        | string
        | null
        | undefined) ?? null,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Firestore scheduler lease", () => {
  it("grants the lease via transaction and blocks a second holder until expiry", async () => {
    let nowMs = 1_000_000;
    const backing = makeFakeFirestore(() => nowMs);
    const first = createAutomationLeaderLease({
      instanceId: "instance-a",
      ttlMs: 60_000,
      now: () => nowMs,
      getFirestore: () => backing.firestore,
      isForced: () => false,
    });
    const second = createAutomationLeaderLease({
      instanceId: "instance-b",
      ttlMs: 60_000,
      now: () => nowMs,
      getFirestore: () => backing.firestore,
      isForced: () => false,
    });

    expect(await first.tick()).toBe(true);
    expect(await second.tick()).toBe(false);
    expect(backing.holder()).toBe("instance-a");

    // Renewal by the holder extends the lease.
    nowMs += 30_000;
    expect(await first.tick()).toBe(true);
    expect(await second.tick()).toBe(false);

    // After expiry the standby instance claims the lease.
    nowMs += 61_000;
    expect(await second.tick()).toBe(true);
    expect(backing.holder()).toBe("instance-b");
  });

  it("does not replace a foreign holder whose recorded expiry cannot be read", async () => {
    const backing = makeFakeFirestore();
    backing.docs.set("opsAutomationLeases/ops-automation-leader", { holder_id: "existing", expires_at_ms: "bad" });
    const lease = createAutomationLeaderLease({ getFirestore: () => backing.firestore });
    expect(await lease.tick()).toBe(false);
    expect(backing.holder()).toBe("existing");
  });

  it("clears the holder on stop", async () => {
    const backing = makeFakeFirestore();
    const lease = createAutomationLeaderLease({
      instanceId: "instance-a",
      getFirestore: () => backing.firestore,
      isForced: () => false,
    });

    expect(await lease.tick()).toBe(true);
    await lease.stop();
    expect(backing.holder()).toBeNull();
  });

  it("fails closed when the transaction errors", async () => {
    const lease = createAutomationLeaderLease({
      instanceId: "instance-a",
      getFirestore: () =>
        ({
          collection: () => ({ doc: () => ({}) }),
          runTransaction: async () => {
            throw new Error("firestore unavailable");
          },
        }) as unknown as LeaseFirestoreClient,
      isForced: () => false,
    });

    expect(await lease.tick()).toBe(false);
    expect(lease.isLeader()).toBe(false);
  });
});

describe("automation leader lease (defaults and overrides)", () => {
  it("stays idle without a coordination store, even if Redis is configured", async () => {
    vi.stubEnv("REDIS_URL", "redis://unused.invalid");
    const lease = createAutomationLeaderLease({ getFirestore: () => null });
    expect(await lease.tick()).toBe(false);
    expect(lease.isLeader()).toBe(false);
  });

  it("allows a local override until stopped and ignores it in production", async () => {
    vi.stubEnv("BLUEPRINT_OPS_AUTOMATION_FORCE_LEADER", "true");
    const forced = createAutomationLeaderLease({ getFirestore: () => null });
    expect(forced.isLeader()).toBe(true);
    expect(await forced.tick()).toBe(true);
    await forced.stop();
    expect(forced.isLeader()).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    const deployed = createAutomationLeaderLease({ getFirestore: () => null });
    expect(deployed.isLeader()).toBe(false);
    expect(await deployed.tick()).toBe(false);
  });

  it("renews once per minute and stops polling after shutdown", async () => {
    vi.useFakeTimers();
    const backing = makeFakeFirestore();
    const transactions = vi.spyOn(backing.firestore, "runTransaction");
    const lease = createAutomationLeaderLease({ getFirestore: () => backing.firestore });
    lease.start();
    await vi.advanceTimersByTimeAsync(59_999);
    expect(transactions).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(transactions).toHaveBeenCalledTimes(2);
    await lease.stop();
    expect(transactions).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(transactions).toHaveBeenCalledTimes(3);
  });

  it("recovers from quota exhaustion without giving work to two instances", async () => {
    vi.stubEnv("NODE_ENV", "production");
    let nowMs = 500;
    const now = () => nowMs;
    const backing = makeFakeFirestore(now);
    const first = createAutomationLeaderLease({ instanceId: "first", now, getFirestore: () => backing.firestore });
    const second = createAutomationLeaderLease({ instanceId: "second", now, getFirestore: () => backing.firestore });
    expect(await first.tick()).toBe(true);

    const transactions = vi.spyOn(backing.firestore, "runTransaction");
    transactions.mockRejectedValueOnce(Object.assign(new Error("quota"), { code: 8 }));
    expect(await first.tick()).toBe(false);
    expect(first.isLeader()).toBe(false);
    expect(sendRateLimitedOpsAlert).toHaveBeenCalledTimes(1);
    nowMs += 299_999;
    expect(await first.tick()).toBe(false);
    expect(transactions).toHaveBeenCalledTimes(1);

    expect(await second.tick()).toBe(true);
    nowMs++;
    const processed: string[] = [];
    for (const lease of [first, second]) {
      if (await lease.tick()) processed.push(lease.instanceId);
    }
    expect(processed).toEqual(["second"]);
    await second.stop();
    expect(await first.tick()).toBe(true);
    await first.stop();
  });

  it("expires local ownership during a hung renewal and coalesces overlapping ticks", async () => {
    let nowMs = 0;
    const backing = makeFakeFirestore(() => nowMs);
    const lease = createAutomationLeaderLease({ now: () => nowMs, getFirestore: () => backing.firestore });
    expect(await lease.tick()).toBe(true);
    let finish!: (value: boolean) => void;
    const late = new Promise<boolean>(resolve => { finish = resolve; });
    const renewal = vi.spyOn(backing.firestore, "runTransaction").mockReturnValueOnce(late);
    const pending = lease.tick();
    expect(lease.tick()).toBe(pending);
    expect(renewal).toHaveBeenCalledTimes(1);
    nowMs += 120_001;
    expect(lease.isLeader()).toBe(false);
    finish(true);
    expect(await pending).toBe(false);
    await lease.stop();
  });

  it("compares expiry in Firestore time across instances with different clocks", async () => {
    let storeNow = 500;
    const backing = makeFakeFirestore(() => storeNow);
    const first = createAutomationLeaderLease({ now: () => storeNow, getFirestore: () => backing.firestore });
    const ahead = createAutomationLeaderLease({ now: () => storeNow + 9_000_000, getFirestore: () => backing.firestore });
    expect(await first.tick()).toBe(true);
    expect(await ahead.tick()).toBe(false);
    storeNow += 120_001;
    expect(await ahead.tick()).toBe(true);
    await first.stop();
    expect(backing.holder()).toBe(ahead.instanceId);
  });
});

describe("handing back leases at shutdown (audit R2, 2026-12-02)", () => {
  it("waits for a renewal under way, so a stop never leaves the lease held for its TTL", async () => {
    const backing = makeFakeFirestore();
    let letTickFinish!: () => void;
    const held = new Promise<void>(resolve => { letTickFinish = resolve; });
    const slow: LeaseFirestoreClient = {
      collection: backing.firestore.collection,
      runTransaction: async (update) => { await held; return backing.firestore.runTransaction(update); },
    };
    const lease = createAutomationLeaderLease({ instanceId: "instance-a",
      getFirestore: () => slow, isForced: () => false });
    const renewal = lease.tick();
    const stopped = lease.stop();
    // Every caller of stop waits for the same release.
    expect(lease.stop()).toBe(stopped);
    letTickFinish();
    await renewal;
    await stopped;
    expect(backing.holder()).toBeNull();
    // A stopped lease is not taken again by this process.
    expect(await lease.tick()).toBe(false);
    expect(backing.holder()).toBeNull();
  });

  it("hands back every lease this process started, so the next instance can take each at once", async () => {
    const backing = makeFakeFirestore();
    const leases = ["ops-automation-leader", "website-job-window-sweep-leader"].map(leaseName => createAutomationLeaderLease({
      leaseName, instanceId: "old-instance", getFirestore: () => backing.firestore, isForced: () => false }));
    for (const lease of leases) {
      lease.start();
      await vi.waitFor(() => expect(lease.isLeader()).toBe(true));
    }
    await releaseAutomationLeases();
    expect(leases.map(lease => lease.isLeader())).toEqual([false, false]);
    const next = createAutomationLeaderLease({ leaseName: "website-job-window-sweep-leader", instanceId: "new-instance",
      getFirestore: () => backing.firestore, isForced: () => false });
    expect(await next.tick()).toBe(true);
  });

  it("does not wait past its bound for a store that never answers", async () => {
    let calls = 0;
    const silent: LeaseFirestoreClient = {
      collection: () => ({ doc: () => ({}) as FirebaseFirestore.DocumentReference }),
      runTransaction: async <T,>(): Promise<T> => {
        calls++;
        // The first transaction takes the lease; the release never answers.
        if (calls === 1) return true as T;
        return new Promise<T>(() => undefined);
      },
    };
    const lease = createAutomationLeaderLease({ leaseName: "silent", instanceId: "instance-a",
      getFirestore: () => silent, isForced: () => false });
    lease.start();
    await vi.waitFor(() => expect(lease.isLeader()).toBe(true));
    const started = Date.now();
    await releaseAutomationLeases(100);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
