/**
 * Lane H of the stress test of 2026-11-29: every screen of both sides of the describe-first workflow, in the harness's
 * Chromium, at 390, 768 and 1280 px, for four kinds of job (`READER_JOB_KINDS` a described job can reach from its
 * sentence: pick and place, palletizing, machine tending, other). Each screen is audited by `qa-h-audit.ts` and
 * screenshotted into the lane's evidence folder; the walk records what it finds and does not stop on it (findings are
 * triaged by hand from `audit-results.json` and `driver-notes.log`). The regressions for fixed defects are their own
 * tests (`qa-h-fixes.spec.ts`, `client/tests`).
 *
 * Same harness as the core journey: real handlers, Firebase emulators, scripted model passes, an outbox that never
 * reaches a mail provider. Every address is synthetic (`@example.test`); every client address is 10.8.x.y.
 */
import { test, expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ORIGIN, FIRESTORE_EMULATOR, localOnly, account, csrf, decide, outbox, jobRecord, tick, publishCompanyClip, autoSend, VIDEO,
  type Company } from "../helpers/journey";
import fs from "node:fs";
import { JOB_DESCRIPTION_MAX_LENGTH } from "../../client/src/lib/jobDescriptionLimit";
import { audit, sweep, focused, note, flush, evidenceShot, settle, EVIDENCE } from "./qa-h-audit";
import { pickSitePlace } from "../helpers/sitePlace";

test.describe.configure({ mode: "serial", timeout: 1_800_000 });

const stamp = String(Date.now()).slice(-6);
const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
let ipCounter = 10;
const nextIp = () => `10.8.${ipCounter++}.${(Number(stamp.slice(-2)) % 200) + 20}`;

/** The four kinds a described job reaches from its sentence, and a sentence for each. */
export const KINDS = [
  { kind: "pick_and_place", sentence: "Pick up each sealed carton from the end of the conveyor and place it on the cart." },
  { kind: "palletizing", sentence: "Stack the sealed cases from the end of the line onto a pallet, five layers high." },
  { kind: "machine_tending", sentence: "Load each steel blank into the CNC machine and unload the finished part onto the rack." },
  { kind: "other", sentence: "Wipe down the tables in the break room after each shift." },
] as const;

type Job = { kind: string; email: string; token: string; requestId: string; jobUrl: string; ownerLink: string | null; ip: string };
const jobs: Job[] = [];
const missing: string[] = [];

function requestIdOf(token: string) {
  return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string;
}

async function siteContext(browser: Browser, ip: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  context.setDefaultTimeout(30_000);
  context.setDefaultNavigationTimeout(45_000);
  await localOnly(context, missing);
  return context;
}

/** Post a described job on the start form; stop on the quick taps. */
async function post(page: Page, input: { sentence: string; place: string; email: string }) {
  await page.goto("/contact/site-operator", { waitUntil: "load" });
  await page.locator("#start-task").fill(input.sentence);
  await page.locator("#start-location").fill(input.place);
  await page.locator("#start-email").fill(input.email);
  await pickSitePlace(page);
  const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const response = await answered;
  expect(response.status()).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const token = new URL(page.url()).pathname.split("/").pop()!;
  return { token, requestId: requestIdOf(token), jobUrl: `${ORIGIN}/capture-upload/${token}` };
}

