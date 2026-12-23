import { randomUUID } from "crypto";

import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { sendRateLimitedOpsAlert } from "./opsProcessAlerts";

/** All scheduler instances arbitrate each named lease in the same Firestore transaction. */
const LEASE_NAME = "ops-automation-leader";
const LEASE_COLLECTION = "opsAutomationLeases";
const DEFAULT_LEASE_TTL_MS = 120_000;
const QUOTA_COOLDOWN_MS = 5 * 60_000;

function isQuotaError(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 8 || code === "RESOURCE_EXHAUSTED" || code === "resource-exhausted" || code === 429;
}

export type LeaseFirestoreClient = {
  collection: (name: string) => {
    doc: (id: string) => FirebaseFirestore.DocumentReference;
  };
  runTransaction: <T>(
    updateFunction: (tx: FirebaseFirestore.Transaction) => Promise<T>,
  ) => Promise<T>;
};

export type AutomationLeaderLeaseOptions = {
  leaseName?: string;
  instanceId?: string;
  ttlMs?: number;
  now?: () => number;
  getFirestore?: () => LeaseFirestoreClient | null;
  isForced?: () => boolean;
};

export type AutomationLeaderLease = {
  instanceId: string;
  isLeader: () => boolean;
  tick: () => Promise<boolean>;
  start: () => void;
  stop: () => Promise<void>;
};

/** Every lease this process has started and not yet stopped. */
const startedLeases = new Set<AutomationLeaderLease>();

function envForcedLeader() {
  return ["1", "true", "yes"].includes(
    String(process.env.BLUEPRINT_OPS_AUTOMATION_FORCE_LEADER || "")
      .trim()
      .toLowerCase(),
  );
}

function defaultFirestoreClient(): LeaseFirestoreClient | null {
  // Some test harnesses mock dbAdmin without transaction support; a lease
  // backend that cannot run transactions is treated as absent.
  if (!dbAdmin || typeof dbAdmin.runTransaction !== "function") {
    return null;
  }
  return dbAdmin as unknown as LeaseFirestoreClient;
}

