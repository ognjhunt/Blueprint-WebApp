/**
 * The kind of robot a site wants (owner, 2026-12-01, "lets go with your recs"; `client/src/lib/robotPreference.ts`), end to
 * end on the core journey's harness (real handlers, Firebase emulators, scripted passes, an outbox that never sends).
 *
 * Three made-up approved companies publish a deployment offer for every kind of job: one uses a humanoid on wheels, one a
 * fixed arm, one names no robot. A synthetic site posts a described job from the start form with "Humanoid on wheels"
 * picked under "Add details", and proves it by the link we emailed. Then: the humanoid company's offer and the one that
 * names no robot (unknown on robots, its card saying "Robots not listed.", owner 2026-12-02) are the site's offers that
 * fit, never the arm's; Find jobs marks the job "Fits your offer" by the same rule; the company's job page says
 * "Robot wanted: Humanoid on wheels" with the site's other answers, and its card says it among its key facts. A second job
 * with no preference still fits every offer. The site changes its choice in Job settings and the offers follow.
 *
 * Screens (deviceScaleFactor 1) into `test-results/robotpref/`: the start form with Add details open at 1280 and 390, and
 * the company's job page showing the preference.
 */
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, companyBrowser, csrf, jobOf, localOnly } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { approvedCompany, proveByEmail, qaCompany, saveOffer, siteOffers, type QaCompany, type Site } from "./qa-e-helpers";

test.describe.configure({ mode: "serial", timeout: 600_000 });
const OUT = path.join(process.cwd(), "test-results", "robotpref");
fs.mkdirSync(OUT, { recursive: true });
const stamp = String(Date.now()).slice(-6);
const octet = (Number(stamp.slice(-2)) % 200) + 20;
const missing: string[] = [];
const companies: Record<"wheels" | "arm" | "quiet", QaCompany> = {} as never;
const sites: Record<"wants" | "any", Site> = {} as never;
const TASK = "Stack sealed cartons onto pallets at the end of our packing line. Cartons weigh about 12 kg and arrive eight a minute.";

/** A site posts its job from the start form in its own browser; `robots` are picked under "Add details" first. */
async function postJob(browser: import("@playwright/test").Browser, n: number, robots: string[], shots = false): Promise<Site> {
  const ip = `10.33.${n + 1}.${octet}`;
  const email = `site-rp-${n}-${stamp}@example.test`;
  const address = `${410 + n} Testfield Pkwy, Columbus, OH, USA`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(TASK);
  await pickSitePlace(page, address, { country: "US", city: "Columbus", state: "OH" });
  await page.locator("#start-email").fill(email);
  if (robots.length) {
    await page.locator("summary", { hasText: "Add details" }).click();
    const group = page.getByRole("group", { name: "Kind of robot (optional)" });
    await expect(group.getByRole("checkbox", { name: "Any kind of robot" })).toBeChecked();
    for (const name of robots) await group.getByRole("checkbox", { name, exact: true }).check();
    await expect(group.getByRole("checkbox", { name: "Any kind of robot" })).not.toBeChecked();
    if (shots) await formShots(page);
  }
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const response = await answered;
  expect(response.status(), await response.text().catch(() => "")).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  return { n, email, place: address, task: TASK, ip, context, page, jobUrl, ...jobOf(jobUrl) };
}

/** The start form with "Add details" open and a kind picked, at 1280 and 390 wide, the whole form. */
async function formShots(page: Page) {
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(OUT, `start-form-add-details-${width}.png`), fullPage: true, animations: "disabled" });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

test("companies publish offers with different robots", async ({ request }) => {
  for (const word of ["wheels", "arm", "quiet"] as const) {
    companies[word] = qaCompany(`rp${word}`, stamp);
    await approvedCompany(request, companies[word]);
  }
  const every = [...PILOT_OFFER_JOB_TYPES];
  expect((await saveOffer(request, companies.wheels, { kinds: every, robots: { kinds: ["humanoid_wheeled"], models: [] } })).status).toBe(200);
  expect((await saveOffer(request, companies.arm, { kinds: every, robots: { kinds: ["arm"], models: [] } })).status).toBe(200);
  expect((await saveOffer(request, companies.quiet, { kinds: every })).status).toBe(200);
});

test("a site posts a job wanting a humanoid on wheels, and another wanting any kind", async ({ browser, request }) => {
  sites.wants = await postJob(browser, 1, ["Humanoid on wheels"], true);
  sites.any = await postJob(browser, 2, []);
  for (const site of [sites.wants, sites.any]) await proveByEmail(request, site);
  expect(missing).toEqual([]);
});

