/**
 * Lane B, case 5: "Post my job" pressed twice, two requests in flight, a lost response, a second tab, a reload mid-step and
 * an expired link. Each ends with exactly one job, one first email, and a screen that says where the job stands.
 */
import { test, expect, type Page } from "@playwright/test";
import { ORIGIN, jobRecord, outbox, outboxTo, expiredOwnerToken } from "../helpers/journey";
import { approvedCompany, describedBody, postDescribed, dumpOutbox, emailedLink, jobsFor, laneIp, note, noteJob, shot, siteBrowser, siteEmail,
  tokenOfUrl, tokenPayload, waitAccess, type LaneCompany } from "./qa-b-helpers";
import { csrf } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";

test.describe.configure({ mode: "serial", timeout: 300_000 });
let companies: LaneCompany[] = [];
const TASK = "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.";

test.beforeAll(async ({ request }) => {
  companies = [await approvedCompany(request, "harrowgate", 41)];
});

async function fill(page: Page, email: string) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(TASK);
  await page.locator("#start-location").fill("Toledo, Ohio");
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
}
const intakePosts = (page: Page, into: string[]) => page.on("request", request => {
  if (request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request") into.push(request.postData() ?? "");
});

/** One job for the address, one first email, and the job's id. */
async function expectOneJob(request: Parameters<typeof outbox>[0], email: string, caseName: string) {
  await expect.poll(() => jobsFor(request, email), { timeout: 15_000 }).toHaveLength(1);
  const [id] = await jobsFor(request, email);
  await expect.poll(async () => (await outbox(request, id)).filter(row => row.kind === "task_received").length, { timeout: 15_000 }).toBe(1);
  expect((await outboxTo(request, email)).filter(row => row.kind === "task_received")).toHaveLength(1);
  noteJob(caseName, id, "form:v7:us");
  return id;
}

test("a double click on Post my job: one request id, one job, one email", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("dblclick");
  const { context, page } = await siteBrowser(browser, laneIp(5, 1), missing);
  const posts: string[] = [];
  intakePosts(page, posts);
  await fill(page, email);
  await page.getByRole("button", { name: "Post my job", exact: true }).dblclick();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  note("5-double", `double click: ${posts.length} POST(s), request ids ${JSON.stringify([...new Set(posts.map(body => JSON.parse(body).requestId))])}`);
  expect(new Set(posts.map(body => JSON.parse(body).requestId)).size).toBe(1);
  await dumpOutbox(request, "5-double-click", [await expectOneJob(request, email, "5-double-click")]);
  await context.close();
  expect(missing).toEqual([]);
});

test("two requests in flight (a slow first answer and a second press; two racing requests by hand): one job, one email", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("inflight");
  const { context, page } = await siteBrowser(browser, laneIp(5, 2), missing);
  const posts: string[] = [];
  intakePosts(page, posts);
  await page.route(url => url.pathname === "/api/inbound-request", async route => {
    await new Promise(resolve => setTimeout(resolve, 3_000));
    await route.continue();
  });
  await fill(page, email);
  const button = page.getByRole("button", { name: "Post my job", exact: true });
  await button.click();
  await page.waitForTimeout(300);
  await shot(page, "5-in-flight-second-press");
  await button.click({ force: true, timeout: 2_000 }).catch(() => undefined);
  await page.keyboard.press("Enter").catch(() => undefined);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  note("5-double", `in flight: ${posts.length} POST(s)`);
  expect(new Set(posts.map(body => JSON.parse(body).requestId)).size).toBe(1);
  await dumpOutbox(request, "5-in-flight", [await expectOneJob(request, email, "5-in-flight")]);

  // Two identical requests sent at the same moment (a client that retried at once): one 201, one recovered 200.
  const raced = siteEmail("race");
  const body = describedBody({ email: raced, task: TASK });
  const headers = { ...await csrf(request), "X-Forwarded-For": laneIp(5, 3) };
  const answers = await Promise.all([0, 1, 2].map(() => request.post(`${ORIGIN}/api/inbound-request`, { headers, data: body })));
  const statuses = answers.map(answer => answer.status()).sort();
  note("5-double", `three racing identical requests: ${JSON.stringify(statuses)}`);
  expect(statuses.filter(status => status === 201)).toHaveLength(1);
  expect(statuses.every(status => status === 200 || status === 201)).toBe(true);
  const links = await Promise.all(answers.map(async answer => (await answer.json()).captureUrl));
  expect(new Set(links.map(link => tokenPayload(tokenOfUrl(link)).requestId)).size).toBe(1);
  await dumpOutbox(request, "5-race", [await expectOneJob(request, raced, "5-race")]);
  // The same address's next, different job from another network: do the racing copies count against its 15-minute limit?
  const next = await postDescribed(request, { email: raced, task: "Pick up each empty tote from the packing table and stack it on the return cart.",
    ip: laneIp(5, 7) }, "5-race-next");
  note("5-double", `a new job from the same address after three racing copies of one: ${next.status} ${next.body?.message ?? ""}`);
  await context.close();
  expect(missing).toEqual([]);
});

