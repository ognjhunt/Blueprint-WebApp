import { mockExternalFonts } from "./helpers/static-assets";
import { test, expect } from "@playwright/test";
test.beforeEach(mockExternalFonts);
test("site signup starts with the check on the home page", async ({ page }) => {
  await page.goto("/signup/business");
  await expect(page).toHaveURL(url => url.pathname + url.search === "/");
  await expect(page.getByRole("heading", { level: 1, name: "Could a robot handle this task?" })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0);
});
test("legacy site signup preserves job intent without an invitation or staff approval", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/signup/business?buyerType=site_operator&intent=pilot-opportunity");
  await expect(page).toHaveURL(url => url.pathname + url.search === "/?intent=pilot-opportunity");
  await expect(page.getByRole("heading", { level: 1, name: "Could a robot handle this task?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check my job", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
});
