import { mockExternalFonts } from "./helpers/static-assets";
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(mockExternalFonts);

// Every submission is intercepted. These tests never send an inquiry or email.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(pathname === "/api/csrf" ? { csrfToken: "local-review-token" } : { ok: true }) });
  });
});

test("the Terms and Privacy Policy link to the previous versions, which stay published", async ({ page }) => {
  for (const [path, previous, heading] of [["/terms", "/terms/previous", "Terms of Service"], ["/privacy", "/privacy/previous", "Privacy Policy"]]) {
    await page.goto(path);
    const link = page.locator("article").getByRole("link", { name: "previous version" });
    await expect(link).toHaveAttribute("href", previous);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${previous}$`));
    await expect(page.locator(".minimal-site h1")).toHaveText(heading);
    await expect(page.getByText(/^Previous version, effective/)).toBeVisible();
  }
});

test("on a small phone both entry points are visible before scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  // The header's "Post a job" and the hero's box with its Continue button (2026-12-10); the header's is checked here.
  const start = page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Post a job", exact: true });
  await expect(page.locator("main .pp-hero").getByRole("button", { name: "Continue" })).toBeInViewport({ ratio: 1 });
  // A company's way in on the first screen: the hero's "I deploy robots" (the header's Find jobs is not on a phone,
  // 2026-12-09; it is in the footer).
  const companies = page.locator("main").getByRole("link", { name: "I deploy robots", exact: true }).first();
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(companies).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await start.click();
  await expect(page.getByRole("form", { name: "Post a job" })).toBeVisible();
  await page.goto("/");
  await companies.click();
  // Find jobs leads with what a company does next (owner, 2026-11-30; C-4): "Apply to see jobs", to the application, and
  // "Already approved? Sign in"; the example jobs come after them.
  await expect(page.getByRole("heading", { name: "Find jobs for the robots you deploy.", level: 1 })).toBeInViewport();
  const intro = page.locator(".find-jobs .pp-hero");
  await expect(intro.getByRole("link", { name: "Apply to see jobs", exact: true })).toBeInViewport();
  await expect(intro.getByRole("link", { name: "Apply to see jobs", exact: true })).toHaveAttribute("href", "#partner-application");
  await expect(intro.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
  await expect(intro.getByRole("link", { name: "See example jobs" })).toHaveAttribute("href", "#sample-job");
  // Owner, 2026-12-10: six computer-made example jobs (clip plus made-up details) replaced the five real sample jobs, in the section the old links land on.
  const examples = page.locator("#sample-job");
  await expect(examples.getByRole("heading", { name: "Example jobs", level: 2 })).toBeAttached();
  await expect(examples.getByRole("tab")).toHaveText(["Pharmacy pickups", "Night restock", "Supply carts", "Café drinks", "Patch cords", "Tomato harvest"]);
  await expect(examples).toContainText("Not a live job: no site posted it.");
  await expect(examples.locator("video")).toHaveCount(1);
  await examples.getByRole("tab", { name: "Supply carts" }).click();
  await expect(examples.getByRole("heading", { name: "Move a supply cart into its bay" })).toBeVisible();
  await expect(examples.locator("video")).toHaveAttribute("poster", "/example-clip-posters/hospital-carts.webp");
  await expect(examples.locator("video")).toHaveCount(1);
  await expect(examples.getByRole("link", { name: "Apply to see jobs" })).toHaveAttribute("href", "#partner-application");
  await expect(examples).not.toContainText(/Sample jobs|real deployment|YouTube/);
  await page.goto("/contact/robot-team");
  await expect(page.getByRole("heading", { name: "Apply to see jobs", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Apply", exact: true })).toHaveAttribute("href", "/jobs#partner-application");
});

// The phone header (2026-12-09): one row, the brand, Sign in and "Post a job"; Find jobs from the footer. The site's
// steps are on the home page, a deployment company's on Find jobs.
test("on a phone the header is one row, Find jobs is in the footer, and each side's steps are on its page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open menu" })).toHaveCount(0);
  const header = page.locator("header.bare-site-head");
  await expect(header.getByRole("link", { name: "How it works" })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Find jobs" })).toBeHidden();
  const brand = await header.getByRole("link", { name: "Blueprint home" }).boundingBox();
  for (const name of ["Sign in", "Post a job"]) {
    const box = (await header.getByRole("link", { name, exact: true }).boundingBox())!;
    expect(Math.abs(box.y + box.height / 2 - (brand!.y + brand!.height / 2))).toBeLessThan(4);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole("list", { name: "How it works for sites" })).toBeVisible();
  await page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "Find jobs" }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  // A deployment company's three steps are on Find jobs, beside its application (2026-12-09).
  await expect(page.getByRole("list", { name: "How it works for deployment companies" }).getByRole("listitem"))
    .toContainText(["Apply", "Get approved", "Answer jobs"]);
});

test("old marketing links resolve to the minimal website without losing source context", async ({ page }) => {
  for (const [from, to] of [["/for-robot-teams", "/contact/robot-team"], ["/vision", "/"], ["/governance", "/privacy"]]) {
    await page.goto(`${from}?source=legacy-review`);
    await expect(page).toHaveURL(new RegExp(`${to.replaceAll("/", "\\/")}\\?source=legacy-review`));
    await expect(page.locator(".minimal-site h1")).toBeVisible();
  }
  await page.goto("/contact");
  await expect(page).toHaveURL(/\/post/);
});

test("the site page is the start form alone, on a phone too", async ({ page }) => {
  for (const viewport of [{ width: 1536, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/contact/site-operator");
    await expect(page.getByRole("form", { name: "Post a job" })).toBeVisible();
    await expect(page.getByText("How this works", { exact: true })).toHaveCount(0);
    await expect(page.locator("#gate-sceneStability")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send inquiry" })).toHaveCount(0);
  }
});

test("the public pages show how sites post video and companies review jobs", async ({ page }) => {
  await page.goto("/");
  const siteSteps = page.getByRole("list", { name: "How it works for sites" });
  await expect(siteSteps).toContainText("Describe the job");
  await expect(siteSteps).toContainText("Your own words, the address and an email.");
  await expect(siteSteps).toContainText("They see the job and your answers. Not your name, street address or contact details.");

  await page.goto("/how-it-works");
  await expect(page).toHaveURL(/\/#how-it-works$/);

  await page.goto("/partners");
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.locator("main")).toContainText("Review real jobs and apply to the ones you can do.");
  await expect(page.locator("main")).not.toContainText("You answer in a minute.");
});

test("old pricing reaches the free beta page with one CTA", async ({ page }) => {
  await page.goto("/pricing?source=legacy-review#scope");
  await expect(page).toHaveURL(/\/questions\?source=legacy-review#scope$/);
  await expect(page.locator("h1")).toHaveText("Questions");
  await expect(page.locator("main")).toContainText("Free for everyone.");
  await expect(page.getByText("You agree any work and its terms with the company directly.")).toBeVisible();
  await expect(page.locator("main .bare-button")).toHaveCount(1);
  await expect(page.locator("main").getByRole("link", { name: "Post a job" })).toHaveAttribute("href", "/post?source=beta");
  await expect(page.locator("main")).not.toContainText("$2,500");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://tryblueprint.io/questions");
});
