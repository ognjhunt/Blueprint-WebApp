import express, { type Request, Response } from "express";
import fs from "fs";
import path from "path";
import { createServer } from "http";
import { apiRateLimiters, createRateLimiter } from "./utils/globalRateLimitPolicy";

import { registerRoutes } from "./routes";
import { measurementRequestGuard } from "./routes/measurement";
import { startOutboxPump } from "./utils/captureOutbox";
import { startTaskUpdateRecovery } from "./utils/taskUpdates";
import { setupVite, serveStatic } from "./vite";
import { redirectRemovedPublicAssets } from "./utils/removedPublicAssets";
import { registerLegacyPublicRedirects } from "./utils/legacyPublicRedirects";
import { refuseUpgrades } from "./utils/websocketUpgrades";
import { createRequestBodyDeadline } from "./utils/requestBodyDeadline";
import { logger, logSecurityEvent } from "./logger";
import { describeInviteeAllowlist } from "./utils/inviteeAllowlist";
import { trackRequests } from "./utils/requestTracking";
import { appErrorHandler } from "./utils/appErrorHandler";
import { validateEnv } from "./config/env";
import {
  describeClientIpResolution,
  pinClientIp,
  resolveClientIpConfig,
  trustProxySetting,
} from "./utils/clientIp";
import {
  buildSitemapXml,
  getPublicAssetDir,
  getPublicAssetPath,
} from "./utils/public-artifacts";
import { publicJobPagesRouter } from "./routes/public-job-pages";
import { buildContentSecurityPolicy } from "./utils/contentSecurityPolicy";
import { serveMetaPixelFrame } from "./utils/metaPixelFrame";
import { META_FRAME_PATH } from "../client/src/lib/metaMeasurement";
import { permissionsPolicyForPath } from "./utils/permissionsPolicy";
import { describeSiteVideoEvidenceConfig } from "./utils/siteVideoEvidenceConfig";
import { firebaseAuthProxy } from "./utils/firebaseAuthProxy";
import { captureOwnerRawBody } from "./utils/captureOwnerRawBody";
import { websitePreparationRawBody } from "./routes/internal-website-preparation";
import { createServerErrorRateMonitor, installProcessErrorHandlers } from "./utils/opsProcessAlerts";
import { startBetaOpsMonitor } from "./utils/betaOpsMonitor";
import { startPublicJobIndexRefresh } from "./utils/publicJobPages";
import { exitOnShutdownSignal, shutdownProcess } from "./utils/gracefulShutdown";
import { resolveAllowedOrigins } from "./utils/corsOrigins";
import { intakeDailyLimitSetting } from "./utils/betaAbuseCaps";

// Before anything else can fail: a stray rejection or uncaught exception is
// logged at fatal and alerted (rate-limited) instead of vanishing.
installProcessErrorHandlers({ processName: "web" });

const env = validateEnv();

// Footage review switched on with nothing to run it holds every upload.
const siteVideoEvidenceConfig = describeSiteVideoEvidenceConfig();
if (!siteVideoEvidenceConfig.ready) {
  logger.warn(
    { event: "site_video_evidence_unkeyed" },
    siteVideoEvidenceConfig.detail,
  );
}

// Invited beta: an unset list means anyone can start a paid job; a broken one refuses every job.
const inviteeAllowlistState = describeInviteeAllowlist();
if (process.env.NODE_ENV === "production" && inviteeAllowlistState !== "set") {
  logger.warn(
    { event: `invitee_allowlist_${inviteeAllowlistState}` },
    inviteeAllowlistState === "unset"
      ? "BLUEPRINT_INVITEE_ALLOWLIST is not set: any email can start a job."
      : "BLUEPRINT_INVITEE_ALLOWLIST is malformed: every new job is refused until it is fixed.",
  );
}

// The intake's kill switch is its only daily setting (owner, 2026-12-02): 0 closes intake; any other value caps nothing.
const intakeDailyLimit = intakeDailyLimitSetting();
if (intakeDailyLimit.state === "ignored") {
  logger.warn(
    { event: "intake_daily_limit_ignored", value: intakeDailyLimit.value },
    "BLUEPRINT_INTAKE_DAILY_LIMIT is ignored: there is no daily cap on new jobs. Only 0 is read, and it closes intake for everyone.",
  );
} else if (intakeDailyLimit.state === "closed") {
  logger.warn({ event: "intake_closed" }, "BLUEPRINT_INTAKE_DAILY_LIMIT is 0: intake is closed, every new job is refused.");
}