test("a lost response: the site presses again and lands on its one job", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("lost");
  const { context, page } = await siteBrowser(browser, laneIp(5, 4), missing);
  const posts: string[] = [];
  intakePosts(page, posts);
  let lost = 0;
  await page.route(url => url.pathname === "/api/inbound-request", async route => {
    if (lost === 0) {
      lost++;
      // The server takes the job; its answer never reaches the browser.
      const answered = await route.fetch();
      note("5-double", `the lost answer was ${answered.status()}`);
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  await fill(page, email);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForTimeout(2_000);
  await shot(page, "5-lost-response-screen");
  const screen = await page.locator("main").innerText().catch(() => "");
  note("5-double", `after the lost answer the screen says: ${screen.replace(/\s+/g, " ").slice(0, 600)}`);
  // The site presses again: whichever button the page offers.
  const again = page.getByRole("button", { name: /^(Post my job|Recover saved job|Try again)$/ }).first();
  await again.click();
  await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  expect(new Set(posts.map(body => JSON.parse(body).requestId)).size).toBe(1);
  expect(posts.length).toBe(2);
  const id = await expectOneJob(request, email, "5-lost-response");
  await shot(page, "5-lost-response-landed");
  await dumpOutbox(request, "5-lost-response", [id]);
  await context.close();
  expect(missing).toEqual([]);
});

test("a second tab and a reload mid-step: one job, and each tab says where it stands", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("twotabs-form");
  const { context, page } = await siteBrowser(browser, laneIp(5, 5), missing);
  const posts: string[] = [];
  context.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request") posts.push(request.postData() ?? "");
  });
  const second = await context.newPage();
  await fill(page, email);
  await second.goto("/contact/site-operator", { waitUntil: "networkidle" });
  // Tab one posts; the request is slow, and tab one reloads while it is in flight.
  await page.route(url => url.pathname === "/api/inbound-request", async route => {
    await new Promise(resolve => setTimeout(resolve, 2_500));
    await route.continue().catch(() => undefined);
  });
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "networkidle" });
  await shot(page, "5-reload-mid-post");
  const reloaded = (await page.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ");
  note("5-double", `reloaded mid-post: ${reloaded.slice(0, 500)}`);
  await second.waitForTimeout(1_500);
  await shot(second, "5-second-tab-after-first-posted");
  const secondText = (await second.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ");
  note("5-double", `second tab: ${secondText.slice(0, 500)}`);
  // Whatever each tab offers, pressing it again leads to the one job.
  for (const tab of [page, second]) {
    const offer = tab.getByRole("button", { name: /^(Recover saved job|Return to saved job|Post my job)$/ }).first();
    if (await offer.isVisible().catch(() => false)) {
      const label = await offer.innerText();
      await offer.click();
      await tab.waitForURL(/\/capture-upload\//, { timeout: 30_000 }).catch(() => undefined);
      note("5-double", `pressed "${label}" -> ${new URL(tab.url()).pathname.slice(0, 40)}`);
    }
  }
  await page.waitForTimeout(3_000);
  note("5-double", `second tab / reload: ${posts.length} POST(s), ids ${JSON.stringify([...new Set(posts.map(body => JSON.parse(body).requestId))])}`);
  const id = await expectOneJob(request, email, "5-second-tab-reload");
  await dumpOutbox(request, "5-second-tab-reload", [id]);
  // Reload on the taps step (or the job page): the same job.
  for (const tab of [page, second]) if (/\/capture-upload\//.test(tab.url())) {
    await tab.reload();
    expect(tokenPayload(tokenOfUrl(tab.url().split("?")[0])).requestId).toBe(id);
  }
  await context.close();
  expect(missing).toEqual([]);
});

test("an expired link: the page offers a new link by email, no new job, and the new link (emailed) posts the job", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("expired");
  const { context, page } = await siteBrowser(browser, laneIp(5, 6), missing);
  await fill(page, email);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const id = await expectOneJob(request, email, "5-expired-link");
  await page.goto(`/capture-upload/${expiredOwnerToken(id)}`);
  const ask = page.getByRole("button", { name: "Email me a new link" });
  await expect(ask).toBeVisible({ timeout: 30_000 });
  await shot(page, "5-expired-link-screen");
  await ask.click();
  await expect(page.getByText(/new one is on its way|on its way/i).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, "5-expired-link-sent");
  const fresh = await emailedLink(request, id, ["fresh_link"]);
  expect(tokenPayload(tokenOfUrl(fresh))).toMatchObject({ requestId: id, via: "email" });
  expect((await outbox(request, id)).filter(row => row.kind === "fresh_link").map(row => row.to)).toEqual([email]);
  // A second press within the hour: no second email.
  await page.reload();
  await page.getByRole("button", { name: "Email me a new link" }).click();
  await page.waitForTimeout(1_000);
  expect((await outbox(request, id)).filter(row => row.kind === "fresh_link")).toHaveLength(1);
  expect(await jobsFor(request, email)).toEqual([id]);
  // The fresh link went only to the address: opening it proves the poster and posts the job.
  await page.goto(fresh);
  await waitAccess(request, id, { listed: true });
  await expect.poll(async () => (await jobRecord(request, id)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  await dumpOutbox(request, "5-expired-link", [id]);
  await context.close();
  expect(missing).toEqual([]);
});
