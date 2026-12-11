import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canvasSurfaceColors, canvasSurfaceFor, stampCanvasSurface } from "@/app/canvasSurface";

const repoRoot = process.cwd();
const clientSrc = path.join(repoRoot, "client", "src");
const routesSource = fs.readFileSync(path.join(clientSrc, "app", "routes.tsx"), "utf8");

/**
 * Marks of a dark page ground: the old Runway shell (`SurfacePage`) and the
 * dark Tailwind grounds. The dark look was removed on 2026-12-11; a page that
 * brought one back would sit on a white canvas that flashes on every route
 * transition.
 */
const darkGround = /\bSurfacePage\b|\bbg-runway-(?:deep|black|panel)\b|\bbg-canvas\b/;

type ParsedRoute = { routePath: string; component: string; bare: boolean };

function parseRoutes(): ParsedRoute[] {
  const tableStart = routesSource.indexOf("export const appRoutes");
  const table = routesSource.slice(tableStart);
  return [...table.matchAll(/\{\s*path:\s*"([^"]+)",[^}]*?component:\s*(\w+)/g)].map(
    (match) => ({
      routePath: match[1],
      component: match[2],
      bare: /shell:\s*"bare"/.test(match[0]),
    }),
  );
}

const lazyModules = new Map(
  [
    ...routesSource.matchAll(
      /const\s+(\w+)\s*=\s*lazyRoute\(\s*\(\)\s*=>\s*import\("([^"]+)"\)/g,
    ),
  ].map((match) => [match[1], match[2]]),
);

/** True for components declared inline in routes.tsx that only redirect away. */
function isInlineRedirect(component: string): boolean {
  const start = routesSource.search(new RegExp(`^const\\s+${component}\\s*=`, "m"));
  if (start === -1) return false;
  const rest = routesSource.slice(start + 1);
  const end = rest.search(/^(?:const|export const)\s/m);
  const declaration = end === -1 ? rest : rest.slice(0, end);
  return /\bMarketingRedirect\b/.test(declaration);
}

function readPageSource(component: string): string | null {
  const relative = lazyModules.get(component);
  if (!relative) return null;
  const base = path.join(clientSrc, relative.replace(/^\.\.\//, ""));
  for (const candidate of [`${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx")]) {
    if (fs.existsSync(candidate)) return fs.readFileSync(candidate, "utf8");
  }
  return null;
}

/** The ground a route's page paints: dark only if its source carries a dark-ground mark. */
function renderedSurface(route: ParsedRoute): "light" | "dark" | null {
  const source = readPageSource(route.component);
  if (source) {
    if (/\bMarketingRedirect\b/.test(source)) return null; // transient
    return darkGround.test(source) ? "dark" : "light";
  }
  if (isInlineRedirect(route.component)) return null; // transient
  if (route.bare) return null; // shell comes from the page, which wasn't readable
  // Otherwise SiteLayout: MinimalSiteLayout (paper) for the minimal public
  // paths, a plain <main> on the paper canvas for everything else.
  return "light";
}

describe("canvasSurfaceFor", () => {
  it("puts the public site, auth, the workspace and the staff console on Blueprint paper", () => {
    for (const pathname of [
      "/",
      "/contact/site-operator",
      "/contact/robot-team",
      "/privacy",
      "/terms",
      "/sign-in",
      "/signup/business",
      "/forgot-password",
      "/app",
      "/app/tasks/abc123",
      "/settings",
      "/admin/jobs",
      "/admin/jobs?job=abc123",
      "/admin/robot-team-access",
      "/admin/numbers",
      "/admin/leads",
      "/ops/spend",
      "/capture",
      "/internal/design-system",
    ]) {
      expect(canvasSurfaceFor(pathname), pathname).toBe("light");
    }
  });

  it("falls back to paper for unmatched paths, matching the 404 shell", () => {
    expect(canvasSurfaceFor("/no-such-page")).toBe("light");
  });

  it("ignores trailing slashes, query strings, and hashes", () => {
    expect(canvasSurfaceFor("/partners/")).toBe("light");
    expect(canvasSurfaceFor("/partners?ref=nav")).toBe("light");
    expect(canvasSurfaceFor("/#how-it-works")).toBe("light");
    expect(canvasSurfaceFor("/contact/site-operator?persona=x#form")).toBe("light");
  });

  // The guard that keeps this honest as routes are added: the canvas ground has
  // to be the one the route's own shell paints, or a transition through it
  // flashes the wrong colour.
  it("agrees with the shell every route actually renders", () => {
    const routes = parseRoutes();
    // A sanity floor that the parser still finds the table: 45 routes once the static old addresses moved into
    // `minimalMarketingRedirects` (2026-12-09).
    expect(routes.length).toBeGreaterThan(40);

    const mismatches = routes
      .map((route) => ({ route, expected: renderedSurface(route) }))
      .filter(({ route, expected }) => expected && canvasSurfaceFor(route.routePath) !== expected)
      .map(
        ({ route, expected }) =>
          `${route.routePath} renders a ${expected} shell (${route.component}) but the canvas resolves ${canvasSurfaceFor(route.routePath)}`,
      );

    expect(mismatches).toEqual([]);
  });
});

describe("stampCanvasSurface", () => {
  it("adds the resolved surface to the html tag", () => {
    expect(stampCanvasSurface('<html lang="en">', "/admin/jobs")).toBe(
      '<html lang="en" data-surface="light">',
    );
    expect(stampCanvasSurface('<html lang="en">', "/sign-in")).toBe(
      '<html lang="en" data-surface="light">',
    );
  });

  it("replaces a surface already stamped, rather than duplicating it", () => {
    expect(stampCanvasSurface('<html lang="en" data-surface="dark">', "/ops/spend")).toBe(
      '<html lang="en" data-surface="light">',
    );
  });

  it("leaves documents without an html tag untouched", () => {
    expect(stampCanvasSurface("<div>no doctype</div>", "/")).toBe("<div>no doctype</div>");
  });

  it("exposes the paper colour, matching the index.css canvas rule, and no dark ground is left", () => {
    const css = fs.readFileSync(path.join(clientSrc, "index.css"), "utf8");
    expect(css).toContain(`--canvas-ground: ${canvasSurfaceColors.light};`);
    expect(Object.keys(canvasSurfaceColors)).toEqual(["light"]);
    expect(css).not.toContain('data-surface="dark"');
  });
});
