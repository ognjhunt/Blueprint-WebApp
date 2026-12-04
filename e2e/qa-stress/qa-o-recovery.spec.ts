/**
 * Stress test 2026-12-04, part E (recovery): what the 2026-12-03 lanes (B-5: a double press, two requests in flight, a lost
 * response, a second tab, a reload mid-step) did not reach.
 *  - O-500: the server answers the first post 500 and keeps nothing (the browser is answered before the server sees it);
 *    the site presses again. One job, one first email, and the screen in between says something true.
 *  - O-offline: the network is down at the press, then back; the site presses again. One job, one email.
 *  - O-back: the site presses Post, and Back while the post is in flight; then returns to the form and presses again.
 *  - O-two-tabs: the start form open in two tabs of one browser, typed in one; each posts. What each tab shows, how many
 *    jobs result.
 *  - O-slow-name: a name only the check finds, the check 15 s late: no word of the sentence reaches a company before it.
 *  - O-slow-check: the name check answers 8 s late (`/api/reliability/redactor-delay`): how long the post takes, what the
 *    site's page and a company's page say while it reads, and both once it has read.
 * Each case records what it measured to QA_RECOVERY_DIR (default output/qa-recovery): every screen's words, the posts the
 * browser sent and the jobs and first emails that resulted. Synthetic only (`*.example.test`, client addresses 10.2.15.x).
 */
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { ORIGIN, outbox, outboxTo } from "../helpers/journey";
import { jobsFor, laneIp, siteBrowser, siteEmail } from "./qa-b-helpers";
import { pickSitePlace } from "../helpers/sitePlace";
import { approvedCompany, companyCall, companyG, postJob, proveFromEmail, type Site } from "./qa-g-lib";

const DIR = path.resolve(process.env.QA_RECOVERY_DIR || "output/qa-recovery");
fs.mkdirSync(DIR, { recursive: true });
const stamp = Date.now().toString(36);
const results: Record<string, unknown> = {};
const save = () => fs.writeFileSync(path.join(DIR, `recovery-${stamp}.json`), JSON.stringify(results, null, 1));
const TASK = "Pick up each sealed carton from the end of the conveyor and place it on the cart by the dock door.";
const words = async (page: Page) => (await page.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 700);

async function fill(page: Page, email: string, task = TASK) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(task);
  await page.locator("#start-location").fill("Toledo, Ohio");
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
}
const intakePosts = (page: Page, into: string[]) => page.on("request", request => {
  if (request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request") into.push(request.postData() ?? "");
});
const requestIds = (posts: string[]) => [...new Set(posts.map(body => { try { return JSON.parse(body).requestId as string; } catch { return "?"; } }))];
async function jobsAndEmails(request: APIRequestContext, email: string) {
  const ids = await jobsFor(request, email);
  const firstEmails = (await outboxTo(request, email)).filter(row => row.kind === "task_received").length;
  return { jobs: ids.length, ids, firstEmails };
}
/** The press that sends the job, or takes the site to it once sent: the saved-job button reads "Recover saved job" until the
 * post is answered and "Return to saved job" after (`SiteCaptureStart`); the first runs of O-two-tabs knew only the first. */
const post = (page: Page) => page.getByRole("button", { name: /^(Post my job|Recover saved job|Return to saved job|Try again)$/ }).first();
/** The site's sentence in a company's job read (`company_job_page.v1` puts the job under `item`), or null. */
const sentenceOf = (body: any): string | null => (body?.item ?? body?.job ?? body ?? {}).sentence ?? null;

test.describe.configure({ timeout: 300_000 });

test("O-500: the first post answered 500 with nothing kept; the second press lands on one job", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("o500");
  const { context, page } = await siteBrowser(browser, laneIp(15, 1), missing);
  const posts: string[] = [];
  intakePosts(page, posts);
  let failed = 0;
  await page.route(url => url.pathname === "/api/inbound-request", async route => {
    if (failed === 0) {
      failed++;
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Internal Server Error" }) });
    }
    return route.continue();
  });
  await fill(page, email);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForTimeout(3_000);
  const between = await words(page);
  const out: Record<string, unknown> = { between, urlBetween: page.url() };
  results.o500 = out;
  await post(page).click();
  await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  await page.waitForTimeout(3_000);
  out.landed = await words(page);
  out.requestIds = requestIds(posts);
  out.posts = posts.length;
  await expect.poll(async () => (await jobsAndEmails(request, email)).firstEmails, { timeout: 15_000 }).toBe(1);
  out.result = await jobsAndEmails(request, email);
  save();
  expect((out.result as { jobs: number }).jobs).toBe(1);
  // The screen between the two presses says the job was not posted and how to go on, not that it was.
  expect(between).not.toMatch(/\b(?:posted|we have your job|your job is (?:live|shared))\b/i);
  await context.close();
  expect(missing).toEqual([]);
});

