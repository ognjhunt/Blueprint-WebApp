import rateLimit from "express-rate-limit";

import { clientIpRateLimitKey } from "./clientIp";
import { createRateLimitRedisStore } from "./rate-limit-redis";

/**
 * Routes that carry their own credential (the site's signed link, a signed media ticket, the Pipeline's signature) and
 * are asked for in bulk: a film goes up a part every four seconds, a video player reads many ranges, and the Pipeline
 * calls from one address. Paths are below the `/api` mount.
 */
const SIGNED_BULK_ROUTES = [/^\/self-capture\/uploads\/[^/]+\/parts(?:\/|$)/i, /^\/company-media\//i, /^\/internal\//i];

export function isSignedBulkRoute(pathname: string) {
  return SIGNED_BULK_ROUTES.some((route) => route.test(pathname));
}

export function createRateLimiter({
  windowMs,
  limit,
  prefix,
  skip = () => false,
}: {
  windowMs: number;
  limit: number;
  prefix: string;
  /** Takes the path below the mount. */
  skip?: (path: string) => boolean;
}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    store: createRateLimitRedisStore(prefix),
    keyGenerator: clientIpRateLimitKey,
    skip: (req) => req.method === "OPTIONS" || skip(req.path),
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
    createRateLimiter({ windowMs, limit, prefix: "rl:global:", skip: isSignedBulkRoute }),
    createRateLimiter({ windowMs, limit: limit * 10, prefix: "rl:signed:", skip: (path) => !isSignedBulkRoute(path) }),
  ];
}
