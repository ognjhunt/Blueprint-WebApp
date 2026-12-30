/**
 * Supply, end to end in a browser (owner, 2026-11-30: make it much easier for deployment companies to find real, validated
 * deployment opportunities): what only a browser shows of the batch.
 *
 * - The "Validated" line on the company's job page and on its Find jobs card, at 1280 and at 390 px (one line that wraps,
 *   no sideways scroll on a phone).
 * - Find jobs asks "What jobs should we send you?" above the list (the "first yes" design, 2026-12-14), which is there and
 *   usable meanwhile, at 1280 and at 390 px; Skip closes it for good.
 * - Settings' new-job email choice, of three: "Only jobs that fit my deployment offer" says, with no published offer, that
 *   every job still comes; "Daily digest instead of one email per job"; both kept after a reload.
 * - The company's home before and after its offer: "Publish your offer" with its reason under it (C2-4: it ran 450 px wide
 *   on a 390 px phone), then the count of new jobs that fit, which opens Find jobs filtered to them; once the site asks for
 *   the offer, "Waiting on you" counts it and lists it with Confirm, which opens the job at its response (C2-5), and the
 *   count itself opens Find jobs filtered to it (the home as a deployment team's home, owner 2026-12-01).
 * - The offer form's two optional fields (the smallest job, "The site pays only once it runs at the agreed rate"), and the
 *   site's offer card reading the term as "You pay only once it runs at the agreed rate".
 * - "Your robots" (an option for the owner, 2026-12-06: "just copy the ui/ux of how robowork does it"): one robot picked from
 *   the suggestions, one typed with its maker and kind, each with its rates, minimum booking and how it works; the preview
 *   of the site's card on the form; and the site's offer card with both robots, at 1440 and at 390 px.
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`). Synthetic data only.
 * Screenshots: `QA_EVIDENCE_DIR` when a run sets it, else Playwright's own results folder (CI has no other).
 */
import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { ORIGIN, companyBrowser, csrf } from "./helpers/journey";
import { approvedCompany, offerFor, postDescribed, proveByEmail, qaCompany, sitePress, tap } from "./helpers/describedJobs";
import { PRIVACY_VERSION, TERMS_VERSION } from "../client/src/lib/legalAcceptance";

const SHOTS = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "supply");
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.use({ viewport: { width: 1280, height: 900 } });

