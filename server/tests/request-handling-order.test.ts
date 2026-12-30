// @vitest-environment node
/**
 * The real middleware order of `server/index.ts`: a request over the address's limit is refused before its body is read,
 * and every route that reads a body still gets it, byte for byte.
 */
import { createHmac } from "node:crypto";
import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server } from "node:http";
import { createServer as createSocketServer, type AddressInfo } from "node:net";
import type { Express, Request } from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { buildPipelineSyncSignature } from "../utils/pipelineSyncSecurity";
import { buildTaskEvaluationLaunchSubmissionSignature, TASK_EVALUATION_LAUNCH_RUNNER_CLIENT_ID } from "../utils/taskEvaluationLaunchSubmissionAuth";

const seams = vi.hoisted(() => ({ app: undefined as unknown, parsed: 0 }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
  logSecurityEvent: vi.fn(), attachRequestMeta: (meta: unknown) => meta, generateTraceId: () => "trace" }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, authAdmin: null, storageAdmin: null, default: null }));
vi.mock("../routes", async () => {
  const { registerRetiredCapturerRoutes } = await import("../utils/retiredCapturerRoutes");
  const { resendWebhookHandler } = await import("../routes/resend-webhook");
  const { verifyPipelineSyncRequest } = await import("../utils/pipelineSyncSecurity");
  const { verifyTaskEvaluationLaunchSubmissionRequest } = await import("../utils/taskEvaluationLaunchSubmissionAuth");
  const { default: multer } = await import("multer");
  return { registerRoutes: (app: Express) => {
    seams.app = app;
    registerRetiredCapturerRoutes(app);
    // The three real signature checks, at the paths `server/routes.ts` gives them.
    app.post("/api/growth/webhooks/resend", resendWebhookHandler);
    app.post("/api/internal/pipeline/signed", (req, res) => res.sendStatus(verifyPipelineSyncRequest(req).status));
    app.post("/api/internal/task-evaluation-launch-submissions", (req, res) =>
      res.sendStatus(verifyTaskEvaluationLaunchSubmissionRequest(req).status));
    // A whole video, read by multer from the request as the upload routes do.
    app.post("/api/self-capture/uploads/:token", multer({ storage: multer.memoryStorage() }).single("video"),
      (req, res) => res.json({ video: req.file?.buffer.toString("utf8") }));
    app.post(/^\/(?:api|v1)\/.*/, (req, res) => {
      const seen = req as Request & { rawBody?: string; captureOwnerBodyAdmitted?: boolean; websitePreparationBodyAdmitted?: boolean };
      res.json({ rawBody: seen.rawBody ?? null, body: req.body ?? null, owner: seen.captureOwnerBodyAdmitted ?? false,
        preparation: seen.websitePreparationBodyAdmitted ?? false });
    });
  } };
});
// The proxy reads the request stream itself; a body parser ahead of it would leave it nothing.
vi.mock("../utils/firebaseAuthProxy", () => ({ firebaseAuthProxy: (req: Request, res: import("express").Response) => {
  const chunks: Buffer[] = [];
  req.on("data", chunk => chunks.push(chunk));
  req.on("end", () => res.json({ raw: Buffer.concat(chunks).toString("utf8"), parsed: req.body ?? null }));
} }));
vi.mock("../utils/requestBodyDeadline", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/requestBodyDeadline")>();
  return { ...actual, createRequestBodyDeadline: () => actual.createRequestBodyDeadline({ defaultMs: 500, uploadMs: 3_000 }) };
});
vi.mock("../vite", async importOriginal => ({ ...await importOriginal<typeof import("../vite")>(),
  setupVite: async () => undefined, serveStatic: () => undefined }));
vi.mock("../utils/captureOutbox", () => ({ startOutboxPump: () => async () => undefined }));
vi.mock("../utils/taskUpdates", () => ({ startTaskUpdateRecovery: () => async () => undefined }));
vi.mock("../utils/betaOpsMonitor", () => ({ startBetaOpsMonitor: () => () => undefined }));
vi.mock("../utils/gracefulShutdown", () => ({ exitOnShutdownSignal: vi.fn(), shutdownProcess: vi.fn(), trackBackgroundWork: <T>(work: T) => work }));
vi.mock("../utils/opsProcessAlerts", () => ({ installProcessErrorHandlers: vi.fn(), createServerErrorRateMonitor: () => ({ record: vi.fn() }) }));
vi.mock("../routes/public-job-pages", () => ({ publicJobPagesRouter: () => (_req: unknown, _res: unknown, next: () => void) => next() }));

