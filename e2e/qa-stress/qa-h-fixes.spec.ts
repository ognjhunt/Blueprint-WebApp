/**
 * Lane H of the stress test of 2026-11-29 (screens and accessibility): browser checks for the layout and accessibility
 * defects the screen walk (`qa-h-screens.spec.ts`) found and the lane fixed, each one only a browser can show. Same
 * harness as the core journey; synthetic addresses only (`@example.test`, client addresses 10.8.x.y).
 */
import { test, expect, type Page } from "@playwright/test";
import { localOnly } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";

test.describe.configure({ timeout: 240_000 });

const stamp = String(Date.now()).slice(-6);
let ip = 60;

async function postDescribed(page: Page, sentence = "Pick up each sealed carton from the end of the conveyor and place it on the cart.") {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.8.${ip++}.${(Number(stamp.slice(-2)) % 200) + 20}` });
  await localOnly(page.context(), missing);
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill(sentence);
  await page.locator("#start-location").fill("Austin, TX");
  await page.locator("#start-email").fill(`site-h-fix-${stamp}-${ip}@example.test`);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  await expect(page.locator("#dj-taps-question")).toBeVisible({ timeout: 30_000 });
  return missing;
}

const focusedHeading = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  return el && /^H[1-6]$/.test(el.tagName) ? el.textContent : `${el?.tagName ?? "none"}`;
});

// H2: the job page's own steps ("See my job", "Add a video", "‹ Back to my job") put focus on the new step's heading.
test("a described job's steps on its page: focus goes to the new step's heading", async ({ page }) => {
  const missing = await postDescribed(page);
  await page.getByRole("button", { name: "Skip for now", exact: true }).press("Enter");
  // Posted at once, its poster proven or not (owner, 2026-12-02: "post and done").
  await expect.poll(() => focusedHeading(page)).toBe("Your job is posted.");
  await page.getByRole("button", { name: "See my job", exact: true }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Your job");
  await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Add a video");
  await page.getByRole("button", { name: "‹ Back to my job" }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Your job");
  expect(missing).toEqual([]);
});

// H4: a quick-tap chip shows a focus ring when the keyboard reaches it (it had `outline: none`, only a border shade).
test("a quick-tap chip shows a focus ring", async ({ page }) => {
  const missing = await postDescribed(page);
  await page.locator("#dj-taps-question").focus();
  // The first question may be a typed number (owner, 2026-12-02: the heaviest item first): its box, unit and Save come
  // before the chips, so the keyboard tabs on until it reaches the first chip.
  const chip = page.locator(".dj-chips button").first();
  for (let press = 0; press < 5 && !(await chip.evaluate(el => el === document.activeElement)); press += 1) await page.keyboard.press("Tab");
  await expect(chip).toBeFocused();
  const ring = await chip.evaluate(el => { const style = getComputedStyle(el); return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }; });
  expect(ring.style).not.toBe("none");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(missing).toEqual([]);
});

// H5: the job page has a main landmark holding the page's content (axe: landmark-one-main, region).
test("the job page has a main landmark", async ({ page }) => {
  const missing = await postDescribed(page);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("main")).toContainText(await page.locator("#dj-taps-question").innerText());
  expect(missing).toEqual([]);
});

// H6: a start form whose post failed with no answer keeps the keyboard on the one thing to press, "Recover saved job".
test("a failed post moves focus to Recover saved job", async ({ page }) => {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.8.${ip++}.${(Number(stamp.slice(-2)) % 200) + 20}` });
  await localOnly(page.context(), missing);
  await page.route("**/api/inbound-request", route => route.fulfill({ status: 503, json: { message: "Synthetic outage." } }));
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Move the boxes from the shelf to the cart.");
  await page.locator("#start-location").fill("Austin, TX");
  await page.locator("#start-email").fill(`site-h-fix-${stamp}-fail@example.test`);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).press("Enter");
  await expect(page.getByText("Synthetic outage.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Recover saved job" })).toBeFocused();
  expect(missing).toEqual([]);
});

