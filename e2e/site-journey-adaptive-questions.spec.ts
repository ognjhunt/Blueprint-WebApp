/**
 * The site's quick questions after posting (owner, 2026-12-02: "remove friction"; it replaces the adaptive order of
 * 2026-11-30). Right after "Post my job": at most three taps, only the facts deployment-offer matching reads that are
 * still unknown, in the order weight, rate, hours, size; what the description already states is read by the job's brief
 * in its one call, checked by plain code and shown as "We read" with "Change", never asked; no "when", none of the brief's
 * own questions and no decision question. Nothing waits for the brief. The brief's own questions are on the job page,
 * optional; when the site wants the job and the three decision questions appear there only once a company has applied.
 * A company then reads each job's concise title on its Find jobs card and on the job's page.
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`). The job brief's pass is
 * the harness's SCRIPTED, SYNTHETIC one (`scriptedJobBrief`: it reads the description's words by rule, no model, and
 * `scriptedFactsRead` names the words that state a weight, a rate, the hours or the pickup), turned on for this spec only
 * (`/api/reliability/job-brief`) and off again at its end. Every screen of the taps is saved at 390 and 1280 pixels wide
 * for the owner (`QA_EVIDENCE_DIR/screens/adaptive-<job>-<n>-<width>.png`).
 */
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { ORIGIN, applyAndApprove, autoSend, companyBrowser, companyFor, jobOf, jobRecord, localOnly, openEmailedLink } from "./helpers/journey";
import { approvedCompany, companyAnswer, qaCompany } from "./qa-stress/qa-e-helpers";
import { pickSitePlace } from "./helpers/sitePlace";

// Screenshots go to QA_EVIDENCE_DIR when a run sets it, else into Playwright's own results folder (CI has no other).
const EVIDENCE = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "adaptive-questions");
const SCREENS = path.join(EVIDENCE, "screens");
fs.mkdirSync(SCREENS, { recursive: true });
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 900 };
const WHEN = "When would you want this?";
const DECISION = ["Is this job approved to go ahead?", "What is your part in the decision?", "How many people do this job on a shift?"];
/** The questions offer matching reads, as the taps may ask them. */
const FIT_QUESTIONS = ["How heavy is the heaviest loaded item?", "How heavy is the heaviest thing the robot handles?",
  "How many items arrive per minute at the busiest time?", "How many times an hour is the job done?", "How many hours a day does this job run?",
  "How big is the biggest thing the robot handles, on its longest side?"];

type Answer = { chip?: string; number?: string };
/** What the site taps for each question it is asked, by the question's words. */
const ANSWERS: Record<string, Answer> = {
  "How heavy is the heaviest loaded item?": { number: "40" },
  "How many items arrive per minute at the busiest time?": { number: "12" },
  "How many times an hour is the job done?": { chip: "60 to 300" },
  "How many hours a day does this job run?": { chip: "Two shifts" },
};
const PALLET_TASK = "Palletize cartons from the packing line onto wooden pallets. Each carton is up to 40 lb.";
const TABLES_TASK = "Wipe the tables in the dining room after each meal.";

async function harnessBrief(request: import("@playwright/test").APIRequestContext, on: boolean, delayMs = 0) {
  const response = await request.post(`${ORIGIN}/api/reliability/job-brief?on=${on ? 1 : 0}&delayMs=${delayMs}`);
  expect(response.ok(), await response.text()).toBe(true);
}

/** Post a job through the start form, as a site does, and land on its quick taps. */
async function post(page: Page, task: string, email: string, ip: string) {
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": ip });
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(task);
  await page.locator("#start-location").fill("Columbus, Ohio");
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  return jobOf(page.url().split("?")[0]);
}

/** The focused step's own heading (the taps, or their end), never the job page's while it loads. */
const heading = (page: Page) => page.locator(".dj-taps h1, .dj-posted h1");
const weRead = (page: Page) => page.getByTestId("we-read");

/** Walk the taps to the end, saving each screen at both widths; the questions asked, with the count each showed. */
async function walk(page: Page, job: string) {
  const asked: Array<{ question: string; count: string; why: string | null }> = [];
  for (let n = 1; n <= 6; n += 1) {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    const question = (await heading(page).innerText()).trim();
    if (question === "Your job is saved." || question === "Your job is posted.") break;
    await expect(heading(page)).toBeFocused();
    const why = await page.locator(".dj-taps-why").innerText().catch(() => null);
    asked.push({ question, count: (await page.locator(".dj-taps-count").innerText()).trim(), why });
    await page.mouse.move(0, 0);
    for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
      await page.setViewportSize(size);
      await page.screenshot({ path: path.join(SCREENS, `adaptive-${job}-${n}-${width}.png`), fullPage: true, animations: "disabled" });
    }
    await page.setViewportSize(PHONE);
    const answer = ANSWERS[question];
    expect(answer, `an answer for "${question}"`).toBeTruthy();
    if (answer.number) {
      await page.locator(".dj-taps-number").getByRole("spinbutton").fill(answer.number);
      await page.locator(".dj-taps-number").getByRole("button", { name: "Save", exact: true }).click();
    } else await page.locator(".dj-chips").getByRole("button", { name: answer.chip!, exact: true }).click();
    await expect(heading(page)).not.toHaveText(question, { timeout: 15_000 });
  }
  return asked;
}

