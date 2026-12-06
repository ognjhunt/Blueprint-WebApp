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

test("The outreach page: AI-robot list tags, Web form and Would look, Add a company, and the counts by source", async ({ page }) => {
  const errors = await blockOutside(page);
  const row = (teamId: string, name: string, website: string, referenceGroup: string | null, outreach: Record<string, unknown> | null = null) =>
    ({ teamId, name, website, status: "prospect", outreach, flags: [], referenceGroup });
  const rows = [
    row("team-alpha-arms", "Alpha Arms", "https://alpha-arms.example", null),
    row("team-north-humanoid", "North Humanoid", "https://north-humanoid.example", "C"),
    row("team-quick-rent", "Quick Rent Robots", "https://quick-rent.example", "A", { contactedOn: "2026-12-05", channel: "web_form",
      messageVersion: "company-first.v1", goAheadEntryOn: "2026-12-05", answer: "would_look", nextStep: "Send a job that fits", nextStepOn: "2026-12-09",
      doNotContact: false, doNotContactSince: null, recordedBy: "operator-qa@tryblueprint.local", recordedAtIso: "2026-12-05T15:00:00.000Z" }),
  ];
  const posts: Array<{ path: string; body: unknown }> = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (url.pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (url.pathname === "/api/admin/robot-teams/outreach" && request.method() === "GET") {
      return route.fulfill({ json: { ok: true, rows, contacted: 1, doNotContact: 0 } });
    }
    if (url.pathname === "/api/admin/robot-teams/outreach/sources") {
      return route.fulfill({ json: { ok: true, counts: { applicationsBySource: { none: 3, "ref=meetup": 1 }, approvedBySource: { none: 2 },
        siteJobsBySource: { none: 4, "utm_source=linkedin|utm_campaign=dec": 1 } } } });
    }
    if (url.pathname === "/api/admin/robot-teams/outreach/companies" && request.method() === "POST") {
      const body = request.postDataJSON();
      posts.push({ path: url.pathname, body });
      rows.push(row("team-west-arms", body.name, "https://west-arms.example", null));
      return route.fulfill({ status: 201, json: { ok: true } });
    }
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/admin/outreach");
  const quick = page.getByLabel("Outreach for Quick Rent Robots", { exact: true });
  await expect(quick.getByText("AI-robot list A · Direct")).toBeVisible();
  await expect(quick.getByText("Would look", { exact: true }).first()).toBeVisible();
  await expect(quick.getByLabel("Channel")).toHaveValue("web_form");
  await expect(page.getByLabel("Outreach for Alpha Arms", { exact: true }).getByText(/AI-robot list/)).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Site jobs by source" })).toContainText("utm_source=linkedin|utm_campaign=dec");
  await page.getByLabel("Order").selectOption("list_first");
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: /Alpha Arms|North Humanoid|Quick Rent Robots/ }))
    .toHaveText(["Quick Rent Robots", "North Humanoid", "Alpha Arms"]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/outreach-1440.png`, fullPage: true });
  const form = page.getByRole("form", { name: "Add a company" });
  await form.getByLabel("Name").fill("West Arms");
  await form.getByLabel("Website").fill("west-arms.example");
  await form.getByRole("button", { name: "Add company" }).click();
  await expect(form.getByText("Added.")).toBeVisible();
  await expect(page.getByLabel("Outreach for West Arms", { exact: true })).toBeVisible();
  expect(posts).toEqual([{ path: "/api/admin/robot-teams/outreach/companies", body: { name: "West Arms", website: "west-arms.example" } }]);
  expect(errors).toEqual([]);
});
