/**
 * What a site presses first is on its first screen at 390 x 844 (owner, 2026-11-30; friction audit round 2, S2-8 and
 * S2-6), in a real browser: only layout can show it.
 *
 * - The start form, empty: "Post my job" was below the fold (top 1181 px at 390). "What helps" and the worked example
 *   fold into one quiet line under the description box, "What helps ›", which opens them in place; the placeholder is
 *   short. The recorded agreement sentence under the button stays word for word.
 * - The site's job page: inside Applicants, what waits on the site (an application to Accept, a question to Reply to, a
 *   company that sent its offer, which applied) came after a six-step stepper, a comparison table and the companies
 *   already met (Reply at 1661 px, Accept at 2060 px). It comes first now. The company that sent its offer is one card
 *   there, with its offer's terms and the one button "Agree to meet", and is not listed again among the offers
 *   (walk 2026-12-02, F3: it showed twice, with Accept and with "Agree to meet").
 *
 * Each test writes what it measured (top and bottom of each press, in CSS pixels at 390 x 844, scrolled to the top) to
 * `fold.json` beside its screenshots. Synthetic data only; client addresses 10.64.x.y.
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { applicants, deliverOutbox, jobOf, jobRecord, localOnly, openEmailedLink, autoSend } from "./helpers/journey";
import { approvedCompany, companyAnswer, companyPilotPress, qaCompany, saveOffer } from "./helpers/describedJobs";
import { SITE_START_CONSENT_DESCRIBED_V11 } from "../client/src/lib/siteStartConsent";
import { pickSitePlace } from "./helpers/sitePlace";

const PHONE = { width: 390, height: 844 };
const stamp = String(Date.now());
const ip = (n: number) => `10.64.${(Number(stamp.slice(-3)) % 200) + 20}.${n}`;

type Box = { top: number; bottom: number } | null;
async function boxOf(page: Page, locator: ReturnType<Page["locator"]>): Promise<Box> {
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = await locator.first().boundingBox().catch(() => null);
  return box ? { top: Math.round(box.y), bottom: Math.round(box.y + box.height) } : null;
}
function record(name: string, measured: Record<string, unknown>) {
  fs.writeFileSync(test.info().outputPath(`${name}.json`), `${JSON.stringify(measured, null, 2)}\n`);
  console.log(`FOLD ${name} ${JSON.stringify(measured)}`);
}

test.use({ viewport: PHONE, deviceScaleFactor: 1 });

test("the empty start form shows the description box above the fold at 390 x 844, Post my job further down, with what helps one line away", async ({ page }) => {
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  const post = page.getByRole("button", { name: "Post my job", exact: true });
  await expect(post).toBeVisible();
  const box = page.getByLabel("Describe the job");
  const measured = { postMyJob: await boxOf(page, post), email: await boxOf(page, page.locator("#start-email")),
    describe: await boxOf(page, box), pageHeight: await page.evaluate(() => document.documentElement.scrollHeight),
    placeholder: await box.getAttribute("placeholder") };
  await page.screenshot({ path: test.info().outputPath("start-empty-390.png") });
  await page.screenshot({ path: test.info().outputPath("start-empty-390-full.png"), fullPage: true });
  record("start-form", measured);
  // Owner, 2026-12-16 (the approved mockup): the estimate and the companies come between the description and the post
  // panel, so "Post my job" is below the fold by design now. The description box is still on the first screen.
  expect(measured.describe!.bottom).toBeLessThanOrEqual(PHONE.height);
  expect(measured.postMyJob!.top).toBeGreaterThan(measured.describe!.bottom);
  // The placeholder is short; the four helps and the worked example open in place from one quiet line.
  expect(measured.placeholder).toBe("What should the robot do?");
  const helps = page.getByRole("list", { name: "What helps" });
  await expect(helps).toBeHidden();
  await page.getByText("What helps", { exact: true }).click();
  await expect(helps.getByRole("listitem")).toHaveCount(4);
  await expect(page.locator(".dj-describe-example figcaption")).toHaveText("Example");
  await expect(page.locator(".dj-describe-example blockquote")).toContainText("Pick up each sealed carton");
  await page.screenshot({ path: test.info().outputPath("start-what-helps-open-390.png"), fullPage: true });
  // The recorded agreement sentence under the button, word for word.
  await expect(page.locator("[data-consent-line]")).toHaveText(SITE_START_CONSENT_DESCRIBED_V11);
  expect(missing).toEqual([]);
});

test("inside Applicants, an application to Accept, a question to Reply to and a sent offer come first at 390", async ({ page, request }) => {
  test.setTimeout(300_000);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": ip(1) });
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill("Pick up each sealed carton from the end of the conveyor and place it on the cart beside it. About 200 an hour.");
  await page.locator("#start-location").fill(`Quillfeather Harbour ${stamp}, Dockside`);
  await page.locator("#start-email").fill(`site-fold-${stamp}@example.test`);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const { requestId } = jobOf(jobUrl);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  // The site opens the emailed link in this browser: the job is listed and this browser presses as the site.
  await openEmailedLink(page.context(), request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);

  const [elm, ash, oak, fir, birch] = ["elm", "ash", "oak", "fir", "birch"].map((word, index) => {
    const company = qaCompany(word, stamp);
    company.ip = ip(10 + index);
    return company;
  });
  for (const company of [elm, ash, oak, fir, birch]) await approvedCompany(request, company);
  await autoSend(request);
  // Elm applies, and the site accepts it: a company already met.
  expect((await companyAnswer(request, elm, requestId, "interested", "We move cartons like these.")).status).toBe(200);
  await page.goto(jobUrl, { waitUntil: "networkidle" });
  const elmItem = applicants(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name: elm.name, exact: true }) });
  await elmItem.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(elmItem.getByRole("status")).toContainText(/We are emailing you/, { timeout: 30_000 });
  expect((await jobRecord(request, requestId)).introductions).toHaveLength(1);
  // Made once the company's email goes: the site's page then shows Elm's contact details.
  await expect.poll(async () => { await deliverOutbox(request); await page.reload({ waitUntil: "networkidle" });
    return (await elmItem.textContent().catch(() => "")) ?? ""; }, { timeout: 60_000 }).toContain(elm.email);
  // Then a question, a Not a fit, an application, and an offer sent to the job (its Apply under the response line).
  expect((await companyAnswer(request, ash, requestId, "needs_something", "Is the cart always parked in the same spot?",
    { question: "Is the cart always parked in the same spot?" })).status).toBe(200);
  expect((await companyAnswer(request, oak, requestId, "declined", "Our arms lift at most 5 kg; these cartons are heavier.")).status).toBe(200);
  expect((await companyAnswer(request, fir, requestId, "interested", "We move cartons like these at two sites.")).status).toBe(200);
  expect((await saveOffer(request, birch, { kinds: ["pick_and_place"] })).status).toBe(200);
  expect((await companyPilotPress(request, birch, requestId, "offer")).status).toBe(200);

  await page.goto(jobUrl, { waitUntil: "networkidle" });
  const section = applicants(page);
  const item = (name: string) => section.getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(item(fir.name).getByRole("button", { name: "Accept", exact: true })).toBeVisible({ timeout: 30_000 });
  // One card for the company that sent its offer: under Applicants, with "Agree to meet" and no Accept (F3), tagged
  // for what it did (S2), and not among the offers that fit.
  await expect(item(birch.name).getByRole("button", { name: "Agree to meet", exact: true })).toBeVisible();
  // Beside it, apart from the sentence about exchanging details (first-yes design, 2026-12-14).
  await expect(item(birch.name).getByText("You haven't committed to a deployment.", { exact: true })).toBeVisible();
  await expect(item(birch.name).getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);
  await expect(item(birch.name).getByText("Sent its offer", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: birch.name, exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Agree to meet", exact: true })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Deployment offers that fit your job" })
    .getByText("The offer that fits your job is shown under Applicants.")).toBeVisible();
  await expect(item(elm.name)).toContainText(elm.email);
  await page.waitForTimeout(500);
  const measured = {
    firAccept: await boxOf(page, item(fir.name).getByRole("button", { name: "Accept", exact: true })),
    sentOfferAccept: await boxOf(page, item(birch.name).getByRole("button", { name: "Agree to meet", exact: true })),
    reply: await boxOf(page, item(ash.name).getByText("Reply", { exact: true })),
    // The steps sit in the page's "Job progress" column (Bench, 2026-12-11), after the sections on a phone.
    stepper: await boxOf(page, page.getByRole("list", { name: "Where your job stands" })),
    compare: await boxOf(page, section.getByRole("region", { name: "Compare applicants" })),
    companyMet: await boxOf(page, item(elm.name)),
    acceptThisOffer: await boxOf(page, page.getByRole("button", { name: "Agree to meet", exact: true })),
    pageHeight: await page.evaluate(() => document.documentElement.scrollHeight),
  };
  await page.screenshot({ path: test.info().outputPath("job-page-waiting-390.png") });
  await page.screenshot({ path: test.info().outputPath("job-page-waiting-390-full.png"), fullPage: true });
  record("job-page", measured);
  for (const waiting of ["firAccept", "sentOfferAccept", "reply"] as const)
    for (const after of ["stepper", "compare", "companyMet"] as const)
      expect(measured[waiting]!.top, `${waiting} above ${after}`).toBeLessThan(measured[after]!.top);
  // Nothing was pressed for the site but its Accept on Elm: one introduction, one billable event.
  const job = await jobRecord(request, requestId);
  expect(job.introductions).toHaveLength(1);
  expect(job.billable).toHaveLength(1);
  expect(missing).toEqual([]);
});
