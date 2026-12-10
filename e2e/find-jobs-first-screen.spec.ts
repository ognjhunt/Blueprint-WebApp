/**
 * Find jobs (/jobs) on a phone shows a job on its first screen (owner, 2026-12-10), in a real browser: only layout can show it.
 * The hero keeps its first sentence and the two buttons in one row; "See 1 open job ↓" jumps to the list. On a wide screen
 * the hero is as it was, with the full lead. `/jobs.json` is mocked (synthetic job, no real address).
 */
import { expect, test, devices } from "@playwright/test";
import { mockExternalFonts } from "./helpers/static-assets";

const { defaultBrowserType: _browser, ...IPHONE_13 } = devices["iPhone 13"];
const slug = `j-${"1".padStart(32, "0")}`;
const oneJob = {
  total: 1, page: 1, pages: 1, moreForApprovedCompanies: 0,
  filters: { robots: [{ value: "arm", label: "Fixed arm", count: 1 }], states: [{ code: "MD", name: "Maryland", count: 1 }] },
  jobs: [{ slug, title: "Move a capsule into a container", kind: "Move materials", kindKey: "pick_and_place", robot: "Any kind of robot", robotKinds: [],
    state: "Maryland", stateCode: "MD", summary: "I need the robot to move a capsule from one side of a table into a small container.", facts: [],
    postedOn: "2026-12-09", postedAgo: "Posted 1 day ago" }],
};

test.beforeEach(async ({ page }) => {
  await mockExternalFonts({ page });
  await page.route("**/api/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }));
  await page.route("**/jobs.json**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify(oneJob) }));
});

test.describe("on an iPhone 13", () => {
  test.use(IPHONE_13);

  test("the first job's title is on the first screen and the link jumps to the list", async ({ page }) => {
    await page.goto("/jobs");
    const title = page.getByRole("link", { name: "Move a capsule into a container" });
    await expect(title).toBeVisible();
    const viewport = page.viewportSize()!;
    const box = (await title.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(viewport.height);
    // The hero is short: the first sentence only, the buttons side by side and 44px tall.
    await expect(page.locator(".find-jobs .pp-hero-sub-more")).toBeHidden();
    const [apply, sample] = await Promise.all(["Apply to see jobs", "See example jobs"].map(async name => (await page.locator(".find-jobs .pp-hero").getByRole("link", { name, exact: true }).boundingBox())!));
    expect(Math.abs(apply.y - sample.y)).toBeLessThan(2);
    expect(apply.height).toBeGreaterThanOrEqual(44);
    expect(sample.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const jump = page.getByRole("link", { name: "See 1 open job ↓" });
    await expect(jump).toHaveAttribute("href", "#open-jobs");
    expect((await jump.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await jump.tap();
    await expect(page.locator("#open-jobs-heading")).toBeInViewport();
    expect((await page.locator("#open-jobs-heading").boundingBox())!.y).toBeGreaterThan(0);
  });
});

test("on a wide screen the hero keeps the full lead and its two buttons as they were", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/jobs");
  const lead = page.locator(".find-jobs .pp-hero-sub");
  await expect(lead).toHaveText("Review real jobs and apply to the ones you can do. Know from the job packet whether a site visit is worth it; the visit confirms.");
  await expect(page.locator(".find-jobs .pp-hero-sub-more")).toBeVisible();
  await expect(page.getByRole("link", { name: "See 1 open job ↓" })).toHaveAttribute("href", "#open-jobs");
});