/** The owner link in the job's emails (the one that proves the poster's address). */
async function emailedLink(request: APIRequestContext, requestId: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const rows = await outbox(request, requestId);
    for (const row of rows) {
      const match = /https?:\/\/[^\s]+\/capture-upload\/[A-Za-z0-9._-]+/.exec(row.body ?? "");
      if (match) return { link: `${ORIGIN}${new URL(match[0]).pathname}`, kinds: rows.map(item => item.kind) };
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return { link: null, kinds: (await outbox(request, requestId)).map(item => item.kind) };
}

async function safely(label: string, run: () => Promise<void>) {
  try { await run(); note(`OK ${label}`); }
  catch (error) { note(`FAILED ${label}: ${String(error).replace(/\s+/g, " ").slice(0, 600)}`); }
}

test("site: the start form, its errors and long text", async ({ browser }) => {
  const context = await siteContext(browser, nextIp());
  const page = await context.newPage();
  await safely("start form empty", async () => {
    await page.goto("/contact/site-operator", { waitUntil: "load" });
    await sweep(page, "site-start-empty");
  });
  await safely("start form errors", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
    await page.waitForTimeout(300);
    note(`start errors: focus after empty submit = ${await focused(page)}`);
    const text = await page.locator("form").first().innerText();
    note(`start errors: text = ${text.replace(/\s+/g, " ").slice(0, 900)}`);
    await sweep(page, "site-start-errors", { tab: false });
    // A bad email.
    await page.locator("#start-task").fill("Move the boxes.");
    await page.locator("#start-location").fill("Austin, TX");
    await pickSitePlace(page);
    await page.locator("#start-email").fill("not-an-email");
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
    await page.waitForTimeout(300);
    note(`start bad email: focus = ${await focused(page)}; describedby = ${await page.locator("#start-email").getAttribute("aria-describedby")}; invalid=${await page.locator("#start-email").getAttribute("aria-invalid")}`);
    await audit(page, "site-start-bad-email", 390, { tab: false });
  });
  await safely("start form long text", async () => {
    await page.goto("/contact/site-operator", { waitUntil: "load" });
    const long = ("Pick up each sealed carton of frozen vegetables from the end of the spiral conveyor and place it squarely on the rolling cart beside the line. ").repeat(40).slice(0, JOB_DESCRIPTION_MAX_LENGTH);
    await page.locator("#start-task").fill(long);
    await page.locator("#start-location").fill("Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch-on-the-Mississippi, Rancho Santa Margarita Unincorporated County, TX");
    await page.locator("#start-email").fill("site-h-long-address-for-a-very-long-mailbox-name@example.test");
    await page.locator("details.dj-more summary").click().catch(() => undefined);
    await sweep(page, "site-start-long", { tab: false });
    await page.locator("#start-task").fill(`${long}x`);
    await page.waitForTimeout(200);
    note(`start over limit: alert = ${await page.locator("#start-task").evaluate(el => el.getAttribute("aria-describedby"))}; text = ${(await page.locator("form").first().innerText()).replace(/\s+/g, " ").slice(0, 400)}`);
    await audit(page, "site-start-over-limit", 390, { tab: false });
  });
  await safely("start form failing post", async () => {
    await page.goto("/contact/site-operator", { waitUntil: "load" });
    await page.route("**/api/inbound-request", route => route.fulfill({ status: 503, json: { message: "Synthetic outage." } }));
    await page.locator("#start-task").fill("Move the boxes from the shelf to the cart.");
    await page.locator("#start-location").fill("Austin, TX");
    await pickSitePlace(page);
    await page.locator("#start-email").fill(`site-h-fail-${stamp}@example.test`);
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
    await page.waitForTimeout(800);
    note(`start failing post: focus=${await focused(page)} text=${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 700)}`);
    await sweep(page, "site-start-failed", { tab: false });
    await page.unroute("**/api/inbound-request");
    await page.reload();
    note(`start after reload: ${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 500)}`);
    await audit(page, "site-start-recover", 390, { tab: false });
  });
  await context.close();
  flush();
});