test("O-offline: no network at the press, then back; the second press lands on one job", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("ooffline");
  const { context, page } = await siteBrowser(browser, laneIp(15, 2), missing);
  const posts: string[] = [];
  intakePosts(page, posts);
  await fill(page, email);
  await context.setOffline(true);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForTimeout(3_000);
  const out: Record<string, unknown> = { offline: await words(page), urlOffline: page.url() };
  results.offline = out;
  await context.setOffline(false);
  await page.waitForTimeout(2_000);
  out.backOnline = await words(page);
  await post(page).click();
  await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  out.requestIds = requestIds(posts);
  await expect.poll(async () => (await jobsAndEmails(request, email)).firstEmails, { timeout: 15_000 }).toBe(1);
  out.result = await jobsAndEmails(request, email);
  save();
  expect((out.result as { jobs: number }).jobs).toBe(1);
  await context.close();
  expect(missing).toEqual([]);
});

test("O-back: Back while the post is in flight, then the form again and Post: how many jobs, and what each screen says", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("oback");
  const { context, page } = await siteBrowser(browser, laneIp(15, 3), missing);
  const posts: string[] = [];
  intakePosts(page, posts);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.route(url => url.pathname === "/api/inbound-request", async route => {
    await new Promise(resolve => setTimeout(resolve, 3_000));
    await route.continue().catch(() => undefined);
  });
  await fill(page, email);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForTimeout(500);
  await page.goBack({ waitUntil: "load" }).catch(() => undefined);
  await page.waitForTimeout(5_000);
  const out: Record<string, unknown> = { afterBack: { url: page.url(), words: await words(page) } };
  results.back = out;
  out.afterBackJobs = await jobsAndEmails(request, email);
  // The site goes to the form again: is its job there to recover, or does it post the same words again?
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.waitForTimeout(2_000);
  out.formAgain = await words(page);
  const taskNow = await page.locator("#start-task").inputValue().catch(() => "");
  out.formKeptWords = taskNow === TASK;
  if (!taskNow) await fill(page, email);
  else if (!(await page.locator("#start-email").inputValue().catch(() => ""))) await page.locator("#start-email").fill(email);
  await post(page).click().catch(error => { out.secondPress = String(error).slice(0, 200); });
  await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(3_000);
  out.landed = { url: page.url().replace(/capture-upload\/[^?#]+/, "capture-upload/<t>"), words: await words(page) };
  out.requestIds = requestIds(posts);
  out.result = await jobsAndEmails(request, email);
  save();
  expect((out.result as { jobs: number }).jobs, "one job for one press and its retry").toBe(1);
  await context.close();
  expect(missing).toEqual([]);
});

test("O-two-tabs: the form in two tabs of one browser; what the second tab holds, and how many jobs two posts make", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("otabs");
  const { context, page: first } = await siteBrowser(browser, laneIp(15, 4), missing);
  const posts: string[] = [];
  intakePosts(first, posts);
  await fill(first, email);
  await first.waitForTimeout(2_000);
  const second = await context.newPage();
  intakePosts(second, posts);
  await second.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await second.waitForTimeout(2_000);
  const out: Record<string, unknown> = { secondTabHolds: {
    task: await second.locator("#start-task").inputValue().catch(() => ""), email: await second.locator("#start-email").inputValue().catch(() => "") } };
  results.twoTabs = out;
  await first.getByRole("button", { name: "Post my job", exact: true }).click();
  await first.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  await second.waitForTimeout(3_000);
  out.secondTabAfterFirstPosted = await words(second);
  // The second tab presses what it offers: "Return to saved job" once it shows the first tab's job saved, else it posts
  // what it holds (filled in full if it holds nothing). 30 s for the press: one the tab does not offer is recorded, not
  // waited on for the test's whole five minutes (the first two runs).
  const held = out.secondTabHolds as { task: string; email: string };
  out.secondOffers = await second.getByRole("button").allInnerTexts().catch(() => []);
  if (!held.task) await fill(second, email);
  out.secondPressed = await post(second).innerText({ timeout: 30_000 }).catch(() => null);
  await post(second).click({ timeout: 30_000 }).catch(error => { out.secondPress = String(error).slice(0, 200); });
  await second.waitForURL(/\/capture-upload\//, { timeout: 30_000 }).catch(() => undefined);
  await second.waitForTimeout(3_000);
  out.secondLanded = { url: second.url().replace(/capture-upload\/[^?#]+/, "capture-upload/<t>"), words: await words(second) };
  out.requestIds = requestIds(posts);
  out.result = await jobsAndEmails(request, email);
  save();
  // Two posts of a held draft are one job; a second tab filled anew is the site's own second job.
  if (held.task) expect((out.result as { jobs: number }).jobs, "a draft held in two tabs posts once").toBe(1);
  await context.close();
  expect(missing).toEqual([]);
});

test("O-slow-check: the name check answers 8 s late; the post, the site's page and a company's page meanwhile", async ({ browser, request }) => {
  const missing: string[] = [];
  const company = await approvedCompany(request, companyG("slowcheck", stamp, 90));
  const email = siteEmail("oslow");
  expect((await request.post(`${ORIGIN}/api/reliability/redactor-delay?ms=8000`)).ok()).toBe(true);
  const out: Record<string, unknown> = {};
  results.slowCheck = out;
  try {
    const { context, page } = await siteBrowser(browser, laneIp(15, 5), missing);
    await fill(page, email);
    const started = Date.now();
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
    // What the site sees each second until it lands.
    const seen: string[] = [];
    for (let second = 0; second < 30 && !/\/capture-upload\//.test(page.url()); second++) {
      seen.push(`${second}s ${(await words(page)).slice(0, 160)}`);
      await page.waitForTimeout(1_000);
    }
    await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
    out.landedAfterMs = Date.now() - started;
    out.whileWaiting = seen;
    out.siteFirst = await words(page);
    const [id] = await jobsFor(request, email);
    out.jobFound = Boolean(id);
    // The site opens its emailed link (the proof a company's list waits for), and the job goes out.
    await proveFromEmail(request, { requestId: id } as Site);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    out.provedAfterMs = Date.now() - started;
    // A company opens the job while the check may still read.
    // When the read was asked and answered: a company's read waits a few seconds for a check under way.
    const early = await companyCall(request, company, "GET", `/api/site-worlds/jobs/${encodeURIComponent(id)}`);
    out.companyEarly = { askedAfterMs: out.provedAfterMs, answeredAfterMs: Date.now() - started, status: early.status, sentence: sentenceOf(early.body),
      words: JSON.stringify(early.body ?? {}).slice(0, 400) };
    await page.waitForTimeout(10_000);
    out.siteAfter = await words(page);
    const later = await companyCall(request, company, "GET", `/api/site-worlds/jobs/${encodeURIComponent(id)}`);
    out.companyLater = { status: later.status, sentence: sentenceOf(later.body) };
    out.firstEmails = (await outbox(request, id)).filter(row => row.kind === "task_received").length;
    await context.close();
  } finally {
    await request.post(`${ORIGIN}/api/reliability/redactor-delay?ms=0`);
    save();
  }
  expect(out.jobFound).toBe(true);
  expect(missing).toEqual([]);
});

/** A company's reads of a job every half second until `untilMs` after `started`: when, its answer, and the sentence. */
async function readsEveryHalfSecond(request: APIRequestContext, company: Awaited<ReturnType<typeof approvedCompany>>, requestId: string,
  started: number, untilMs: number) {
  const reads: Array<{ ms: number; status: number; sentence: string | null }> = [];
  while (Date.now() - started < untilMs) {
    const read = await companyCall(request, company, "GET", `/api/site-worlds/jobs/${encodeURIComponent(requestId)}`);
    reads.push({ ms: Date.now() - started, status: read.status, sentence: sentenceOf(read.body) });
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return reads;
}

test("O-slow-name: a name only the check can find, the check 15 s late; what a company reads every half second", async ({ browser, request }) => {
  // "dave" in lower case: no pattern reads it as a name, so only the name check (the harness's scripted pass, which points
  // at the names the lanes plant) takes it out. A company must read no word of the sentence until the check has answered,
  // whether the job is posted by its API alone or through the form with the site's own page open on it (O-slow-check's
  // company, asking 6.7 s after an 8 s check was started with the site's page open, was answered with the sentence).
  const DELAY_MS = 15_000;
  const NAMED = "Hand each sealed carton to dave at the end of the conveyor and place it on the cart by the dock door.";
  const company = await approvedCompany(request, companyG("slowname", stamp, 91));
  const out: Record<string, any> = { delayMs: DELAY_MS };
  results.slowName = out;
  const missing: string[] = [];
  expect((await request.post(`${ORIGIN}/api/reliability/redactor-delay?ms=${DELAY_MS}`)).ok()).toBe(true);
  try {
    // By the API alone.
    let started = Date.now();
    const site = await postJob(request, { email: siteEmail("oname"), task: NAMED });
    out.api = { postedAfterMs: Date.now() - started };
    await proveFromEmail(request, site);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    out.api.listedAfterMs = Date.now() - started;
    out.api.reads = await readsEveryHalfSecond(request, company, site.requestId, started, DELAY_MS + 10_000);
    // Through the form, the site's page open on its job meanwhile.
    const email = siteEmail("onameform");
    const { context, page } = await siteBrowser(browser, laneIp(15, 6), missing);
    await fill(page, email, NAMED);
    started = Date.now();
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
    await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
    out.form = { landedAfterMs: Date.now() - started };
    const [id] = await jobsFor(request, email);
    await proveFromEmail(request, { requestId: id } as Site);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    out.form.listedAfterMs = Date.now() - started;
    out.form.reads = await readsEveryHalfSecond(request, company, id, started, DELAY_MS + 10_000);
    out.form.siteAfter = await words(page);
    await context.close();
  } finally {
    await request.post(`${ORIGIN}/api/reliability/redactor-delay?ms=0`);
    save();
  }
  for (const way of ["api", "form"] as const) {
    const reads = (out[way]?.reads ?? []) as Array<{ ms: number; sentence: string | null }>;
    const firstWords = reads.find(read => read.sentence);
    out[way].firstWordsAfterMs = firstWords?.ms ?? null;
    expect(reads.filter(read => /\bdave\b/i.test(read.sentence ?? "")), `${way}: the name reached a company`).toEqual([]);
    expect(firstWords, `${way}: the sentence reaches a company once the check has read it`).toBeTruthy();
    expect(firstWords!.ms, `${way}: no word of the sentence before the check answers`).toBeGreaterThanOrEqual(DELAY_MS);
  }
  save();
  expect(missing).toEqual([]);
});
