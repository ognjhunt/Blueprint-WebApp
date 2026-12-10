import { expect, test, type Page } from "@playwright/test";

/**
 * The site profile at the top of the site block of the company's job page (spec 2026-12-09, "The site profile comes
 * back"): one job with a full site record, one with `siteRecord: null`, each at 390 and 1280 px wide. Signs in with the
 * operator QA bypass (`npm run qa:operator`). Every API the page reads is mocked; no request leaves the browser. Invented
 * words only. With `SITE_PROFILE_SHOTS` set to a folder, the site block (and at 1280 px the whole page) is saved there.
 */
const JOB = "job-site-profile";
const SHOTS = process.env.SITE_PROFILE_SHOTS;

test.use({ deviceScaleFactor: 2, serviceWorkers: "block" });

// No `wouldWorkAgain`: this build's server does not send the count.
const RECORD = { jobsPosted: 12, sinceIso: "2026-12", companiesMet: 14, visits: 6, deployments: 3, looksWithin: "three_days" }; // No month before the Terms that allow the record (fix wave 2).
const ITEM = {
  schemaVersion: "company_job_page.v1", id: JOB, title: "Totes from the conveyor to carts", taskFamily: "Transport",
  headline: "Move totes from the conveyor to carts", headlineFacts: ["Two shifts"], publishedAtIso: "2026-12-01T10:00:00.000Z",
  sentence: "Move totes from the end of the conveyor to the outbound carts by the dock doors.", jobFacts: [],
  country: "Columbus, Ohio, United States",
  fitSummary: [
    { key: "weight", label: "Weight", value: "5 to 15 kg (11 to 33 lb)", state: "stated" },
    { key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" },
    { key: "timing", label: "When", value: "Within three months", state: "stated" },
    { key: "funding", label: "Approval", value: "Yes, approved", state: "stated" },
    { key: "deciderRole", label: "Who you're talking to", value: "I decide", state: "stated" },
    { key: "peopleOnJob", label: "People on the job", value: null, state: "not_stated" },
    { key: "recording", label: "Recording at the work area", value: "Yes, with faces and screens kept out", state: "stated" },
    { key: "peopleNear", label: "People near the work", value: "Staff work alongside", state: "stated" },
    { key: "siteKind", label: "Kind of place", value: "Warehouse or distribution center", state: "stated" },
  ],
  simulationStatus: null, visitMustConfirm: ["How carts arrive, where they are staged and how full ones leave."],
  aboutSite: ["The site's name, street address and contact details come only when you and the site agree to meet.",
    "Answers questions from companies here, usually within a day.",
    "Clear floor by the work: About two parking spaces", "Power near the work: Higher-voltage power too (240-volt or three-phase)",
    "Network: Not sure"],
  video: { state: "none" }, described: true, videoAsk: { askedAtIso: null },
  simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" }, packetFacts: null, myAnswer: null,
  responseStatement: { version: "company-response-2026-11-12", text: "The site is told your answer." },
  validated: { emailVerified: true, approved: true, decider: "decide", wanted: "3_months", answered: 8, video: false },
  siteAgreed: 3, siteRecord: RECORD,
  siteHas: [{ item: "floor_space", label: "Floor space", has: "has" }, { item: "power", label: "Power", has: "has" },
    { item: "wifi", label: "Wi-Fi", has: "not_sure" }],
  moreFromSite: { siteRef: "s-fixture", others: 2, here: 2, elsewhere: 0, jobs: [
    { id: "job-other-1", headline: "Stack cases onto pallets", taskFamily: "Pallet handling", place: "Columbus, Ohio, United States", thumbnailUrl: null },
    { id: "job-other-2", headline: "Wrap full pallets", taskFamily: "Other", place: "Columbus, Ohio, United States", thumbnailUrl: null },
  ] },
};

async function openJob(page: Page, item: object, width: number): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", error => { if (!/^Failed to construct 'WebSocket'/.test(error.message)) errors.push(error.message); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (url.pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (url.pathname === "/api/analytics/ingest") return route.fulfill({ status: 204, body: "" });
    if (url.pathname === `/api/site-worlds/jobs/${JOB}`) return route.fulfill({ json: { item } });
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.goto(`/jobs/${JOB}`);
  await expect(page.getByRole("heading", { level: 1, name: "Move totes from the conveyor to carts" })).toBeVisible();
  return errors;
}

async function capture(page: Page, name: string, width: number) {
  if (!SHOTS) return;
  const profile = page.locator(".sp");
  await profile.scrollIntoViewIfNeeded();
  await profile.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
}

/** Nothing on the page is wider than the window. */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const width of [1280, 390]) {
  test(`a full site record, at ${width} px`, async ({ page }) => {
    const errors = await openJob(page, ITEM, width);
    const profile = page.locator(".sp");
    await expect(profile.getByRole("heading", { name: "A warehouse or distribution center in Columbus, Ohio, United States" })).toBeVisible();
    const record = profile.getByRole("region", { name: "This site on Blueprint" });
    for (const label of ["Jobs posted", "Companies met", "Site visits", "Deployments agreed"]) await expect(record).toContainText(label);
    await expect(record).not.toContainText(/would work with them again|Shown once/);
    await expect(profile).toContainText("On Blueprint since December 2026");
    // Only what the site has (fix wave 2): Wi-Fi, not sure, is said in the visit checks, not here.
    await expect(profile.getByRole("list", { name: "For your offer:" }).getByRole("listitem")).toHaveText(["Floor space: has it", "Power: has it"]);
    await expect(profile.getByRole("region", { name: "This site on Blueprint" })).toContainText("Counted since December 10, 2026, from what this site");
    await expect(profile.getByRole("region", { name: "This site's other jobs" })).toContainText("Stack cases onto pallets");
    await expect(page.getByText("This site has agreed 3 deployments through Blueprint")).toHaveCount(0);
    // The job and the response come first, then the site (polish round 1); each answer once.
    const order = await page.evaluate(() => {
      const top = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top;
      return { grid: top(".company-job-grid"), profile: top(".sp") };
    });
    expect(order.grid).toBeLessThan(order.profile);
    await expect(page.getByText("Staff work alongside", { exact: true })).toHaveCount(1);
    await expect(page.getByText(/not a permission\. Any recording is agreed/)).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText(/pilot|\$/i);
    await noSidewaysScroll(page);
    await capture(page, "site-profile", width);
    if (SHOTS && width === 1280) await page.screenshot({ path: `${SHOTS}/company-job-with-site-profile-1280.png`, fullPage: true });
    expect(errors).toEqual([]);
  });

  test(`no site record, at ${width} px`, async ({ page }) => {
    const errors = await openJob(page, { ...ITEM, siteRecord: null }, width);
    const profile = page.locator(".sp");
    await expect(profile.getByRole("region", { name: "This site on Blueprint" })).toHaveCount(0);
    await expect(profile).not.toContainText("Recorded on Blueprint");
    await expect(profile).toContainText("This site has agreed 3 deployments through Blueprint");
    await expect(profile.getByRole("region", { name: "The site" })).toContainText("Staff work alongside");
    await expect(profile.getByRole("region", { name: "The site" }).getByText("Not answered")).toHaveCount(1);
    await noSidewaysScroll(page);
    await capture(page, "site-profile-none", width);
    expect(errors).toEqual([]);
  });
}
