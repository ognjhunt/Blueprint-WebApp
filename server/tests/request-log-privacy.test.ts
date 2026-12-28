// @vitest-environment node
/**
 * A private link acts as its holder, so no part of one may reach a log, the 5xx alert or a client error record, whatever
 * router answered. These go through the real request middleware and mounted routers: inside one, Express strips the mount
 * prefix from `req.path`.
 */
import express, { Router } from "express";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const logger = vi.hoisted(() => ({ fatal: vi.fn(), error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }));
vi.mock("../logger", async (original) => ({ ...(await original<typeof import("../logger")>()), logger }));

import { redactInvitationUrl, sanitizeTelemetry } from "../../client/src/lib/invitationPrivacy";
import errorsRouter from "../routes/errors";
import healthRouter from "../routes/health";
import { privateWorkLogPath } from "../utils/blueprintWorkLogPrivacy";
import { createCaptureUploadToken } from "../utils/captureUploadToken";
import { createApplicationStatusToken, createOwnerDecisionToken } from "../utils/companyApplicationLinks";
import { createUnsubscribeToken } from "../utils/email-suppression";
import { createJobOutcomeToken } from "../utils/jobOutcomeToken";
import { createServerErrorRateMonitor } from "../utils/opsProcessAlerts";
import { createPosterJobsToken } from "../utils/posterJobsToken";
import { createAccountInvitationToken, createAccountSignInToken, createRequestReviewToken,
  createSiteClaimToken } from "../utils/request-review-auth";
import { trackRequests } from "../utils/requestTracking";
import { createSiteVisitToken } from "../utils/siteVisitToken";

const record = "a".repeat(64);
/** One of every link the server signs, and the address it is opened at. */
const links: Record<string, { token: string; url: (token: string) => string }> = {
  capture: { token: createCaptureUploadToken({ requestId: "req-1", sceneId: "site-req-1", captureId: "walkthrough-req-1" }),
    url: t => `/api/site-task-brief/${t}/status` },
  posterJobs: { token: createPosterJobsToken(`e1-${record}`), url: t => `/api/your-jobs/${t}` },
  siteClaim: { token: createSiteClaimToken("req-1"), url: t => `/api/site-claim/${t}` },
  requestReview: { token: createRequestReviewToken("req-1"), url: t => `/api/job-facts/${t}` },
  siteVisit: { token: createSiteVisitToken({ requestId: "req-1", companyId: "co-1", by: "site", answer: "yes", rev: 1 }),
    url: t => `/api/site-visit/${t}` },
  jobOutcome: { token: createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "met" }),
    url: t => `/api/job-outcomes/${t}` },
  ownerDecision: { token: createOwnerDecisionToken({ recordId: record, decision: "approved", revision: "b".repeat(32) }),
    url: t => `/api/company-application/decide/${t}` },
  applicationStatus: { token: createApplicationStatusToken(record), url: t => `/api/company-application/status/${t}` },
  invitation: { token: createAccountInvitationToken({ email: "a@example.com", workspaceType: "robot_team", sourceId: record,
    revision: "1" }), url: t => `/api/account-invitations?invitation=${t}` },
  signIn: { token: createAccountSignInToken({ email: "a@example.com", sourceId: record, revision: "1" }),
    url: t => `/api/company-sign-in?link=${t}` },
  unsubscribe: { token: createUnsubscribeToken({ email: "a@example.com" }), url: t => `/api/growth/email/unsubscribe?token=${t}` },
};
/** Every piece of a token long enough to be worth anything. */
const parts = (token: string) => token.split(".").filter(part => part.length >= 16);
function expectNoToken(text: string, token: string) {
  for (const part of parts(token)) {
    expect(text).not.toContain(part);
    expect(text).not.toContain(part.slice(0, 24));
  }
}

const alerts: string[] = [];
let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(trackRequests({
    monitor: createServerErrorRateMonitor({ threshold: 1, minRatio: 0, alert: async (_key, message) => { alerts.push(message); } }),
  }));
  const router = Router();
  router.use((req, res) => { res.status(Number(req.query.answer ?? 503)).json({}); });
  for (const mount of ["/api/site-task-brief", "/api/your-jobs", "/api/site-claim", "/api/job-facts", "/api/site-visit",
    "/api/job-outcomes", "/api/company-application", "/api/account-invitations", "/api/company-sign-in", "/api/growth/email",
    "/api/public/live-jobs", "/api/unlisted", "/api/measurement", "/api/measurement-other",
    "/api/link-activity"]) app.use(mount, router);
  app.use("/api/errors", errorsRouter);
  app.use(healthRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => { alerts.length = 0; for (const fn of Object.values(logger)) fn.mockReset(); });

