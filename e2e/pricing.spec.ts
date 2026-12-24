import { mockExternalFonts } from "./helpers/static-assets";
import { test, expect } from "@playwright/test";

test.beforeEach(mockExternalFonts);

test("historical pricing leads to the free beta page with one action", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questions");
  await expect(page.locator("#scope")).toContainText("Free for everyone.");
  await expect(page.getByText("Not yet. Check it, then ask for an email when a company could help.", { exact: true })).toBeVisible();
  await expect(page.locator("main .bare-button")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText("$2,500");
  await expect(page.locator("main")).not.toContainText("$99");
});

// Terms 2026-11-19.1 (owner: the early trial dropped on 2026-11-14): the Terms no longer say Fullshift runs one. Terms
// 2026-11-21.1 (owner approval of 2026-11-21): the site's cost line is "Free for sites."; the balance, refund and earlier
// filming-visit clauses are gone; a company may test its own robot in the downloaded simulation. Terms 2026-12-08.1
// (owner, 2026-12-08: "yes update the terms too"): the cost line says "Free for sites and for deployment companies.".
// Terms 2026-12-15.1 (owner, 2026-12-15: "publish now"): the same words with the company called Fullshift; an older
// sentence that is gone stays gone under either name.
test("terms make the beta free, with no early trial and no Fullshift fee", async ({ page }) => {
  await page.goto("/terms");
  await expect(page.locator("article").getByText("Free for sites and for deployment companies.", { exact: true })).toBeVisible();
  await expect(page.locator("article")).not.toContainText(/early trial|openly available robot software/i);
  await expect(page.getByText(/Fullshift no longer builds simulations of sites, and no longer offers or shows them to sites or deployment companies\. A simulation a deployment company downloaded earlier is still part of the job, under the same limits: it may test its own robot in it, using its own tools\./)).toBeVisible();
  await expect(page.getByText(/recommends one robot team whose evaluation on your job passed/)).toHaveCount(0);
  await expect(page.getByText(/Fullshift charges no fee for and takes no percentage of any pilot or deployment/)).toBeVisible();
  await expect(page.locator("article")).not.toContainText(/paid private evaluations|unused balance|refund/i);
  await expect(page.getByRole("heading", { name: /Earlier filming visits/ })).toHaveCount(0);
  await expect(page.getByText(/ask \w+ staff to film/)).toHaveCount(0);
  await expect(page.locator("article")).not.toContainText("$2,500");
  await expect(page.getByText(/invoices the site/)).toHaveCount(0);
  await expect(page.getByText(/authorized buyer for the site must separately agree in writing/)).toHaveCount(0);
});

test("the beta page reaches the header on mobile without a horizontal scrollbar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("link", { name: "Questions", exact: true }).click();

  await expect(page).toHaveURL(/\/questions$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("legacy offer URLs land on the beta page in one hop", async ({ page, request }) => {
  const response = await request.get("/data-packages?source=old-campaign", { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers().location).toBe("/questions?source=old-campaign");

  await page.goto("/data-packages");
  await expect(page).toHaveURL(/\/questions/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questions");
});
