import { expect, test, type Page } from "@playwright/test";

/**
 * The owner's pages, in the browser, with the operator QA sign-in (`VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1`, as
 * `npm run qa:operator` sets it). Every API the pages read is mocked here with made-up companies; no request leaves the
 * browser. A screenshot of each page at 1440 wide goes to ADMIN_SCREENSHOT_DIR when it is set.
 */
const SHOTS = process.env.ADMIN_SCREENSHOT_DIR;

async function blockOutside(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", error => {
    if (!/^Failed to construct 'WebSocket'/.test(error.message)) errors.push(error.message);
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204, body: "" });
  });
  return errors;
}

const WAITING = "a".repeat(64);
const IN = "b".repeat(64);

test("Approved, not in yet: the owner sees when the set-up link lapses and sends a new link with one press", async ({ page }) => {
  const errors = await blockOutside(page);
  const waiting = { id: WAITING, name: "Sam Example", email: "sam@north-arms.example", company: "North Arms", website: "https://north-arms.example",
    partnerRole: "deployment", status: "approved", appliedAtIso: "2026-11-24T15:00:00.000Z", decidedAtIso: "2026-11-24T15:05:00.000Z",
    decidedBy: "auto:company-check.v1", decisionNote: null,
    approvalLink: { notYetIn: true, lastLinkAtIso: "2026-11-24T15:05:00.000Z", lapsesAtIso: "2026-12-01T15:05:00.000Z", lapsed: true } };
  const inAlready = { id: IN, name: "Alex Example", email: "alex@south-humanoid.example", company: "South Humanoid", website: "https://south-humanoid.example",
    partnerRole: "deployment", status: "approved", appliedAtIso: "2026-11-20T10:00:00.000Z", decidedAtIso: "2026-11-20T10:02:00.000Z",
    decidedBy: "auto:company-check.v1", decisionNote: null };
  const posts: string[] = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (url.pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (url.pathname === "/api/admin/robot-team-access" && request.method() === "GET") {
      return route.fulfill({ json: { applications: [waiting, inAlready], count: 2, library: { listedTaskCount: 3, autoApproveMinimumTasks: null } } });
    }
    if (url.pathname === `/api/admin/robot-team-access/${WAITING}/new-link` && request.method() === "POST") {
      posts.push(url.pathname);
      Object.assign(waiting, { approvalLink: { notYetIn: true, lastLinkAtIso: "2026-12-06T16:00:00.000Z", lapsesAtIso: "2026-12-13T16:00:00.000Z", lapsed: false },
        linkSends: [{ atIso: "2026-12-06T16:00:00.000Z", by: "owner", actor: "operator-qa@tryblueprint.local" }] });
      return route.fulfill({ json: { sent: true } });
    }
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin/robot-team-access");
  const card = page.locator(`#application-${WAITING}`);
  await expect(card.getByText("Approved, not in yet", { exact: true })).toBeVisible();
  await expect(card.getByLabel("Set-up link")).toContainText("It lapsed");
  await expect(page.locator(`#application-${IN}`).getByText("Approved, not in yet", { exact: true })).toHaveCount(0);
  await expect(page.locator(`#application-${IN}`).getByRole("button", { name: "Send a new link" })).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/robot-team-access-lapsed-1440.png`, fullPage: true });
  await card.getByRole("button", { name: "Send a new link" }).click();
  await expect(card.getByText("New link queued. The send is recorded below.")).toBeVisible();
  await expect(card.getByLabel("Link sends")).toContainText("new link sent by operator-qa@tryblueprint.local");
  await expect(card.getByLabel("Set-up link")).toContainText("It lapses");
  expect(posts).toEqual([`/api/admin/robot-team-access/${WAITING}/new-link`]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/robot-team-access-after-send-1440.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test("The staff pages share one nav, and the retired outreach address opens the jobs", async ({ page }) => {
  const errors = await blockOutside(page);
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (url.pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (url.pathname === "/api/admin/jobs") return route.fulfill({ json: { jobs: [], nextCursor: null } });
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  // The outreach page was removed (owner, 2026-12-11); an old bookmark lands on the jobs, never a 404.
  await page.goto("/admin/outreach");
  await expect(page).toHaveURL(/\/admin\/jobs$/);
  await expect(page.getByRole("heading", { level: 1, name: "Jobs" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Staff pages" });
  await expect(nav.getByRole("link")).toHaveText(["Jobs", "Companies", "Numbers"]);
  await expect(nav.getByRole("link", { name: "Jobs" })).toHaveAttribute("aria-current", "page");
  // No public header or footer on a staff page, and nothing wider than a phone.
  await expect(page.getByRole("link", { name: "Find jobs" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});