export function createAutomationLeaderLease(
  options: AutomationLeaderLeaseOptions = {},
): AutomationLeaderLease {
  const leaseName = options.leaseName || LEASE_NAME;
  const instanceId = options.instanceId || randomUUID();
  const ttlMs = Math.max(5_000, options.ttlMs ?? DEFAULT_LEASE_TTL_MS);
  // A wall-clock adjustment must never extend the lifetime of a local grant.
  const now = options.now ?? (() => performance.now());
  const getFirestore = options.getFirestore || defaultFirestoreClient;
  const isForced = () => process.env.NODE_ENV !== "production" && (options.isForced || envForcedLeader)();

  let validUntil = 0;
  let heldIn: LeaseFirestoreClient | null = null;
  let retryAt = 0;
  let failure: "quota" | "unavailable" | null = null;
  let stopped = false;
  let intervalId: NodeJS.Timeout | null = null;
  // The renewal under way, which a stop waits for: one that lands after the release would hold the lease for a TTL.
  let ticking: Promise<boolean> | null = null;
  let stopping: Promise<void> | null = null;

  const acquireOrRenew = async (): Promise<boolean> => {
    if (isForced()) return true;
    const startedAt = now();
    if (startedAt < retryAt) return false;
    try {
      const firestore = getFirestore();
      if (!firestore) throw new Error("lease_store_unavailable");
      const ref = firestore.collection(LEASE_COLLECTION).doc(leaseName);
      const acquired = await firestore.runTransaction(async (tx) => {
        const snapshot = await tx.get(ref);
        // Compare and write in the store's clock, including across hosts with different local clocks.
        const readAt = snapshot.readTime.toMillis();
        const data = snapshot.data();
        if (data?.holder_id && data.holder_id !== instanceId) {
          const expiry = data.expires_at_ms;
          if (!Number.isFinite(expiry)) throw new Error("invalid_lease_expiry");
          if (expiry > readAt) return false;
        }
        tx.set(ref, {
          lease: leaseName,
          holder_id: instanceId,
          expires_at_ms: readAt + ttlMs,
          updated_at_iso: new Date(readAt).toISOString(),
        }, { merge: true });
        return true;
      });
      if (failure) {
        logger.info({ event: "automation_lease_store_recovered", lease: leaseName }, "Scheduler can read its Firestore lease again");
        failure = null;
      }
      heldIn = acquired ? firestore : null;
      // Starting the clock before the transaction gives a conservative deadline even after a delayed reply.
      validUntil = acquired ? startedAt + ttlMs : 0;
      return !stopped && now() < validUntil;
    } catch (error) {
      validUntil = 0;
      const reason = isQuotaError(error) ? "quota" : "unavailable";
      if (reason === "quota") retryAt = now() + QUOTA_COOLDOWN_MS;
      if (reason !== failure) {
        logger.error({ event: "automation_lease_store_failure", lease: leaseName, reason,
          retryAfterMs: reason === "quota" ? QUOTA_COOLDOWN_MS : Math.floor(ttlMs / 2) },
          "Scheduler paused because it could not confirm its Firestore lease");
        failure = reason;
      }
      if (process.env.NODE_ENV === "production") {
        void sendRateLimitedOpsAlert("automation_lease_store_failure",
          `Fullshift scheduler cannot confirm its Firestore lease (${reason}). Check worker loop heartbeats and Firestore usage.`);
      }
      return false;
    }
  };

  const tick = (): Promise<boolean> => {
    if (stopped) return Promise.resolve(false);
    ticking ??= acquireOrRenew().finally(() => { ticking = null; });
    return ticking;
  };

  const release = async () => {
    validUntil = 0;
    const firestore = heldIn;
    heldIn = null;
    if (!firestore || now() < retryAt) return; // An unconfirmed release still expires in the store.
    try {
      const ref = firestore.collection(LEASE_COLLECTION).doc(leaseName);
      await firestore.runTransaction(async (tx) => {
        const snapshot = await tx.get(ref);
        if (snapshot.data()?.holder_id !== instanceId) return;
        tx.set(ref, {
          holder_id: null,
          expires_at_ms: 0,
          updated_at_iso: snapshot.readTime.toDate().toISOString(),
        }, { merge: true });
      });
    } catch {
      logger.warn({ event: "automation_lease_release_failed", lease: leaseName },
        "Scheduler could not release its Firestore lease before expiration");
    }
  };

  const lease: AutomationLeaderLease = {
    instanceId,
    isLeader: () => !stopped && (isForced() || now() < validUntil),
    tick,
    start: () => {
      if (stopped || intervalId) {
        return;
      }
      startedLeases.add(lease);
      void tick();
      intervalId = setInterval(() => {
        void tick();
      }, Math.max(1_000, Math.floor(ttlMs / 2)));
      intervalId.unref?.();
    },
    // Every caller of stop waits for the same release.
    stop: () => {
      stopping ??= (async () => {
        stopped = true;
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
        await ticking?.catch(() => undefined);
        await release();
        startedLeases.delete(lease);
      })();
      return stopping;
    },
  };
  return lease;
}

/**
 * Hands back every lease this process holds, for a shutdown (`gracefulShutdown.ts`): the next instance then takes each
 * on its next try (half the TTL) instead of waiting out the TTL. Waits at most
 * `withinMs`; a release that does not finish in time leaves that lease to expire as before.
 */
export async function releaseAutomationLeases(withinMs = 3_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.allSettled([...startedLeases].map(lease => lease.stop())),
    new Promise<void>(resolve => { timer = setTimeout(resolve, withinMs); timer.unref?.(); }),
  ]);
  clearTimeout(timer);
}

let sharedLease: AutomationLeaderLease | null = null;

export function getOpsAutomationLeaderLease(): AutomationLeaderLease {
  if (!sharedLease) {
    sharedLease = createAutomationLeaderLease();
  }
  return sharedLease;
}

export function __resetOpsAutomationLeaderLeaseForTests() {
  sharedLease = null;
}
