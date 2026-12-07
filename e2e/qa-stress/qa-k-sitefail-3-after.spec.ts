/**
 * Lane C (pre-outreach test 2026-12-07), part 3: after posting.
 *
 *  A1 the job brief never lands, fails, lands late, lands at once: "A few taps" still finishes and nothing waits.
 *  A2 the brief is rewritten while the site taps (409): the step drops the question quietly and finishes.
 *  A3 a held description (a phone number typed in a detail field): what the site sees, how it gets unstuck by rewording,
 *     and that the listing then carries no detail.
 *  A4 the emailed private link: opened twice, opened by a second browser (forwarded), old (expired) and the fresh link.
 *  A5 withdrawing the job at each stage: while held, while the taps step is still open, listed, after a company was sent
 *     the job; and the withdrawn job's link afterwards.
 */
import { test, expect } from "@playwright/test";
import { companyBrowser, autoSend, expiredOwnerToken, jobRecord, ORIGIN, csrf } from "../helpers/journey";
import { MODE, OUT, accessOf, companyC, companySurfaces, emailFor, finishTaps, ipFor, jobBrief, log, makeCompany, nextN,
  postThroughForm, proveByEmail, RUN, siteBrowser, sweep, outbox, outboxTo } from "./qa-k-sitefail-lib";

const BOX = "Stack sealed cartons from the conveyor onto pallets.";
const DETAILS = { handles: "Cartons up to 30 lb, two sizes", often: "About 12 a minute, two shifts" };

test("A1 the job brief on time, late, failing and never: the taps never wait for it", async ({ browser, request }) => {
  test.setTimeout(400_000);
  const missing: string[] = [];
  const modes: Array<{ id: string; on: boolean; query: string }> = [
    { id: "never (brief off)", on: false, query: "" }, { id: "fails", on: true, query: "&fail=1" },
    { id: "late (6 s)", on: true, query: "&delayMs=6000" }, { id: "slow (10 s, the harness maximum)", on: true, query: "&delayMs=10000" }, { id: "at once", on: true, query: "" }];
  for (const mode of modes) {
    await jobBrief(request, mode.on, mode.query);
    const n = nextN();
    const started = Date.now();
    const job = await postThroughForm(browser, missing, { box: BOX, details: DETAILS, email: emailFor(n), ip: ipFor(n) });
    const page = job.page;
    const first = await page.locator("#dj-taps-question, .dj-posted").first().waitFor({ timeout: 20_000 }).then(() => Date.now() - started, () => -1);
    const headings: string[] = [];
    for (let i = 0; i < 8; i++) {
      const h = await page.locator("#dj-taps-question").innerText({ timeout: 1500 }).catch(() => null);
      if (!h) break;
      headings.push(h);
      const chips = page.locator(".dj-chips");
      const number = page.locator(".dj-taps-number input[name=value]");
      if (await chips.isVisible().catch(() => false)) await chips.getByRole("button").first().click();
      else if (await number.isVisible().catch(() => false)) { await number.fill("10"); await page.locator(".dj-taps-number button[type=submit]").click(); }
      else break;
      await page.waitForTimeout(500);
    }
    const errorShown = await page.locator(".dj-error, [role=alert]").allInnerTexts();
    const doneAt = Date.now() - started;
    const see = page.getByRole("button", { name: "See my job", exact: true });
    const canContinue = await see.isVisible({ timeout: 5000 }).catch(() => false);
    log("after", { test: "A1", mode: mode.id, firstQuestionMs: first, doneMs: doneAt, headings, errorShown, canContinue });
    expect.soft(first, `${mode.id}: first question or the done state shows within 20 s`).toBeGreaterThan(-1);
    expect.soft(first, `${mode.id}: not held back by the brief`).toBeLessThan(8000);
    expect.soft(errorShown.filter(t => t.trim()), `${mode.id}: no error in the step`).toEqual([]);
    expect.soft(headings.length, `${mode.id}: at most three fact taps and two of the brief's own`).toBeLessThanOrEqual(5);
    expect.soft(canContinue, `${mode.id}: the site reaches See my job`).toBe(true);
    if (canContinue) await see.click();
    await page.waitForLoadState("networkidle");
    const body = await page.locator("body").innerText();
    expect.soft(body.length, `${mode.id}: the job page draws`).toBeGreaterThan(200);
    await job.context.close();
  }
  await jobBrief(request, false);
  expect(missing).toEqual([]);
});

