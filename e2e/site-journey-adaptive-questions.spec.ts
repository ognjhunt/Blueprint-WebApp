/**
 * The site's quick questions after posting (owner, 2026-12-02: "remove friction"; it replaces the adaptive order of
 * 2026-11-30). Right after "Post my job": at most three taps, only the facts deployment-offer matching reads that are
 * still unknown, in the order weight, rate, hours, size; what the description already states is read by the job's brief
 * in its one call, checked by plain code and shown as "We read" with "Change", never asked. After them ONE screen with the
 * five business questions still unanswered (owner, 2026-12-07: when, approved, the site's part in the decision, people on
 * a job; each tap saved at once, one "Next", one step in the count), then up to two of the brief's own questions when the
 * brief is ready: at once, or appended when it lands while the site is in the step. Since 2026-12-14 (design) hours a week
 * joins the business screen, a second screen asks where else the job is done and what the site would be open to, and
 * what counts as done, worded for the job, is the last screen. Nothing waits for the brief. Its
 * follow-ups and any business row left unanswered are on the job page, optional, whether or not a company has applied.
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
import { ORIGIN, applyAndApprove, companyBrowser, companyFor, jobOf, jobRecord, localOnly, openEmailedLink } from "./helpers/journey";
import { pickSitePlace } from "./helpers/sitePlace";

// Screenshots go to QA_EVIDENCE_DIR when a run sets it, else into Playwright's own results folder (CI has no other).
const EVIDENCE = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "adaptive-questions");
const SCREENS = path.join(EVIDENCE, "screens");
fs.mkdirSync(SCREENS, { recursive: true });
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 900 };
const WHEN = "When would you want this?";
const DECISION = ["Is this job approved to go ahead?", "What is your part in the decision?", "How many people do this job on a shift?"];
const BUDGET = "Rough budget to get started";
const HOURS_A_WEEK = "About how many hours a week is someone doing this job?";
const ELSEWHERE = "Where else is this same job done?";
const OPEN_TO = "If a company looks like a good fit, what would you be open to?";
/** The second screen after the business one (design 2026-12-14): where else, and what the site would be open to. */
const MORE_SCREEN = "Two more questions";
/** What counts as done, the last screen, worded for each job (design 2026-12-14). */
const SUCCESS_QUESTIONS = { pallet: "What should a finished pallet look like?", tables: "What counts as success?" };
/** The one screen of the five business questions in the taps (owner, 2026-12-07). */
const BUSINESS_SCREEN = "A few more questions";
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
  // The brief's own (scripted) questions, asked after the fit taps once the brief is in (owner, 2026-12-07).
  "Do the cartons have to face one way on the pallet?": { chip: "Yes, labels out" },
  "What are the tables made of?": { chip: "Wood" },
};
const BRIEF_OWN_QUESTIONS = ["Do the cartons have to face one way on the pallet?", "What are the tables made of?"];
/** The catalog question the scripted brief picks for the tables job, worded by the job's object. */
const isVariationQuestion = (question: string) => /the same every time\?$/.test(question);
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
  for (let n = 1; n <= 9; n += 1) {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    const question = (await heading(page).innerText()).trim();
    if (question === "Your job is saved." || question === "Your job is posted.") break;
    await expect(heading(page)).toBeFocused();
    // What counts as done has no why line: read one only where the screen has it.
    const whyLine = page.locator(".dj-taps-why");
    const why = await whyLine.count() ? await whyLine.first().innerText() : null;
    asked.push({ question, count: (await page.locator(".dj-taps-count").innerText()).trim(), why });
    await page.mouse.move(0, 0);
    for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
      await page.setViewportSize(size);
      await page.screenshot({ path: path.join(SCREENS, `adaptive-${job}-${n}-${width}.png`), fullPage: true, animations: "disabled" });
    }
    await page.setViewportSize(PHONE);
    if (question === BUSINESS_SCREEN) {
      // Six rows, each a labelled group in order; two are answered (each saved at once), then "Next" leaves the other four.
      const rows = page.locator(".dj-taps-business-row");
      await expect(rows).toHaveCount(6);
      await expect(page.getByRole("group", { name: HOURS_A_WEEK })).toBeVisible();
      await page.getByRole("group", { name: WHEN }).getByRole("button", { name: "This year", exact: true }).click();
      await expect(page.getByRole("group", { name: WHEN }).getByRole("button", { name: "This year", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("group", { name: DECISION[2] }).getByRole("button", { name: "2 to 3", exact: true }).click();
      await expect(page.getByRole("group", { name: DECISION[2] }).getByRole("button", { name: "2 to 3", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(rows).toHaveCount(6);
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(heading(page)).not.toHaveText(question, { timeout: 15_000 });
      continue;
    }
    if (question === MORE_SCREEN) {
      // Where else is left for the job page; one box of what the site would be open to is ticked, saved at once.
      await expect(page.getByRole("group", { name: ELSEWHERE })).toBeVisible();
      const open = page.getByRole("group", { name: OPEN_TO });
      await open.getByRole("checkbox", { name: "A conversation", exact: true }).check();
      await expect(open.getByRole("status")).toHaveText("Saved.", { timeout: 15_000 });
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(heading(page)).not.toHaveText(question, { timeout: 15_000 });
      continue;
    }
    if (question === SUCCESS_QUESTIONS.pallet || question === SUCCESS_QUESTIONS.tables) {
      // The last screen: the pallet job skips it for the job page; the tables job saves an answer, which ends the step.
      if (question === SUCCESS_QUESTIONS.pallet) await page.getByRole("button", { name: "Skip for now", exact: true }).click();
      else {
        await page.getByRole("textbox", { name: question }).fill("Every table is wiped and dry before the next meal.");
        await page.getByRole("button", { name: "Save", exact: true }).click();
      }
      await expect(heading(page)).not.toHaveText(question, { timeout: 15_000 });
      continue;
    }
    const answer = isVariationQuestion(question) ? { chip: "Same every time" } : ANSWERS[question];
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

test("at most three fit taps, then the business screen, then the brief's own; what the description states read as We read; the rest on the job page", async ({ browser, request }) => {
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
    // At most three fact taps, then the business screen and the second screen, then at most two of the brief's own, then
    // what counts as done: at most eight screens.
    const success = SUCCESS_QUESTIONS[job as keyof typeof SUCCESS_QUESTIONS];
    const fit = questions(job).filter(question => FIT_QUESTIONS.includes(question));
    const own = questions(job).filter(question => !FIT_QUESTIONS.includes(question) && ![BUSINESS_SCREEN, MORE_SCREEN, success].includes(question));
    expect(fit.length, job).toBeLessThanOrEqual(3);
    expect(own.length, job).toBeLessThanOrEqual(2);
    expect(questions(job).length, job).toBeLessThanOrEqual(8);
    expect(questions(job).slice(0, fit.length), `${job}: the fact taps come first`).toEqual(fit);
    expect(questions(job)[fit.length], `${job}: the business screen follows them`).toBe(BUSINESS_SCREEN);
    expect(questions(job)[fit.length + 1], `${job}: then the second screen`).toBe(MORE_SCREEN);
    expect(questions(job).slice(fit.length + 2, -1), `${job}: then the brief's own`).toEqual(own);
    expect(questions(job).at(-1), `${job}: what counts as done is last`).toBe(success);
    for (const question of own) expect(BRIEF_OWN_QUESTIONS.includes(question) || isVariationQuestion(question), `${job}: ${question}`).toBe(true);
    // Each business question is a row of that one screen, never a screen of its own.
    for (const question of [WHEN, ...DECISION, HOURS_A_WEEK, ELSEWHERE, OPEN_TO]) expect(questions(job), job).not.toContain(question);
    for (const item of jobs[job].asked.filter(item => item.question !== success)) expect(item.why, `${job}: ${item.question}`).toBeTruthy();
  }
  // The weight was read from the pallet job's description, so it is not asked: its rate and hours are, in the fit order.
  // The brief had landed when its walk began (its "We read" was awaited), so its own question follows the business screen,
  // which counts as one step.
  expect(questions("pallet")).toEqual(["How many items arrive per minute at the busiest time?", "How many hours a day does this job run?",
    BUSINESS_SCREEN, MORE_SCREEN, "Do the cartons have to face one way on the pallet?", SUCCESS_QUESTIONS.pallet]);
  expect(jobs.pallet.asked.map(item => item.count)).toEqual(["1 of 6", "2 of 6", "3 of 6", "4 of 6", "5 of 6", "6 of 6"]);
  // The tables job's brief may land before or during its walk, so its own questions may or may not follow its two fact taps.
  expect(questions("tables").slice(0, 2)).toEqual(["How many times an hour is the job done?", "How many hours a day does this job run?"]);

  // The job page: "We read" with Change, then what the taps left, one at a time, optional: the business rows the site did
  // not answer (approved, its part in the decision, hours a week, the rough budget) and where else, then the follow-up of the brief's question the taps asked (since
  // "Yes, labels out" was tapped there). Nothing is asked twice: when and people on a job were answered in the taps.
  const page = jobs.pallet.page;
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  const facts = page.getByRole("region", { name: "A few quick questions help companies answer" });
  await expect(facts.getByTestId("we-read")).toContainText("Heaviest loaded item: 40 lb", { timeout: 30_000 });
  await expect(facts.getByTestId("we-read")).toContainText("up to 40 lb");
  await expect(facts.getByText(DECISION[0])).toBeVisible();
  await expect(facts.getByText(WHEN)).toHaveCount(0);
  await expect(facts.getByText(DECISION[2])).toHaveCount(0);
  await expect(facts.getByText("Do the cartons have to face one way on the pallet?")).toHaveCount(0);
  await page.screenshot({ path: path.join(SCREENS, "adaptive-pallet-job-page-390.png"), fullPage: true, animations: "disabled" });
  await facts.getByRole("button", { name: "Yes, approved", exact: true }).click();
  await expect(facts.getByText(DECISION[1])).toBeVisible({ timeout: 15_000 });
  await facts.getByRole("button", { name: "I decide", exact: true }).click();
  await expect(facts.getByText(HOURS_A_WEEK)).toBeVisible({ timeout: 15_000 });
  await facts.getByRole("button", { name: "20–40", exact: true }).click();
  await expect(facts.getByText(BUDGET)).toBeVisible({ timeout: 15_000 });
  await facts.getByRole("button", { name: "Not sure yet", exact: true }).click();
  // Where else, then about how many once the answer asks it.
  await expect(facts.getByText(ELSEWHERE)).toBeVisible({ timeout: 15_000 });
  await facts.getByRole("button", { name: "Other locations we operate", exact: true }).click();
  await expect(facts.getByText("About how many?")).toBeVisible({ timeout: 15_000 });
  await facts.getByRole("spinbutton").fill("3");
  await facts.getByRole("button", { name: "Save", exact: true }).click();
  await expect(facts.getByText("How many sides carry a label?")).toBeVisible({ timeout: 15_000 });
  await facts.getByRole("button", { name: "Two sides", exact: true }).click();
  await expect(facts.getByText(/Thanks\. Your answers help companies decide\./)).toBeVisible({ timeout: 15_000 });

  // What counts as done, skipped in the taps, is its own block on the job page, worded for the job, to answer later.
  const done = page.getByRole("region", { name: "What counts as done" });
  await expect(done.getByRole("textbox", { name: SUCCESS_QUESTIONS.pallet })).toBeVisible();
  await page.screenshot({ path: path.join(SCREENS, "adaptive-pallet-job-page-done-390.png"), fullPage: true, animations: "disabled" });

  // Change on "We read" opens the question in place, the answer read already in its box.
  await facts.getByRole("button", { name: "Change heaviest loaded item" }).click();
  await expect(facts.getByTestId("we-read").getByRole("spinbutton")).toHaveValue("40");
  await facts.getByRole("button", { name: "Change heaviest loaded item" }).click();

  await openEmailedLink(jobs.pallet.context, request, jobs.pallet.requestId);
  await expect.poll(async () => (await jobRecord(request, jobs.pallet.requestId)).access.listed, { timeout: 30_000 }).toBe(true);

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
      // The business answers the site gave in the taps are read on the page, and one it skipped is named as not stated.
      const glance = companyPage.getByLabel("The site's answers");
      await expect(glance).toContainText("This year");
      await expect(glance).toContainText("2 to 3");
      // What the site would be open to, ticked in the taps, with its business answers (design 2026-12-14).
      await expect(glance).toContainText("A conversation");
      if (job === "tables") await expect(glance).toContainText(/Not stated yet:.*Approval/);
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
      // The answered business facts are on the card, after the fit facts; "Not stated" never is.
      await expect(card.getByLabel("Key facts")).toContainText("This year");
      await expect(card.getByLabel("Key facts")).toContainText("2 to 3");
      await expect(card.getByLabel("Key facts")).not.toContainText("Not stated");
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
    await expect(page.locator(".dj-taps-count")).toHaveText("1 of 6");
    await expect(page.getByText(/Choosing questions/)).toHaveCount(0);
    await page.screenshot({ path: path.join(SCREENS, "adaptive-wait-1-390.png"), fullPage: true, animations: "disabled" });
    // The brief lands and reads the heaviest carton from the description: it shows as "We read", and leaves the taps.
    await expect(weRead(page)).toContainText("Heaviest loaded item: 40 lb", { timeout: 20_000 });
    await expect(heading(page)).toHaveText("How many items arrive per minute at the busiest time?");
    // Its own question joined the end of the step (owner, 2026-12-07): the count held as the weight left.
    await expect(page.locator(".dj-taps-count")).toHaveText("1 of 6");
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
  await expect(page.locator(".dj-taps-count")).toHaveText("1 of 6");
  await expect(weRead(page)).toHaveCount(0);
  for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
    await page.setViewportSize(size);
    await page.screenshot({ path: path.join(SCREENS, `adaptive-off-1-${width}.png`), fullPage: true, animations: "disabled" });
  }
  await offContext.close();
  expect(missing).toEqual([]);
});
