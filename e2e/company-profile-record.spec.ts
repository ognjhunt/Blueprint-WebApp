import { expect, test, type Page } from "@playwright/test";

/**
 * A deployment company's public page (spec 2026-12-09, "Company profile"), built from the block types: one profile with a
 * full record and every statement made, one with no record and nothing stated, each at 390 and 1280 px wide. The profile
 * API is mocked; no request leaves the browser. Invented names only. With `COMPANY_PROFILE_SHOTS` set to a folder, a
 * full-page screenshot of each is saved there for the owner to look at.
 */
const SLUG = `c-${"7".repeat(20)}`;
const SHOTS = process.env.COMPANY_PROFILE_SHOTS;

test.use({ deviceScaleFactor: 2 });

const BASE = { name: "Quillfield Mobile Manipulation Cooperative of the Upper Midwest", website: "https://quillfield-robots.example",
  domainChecked: true, listed: true, kinds: ["transport", "machine_tending", "palletizing", "sorting"], states: ["OH", "MI", "IN", "KY", "PA"],
  robots: { kinds: ["mobile_arm", "arm"], models: ["Example Arm 7", "Rover Base 2"] } };
const ITEM = { weeks: 8, robots: 2, recorded: [] as string[] };
const FULL = { ...BASE,
  pastWork: [
    { kind: "transport", robot: "mobile_arm", year: 2025, line: "Totes from a picking line to outbound carts at a regional warehouse, across two shifts, handed over at the dock doors.", url: "https://quillfield-robots.example/work/totes" },
    { kind: "machine_tending", robot: "arm", year: 2024, line: "Blanks into a press brake and finished parts onto a rack, one shift.", url: null },
  ],
  onBlueprint: { introductions: 14, visits: 9, deployments: 4 },
  record: { meetings: 14, visits: 9, deployments: 6, reachedWorking: 5, workingPast90: 3, finishedAsAgreed: 1, stoppedEarly: 1,
    typicalDaysToWorking: 12, successRuleMet: { n: 4, m: 5 }, wouldWorkAgain: { n: 2, m: 3 } },
  deployments: { count: 3, items: [
    { ...ITEM, kind: "transport", agreedMonth: "2026-10", status: "doing_the_job",
      latestMark: { by: "site", state: "robot_working", atIso: "2026-10-20T00:00:00.000Z" } },
    { ...ITEM, kind: "palletizing", weeks: 6, robots: 1, agreedMonth: "2026-05", status: "finished_as_agreed" },
    { ...ITEM, kind: "sorting", robots: 1, agreedMonth: "2026-04", status: "stopped_early",
      latestMark: { by: "company", state: "robot_stopped", atIso: "2026-05-02T00:00:00.000Z" },
      recorded: ["The site recorded: The robot could not do the job well enough.", "The company recorded: The job or the site's needs changed."] },
  ] },
  standsBehind: { insurance: { validTo: "2099-06" }, riskAssessment: "own_staff",
    ifItStops: { answer: "within_2_hours", onSite: "next_working_day", pay: "not_for_stopped_days" }, remoteOperation: "when_stuck", footage: "kept_for_job" } };
const BARE = { ...BASE, name: "Larkspur Robotics", pastWork: [], onBlueprint: { introductions: 0, visits: 0, deployments: 0 }, standsBehind: {} };

async function openProfile(page: Page, profile: object, width: number) {
  const errors: string[] = [];
  page.on("pageerror", error => { if (!/^Failed to construct 'WebSocket'/.test(error.message)) errors.push(error.message); });
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (url.pathname === `/api/public/companies/${SLUG}`) return route.fulfill({ json: { profile } });
    if (url.pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    return route.continue();
  });
  await page.goto(`/companies/${SLUG}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return errors;
}

/**
 * The pictures, only with `COMPANY_PROFILE_SHOTS` set. On a phone the next-step bar sticks to the bottom of the screen, so a
 * full-page capture would paint it over the middle of the page: the first screen is saved as a phone shows it, and the
 * full page with the window as tall as the page, where the bar rests at its end and covers nothing.
 */
async function capture(page: Page, name: string, width: number) {
  if (!SHOTS) return;
  if (width < 600) {
    await page.screenshot({ path: `${SHOTS}/${name}-${width}-first-screen.png` });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
    return;
  }
  await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
}

/** Nothing on the page is wider than the window. */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const width of [390, 1280]) {
  test(`a full record and every statement, at ${width} px`, async ({ page }) => {
    const errors = await openProfile(page, FULL, width);
    const record = page.getByRole("region", { name: "Track record on Blueprint" });
    await expect(record).toContainText("Recorded on Blueprint");
    await expect(record).toContainText("Typically working 12 days after terms are agreed");
    await expect(record).toContainText("4 of 5");
    await expect(record).toContainText("2 of 3");
    await expect(record).not.toContainText("Shown once 3 sites have answered.");
    await expect(page.getByRole("region", { name: "Insurance, safety, repairs and cameras" })).not.toContainText("Not stated");
    await expect(page.getByRole("complementary", { name: "Next step" }).getByRole("link")).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText(/pilot|\$/i);
    await noSidewaysScroll(page);
    await capture(page, "company-profile-full", width);
    expect(errors).toEqual([]);
  });

  test(`no record and nothing stated, at ${width} px`, async ({ page }) => {
    const errors = await openProfile(page, BARE, width);
    const record = page.getByRole("region", { name: "Track record on Blueprint" });
    await expect(record).toContainText("Meetings agreed");
    await expect(record).not.toContainText("Stopped early");
    await expect(record).not.toContainText("Shown once 3 sites have answered.");
    await expect(page.getByRole("region", { name: "Insurance, safety, repairs and cameras" }).getByText("Not stated")).toHaveCount(5);
    await noSidewaysScroll(page);
    await capture(page, "company-profile-bare", width);
    expect(errors).toEqual([]);
  });
}
