import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Every request stays local.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.abort();
    if (url.pathname === "/api/csrf") return route.fulfill({ contentType: "application/json", body: '{"csrfToken":"test-token"}' });
    return route.continue();
  });
});

test("no cookie banner on a first visit, and cookie settings say only essential storage is used", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/");
  // A modal panel (Bench, 2026-12-11), so a dialog, no longer a region.
  const panel = page.getByRole("dialog", { name: "Cookie preferences" });
  await page.waitForTimeout(2800);
  await expect(panel).toHaveCount(0);

  await page.getByRole("button", { name: "Your privacy choices", exact: true }).click();
  await expect(panel).toBeVisible();
  // Bench's dialog: the paper ground and the control border (2026-12-11), in the Fullshift colours (2026-12-14).
  await expect(panel).toHaveCSS("background-color", "rgb(255, 254, 250)");
  await expect(panel).toHaveCSS("border-top-color", "rgb(24, 26, 25)");
  await expect(panel).toHaveCSS("box-shadow", "none");
  await expect(panel).toContainText("only essential cookies and browser storage");
  await expect(panel.getByRole("checkbox")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await panel.getByRole("button", { name: "Close cookie settings", exact: true }).click();
  await expect(panel).toHaveCount(0);

  await page.goto("/privacy");
  // The page is prerendered: its button is on screen before the page's own script has wired it, so a press before then
  // does nothing (CI lost that race once the Privacy page's script grew, 2026-11-29). Press until the panel opens, as a
  // person would.
  await expect(async () => {
    await page.getByRole("button", { name: "open your privacy choices", exact: true }).click();
    await expect(panel).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
});

test("no analytics request is made", async ({ page }) => {
  const requests: string[] = [];
  const optionalAnalytics = /\/api\/analytics\/ingest|googletagmanager\.com|google-analytics\.com|posthog\.com/;
  page.on("request", (request) => { if (optionalAnalytics.test(request.url())) requests.push(request.url()); });
  await page.goto("/");
  await page.waitForTimeout(2800);
  await page.goto("/privacy");
  await page.waitForTimeout(2800);
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("bp.analytics.anonymousId"))).toBeNull();
});
