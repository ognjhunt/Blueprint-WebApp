/**
 * Lane J of the 2026-11-29 stress test: words against behaviour. A recorder, not a gate: it drives both sides of the
 * describe-first workflow on the journey harness and writes down, screen by screen and email by email, the words a site
 * and a deployment company actually read, so each claim can be checked against the code and AGENTS.md. Every dump goes to
 * QA_J_WORDS_DIR (the lane's evidence folder); the findings are in that folder's findings.json.
 *
 * At the end it writes `words/_rules.txt`: every recorded page or email that says "pilot", and every site-facing one that
 * shows a price without "not a quote" (the guides settle both whatever the wording). Each step that cannot be driven is
 * written there and to `words/_steps.txt` as "STEP FAILED" and the run goes on, so one missing control does not hide the
 * words of every later screen. Run it through the stress test's slot runner with `--emu`.
 */
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, PRICE_PATTERN, applyAndApprove, companyBrowser, deliverOutbox, jobOf, jobRecord, localOnly, outbox, outboxTo, stampInLetters,
  type Company, type OutboxRow } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";

const OUT = process.env.QA_J_WORDS_DIR || path.resolve("test-results/qa-j-words");
const WORDS = path.join(OUT, "words");
const SHOTS = path.join(OUT, "screens");
fs.mkdirSync(WORDS, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

/** Everything a reader sees, written down: the page's title, its meta description and its visible text. */
const seen: Array<{ name: string; side: "site" | "company" | "public"; text: string }> = [];
async function dump(page: Page, name: string, side: "site" | "company" | "public") {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(400);
  const title = await page.title().catch(() => "");
  const description = await page.locator('meta[name="description"]').getAttribute("content").catch(() => null);
  const text = await page.locator("body").innerText().catch(() => "");
  const body = `# ${name}\nURL: ${new URL(page.url()).pathname}\nTITLE: ${title}\nMETA: ${description ?? ""}\n\n${text}\n`;
  fs.writeFileSync(path.join(WORDS, `${name}.txt`), body);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }).catch(() => undefined);
  seen.push({ name, side, text: `${title}\n${description ?? ""}\n${text}` });
  return text;
}
function dumpMail(name: string, rows: OutboxRow[], side: "site" | "company") {
  const body = rows.map(row => `--- ${row.kind} [${row.status}] to ${row.to.replace(/@.*/, "@…")}\nSUBJECT: ${row.subject}\n\n${row.body}\n`).join("\n");
  fs.writeFileSync(path.join(WORDS, `${name}.mail.txt`), body || "(no rows)\n");
  for (const row of rows) seen.push({ name: `${name}:${row.kind}`, side, text: `${row.subject}\n${row.body}` });
}
const failures: string[] = [];
async function step(name: string, run: () => Promise<void>) {
  try { await run(); }
  catch (error) {
    const line = `STEP FAILED ${name}: ${(error as Error).message.split("\n")[0]}`;
    failures.push(line);
    fs.appendFileSync(path.join(WORDS, "_steps.txt"), `${line}\n`);
  }
}
/** The job page's own address from an emailed link (the harness builds links on the production origin). */
const local = (url: string) => { const parsed = new URL(url); return `${ORIGIN}${parsed.pathname}${parsed.search}`; };
const linkIn = (body: string) => body.match(/https?:\/\/\S+\/capture-upload\/[^\s]+/)?.[0] ?? null;

test.describe.configure({ mode: "serial" });
// A control that is not there fails its step in seconds, so the later screens are still written down.
test.use({ actionTimeout: 15_000, navigationTimeout: 30_000 });

test("public pages, as anyone reads them", async ({ page }) => {
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  for (const [name, url] of [["public-home", "/"], ["public-start", "/contact/site-operator"], ["public-questions", "/beta"],
    ["public-find-jobs", "/jobs"], ["public-companies", "/companies"], ["public-how-it-works", "/how-it-works"],
    ["public-robot-team", "/contact/robot-team"], ["public-sign-in", "/sign-in"], ["public-signup", "/signup"],
    ["public-not-found", "/no-such-page-qa-j"]] as const) {
    await step(name, async () => { await page.goto(url); await dump(page, name, "public"); });
  }
  await step("public-start-non-us", async () => {
    await page.goto("/contact/site-operator");
    await pickSitePlace(page, "Toronto", { country: "CA" });
    await dump(page, "public-start-non-us", "public");
  });
  await step("public-start-agreeing", async () => {
    await page.goto("/contact/site-operator");
    await page.getByText("What you're agreeing to", { exact: true }).click();
    await dump(page, "public-start-agreeing", "public");
  });
  fs.writeFileSync(path.join(WORDS, "_missing-routes-public.txt"), missing.join("\n"));
});