const app = express();
const isProduction = process.env.NODE_ENV === "production";

/**
 * Render terminates TLS at its own proxy, behind Cloudflare, so every request
 * arrives from loopback with the addresses it came through in
 * `X-Forwarded-For`. Without proxy trust, `req.ip` is `127.0.0.1` for
 * everybody, which collapses every per-IP rate limit into a single shared
 * bucket. Trusting the whole chain (`true`) is the opposite failure:
 * `X-Forwarded-For` is client-supplied, so anyone could present whatever
 * address gets them a fresh quota.
 *
 * The hop count lives in server/utils/clientIp.ts (BLUEPRINT_TRUST_PROXY_HOPS,
 * default 1 in production; the visitor is then read from CF-Connecting-IP) so
 * it can be corrected from evidence without a code change; DEPLOYMENT.md says
 * how to confirm it against a real request. pinClientIp then makes `req.ip` the
 * resolved address for every limiter and route that reads it.
 */
const clientIpConfig = resolveClientIpConfig();
if (clientIpConfig.invalidHopsValue) {
  logger.warn(
    { event: "trust_proxy_hops_invalid", value: clientIpConfig.invalidHopsValue, using: clientIpConfig.trustProxyHops },
    "BLUEPRINT_TRUST_PROXY_HOPS is not an integer from 0 to 5; using the default",
  );
}
app.set("trust proxy", trustProxySetting(clientIpConfig));
app.use(pinClientIp(clientIpConfig));
let clientIpSampleLogged = false;
app.use((req, _res, next) => {
  // One line per process from the first proxied visitor request (not a
  // platform health probe): enough to check the hop count against reality
  // without logging every forwarded chain.
  if (
    !clientIpSampleLogged &&
    !/^\/api\/measurement\/?$/i.test(req.path) &&
    typeof req.headers["x-forwarded-for"] === "string" &&
    !req.path.startsWith("/health")
  ) {
    clientIpSampleLogged = true;
    logger.info(describeClientIpResolution(req, clientIpConfig), "client IP resolution sample");
  }
  next();
});
const disableOpsAutomationScheduler =
  process.env.BLUEPRINT_DISABLE_OPS_AUTOMATION_SCHEDULER === "1" ||
  process.env.VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH === "1";

const noIndexPathPatterns = [
  /^\/admin(?:\/|$)/,
  /^\/dashboard(?:\/|$)/,
  /^\/onboarding(?:\/|$)/,
  /^\/settings(?:\/|$)/,
  /^\/requests(?:\/|$)/,
  /^\/portal(?:\/|$)/,
  /^\/sign-in(?:\/|$)/,
  /^\/login(?:\/|$)/,
  /^\/forgot-password(?:\/|$)/,
  /^\/signup(?:\/|$)/,
  /^\/off-waitlist-signup(?:\/|$)/,
  /^\/capture-app\/?$/,
  /^\/world-models\/[^/]+\/(?:start|workspace)(?:\/|$)/,
  // Private links and signed-in surfaces: a site's claim and capture links,
  // shared result pages, the workspace, and ops/internal tooling.
  /^\/claim(?:\/|$)/,
  /^\/capture-upload(?:\/|$)/,
  /^\/your-jobs(?:\/|$)/,
  /^\/partners\/application(?:\/|$)/,
  /^\/readiness-brief(?:\/|$)/,
  /^\/app(?:\/|$)/,
  /^\/ops(?:\/|$)/,
  /^\/internal(?:\/|$)/,
  /^\/beta\/capturer-guide(?:\/|$)/,
];

function shouldNoIndexPath(pathname: string) {
  return noIndexPathPatterns.some((pattern) => pattern.test(pathname));
}

function captureRawBody(req: Request & { rawBody?: string }, _res: Response, buf: Buffer) {
  if (buf.length > 0) {
    req.rawBody = buf.toString("utf8");
  }
}

const authLimiter = createRateLimiter({
  windowMs: Number(process.env.RATE_LIMIT_AUTH_WINDOW_MS ?? 15 * 60 * 1000),
  limit: Number(process.env.RATE_LIMIT_AUTH_MAX ?? 20),
  prefix: "rl:auth:",
});