const freePort = () => new Promise<number>(resolve => {
  const probe = createSocketServer();
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address() as AddressInfo; probe.close(() => resolve(port)); });
});

let server: Server;
let base = "";
beforeAll(async () => {
  vi.stubEnv("PORT", String(await freePort()));
  vi.stubEnv("RATE_LIMIT_MAX", "12");
  vi.stubEnv("BLUEPRINT_TRUST_PROXY_HOPS", "1");
  vi.stubEnv("ALLOWED_ORIGINS", "https://fullshift.us");
  vi.stubEnv("PIPELINE_SYNC_TOKEN", SECRET);
  vi.stubEnv("BLUEPRINT_TASK_EVALUATION_LAUNCH_SUBMIT_SECRET", SECRET);
  vi.stubEnv("RESEND_WEBHOOK_SECRET", `whsec_${WEBHOOK_KEY}`);
  await import("../index");
  await vi.waitFor(() => expect(seams.app).toBeTruthy(), { timeout: 30_000 });
  await new Promise(resolve => setTimeout(resolve, 100));
  server = createServer(seams.app as Express);
  server.requestTimeout = 0;
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(async () => { server?.closeAllConnections(); await new Promise<void>(resolve => server ? server.close(() => resolve()) : resolve()); vi.unstubAllEnvs(); });

let address = 0;
/** Each call comes from its own address unless one is named, so the tests do not spend each other's limit. */
async function post(path: string, body: string, headers: Record<string, string> = {}, from = `10.0.0.${address += 1}`) {
  const response = await fetch(`${base}${path}`, { method: "POST", body,
    headers: { "content-type": "application/json", "x-forwarded-for": from, ...headers } });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text.startsWith("{") ? JSON.parse(text) : text };
}

describe("links on the former website", () => {
  // Set the HTTP Host independently from the local socket. Do not follow redirects.
  function visit(host: string, path: string, method = "GET", forwarded = host) {
    return new Promise<{ status?: number; headers: IncomingHttpHeaders; body: string }>((resolve, reject) => {
      const req = httpRequest(base, { method, path, headers: { host, "x-forwarded-host": forwarded } }, res => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", chunk => { body += chunk; });
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end();
    });
  }

  it.each([
    ["tryblueprint.io", "/", "GET"],
    ["www.tryblueprint.io", "/jobs?utm_source=meta&fs_example=pick&ref=one&ref=two", "HEAD"],
    ["TRYBLUEPRINT.IO:443", "/capture-upload/test%2Fonly?next=%2Fjobs%3Fx%3D1&name=a+b", "GET"],
    ["tryblueprint.io", "//outside.example/path?next=https%3A%2F%2Foutside.example", "GET"],
    ["tryblueprint.io", "/sitemap.xml", "GET"],
    ["tryblueprint.io", "/questions", "GET"],
    ["blueprint-webapp.onrender.com", "/", "GET"],
    ["blueprint-webapp.onrender.com", "/questions?ref=first&ref=second", "HEAD"],
  ])("permanently moves %s%s, preserving the entire target", async (host, path, method) => {
    const { status, headers, body } = await visit(host, path, method, "outside.example");
    expect(status).toBe(301);
    expect(headers.location).toBe("https://fullshift.us" + path);
    expect(headers["cache-control"]).toBe("private, no-store");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(body).toBe("");
  });

  it.each(["fullshift.us", "www.fullshift.us", "tryblueprint.io.example", "blueprint-webapp-pr-9.onrender.com",
    "blueprint-webapp.onrender.com.example", "localhost"])(
    "does not redirect %s based on a forwarded hostname", async host => {
      expect((await visit(host, "/", "GET", "tryblueprint.io")).headers.location).toBeUndefined();
    });

  it.each(["/__/auth/handler", "/__/auth/iframe", "/api/csrf", "/v1/jobs", "/health", "/health/ready", "/version.json",
    "/.well-known/acme-challenge/example", "/assets/app.js", "/jobs.json?state=TX"])(
    "keeps same-host requests for %s", async path => {
      for (const host of ["tryblueprint.io", "blueprint-webapp.onrender.com"]) {
        const { status, headers } = await visit(host, path);
        expect(headers.location).toBeUndefined();
        if (path.startsWith("/__/auth/")) expect(status).toBe(200);
      }
    });

  it.each(["OPTIONS", "POST", "PUT", "PATCH", "DELETE"])("never forwards a %s body to another host", async method => {
    expect((await visit("tryblueprint.io", "/post", method)).headers.location).toBeUndefined();
    expect((await visit("blueprint-webapp.onrender.com", "/post", method)).headers.location).toBeUndefined();
  });
});

// Spacing, key order and an escape that a re-serialised body would not keep.
const SIGNED = '{ "b": 1,  "a": "caf\\u00e9 é" }';
const SECRET = "a-shared-secret-of-thirty-two-characters";
const WEBHOOK_KEY = Buffer.from("resend-webhook-test-key").toString("base64");

describe("a route that verifies a signature", () => {
  it.each(["/api/anything", "/api/internal/pipeline/anything", "/v1/anything"])(
    "%s gets the body byte for byte", async path => {
      const { status, body } = await post(path, SIGNED);
      expect(status).toBe(200);
      const sign = (value: string) => createHmac("sha256", "k").update(value).digest("hex");
      expect(sign(body.rawBody)).toBe(sign(SIGNED));
      expect(body.body).toEqual({ b: 1, a: "café é" });
    });

  // One byte of difference (a space) is a different body: a parser that re-serialised it would fail the first of each pair.
  const altered = SIGNED.replace(",  ", ", ");

  it("passes the Pipeline's own check, and only for the bytes that were signed", async () => {
    const timestamp = new Date().toISOString();
    const headers = { "x-blueprint-pipeline-timestamp": timestamp,
      "x-blueprint-pipeline-signature": `sha256=${buildPipelineSyncSignature({ secret: SECRET, timestamp, body: SIGNED })}` };
    expect((await post("/api/internal/pipeline/signed", SIGNED, headers)).status).toBe(200);
    expect((await post("/api/internal/pipeline/signed", altered, headers)).status).toBe(401);
  });

  it("passes a launch submission's own check, and only for the bytes that were signed", async () => {
    const timestamp = new Date().toISOString(), nonce = "nonce-0123456789abcdef", clientId = TASK_EVALUATION_LAUNCH_RUNNER_CLIENT_ID;
    const headers = { "x-blueprint-launch-timestamp": timestamp, "x-blueprint-launch-client-id": clientId, "x-blueprint-launch-nonce": nonce,
      "x-blueprint-launch-signature": buildTaskEvaluationLaunchSubmissionSignature({ secret: SECRET, timestamp, clientId, nonce, body: SIGNED }) };
    expect((await post("/api/internal/task-evaluation-launch-submissions", SIGNED, headers)).status).toBe(200);
    expect((await post("/api/internal/task-evaluation-launch-submissions", altered, headers)).status).toBe(401);
  });

  it("passes Resend's own check, and only for the bytes that were signed", async () => {
    const event = '{ "type": "email.delivered",  "data": { "to": ["a@example.test"] } }';
    const id = "msg_1", timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", Buffer.from(WEBHOOK_KEY, "base64")).update(`${id}.${timestamp}.${event}`).digest("base64");
    const headers = { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` };
    expect((await post("/api/growth/webhooks/resend", event, headers)).status).toBe(202);
    expect((await post("/api/growth/webhooks/resend", event.replace(",  ", ", "), headers)).status).toBe(401);
  });

  it("keeps the capture-owner and website-preparation parsers ahead of the general one", async () => {
    const owner = JSON.stringify({ request_id: "r1", scene_id: "site-r1", completion_marker_generation: "1", remaining_timeout_ms: 5 });
    const captured = await post("/api/internal/pipeline/creator-captures/c1/capture-owner", owner);
    expect(captured.body).toMatchObject({ rawBody: owner, owner: true, preparation: false });
    const prepared = await post("/api/internal/pipeline/creator-captures/c1/preparation-status", SIGNED);
    expect(prepared.body).toMatchObject({ rawBody: SIGNED, preparation: true });
    expect((await post("/api/internal/pipeline/creator-captures/c1/capture-owner", "{", {})).body).toEqual({ code: "capture_owner_body_invalid" });
  });

  it("reads a form post, and leaves a measurement with no raw copy", async () => {
    const form = await post("/api/form", "a=1&b=two", { "content-type": "application/x-www-form-urlencoded" });
    expect(form.body.body).toEqual({ a: "1", b: "two" });
    const measured = await post("/api/measurement", '{"v":1}');
    expect(measured.body).toMatchObject({ body: { v: 1 }, rawBody: null });
  });
});

describe("the order around the body", () => {
  it("hands the auth proxy the unread stream", async () => {
    const { body } = await post("/__/auth/handler", SIGNED);
    expect(body).toEqual({ raw: SIGNED, parsed: null });
  });

  it("still ends a body that trickles past the deadline", async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${base}/api/slow`, { method: "POST", headers: { "content-type": "application/json",
        "content-length": "100", "x-forwarded-for": "10.9.9.9" } }, res => { resolve(res.statusCode!); req.destroy(); });
      req.on("error", reject);
      req.write("{");
    });
    expect(status).toBe(408);
  });

  it("hands a whole video to its own reader unparsed, and gives it longer than other bodies", async () => {
    const file = `--x\r\nContent-Disposition: form-data; name="video"; filename="a.mp4"\r\nContent-Type: video/mp4\r\n\r\nframes\r\n--x--\r\n`;
    const answer = await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const req = httpRequest(`${base}/api/self-capture/uploads/token`, { method: "POST", headers: { "content-type": "multipart/form-data; boundary=x",
        "content-length": String(file.length), "x-forwarded-for": "10.9.9.8" } }, res => {
        let text = "";
        res.on("data", chunk => { text += chunk; });
        res.on("end", () => resolve({ status: res.statusCode!, text }));
      });
      req.on("error", reject);
      req.write(file.slice(0, 40));
      // Past the 500 ms every other body gets here.
      setTimeout(() => req.end(file.slice(40)), 900);
    });
    expect(answer).toEqual({ status: 200, text: JSON.stringify({ video: "frames" }) });
  });

  it("refuses an address over its limit without reading the body, with the CORS and security headers", async () => {
    const from = "10.1.1.1";
    for (let i = 0; i < 12; i += 1) expect((await post("/api/x", "{}", {}, from)).status).toBe(200);
    // Not JSON: a parser that ran first would answer 400 (and have read it all).
    const refused = await post("/api/x", `{"a":"${"x".repeat(900_000)}`, { origin: "https://fullshift.us" }, from);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("x-content-type-options")).toBe("nosniff");
    expect(refused.headers.get("content-security-policy")).toContain("default-src");
    expect(refused.headers.get("access-control-allow-origin")).toBeTruthy();
  });

  it("says an API answer with no cache header of its own is never stored, errors included", async () => {
    for (const path of ["/api/anything", "/v1/anything"]) expect((await post(path, "{}")).headers.get("cache-control")).toBe("private, no-store");
    expect((await post("/api/anything", "{")).headers.get("cache-control")).toBe("private, no-store");
    expect((await post("/api/self-capture/uploads/anything/bundle", "{}")).headers.get("cache-control")).toBe("private, no-store");
    // Pages and files outside the API keep what they set themselves.
    expect((await post("/__/auth/handler", "x")).headers.get("cache-control")).toBeNull();
  });

  it("has no larger parser for the retired app bundle route", async () => {
    const { status } = await post("/api/self-capture/uploads/anything/bundle", JSON.stringify({ a: "x".repeat(2 * 1024 * 1024) }));
    expect(status).toBe(413);
    expect((await post("/api/self-capture/uploads/anything/bundle", "{}")).status).toBe(410);
  });
});