const logged = () => JSON.stringify(Object.values(logger).flatMap(fn => fn.mock.calls));
const requestLines = () => [...logger.info.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls]
  .filter(([fields]) => fields?.statusCode !== undefined).map(([fields]) => fields);
const settle = () => new Promise(resolve => setTimeout(resolve, 20));
async function ask(url: string, init?: RequestInit) {
  const response = await fetch(`${base}${url}`, init);
  await response.arrayBuffer();
  await settle();
  return response.status;
}
describe("a request answered by a mounted router", () => {
  it("reaches the 5xx alert and the log with its full address and the link taken out", async () => {
    await ask(links.capture.url(links.capture.token));
    expect(alerts[0]).toContain("- Latest: /api/site-task-brief/[link]/status");
    expectNoToken(alerts[0], links.capture.token);
    expect(requestLines()).toEqual([expect.objectContaining({ path: "/api/site-task-brief/[link]/status", statusCode: 503 })]);
    expectNoToken(logged(), links.capture.token);
  });

  it("keeps every kind of signed link out of the alert and the log", async () => {
    for (const [name, link] of Object.entries(links)) {
      alerts.length = 0; logger.error.mockReset();
      await ask(link.url(link.token));
      expect(alerts.length, name).toBe(1);
      expect(requestLines().length, name).toBeGreaterThan(0);
      expectNoToken(alerts.join("\n") + logged(), link.token);
    }
  });

  it("keeps a link out even from an address nobody listed, in the path or in the query", async () => {
    for (const [name, link] of Object.entries(links)) {
      alerts.length = 0; for (const fn of Object.values(logger)) fn.mockReset();
      if (name === "unsubscribe") continue; // Sealed bytes with no shape of their own; only ever a query, never logged.
      await ask(`/api/unlisted/${link.token}/next?q=${link.token}`);
      expectNoToken(alerts.join("\n") + logged(), link.token);
      expect(logged(), name).toContain("/api/unlisted/[link]/next");
    }
  });

  it("writes exactly one line for a 200, a 404 and a 503, and no query", async () => {
    for (const code of [200, 404, 503]) {
      logger.info.mockReset(); logger.warn.mockReset(); logger.error.mockReset();
      await ask(`/api/public/live-jobs?answer=${code}&place=12+Elm+Street&email=a%40example.com`);
      expect(requestLines()).toEqual([expect.objectContaining({ path: "/api/public/live-jobs", statusCode: code })]);
      expect(logged()).not.toMatch(/Elm|example\.com/);
    }
  });

  it("counts a mounted 503 as an error, whatever case the address is in", async () => {
    const errors = async () => (await (await fetch(`${base}/health/status`)).json()).metrics.errorCount;
    const before = await errors();
    await ask("/API/Public/Live-Jobs");
    expect(requestLines()).toHaveLength(1);
    expect(await errors()).toBe(before + 1);
  });

  it("names neither the sender's address nor their browser", async () => {
    await ask("/api/public/live-jobs?answer=200", { headers: { "user-agent": "A Person's Browser/1.0",
      "x-forwarded-for": "198.51.100.7, 172.70.1.1", "cf-connecting-ip": "198.51.100.7" } });
    expect(requestLines()).toHaveLength(1);
    expect(requestLines()[0]).not.toHaveProperty("ip");
    expect(logged()).not.toMatch(/A Person|198\.51|172\.70|127\.0\.0\.1/);
  });

  it("writes no line for a visit measurement or a private link's step, and still alerts on its errors", async () => {
    for (const url of ["/api/measurement", "/API/Measurement/?answer=204", "/api/link-activity?answer=204"]) await ask(url, { method: "POST" });
    expect(requestLines()).toEqual([]);
    expect(alerts[0]).toContain("- Latest: /api/measurement");
    await ask("/api/measurement-other?answer=200");
    expect(requestLines()).toHaveLength(1);
  });

  it("leaves health checks out of the alert", async () => {
    await ask("/health/nothing?answer=503");
    expect(alerts).toEqual([]);
  });
});