test("A2 the brief is rewritten while the site taps: the stale brief question is dropped quietly", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const missing: string[] = [];
  await jobBrief(request, true);
  const n = nextN();
  const job = await postThroughForm(browser, missing, { box: BOX, details: DETAILS, email: emailFor(n), ip: ipFor(n) });
  const page = job.page;
  const asked: string[] = []; let rewrote = false; let sawConflict = 0;
  page.on("response", r => { if (new URL(r.url()).pathname.startsWith("/api/job-facts/") && r.request().method() === "POST" && r.status() === 409) sawConflict++; });
  for (let i = 0; i < 8; i++) {
    const h = await page.locator("#dj-taps-question").innerText({ timeout: 4000 }).catch(() => null);
    if (!h) break;
    asked.push(h);
    // A custom (the brief's own) question: another tab rewrites the job, then this tab taps.
    if (/face one way|made of/i.test(h) && !rewrote) {
      const other = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(job.token)}/confirm`, { headers: await csrf(request),
        data: { confirmedBy: "site", summary: "Carry each sealed carton from the conveyor to the cart by the dock door." } });
      log("after", { test: "A2", rewriteStatus: other.status(), body: (await other.text()).slice(0, 200) });
      rewrote = true;
    }
    const chips = page.locator(".dj-chips"); const number = page.locator(".dj-taps-number input[name=value]");
    if (await chips.isVisible().catch(() => false)) await chips.getByRole("button").first().click();
    else if (await number.isVisible().catch(() => false)) { await number.fill("10"); await page.locator(".dj-taps-number button[type=submit]").click(); }
    else break;
    await page.waitForTimeout(700);
  }
  const errors = await page.locator(".dj-error, [role=alert]").allInnerTexts();
  const canContinue = await page.getByRole("button", { name: "See my job", exact: true }).isVisible({ timeout: 8000 }).catch(() => false);
  log("after", { test: "A2", asked, rewrote, sawConflict, errors, canContinue });
  await page.screenshot({ path: `${OUT}/A2-after-rewrite-${MODE}.png` });
  expect.soft(errors.filter(t => t.trim()), "no error shown for the dropped question").toEqual([]);
  expect.soft(canContinue, "the site can finish").toBe(true);
  await job.context.close();
  await jobBrief(request, false);
  expect(missing).toEqual([]);
});

test("A3 a held description: told where, rewords on the page, then listed with no detail in it", async ({ browser, request }) => {
  test.setTimeout(400_000);
  const missing: string[] = [];
  await jobBrief(request, true);
  const company = { ...companyC("moss", RUN, 3), ip: "10.11.250.9" };
  const token = await makeCompany(request, company, "approved");
  const { page } = await companyBrowser(browser, company, missing, "probe", { acceptTerms: false });
  const n = nextN();
  const job = await postThroughForm(browser, missing, { box: BOX, details: { ...DETAILS, where: "Dock 2, call the foreman on 415-555-0142" }, email: emailFor(n), ip: ipFor(n) });
  await finishTaps(job.page);
  await proveByEmail(request, job, false);
  await job.page.goto(job.jobUrl); await job.page.waitForLoadState("networkidle");
  const held = await job.page.locator("body").innerText();
  await job.page.screenshot({ path: `${OUT}/A3-held-${MODE}.png`, fullPage: true });
  log("after", { test: "A3", step: "held", access: await accessOf(request, job.requestId), text: held.slice(0, 1800) });
  expect.soft(await accessOf(request, job.requestId)).toContain("described_words_held");
  expect.soft(held, "the held page quotes where the detail is").toMatch(/415-555-0142/);
  const reword = job.page.getByRole("form", { name: /Reword your job/ }).or(job.page.locator("#dj-reword")).first();
  const rewordVisible = await reword.isVisible({ timeout: 10_000 }).catch(() => false);
  expect.soft(rewordVisible, "the held page offers a box to reword").toBe(true);
  if (rewordVisible) {
    const current = await job.page.locator("#dj-reword").inputValue();
    log("after", { test: "A3", rewordBoxHolds: current });
    expect.soft(current, "the reword box holds the whole description the site wrote").toContain("Dock 2");
    await job.page.locator("#dj-reword").fill(current.replace(", call the foreman on 415-555-0142", ""));
    await job.page.getByRole("button", { name: "Save and post", exact: true }).click();
    await expect.poll(async () => accessOf(request, job.requestId), { timeout: 40_000 }).toContain('"listed":true');
    await autoSend(request);
    await expect.poll(async () => (await (await request.get(`/api/site-worlds/jobs/${job.requestId}`, { headers: { Authorization: `Bearer ${token}` } })).text()).includes("Stack"), { timeout: 60_000 }).toBe(true);
    const { out } = await companySurfaces(request, company, token, page, job.requestId);
    const leaks = sweep(out, ["415-555-0142", "555-0142", "foreman"]);
    log("after", { test: "A3", step: "reworded", leaks });
    expect.soft(leaks, "after rewording nothing of the number reaches a company").toEqual([]);
  }
  await job.context.close();
  await jobBrief(request, false);
  expect(missing).toEqual([]);
});

test("A4 the emailed link: opened twice, opened by a second browser, expired, and a fresh one", async ({ browser, request }) => {
  test.setTimeout(500_000);
  const missing: string[] = [];
  const n = nextN(); const email = emailFor(n);
  const job = await postThroughForm(browser, missing, { box: BOX, details: DETAILS, email, ip: ipFor(n) });
  await finishTaps(job.page);
  const link = await proveByEmail(request, job);
  const url = new URL(new URL(link).pathname, ORIGIN).href;
  // Opened twice in the same browser (two tabs).
  const second = await job.context.newPage();
  await second.goto(url); await second.waitForLoadState("networkidle").catch(() => {});
  const twice = await second.locator("body").innerText();
  // A second person opens the same link (forwarded): another browser with no cookies.
  const other = await siteBrowser(browser, ipFor(nextN()), missing);
  const forwarded = await other.newPage();
  await forwarded.goto(url); await forwarded.waitForLoadState("networkidle").catch(() => {});
  const fwdText = await forwarded.locator("body").innerText();
  const canWithdraw = await forwarded.getByText("Withdraw my job", { exact: true }).first().isVisible().catch(() => false)
    || await forwarded.getByRole("button", { name: /Job settings/ }).first().isVisible().catch(() => false);
  await forwarded.screenshot({ path: `${OUT}/A4-forwarded-${MODE}.png`, fullPage: true });
  log("after", { test: "A4", step: "twice", head: twice.slice(0, 300), forwardedHead: fwdText.slice(0, 300), forwardedSeesControls: canWithdraw });
  expect.soft(twice.length, "the link opened a second time still draws the job").toBeGreaterThan(200);
  // An old link.
  const old = await job.context.newPage();
  await old.goto(`/capture-upload/${expiredOwnerToken(job.requestId, 4000)}`); await old.waitForLoadState("networkidle").catch(() => {});
  const oldText = await old.locator("body").innerText();
  await old.screenshot({ path: `${OUT}/A4-expired-${MODE}.png`, fullPage: true });
  const freshButton = old.getByRole("button", { name: /new link|email me|send/i }).first();
  const hasFresh = await freshButton.isVisible().catch(() => false);
  log("after", { test: "A4", step: "expired", text: oldText.slice(0, 700), hasFresh });
  expect.soft(hasFresh, "an expired link offers a new one by email").toBe(true);
  if (hasFresh) {
    for (let i = 0; i < 4; i++) { await freshButton.click().catch(() => {}); await old.waitForTimeout(600); }
    await old.waitForTimeout(2000);
    const rows = (await outbox(request, job.requestId)).filter(r => r.kind === "fresh_link");
    log("after", { test: "A4", step: "fresh-link", sent: rows.length, afterPresses: (await old.locator("body").innerText()).slice(0, 400) });
    expect.soft(rows.length, "four presses make at most one email an hour").toBeLessThanOrEqual(1);
  }
  await other.close(); await job.context.close();
  expect(missing).toEqual([]);
});

test("A5 withdrawing the job at each stage", async ({ browser, request }) => {
  test.setTimeout(600_000);
  const missing: string[] = [];
  await jobBrief(request, true);
  const company = { ...companyC("pine", RUN, 5), ip: "10.11.250.11" };
  const token = await makeCompany(request, company, "approved");
  const { page } = await companyBrowser(browser, company, missing, "probe", { acceptTerms: false });
  const stages: Array<{ id: string; details?: Record<string, string>; steps: "taps-open" | "held" | "listed" | "sent" }> = [
    { id: "taps open", steps: "taps-open" },
    { id: "held", details: { where: "Ask for Sam on 415-555-0142" }, steps: "held" },
    { id: "listed", steps: "listed" }, { id: "company sent", steps: "sent" }];
  for (const stage of stages) {
    const n = nextN();
    const job = await postThroughForm(browser, missing, { box: BOX, details: { ...DETAILS, ...(stage.details ?? {}) }, email: emailFor(n), ip: ipFor(n) });
    const page = job.page;
    if (stage.steps !== "taps-open") { await finishTaps(page); await proveByEmail(request, job, stage.steps !== "held"); }
    if (stage.steps === "sent") { await autoSend(request); await expect.poll(async () => (await jobRecord(request, job.requestId)).sends.length, { timeout: 40_000 }).toBeGreaterThan(0); }
    // Where is the withdraw control? On the job page; during the taps step, record whether the step offers it.
    const inStep = stage.steps === "taps-open" ? await page.getByText(/withdraw/i).first().isVisible().catch(() => false) : null;
    if (stage.steps === "taps-open") await page.goto(job.jobUrl);
    else await page.goto(job.jobUrl);
    await page.waitForLoadState("networkidle");
    let control = page.getByText("Withdraw my job", { exact: true }).first();
    if (!await control.isVisible().catch(() => false)) await page.getByRole("button", { name: /^Job settings/ }).click().catch(() => undefined);
    const found = await control.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
    log("after", { test: "A5", stage: stage.id, controlOnStepScreen: inStep, controlOnJobPage: found });
    expect.soft(found, `${stage.id}: the job page offers Withdraw my job`).toBe(true);
    if (!found) { await job.context.close(); continue; }
    await control.click();
    const sent = page.waitForResponse(r => r.url().endsWith("/withdrawal") && r.request().method() === "POST", { timeout: 15_000 }).catch(() => null);
    const confirm = page.getByRole("button", { name: /withdraw/i }).last();
    await confirm.click().catch(() => {});
    const res = await sent;
    await page.waitForTimeout(1500);
    const text = await page.locator("body").innerText();
    await page.screenshot({ path: `${OUT}/A5-withdrawn-${stage.id.replace(/ /g, "-")}-${MODE}.png`, fullPage: true });
    // Re-open the link, the step URL, and what a company sees.
    await page.goto(`${job.jobUrl}?step=taps`); await page.waitForLoadState("networkidle");
    const reopened = await page.locator("body").innerText();
    const access = await accessOf(request, job.requestId);
    const live = JSON.stringify(await (await request.get(`${ORIGIN}/api/public/live-jobs`)).json());
    const jobApi = await request.get(`${ORIGIN}/api/site-worlds/jobs/${job.requestId}`, { headers: { Authorization: `Bearer ${token}` } });
    log("after", { test: "A5", stage: stage.id, withdrawalStatus: res?.status() ?? "none", access, inFindJobs: live.includes(job.requestId), companyJobStatus: jobApi.status(),
      afterText: text.slice(0, 300), reopenedStepText: reopened.slice(0, 300) });
    expect.soft(res?.status(), `${stage.id}: withdrawal accepted`).toBeLessThan(300);
    expect.soft(live.includes(job.requestId), `${stage.id}: gone from Find jobs`).toBe(false);
    expect.soft(jobApi.status(), `${stage.id}: company's job page no longer opens`).toBeGreaterThanOrEqual(400);
    await job.context.close();
  }
  await jobBrief(request, false);
  expect(missing).toEqual([]);
  void sweep; void outbox;
});