test("an offer that lists other kinds does not fit a job with a preference; one that lists none does, flagged", async () => {
  const names = async (site: Site) => ((await siteOffers(site))?.offers ?? []).map(offer => offer.company.name).sort();
  expect(await names(sites.wants)).toEqual([companies.quiet.name, companies.wheels.name].sort());
  expect(((await siteOffers(sites.wants))?.offers ?? []).find(offer => offer.company.name === companies.quiet.name)?.unknown)
    .toEqual(["robot"]);
  expect(await names(sites.any)).toEqual([companies.arm.name, companies.quiet.name, companies.wheels.name].sort());
  // The site's own page shows the offers that fit, the one that names no robot saying so, and not the arm's.
  const page = sites.wants.page;
  await page.goto(sites.wants.jobUrl, { waitUntil: "networkidle" });
  await expect(page.getByText(companies.wheels.name).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(companies.quiet.name).first()).toBeVisible();
  await expect(page.getByText("Robots not listed.").first()).toBeVisible();
  await expect(page.getByText(companies.arm.name)).toHaveCount(0);
  // "What companies read" shows the preference with the site's words.
  const read = page.getByRole("region", { name: "What companies read" });
  await expect(read.getByText("Robot wanted", { exact: true })).toBeVisible();
  await expect(read.getByText("Humanoid on wheels", { exact: true })).toBeVisible();
});

test("Find jobs marks the job \"Fits your offer\" by the same rule", async ({ request }) => {
  const fits = async (company: QaCompany) => {
    const response = await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${company.token}` } });
    expect(response.ok()).toBe(true);
    const items = ((await response.json()) as { items: Array<Record<string, any>> }).items;
    return Object.fromEntries([sites.wants, sites.any].map(site => [site === sites.wants ? "wants" : "any",
      items.find(item => item.id === site.requestId)?.offerFit ?? null]));
  };
  expect(await fits(companies.wheels)).toEqual({ wants: "fits", any: "fits" });
  expect(await fits(companies.arm)).toEqual({ wants: null, any: "fits" });
  expect(await fits(companies.quiet)).toEqual({ wants: "fits", any: "fits" });
});

test("the company reads \"Robot wanted: Humanoid on wheels\" on the job's page and its card, only where the site chose", async ({ browser }) => {
  const { context, page } = await companyBrowser(browser, companies.arm, missing, sites.wants.requestId,
    { viewport: { width: 1280, height: 900 }, acceptTerms: false });
  const glance = page.getByRole("region", { name: "At a glance" });
  await expect(glance.getByText("Robot wanted", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(glance.getByText("Humanoid on wheels", { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(OUT, `company-job-page-${width}.png`), fullPage: true, animations: "disabled" });
    await glance.screenshot({ path: path.join(OUT, `company-job-at-a-glance-${width}.png`), animations: "disabled" });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  // The job with no preference says nothing about robots.
  await page.goto(`/jobs/${sites.any.requestId}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "At a glance" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "At a glance" }).getByText(/Robots? wanted/)).toHaveCount(0);
  // Find jobs: the card's key facts.
  await page.goto("/contact/robot-team", { waitUntil: "networkidle" });
  const wantsCard = page.locator(`li#job-${sites.wants.requestId}`);
  await expect(wantsCard.locator("dl[aria-label='Key facts']")).toContainText("Robot wanted", { timeout: 60_000 });
  await expect(wantsCard.locator("dl[aria-label='Key facts']")).toContainText("Humanoid on wheels");
  await expect(page.locator(`li#job-${sites.any.requestId}`)).not.toContainText(/Robots? wanted/);
  await wantsCard.screenshot({ path: path.join(OUT, "company-find-jobs-card-1280.png"), animations: "disabled" });
  await context.close();
  expect(missing).toEqual([]);
});

test("the site changes its choice in Job settings, and the offers that fit follow", async () => {
  const site = sites.wants;
  const save = async (robotKinds: string[]) => {
    const response = await site.context.request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(site.token)}/robot-kinds`,
      { headers: await csrf(site.context.request), data: { robotKinds } });
    return { status: response.status(), body: await response.json().catch(() => null) };
  };
  expect((await save(["bipedal"])).status).toBe(400);
  // Through the page: Job settings, "Kind of robot", pick the fixed arm, clear the humanoid, Save.
  const page = site.page;
  await page.goto(`${site.jobUrl}#settings`, { waitUntil: "networkidle" });
  const robots = page.locator("details#job-robot-preference");
  await robots.locator("summary").click();
  const group = robots.getByRole("group", { name: "Kind of robot (optional)" });
  await expect(group.getByRole("checkbox", { name: "Humanoid on wheels", exact: true })).toBeChecked();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: path.join(OUT, "site-job-settings-kind-of-robot-1280.png"), fullPage: true, animations: "disabled" });
  await group.getByRole("checkbox", { name: "Fixed robot arm", exact: true }).check();
  await group.getByRole("checkbox", { name: "Humanoid on wheels", exact: true }).uncheck();
  await robots.getByRole("button", { name: "Save" }).click();
  await expect(robots.getByRole("status")).toContainText("Saved.");
  const names = async () => ((await siteOffers(site))?.offers ?? []).map(offer => offer.company.name).sort();
  expect(await names()).toEqual([companies.arm.name, companies.quiet.name].sort());
  // Back to any kind: every offer fits again.
  expect((await save([])).status).toBe(200);
  expect(await names()).toEqual([companies.arm.name, companies.quiet.name, companies.wheels.name].sort());
});
