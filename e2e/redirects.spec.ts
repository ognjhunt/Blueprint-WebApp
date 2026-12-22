import { mockExternalFonts } from "./helpers/static-assets";
import { test, expect } from "@playwright/test";

test.beforeEach(mockExternalFonts);

test("legacy marketplace route redirects to the deployment-company page", async ({
  page,
}) => {
  await page.goto("/marketplace");

  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("legacy environments route redirects to proof instead of the removed catalog", async ({
  page,
}) => {
  await page.goto("/environments");

  await expect(page).toHaveURL(/\/#how-it-works$/);
  await expect(
    page.getByRole("heading", { name: /Could a robot handle this task\?/i }),
  ).toBeVisible();
});

test("legacy contact route redirects to the canonical robot-team intake", async ({
  request,
}) => {
  const response = await request.get(
    "/contact?persona=robot-team&source=server-redirect",
    { maxRedirects: 0 },
  );

  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe(
    "/contact/robot-team?persona=robot-team&source=server-redirect",
  );
});

test("retired public offer URLs redirect to the single scoped run", async ({
  request,
}) => {
  for (const path of [
    "/policy-shortlist",
    "/robot-match",
    "/policy-improvement-run",
    "/post-training-data-package",
    "/post-training-policy-improvement-package",
    "/data-packages",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    expect(response.headers().location).toBe("/questions");
  }
});

test("legacy proof, docs and help URLs reach their destination in one hop", async ({
  request,
}) => {
  for (const [path, location] of [
    ["/docs", "/#how-it-works"],
    ["/case-studies", "/#how-it-works"],
    ["/sample-evaluation", "/#how-it-works"],
    ["/environments", "/#how-it-works"],
    ["/help", "/post"],
    ["/beta/capturer-guide", "/post"],
    // Bare bones (2026-11-11): "Jobs we support" folded into How it works, "About" into the Questions page.
    ["/jobs-we-support", "/#how-it-works"],
    // How it works is part of the home page (2026-11-23).
    ["/how-it-works", "/#how-it-works"],
    ["/about", "/questions#who-we-are"],
    // Terms 2026-11-21.1 (owner, 2026-11-21): the refunds page is gone; its address lands on the Terms.
    ["/refunds", "/terms"],
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(301);
    expect(response.headers().location, path).toBe(location);
  }
});

test("private links and ops tooling are not indexable", async ({ request }) => {
  for (const path of ["/claim/example-token", "/capture-upload/example-token", "/app/results/example", "/ops/task-evaluation-launches", "/admin/jobs", "/sign-in"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["x-robots-tag"], path).toMatch(/noindex/);
  }
  const robots = await (await request.get("/robots.txt")).text();
  for (const rule of ["Disallow: /claim/", "Disallow: /capture-upload/", "Disallow: /app/", "Disallow: /ops/", "Disallow: /internal/"]) {
    expect(robots).toContain(rule);
  }
});

test("public routes work with trailing slashes", async ({ page }) => {
  await page.goto("/docs/");

  await expect(page).toHaveURL(/\/#how-it-works$/);
  await expect(
    page.getByRole("heading", {
      name: /Could a robot handle this task\?/i,
    }),
  ).toBeVisible();
});

test("FAQ redirects to the Questions page", async ({ page }) => {
  await page.goto("/faq");

  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.getByRole("heading", { name: "Questions", level: 1 })).toBeVisible();
});

test("robots and sitemap are publicly reachable", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  const sitemap = await request.get("/sitemap.xml");

  expect(robots.ok()).toBeTruthy();
  expect(await robots.text()).toContain("User-agent: *");
  expect(sitemap.ok()).toBeTruthy();
  const sitemapText = await sitemap.text();
  expect(sitemapText).toContain("https://tryblueprint.io/post");
  expect(sitemapText).toContain("https://tryblueprint.io/contact/robot-team");
  expect(sitemapText).toContain("https://tryblueprint.io/questions");
  expect(sitemapText).not.toContain("https://tryblueprint.io/world-models");
});

// The job packet frame (2026-11-12) removed these surfaces. Each old URL
// answers with one 301 to a live page, and a browser lands there.
const retiredSurfaceRedirects: Array<[string, string]> = [
  ["/internal/opportunity-board", "/"],
  ["/internal/opportunity-board/listing-1", "/"],
  ["/internal/opportunity-board/listing-1/offer", "/"],
  ["/partners/deployment", "/jobs"],
  ["/partners/technology", "/jobs"],
  ["/sites", "/jobs"],
  ["/sites/some-site", "/jobs"],
  ["/beta/buyer-guide", "/jobs"],
  ["/requests/req-1", "/"],
  ["/requests/req-1/evidence", "/"],
  ["/app/library", "/jobs"],
  ["/app/opportunities/task-1", "/jobs"],
  ["/app/evaluations/application-1", "/jobs"],
  ["/app/runs", "/jobs"],
  ["/app/runs/new", "/jobs"],
  ["/app/advanced/runs/new", "/jobs"],
  ["/app/runs/run-1", "/jobs"],
  ["/app/runs/run-1/policy-candidate/new", "/jobs"],
  ["/app/packs", "/jobs"],
  ["/app/packs/policy-packet", "/jobs"],
  ["/app/packs/source-one/evaluate", "/jobs"],
  ["/app/packs/source-one/policy-canary", "/jobs"],
  ["/app/entitlements", "/jobs"],
  ["/app/history", "/"],
  ["/ops/spend", "/"],
  ["/internal/design-system", "/"],
  // The last removal round (2026-11-12): the printed readiness brief.
  ["/readiness-brief/brief-token.signature", "/"],
];

// The signed-in job pages (2026-11-12) go to the signed-in jobs list, which needs an account, so only the 301 is checked here.
test("old signed-in job page links answer with one 301 to the jobs list", async ({ request }) => {
  for (const path of ["/app/tasks", "/app/tasks/job-1"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(301);
    expect(response.headers().location, path).toBe("/app");
  }
});

test("retired surfaces answer with one 301 to a live page", async ({ request }) => {
  for (const [path, location] of retiredSurfaceRedirects) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(301);
    expect(response.headers().location, path).toBe(location);
  }
});

test("a browser opening a retired surface lands on its redirect", async ({ page }) => {
  for (const [path, location] of retiredSurfaceRedirects) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await expect(page, path).toHaveURL(new RegExp(`^[^?#]*//[^/]+${location === "/" ? "/" : location}$`));
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
  }
});

test("an old buyer review link drops its access token on the way to the home page", async ({ request, page }) => {
  for (const path of ["/requests/req-1", "/requests/req-1/evidence", "/requests/req-1/preview"]) {
    const response = await request.get(`${path}?access=secret-token&x=1`, { maxRedirects: 0 });
    expect(response.status(), path).toBe(301);
    expect(response.headers().location, path).toBe("/");
  }
  await page.goto("/requests/req-1?access=secret-token", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/^[^?#]*\/\/[^/]+\/$/);
  expect(page.url()).not.toContain("secret-token");
  // Other retired URLs still carry their query (source context survives).
  const kept = await request.get("/sites?source=newsletter", { maxRedirects: 0 });
  expect(kept.headers().location).toBe("/jobs?source=newsletter");
});

// The 2026-12-06 redesign: /post and /questions are the addresses a person reads; the older ones still open the same pages
// and still read the suggested task. Remove the query before it can be carried in referrers.
test("the job form and Questions answer at their new and old addresses, and /partners lands on /jobs", async ({ page, request }) => {
  const query = "?job=Fold%20towels&ref=mail-1&utm_source=newsletter";
  for (const path of ["/post", "/contact/site-operator"]) {
    await page.goto(`${path}${query}`);
    await expect(page).toHaveURL(url => url.pathname === path && url.search === "" && url.hash === "");
    // A suggested job arrives in the box, so the page checks it first ("Check the job first", owner, 2026-12-16).
    await expect(page.getByRole("heading", { level: 1, name: "Check your job" })).toBeVisible();
    await expect(page.locator("#start-task")).toHaveValue("Fold towels");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://tryblueprint.io/post");
  }
  for (const path of ["/questions", "/beta"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: "Questions" })).toBeVisible();
  }
  const partners = await request.get("/partners?utm_source=old", { maxRedirects: 0 });
  expect(partners.status()).toBe(301);
  expect(partners.headers().location).toBe("/jobs?utm_source=old");
});
