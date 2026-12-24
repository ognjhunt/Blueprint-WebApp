import rateLimit from "express-rate-limit";

import { clientIpRateLimitKey } from "./clientIp";
import { createRateLimitRedisStore } from "./rate-limit-redis";

/**
 * Routes that carry their own credential (the site's signed link, a signed media ticket, the Pipeline's signature, a
 * Fleet token) and are asked for in bulk: a film goes up a part every four seconds, a video player reads many ranges, the
 * Pipeline calls from one address, and Fleet pages and stations call on a timer. Fleet's pairing routes take a short code,
 * so they stay on the ordinary limit. Paths are below the `/api` mount.
 */
const SIGNED_BULK_ROUTES = [/^\/self-capture\/uploads\/[^/]+\/parts(?:\/|$)/i, /^\/company-media\//i, /^\/internal\//i, /^\/fleet\/(?:stations|live|shifts|submit|watch)\/?$/i];

export function isSignedBulkRoute(pathname: string) {
  return SIGNED_BULK_ROUTES.some((route) => route.test(pathname));
}

/** A visit measurement has a limit of its own (`routes/measurement.ts`), so counting visits never spends the site's. */
const isMeasurement = (path: string, method: string) => method === "POST" && /^\/measurement\/?$/i.test(path);

/** A browser's error report has a small limit of its own, so a page stuck on an error never spends the site's. */
const isErrorReport = (path: string, method: string) => method === "POST" && /^\/errors\/?$/i.test(path);

export function createRateLimiter({
  windowMs,
  limit,
  prefix,
  skip = () => false,
}: {
  windowMs: number;
  limit: number;
  prefix: string;
  /** Takes the path below the mount, and the method. */
  skip?: (path: string, method: string) => boolean;
}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    store: createRateLimitRedisStore(prefix),
    keyGenerator: clientIpRateLimitKey,
    skip: (req) => req.method === "OPTIONS" || skip(req.path, req.method),
    handler: (_req, res) => {
      res.status(429).json({ error: "Too many tries in a short time. Please wait a few minutes and try again." });
    },
  });
}

/**
 * The baseline limits mounted on `/api` and `/v1`, per address. The signed bulk routes spend a budget of their own, ten
 * times the size, so they neither run out in the middle of a recording nor use up what the rest of the site shares.
 */
export function apiRateLimiters() {
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000);
  const limit = Number(process.env.RATE_LIMIT_MAX ?? 300);
  return [
    createRateLimiter({ windowMs, limit, prefix: "rl:global:",
      skip: (path, method) => isSignedBulkRoute(path) || isMeasurement(path, method) || isErrorReport(path, method) }),
    createRateLimiter({ windowMs, limit: limit * 10, prefix: "rl:signed:", skip: (path) => !isSignedBulkRoute(path) }),
    createRateLimiter({ windowMs: 60_000, limit: 30, prefix: "rl:errors:", skip: (path, method) => !isErrorReport(path, method) }),
  ];
}