test("a described job from post to introduction, both sides' words", async ({ page, request, browser }) => {
  test.setTimeout(1_200_000);
  const stamp = String(Date.now()).slice(-6);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.10.1.${(Number(stamp) % 200) + 1}` });
  const site = { email: `site-j-1-${stamp}@example.test` };
  let jobUrl = "";
  let requestId = "";

  // 1. Post: a sentence, the place, the email. The taps, the end of the taps, the job page before the emailed link.
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Move each packed carton from the end of the table onto the cart.");
  await page.locator("#start-location").fill("Columbus, Ohio");
  await page.locator("#start-email").fill(site.email);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  jobUrl = page.url().split("?")[0];
  requestId = jobOf(jobUrl).requestId;
  await dump(page, "site-1-taps", "site");
  await step("site-2-after-taps", async () => {
    await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
    await dump(page, "site-2-after-taps", "site");
    await page.getByRole("button", { name: "See my job", exact: true }).click();
    await dump(page, "site-3-job-page-unproven", "site");
  });
  await step("site-mail-1", async () => dumpMail("site-mail-1-after-post", await outbox(request, requestId), "site"));

  // 2. The emailed link proves the poster: the job page as it reads then, with no approved company yet.
  const linkRow = (await outbox(request, requestId)).find(row => row.kind === "task_received");
  const emailed = linkRow ? linkIn(linkRow.body) : null;
  fs.writeFileSync(path.join(WORDS, "_job.txt"), `access before link: ${JSON.stringify((await jobRecord(request, requestId)).access)}\n`);
  if (emailed) {
    await page.goto(local(emailed));
    await dump(page, "site-4-job-page-from-email-no-company", "site");
    fs.appendFileSync(path.join(WORDS, "_job.txt"), `access after link: ${JSON.stringify((await jobRecord(request, requestId)).access)}\n`);
  } else failures.push("no task_received link in the outbox");

  // 3. A deployment company: applied, approved, signed in; its job page, Find jobs, its offer form.
  const company: Company = { email: `ops-${stamp}@quillon-robotics.example.test`, name: `Quillon Robotics ${stampInLetters(stamp)}`,
    website: "https://quillon-robotics.example.test", contact: "Robin Testwell", password: "lane-j-company-pass",
    ip: `10.10.2.${(Number(stamp) % 200) + 1}` };
  await applyAndApprove(request, company);
  const { context: companyContext, page: companyPage } = await companyBrowser(browser, company, missing, requestId);
  await step("company-1-job-page", async () => { await companyPage.goto(`/jobs/${requestId}`); await dump(companyPage, "company-1-job-page", "company"); });
  await step("company-2-find-jobs", async () => { await companyPage.goto("/contact/robot-team"); await dump(companyPage, "company-2-find-jobs", "company"); });
  await step("site-5-job-page-company-approved", async () => { await page.goto(jobUrl); await dump(page, "site-5-job-page-company-approved", "site"); });

  // 4. "Ask for a video": the company's line, then the site's one email.
  await step("company-3-ask-video", async () => {
    await companyPage.goto(`/jobs/${requestId}`);
    await companyPage.getByRole("button", { name: "Ask for a video", exact: true }).click();
    await expect(companyPage.getByText(/^You asked on /)).toBeVisible({ timeout: 15_000 });
    await dump(companyPage, "company-3-asked-video", "company");
  });
  await step("site-mail-2", async () => dumpMail("site-mail-2-after-video-ask", await outbox(request, requestId), "site"));

  // 5. The company publishes its deployment offer; the site sees it, asks for it; the company confirms.
  await step("company-4-offer-form", async () => {
    await companyPage.goto("/settings/deployment-offer");
    await expect(companyPage.getByRole("form", { name: "Your deployment offer" })).toBeVisible({ timeout: 30_000 });
    await dump(companyPage, "company-4-offer-form-empty", "company");
    const form = companyPage.getByRole("form", { name: "Your deployment offer" });
    for (const kind of ["Pick and place", "Moving things between places"]) await form.getByLabel(kind, { exact: true }).check();
    // The terms sit under "More about your offer (optional)", folded, since 2026-11-30 (C-11, "The deployment offer is one
    // press from a company's home"): opened before the amount (stress3 site, 2026-12-01).
    await form.getByText("More about your offer (optional)", { exact: true }).click();
    // What the site pays sits under "Charge another way", beneath the robots, since 2026-12-06 (an option for the owner).
    await form.getByText("Charge another way", { exact: true }).click();
    await form.getByLabel("A one-time amount").check();
    await form.getByLabel("From, in US dollars").fill("1000");
    await form.getByLabel("To, in US dollars").fill("2000");
    await form.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(companyPage.getByText("Your deployment offer is published.", { exact: true })).toBeVisible({ timeout: 15_000 });
    await dump(companyPage, "company-5-offer-published", "company");
  });
  await step("public-companies-after-offer", async () => {
    const visitor = await browser.newPage();
    await localOnly(visitor.context(), missing);
    await visitor.goto("/companies");
    await dump(visitor, "public-companies-after-offer", "public");
    const card = visitor.getByRole("link", { name: new RegExp(company.name) }).first();
    if (await card.count()) { await card.click(); await dump(visitor, "public-company-page", "public"); }
    await visitor.close();
  });
  await step("site-6-offers", async () => { await page.goto(jobUrl); await dump(page, "site-6-job-page-with-offer", "site"); });
  await step("site-mail-3", async () => dumpMail("site-mail-3-after-offer", await outbox(request, requestId), "site"));
  await step("site-7-request", async () => {
    await page.getByRole("button", { name: "Ask to meet", exact: true }).click();
    await expect(page.getByText(/Waiting for the company\.$/)).toBeVisible({ timeout: 15_000 });
    await dump(page, "site-7-requested", "site");
  });
  await step("company-mail-1", async () => dumpMail("company-mail-1-after-request", await outboxTo(request, company.email), "company"));
  await step("company-6-confirm", async () => {
    await companyPage.goto(`/jobs/${requestId}`);
    await dump(companyPage, "company-6-job-page-site-asked", "company");
    await companyPage.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(companyPage.getByText(/^(Confirmed\.|Agreed to meet on )/).first()).toBeVisible({ timeout: 20_000 });
    await dump(companyPage, "company-7-confirmed", "company");
  });
  await step("mail-after-intro", async () => {
    dumpMail("site-mail-4-after-introduction", await outbox(request, requestId), "site");
    dumpMail("company-mail-2-after-introduction", await outboxTo(request, company.email), "company");
    fs.appendFileSync(path.join(WORDS, "_job.txt"), `after introduction: ${JSON.stringify(await jobRecord(request, requestId))}\n`);
  });
  // One real delivery pass: what is sent and what the dispatch re-check cancels (a "company applied" email once introduced).
  await step("deliver-after-intro", async () => {
    const sent = await deliverOutbox(request);
    fs.writeFileSync(path.join(WORDS, "_delivered-after-intro.txt"), sent.map(mail => `${mail.subject} -> ${mail.to.map(to => to.replace(/@.*/, "@…")).join(",")}`).join("\n"));
    dumpMail("site-mail-4b-after-delivery", await outbox(request, requestId), "site");
  });
  await step("site-8-introduced", async () => { await page.goto(jobUrl); await dump(page, "site-8-job-page-introduced", "site"); });
  await step("company-8-introduced", async () => { await companyPage.goto(`/jobs/${requestId}`); await dump(companyPage, "company-8-job-page-introduced", "company"); });

  // 6. "Your jobs": the site's own list, by email.
  await step("site-9-your-jobs", async () => {
    await page.goto(jobUrl);
    await page.getByRole("button", { name: "Your jobs ›", exact: true }).click();
    await page.waitForTimeout(1_000);
    await dump(page, "site-9-your-jobs-pressed", "site");
    dumpMail("site-mail-5-your-jobs", await outboxTo(request, site.email), "site");
  });
  await companyContext.close();
  fs.writeFileSync(path.join(WORDS, "_missing-routes-journey.txt"), missing.join("\n"));
});

test("a second company answers on a fresh job: Need more details, then Apply; the site's emails", async ({ page, request, browser }) => {
  test.setTimeout(900_000);
  const stamp = String(Date.now()).slice(-6);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.10.3.${(Number(stamp) % 200) + 1}` });
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Stack the boxes from the shelf onto the pallet.");
  await page.locator("#start-location").fill("Dayton, Ohio");
  await page.locator("#start-email").fill(`site-j-2-${stamp}@example.test`);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const { requestId } = jobOf(jobUrl);
  const linkRow = (await outbox(request, requestId)).find(row => row.kind === "task_received");
  if (linkRow && linkIn(linkRow.body)) await page.goto(local(linkIn(linkRow.body)!));
  const company: Company = { email: `ops-${stamp}@brindle-robotics.example.test`, name: `Brindle Robotics ${stampInLetters(stamp)}`,
    website: "https://brindle-robotics.example.test", contact: "Sam Fieldtest", password: "lane-j-company-pass",
    ip: `10.10.4.${(Number(stamp) % 200) + 1}` };
  await applyAndApprove(request, company);
  const { context, page: companyPage } = await companyBrowser(browser, company, missing, requestId);
  await step("company-b-1-job-page", async () => { await companyPage.goto(`/jobs/${requestId}`); await dump(companyPage, "company-b-1-job-page", "company"); });
  await step("company-b-2-question", async () => {
    const form = companyPage.getByRole("form", { name: "Your response" });
    await form.getByLabel("Need more details", { exact: true }).check();
    await dump(companyPage, "company-b-2-form-need-details", "company");
    await form.getByRole("textbox").first().fill("Is the pallet on the floor or on a stand?");
    await form.getByRole("button", { name: "Send" }).click();
    await companyPage.waitForTimeout(2_000);
    await dump(companyPage, "company-b-3-after-question", "company");
  });
  await step("site-b-mail-1", async () => dumpMail("site-b-mail-1-after-question", await outbox(request, requestId), "site"));
  await step("site-b-1-page", async () => { await page.goto(jobUrl); await dump(page, "site-b-1-job-page-question", "site"); });
  await step("company-b-4-apply", async () => {
    await companyPage.goto(`/jobs/${requestId}`);
    const form = companyPage.getByRole("form", { name: "Your response" });
    await form.getByLabel("Apply", { exact: true }).check();
    await dump(companyPage, "company-b-4-form-apply", "company");
    await form.getByRole("button", { name: "Send" }).click();
    await companyPage.waitForTimeout(2_000);
    await dump(companyPage, "company-b-5-after-apply", "company");
  });
  await step("site-b-mail-2", async () => dumpMail("site-b-mail-2-after-apply", await outbox(request, requestId), "site"));
  await step("site-b-2-page", async () => { await page.goto(jobUrl); await dump(page, "site-b-2-job-page-applicant", "site"); });
  await step("site-b-3-accept", async () => {
    const accept = page.getByRole("button", { name: "Accept", exact: true }).first();
    await accept.click();
    await page.waitForTimeout(2_000);
    await dump(page, "site-b-3-accepted", "site");
    dumpMail("site-b-mail-3-after-accept", await outbox(request, requestId), "site");
    dumpMail("company-b-mail-after-accept", await outboxTo(request, company.email), "company");
  });
  await step("site-b-4-withdraw", async () => {
    await page.goto(jobUrl);
    await dump(page, "site-b-4-before-withdraw", "site");
  });
  await context.close();
});

