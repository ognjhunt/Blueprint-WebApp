/**
 * One email box on the sign-in page, in a browser on a phone (owner-approved 2026-11-30; friction audit S2-4, X2-5).
 *
 * A site that lost its job link and opened Sign in met "Email me a sign-in link", which only ever emailed an approved
 * deployment company: it typed its address there and got nothing, and its own "Lost your job link?" box sat about
 * 1,000 px down at 390 px. Now the first box is "Your email" and "Email me a link", on the first screen, and the server
 * sends whatever the address holds: a site's address its "Your jobs" email, an approved company's address its sign-in
 * link, and any other address nothing. The page's answer, its status and its time are the same for each.
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`). Synthetic data only.
 * Screenshots: `QA_EVIDENCE_DIR` when a run sets it, else Playwright's own results folder.
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import path from "node:path";
import { ORIGIN, localOnly, outboxTo } from "./helpers/journey";
import { approvedCompany, postDescribed, qaCompany, until } from "./helpers/describedJobs";
import { EMAIL_ME_A_LINK_ANSWER } from "../client/src/lib/emailMeALink";

const SHOTS = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "sign-in-one-box");
const PHONE = { width: 390, height: 844 };

/** The sign-in page in a fresh phone browser; the box is checked to be the first thing on its first screen. */
async function signInPage(browser: Browser, missing: string[], ip: string) {
  const context = await browser.newContext({ viewport: PHONE, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  const page = await context.newPage();
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  return { context, page };
}

/**
 * Press "Email me a link" for `email` and return what the page said and how the server answered. The harness serves
 * every client from one loopback address, so the client's limit (five asks a minute, shared with the company's apply
 * and sign-in routes) can be spent by an earlier spec of the same run: then the press waits it out once and asks again.
 */
async function ask(page: Page, email: string) {
  await page.getByLabel("Your email").fill(email);
  for (let attempt = 0; ; attempt += 1) {
    const started = Date.now();
    const answered = page.waitForResponse(response => new URL(response.url()).pathname === "/api/robot-team-access/email-link");
    await page.getByRole("button", { name: "Email me a link" }).click();
    const response = await answered;
    const ms = Date.now() - started;
    if (response.status() === 429 && attempt === 0) {
      await page.waitForTimeout((Number(response.headers()["retry-after"] ?? "60") + 1) * 1000);
      continue;
    }
    // The status is a live region from the start (Login.tsx), empty until the answer is in: wait for its words.
    const status = page.locator("form.auth-link-form").getByRole("status");
    await expect(status).not.toHaveText("");
    const said = await status.innerText();
    return { status: response.status(), body: await response.text(), said, ms };
  }
}

/** The emails to `email` queued since `before` (the ids it held then): the outbox is not listed in the order it was queued. */
const newKinds = async (request: Parameters<typeof outboxTo>[0], email: string, before: ReadonlySet<string>) =>
  (await outboxTo(request, email)).filter(row => !before.has(row.idempotencyKey)).map(row => row.kind).sort();
const idsTo = async (request: Parameters<typeof outboxTo>[0], email: string) =>
  new Set((await outboxTo(request, email)).map(row => row.idempotencyKey));

test.use({ viewport: PHONE });

test("one box on Sign in: a site gets its jobs, a company its sign-in link, anyone else nothing, with one answer", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now()).slice(-8);
  const missing: string[] = [];
  const site = await postDescribed(browser, missing, { n: 83, stamp, place: "Dayton, Ohio", viewport: PHONE,
    task: "Pick each tote off the end of the conveyor and set it on the cart beside it." });
  await site.context.close();
  const company = qaCompany("larkspur", stamp);
  await approvedCompany(request, company);
  const nobody = `nobody-${stamp}@example.test`;

  // The first screen at 390 px: "Your email" and "Email me a link" lead; no second box for a lost job link.
  const first = await signInPage(browser, missing, "10.5.83.1");
  const field = first.page.getByLabel("Your email");
  const press = first.page.getByRole("button", { name: "Email me a link" });
  await expect(field).toBeVisible({ timeout: 30_000 });
  const pressBox = await press.boundingBox();
  expect(pressBox!.y + pressBox!.height).toBeLessThanOrEqual(PHONE.height);
  expect((await field.boundingBox())!.y).toBeLessThan(pressBox!.y);
  await expect(first.page.getByRole("button", { name: "Email me links to my jobs" })).toHaveCount(0);
  await expect(first.page.getByRole("button", { name: "Email me a sign-in link" })).toHaveCount(0);
  await expect(first.page.getByRole("heading", { name: "Sign in with a password or Google" })).toBeVisible();
  expect(await first.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await first.page.screenshot({ path: path.join(SHOTS, "sign-in-one-box-390.png"), fullPage: false });

  // The site that lost its link: the address it posted with.
  const siteBefore = await idsTo(request, site.email);
  const bySite = await ask(first.page, site.email);
  await first.page.screenshot({ path: path.join(SHOTS, "sign-in-one-box-asked-390.png"), fullPage: false });
  await first.context.close();
  // The job is listed as it is posted (owner, 2026-12-02), so an offer-fits notice may reach the site meanwhile: the press
  // itself is judged by what it sends, its jobs.
  const siteKinds = (await until(() => newKinds(request, site.email, siteBefore), kinds => kinds.includes("your_jobs"), 60))
    .filter(kind => kind !== "site_offers_fit");

  // An approved deployment company.
  const second = await signInPage(browser, missing, "10.5.83.2");
  const companyBefore = await idsTo(request, company.email);
  const byCompany = await ask(second.page, company.email);
  await second.context.close();
  const companyKinds = await until(() => newKinds(request, company.email, companyBefore), kinds => kinds.length > 0, 60);

  // An address with neither.
  const third = await signInPage(browser, missing, "10.5.83.3");
  const byNobody = await ask(third.page, nobody);
  await third.context.close();
  await new Promise(resolve => setTimeout(resolve, 3_000));

  console.log(`ONE BOX answers: site ${bySite.status} in ${bySite.ms} ms, company ${byCompany.status} in ${byCompany.ms} ms, `
    + `neither ${byNobody.status} in ${byNobody.ms} ms; emails: site ${siteKinds.join(",")}, company ${companyKinds.join(",")}, `
    + `neither ${(await outboxTo(request, nobody)).length}`);
  for (const answer of [bySite, byCompany, byNobody]) {
    expect(answer.status).toBe(202);
    expect(answer.body).toBe(bySite.body);
    expect(answer.said).toBe(EMAIL_ME_A_LINK_ANSWER);
  }
  expect(siteKinds).toEqual(["your_jobs"]);
  expect(companyKinds).toEqual(["robot_team_sign_in_link"]);
  expect(await outboxTo(request, nobody)).toEqual([]);

  // The site's email opens the list of its jobs.
  const rows = await outboxTo(request, site.email);
  const list = /\/your-jobs\/[A-Za-z0-9_.-]+/.exec(rows.find(row => row.kind === "your_jobs")!.body)![0];
  const fourth = await signInPage(browser, missing, "10.5.83.4");
  await fourth.page.goto(`${ORIGIN}${list}`);
  await expect(fourth.page.getByRole("heading", { name: "Your jobs" })).toBeVisible({ timeout: 30_000 });
  await expect(fourth.page.getByRole("button", { name: /^Open: / })).toHaveCount(1);
  await fourth.context.close();
  expect(missing).toEqual([]);
});