describe("an error a browser reports", () => {
  it("is logged without any link, address or email it carried, whichever field held it", async () => {
    for (const [name, link] of Object.entries(links)) {
      for (const fn of Object.values(logger)) fn.mockReset();
      if (name === "unsubscribe") continue; // As above: a bare sealed value has no shape, and no page is opened with it.
      const page = `https://fullshift.com/partners/application/${link.token}`;
      const said = `Failed to load ${link.url(link.token)} for person@example.com (${link.token})`;
      expect(await ask("/api/errors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        name: "Error", message: said, stack: `Error\n at ${page}\n at ${link.url(link.token)}`, componentStack: said,
        url: page, timestamp: "2026-12-21T00:00:00Z", userAgent: "test", level: "error",
        user: { id: "u1", email: "person@example.com" }, tags: { at: page }, extra: { note: said },
        breadcrumbs: [{ category: "nav", message: said, data: { to: page } }],
      }) }), name).toBe(202);
      expectNoToken(logged(), link.token);
      expect(logged()).not.toContain("person@example.com");
    }
  });

  it("redacts the application and visit addresses in both cleaners, in any letter case", () => {
    for (const prefix of ["/api/company-application/status/", "/api/company-application/decide/", "/api/site-visit/",
      "/API/Company-Application/Decide/", "/partners/application/"]) {
      expect(privateWorkLogPath(`${prefix}private-token`)).toBe(`${prefix.toLowerCase()}[link]`);
      expect(redactInvitationUrl(`${prefix}private-token`)).toBe(`${prefix}[redacted]`);
    }
    expect(sanitizeTelemetry({ url: "/partners/application/private-token" }).url).toBe("/partners/application/[redacted]");
  });

  it("leaves ids, digests and file names readable", () => {
    for (const url of ["/api/admin/jobs/job-1700000000000-abcdefgh", "/api/admin/evidence/sha256-" + "c".repeat(64),
      "/api/company-media/jobs/req-1/video.mp4", "/api/self/walkthrough-3f2b8c1e-9a4d-4e2b-8f6a-1c2d3e4f5a6b.mov",
      "/assets/index-DkJ3h2Lm.js", "/api/public/job-pages/j-" + "d".repeat(32)]) {
      expect(privateWorkLogPath(url)).toBe(url);
      expect(redactInvitationUrl(url)).toBe(url);
    }
  });
});

it("cleans a very long report without stalling the server", () => {
  const started = Date.now();
  for (const filler of ["a", "a.", "a@", "eyJ", "/claim/"]) sanitizeTelemetry({ message: `x ${filler.repeat(100_000)}` });
  expect(Date.now() - started).toBeLessThan(3000);
});

describe("the list of addresses that carry a link", () => {
  const PRIVATE_PARAM = /^(token|.*Token|link|secret|key|code)$/;
  const covered = (address: string) => {
    const url = address.replace(/:(\w+)(\([^)]*\))?\??/g, (_all, name) => PRIVATE_PARAM.test(name) ? "PLAINLINKVALUE" : "x1");
    expect(privateWorkLogPath(url), address).not.toContain("PLAINLINKVALUE");
    expect(redactInvitationUrl(url), address).not.toContain("PLAINLINKVALUE");
  };

  it("covers every route the server registers with a link in its path", async () => {
    const { registerRoutes } = await import("../routes");
    const found: string[] = [];
    const walk = (prefix: string, stack: any[]) => {
      for (const layer of stack) {
        if (layer.route) found.push(...[layer.route.path].flat().map((p: string) => prefix + (p === "/" ? "" : p)));
        else if (layer.handle?.stack) {
          // Express keeps a nested mount only as a pattern: turn it back into its path.
          let key = 0;
          const at = layer.regexp.fast_slash ? "" : layer.regexp.source.replace(/^\^|\\\/\?\(\?=\\\/\|\$\)$/g, "")
            .replace(/\(\?:\(\[\^\\\/\]\+\?\)\)/g, () => `:${layer.keys[key++].name}`).replace(/\\\//g, "/");
          expect(at, "a nested mount this test cannot read").toMatch(/^[\w\-/:]*$/);
          walk(prefix + at, layer.handle.stack);
        }
      }
    };
    const register = (at: unknown, ...handlers: any[]) => {
      const mount = typeof at === "string" ? at : "";
      for (const handler of [at, ...handlers].flat()) {
        if (typeof (handler as any)?.stack !== "undefined") walk(mount, (handler as any).stack);
      }
      if (mount) found.push(mount);
    };
    registerRoutes({ use: register, get: register, post: register, put: register, patch: register, delete: register,
      all: register } as never);
    const linked = found.filter(route => route.split("/").some(part => part.startsWith(":") && PRIVATE_PARAM.test(part.slice(1))));
    expect(linked.length).toBeGreaterThan(30);
    linked.forEach(covered);
  });

  it("covers every page the app serves with a link in its path", () => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../../client/src/app/routes.tsx"), "utf8");
    const pages = [...source.matchAll(/path: "([^"]*:token[^"]*)"/g)].map(match => match[1]);
    expect(pages).toContain("/partners/application/:token");
    pages.forEach(covered);
  });
});