/** A listed described job (its poster proven through the emailed link) and an approved company signed in with Terms. */
async function listedJobAndCompany(page: Page, browser: import("@playwright/test").Browser, request: import("@playwright/test").APIRequestContext) {
  const { ORIGIN, outbox, csrf, decide, account, FIRESTORE_EMULATOR } = await import("../helpers/journey");
  const missing = await postDescribed(page);
  const token = new URL(page.url()).pathname.split("/").pop()!;
  const requestId = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string;
  let link: string | null = null;
  for (let attempt = 0; attempt < 20 && !link; attempt++) {
    for (const row of await outbox(request, requestId)) {
      const match = /https?:\/\/[^\s]+\/capture-upload\/[A-Za-z0-9._-]+/.exec(row.body ?? "");
      if (match) link = `${ORIGIN}${new URL(match[0]).pathname}`;
    }
    if (!link) await page.waitForTimeout(500);
  }
  expect(link).not.toBeNull();
  // The emailed link proves the poster: the job is listed.
  await page.goto(link!);
  await expect(page.getByTestId("described-job")).toBeVisible({ timeout: 30_000 });
  const company = { email: `co-h-fix-${stamp}-${ip}@ridge-robotics.example.test`, name: "Ridgeline Robotics", website: "https://ridge-robotics.example.test",
    contact: "Casey Ridge", password: "lane-h-company-pass", ip: `10.8.${200 + (ip++ % 50)}.${(Number(stamp.slice(-2)) % 200) + 20}` };
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website } });
  expect(applied.status()).toBe(202);
  await decide(request, company.email, "approved");
  await account(request, company.email, company.password);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "X-Forwarded-For": company.ip } });
  await localOnly(context, missing);
  await context.addInitScript(firestore => { Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } }); }, FIRESTORE_EMULATOR);
  const companyPage = await context.newPage();
  await companyPage.goto(`/sign-in?next=${encodeURIComponent(`/jobs/${requestId}`)}`);
  await companyPage.locator("#email").fill(company.email);
  await companyPage.locator("#password").fill(company.password);
  await companyPage.getByRole("button", { name: "Sign in", exact: true }).click();
  const prompt = companyPage.getByRole("button", { name: "I agree to the Terms and Privacy Policy" });
  await expect(prompt).toBeVisible({ timeout: 30_000 });
  // The acceptance is saved before the company moves on: a page left mid-save loses it, and every signed-in page then
  // waits for an account record that never comes (seen on the merged head, 2026-11-30).
  const accepted = companyPage.waitForResponse(response => response.request().method() === "POST"
    && new URL(response.url()).pathname === "/api/robot-team-access/accept-terms", { timeout: 30_000 });
  await prompt.click();
  expect((await accepted).ok()).toBe(true);
  await expect(companyPage.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
  return { missing, requestId, link: link!, company, companyPage, context };
}

/** Publish an offer for every kind of job a described job reaches, with a one-time amount; checks the form at 390 px first. */
async function publishOffer(companyPage: Page) {
  await companyPage.goto("/settings/deployment-offer");
  const form = companyPage.getByRole("form", { name: "Your deployment offer" });
  await expect(form).toBeVisible({ timeout: 30_000 });
  for (const label of ["Pick and place", "Palletizing", "Machine tending", "Cleaning", "Other hands-on jobs"]) await form.getByLabel(label, { exact: true }).check();
  // The terms sit under "More about your offer (optional)", folded, since 2026-11-30 (C-11, "The deployment offer is one
  // press from a company's home"): opened before the amount (stress3 site, 2026-12-01).
  await form.getByText("More about your offer (optional)", { exact: true }).click();
  // What the site pays sits under "Charge another way", beneath the robots, since 2026-12-06 (an option for the owner).
  await form.getByText("Charge another way", { exact: true }).click();
  await form.getByLabel("A one-time amount").check();
  await form.getByLabel("From, in US dollars").fill("1,200");
  await form.getByLabel("To, in US dollars").fill("2,400");
  const sideways = await companyPage.evaluate(() => document.scrollingElement!.scrollWidth - innerWidth);
  await form.getByRole("button", { name: "Publish" }).click();
  await expect(companyPage.getByText("Your deployment offer is published.")).toBeVisible({ timeout: 30_000 });
  return { sideways };
}