test.describe.configure({ mode: "serial" });

test("at most three fit taps, what the description states read as We read, the brief's own on the job page, when and the three after an application", async ({ browser, request }) => {
  test.setTimeout(420_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const siteBrowser = async () => {
    const context = await browser.newContext({ viewport: PHONE });
    await localOnly(context, missing);
    return { context, page: await context.newPage() };
  };
  await harnessBrief(request, true);
  const jobs: Record<string, { requestId: string; asked: Awaited<ReturnType<typeof walk>>; context: import("@playwright/test").BrowserContext;
    page: Page }> = {};
  try {
    for (const [job, task, octet] of [["pallet", PALLET_TASK, 1], ["tables", TABLES_TASK, 2]] as const) {
      const { context, page } = await siteBrowser();
      const { requestId } = await post(page, task, `site-adaptive-${job}-${stamp}@example.test`, `10.31.${octet}.${(Number(stamp.slice(-2)) % 200) + 1}`);
      // The pallet job's description says its heaviest carton: the brief reads it, and the taps show it as "We read".
      if (job === "pallet") await expect(weRead(page)).toContainText("Heaviest loaded item: 40 lb", { timeout: 30_000 });
      jobs[job] = { requestId, asked: await walk(page, job), context, page };
    }
  } finally {
    await harnessBrief(request, false);
  }
  const questions = (job: string) => jobs[job].asked.map(item => item.question);
  for (const job of ["pallet", "tables"]) {
    // At most three, only the facts offer matching reads; never when, never a decision question, never the brief's own.
    expect(questions(job).length, job).toBeLessThanOrEqual(3);
    for (const question of questions(job)) expect(FIT_QUESTIONS, `${job}: ${question}`).toContain(question);
    for (const question of [WHEN, ...DECISION]) expect(questions(job), job).not.toContain(question);
    for (const item of jobs[job].asked) expect(item.why, `${job}: ${item.question}`).toBeTruthy();
  }
  // The weight was read from the pallet job's description, so it is not asked: its rate and hours are, in the fit order.
  expect(questions("pallet")).toEqual(["How many items arrive per minute at the busiest time?", "How many hours a day does this job run?"]);
  expect(jobs.pallet.asked.map(item => item.count)).toEqual(["1 of 2", "2 of 2"]);
  expect(questions("tables")).toEqual(["How many times an hour is the job done?", "How many hours a day does this job run?"]);

  // The job page: "We read" with Change, then the brief's own questions, optional; no when and no decision question yet.
  const page = jobs.pallet.page;
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  const facts = page.getByRole("region", { name: "A few quick questions help companies answer" });
  await expect(facts.getByTestId("we-read")).toContainText("Heaviest loaded item: 40 lb", { timeout: 30_000 });
  await expect(facts.getByTestId("we-read")).toContainText("up to 40 lb");
  await expect(facts.getByText("Do the cartons have to face one way on the pallet?")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENS, "adaptive-pallet-job-page-390.png"), fullPage: true, animations: "disabled" });
  await facts.getByRole("button", { name: "No, any way", exact: true }).click();
  await expect(facts.getByText(/Thanks\. Your answers help companies decide\./)).toBeVisible({ timeout: 15_000 });
  for (const question of [WHEN, ...DECISION]) await expect(page.getByText(question, { exact: true })).toHaveCount(0);

  // Change on "We read" opens the question in place, the answer read already in its box.
  await facts.getByRole("button", { name: "Change heaviest loaded item" }).click();
  await expect(facts.getByTestId("we-read").getByRole("spinbutton")).toHaveValue("40");
  await facts.getByRole("button", { name: "Change heaviest loaded item" }).click();

  // A company applies: when and the three decision questions appear on the job page, one at a time, each optional.
  await openEmailedLink(jobs.pallet.context, request, jobs.pallet.requestId);
  await expect.poll(async () => (await jobRecord(request, jobs.pallet.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  const applicant = qaCompany("adaptive", stamp.slice(-8));
  await approvedCompany(request, applicant);
  await autoSend(request);
  expect((await companyAnswer(request, applicant, jobs.pallet.requestId, "interested", "We stack cartons like these.")).status).toBe(200);
  await page.reload({ waitUntil: "networkidle" });
  await expect(facts.getByText(WHEN)).toBeVisible({ timeout: 30_000 });
  await facts.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(facts.getByText(DECISION[0])).toBeVisible();
  await page.screenshot({ path: path.join(SCREENS, "adaptive-pallet-after-application-390.png"), fullPage: true, animations: "disabled" });

  // A company reads each job's concise title, from its brief, on its Find jobs card and on the job's page heading.
  await openEmailedLink(jobs.tables.context, request, jobs.tables.requestId);
  await expect.poll(async () => (await jobRecord(request, jobs.tables.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  const company = companyFor(stamp, "Q", 31);
  await applyAndApprove(request, company);
  const titles = { pallet: "Palletize cartons from the packing line", tables: "Wipe the tables" };
  const { context: companyContext, page: companyPage } = await companyBrowser(browser, company, missing, jobs.pallet.requestId);
  try {
    for (const job of ["pallet", "tables"] as const) {
      await companyPage.goto(`/jobs/${jobs[job].requestId}`);
      await expect(companyPage.getByRole("heading", { level: 1 })).toHaveText(titles[job], { timeout: 30_000 });
      // A decision question the site has not answered is not named to a company (asked only after an application).
      await expect(companyPage.getByText("Approval", { exact: true })).toHaveCount(0);
      for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
        await companyPage.setViewportSize(size);
        await companyPage.screenshot({ path: path.join(SCREENS, `adaptive-${job}-company-heading-${width}.png`), animations: "disabled" });
      }
      await companyPage.setViewportSize(DESK);
    }
    await companyPage.goto("/contact/robot-team");
    for (const job of ["pallet", "tables"] as const) {
      const card = companyPage.locator(`li#job-${jobs[job].requestId}`);
      await expect(card.getByRole("heading", { level: 2 })).toHaveText(titles[job], { timeout: 30_000 });
      for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
        await companyPage.setViewportSize(size);
        await card.scrollIntoViewIfNeeded();
        await card.screenshot({ path: path.join(SCREENS, `adaptive-${job}-findjobs-card-${width}.png`), animations: "disabled" });
      }
      await companyPage.setViewportSize(DESK);
    }
  } finally {
    await companyContext.close();
    for (const open of [jobs.pallet.context, jobs.tables.context]) await open.close();
  }
  expect(missing).toEqual([]);
});

test("the taps never wait for the brief: the fit questions at once, and one the brief then reads leaves the taps", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const context = await browser.newContext({ viewport: PHONE });
  await localOnly(context, missing);
  let page = await context.newPage();
  // The scripted brief takes two and a half seconds: the taps open before it lands.
  await harnessBrief(request, true, 2_500);
  try {
    await post(page, PALLET_TASK, `site-adaptive-wait-${stamp}@example.test`, `10.31.4.${(Number(stamp.slice(-2)) % 200) + 1}`);
    // At once: the first fit question for the job's kind, with its count; no screen that waits for the brief.
    await expect(heading(page)).toHaveText("How heavy is the heaviest loaded item?", { timeout: 30_000 });
    await expect(page.locator(".dj-taps-count")).toHaveText("1 of 3");
    await expect(page.getByText(/Choosing questions/)).toHaveCount(0);
    await page.screenshot({ path: path.join(SCREENS, "adaptive-wait-1-390.png"), fullPage: true, animations: "disabled" });
    // The brief lands and reads the heaviest carton from the description: it shows as "We read", and leaves the taps.
    await expect(weRead(page)).toContainText("Heaviest loaded item: 40 lb", { timeout: 20_000 });
    await expect(heading(page)).toHaveText("How many items arrive per minute at the busiest time?");
    await expect(page.locator(".dj-taps-count")).toHaveText("1 of 2");
    await page.screenshot({ path: path.join(SCREENS, "adaptive-wait-2-390.png"), fullPage: true, animations: "disabled" });
  } finally {
    await harnessBrief(request, false);
  }

  // With the brief switched off, the taps ask the kind's fit questions: at most three, at once. A new site, in its own browser:
  // this one holds the job just posted, and its start form offers to return to it.
  await context.close();
  const offContext = await browser.newContext({ viewport: PHONE });
  await localOnly(offContext, missing);
  page = await offContext.newPage();
  await post(page, PALLET_TASK, `site-adaptive-off-${stamp}@example.test`, `10.31.3.${(Number(stamp.slice(-2)) % 200) + 1}`);
  await expect(heading(page)).toHaveText("How heavy is the heaviest loaded item?", { timeout: 30_000 });
  await expect(page.locator(".dj-taps-count")).toHaveText("1 of 3");
  await expect(weRead(page)).toHaveCount(0);
  for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
    await page.setViewportSize(size);
    await page.screenshot({ path: path.join(SCREENS, `adaptive-off-1-${width}.png`), fullPage: true, animations: "disabled" });
  }
  await offContext.close();
  expect(missing).toEqual([]);
});