test("a site outside the United States: saved, never listed, and what it is told", async ({ page, request }) => {
  const stamp = String(Date.now()).slice(-6);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.10.5.${(Number(stamp) % 200) + 1}` });
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Move each tray from the oven rack onto the cooling shelf.");
  await page.locator("#start-location").fill("Toronto");
  await page.locator("#start-email").fill(`site-j-3-${stamp}@example.test`);
  await pickSitePlace(page, undefined, { country: "CA" });
  await dump(page, "site-n-0-form-non-us", "site");
  await page.getByRole("button", { name: "Save my job", exact: true }).click();
  await page.waitForTimeout(3_000);
  await dump(page, "site-n-1-saved", "site");
  const rows = await outboxTo(request, `site-j-3-${stamp}@example.test`);
  dumpMail("site-n-mail-1", rows, "site");
  const emailed = rows.map(row => linkIn(row.body)).find(Boolean);
  if (emailed) {
    await page.goto(local(emailed));
    await dump(page, "site-n-2-job-page-from-email", "site");
    const { requestId } = jobOf(local(emailed));
    fs.writeFileSync(path.join(WORDS, "_job-non-us.txt"), JSON.stringify((await jobRecord(request, requestId)).access));
  }
});

test.afterAll(() => {
  // What the guides settle, whatever the wording: "deployment", never "pilot"; no price on what a site reads.
  const pilot = seen.filter(entry => /\bpilots?\b/i.test(entry.text)).map(entry => `${entry.name}: ${entry.text.match(/.{0,60}\bpilots?\b.{0,60}/i)?.[0]}`);
  // A company's own figure may reach a site only labelled as the company's own, not a quote (AGENTS.md).
  const price = seen.filter(entry => entry.side !== "company" && PRICE_PATTERN.test(entry.text) && !/not a quote/i.test(entry.text))
    .map(entry => `${entry.name}: ${entry.text.match(new RegExp(`.{0,60}(?:${PRICE_PATTERN.source}).{0,60}`, "i"))?.[0]}`);
  fs.writeFileSync(path.join(WORDS, "_rules.txt"), `pilot:\n${pilot.join("\n")}\n\nprice on site/public side:\n${price.join("\n")}\n\nsteps failed:\n${failures.join("\n")}\n`);
});