// The public job pages and their sitemap are unauthenticated and read one cached index; the limit is per address.
const publicJobPagesLimiter = createRateLimiter({
  windowMs: Number(process.env.RATE_LIMIT_PUBLIC_JOBS_WINDOW_MS ?? 15 * 60 * 1000),
  limit: Number(process.env.RATE_LIMIT_PUBLIC_JOBS_MAX ?? 300),
  prefix: "rl:public-jobs:",
});

// Configure middleware
// Firebase redirects must return to a helper on this same origin. Register
// before body parsing and app CSP so the upstream helper stays byte-for-byte.
// Node's server-wide requestTimeout is off (see createServer below); this keeps 300 s everywhere but the video upload.
app.use(createRequestBodyDeadline());
app.use("/__/auth", firebaseAuthProxy);
const cspDirectives = buildContentSecurityPolicy({
  isProduction,
  recaptchaEnterprise: Boolean(process.env.VITE_FIREBASE_APPCHECK_SITE_KEY?.trim()),
});

app.use((req, res, next) => {
  res.setHeader("Content-Security-Policy", cspDirectives);
  res.setHeader("X-Content-Type-Options", "nosniff");
  const privateReferrer = /^\/(?:post|contact\/site-operator)\/?$/i.test(req.path) || Object.hasOwn(req.query, "fbclid");
  res.setHeader("Referrer-Policy", privateReferrer ? "no-referrer" : "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", permissionsPolicyForPath(req.path));
  if (isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (shouldNoIndexPath(req.path)) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
  }
  next();
});

app.get(META_FRAME_PATH, serveMetaPixelFrame);

// Configure CORS - restrict in production. Without ALLOWED_ORIGINS the
// production default is the two public hostnames only; localhost origins are
// a development default and never reach a production allowlist.
const allowedOrigins = resolveAllowedOrigins(env.ALLOWED_ORIGINS, process.env.NODE_ENV);

app.use((req, res, next) => {
  const origin = req.headers.origin;

  // In production, validate origin against whitelist
  if (process.env.NODE_ENV === "production" && origin) {
    if (allowedOrigins.includes(origin)) {
      res.header("Access-Control-Allow-Origin", origin);
    }
    // Don't set header if origin not in whitelist
  } else {
    // Development: allow all origins
    res.header("Access-Control-Allow-Origin", origin || "*");
  }

  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Trace-ID, X-CSRF-Token, X-Blueprint-Pipeline-Timestamp, X-Blueprint-Pipeline-Nonce, X-Blueprint-Pipeline-Signature",
  );
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
  res.header("Access-Control-Allow-Credentials", "true");

  // Handle preflight requests
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }

  next();
});

