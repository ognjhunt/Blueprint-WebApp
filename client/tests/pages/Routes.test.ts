import { appRoutes, matchAppRoute, preloadMatchedRoute, warmsCsrfWhenIdle } from "@/app/routes";
import { minimalMarketingRedirects, queryDroppingRedirects } from "@/data/minimalPublicSite";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Stand-ins for the signed-in pages, so preloading them below loads no page code.
vi.mock("@/pages/workspace/Overview", () => ({ default: () => null }));
vi.mock("@/pages/workspace/Settings", () => ({ default: () => null }));
vi.mock("@/pages/PilotOfferSettings", () => ({ default: () => null }));

describe("Route registration", () => {
  it("registers one destination per path and preserves protected results workflows", () => {
    const paths = appRoutes.map((route) => route.path).filter(Boolean);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of Object.keys(minimalMarketingRedirects)) expect(matchAppRoute(path)?.layout).toBe("public");
    expect(matchAppRoute("/app")?.layout).toBe("protected");
    expect(matchAppRoute("/app/results/example")?.shell).toBe("bare");
  });

  it("keeps buyer app routes protected", () => {
    const routesPath = path.resolve(process.cwd(), "client/src/app/routes.tsx");
    const source = fs.readFileSync(routesPath, "utf-8");

    for (const route of [
      "/app",
    ]) {
      expect(source).toContain(`path: "${route}", layout: "protected"`);
      expect(source).not.toContain(`path: "${route}", layout: "public"`);
    }
  });

  it("keeps ops aliases protected and off the mock-data console", () => {
    const routesPath = path.resolve(process.cwd(), "client/src/app/routes.tsx");
    const source = fs.readFileSync(routesPath, "utf-8");

    for (const route of [
      "/ops",
      "/ops/supply",
      "/ops/evidence",
      "/ops/handoff",
    ]) {
      expect(source).toContain(`path: "${route}", layout: "protected"`);
      expect(source).not.toContain(`path: "${route}", layout: "public"`);
    }
    expect(source).not.toContain('../pages/ops/');
    expect(source).not.toContain("OpsQueue");
    expect(source).not.toContain("OpsSpendControls");
  });

  // Post a job and Find jobs are separate pages, each its own chunk: neither downloads the other's code.
  it("draws the site's form and the companies' board with different pages", () => {
    const form = matchAppRoute("/post")?.component;
    expect(matchAppRoute("/contact/site-operator")?.component).toBe(form);
    expect(matchAppRoute("/contact/robot-team")?.component).not.toBe(form);
  });

  it("drops the query only on the retired buyer review links, which carried an access token", () => {
    expect([...queryDroppingRedirects].sort()).toEqual([
      "/requests/:requestId",
      "/requests/:requestId/evidence",
      "/requests/:requestId/preview",
      "/requests/:requestId/qualification",
    ]);
    for (const path of queryDroppingRedirects) expect(minimalMarketingRedirects[path], path).toBe("/");
  });
});

// main.tsx reads the CSRF token when idle after load where `warmsCsrfWhenIdle` says so. `/api/csrf` sets a cookie, so a
// public page a visitor only views reads none; the site's job page is where the site presses on its job.
describe("CSRF warm-up pages", () => {
  const concrete = (pattern: string) => pattern.replace(/:[A-Za-z]+/g, "example-1");

  it("warms on the site's job page and on every signed-in page", () => {
    expect(warmsCsrfWhenIdle("/capture-upload/example-1")).toBe(true);
    const signedIn = appRoutes.filter((route) => route.path && route.layout === "protected");
    expect(signedIn.length).toBeGreaterThan(0);
    for (const route of signedIn) expect(warmsCsrfWhenIdle(concrete(route.path!)), route.path).toBe(true);
  });

  it("marks no public page but the site's job page, and reads nothing on a plain view of the others", () => {
    expect(appRoutes.filter((route) => route.warmsCsrf).map((route) => route.path)).toEqual(["/capture-upload/:token"]);
    for (const route of appRoutes) {
      if (route.layout !== "public" || route.path === "/capture-upload/:token") continue;
      const pathname = route.path ? concrete(route.path) : "/no-such-page";
      expect(warmsCsrfWhenIdle(pathname), pathname).toBe(false);
    }
    expect(warmsCsrfWhenIdle("/jobs")).toBe(false);
    expect(warmsCsrfWhenIdle("/post")).toBe(false);
  });
});

// main.tsx starts an app-shell page's chunk at boot, so a signed-in page downloads while sign-in resolves instead of
// after it. React.lazy must then get that same download when the page renders, not start a second one.
describe("Signed-in page preload", () => {
  it("preloads /app, /settings and /settings/deployment-offer, once each", async () => {
    for (const pathname of ["/app", "/settings", "/settings/deployment-offer"]) {
      expect(matchAppRoute(pathname)?.layout, pathname).toBe("protected");
      const preload = preloadMatchedRoute(pathname);
      expect(preload, pathname).toBeInstanceOf(Promise);
      expect(preloadMatchedRoute(pathname), pathname).toBe(preload);
      await expect(preload, pathname).resolves.toHaveProperty("default");
    }
  });
});
