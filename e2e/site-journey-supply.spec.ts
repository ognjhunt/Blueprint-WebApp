/**
 * Supply, end to end in a browser (owner, 2026-11-30: make it much easier for deployment companies to find real, validated
 * deployment opportunities): what only a browser shows of the batch.
 *
 * - The "Validated" line on the company's job page and on its Find jobs card, at 1280 and at 390 px (one line that wraps,
 *   no sideways scroll on a phone).
 * - Settings' new-job email choice: "Only jobs that fit my deployment offer" says, with no published offer, that every job
 *   still comes; "Daily digest instead of one email per job"; both kept after a reload.
 * - The company's home before and after its offer: "Publish your offer" with its reason under it (C2-4: it ran 450 px wide
 *   on a 390 px phone), then the count of new jobs that fit, which opens Find jobs filtered to them; once the site asks for
 *   the offer, "Waiting on you" counts it and lists it with Confirm, which opens the job at its response (C2-5), and the
 *   count itself opens Find jobs filtered to it (the home as a deployment team's home, owner 2026-12-01).
 * - The offer form's two optional fields (the smallest job, "The site pays only once it runs at the agreed rate"), and the
 *   site's offer card reading the term as "You pay only once it runs at the agreed rate".
 * - The robots in their shown order and "How does the robot do this job?" beside them (an option for the owner, 2026-12-06), and the site's
 *   offer card reading the answer in one line, at 1440 and at 390 px.
 * - What the site pays per robot-hour, with a minimum of hours a month and a one-time set-up (an option for the owner, 2026-12-06: the
 *   units AI-robot companies charge in), on the form and on the site's offer card, at 1440 and at 390 px.
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`). Synthetic data only.
 * Screenshots: `QA_EVIDENCE_DIR` when a run sets it, else Playwright's own results folder (CI has no other).
 */
