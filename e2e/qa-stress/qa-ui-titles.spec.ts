/**
 * Stress test 2026-11-29, J-23 (owner-approved): the company's job page and the deployment offer form say what they are
 * in the tab title and the description, never the home page's. Read in a browser, on the core journey's harness.
 * Synthetic addresses only (`@example.test`, client addresses 10.12.x.y).
 *
 * The page keeps index.html's own description tag and Helmet adds the page's, so the page's is the one Helmet marks.
 */
import { test, expect, type Page } from "@playwright/test";
import { localOnly, applyAndApprove, companyBrowser, type Company } from "../helpers/journey";

test.describe.configure({ timeout: 240_000 });

const stamp = String(Date.now()).slice(-6);
const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
const HOME_TITLE = "Blueprint | Post a job for robots.";

async function head(page: Page) {
  await expect.poll(() => page.title(), { timeout: 30_000 }).not.toBe(HOME_TITLE);
  return { title: await page.title(),
    descriptions: await page.locator('meta[name="description"]').evaluateAll(nodes => nodes.map(node => ({
      helmet: node.hasAttribute("data-rh"), content: node.getAttribute("content") }))) };
}

test("the company's job page and the offer form have their own title and description", async ({ browser, request, page }) => {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.12.90.${(Number(stamp.slice(-2)) % 200) + 20}` });
  await localOnly(page.context(), missing);
  await page.goto(`/jobs/qa-ui-title-${stamp}`);
  const job = await head(page);
  console.log(`job page: ${JSON.stringify(job)}`);
  expect(job.title).toBe("Job | Blueprint");
  expect(job.descriptions.filter(item => item.helmet).map(item => item.content))
    .toEqual(["One job a site posted on Blueprint. Approved deployment companies see the site's description and answers, and can apply."]);

  const company: Company = { email: `co-ui-title-${stamp}@titles-robotics.example.test`, name: `Titles Robotics ${letters(stamp)}`,
    website: "https://titles-robotics.example.test", contact: "Robin Title", password: "lane-ui-company-pass",
    ip: `10.12.91.${(Number(stamp.slice(-2)) % 200) + 20}` };
  await applyAndApprove(request, company);
  const signedIn = await companyBrowser(browser, company, missing, `qa-ui-title-${stamp}`, { viewport: { width: 1280, height: 900 } });
  await signedIn.page.goto("/settings/deployment-offer");
  await expect(signedIn.page.getByRole("heading", { level: 1, name: "Your deployment offer" })).toBeVisible({ timeout: 30_000 });
  const offer = await head(signedIn.page);
  console.log(`offer form: ${JSON.stringify(offer)}`);
  expect(offer.title).toBe("Your deployment offer | Blueprint");
  expect(offer.descriptions.filter(item => item.helmet).map(item => item.content))
    // Up to three offers since 2026-11-30 (owner; d44579e56 "A deployment company can publish up to three offers"). Until then
    // the description named "one deployment offer" (stress3 site, 2026-12-01).
    .toEqual(["Your company's deployment offers, up to three: the kinds of job each takes, where it works and its own terms. A site whose job fits one sees it on its job page."]);
  await signedIn.context.close();
  expect(missing).toEqual([]);
});
