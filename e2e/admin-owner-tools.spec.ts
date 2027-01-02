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

test("Ownership and pilots shows request shares and ordered visit conversions without reading individual jobs", async ({ page }) => {
  const errors = await blockOutside(page);
  const periods: number[] = [];
  const jobs = {
    requests: 12, payment: { buy: 3, finance: 4, service: 2, flexible: 1, exploring: 0, suggested: 1, blank: 1 },
    nextStep: { trial: 4, proof: 3, proposal: 1, discuss: 1, alerts: 1, suggested: 0, blank: 2 },
    management: { fullshift: 5, team: 1, unsure: 0, blank: 1 }, ownerTrials: 3, managedTrials: 3,
    hire: { yes: 2, maybe: 3, no: 6, blank: 1 }, hireMonthly: { yes: { total: 5000, requests: 2 }, maybe: { total: 2400, requests: 2 } },
    outsideWork: { yes: 3, maybe: 2, no: 1, blank: 1 },
  };
  const reads: string[] = [];
  await page.route("**/api/**", async route => {
    const request = route.request(), url = new URL(request.url());
    const send = (json: object) => route.fulfill({ json });
    reads.push(url.pathname);
    if (url.pathname === "/api/csrf") return send({ csrfToken: "fixture" });
    if (url.pathname.endsWith("/staff/activity")) return send({ checks: 64, waitlisted: 15, verified: 0, qualified: 3 });
    if (url.pathname.endsWith("/staff/demand")) {
      const { days } = request.postDataJSON();
      periods.push(days);
      return send({ waitlist: {
        jobs, examples: { ...jobs, requests: 2, payment: { ...jobs.payment, buy: 1, finance: 1, service: 0, flexible: 0, suggested: 0, blank: 0 },
          management: { fullshift: 1, team: 0, unsure: 1, blank: 0 }, ownerTrials: 1, managedTrials: 0,
          hire: { yes: 0, maybe: 0, no: 0, blank: 2 }, hireMonthly: { yes: { total: 0, requests: 0 }, maybe: { total: 0, requests: 0 } },
          outsideWork: { yes: 0, maybe: 0, no: 0, blank: 2 },
          nextStep: { trial: 1, proof: 1, proposal: 0, discuss: 0, alerts: 0, suggested: 0, blank: 0 } },
        excluded: 1, qualified: { facilities: 3, managed: 2, managedTrials: 1 },
      }, visits: days === 30 ? null : {
        homeCheck: { eligible: 205, reached: 41 }, homeJoin: { eligible: 205, reached: 8 },
        checkJoin: { eligible: 50, reached: 9 }, formJoin: { eligible: 0, reached: 0 },
      } });
    }
    return route.fulfill({ status: 503, json: { error: "Unexpected fixture request" } });
  });
  await page.goto("/admin/jobs?view=demand");
  await expect(page.getByRole("button", { name: "Ownership and pilots", exact: true })).toHaveAttribute("aria-pressed", "true");
  const summary = page.getByLabel("Share of saved requests");
  await expect(summary).toContainText("41.7%");
  await expect(summary).toContainText("3 of 12 requests");
  await expect(page.getByText(/^The most they would pay/)).toHaveText("The most they would pay: $5,000 a month from 2 requests that said yes, and $2,400 from 2 that said maybe.");
  const visits = page.getByRole("table", { name: "Website conversion rates" });
  await expect(visits).toContainText("18%");
  await expect(visits).toContainText("—");
  await expect(visits).not.toContainText("NaN");
  for (const width of [1440, 820, 640, 390, 320]) {
    await page.setViewportSize({ width, height: 920 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (SHOTS) await page.screenshot({ path: SHOTS + "/ownership-" + width + ".png", fullPage: true });
  }
  await page.getByRole("button", { name: "Examples (2)" }).click();
  await expect(summary).toContainText("1 of 2 requests");
  await expect(page.getByText(/^The most they would pay/)).toHaveCount(0);
  await page.getByLabel(/Period for totals/).selectOption("30");
  await expect(page.getByText(/Website conversion rates are unavailable/)).toBeVisible();
  await expect(visits).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.poll(() => periods).toEqual([7, 30, 30]);
  expect(reads.filter(url => /staff\/(review|checks?)$/.test(url))).toEqual([]);
  expect(errors).toEqual([]);
});

test("The deployment queue is an explicit staff view and never puts a case in browser history", async ({ page }) => {
  const errors = await blockOutside(page);
  const views: string[] = [];
  const email = "review-fixture@example.test";
  const item = {
    id: "d".repeat(40), revision: 42, at: Date.UTC(2026, 11, 29), business: "contact-test", stage: "review",
    ready: true, outcome: "matched",
    request: {
      task: "Pack one pouch into each tray.", kind: "other", source: "self", firstRobot: true, payment: "buy",
      intent: "review", email, work: {
        task: "tray", item: "bag", feed: "separate", variation: ["pose"], finish: ["up", "single"],
        unit: "tray", units: 600, windowHours: 8, minimumSuccess: 95,
      },
    },
  };
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    const send = (json: object) => route.fulfill({ json });
    if (url.pathname === "/api/csrf") return send({ csrfToken: "fixture" });
    if (url.pathname.endsWith("/staff/activity")) return send({ checks: 4, waitlisted: 1, verified: 1, qualified: 0 });
    if (url.pathname.endsWith("/staff/checks")) {
      views.push("checks");
      return send({ rows: [], next: null });
    }
    if (url.pathname.endsWith("/staff/robot-reviews")) {
      views.push("reviews");
      return send({ items: [item] });
    }
    if (url.pathname.endsWith("/staff/robot-decision")) errors.push("Unrequested review action");
    return route.fulfill({ status: 503, json: { error: "No live API in fixture" } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/jobs");
  await expect(page.getByText("No checks found.")).toBeVisible();
  expect(views).toEqual(["checks"]);
  await page.getByRole("button", { name: "Deployment reviews" }).click();
  await expect(page).toHaveURL(/\/admin\/jobs\?view=reviews$/);
  const queue = page.getByRole("region", { name: "Deployment reviews" });
  await expect(page.getByLabel("Period for totals and ad performance")).toHaveCount(0);
  await queue.locator("summary").first().click();
  await expect(queue.getByText(email, { exact: false })).toBeVisible();
  await expect(queue.getByRole("button", { name: "Send reviewed job to Office" })).toBeDisabled();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 940 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (SHOTS) await page.screenshot({ path: SHOTS + "/reviews-" + width + ".png", fullPage: true });
  }
  const state = await page.evaluate(() => JSON.stringify([location.href, history.state, localStorage, sessionStorage]));
  expect(state).not.toContain(item.id);
  expect(state).not.toContain(email);
  await page.reload();
  await expect(queue.locator("summary").first()).toBeVisible();
  expect(views).toEqual(["checks", "reviews", "reviews"]);
  await page.getByRole("button", { name: "Job checks", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/jobs$/);
  await expect(page.getByText("No checks found.")).toBeVisible();
  await expect(queue).toHaveCount(0);
  expect(errors).toEqual([]);
});