// No API answer is stored by a browser or the CDN unless its route says so: an edge that caches by file extension would
// otherwise keep an error for a while. A route's own Cache-Control replaces this one.
app.use(["/api", "/v1"], (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

// Apply the baseline limiter to API-style routes without throttling public page loads.
const apiLimiters = apiRateLimiters();
app.use("/api", apiLimiters);
app.use("/v1", apiLimiters);

// Stricter limiters for sensitive routes
app.use("/api/auth", authLimiter);

// Bodies are read only now: after the security headers, CORS and the limits, so a refused address costs no parsing.
const defaultBodyLimit = env.API_BODY_LIMIT || "1mb";
// Bound even chunked measurement bodies and avoid retaining a second, raw copy.
app.post("/api/measurement", ...measurementRequestGuard);
app.use(captureOwnerRawBody);
app.use(websitePreparationRawBody);
const defaultJsonBody = express.json({ limit: defaultBodyLimit, verify: captureRawBody });
app.use((req, res, next) => {
  const admitted = req as Request & { captureOwnerBodyAdmitted?: boolean; websitePreparationBodyAdmitted?: boolean };
  if (admitted.captureOwnerBodyAdmitted || admitted.websitePreparationBodyAdmitted) return next();
  return defaultJsonBody(req, res, next);
});
app.use(express.urlencoded({ extended: false, limit: defaultBodyLimit }));

// Sliding-window 5xx rate alert (Slack, rate-limited). Health probes are
// excluded: a 503 from /health/ready is readiness, reported separately.
const serverErrorRateMonitor = createServerErrorRateMonitor();

// Request tracking middleware
app.use(trackRequests({ monitor: serverErrorRateMonitor }));

(async () => {
  registerRoutes(app);
  const server = createServer(app);
  // Body time limits are per route in `createRequestBodyDeadline`; headersTimeout still applies here.
  server.requestTimeout = 0;
  // Every WebSocket upgrade is refused, except the Vite dev server's HMR socket in development (`websocketUpgrades.ts`).
  let viteHmr = false;
  server.on("upgrade", refuseUpgrades({ viteHmr: () => viteHmr }));

  const publicDir = getPublicAssetDir(isProduction);
  const robotsPath = getPublicAssetPath(isProduction, "robots.txt");
  const sitemapPath = getPublicAssetPath(isProduction, "sitemap.xml");
  const llmsPath = getPublicAssetPath(isProduction, "llms.txt");
  const llmsFullPath = getPublicAssetPath(isProduction, "llms-full.txt");
  if (!fs.existsSync(robotsPath)) {
    const message =
      `robots.txt is missing from ${publicDir}. Ensure client/public/robots.txt is deployed verbatim.`;
    if (isProduction) {
      throw new Error(message);
    }
    logger.warn({ path: robotsPath }, message);
  }

  app.get("/robots.txt", (_req, res) => {
    if (fs.existsSync(robotsPath)) {
      return res.sendFile(robotsPath);
    }

    return res.status(500).type("text/plain").send("robots.txt is missing.");
  });

  // The public job pages, /jobs.json and the sitemap with every open job (owner, 2026-12-08), each limited per address.
  app.use(publicJobPagesRouter({ limiter: publicJobPagesLimiter }));

  app.get("/sitemap.xml", (_req, res) => {
    if (fs.existsSync(sitemapPath)) {
      return res.sendFile(sitemapPath);
    }

    if (!isProduction) {
      return res.type("application/xml").send(buildSitemapXml());
    }

    return res.sendStatus(404);
  });

  // Serve llms.txt files for AI crawlers
  app.get("/llms.txt", (_req, res) => {
    if (fs.existsSync(llmsPath)) {
      return res.type("text/plain").sendFile(llmsPath);
    }
    return res.sendStatus(404);
  });

  app.get("/llms-full.txt", (_req, res) => {
    if (fs.existsSync(llmsFullPath)) {
      return res.type("text/plain").sendFile(llmsFullPath);
    }
    return res.sendStatus(404);
  });

  registerLegacyPublicRedirects(app);
  redirectRemovedPublicAssets(app);

  // Browser CI exercises the built client without Vite dependency-discovery
  // reloads resetting in-progress forms. API routes retain the test environment.
  const staticBrowserTest = process.env.BLUEPRINT_E2E === "1" && process.env.BLUEPRINT_E2E_STATIC === "1";
  if (app.get("env") === "development" && !staticBrowserTest) {
    viteHmr = true;
    await setupVite(app, server);
  } else {
    serveStatic(
      app,
      staticBrowserTest && process.env.BLUEPRINT_E2E_STATIC_DIR
        ? path.resolve(process.env.BLUEPRINT_E2E_STATIC_DIR)
        : undefined,
    );
  }

  // Last: an error handler only sees what was registered before it.
  app.use(appErrorHandler);

  const PORT = env.PORT;
  // Customer email is delivered from this process; local QA that disables
  // the background loops sends nothing.
  const stopTaskUpdates = startTaskUpdateRecovery();
  const stopOutboxPump = !disableOpsAutomationScheduler
    ? startOutboxPump()
    : () => undefined;
  // The beta safety net (intake ops-notice retries/escalation, terminal outbox
  // failure alerts, readiness re-check) runs here by default: in the deployed
  // topology no other process runs the ops scheduler.
  const stopBetaOpsMonitor = !disableOpsAutomationScheduler
    ? startBetaOpsMonitor()
    : () => undefined;
  // So a visitor to a shared job page never waits for the index to be built.
  const stopPublicJobIndex = !disableOpsAutomationScheduler
    ? startPublicJobIndexRefresh()
    : () => undefined;
  server.on("close", () => {
    void stopOutboxPump();
    void stopTaskUpdates();
    stopBetaOpsMonitor();
    stopPublicJobIndex();
  });
  // A deploy replaces this instance with SIGTERM: new connections and passes stop at once, what is running finishes
  // within the grace, the ops lease is handed back for the new instance, then the process exits (`gracefulShutdown.ts`).
  exitOnShutdownSignal("web", () => shutdownProcess({ processName: "web", server, stops: [stopOutboxPump, stopTaskUpdates, stopBetaOpsMonitor, stopPublicJobIndex] }));
  server.listen(PORT, "0.0.0.0", () => {
    logger.info({ port: PORT }, "Server listening");
  });
})();
