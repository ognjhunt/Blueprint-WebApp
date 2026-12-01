/**
 * The site's quick questions adapt to its job, from the moment it posts (owner, 2026-11-30: "yes lets create this now -
 * best practices/best ui/ux and implement"). Two jobs are posted through the start form, one stacking cartons on pallets
 * and one wiping tables: each is asked when it wants the job first, then its own questions as its job brief chose them
 * from the description (a catalog question and one of the brief's own, each with a line on why companies ask it), a
 * follow-up only after the choice that asks it, and the three fixed questions last. With the brief switched off the
 * questions are today's. A company then reads each job's concise title on its Find jobs card and on the job's page.
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`). The job brief's pass is
 * the harness's SCRIPTED, SYNTHETIC one (`scriptedJobBrief`: it reads the description's words by rule, no model), turned
 * on for this spec only (`/api/reliability/job-brief`) and off again at its end. Every screen of the taps is saved at 390
 * and 1280 pixels wide for the owner (`QA_EVIDENCE_DIR/screens/adaptive-<job>-<n>-<width>.png`).
 */
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { ORIGIN, applyAndApprove, companyBrowser, companyFor, firestoreDoc, jobOf, jobRecord, localOnly, openEmailedLink } from "./helpers/journey";
import { pickSitePlace } from "./helpers/sitePlace";

// Screenshots go to QA_EVIDENCE_DIR when a run sets it, else into Playwright's own results folder (CI has no other).
const EVIDENCE = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "adaptive-questions");
const SCREENS = path.join(EVIDENCE, "screens");
fs.mkdirSync(SCREENS, { recursive: true });
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 900 };
const DECISION = ["Is this job approved to go ahead?", "What is your part in the decision?", "How many people do this job on a shift?"];

type Answer = { chip?: string; number?: string };
/** What the site taps for each question it is asked, by the question's words. */
const ANSWERS: Record<string, Answer> = {
  "When would you want this?": { chip: "Within three months" },
  "How heavy is the heaviest loaded item?": { number: "40" },
  "Do the cartons have to face one way on the pallet?": { chip: "Yes, labels out" },
  "How many sides carry a label?": { chip: "Two sides" },
  "Are the tables the same every time?": { chip: "A few set kinds" },
  "What are the tables made of?": { chip: "Wood" },
  "Is the wood sealed or bare?": { chip: "Sealed or varnished" },
  "How many hours a day does this job run?": { chip: "Two shifts" },
  "Is this job approved to go ahead?": { chip: "Planned, not approved yet" },
  "What is your part in the decision?": { chip: "I recommend" },
  "How many people do this job on a shift?": { chip: "2 to 3" },
};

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

/** Walk the taps to the end, saving each screen at both widths; the questions asked, with the count and why-line each showed. */
async function walk(page: Page, job: string) {
  const asked: Array<{ question: string; count: string; why: string | null }> = [];
  for (let n = 1; n <= 14; n += 1) {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    const question = (await heading(page).innerText()).trim();
    if (question === "Your job is saved." || question === "Your job is posted.") break;
    if (question.startsWith("Choosing questions")) { await expect(heading(page)).not.toHaveText(question, { timeout: 10_000 }); n -= 1; continue; }
    await expect(heading(page)).toBeFocused();
    const why = await page.locator(".dj-taps-why").innerText().catch(() => null);
    asked.push({ question, count: (await page.locator(".dj-taps-count").innerText()).trim(), why });
    // The pointer off the chips, so no chip looks chosen in the picture.
    await page.mouse.move(0, 0);
    for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
      await page.setViewportSize(size);
      await page.screenshot({ path: path.join(SCREENS, `adaptive-${job}-${n}-${width}.png`), fullPage: true, animations: "disabled" });
    }
    await page.setViewportSize(PHONE);
    const answer = ANSWERS[question];
    expect(answer, `an answer for "${question}"`).toBeTruthy();
    if (answer.number) {
      await page.getByRole("spinbutton").fill(answer.number);
      await page.getByRole("button", { name: "Save", exact: true }).click();
    } else await page.getByRole("group").getByRole("button", { name: answer.chip!, exact: true }).click();
    await expect(heading(page)).not.toHaveText(question, { timeout: 15_000 });
  }
  return asked;
}

