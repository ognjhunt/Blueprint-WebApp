import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { logger } from "../logger";
import { getHostedSessionLiveStoreStatus } from "../utils/hosted-session-live-store";
import { buildLaunchReadinessWithWorkerFacts } from "../utils/launch-readiness";
import { isLocalLaunchSmokeProfile } from "../utils/launch-readiness";
import { maybeAlertOnLaunchReadinessTransition } from "../utils/ops-alerts";
import { probeTaskEvaluationLaunchStore } from "../utils/taskEvaluationLaunchStore";
import { adminRoleDocFallbackStatus } from "../utils/access-control";
import { readWorkerHeartbeat, type WorkerHeartbeatReading } from "../utils/workerHeartbeat";
import { readOutboxStall, type OutboxStallReading } from "../utils/captureOutboxHealth";
import { createRateLimitRedisStore } from "../utils/rate-limit-redis";

const router = Router();

/**
 * HEALTH_STATUS_TOKEN is accepted only in the `x-health-status-token` header:
 * a query-string token lands in access logs, browser history and Referer.
 * Compared in constant time over SHA-256 digests (equal length by
 * construction, so length does not leak either).
 */
export function hasHealthStatusToken(req: Request): boolean {
  const configured = (process.env.HEALTH_STATUS_TOKEN || "").trim();
  if (!configured) return false;
  const provided = String(req.header("x-health-status-token") || "").trim();
  if (!provided) return false;
  const digest = (value: string) => crypto.createHash("sha256").update(value, "utf8").digest();
  return crypto.timingSafeEqual(digest(provided), digest(configured));
}

// Track server start time for uptime calculation
const startTime = Date.now();

// Track basic metrics
let requestCount = 0;
let errorCount = 0;

export function incrementRequestCount() {
  requestCount++;
}

export function incrementErrorCount() {
  errorCount++;
}

/**
 * Basic health check endpoint
 * Returns 200 if server is running
 */
router.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
});

/**
 * Liveness probe for Kubernetes/container orchestration
 * Returns 200 if server process is alive
 */
router.get("/health/live", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "alive",
    timestamp: new Date().toISOString(),
  });
});

/**
 * Background worker liveness, from the heartbeat it writes every minute.
 * 200 while fresh, 503 when stale, missing or unreadable, so the external
 * uptime probe (scripts/ops/uptime-probe.mjs) fails when the worker stops.
 * Cached briefly so probing it costs at most a few Firestore reads a minute.
 */
let workerHeartbeatCache: { atMs: number; reading: WorkerHeartbeatReading } | null = null;
const WORKER_HEARTBEAT_CACHE_MS = 30_000;

router.get("/health/worker", async (_req: Request, res: Response) => {
  const nowMs = Date.now();
  if (!workerHeartbeatCache || nowMs - workerHeartbeatCache.atMs > WORKER_HEARTBEAT_CACHE_MS) {
    workerHeartbeatCache = { atMs: nowMs, reading: await readWorkerHeartbeat() };
  }
  const { reading } = workerHeartbeatCache;
  res.status(reading.status === "fresh" ? 200 : 503).json({
    status: reading.status,
    age_seconds: reading.ageMs === null ? null : Math.round(reading.ageMs / 1000),
    stale_after_seconds: Math.round(reading.staleAfterMs / 1000),
    timestamp: new Date(nowMs).toISOString(),
  });
});

/**
 * Whether customer email is moving, from the outbox itself rather than from
 * this process's own alerting. 200 while the oldest undelivered email is
 * younger than the stall threshold; 503 when it is older, or when the outbox
 * cannot be read. The payload is one age and one threshold: no recipient,
 * request or count leaves the outbox. The external uptime probe
 * (scripts/ops/uptime-probe.mjs) fails on a 503 body from here. One read is
 * shared for a minute, so probing costs a few small Firestore queries a minute
 * at most.
 */
let outboxStallCache: { atMs: number; reading: Promise<OutboxStallReading> } | null = null;
const OUTBOX_STALL_CACHE_MS = 60_000;

router.get("/health/outbox", async (_req: Request, res: Response) => {
  const nowMs = Date.now();
  if (!outboxStallCache || nowMs - outboxStallCache.atMs > OUTBOX_STALL_CACHE_MS) {
    outboxStallCache = { atMs: nowMs, reading: readOutboxStall() };
  }
  const reading = await outboxStallCache.reading;
  res.status(reading.status === "moving" ? 200 : 503).json({
    status: reading.status,
    oldest_undelivered_age_seconds: reading.oldestUndeliveredAgeMs === null ? null : Math.round(reading.oldestUndeliveredAgeMs / 1000),
    stalled_after_seconds: Math.round(reading.stalledAfterMs / 1000),
    timestamp: new Date(nowMs).toISOString(),
  });
});

/**
 * Readiness probe for Kubernetes/container orchestration
 * Returns 200 if server is ready to accept traffic
 * Could include checks for database, cache, etc.
 */
/**
 * The readiness check reads Firestore and the worker's heartbeat on every call, and anyone may call it. Thirty a
 * minute from one address is far more than the deploy gate, the smoke test, a rollback or a monitor asks (audit,
 * 2026-12-02); the global API limit skips /health.
 */
const readinessLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false,
  store: createRateLimitRedisStore("rl:health-ready:"),
  handler: (_req, res) => { res.status(429).json({ status: "rate_limited", timestamp: new Date().toISOString() }); } });

router.get("/health/ready", readinessLimiter, async (req: Request, res: Response) => {
  try {
    // With what the worker reported: it sends a site's withdrawal and may hold other settings than this process.
    const baseReadiness = await buildLaunchReadinessWithWorkerFacts();
    const launchStore = isLocalLaunchSmokeProfile()
      ? { ready: true, code: "local_smoke", checked_at_iso: new Date().toISOString() }
      : await probeTaskEvaluationLaunchStore();
    const launchStoreCheck = {
      required: !isLocalLaunchSmokeProfile(),
      ready: launchStore.ready,
      detail: launchStore.ready
        ? "Task Evaluation launch Firestore is reachable."
        : `Task Evaluation launch Firestore probe failed (${launchStore.code}).`,
    };
    const readiness = {
      ...baseReadiness,
      status: baseReadiness.status === "ready" && launchStore.ready
        ? ("ready" as const)
        : ("not_ready" as const),
      checks: {
        ...baseReadiness.checks,
        taskEvaluationLaunchStore: launchStore.ready,
      },
      blockers: launchStoreCheck.required && !launchStoreCheck.ready
        ? [...baseReadiness.blockers, `taskEvaluationLaunchStore: ${launchStoreCheck.detail}`]
        : baseReadiness.blockers,
      dependencies: {
        ...baseReadiness.dependencies,
        taskEvaluationLaunchStore: launchStore,
        launchChecks: {
          ...baseReadiness.dependencies.launchChecks,
          taskEvaluationLaunchStore: launchStoreCheck,
        },
      },
    };
    await maybeAlertOnLaunchReadinessTransition(readiness);
    const statusCode = readiness.status === "ready" ? 200 : 503;

    // The full readiness snapshot names providers, models, automation lanes,
    // env-var guidance, and integration topology — recon material on an
    // unauthenticated endpoint. In production it requires the same
    // HEALTH_STATUS_TOKEN gate as /health/status internals; the public payload
    // stays a minimal ready/not_ready verdict plus a blocker count so
    // monitoring can alert without exposing configuration structure.
    const includeDiagnostics =
      process.env.NODE_ENV !== "production" || hasHealthStatusToken(req);

    if (!includeDiagnostics) {
      return res.status(statusCode).json({
        status: readiness.status,
        blocker_count: readiness.blockers.length,
        timestamp: new Date().toISOString(),
      });
    }

    res.status(statusCode).json({
      status: readiness.status,
      checks: readiness.checks,
      blockers: readiness.blockers,
      warnings: readiness.warnings,
      dependencies: readiness.dependencies,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error({ error }, "Readiness check failed");
    res.status(503).json({
      status: "error",
      message: "Readiness check failed",
      timestamp: new Date().toISOString(),
    });
  }
});

/**
 * Detailed status endpoint (for monitoring dashboards)
 * Returns server metrics and version info
 */
router.get("/health/status", (req: Request, res: Response) => {
  const uptime = Date.now() - startTime;

  // Process internals (memory, live-session debug state) are useful for
  // dashboards but are recon material on an unauthenticated endpoint. In
  // production they require HEALTH_STATUS_TOKEN; the public payload keeps the
  // uptime + error-rate fields monitoring already depends on.
  const includeInternals =
    process.env.NODE_ENV !== "production" || hasHealthStatusToken(req);

  const basePayload = {
    status: "healthy",
    version: process.env.npm_package_version || "1.0.0",
    environment: process.env.NODE_ENV || "development",
    uptime: {
      ms: uptime,
      human: formatUptime(uptime),
    },
    metrics: {
      requestCount,
      errorCount,
      errorRate: requestCount > 0 ? (errorCount / requestCount * 100).toFixed(2) + "%" : "0%",
    },
    timestamp: new Date().toISOString(),
  };

  if (!includeInternals) {
    return res.status(200).json(basePayload);
  }

  const memoryUsage = process.memoryUsage();
  const liveSessionStore = getHostedSessionLiveStoreStatus();

  return res.status(200).json({
    ...basePayload,
    memory: {
      heapUsed: formatBytes(memoryUsage.heapUsed),
      heapTotal: formatBytes(memoryUsage.heapTotal),
      external: formatBytes(memoryUsage.external),
      rss: formatBytes(memoryUsage.rss),
    },
    debug: {
      liveSessionStore,
      // Counts only: whether any authorisation still rests on a legacy
      // users-doc role (see docs/runbooks/beta-monitoring.md, Access control).
      adminRoleDocFallback: adminRoleDocFallbackStatus(),
    },
  });
});

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let unitIndex = 0;
  let size = bytes;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  return `${size.toFixed(2)} ${units[unitIndex]}`;
}

/**
 * Format uptime to human-readable string
 */
function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    return `${days}d ${hours % 24}h ${minutes % 60}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  }
  return `${seconds}s`;
}

export default router;
