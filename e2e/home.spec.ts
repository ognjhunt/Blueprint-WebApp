import { mockExternalFonts } from "./helpers/static-assets";
import { test, expect } from "@playwright/test";

test.beforeEach(mockExternalFonts);

test("homepage explains the offer and shows both paths and a labeled example", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Post a job for robots.");
  const account = page.getByRole("navigation", { name: "Account" });
  await expect(account.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  const main = page.locator("main");
  await expect(main).toContainText("Describe one repetitive job and see who wants to deploy robots for it.");
  const starts = main.getByRole("link", { name: "Start a job" });
  await expect(starts).toHaveCount(1);
  await expect(starts).toHaveAttribute("href", "/contact/site-operator");
  const steps = main.getByRole("list", { name: "How it works" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  // Describe and post (owner, 2026-11-29): a video is optional, a small aside under the steps.
  await expect(steps).toContainText(["Describe the job", "Companies look", "Choose who to meet"]);
  await expect(steps.nth(0)).toContainText("Your own words, the place and a few taps.");
  await expect(main).toContainText("Add a video any time.");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "/#how-it-works");
  await expect(nav.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", "/jobs");
  await expect(main.getByRole("region", { name: "Example job" })).toBeVisible();
  await expect(main.getByRole("tabpanel")).toContainText("6 views");
  await expect(main).not.toContainText(/pick-up-and-put-down|safety check|contact details|which did best|top AI robots/);
});