test("site: post four kinds, the quick taps, the posted state, a held sentence, proof and Your jobs", async ({ browser, request }) => {
  for (const [index, { kind, sentence }] of KINDS.entries()) {
    const ip = nextIp();
    const context = await siteContext(browser, ip);
    const page = await context.newPage();
    const email = `site-h-${stamp}-${index + 1}@example.test`;
    await safely(`post ${kind}`, async () => {
      const posted = await post(page, { sentence, place: index === 0 ? "Austin, TX" : index === 1 ? "Rancho Santa Margarita, CA" : index === 2 ? "Dayton, OH" : "Portland, OR", email });
      jobs.push({ kind, email, ...posted, ownerLink: null, ip });
      note(`posted ${kind}: requestId=${posted.requestId}`);
      note(`taps ${kind} focus after post = ${await focused(page)}`);
      await page.locator("#dj-taps-question").waitFor({ timeout: 30_000 });
      note(`taps ${kind} first question: ${(await page.getByRole("heading", { level: 1 }).first().innerText())}`);
      await sweep(page, `site-taps-${kind}`);
      // One tap, then where focus lands.
      await page.setViewportSize({ width: 390, height: 844 });
      const chip = page.locator(".dj-chips button").first();
      await chip.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(600);
      note(`taps ${kind} after a tap: focus=${await focused(page)} question=${await page.getByRole("heading", { level: 1 }).first().innerText().catch(() => "?")}`);
      if (index === 0) {
        // Answer the rest by keyboard, auditing the second and the last.
        await audit(page, `site-taps-${kind}-q2`, 390);
        for (let step = 0; step < 10; step++) {
          if (!(await page.locator(".dj-taps").count())) break;
          await page.locator(".dj-chips button").first().click();
          await page.waitForTimeout(400);
        }
        note(`taps ${kind} after the last tap: focus=${await focused(page)} text=${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400)}`);
      } else {
        // Refresh on a tap keeps the step? Back?
        await page.reload({ waitUntil: "load" });
        note(`taps ${kind} after refresh: url=${page.url().replace(/capture-upload\/[^?]+/, "capture-upload/<token>")} heading=${await page.getByRole("heading", { level: 1 }).first().innerText().catch(() => "?")}`);
        await page.getByRole("button", { name: "Skip for now", exact: true }).click();
        await page.waitForTimeout(400);
        note(`taps ${kind} after Skip for now: focus=${await focused(page)}`);
      }
      await sweep(page, `site-posted-${kind}`);
      await page.getByRole("button", { name: "See my job", exact: true }).click();
      await page.waitForTimeout(600);
      note(`posted ${kind} after See my job: focus=${await focused(page)}`);
      await sweep(page, `site-job-not-proven-${kind}`);
      // Back from the job page.
      await page.goBack({ waitUntil: "load" }).catch(() => undefined);
      note(`posted ${kind} Back: url=${page.url().replace(/capture-upload\/[^?#]+/, "capture-upload/<token>")} heading=${await page.getByRole("heading", { level: 1 }).first().innerText().catch(() => "?")}`);
      await page.goForward({ waitUntil: "load" }).catch(() => undefined);
    });
    await context.close();
  }
  flush();

  // A sentence with a phone number and a street address: held, asked to reword.
  await safely("held sentence", async () => {
    const context = await siteContext(browser, nextIp());
    const page = await context.newPage();
    const posted = await post(page, { sentence: "Move the totes from 12 Testfield Road to the dock, call 555-201-0199 before you come.", place: "Austin, TX",
      email: `site-h-${stamp}-held@example.test` });
    await page.getByRole("button", { name: "Skip for now", exact: true }).click();
    await sweep(page, "site-posted-held");
    await page.getByRole("button", { name: "See my job", exact: true }).click();
    const { link } = await emailedLink(request, posted.requestId);
    if (link) await page.goto(link, { waitUntil: "load" });
    await settle(page);
    await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`held: text=${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 900)}`);
    await sweep(page, "site-job-held");
    // Reword with a failing save, then a good one.
    const form = page.getByRole("form", { name: "Reword your job" });
    if (await form.count()) {
      await page.route("**/api/site-task-brief/*/confirm", route => route.fulfill({ status: 500, json: { error: "x" } }));
      await form.getByRole("button").click();
      await page.waitForTimeout(500);
      await audit(page, "site-job-held-save-failed", 390, { tab: false });
      await page.unroute("**/api/site-task-brief/*/confirm");
      await form.locator("textarea").fill("Move the totes from the back room to the dock.");
      await form.getByRole("button").click();
      await page.waitForTimeout(1500);
      note(`held reworded: focus=${await focused(page)} text=${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 600)}`);
      await audit(page, "site-job-held-reworded", 390);
    }
    await context.close();
  });

  // Proof: each job's emailed link opened.
  for (const job of jobs) {
    await safely(`proof ${job.kind}`, async () => {
      const { link, kinds } = await emailedLink(request, job.requestId);
      job.ownerLink = link;
      note(`proof ${job.kind}: outbox kinds=${kinds.join(",")} link=${link ? "yes" : "no"}`);
      if (!link) return;
      const context = await siteContext(browser, job.ip);
      const page = await context.newPage();
      await page.goto(link, { waitUntil: "load" });
      await settle(page);
      await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
      const record = await jobRecord(request, job.requestId);
      note(`proof ${job.kind}: listed=${record.access.listed} reason=${record.access.reason}`);
      note(`listed ${job.kind}: text=${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 900)}`);
      await sweep(page, `site-job-listed-no-company-${job.kind}`);
      if (job === jobs[0]) await evidenceShot(page, "site-job-listed-no-company", 390);
      await context.close();
    });
  }
  flush();

  // Your jobs: the button, the email, the list, a bad link, a failing list.
  await safely("your jobs", async () => {
    const job = jobs[0];
    const context = await siteContext(browser, job.ip);
    const page = await context.newPage();
    await page.goto(job.ownerLink ?? job.jobUrl, { waitUntil: "load" });
    await settle(page);
    await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    const button = page.getByRole("button", { name: /Your jobs/ });
    note(`your jobs button count=${await button.count()}`);
    if (await button.count()) {
      await button.first().click();
      await page.waitForTimeout(1200);
      note(`your jobs after press: focus=${await focused(page)} text=${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(-500)}`);
      await audit(page, "site-job-your-jobs-sent", 390, { tab: false });
    }
    // The list's link from the outbox, to the poster's address.
    let listLink: string | null = null;
    for (let attempt = 0; attempt < 20 && !listLink; attempt++) {
      const rows = await outbox(request, job.requestId);
      for (const row of rows) {
        const match = /https?:\/\/[^\s]+\/your-jobs\/[A-Za-z0-9._-]+/.exec(row.body ?? "");
        if (match) listLink = `${ORIGIN}${new URL(match[0]).pathname}`;
      }
      if (!listLink) await new Promise(resolve => setTimeout(resolve, 500));
    }
    note(`your jobs link=${listLink ? "yes" : "no"}`);
    if (listLink) {
      await page.goto(listLink, { waitUntil: "load" });
      await page.waitForTimeout(800);
      note(`your jobs page: ${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 900)}`);
      await sweep(page, "site-your-jobs");
      await page.route("**/api/your-jobs/**", route => route.fulfill({ status: 500, json: { error: "x" } }));
      await page.reload({ waitUntil: "load" });
      await page.waitForTimeout(800);
      await sweep(page, "site-your-jobs-failing", { tab: false });
      await page.unroute("**/api/your-jobs/**");
      await page.route("**/api/your-jobs/**", async route => { await new Promise(resolve => setTimeout(resolve, 4000)); await route.continue(); });
      await page.goto(listLink);
      await page.waitForTimeout(500);
      await audit(page, "site-your-jobs-loading", 390, { tab: false });
      await page.unroute("**/api/your-jobs/**");
    }
    await page.goto(`${ORIGIN}/your-jobs/not-a-real-token`, { waitUntil: "load" });
    await page.waitForTimeout(800);
    await sweep(page, "site-your-jobs-bad-link", { tab: false });
    await context.close();
  });
  flush();
  fs.writeFileSync(`${EVIDENCE}/jobs.json`, JSON.stringify(jobs.map(job => ({ ...job, email: "(synthetic)" })), null, 1));
  expect(missing).toEqual([]);
});