test.describe.configure({ mode: "serial" });

test("two jobs are asked their own questions, a follow-up after its choice, the three fixed last; today's with the brief off", async ({ browser, request }) => {
  test.setTimeout(420_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  // Each site in its own browser, as two different sites post.
  const siteBrowser = async () => {
    const context = await browser.newContext({ viewport: PHONE });
    await localOnly(context, missing);
    return { context, page: await context.newPage() };
  };
  await harnessBrief(request, true);
  const jobs: Record<string, { requestId: string; asked: Awaited<ReturnType<typeof walk>>; context: import("@playwright/test").BrowserContext }> = {};
  try {
    for (const [job, task, octet] of [["pallet", "Palletize cartons from the packing line onto wooden pallets.", 1],
      ["tables", "Wipe the tables in the dining room after each meal.", 2]] as const) {
      const { context, page } = await siteBrowser();
      const { requestId } = await post(page, task, `site-adaptive-${job}-${stamp}@example.test`, `10.31.${octet}.${(Number(stamp.slice(-2)) % 200) + 1}`);
      jobs[job] = { requestId, asked: await walk(page, job), context };
    }
  } finally {
    await harnessBrief(request, false);
  }
  const questions = (job: string) => jobs[job].asked.map(item => item.question);
  // Each is asked when it wants the job first, then its own questions, then the three fixed questions last.
  expect(questions("pallet")).toEqual(["When would you want this?", "How heavy is the heaviest loaded item?",
    "Do the cartons have to face one way on the pallet?", "How many sides carry a label?", "How many hours a day does this job run?", ...DECISION]);
  expect(questions("tables")).toEqual(["When would you want this?", "Are the tables the same every time?", "What are the tables made of?",
    "Is the wood sealed or bare?", "How many hours a day does this job run?", ...DECISION]);
  // Different jobs, different questions.
  expect(questions("pallet").filter(question => !questions("tables").includes(question))).toHaveLength(3);
  // The follow-up came only after its choice, and the count grew by it: the question before it said "of 7", after "of 8".
  // (The first says "Question 1" instead when the taps opened before the brief was written: no total until it is.)
  expect(["1 of 7", "Question 1"]).toContain(jobs.pallet.asked[0].count);
  expect(jobs.pallet.asked.slice(1).map(item => item.count)).toEqual(["2 of 7", "3 of 7", "4 of 8", "5 of 8", "6 of 8", "7 of 8", "8 of 8"]);
  // Every question says why companies ask it, the brief's own in its own words.
  for (const job of ["pallet", "tables"]) for (const item of jobs[job].asked) expect(item.why, `${job}: ${item.question}`).toBeTruthy();
  expect(jobs.pallet.asked[2].why).toBe("Facing one way needs a robot that can find the label.");

  // With the brief switched off, the questions are today's for the job's kind: no wait, today's count.
  const { context, page } = await siteBrowser();
  const off = await post(page, "Palletize cartons from the packing line onto wooden pallets.", `site-adaptive-off-${stamp}@example.test`,
    `10.31.3.${(Number(stamp.slice(-2)) % 200) + 1}`);
  await expect(heading(page)).toHaveText("How heavy is the heaviest loaded item?", { timeout: 30_000 });
  await expect(page.locator(".dj-taps-count")).toHaveText("1 of 8");
  for (const [size, width] of [[PHONE, 390], [DESK, 1280]] as const) {
    await page.setViewportSize(size);
    await page.screenshot({ path: path.join(SCREENS, `adaptive-off-1-${width}.png`), fullPage: true, animations: "disabled" });
  }
  expect(off.requestId).toBeTruthy();

  // A company reads each job's concise title, from its brief, on its Find jobs card and on the job's page heading.
  for (const job of ["pallet", "tables"]) {
    await openEmailedLink(jobs[job].context, request, jobs[job].requestId);
    await expect.poll(async () => (await jobRecord(request, jobs[job].requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  }
  const company = companyFor(stamp, "Q", 31);
  await applyAndApprove(request, company);
  const titles = { pallet: "Palletize cartons from the packing line", tables: "Wipe the tables" };
  const { context: companyContext, page: companyPage } = await companyBrowser(browser, company, missing, jobs.pallet.requestId);
  try {
    for (const job of ["pallet", "tables"] as const) {
      await companyPage.goto(`/jobs/${jobs[job].requestId}`);
      await expect(companyPage.getByRole("heading", { level: 1 })).toHaveText(titles[job], { timeout: 30_000 });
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
    for (const open of [context, jobs.pallet.context, jobs.tables.context]) await open.close();
  }
  expect(missing).toEqual([]);
});

test("while the brief is still being chosen, the site answers when first and then gets the job's own questions", async ({ browser, request }) => {
  test.setTimeout(180_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const context = await browser.newContext({ viewport: PHONE });
  await localOnly(context, missing);
  const page = await context.newPage();
  // The scripted brief takes two and a half seconds: the taps open before it lands.
  await harnessBrief(request, true, 2_500);
  const startedAt = Date.now();
  const reads: string[] = [];
  page.on("response", async response => {
    if (!response.url().includes("/questions")) return;
    reads.push(`${Date.now() - startedAt}ms ${response.status()} ${(await response.text().catch(() => "")).slice(0, 160)}`);
  });
  let requestId = "";
  try {
    ({ requestId } = await post(page, "Palletize cartons from the packing line onto wooden pallets.", `site-adaptive-wait-${stamp}@example.test`,
      `10.31.4.${(Number(stamp.slice(-2)) % 200) + 1}`));
    reads.push(`${Date.now() - startedAt}ms taps open`);
    await expect(heading(page)).toHaveText("When would you want this?", { timeout: 30_000 });
    const firstCount = (await page.locator(".dj-taps-count").innerText()).trim();
    await page.screenshot({ path: path.join(SCREENS, "adaptive-wait-1-390.png"), fullPage: true, animations: "disabled" });
    await page.getByRole("group").getByRole("button", { name: "As soon as possible", exact: true }).click();
    reads.push(`${Date.now() - startedAt}ms first answered`);
    // Either the brief landed while the first was answered, or "Choosing questions for your job…" shows until it does.
    const choosing = await heading(page).filter({ hasText: "Choosing questions for your job…" }).waitFor({ timeout: 1_500 })
      .then(() => true, () => false);
    if (choosing) await page.screenshot({ path: path.join(SCREENS, "adaptive-wait-choosing-390.png"), fullPage: true, animations: "disabled" });
    await expect(heading(page)).toHaveText("How heavy is the heaviest loaded item?", { timeout: 15_000 });
    await expect(page.getByRole("progressbar")).toBeVisible();
    await page.getByRole("spinbutton").fill("40");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(heading(page)).toHaveText("Do the cartons have to face one way on the pallet?", { timeout: 15_000 });
    await page.screenshot({ path: path.join(SCREENS, "adaptive-wait-3-390.png"), fullPage: true, animations: "disabled" });
    fs.writeFileSync(path.join(EVIDENCE, "adaptive-wait.txt"), `first count: ${firstCount}\nchoosing screen shown: ${choosing}\n`);
  } finally {
    const run = requestId ? (await firestoreDoc(request, `inboundRequests/${requestId}`))?.job_brief_run : null;
    fs.writeFileSync(path.join(EVIDENCE, "adaptive-wait-reads.txt"), `${reads.join("\n")}\nrun: ${JSON.stringify(run)}\n`);
    await harnessBrief(request, false);
    await context.close();
  }
  expect(missing).toEqual([]);
});
