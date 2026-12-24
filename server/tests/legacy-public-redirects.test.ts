// @vitest-environment node
import express from "express";
import fs from "fs/promises";
import http from "http";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { appRoutePatterns, matchAppRoute } from "../../client/src/app/routes";
import { routePatternMatches } from "../../client/src/app/routeMatch";
import { MarketingRedirect } from "../../client/src/pages/MarketingRedirect";
import { registerLegacyPublicRedirects } from "../utils/legacyPublicRedirects";
import { redirectRemovedPublicAssets } from "../utils/removedPublicAssets";
import { serveStatic } from "../vite";

/**
 * Every old public address the server or the client router redirects, and what a direct request gets: status, and the
 * `Location` for a request carrying `?{q}` (`{q}` stands for that query; a row without it drops the query). The last
 * column is where the client router sends a person who reaches the path inside the app ("code": the target is computed).
 * Old addresses may be indexed or sit in sent emails: no row may lose its redirect or turn into a 404.
 */
const LEGACY_ADDRESSES: Array<[path: string, status: 200 | 301, location: string | null, client: string]> = [
  ["/pricing", 301, "/questions?{q}", "/questions"],
  ["/for-site-operators", 301, "/post?{q}", "/post"],
  ["/for-robot-teams", 301, "/contact/robot-team?{q}", "/contact/robot-team"],
  ["/robot-team/eval", 301, "/contact/robot-team?{q}", "/contact/robot-team"],
  ["/vision", 301, "/?{q}", "/"],
  ["/faq", 301, "/questions?{q}", "/questions"],
  ["/proof", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/governance", 301, "/privacy?{q}", "/privacy"],
  ["/capture-visit", 301, "/post?{q}", "/post"],
  ["/site-task", 301, "/post?{q}", "/post"],
  ["/robot-intake", 301, "/contact/robot-team?{q}", "/contact/robot-team"],
  ["/beta/capturer-guide", 301, "/post?{q}", "/post"],
  ["/jobs-we-support", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/how-it-works", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/about", 301, "/questions?{q}#who-we-are", "/questions#who-we-are"],
  ["/internal/opportunity-board", 301, "/?{q}", "/"],
  ["/internal/opportunity-board/:id", 301, "/?{q}", "/"],
  ["/internal/opportunity-board/:id/anonymous", 301, "/?{q}", "/"],
  ["/internal/opportunity-board/:id/package", 301, "/?{q}", "/"],
  ["/internal/opportunity-board/:id/offer", 301, "/?{q}", "/"],
  ["/internal/opportunity-board/:id/offers", 301, "/?{q}", "/"],
  ["/partners/deployment", 301, "/jobs?{q}", "/jobs"],
  ["/partners/technology", 301, "/jobs?{q}", "/jobs"],
  ["/sites", 301, "/jobs?{q}", "/jobs"],
  ["/sites/:slug", 301, "/jobs?{q}", "/jobs"],
  ["/beta/buyer-guide", 301, "/jobs?{q}", "/jobs"],
  ["/requests/:requestId", 301, "/", "/"],
  ["/requests/:requestId/evidence", 301, "/", "/"],
  ["/requests/:requestId/qualification", 301, "/", "/"],
  ["/requests/:requestId/preview", 301, "/", "/"],
  ["/app/history", 301, "/?{q}", "/"],
  ["/app/library", 301, "/jobs?{q}", "/jobs"],
  ["/app/opportunities", 301, "/jobs?{q}", "/jobs"],
  ["/app/opportunities/:opportunityId", 301, "/jobs?{q}", "/jobs"],
  ["/app/evaluations/:evaluationId", 301, "/jobs?{q}", "/jobs"],
  ["/app/runs", 301, "/jobs?{q}", "/jobs"],
  ["/app/runs/new", 301, "/jobs?{q}", "/jobs"],
  ["/app/advanced/runs/new", 301, "/jobs?{q}", "/jobs"],
  ["/app/runs/:runId", 301, "/jobs?{q}", "/jobs"],
  ["/app/runs/:runId/policy-candidate/new", 301, "/jobs?{q}", "/jobs"],
  ["/app/packs", 301, "/jobs?{q}", "/jobs"],
  ["/app/packs/policy-packet", 301, "/jobs?{q}", "/jobs"],
  ["/app/packs/:sourceLaunchId/evaluate", 301, "/jobs?{q}", "/jobs"],
  ["/app/packs/:sourceLaunchId/policy-canary", 301, "/jobs?{q}", "/jobs"],
  ["/app/packs/:siteId", 301, "/jobs?{q}", "/jobs"],
  ["/app/policies", 301, "/jobs?{q}", "/jobs"],
  ["/app/data", 301, "/jobs?{q}", "/jobs"],
  ["/app/entitlements", 301, "/jobs?{q}", "/jobs"],
  ["/ops/spend", 301, "/?{q}", "/"],
  ["/internal/design-system", 301, "/?{q}", "/"],
  ["/app/tasks", 301, "/app?{q}", "/app"],
  ["/app/tasks/new", 301, "/post?{q}", "/post"],
  ["/app/tasks/:taskId", 301, "/app?{q}", "/app"],
  ["/readiness-brief/:briefToken", 301, "/?{q}", "/"],
  ["/refunds", 301, "/terms?{q}", "/terms"],
  ["/partners", 301, "/jobs?{q}", "/jobs"],
  ["/product", 301, "/?{q}", "/"],
  ["/readiness", 301, "/?{q}", "/"],
  ["/readiness-pack", 301, "/?{q}", "/"],
  ["/quality-standard", 301, "/?{q}", "/"],
  ["/for-robot-integrators", 301, "/jobs?{q}", "/jobs"],
  ["/contact", 301, "/post?{q}", "code"],
  ["/world-models", 301, "/jobs?{q}", "/jobs"],
  ["/world-models/:slug", 301, "/jobs?{q}", "/jobs"],
  ["/agents", 301, "/contact/robot-team?persona=robot-team&source=server-redirect&{q}", "/contact/robot-team?persona=robot-team&source=server-redirect"],
  ["/capture", 301, "/post?{q}", "/post"],
  ["/capture-app", 301, "/post?{q}", "/post"],
  ["/capture-app/launch-access", 301, "/post?{q}", "/post"],
  ["/signup/capturer", 301, "/post?{q}", "/post"],
  ["/capture-jobs", 301, "/post?{q}", "/post"],
  ["/capture-network", 301, "/post?{q}", "/post"],
  ["/capturer", 301, "/post?{q}", "/post"],
  ["/capturers", 301, "/post?{q}", "/post"],
  ["/capturer-access", 301, "/post?{q}", "/post"],
  ["/become-a-capturer", 301, "/post?{q}", "/post"],
  ["/for-capturers", 301, "/post?{q}", "/post"],
  ["/earn", 301, "/post?{q}", "/post"],
  ["/sample-deliverables", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/launch-map", 301, "/post?{q}", "/post"],
  ["/updates", 301, "/?{q}", "/"],
  ["/careers", 301, "/contact/robot-team?persona=robot-team&source=server-redirect&{q}", "/contact/robot-team?persona=robot-team&source=server-redirect"],
  ["/help", 301, "/post?{q}", "/post"],
  ["/help/contact", 301, "/post?{q}", "/post"],
  ["/help/category/:categorySlug", 301, "/post?{q}", "/post"],
  ["/help/article/:articleSlug", 301, "/post?{q}", "/post"],
  ["/pilot-exchange", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/pilot-exchange-guide", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/qualified-opportunities", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/qualified-opportunities-guide", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/solutions", 301, "/?{q}", "/"],
  ["/docs", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/exact-site-hosted-review", 301, "/?{q}", "/"],
  ["/sample-evaluation", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/case-studies", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/book-exact-site-review", 301, "/contact/robot-team?persona=robot-team&buyerType=robot_team&interest=task-evaluation-run&path=task-evaluation-run&requestedOutputs=Task%20Evaluation%20Run&source=book-exact-site-review&{q}", "/contact/robot-team?persona=robot-team&buyerType=robot_team&interest=task-evaluation-run&path=task-evaluation-run&requestedOutputs=Task%20Evaluation%20Run&source=book-exact-site-review"],
  ["/policy-shortlist", 301, "/questions?{q}", "/questions"],
  ["/robot-match", 301, "/questions?{q}", "/questions"],
  ["/policy-improvement-run", 301, "/questions?{q}", "/questions"],
  ["/post-training-data-package", 301, "/questions?{q}", "/questions"],
  ["/post-training-policy-improvement-package", 301, "/questions?{q}", "/questions"],
  ["/data-packages", 301, "/questions?{q}", "/questions"],
  ["/blog", 301, "/?{q}", "/"],
  ["/environments", 301, "/?{q}#how-it-works", "/#how-it-works"],
  ["/marketplace", 301, "/jobs?{q}", "/jobs"],
  ["/site-worlds", 301, "/jobs?{q}", "/jobs"],
  ["/site-worlds/:slug", 301, "/jobs?{q}", "/jobs"],
  ["/site-worlds/:slug/start", 301, "/jobs?{q}", "/jobs"],
  ["/site-worlds/:slug/workspace", 301, "/jobs?{q}", "/jobs"],
  ["/capture-app/account", 301, "/post?{q}", "/post"],
  ["/city/:citySlug", 200, null, "code"],
  ["/world-models/:slug/start", 301, "/jobs?{q}", "/jobs"],
  ["/world-models/:slug/workspace", 301, "/jobs?{q}", "/jobs"],
  ["/portal", 200, null, "/sign-in"],
  ["/login", 200, null, "/sign-in"],
  ["/signup/robot-team", 200, null, "/signup/business?buyerType=robot_team&source=signup-route"],
  ["/signup/site-operator", 302, "/post?ref=email-link&source=signup-route&utm_source=test", "/signup/business?buyerType=site_operator&source=signup-route"],
  ["/admin/leads", 200, null, "code"],
  ["/admin/leads/:requestId", 200, null, "code"],
  ["/ops", 200, null, "code"],
  ["/ops/supply", 200, null, "code"],
  ["/ops/evidence", 200, null, "code"],
  ["/ops/handoff", 200, null, "code"],
  ["/dashboard", 200, null, "/app"],
  ["/off-waitlist-signup", 302, "/post?{q}", "/signup/business"],
  ["/join", 302, "/post?{q}", "/signup/business"],
];

const QUERY = "ref=email-link&utm_source=test";
const concrete = (pattern: string) => pattern.replace(/:[A-Za-z]+/g, "example-1");

let root = "";
let server: http.Server;
let baseUrl = "";

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "blueprint-legacy-redirects-"));
  await fs.writeFile(path.join(root, "index.html"), "app shell", "utf8");
  const app = express();
  registerLegacyPublicRedirects(app);
  redirectRemovedPublicAssets(app);
  serveStatic(app, root, { routePatterns: appRoutePatterns() });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no TCP address");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await fs.rm(root, { recursive: true, force: true });
});

