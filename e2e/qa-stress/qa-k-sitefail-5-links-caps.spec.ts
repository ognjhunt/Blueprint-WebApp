/**
 * Lane C (pre-outreach test 2026-12-07), part 5: an old (expired) emailed link, and the day's email cap reached.
 * Run with QA_INTAKE_EMAIL_DAILY_LIMIT=2 (the day's first emails to unproven addresses, 40 in production): the third
 * and fourth site of the day get no job link email; what do they read, and can they get one.
 */
import { test, expect } from "@playwright/test";
import { expiredOwnerToken } from "../helpers/journey";
import { MODE, OUT, emailFor, finishTaps, ipFor, log, nextN, outbox, postThroughForm, siteBrowser } from "./qa-k-sitefail-lib";

const BOX = "Stack sealed cartons from the conveyor onto pallets.";

test("E1 an expired emailed link: the page answers, does not hang, and offers a new link once", async ({ browser, request }) => {
  test.setTimeout(240_000);
  const missing: string[] = [];
  const n = nextN();
  const job = await postThroughForm(browser, missing, { box: BOX, email: emailFor(n), ip: ipFor(n) });
  const context = await siteBrowser(browser, ipFor(nextN()), missing);
  const page = await context.newPage();
  const calls: string[] = [];
  page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(`${r.method()} ${new URL(r.url()).pathname.replace(/\/[^/]{40,}/g, "/<token>")}`); });
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message.slice(0, 200)));
  const started = Date.now();
  await page.goto(`/capture-upload/${expiredOwnerToken(job.requestId, 4000)}`, { waitUntil: "commit", timeout: 30_000 });
  await page.waitForTimeout(8000);
  const responsive = await Promise.race([page.evaluate(() => 1).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 8000))]);
  const text = responsive ? await page.evaluate(() => document.body.innerText) : "(page unresponsive)";
  const counts = calls.reduce<Record<string, number>>((all, call) => ({ ...all, [call]: (all[call] ?? 0) + 1 }), {});
  log("links", { test: "E1", responsive, ms: Date.now() - started, apiCalls: counts, errors, text: text.slice(0, 600) });
  if (responsive) await page.screenshot({ path: `${OUT}/E1-expired-${MODE}.png`, fullPage: true, timeout: 10_000 }).catch(() => {});
  expect.soft(responsive, "the expired link's page stays responsive").toBe(true);
  expect.soft(Math.max(0, ...Object.values(counts)), "no request is repeated without end").toBeLessThan(15);
  if (responsive) {
    const button = page.getByRole("button", { name: /new link|email me|send/i }).first();
    const has = await button.isVisible().catch(() => false);
    expect.soft(has, "a new link can be asked for").toBe(true);
    if (has) {
      for (let i = 0; i < 4; i++) { await button.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(500); }
      await page.waitForTimeout(2000);
      const rows = (await outbox(request, job.requestId)).filter(r => r.kind === "fresh_link");
      log("links", { test: "E1", step: "fresh-link", sent: rows.length, pageAfter: (await page.evaluate(() => document.body.innerText)).slice(0, 400) });
      expect.soft(rows.length).toBeLessThanOrEqual(1);
    }
  }
  await context.close(); await job.context.close();
  expect(missing).toEqual([]);
});

test("E2 the day's first-email cap reached: the site still has its job; what it reads and how it gets a link", async ({ browser, request }) => {
  test.setTimeout(420_000);
  const missing: string[] = [];
  const results: Array<Record<string, unknown>> = [];
  for (let i = 1; i <= 4; i++) {
    const n = nextN();
    const job = await postThroughForm(browser, missing, { box: BOX, email: emailFor(n), ip: ipFor(n) });
    await finishTaps(job.page);
    await job.page.goto(job.jobUrl); await job.page.waitForLoadState("domcontentloaded");
    await job.page.waitForTimeout(3000);
    const rows = (await outbox(request, job.requestId)).map(r => r.kind);
    const text = await job.page.locator("body").innerText();
    const hasLinkEmailLine = /sent|emailed|private link|check your email/i.test(text);
    results.push({ site: i, emails: rows, text: text.slice(0, 700), hasLinkEmailLine });
    if (i >= 3) await job.page.screenshot({ path: `${OUT}/E2-site${i}-${MODE}.png`, fullPage: true });
    // "Your jobs" or the link-email control: does it send a link?
    const yourJobs = job.page.getByText(/Your jobs/).first();
    if (i >= 3 && await yourJobs.isVisible().catch(() => false)) {
      await yourJobs.click().catch(() => {});
      await job.page.waitForTimeout(2500);
      const after = (await outbox(request, job.requestId)).map(r => r.kind);
      results[results.length - 1].afterYourJobs = { emails: after, text: (await job.page.locator("body").innerText()).slice(0, 500) };
    }
    await job.context.close();
  }
  log("links", { test: "E2", results });
  expect.soft((results[2].emails as string[]).includes("task_received"), "third site of the day (cap 2): no first email, by the cap").toBe(false);
  expect(missing).toEqual([]);
});