test("a company sees why a job is real, narrows its job emails, and publishes an offer with the new terms", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now()).slice(-8);
  const missing: string[] = [];
  const site = await postDescribed(browser, missing, { n: 61, stamp, place: "Columbus, Ohio",
    task: "Stack sealed cartons onto the pallet at the end of the packing line." });
  for (const [key, code] of [["funding", "approved"], ["deciderRole", "decide"], ["timing", "3_months"], ["perHour", "60_300"]] as const)
    await tap(site, key, code);
  const company = qaCompany("cobalt", stamp);
  const token = await approvedCompany(request, company);
  await proveByEmail(request, site);
  // The company's account set up as a deployment company, as its own setup page would.
  const setup = await request.post(`${ORIGIN}/api/workspace/setup`, { headers: { ...await csrf(request), Authorization: `Bearer ${token}`,
    "X-Forwarded-For": company.ip }, data: { workspaceType: "robot_team", name: company.contact, organization: company.name,
    acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
  expect(setup.status(), await setup.text()).toBeLessThan(300);
  const { context, page } = await companyBrowser(browser, company, missing, site.requestId, { acceptTerms: false,
    viewport: { width: 1280, height: 900 } });

  // 1. The Validated line on the job page and on the Find jobs card, wide and on a phone.
  // The answers (approved, who decides, when) are in the card's facts and the page's At a glance rows, so the line leaves them out.
  const expected = ["Poster's email verified", "Posted today"];
  const repeated = ["Approved to go ahead", "Poster decides", "Wanted within three months"];
  const jobLine = page.getByRole("list", { name: "Validated" });
  await expect(jobLine).toBeVisible({ timeout: 30_000 });
  for (const part of expected) await expect(jobLine).toContainText(part);
  for (const part of repeated) await expect(jobLine).not.toContainText(part);
  await expect(page.getByLabel("The site's answers")).toContainText("Within three months");
  await expect(jobLine).toContainText(/\d+ questions? answered/);
  await shot(page, "supply-validated-job-1280");
  await page.goto("/contact/robot-team");
  // Job preferences: asked above the list, which shows and works while the card is open.
  const ask = page.getByRole("region", { name: "What jobs should we send you?" });
  await expect(ask).toBeVisible({ timeout: 30_000 });
  const card = page.locator(`#job-${site.requestId}`);
  const cardLine = card.getByRole("list", { name: "Validated" });
  await expect(cardLine).toBeVisible({ timeout: 30_000 });
  for (const part of expected) await expect(cardLine).toContainText(part);
  for (const part of repeated) await expect(cardLine).not.toContainText(part);
  await expect(card.getByRole("group", { name: "Key facts" }).or(card.locator(".opportunity-facts"))).toContainText("Within three months");
  await card.screenshot({ path: path.join(SHOTS, "supply-validated-card-1280.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cardLine).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  const box = await cardLine.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await card.screenshot({ path: path.join(SHOTS, "supply-validated-card-390.png") });
  await ask.screenshot({ path: path.join(SHOTS, "supply-job-preferences-ask-390.png") });
  // Skip closes the card for good: it is not asked again on the next visit.
  const skipped = page.waitForResponse(response => response.url().endsWith("/api/workspace/job-preferences/skip"));
  await ask.getByRole("button", { name: "Skip" }).click();
  expect((await skipped).status()).toBe(200);
  await expect(ask).toHaveCount(0);
  await page.reload();
  await expect(cardLine).toBeVisible({ timeout: 30_000 });
  await expect(ask).toHaveCount(0);

  // 2. Settings: only jobs that fit, with no published offer yet, and the daily digest; kept after a reload.
  await page.goto("/settings");
  const emails = page.locator("form").filter({ has: page.getByRole("heading", { name: "Emails" }) });
  await expect(emails).toBeVisible({ timeout: 30_000 });
  await expect(emails.getByRole("checkbox", { name: "Fullshift news and updates" })).toBeVisible();
  await expect(emails).not.toContainText(/blueprint/i);
  await expect(emails.getByRole("radio")).toHaveCount(3);
  await emails.getByRole("radio", { name: "Only jobs that fit my deployment offer" }).check();
  await expect(emails.getByRole("note")).toContainText("With no published offer, you get every new job.");
  await emails.getByRole("checkbox", { name: "Daily digest instead of one email per job" }).check();
  const saved = page.waitForResponse(response => response.url().endsWith("/api/workspace/update-preferences"));
  await emails.getByRole("button", { name: "Save email choices" }).click();
  expect((await saved).status()).toBe(200);
  expect((await saved).request().postDataJSON().shownVersion).toBe("optional-updates-v4");
  await shot(page, "supply-settings-job-emails-390");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Only jobs that fit my deployment offer" })).toBeChecked({ timeout: 30_000 });
  await expect(page.getByRole("checkbox", { name: "Daily digest instead of one email per job" })).toBeChecked();
  expect(await noSidewaysScroll(page)).toBe(true);

  // 3. Home, with no offer: publishing one is the one primary action, short enough for a phone, its reason under it, once.
  await page.goto("/app");
  const publish = page.getByRole("link", { name: "Publish your offer" });
  await expect(publish).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Once it is published, you see the jobs that fit it.")).toBeVisible();
  // Bench (2026-12-11): the one filled press on the home is Publish; the offers section is "Your deployment offers".
  await expect(page.locator("main a.cw-btn:not(.cw-btn-alt)")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Your deployment offers" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Publish one/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Jobs from sites" })).toHaveCount(0);
  const publishBox = await publish.boundingBox();
  expect(publishBox!.x + publishBox!.width).toBeLessThanOrEqual(390);
  expect(await noSidewaysScroll(page)).toBe(true);
  await shot(page, "supply-home-no-offer-390");

  // 4. The offer form's two optional fields, then Publish.
  await page.goto("/settings/deployment-offer");
  const form = page.getByRole("form", { name: "Your deployment offer" });
  await expect(form).toBeVisible({ timeout: 30_000 });
  await form.getByRole("checkbox", { name: "Palletizing" }).check();
  await form.getByRole("checkbox", { name: "Pick and place" }).check();
  // "Your robots": a card per robot. The first picked from the suggestions, which fill its maker and kind.
  const robots = form.getByRole("group", { name: "Your robots" });
  const robotStep = form.locator(".of-robots-step");
  await robots.getByRole("button", { name: "Add a robot" }).click();
  const cards = robots.locator("li.of-robot-card");
  const first = cards.nth(0);
  await page.setViewportSize({ width: 1440, height: 1400 });
  await first.getByRole("combobox", { name: "Robot name" }).fill("d");
  const suggestions = first.getByRole("listbox");
  await expect(suggestions.getByRole("option").first()).toBeVisible();
  await expect(suggestions).toContainText("DigitAgility Robotics · Humanoid");
  await robotStep.scrollIntoViewIfNeeded();
  await robotStep.screenshot({ path: path.join(SHOTS, "offer-robots-suggestions-1440.png") });
  // Taller than the step, so the page's sticky header never sits over it in the picture.
  await page.setViewportSize({ width: 390, height: 2600 });
  await robotStep.scrollIntoViewIfNeeded();
  await robotStep.screenshot({ path: path.join(SHOTS, "offer-robots-suggestions-390.png") });
  expect(await noSidewaysScroll(page)).toBe(true);
  await suggestions.getByRole("option", { name: /^Digit/ }).click();
  await expect(first.getByRole("combobox", { name: "Robot name" })).toHaveValue("Digit");
  await expect(first.locator(".of-robot-known")).toContainText("Agility Robotics · Humanoid");
  await first.getByRole("textbox", { name: "Daily" }).fill("120");
  await first.getByRole("textbox", { name: "Weekly" }).fill("700");
  await first.getByRole("textbox", { name: "Monthly" }).fill("2,500");
  await first.getByRole("textbox", { name: "Minimum booking, in days (optional)" }).fill("5");
  await first.getByRole("button", { name: "With an operator on site" }).click();
  await first.getByRole("button", { name: "Remote help when stuck" }).click();
  await expect(first.getByRole("button", { name: "With an operator on site" })).toHaveAttribute("aria-pressed", "true");
  // The second typed: its maker and kind asked, the kinds in their shown order.
  await robots.getByRole("button", { name: "Add a robot" }).click();
  const second = cards.nth(1);
  await second.getByRole("combobox", { name: "Robot name" }).fill("Tote runner");
  await second.getByRole("combobox", { name: "Robot name" }).press("Escape");
  await second.getByRole("textbox", { name: "Maker (optional)" }).fill("Northline");
  const kind = second.getByRole("combobox", { name: "Kind of robot" });
  expect((await kind.locator("option").allTextContents()).slice(1, 5)).toEqual(["Fixed robot arm", "Arm on a mobile base", "Humanoid", "Humanoid on wheels"]);
  await kind.selectOption("mobile_arm");
  await second.getByRole("textbox", { name: "Hourly" }).fill("18.50");
  await second.getByRole("button", { name: "On its own", exact: true }).click();
  // "Charge another way" stays closed beneath the cards while the robots' rates are the price.
  await expect(form.locator("details#charge-another-way")).not.toHaveAttribute("open", "");
  await robotStep.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(page)).toBe(true);
  await robotStep.screenshot({ path: path.join(SHOTS, "offer-robots-section-390.png") });
  await page.setViewportSize({ width: 1440, height: 1400 });
  await robotStep.scrollIntoViewIfNeeded();
  await robotStep.screenshot({ path: path.join(SHOTS, "offer-robots-section-1440.png") });
  // The other ways, opened: none picked yet (first-yes design, 2026-12-14), so the rates typed on the cards are the price.
  const charge = form.locator("details#charge-another-way");
  await charge.locator("summary").click();
  await expect(charge.getByRole("radio", { name: "Use my robots' rates above" })).not.toBeChecked();
  await expect(charge.getByRole("radio", { checked: true })).toHaveCount(0);
  await charge.screenshot({ path: path.join(SHOTS, "offer-robots-charge-another-way-1440.png") });
  await page.setViewportSize({ width: 390, height: 2600 });
  await charge.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(page)).toBe(true);
  await charge.screenshot({ path: path.join(SHOTS, "offer-robots-charge-another-way-390.png") });
  await page.setViewportSize({ width: 1440, height: 1400 });
  await charge.locator("summary").click();
  // The preview: the site's own card, from the form as it stands.
  const preview = form.getByRole("region", { name: "How a site whose job fits sees this offer" });
  await expect(preview.getByRole("list", { name: "Robots" })).toContainText("$120 a day · $700 a week · $2,500 a month");
  await expect(preview).toContainText("Company's figure, not a quote");
  await preview.scrollIntoViewIfNeeded();
  await preview.screenshot({ path: path.join(SHOTS, "offer-robots-preview-1440.png") });
  await page.setViewportSize({ width: 390, height: 2600 });
  await preview.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(page)).toBe(true);
  await preview.screenshot({ path: path.join(SHOTS, "offer-robots-preview-390.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await form.getByText("More about your offer (optional)").click();
  const smallest = form.getByRole("group", { name: "Smallest job you take" });
  await smallest.getByLabel("How often the job is done").selectOption("60_300");
  await form.getByRole("checkbox", { name: "The site pays only once it runs at the agreed rate" }).check();
  await page.setViewportSize({ width: 390, height: 844 });
  await smallest.scrollIntoViewIfNeeded();
  await shot(page, "supply-offer-form-fields-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot(page, "supply-offer-form-fields-1280");
  const published = page.waitForResponse(response => response.url().endsWith("/api/site-worlds/pilot-offer") && response.request().method() === "PUT");
  await form.getByRole("button", { name: "Publish" }).click();
  expect((await published).status()).toBe(200);
  await expect(form.getByRole("status").last()).toHaveText("Saved.");

  // 5. Home with the offer: the count of new jobs that fit, linking to Find jobs filtered to them, and the job's card.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  // Bench's quiet link under the new jobs' rows (2026-12-12): "See all 4 in Find jobs", or "See 1 in Find jobs", named
  // for a screen reader with what it counts.
  const fits = page.getByRole("link", { name: /^See (all [1-9]\d* new jobs that fit|1 new job that fits) in Find jobs$/ });
  await expect(fits).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "New jobs that fit" }).getByRole("listitem")).not.toHaveCount(0);
  expect(await noSidewaysScroll(page)).toBe(true);
  await shot(page, "supply-home-fits-390");
  await fits.click();
  await expect(page).toHaveURL(/\/contact\/robot-team\?standing=new/);
  await expect(page.getByRole("button", { name: /^New, not answered/ })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(page.locator(`#job-${site.requestId}`)).toBeVisible();

  // 6. The site reads the term on its offer card, in its own words.
  await site.page.setViewportSize({ width: 390, height: 844 });
  await site.page.goto(site.jobUrl);
  const term = site.page.getByText("You pay only once it runs at the agreed rate");
  await expect(term).toBeVisible({ timeout: 60_000 });
  await term.scrollIntoViewIfNeeded();
  await shot(site.page, "supply-site-offer-card-term-390");
  expect(await noSidewaysScroll(site.page)).toBe(true);
  // The robots on the card: each with its name and kind, its rates on one line, its minimum and how it works, then the
  // note that the figures are the company's own (an option for the owner, 2026-12-06).
  const card6 = site.page.locator(".jp-offer").first();
  await expect(card6.locator(".pilot-term-pays")).toContainText("Rates per robot");
  const fleet = card6.getByRole("list", { name: "Robots" });
  const robotRows = fleet.locator("> li");
  await expect(robotRows).toHaveCount(2);
  await expect(robotRows.nth(0)).toContainText("Digit");
  await expect(robotRows.nth(0)).toContainText("Agility Robotics · Humanoid");
  await expect(robotRows.nth(0)).toContainText("$120 a day · $700 a week · $2,500 a month");
  await expect(robotRows.nth(0)).toContainText("Minimum 5 days");
  await expect(robotRows.nth(0)).toContainText("With an operator on site");
  await expect(robotRows.nth(1)).toContainText("Tote runner");
  await expect(robotRows.nth(1)).toContainText("Northline · Arm on a mobile base");
  await expect(robotRows.nth(1)).toContainText("$18.50 an hour");
  await expect(card6.getByText("Company's figure, not a quote")).toHaveCount(1);
  await site.page.setViewportSize({ width: 390, height: 1600 });
  await card6.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(site.page)).toBe(true);
  await card6.screenshot({ path: path.join(SHOTS, "offer-robots-site-card-390.png") });
  await site.page.setViewportSize({ width: 1440, height: 1400 });
  await card6.scrollIntoViewIfNeeded();
  await card6.screenshot({ path: path.join(SHOTS, "offer-robots-site-card-1440.png") });
  await site.page.setViewportSize({ width: 390, height: 844 });

  // 7. The site asks for the offer: the home says it waits on the company, and Confirm opens the job at its response.
  const asked = await sitePress(site, (await offerFor(site, company))!.offerRef);
  expect(asked.status, JSON.stringify(asked.body)).toBe(200);
  await page.goto("/app");
  // Bench's home (2026-12-12): the count is the quiet link under the rows; "Agreed to meet" is a fold with its count; each
  // row's press is "Review request".
  const waiting = page.getByRole("link", { name: "See 1 request waiting on you in Find jobs" });
  await expect(waiting).toBeVisible({ timeout: 30_000 });
  // Waiting on the company now, so no longer new; nothing agreed for this company.
  await expect(page.locator("summary").filter({ hasText: /^Agreed to meet · 0$/ })).toBeVisible();
  const waitsList = page.getByRole("region", { name: "Waiting on you" });
  await expect(waitsList.getByText("A site asked for your offer", { exact: false })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  await shot(page, "supply-home-waiting-390");
  await waitsList.getByRole("link", { name: /^Review request/ }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${site.requestId}#your-response$`), { timeout: 30_000 });
  // `#your-response` lands on the press the site waits on (`useLandOnSection`): the offer's Confirm.
  const confirmPress = page.locator(".company-pilot-request[data-awaits-confirm]").getByRole("button", { name: "Confirm" });
  await expect(confirmPress).toBeVisible({ timeout: 30_000 });
  await expect(confirmPress).toBeInViewport();
  await shot(page, "supply-confirm-from-home-390");
  await page.goto("/app");
  await page.getByRole("link", { name: "See 1 request waiting on you in Find jobs" }).click();
  await expect(page).toHaveURL(/\/contact\/robot-team\?standing=waiting/);
  await expect(page.getByRole("button", { name: /^Waiting for you/ })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(page.locator(".opportunity-card")).toHaveCount(1);
  await expect(page.locator(`#job-${site.requestId}`)).toBeVisible();

  await context.close();
  await site.context.close();
  expect(missing).toEqual([]);
});
