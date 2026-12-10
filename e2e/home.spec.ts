import { mockExternalFonts } from "./helpers/static-assets";
import { test, expect } from "@playwright/test";

test.beforeEach(mockExternalFonts);

test("homepage explains the offer and shows both paths and a labeled example", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Post a job for robots.");
  const account = page.getByRole("navigation", { name: "Account" });
  await expect(account.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  const main = page.locator("main");
  await expect(main).toContainText("Describe one repetitive job. Companies that deploy AI robots can tell you if they would take it.");
  // The 2026-12-06 redesign: "Post a job" in the header, the hero and the closing band; "I deploy robots" beside it.
  await expect(account.getByRole("link", { name: "Post a job" })).toHaveAttribute("href", "/post");
  const starts = main.getByRole("link", { name: "Post a job", exact: true });
  await expect(starts).toHaveCount(2);
  for (const start of await starts.all()) await expect(start).toHaveAttribute("href", "/post");
  await expect(main.getByRole("link", { name: "I deploy robots" }).first()).toHaveAttribute("href", "/jobs");
  await expect(main.getByRole("list", { name: "Start from an example" }).getByRole("link")).toHaveCount(6);
  const steps = main.getByRole("list", { name: "How it works for sites" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  // Describe and post (owner, 2026-11-29): a video is optional, a small aside under the steps.
  await expect(steps).toContainText(["Describe the job", "Approved companies look", "Choose who to meet"]);
  await expect(steps.nth(0)).toContainText("Your own words, the address and an email.");
  // The company's three steps are on Find jobs (2026-12-09), not here.
  await expect(main.getByRole("list", { name: "How it works for deployment companies" })).toHaveCount(0);
  await expect(main).toContainText("Add a video any time.");
  // The header (2026-12-09): Find jobs where there is room, no "How it works"; the footer carries Find jobs too.
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", "/jobs");
  await expect(page.locator("header").getByRole("link", { name: "How it works" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "Find jobs" })).toHaveAttribute("href", "/jobs");
  // Owner, 2026-12-10: the hero's example card plays six computer-made clips, with example company answers.
  const card = main.getByRole("region", { name: "Example job" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Computer-made, not a real site");
  // One video per clip, stacked; only the active one is shown to anyone (the others are aria-hidden and not visible).
  await expect(card.locator("video")).toHaveCount(6);
  await expect(card.locator("video:not([aria-hidden])")).toHaveCount(1);
  await expect(card.locator("video:not([aria-hidden])")).toBeVisible();
  await expect(card).toContainText("1 of 6");
  // A small job page: the real answer labels, and no count of views or responses, which the job page does not show.
  await expect(card).toContainText("Applied");
  await expect(card).not.toContainText("views");
  await card.getByRole("button", { name: "Next example" }).click();
  await expect(card).toContainText("2 of 6");
  await expect(main).not.toContainText(/pick-up-and-put-down|safety check|which did best|top AI robots|pilot|vendor|integrator/);
});