import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { ORIGIN, companyBrowser, csrf } from "./helpers/journey";
import { approvedCompany, offerFor, postDescribed, proveByEmail, qaCompany, sitePress, tap } from "./qa-stress/qa-e-helpers";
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
  const expected = ["Poster's email verified", "Approved to go ahead", "Poster decides", "Wanted within three months", "Posted today"];
  const jobLine = page.getByRole("list", { name: "Validated" });
  await expect(jobLine).toBeVisible({ timeout: 30_000 });
  for (const part of expected) await expect(jobLine).toContainText(part);
  await expect(jobLine).toContainText(/\d+ questions? answered/);
  await shot(page, "supply-validated-job-1280");
  await page.goto("/contact/robot-team");
  const card = page.locator(`#job-${site.requestId}`);
  const cardLine = card.getByRole("list", { name: "Validated" });
  await expect(cardLine).toBeVisible({ timeout: 30_000 });
  for (const part of expected) await expect(cardLine).toContainText(part);
  await card.screenshot({ path: path.join(SHOTS, "supply-validated-card-1280.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cardLine).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  const box = await cardLine.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await card.screenshot({ path: path.join(SHOTS, "supply-validated-card-390.png") });

  // 2. Settings: only jobs that fit, with no published offer yet, and the daily digest; kept after a reload.
  await page.goto("/settings");
  const emails = page.locator("form").filter({ has: page.getByRole("heading", { name: "Emails" }) });
  await expect(emails).toBeVisible({ timeout: 30_000 });
  await emails.getByRole("radio", { name: "Only jobs that fit my deployment offer" }).check();
  await expect(emails.getByRole("note")).toContainText("With no published offer, you get every new job.");
  await emails.getByRole("checkbox", { name: "Daily digest instead of one email per job" }).check();
  const saved = page.waitForResponse(response => response.url().endsWith("/api/workspace/update-preferences"));
  await emails.getByRole("button", { name: "Save email choices" }).click();
  expect((await saved).status()).toBe(200);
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
  await expect(page.locator("a.ws-primary")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Your offers" })).toBeVisible();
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
  // The robots, the ones run by a learned policy first, and how the robot does the job: one optional tap.
  const robots = form.getByRole("group", { name: "Which robots do this job?" });
  expect((await robots.locator(".of-tile-label").allTextContents()).slice(0, 4))
    .toEqual(["Fixed robot arm", "Arm on a mobile base", "Humanoid", "Humanoid on wheels"]);
  await robots.getByRole("checkbox", { name: "Humanoid on wheels" }).check();
  const run = form.getByRole("group", { name: "How does the robot do this job?" });
  await expect(run).toContainText("Optional. Sites whose job fits see your choice with this offer.");
  const helped = run.getByRole("radio", { name: "On its own, with a person helping remotely when it gets stuck" });
  await helped.click();
  await expect(helped).toBeChecked();
  const robotStep = form.locator(".of-step:has(#offer-robot-run)");
  await robotStep.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(page)).toBe(true);
  // Tall enough that the page's sticky header does not sit over the step in the picture.
  await page.setViewportSize({ width: 390, height: 1600 });
  await robotStep.scrollIntoViewIfNeeded();
  await robotStep.screenshot({ path: path.join(SHOTS, "offer-form-robots-run-390.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await robotStep.scrollIntoViewIfNeeded();
  await robotStep.screenshot({ path: path.join(SHOTS, "offer-form-robots-run-1440.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await form.getByText("More about your offer (optional)").click();
  const smallest = form.getByRole("group", { name: "Smallest job you take" });
  await smallest.getByLabel("How often the job is done").selectOption("60_300");
  await form.getByRole("checkbox", { name: "The site pays only once it runs at the agreed rate" }).check();
  // Per robot-hour, as Tutor Intelligence publishes it: a range, a minimum of hours a month and a one-time set-up.
  const pays = form.getByRole("group", { name: "What the site pays for the first stage" });
  expect((await pays.getByRole("radio").evaluateAll(radios => radios.map(radio => radio.closest("label")!.textContent!.trim()))))
    .toEqual(["Nothing", "A one-time amount", "An amount each month", "An amount per robot-hour",
      "An amount per item (a pick, a meal, a folded piece)"]);
  await pays.getByRole("radio", { name: "An amount per robot-hour" }).check();
  await pays.getByRole("textbox", { name: "From, in US dollars" }).fill("14");
  await pays.getByRole("textbox", { name: "To, in US dollars" }).fill("18");
  await pays.getByRole("textbox", { name: "Minimum robot-hours a month (optional)" }).fill("80");
  await pays.getByRole("textbox", { name: "One-time set-up, in US dollars (optional)" }).fill("10,000");
  await pays.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(page)).toBe(true);
  await pays.screenshot({ path: path.join(SHOTS, "offer-pricing-form-390.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await pays.scrollIntoViewIfNeeded();
  await pays.screenshot({ path: path.join(SHOTS, "offer-pricing-form-1440.png") });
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
  const fits = page.getByRole("link", { name: /^New jobs that fit your offers: [1-9]\d*$/ });
  await expect(fits).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "New jobs that fit" }).locator(".ch-job")).not.toHaveCount(0);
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
  // What the site pays per robot-hour, with its minimum and set-up, under the figure and over the note it is the company's own.
  const card6 = site.page.locator(".jp-offer").first();
  const cost = card6.locator(".pilot-term-pays");
  await expect(cost).toContainText("Cost to you");
  await expect(cost).toContainText("$14 to $18 per robot-hour");
  await expect(cost).toContainText("Minimum 80 hours a month");
  await expect(cost).toContainText("One-time set-up: $10,000");
  await expect(cost).toContainText("Company's figure, not a quote");
  await card6.scrollIntoViewIfNeeded();
  expect(await noSidewaysScroll(site.page)).toBe(true);
  await card6.screenshot({ path: path.join(SHOTS, "offer-pricing-site-card-390.png") });
  await site.page.setViewportSize({ width: 1440, height: 900 });
  await card6.scrollIntoViewIfNeeded();
  await site.page.locator(".site-pilot-offers").screenshot({ path: path.join(SHOTS, "offer-pricing-site-card-1440.png") });
  await site.page.setViewportSize({ width: 390, height: 844 });
  // How the robot does the job, on the card with its terms (an option for the owner, 2026-12-06).
  const runLine = site.page.getByText("How the robot works: On its own, with a person helping remotely when it gets stuck.");
  await expect(runLine).toBeVisible();
  const offerCard = site.page.locator(".jp-offer:has(.pilot-robot-run)");
  await offerCard.scrollIntoViewIfNeeded();
  await offerCard.screenshot({ path: path.join(SHOTS, "site-offer-card-robot-run-390.png") });
  await site.page.setViewportSize({ width: 1440, height: 900 });
  await offerCard.scrollIntoViewIfNeeded();
  await site.page.locator(".site-pilot-offers").screenshot({ path: path.join(SHOTS, "site-offer-card-robot-run-1440.png") });
  await site.page.setViewportSize({ width: 390, height: 844 });

  // 7. The site asks for the offer: the home says it waits on the company, and Confirm opens the job at its response.
  const asked = await sitePress(site, (await offerFor(site, company))!.offerRef);
  expect(asked.status, JSON.stringify(asked.body)).toBe(200);
  await page.goto("/app");
  const waiting = page.getByRole("link", { name: "Waiting on you: 1" });
  await expect(waiting).toBeVisible({ timeout: 30_000 });
  // Waiting on the company now, so no longer new; nothing agreed for this company.
  await expect(page.getByRole("link", { name: "Agreed to meet: 0" })).toBeVisible();
  const waitsList = page.getByRole("region", { name: "Waiting on you" });
  await expect(waitsList.getByText("A site asked for your offer", { exact: false })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  await shot(page, "supply-home-waiting-390");
  await waitsList.getByRole("link", { name: /^Confirm/ }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${site.requestId}#your-response$`), { timeout: 30_000 });
  // `#your-response` lands on the press the site waits on (`useLandOnSection`): the offer's Confirm.
  const confirmPress = page.locator(".company-pilot-request[data-awaits-confirm]").getByRole("button", { name: "Confirm" });
  await expect(confirmPress).toBeVisible({ timeout: 30_000 });
  await expect(confirmPress).toBeInViewport();
  await shot(page, "supply-confirm-from-home-390");
  await page.goto("/app");
  await page.getByRole("link", { name: "Waiting on you: 1" }).click();
  await expect(page).toHaveURL(/\/contact\/robot-team\?standing=waiting/);
  await expect(page.getByRole("button", { name: /^Waiting for you/ })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(page.locator(".opportunity-card")).toHaveCount(1);
  await expect(page.locator(`#job-${site.requestId}`)).toBeVisible();

  await context.close();
  await site.context.close();
  expect(missing).toEqual([]);
});
