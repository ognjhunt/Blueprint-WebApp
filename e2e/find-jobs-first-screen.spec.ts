/** The public provider page offers examples and access requests during outreach. */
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
  // The page as it is from January 2, 2027; until then the site-wide notice of the updated Terms sits above it.
  await page.clock.setFixedTime(new Date("2027-01-03T12:00:00Z"));
  await mockExternalFonts({ page });
  await page.route("**/api/**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }));
  await page.route("**/jobs.json**", route => route.fulfill({ contentType: "application/json", body: JSON.stringify(oneJob) }));
});

test.describe("on an iPhone 13", () => {
  test.use(IPHONE_13);

  test("the example jobs link is on the first screen", async ({ page }) => {
    await page.goto("/jobs");
    await expect(page.getByRole("link", { name: "See example jobs" })).toBeInViewport();
    await expect(page.getByLabel("Your name")).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel("Work email")).toBeInViewport({ ratio: 1 });
    const preview = page.getByRole("button", { name: /Open larger video/ });
    await expect(preview).toBeInViewport({ ratio: 1 });
    expect((await preview.boundingBox())!.width).toBeLessThan(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.getByRole("link", { name: "See example jobs" }).click();
    await expect(page.getByRole("heading", { name: "Example jobs" })).toBeInViewport();
  });
});

test("on desktop the preview plays by itself beside the full application, and opens larger", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/jobs");
  const preview = page.getByRole("button", { name: /Open larger video/ });
  const application = page.locator("#partner-application");
  await expect(application).toBeInViewport({ ratio: 1 });
  await expect(preview).toBeInViewport({ ratio: 1 });
  const box = (await preview.boundingBox())!;
  expect(box.x + box.width).toBeLessThan((await application.boundingBox())!.x);
  const clip = page.locator(".fj-play video");
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  await page.getByLabel("Your name").fill("Alex");
  await expect(clip).toHaveJSProperty("paused", true);
  await preview.click();
  const dialog = page.getByRole("dialog", { name: "Restock the dairy shelves overnight" });
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.locator("video").evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Close preview" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".video-dialog video")).toHaveJSProperty("paused", true);
  await expect(clip).toHaveJSProperty("paused", false);
  await expect(page.getByLabel("Your name")).toHaveValue("Alex");
});

test.afterEach(async ({ page }) => {
  await expect(page.locator("#open-jobs, #open-jobs-data, #open-jobs-static, [data-pj-pending]")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/open jobs?|Move a capsule into a container/i);
  await expect(page.getByRole("heading", { name: "Example jobs" })).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByType("resource").some(entry => new URL(entry.name).pathname === "/jobs.json"))).toBe(false);
});

test("the first-screen form submits the provider request and shows the receipt", async ({ page }) => {
  await page.route("**/api/csrf", route => route.fulfill({ json: { csrfToken: "local-token" } }));
  await page.goto("/jobs");
  const form = page.getByRole("form", { name: "Deployment company access request" });
  await form.getByLabel("Your name").fill("Alex Example");
  await form.getByLabel("Work email").fill("alex@example.com");
  await form.getByLabel("Company", { exact: true }).fill("Example Robotics");
  await form.getByLabel("Company website").fill("example.com");
  const request = page.waitForRequest("**/api/robot-team-access/apply");
  await form.getByRole("button", { name: "Request access" }).click();
  expect((await request).postDataJSON()).toMatchObject({
    name: "Alex Example", email: "alex@example.com", company: "Example Robotics", website: "https://example.com", partnerRole: "deployment",
  });
  await expect(page.getByRole("heading", { name: "Your request is saved." })).toBeFocused();
});

test("a sample reply leads back to the existing access form without applying", async ({ page }) => {
  const applications: unknown[] = [];
  await page.route("**/api/csrf", route => route.fulfill({ json: { csrfToken: "local-token" } }));
  await page.route("**/api/robot-team-access/apply", route => {
    applications.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { status: "applied" } });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/jobs?ref=example");
  const form = page.getByRole("form", { name: "Deployment company access request" });
  const name = form.getByLabel("Your name");
  await name.fill("Alex Example");
  await page.getByRole("link", { name: "See example jobs" }).click();
  const sample = page.getByRole("region", { name: "Example jobs" });
  const access = sample.getByRole("link", { name: "Request access for your company" });
  await expect(access).toHaveAttribute("href", "#partner-application");
  await sample.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(sample.getByRole("status")).toContainText("Nothing sent");
  await expect(sample.getByRole("region", { name: "The job" }).getByRole("link")).toHaveCount(0);
  await access.click();
  await expect(page).toHaveURL(/\/jobs\?ref=example#partner-application$/);
  await expect(name).toBeInViewport({ ratio: 1 });
  await expect(page.locator("#partner-application")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("Alex Example");
  expect(applications).toHaveLength(0);

  await form.getByLabel("Work email").fill("alex@example.com");
  await form.getByLabel("Company", { exact: true }).fill("Example Robotics");
  await form.getByLabel("Company website").fill("example.com");
  await form.getByRole("button", { name: "Request access" }).click();
  await expect(page.getByRole("heading", { name: "Your request is saved." })).toBeFocused();
  expect(applications).toHaveLength(1);
  await expect(access).toBeHidden();
});