describe("legacy public addresses", () => {
  it("lists each address once", () => {
    const paths = LEGACY_ADDRESSES.map(([from]) => from);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it.each(LEGACY_ADDRESSES)("%s answers %s, with and without a trailing slash", async (from, status, location) => {
    for (const suffix of ["", "/"]) {
      const response = await fetch(`${baseUrl}${concrete(from)}${suffix}?${QUERY}`, { redirect: "manual" });
      expect(response.status, `${from}${suffix}`).toBe(status);
      expect(response.headers.get("location"), `${from}${suffix}`).toBe(location?.replace("{q}", QUERY) ?? null);
    }
  });

  it.each(LEGACY_ADDRESSES)("%s stays a client route, so the server never answers it 404", (from) => {
    expect(appRoutePatterns().some((pattern) => routePatternMatches(pattern, concrete(from)))).toBe(true);
  });

  it.each(LEGACY_ADDRESSES.filter(([, , , client]) => client !== "code"))(
    "%s sends a person inside the app where its row says",
    (from, status, location, client) => {
      const route = matchAppRoute(concrete(from));
      const element = (route?.component as (props: object) => { type: unknown; props: { to: string; preserveQuery?: boolean } })({ params: {} });
      expect(element.type).toBe(MarketingRedirect);
      expect(element.props.to).toBe(client);
      const keepsQuery = status !== 301 || Boolean(location?.includes("{q}"));
      expect(element.props.preserveQuery ?? true).toBe(keepsQuery);
    },
  );
});

describe("a sign-up address", () => {
  const answer = async (address: string) => {
    const response = await fetch(`${baseUrl}${address}`, { redirect: "manual" });
    return [response.status, response.headers.get("location")];
  };

  it("sends a site straight to posting, keeping where it came from, and a signed claim to its job", async () => {
    expect(await answer("/signup")).toEqual([302, "/post"]);
    expect(await answer("/signup/business?ref=partner&utm_campaign=x&authoring=development-entry"))
      .toEqual([302, "/post?ref=partner&utm_campaign=x"]);
    expect(await answer(`/signup?returnTo=${encodeURIComponent("/claim/signed.token?auto=1")}`)).toEqual([302, "/claim/signed.token?auto=1"]);
    expect(await answer(`/signup?returnTo=${encodeURIComponent("https://evil.test/")}`)).toEqual([302, "/post"]);
    expect((await fetch(`${baseUrl}/signup`, { redirect: "manual" })).headers.get("cache-control")).toBe("no-store");
  });

  it("never redirects a company's invitation or the robot-team persona", async () => {
    for (const address of ["/signup/business?invitation=abc", "/signup?invitation=", "/signup/business?buyerType=robot_team",
      "/signup?persona=robot-team", "/join?invitation=abc", "/signup/robot-team"]) {
      expect((await answer(address))[0], address).toBe(200);
    }
  });
});