/** A made-up deployment company at a made-up domain, from the lane's own addresses. */
function companyOf(word: string, name: string, index: number): Company {
  return { email: `co-h-${stamp}-${index}@${word}-robotics.example.test`, name, website: `https://${word}-robotics.example.test`,
    contact: `Casey ${letters(word)}`, password: "lane-h-company-pass", ip: `10.8.${200 + index}.${(Number(stamp.slice(-2)) % 200) + 20}` };
}

async function approve(request: APIRequestContext, company: Company) {
  const headers = await csrf(request);
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...headers, "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website } });
  note(`apply ${company.name.slice(0, 20)}: ${applied.status()}`);
  await decide(request, company.email, "approved");
  await account(request, company.email, company.password);
}

/** The company's own browser, signed in through the sign-in page (Terms accepted on the first job page it opens). */
async function companyContext(browser: Browser, company: Company, jobId: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": company.ip } });
  context.setDefaultTimeout(30_000);
  context.setDefaultNavigationTimeout(45_000);
  await localOnly(context, missing);
  await context.addInitScript(firestore => { Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } }); }, FIRESTORE_EMULATOR);
  const page = await context.newPage();
  await page.goto(`/sign-in?next=${encodeURIComponent(`/jobs/${jobId}`)}`);
  await settle(page);
  await sweep(page, "company-sign-in", { widths: [390, 1280] });
  await page.locator("#email").fill(company.email);
  await page.locator("#password").fill(company.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${jobId}`), { timeout: 30_000 });
  const prompt = page.getByRole("button", { name: "I agree to the Terms and Privacy Policy" });
  await expect(prompt).toBeVisible({ timeout: 30_000 });
  await audit(page, "company-terms-prompt", 390);
  await evidenceShot(page, "company-terms-prompt", 390);
  await prompt.click();
  await settle(page);
  return { context, page };
}

const text = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");

test("company and site: offers, Find jobs, job pages, answers, a video, an introduction, withdrawal, /companies, gates", async ({ browser, request }) => {
  test.skip(jobs.length < 2, "needs the site's jobs from the test before");
  const [jobA, jobB, jobC, jobD] = jobs;
  const coA = companyOf("north", "Northgate Robotics", 1);
  // A long name, at the name field's limit or near it, for the cards and the company page.
  const coB = companyOf("quillon", "Quillon Autonomous Material Handling and Robotic Deployment Services of the Greater Pacific Northwest", 2);
  for (const company of [coA, coB]) await safely(`approve ${company.name.slice(0, 12)}`, () => approve(request, company));
  await autoSend(request).catch(() => undefined);

  // Sign-in gates, signed out.
  await safely("gates signed out", async () => {
    const context = await siteContext(browser, nextIp());
    const page = await context.newPage();
    await page.goto(`/jobs/${jobA.requestId}`);
    await sweep(page, "company-job-gate-signed-out");
    await page.goto("/settings/deployment-offer");
    await settle(page);
    note(`gate offer settings signed out: url=${page.url()} text=${(await text(page)).slice(0, 300)}`);
    await sweep(page, "company-offer-settings-signed-out", { tab: false });
    await page.goto("/contact/robot-team");
    await sweep(page, "company-find-jobs-signed-out");
    await context.close();
  });

  const A = await companyContext(browser, coA, jobA.requestId);
  await safely("company job page no video", async () => {
    note(`company job A: ${(await text(A.page)).slice(0, 1500)}`);
    await sweep(A.page, `company-job-novideo-${jobA.kind}`);
    for (const job of [jobB, jobC, jobD].filter(Boolean)) {
      await A.page.goto(`/jobs/${job.requestId}`);
      await sweep(A.page, `company-job-novideo-${job.kind}`, { widths: [390] });
    }
  });
  await safely("company answer form", async () => {
    await A.page.goto(`/jobs/${jobA.requestId}`);
    await settle(A.page);
    const form = A.page.getByRole("form", { name: "Your response" });
    await form.getByLabel("Apply", { exact: true }).check();
    await A.page.waitForTimeout(300);
    await sweep(A.page, "company-answer-apply-open", { tab: false });
    await form.getByLabel("How you charge").selectOption({ index: 2 });
    await form.getByLabel("From", { exact: true }).fill("0,35");
    await form.getByRole("button", { name: "Send" }).click();
    await A.page.waitForTimeout(800);
    note(`company answer refused: focus=${await focused(A.page)}`);
    await audit(A.page, "company-answer-refused", 390, { tab: false });
    await form.getByLabel("Not a fit", { exact: true }).check();
    await A.page.waitForTimeout(200);
    await audit(A.page, "company-answer-not-a-fit", 390, { tab: false });
  });
  // Find jobs, with filters and an empty result.
  await safely("find jobs", async () => {
    await A.page.goto("/contact/robot-team");
    await settle(A.page);
    note(`find jobs: ${(await text(A.page)).slice(0, 1200)}`);
    await sweep(A.page, "company-find-jobs");
    await A.page.getByPlaceholder("Search jobs").fill("zzzz no such job");
    await A.page.waitForTimeout(300);
    note(`find jobs empty: focus=${await focused(A.page)}`);
    await sweep(A.page, "company-find-jobs-empty", { tab: false });
    await A.page.getByRole("button", { name: "Clear filters" }).click();
    note(`find jobs clear: focus=${await focused(A.page)}`);
    // Back from a job keeps the search (the filters ride in the job link's "from").
    await A.page.getByPlaceholder("Search jobs").fill("Wipe");
    await A.page.getByRole("link", { name: /View job/ }).first().click();
    await settle(A.page);
    await A.page.goBack();
    await settle(A.page);
    note(`find jobs Back from a job: search=${await A.page.getByPlaceholder("Search jobs").inputValue().catch(() => "?")} url=${A.page.url()}`);
    await A.page.getByPlaceholder("Search jobs").fill("");
    await A.page.getByLabel(/video/i).first().check().catch(() => undefined);
    await audit(A.page, "company-find-jobs-video-filter", 390, { tab: false });
    await A.page.route("**/api/site-worlds/**", route => route.request().method() === "GET" && /tasks|library|jobs/.test(route.request().url())
      ? route.fulfill({ status: 500, json: { error: "x" } }) : route.continue());
    await A.page.reload();
    await settle(A.page);
    note(`find jobs failing: ${(await text(A.page)).slice(0, 400)}`);
    await audit(A.page, "company-find-jobs-failing", 390, { tab: false });
    await A.page.unroute("**/api/site-worlds/**");
  });
  // The deployment offer settings: empty, a refusal, published.
  await safely("offer settings", async () => {
    await A.page.goto("/settings/deployment-offer");
    await settle(A.page);
    note(`offer settings: ${(await text(A.page)).slice(0, 1500)}`);
    await sweep(A.page, "company-offer-settings-empty");
    const form = A.page.getByRole("form", { name: "Your deployment offer" });
    await form.getByRole("button", { name: "Publish" }).click();
    await A.page.waitForTimeout(400);
    note(`offer settings refused: focus=${await focused(A.page)} status=${await A.page.getByRole("status").allInnerTexts()}`);
    await audit(A.page, "company-offer-settings-refused", 390, { tab: false });
    for (const label of ["Pick and place", "Palletizing", "Machine tending", "Cleaning", "Other hands-on jobs"]) await form.getByLabel(label, { exact: true }).check();
    // Past work and the robots sit under "More about your offer (optional)", folded, since 2026-11-30 (C-11): opened first
    // unless a refusal opened it (stress3 site, 2026-12-01).
    const fold = form.locator("details.ws-offer-more");
    if (await fold.count() && !(await fold.evaluate(element => (element as HTMLDetailsElement).open))) await fold.locator("summary").click();
    const add = form.getByRole("button", { name: "Add past work" });
    if (await add.count()) {
      await add.click();
      await form.getByLabel("What you did, in one line").fill("Palletized sealed cases at the end of two bottling lines on two shifts for three years running");
    }
    // A robot, a card each since 2026-12-06 (an option for the owner: "just copy the ui/ux of how robowork does it").
    const robot = form.getByRole("button", { name: "Add a robot" });
    if (await robot.count()) {
      await robot.click();
      const card = form.locator("li.of-robot-card").first();
      await card.getByRole("combobox", { name: "Robot name" }).fill("UR10e");
      await card.getByRole("combobox", { name: "Robot name" }).press("Escape");
      if (await card.getByRole("combobox", { name: "Kind of robot" }).count()) await card.getByRole("combobox", { name: "Kind of robot" }).selectOption("arm");
    }
    await sweep(A.page, "company-offer-settings-filled", { tab: false });
    await form.getByRole("button", { name: "Publish" }).click();
    await A.page.waitForTimeout(1500);
    note(`offer published: status=${await A.page.getByRole("status").allInnerTexts()}`);
    await sweep(A.page, "company-offer-settings-published");
  });
  // Company B publishes too, with the long name.
  const B = await companyContext(browser, coB, jobA.requestId);
  await safely("company B offer", async () => {
    await B.page.goto("/settings/deployment-offer");
    await settle(B.page);
    const form = B.page.getByRole("form", { name: "Your deployment offer" });
    for (const label of ["Pick and place", "Palletizing", "Machine tending", "Cleaning", "Other hands-on jobs"]) await form.getByLabel(label, { exact: true }).check();
    // The terms sit under "More about your offer (optional)", folded, since 2026-11-30 (C-11, "The deployment offer is one
    // press from a company's home"): opened before the amount (stress3 site, 2026-12-01).
    await form.getByText("More about your offer (optional)", { exact: true }).click();
    // What the site pays sits under "Charge another way", beneath the robots, since 2026-12-06 (an option for the owner).
    await form.getByText("Charge another way", { exact: true }).click();
    await form.getByLabel("A one-time amount").check();
    await form.getByLabel("From, in US dollars").fill("1,200");
    await form.getByLabel("To, in US dollars").fill("2,400");
    await form.getByRole("button", { name: "Publish" }).click();
    await B.page.waitForTimeout(1500);
    note(`offer B published: status=${await B.page.getByRole("status").allInnerTexts()}`);
    await audit(B.page, "company-offer-settings-published-long-name", 390);
  });

  // The site: offers that fit; ask for one (job A).
  const site = await siteContext(browser, jobA.ip);
  const sitePage = await site.newPage();
  await safely("site offers that fit", async () => {
    await sitePage.goto(jobA.ownerLink ?? jobA.jobUrl);
    await settle(sitePage);
    await sitePage.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`site offers: ${(await text(sitePage)).slice(0, 2000)}`);
    await sweep(sitePage, `site-job-offers-${jobA.kind}`);
    // The company's page over the job page: focus in, Tab inside, Escape.
    const nameButton = sitePage.locator(".pilot-offer-profile-link").first();
    await nameButton.click();
    await sitePage.waitForTimeout(800);
    note(`profile dialog: focus=${await focused(sitePage)}`);
    const inside: string[] = [];
    for (let stop = 0; stop < 25; stop++) {
      await sitePage.keyboard.press("Tab");
      inside.push(await sitePage.evaluate(() => (document.activeElement?.closest("[role=dialog]") ? "in" : "OUT")));
    }
    note(`profile dialog Tab x25: ${inside.join(",")}`);
    await audit(sitePage, "site-offer-profile-dialog", 390, { tab: false });
    await audit(sitePage, "site-offer-profile-dialog", 1280, { tab: false });
    await sitePage.keyboard.press("Escape");
    note(`profile dialog closed: focus=${await focused(sitePage)}`);
    await sitePage.getByRole("button", { name: "Ask to meet" }).first().click();
    await sitePage.waitForTimeout(1200);
    note(`requested: focus=${await focused(sitePage)} ${(await text(sitePage)).slice(0, 1200)}`);
    await sweep(sitePage, `site-job-offer-requested-${jobA.kind}`);
  });
  // The company confirms: the introduction and the deployment sheet on both pages.
  await safely("company confirms", async () => {
    // Which company did the site ask? The first card.
    for (const C of [A, B]) {
      await C.page.goto(`/jobs/${jobA.requestId}`);
      await settle(C.page);
      const confirm = C.page.getByRole("button", { name: "Confirm", exact: true });
      await confirm.waitFor({ timeout: 15_000 }).catch(() => undefined);
      if (await confirm.count()) {
        await sweep(C.page, "company-job-request-banner");
        await confirm.click();
        await C.page.waitForTimeout(1500);
        note(`confirmed: ${(await text(C.page)).slice(0, 1200)}`);
        await sweep(C.page, "company-job-introduced-sheet");
        break;
      }
    }
    await sitePage.reload();
    await settle(sitePage);
    await sitePage.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`site introduced: ${(await text(sitePage)).slice(0, 2000)}`);
    await sweep(sitePage, `site-job-introduced-${jobA.kind}`);
    const sheet = sitePage.locator("details").filter({ hasText: "Deployment sheet" }).first();
    if (await sheet.count()) { await sheet.locator("summary").click(); await audit(sitePage, "site-job-introduced-sheet-open", 390); }
  });

  // Job B: a company asks for a video; the site sees it and adds one; the company sees the video.
  if (jobB) await safely("ask for a video", async () => {
    await A.page.goto(`/jobs/${jobB.requestId}`);
    await settle(A.page);
    await A.page.getByRole("button", { name: "Ask for a video" }).click();
    await A.page.waitForTimeout(1000);
    note(`asked video: focus=${await focused(A.page)}`);
    await audit(A.page, "company-job-video-asked", 390);
    const siteB = await siteContext(browser, jobB.ip);
    const page = await siteB.newPage();
    await page.goto(jobB.ownerLink ?? jobB.jobUrl);
    await settle(page);
    await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`site asked video: ${(await text(page)).slice(0, 1200)}`);
    await sweep(page, `site-job-video-asked-${jobB.kind}`);
    await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
    await page.waitForTimeout(800);
    note(`add video: focus=${await focused(page)} url=${page.url().replace(/capture-upload\/[^?]+/, "capture-upload/<token>")}`);
    await sweep(page, `site-add-video-agreement-${jobB.kind}`);
    await page.reload();
    await settle(page);
    note(`add video after refresh: ${(await text(page)).slice(0, 300)}`);
    await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
    await page.waitForTimeout(800);
    note(`agreed: focus=${await focused(page)}`);
    await sweep(page, `site-add-video-choose-${jobB.kind}`);
    const uploaded = page.waitForResponse(response => response.request().method() === "POST"
      && /\/api\/self-capture\/uploads\/[^/]+(?:\/parts\/complete)?$/.test(new URL(response.url()).pathname), { timeout: 60_000 });
    await page.locator('input[type="file"]').first().setInputFiles(VIDEO);
    await uploaded;
    await page.getByText("Video received.", { exact: true }).first().waitFor({ timeout: 60_000 });
    note(`video received: focus=${await focused(page)}`);
    await sweep(page, `site-add-video-received-${jobB.kind}`);
    await tick(request, jobB.requestId);
    await publishCompanyClip(request, jobB.requestId);
    await page.reload();
    await settle(page);
    await page.getByRole("heading", { level: 1, name: "Your job" }).waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`site job with video: ${(await text(page)).slice(0, 1500)}`);
    await sweep(page, `site-job-with-video-${jobB.kind}`);
    await evidenceShot(page, "site-job-with-video", 768);
    await A.page.goto(`/jobs/${jobB.requestId}`);
    await settle(A.page);
    note(`company job with video: ${(await text(A.page)).slice(0, 1500)}`);
    await sweep(A.page, `company-job-with-video-${jobB.kind}`);
    await siteB.close();
  });

  // Job C: company A applies; company B sends its offer; the site sees both.
  if (jobC) await safely("responses and a sent offer", async () => {
    await A.page.goto(`/jobs/${jobC.requestId}`);
    await settle(A.page);
    const form = A.page.getByRole("form", { name: "Your response" });
    await form.getByLabel("Apply", { exact: true }).check();
    await form.getByRole("textbox").first().fill("We run carton cells at three plants and can visit within two weeks.");
    await form.getByRole("button", { name: "Send" }).click();
    await A.page.waitForTimeout(1500);
    note(`company applied: focus=${await focused(A.page)} status=${await form.getByRole("status").allInnerTexts().catch(() => [])}`);
    await audit(A.page, "company-answer-sent", 390);
    await B.page.goto(`/jobs/${jobC.requestId}`);
    await settle(B.page);
    const send = B.page.getByRole("button", { name: "Send my offer" });
    await send.waitFor({ timeout: 15_000 }).catch(() => undefined);
    if (await send.count()) {
      await sweep(B.page, "company-job-offer-fits");
      await send.click();
      await B.page.waitForTimeout(1500);
      await audit(B.page, "company-job-offer-sent", 390);
    } else note("company B: no Send my offer on job C");
    const siteC = await siteContext(browser, jobC.ip);
    const page = await siteC.newPage();
    await page.goto(jobC.ownerLink ?? jobC.jobUrl);
    await settle(page);
    await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`site responses: ${(await text(page)).slice(0, 2500)}`);
    await sweep(page, `site-job-responses-${jobC.kind}`);
    await siteC.close();
  });

  // Job D: withdrawn.
  if (jobD) await safely("withdrawn", async () => {
    const siteD = await siteContext(browser, jobD.ip);
    const page = await siteD.newPage();
    await page.goto(jobD.ownerLink ?? jobD.jobUrl);
    await settle(page);
    await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    await page.getByRole("button", { name: /Job settings/ }).click();
    await settle(page);
    note(`settings: focus=${await focused(page)} ${(await text(page)).slice(0, 600)}`);
    await sweep(page, "site-job-settings");
    await page.getByText("Withdraw my job", { exact: true }).click();
    await page.waitForTimeout(300);
    note(`withdraw confirm: focus=${await focused(page)}`);
    await audit(page, "site-job-withdraw-confirm", 390);
    await page.getByRole("button", { name: "Yes, withdraw job" }).click();
    await page.waitForTimeout(1500);
    note(`withdrawn: focus=${await focused(page)} ${(await text(page)).slice(0, 600)}`);
    await page.goto(jobD.ownerLink ?? jobD.jobUrl);
    await settle(page);
    await page.getByTestId("described-job").waitFor({ timeout: 20_000 }).catch(() => undefined);
    note(`withdrawn reload: ${(await text(page)).slice(0, 600)}`);
    await sweep(page, `site-job-withdrawn-${jobD.kind}`);
    await evidenceShot(page, "site-job-withdrawn", 390);
    await A.page.goto(`/jobs/${jobD.requestId}`);
    await sweep(A.page, "company-job-withdrawn", { widths: [390], tab: false });
    await siteD.close();
  });

  // /companies and a company page.
  await safely("companies", async () => {
    const context = await siteContext(browser, nextIp());
    const page = await context.newPage();
    await page.goto("/companies");
    await settle(page);
    note(`companies: ${(await text(page)).slice(0, 1200)}`);
    await sweep(page, "public-companies");
    await page.getByRole("button", { name: "Moving things between places" }).first().click().catch(() => undefined);
    await page.waitForTimeout(800);
    note(`companies filtered: ${(await text(page)).slice(0, 600)}`);
    await sweep(page, "public-companies-none-match", { tab: false });
    await page.goto("/companies");
    await settle(page);
    const card = page.locator(".cd-card-link").first();
    if (await card.count()) {
      await card.click();
      await settle(page);
      note(`company page: ${(await text(page)).slice(0, 1500)}`);
      await sweep(page, "public-company-page");
    }
    const long = page.locator(".cd-card-link").filter({ hasText: "Quillon" });
    await page.goto("/companies");
    await settle(page);
    if (await long.count()) { await long.first().click(); await settle(page); await sweep(page, "public-company-page-long-name"); }
    await page.route("**/api/public/companies**", route => route.fulfill({ status: 500, json: { error: "x" } }));
    await page.goto("/companies");
    await settle(page);
    await audit(page, "public-companies-failing", 390, { tab: false });
    await page.goto("/companies/not-a-company");
    await settle(page);
    await audit(page, "public-company-page-missing", 390, { tab: false });
    await page.unroute("**/api/public/companies**");
    await page.goto("/companies/not-a-company");
    await settle(page);
    await audit(page, "public-company-page-unknown", 390, { tab: false });
    await context.close();
  });

  // The site's job page with its status read failing, and loading.
  await safely("site job failing and loading", async () => {
    await sitePage.route("**/api/site-task-brief/*/status", route => route.fulfill({ status: 500, json: { error: "x" } }));
    await sitePage.reload();
    await settle(sitePage);
    note(`site job failing status: ${(await text(sitePage)).slice(0, 600)}`);
    await sweep(sitePage, "site-job-status-failing", { tab: false });
    await sitePage.unroute("**/api/site-task-brief/*/status");
    await sitePage.route("**/api/site-task-brief/**", async route => { await new Promise(resolve => setTimeout(resolve, 5000)); await route.continue().catch(() => undefined); });
    await sitePage.reload();
    await sitePage.waitForTimeout(800);
    await audit(sitePage, "site-job-loading", 390, { tab: false });
    await sitePage.unroute("**/api/site-task-brief/**");
    await A.page.route("**/api/site-worlds/**", route => route.fulfill({ status: 500, json: { error: "x" } }));
    await A.page.goto(`/jobs/${jobA.requestId}`);
    await settle(A.page);
    note(`company job failing: ${(await text(A.page)).slice(0, 400)}`);
    await audit(A.page, "company-job-failing", 390, { tab: false });
    await A.page.unroute("**/api/site-worlds/**");
  });

  for (const context of [A.context, B.context, site]) await context.close();
  flush();
  note(`missing routes: ${JSON.stringify(missing)}`);
});
