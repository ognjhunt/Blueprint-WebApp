/**
 * One structured line per API request, the 5xx count behind the rate alert, and the slow-request warning.
 */
import type { NextFunction, Request, Response } from "express";
import { attachRequestMeta, generateTraceId, logger } from "../logger";
import { incrementErrorCount, incrementRequestCount } from "../routes/health";
import { loggedRequestPath } from "./blueprintWorkLogPrivacy";
import { clientIp, type ClientIpConfig } from "./clientIp";
import type { createServerErrorRateMonitor } from "./opsProcessAlerts";

export function trackRequests(options: {
  monitor: Pick<ReturnType<typeof createServerErrorRateMonitor>, "record">;
  clientIpConfig: ClientIpConfig;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const startTime = process.hrtime.bigint();
    // Read once, before routing: a mounted router that answers leaves `req.path` without its prefix.
    const path = loggedRequestPath(req.originalUrl || req.url);
    const lowered = path.toLowerCase();

    // Generate or use existing trace ID
    const traceId = (req.headers["x-trace-id"] as string) || generateTraceId();
    res.locals.requestId = traceId;
    res.locals.traceId = traceId;

    // Set trace ID in response header for client debugging
    res.setHeader("X-Trace-ID", traceId);

    // Track request count for metrics
    incrementRequestCount();

    res.on("finish", () => {
      if (!lowered.startsWith("/health")) {
        options.monitor.record(res.statusCode, path);
      }
      // A visit measurement leaves no access line: one would hold the visitor's address and browser.
      if (/^\/api\/measurement\/?$/.test(lowered)) return;
      // Skip logging for non-API routes and health checks
      if (!lowered.startsWith("/api") && !lowered.startsWith("/health")) {
        return;
      }

      // Skip verbose health check logging
      if (lowered.startsWith("/health") && res.statusCode === 200) {
        return;
      }

      const endTime = process.hrtime.bigint();
      const durationMs = Number(endTime - startTime) / 1_000_000;

      const logLevel = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";

      if (res.statusCode >= 500) {
        incrementErrorCount();
      }

      logger[logLevel](
        attachRequestMeta({
          traceId,
          requestId: traceId,
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs: Number.isFinite(durationMs) ? Math.round(durationMs) : undefined,
          contentLength: req.headers["content-length"],
          userAgent: req.headers["user-agent"],
          ip: clientIp(req, options.clientIpConfig),
        }),
        `${req.method} ${path} ${res.statusCode} - ${durationMs.toFixed(2)}ms`,
      );

      // Log slow requests
      if (durationMs > 5000) {
        logger.warn(
          { traceId, path, durationMs },
          `Slow request detected: ${path} took ${durationMs.toFixed(2)}ms`
        );
      }
    });

    next();
  };
}