// H10: the offer form's amount fields fit a 390 px screen (the To field ran 2 px past it: sideways scroll).
test("a company's offer form: the amount fields fit at 390 px", async ({ page, browser, request }) => {
  const { missing, companyPage, context } = await listedJobAndCompany(page, browser, request);
  const { sideways } = await publishOffer(companyPage);
  expect(sideways).toBeLessThanOrEqual(0);
  await context.close();
  expect(missing).toEqual([]);
});

// H9: the website link under a company's name on a deployment offer is at least 24 px tall (axe target-size: 198 x 18).
test("the site's offer card: the company's website link is a 24 px target", async ({ page, browser, request }) => {
  const { missing, link, companyPage, context } = await listedJobAndCompany(page, browser, request);
  await publishOffer(companyPage);
  await page.goto(link);
  const website = page.locator(".pilot-offer-website").first();
  await expect(website).toBeVisible({ timeout: 30_000 });
  expect((await website.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
  await context.close();
  expect(missing).toEqual([]);
});

// H12: "Ask for a video" is replaced by the date it was asked; focus fell to the page's body. The line now takes focus.
test("a company's Ask for a video: focus goes to the line that replaces it", async ({ page, browser, request }) => {
  const { missing, requestId, companyPage, context } = await listedJobAndCompany(page, browser, request);
  await companyPage.goto(`/jobs/${requestId}`);
  const ask = companyPage.getByRole("button", { name: "Ask for a video" });
  await expect(ask).toBeVisible({ timeout: 30_000 });
  await ask.press("Enter");
  const line = companyPage.getByTestId("no-video-yet").getByRole("status");
  await expect(line).toBeVisible({ timeout: 30_000 });
  await expect(line).toBeFocused();
  await context.close();
  expect(missing).toEqual([]);
});

// H13: a described job's page whose status cannot be read showed the filming step and the recording agreement ("Agree
// and continue"), as if a video were needed, and nothing said the read failed. It now says the read failed, with a retry,
// as a job with a video does, and offers no filming until it knows where the job stands; once the read works, the job's
// own page is back.
test("a described job whose status read fails: the failure and a retry, no filming step", async ({ page }) => {
  const missing = await postDescribed(page);
  const jobUrl = page.url().split("?")[0];
  await page.route("**/api/site-task-brief/*/status", route => route.fulfill({ status: 500, json: { error: "Synthetic outage." } }));
  await page.goto(jobUrl);
  await expect(page.getByText("We could not check where your job stands just now. We keep trying.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Agree and continue" })).toHaveCount(0);
  await expect(page.getByText("Film the job", { exact: true })).toHaveCount(0);
  await page.unroute("**/api/site-task-brief/*/status");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("described-job")).toBeVisible({ timeout: 30_000 });
  expect(missing).toEqual([]);
});

// H14: the company's name on a deployment offer card (a button that opens its page) is at least 24 px tall: it was 20 px,
// right above the website link (axe target-size, serious, once the link was 24 px).
test("the site's offer card: the company's name button is a 24 px target", async ({ page, browser, request }) => {
  const { missing, link, companyPage, context } = await listedJobAndCompany(page, browser, request);
  await publishOffer(companyPage);
  await page.goto(link);
  const name = page.locator(".pilot-offer-profile-link").first();
  await expect(name).toBeVisible({ timeout: 30_000 });
  expect((await name.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
  await context.close();
  expect(missing).toEqual([]);
});

// H17: the company Settings' "Skip to content" link, when the keyboard reaches it, read light grey on paper (axe
// color-contrast 1.14:1): a keyboard user saw an empty box. It now reads in the page's ink.
test("the company Settings' Skip to content link is readable when focused", async ({ page, browser, request }) => {
  const { missing, companyPage, context } = await listedJobAndCompany(page, browser, request);
  await companyPage.goto("/settings/deployment-offer");
  await expect(companyPage.getByRole("form", { name: "Your deployment offer" })).toBeVisible({ timeout: 30_000 });
  const skip = companyPage.locator(".ws-skip");
  await skip.focus();
  const ratio = await skip.evaluate(el => {
    const rgb = (value: string) => (value.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]: number[]) => { const c = [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const style = getComputedStyle(el);
    const [a, b] = [lum(rgb(style.color)), lum(rgb(style.backgroundColor))].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  await context.close();
  expect(missing).toEqual([]);
});
