/**
 * Find jobs (/jobs) on a phone shows a job on its first screen (owner, 2026-12-10), in a real browser: only layout can show it.
 * The intro keeps its first sentence and the two buttons in one row, and the list sits right under it (Bench, 2026-12-11:
 * the "See 1 open job ↓" link down to it is gone). On a wide screen the intro has the full lead. `/jobs.json` is mocked
 * (synthetic job, no real address).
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

  test("the first job's title is on the first screen, right under the intro", async ({ page }) => {
    await page.goto("/jobs");
    const title = page.getByRole("link", { name: "Move a capsule into a container" });
    await expect(title).toBeVisible();
    const viewport = page.viewportSize()!;
    const box = (await title.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(viewport.height);
    // The intro is short: the first sentence only, the buttons side by side and 44px tall.
    await expect(page.locator(".find-jobs .fj-lead-more")).toBeHidden();
    const [apply, sample] = await Promise.all(["Request access", "See example jobs"].map(async name => (await page.locator(".find-jobs .fj-intro").getByRole("link", { name, exact: true }).boundingBox())!));
    // One row: Bench's filled button is 52 px and the link 44 px, centred on one line.
    expect(Math.abs(apply.y + apply.height / 2 - (sample.y + sample.height / 2))).toBeLessThan(2);
    expect(apply.height).toBeGreaterThanOrEqual(44);
    expect(sample.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await expect(page.locator("#open-jobs-heading")).toBeInViewport();
    await expect(page.getByRole("link", { name: /open jobs? ↓/ })).toHaveCount(0);
  });
});

test("on a wide screen the intro keeps the full lead and its two buttons", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/jobs");
  const lead = page.locator(".find-jobs .fj-lead");
  await expect(lead).toHaveText("See what businesses need before you make a site visit. Choose which new jobs you hear about, show your past deployments and publish an offer whenever you're ready.");
  await expect(page.locator(".find-jobs .fj-lead-more")).toBeVisible();
  for (const name of ["Request access", "See example jobs"]) await expect(page.locator(".find-jobs .fj-intro").getByRole("link", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /open jobs? ↓/ })).toHaveCount(0);
});
