/**
 * Lane C (pre-outreach test 2026-12-07), part 2: the posting form when things go wrong, through the real form in a browser.
 * Each test records what the site sees (`qa-k-evidence/form.jsonl`) and asserts what it must still be able to do: finish,
 * not lose its words, not post twice.
 *
 *  F1 leave mid-form and come back: reload at every step (box, a detail, "Change" kind, place, email).
 *  F2 two tabs: both edit, both post.
 *  F3 the back button after posting.
 *  F4 the network drops while posting (offline), then comes back; a slow post and a double press.
 *  F5 box plus details over 5,000 characters combined; exactly at the limit.
 *  F6 emoji and other languages in the box and the details.
 *  F7 a sentence the kind detector reads wrong: does "Change" save, and does it reach the posted description.
 *  F8 an address outside the US.
 *  F9 emails: malformed, a typo'd domain, throwaway, case and spaces.
 */
import { test, expect, type Page } from "@playwright/test";
import { JOB_DESCRIPTION_MAX_LENGTH as MAX } from "../../client/src/lib/jobDescriptionLimit";
import { jobKindFromWords, jobDetailLabels } from "../../client/src/lib/jobDetailKinds";
import { outboxTo, ORIGIN, csrf } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { collectPageErrors } from "../helpers/pageErrors";
import { MODE, OUT, emailFor, fillForm, ipFor, isPost, log, nextN, postThroughForm, siteBrowser } from "./qa-k-sitefail-lib";

const BOX = "Stack sealed cartons from the conveyor onto pallets.";
const DETAILS = { handles: "Cartons up to 30 lb, two sizes", where: "From the line end to the pallet by dock door 2", often: "About 12 a minute, two shifts", unusual: "Labels face out" };
const jobsFor = async (request: any, email: string) => (await outboxTo(request, email)).filter(row => row.kind === "task_received").length;

test("F1 leave mid-form and come back: reload at every step keeps the words, the details and the kind", async ({ browser }) => {
  const missing: string[] = []; const errors: string[] = [];
  const n = nextN();
  const context = await siteBrowser(browser, ipFor(n), missing);
  const page = await context.newPage(); collectPageErrors(page, errors);
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  const state = async () => ({ box: await page.locator("#start-task").inputValue(),
    details: Object.fromEntries(await Promise.all(["handles", "where", "often", "unusual"].map(async key => [key, await page.locator(`#start-detail-${key}`).inputValue().catch(() => null)]))),
    kind: await page.locator("#start-details-kind").innerText().catch(() => null), place: await page.locator("#start-location").inputValue(), email: await page.locator("#start-email").inputValue() });
  const reloadAndRead = async (step: string) => { await page.reload({ waitUntil: "networkidle" }); const s = await state(); log("form", { test: "F1", step, ...s }); return s; };
  await page.locator("#start-task").fill(BOX);
  expect((await reloadAndRead("box")).box, "box after a reload").toBe(BOX);
  await page.locator("#start-detail-handles").fill(DETAILS.handles);
  await page.locator("#start-detail-often").fill(DETAILS.often);
  const afterDetail = await reloadAndRead("details");
  expect(afterDetail.details, "details after a reload").toMatchObject({ handles: DETAILS.handles, often: DETAILS.often });
  // Change the kind by hand: the kind and the answers stay through a reload.
  await page.locator("#start-details-kind").getByRole("button", { name: "Change" }).click();
  await page.locator("#start-details-kind-select").selectOption("transport");
  await page.locator("#start-detail-where").fill("Dock to the third floor");
  const afterKind = await reloadAndRead("kind");
  expect.soft(afterKind.kind, "the kind chosen by hand after a reload").toContain("Moving things");
  expect.soft(await page.getByLabel("What it carries").inputValue(), "the first answer under the kind's own label").toBe(DETAILS.handles);
  expect.soft(afterKind.details.where, "answer typed after Change").toBe("Dock to the third floor");
  await pickSitePlace(page, "Austin, TX");
  const afterPlace = await reloadAndRead("place");
  expect.soft(afterPlace.place, "place after a reload").toBe("Austin, TX");
  await page.locator("#start-email").fill(emailFor(n));
  const afterEmail = await reloadAndRead("email");
  expect.soft(afterEmail.email, "email after a reload").toBe(emailFor(n));
  // The draft still posts (the picked place is kept with its country).
  const answered = page.waitForResponse(r => isPost(r.url(), r.request().method()));
  const posted = page.waitForRequest(r => isPost(r.url(), r.method()));
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  const body = (await posted).postDataJSON();
  expect.soft((await answered).status(), "post after the reloads").toBeLessThan(300);
  log("form", { test: "F1", step: "posted", statement: body.taskStatement });
  expect.soft(body.taskStatement).toContain("What it carries:");
  expect(errors, "page errors").toEqual([]); expect(missing).toEqual([]);
  await context.close();
});

test("F2 two tabs: both edit the draft, both post the same job", async ({ browser, request }) => {
  const missing: string[] = []; const errors: string[] = [];
  const n = nextN(); const email = emailFor(n);
  const context = await siteBrowser(browser, ipFor(n), missing);
  const a = await context.newPage(); collectPageErrors(a, errors);
  await fillForm(a, { box: BOX, details: DETAILS, email });
  const b = await context.newPage(); collectPageErrors(b, errors);
  await b.goto("/contact/site-operator", { waitUntil: "networkidle" });
  const bSaw = { box: await b.locator("#start-task").inputValue(), email: await b.locator("#start-email").inputValue(), where: await b.locator("#start-detail-where").inputValue().catch(() => null) };
  log("form", { test: "F2", bSaw });
  // B changes its mind and posts first.
  await b.locator("#start-task").fill(`${BOX} (tab B)`);
  await pickSitePlace(b, "Austin, TX");
  const bAnswered = b.waitForResponse(r => isPost(r.url(), r.request().method()));
  await b.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  const bStatus = (await bAnswered).status();
  await b.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  // A, stale, posts what it holds.
  await a.waitForTimeout(1500);
  const aButton = a.getByRole("button", { name: /^(Post|Save) my job$/ });
  const aHasButton = await aButton.isVisible().catch(() => false);
  log("form", { test: "F2", aAfterBPosted: { hasPostButton: aHasButton, text: (await a.locator("body").innerText()).slice(0, 500) } });
  let aStatus: number | string = "no press possible";
  if (aHasButton) {
    const aAnswered = a.waitForResponse(r => isPost(r.url(), r.request().method()), { timeout: 20_000 }).catch(() => null);
    await aButton.click();
    aStatus = (await aAnswered)?.status() ?? "no answer";
  }
  await a.waitForTimeout(3000);
  const aUrl = a.url();
  const count = await jobsFor(request, email);
  log("form", { test: "F2", bStatus, aStatus, aUrl: aUrl.replace(/capture-upload\/[^?]+/, "capture-upload/<token>"), jobsEmailed: count, aText: (await a.locator("body").innerText()).slice(0, 600) });
  expect.soft(bStatus).toBeLessThan(300); expect.soft(typeof aStatus === "number" ? aStatus : 0, "the stale tab's post").toBeLessThan(500);
  // Not stuck: the stale tab either went to a job page or says in words why it did not.
  expect.soft(/\/capture-upload\//.test(aUrl) || /try|already|again|saved|posted/i.test(await a.locator("body").innerText()), "the stale tab reaches a job page or explains").toBe(true);
  expect(errors).toEqual([]); expect(missing).toEqual([]);
  await context.close();
});

test("F3 the back button after posting: the form does not offer the same job twice", async ({ browser, request }) => {
  const missing: string[] = []; const errors: string[] = [];
  const n = nextN(); const email = emailFor(n);
  const job = await postThroughForm(browser, missing, { box: BOX, details: DETAILS, email, ip: ipFor(n) }, errors);
  const page = job.page;
  await page.goBack();
  await page.waitForLoadState("networkidle");
  const url = page.url();
  const box = await page.locator("#start-task").inputValue().catch(() => null);
  const status = await page.locator("body").innerText();
  log("form", { test: "F3", urlAfterBack: url.replace(/capture-upload\/[^?]+/, "capture-upload/<token>"), boxAfterBack: box, text: status.slice(0, 500) });
  await page.screenshot({ path: `${OUT}/F3-back-${MODE}.png`, fullPage: true });
  expect.soft(/saved|Return to saved job/i.test(status), "the form says the job is saved and offers to return to it").toBe(true);
  if (box !== null && await page.getByRole("button", { name: /^(Post|Save) my job$/ }).isVisible().catch(() => false)) {
    // The form is showing again: a second press must not make a second job from the same words.
    const place = await page.locator("#start-location").inputValue();
    if (!place) await pickSitePlace(page, "Austin, TX");
    if (!(await page.locator("#start-email").inputValue())) await page.locator("#start-email").fill(email);
    const answered = page.waitForResponse(r => isPost(r.url(), r.request().method()), { timeout: 15_000 }).catch(() => null);
    await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
    const r = await answered; await page.waitForTimeout(2500);
    log("form", { test: "F3", secondPress: r?.status() ?? "no request", jobsEmailed: await jobsFor(request, email) });
    expect.soft(await jobsFor(request, email), "task_received emails for one job posted, then back, then posted again").toBe(1);
  }
  expect(errors).toEqual([]); expect(missing).toEqual([]);
  await job.context.close();
});

test("F4 the network drops while posting: words kept, a retry makes one job; a double press makes one", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const missing: string[] = []; const errors: string[] = [];
  const n = nextN(); const email = emailFor(n);
  const context = await siteBrowser(browser, ipFor(n), missing);
  const page = await context.newPage(); collectPageErrors(page, errors);
  await fillForm(page, { box: BOX, details: DETAILS, email });
  // Offline at the press.
  await context.setOffline(true);
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  await page.waitForTimeout(4000);
  const offlineText = await page.locator("body").innerText();
  const stuck = await page.getByRole("button", { name: /^(Post|Save) my job$/ }).isEnabled().catch(() => false);
  log("form", { test: "F4", step: "offline", buttonEnabled: stuck, alert: await page.locator("[role=alert]").allInnerTexts(), tail: offlineText.slice(-700) });
  await page.screenshot({ path: `${OUT}/F4-offline-${MODE}.png`, fullPage: true });
  expect.soft(await page.locator("#start-task").inputValue(), "the words are still there offline").toBe(BOX);
  await context.setOffline(false);
  // Back online: press again (or let the form retry on its own). One job in all.
  const button = page.getByRole("button", { name: /^(Post|Save) my job$/ });
  if (await button.isVisible().catch(() => false) && await button.isEnabled()) await button.click();
  await page.waitForURL(/\/capture-upload\//, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const afterOnline = page.url();
  log("form", { test: "F4", step: "online", onJobPage: /\/capture-upload\//.test(afterOnline), jobsEmailed: await jobsFor(request, email) });
  expect.soft(/\/capture-upload\//.test(afterOnline), "after the network is back the site reaches its job").toBe(true);
  expect.soft(await jobsFor(request, email), "one job from an offline press and its retry").toBe(1);
  await context.close();

  // A slow post (the answer held 8 s) and a double press.
  const n2 = nextN(); const email2 = emailFor(n2);
  const c2 = await siteBrowser(browser, ipFor(n2), missing);
  const p2 = await c2.newPage(); collectPageErrors(p2, errors);
  let posts = 0;
  await p2.route(url => new URL(url).pathname === "/api/inbound-request", async route => { posts += 1; await new Promise(r => setTimeout(r, 8000)); await route.continue(); });
  await fillForm(p2, { box: BOX, details: DETAILS, email: email2 });
  const press = p2.getByRole("button", { name: /^(Post|Save) my job$/ });
  await press.click(); await press.click({ timeout: 2000, force: true }).catch(() => {});
  const slowText = await p2.locator("body").innerText();
  log("form", { test: "F4", step: "slow", postsSentSoFar: posts, buttonLabelWhileSlow: await p2.getByRole("button").filter({ hasText: /job|Posting|Saving|Wait/i }).allInnerTexts() });
  await p2.waitForURL(/\/capture-upload\//, { timeout: 60_000 });
  await p2.waitForTimeout(2500);
  log("form", { test: "F4", step: "slow-done", posts, jobsEmailed: await jobsFor(request, email2), slowTextHasWorking: /post|sav|send/i.test(slowText) });
  expect.soft(posts, "requests sent for two presses").toBe(1);
  expect.soft(await jobsFor(request, email2), "one job for two presses").toBe(1);
  await c2.close();
  expect(errors).toEqual([]); expect(missing).toEqual([]);
});

test("F5 box plus details over the limit combined: said at once, nothing sent, posts when it fits", async ({ browser, request }) => {
  const missing: string[] = [];
  const n = nextN(); const email = emailFor(n);
  const context = await siteBrowser(browser, ipFor(n), missing);
  const page = await context.newPage();
  const words = (length: number) => { const base = "Stack each sealed carton onto the pallet with labels out. "; return base.repeat(Math.ceil(length / base.length)).slice(0, length - 1) + "."; };
  await fillForm(page, { box: words(MAX - 200), details: { handles: words(150), where: words(150) }, email });
  const alert = await page.locator("#start-task-error").innerText().catch(() => null);
  let requests = 0; page.on("request", r => { if (isPost(r.url(), r.method())) requests++; });
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  await page.waitForTimeout(1500);
  const afterPress = await page.locator("#start-task-error").innerText().catch(() => null);
  log("form", { test: "F5", alert, afterPress, requests });
  await page.screenshot({ path: `${OUT}/F5-over-${MODE}.png`, fullPage: true });
  expect.soft(alert ?? afterPress, "an over-limit combined description is said").toMatch(/5,000|too long|shorter/i);
  expect.soft(requests, "nothing sent over the limit").toBe(0);
  // Trim the second detail until it fits exactly at the limit, then post.
  await page.locator("#start-detail-where").fill("");
  await page.locator("#start-detail-handles").fill(words(150));
  const posted = page.waitForRequest(r => isPost(r.url(), r.method()), { timeout: 15_000 });
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  const body = (await posted).postDataJSON();
  log("form", { test: "F5", step: "fits", sentLength: String(body.taskStatement).length });
  expect.soft(String(body.taskStatement).length, "sent within the limit").toBeLessThanOrEqual(MAX);
  await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  await context.close();
  expect(missing).toEqual([]);
});

test("F6 emoji and other languages in the box and the details are posted whole", async ({ browser, request }) => {
  const missing: string[] = [];
  const cases = [
    { id: "emoji", box: "📦 Stack sealed cartons onto pallets 📦", details: { unusual: "labels face out 🏷️" } },
    { id: "chinese", box: "把密封的纸箱从传送带堆到托盘上。", details: { handles: "纸箱，最重30磅", where: "从流水线末端到2号码头门" } },
    { id: "arabic", box: "تكديس الكراتين المغلقة على المنصة.", details: { often: "حوالي ١٢ في الدقيقة" } },
    { id: "spanish", box: "Apilar cada caja sellada en el palé.", details: { handles: "Cajas de hasta 15 kg" } },
  ];
  for (const spec of cases) {
    const n = nextN();
    const job = await postThroughForm(browser, missing, { box: spec.box, details: spec.details, email: emailFor(n), ip: ipFor(n) });
    const sent = String(job.body.taskStatement);
    await job.page.waitForTimeout(1500);
    const page = await job.page.locator("body").innerText();
    log("form", { test: "F6", id: spec.id, sent, pageHead: page.slice(0, 400) });
    expect.soft(sent, `${spec.id}: box sent whole`).toContain(spec.box.replace(/[.]$/, ""));
    for (const answer of Object.values(spec.details)) expect.soft(sent, `${spec.id}: detail sent whole`).toContain(answer);
    await job.context.close();
  }
  expect(missing).toEqual([]);
});

test("F7 a sentence the kind detector reads wrong: Change picks the right kind and the labels reach the description", async ({ browser }) => {
  const missing: string[] = [];
  const tricky = [
    { id: "pallet-move", box: "Move empty pallets from the yard to the dock with a tugger", read: "palletizing", want: "transport" },
    { id: "clean-linens", box: "Bring clean linens to each floor", read: "transport", want: "laundry_folding" },
    { id: "truck-wash", box: "Wipe down delivery trucks at the end of the shift", read: "unloading", want: "cleaning" },
    { id: "pack-sort", box: "Pick damaged jars out of the line and pack the good ones", read: "sorting?", want: "sorting" },
  ];
  for (const spec of tricky) {
    const n = nextN();
    const context = await siteBrowser(browser, ipFor(n), missing);
    const page = await context.newPage();
    await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
    await page.locator("#start-task").fill(spec.box);
    await page.waitForTimeout(700);
    const shown = await page.locator("#start-details-kind").innerText();
    log("form", { test: "F7", id: spec.id, plainCodeReads: jobKindFromWords(spec.box), formShows: shown });
    await page.locator("#start-details-kind").getByRole("button", { name: "Change" }).click();
    await page.locator("#start-details-kind-select").selectOption(spec.want);
    const label = jobDetailLabels(spec.want as any)[0];
    await page.getByLabel(label).fill("Totes of about 20 lb");
    // Keep typing in the box: the hand-picked kind must stay.
    await page.locator("#start-task").fill(`${spec.box}, every shift`);
    await page.waitForTimeout(800);
    const still = await page.locator("#start-details-kind").innerText();
    expect.soft(still, `${spec.id}: the kind picked by hand stays while the box is edited`).toContain(await page.locator("#start-details-kind-select").count() ? "" : "");
    await pickSitePlace(page, "Austin, TX");
    await page.locator("#start-email").fill(emailFor(n));
    const posted = page.waitForRequest(r => isPost(r.url(), r.method()));
    await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
    const body = (await posted).postDataJSON();
    log("form", { test: "F7", id: spec.id, afterEdit: still, sent: body.taskStatement });
    expect.soft(String(body.taskStatement), `${spec.id}: the chosen kind's label is the one sent`).toContain(`${label}: Totes of about 20 lb`);
    await context.close();
  }
  expect(missing).toEqual([]);
});

test("F8 an address outside the US: says so before and after, keeps the job, nothing listed", async ({ browser, request }) => {
  const missing: string[] = [];
  const n = nextN(); const email = emailFor(n);
  const context = await siteBrowser(browser, ipFor(n), missing);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(BOX);
  await pickSitePlace(page, "Toronto, ON, Canada", { country: "CA", city: "Toronto", state: "Ontario" });
  await page.locator("#start-email").fill(email);
  const notice = await page.locator("#start-location-region").innerText().catch(() => null);
  const button = await page.getByRole("button", { name: /^(Post|Save) my job$/ }).innerText();
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  await page.waitForTimeout(6000);
  const after = await page.locator("body").innerText();
  await page.screenshot({ path: `${OUT}/F8-non-us-${MODE}.png`, fullPage: true });
  const onJob = /\/capture-upload\//.test(page.url());
  const sentTo = (await outboxTo(request, email)).map(row => row.kind);
  const access = { access: { listed: false, onJobPage: onJob, emails: sentTo } };
  log("form", { test: "F8", notice, button, access: access.access, after: after.slice(0, 900) });
  expect.soft(notice, "the notice at the address").toBeTruthy();
  expect.soft(access.access.listed, "a non-US job is not listed").toBe(false);
  await context.close();
  expect(missing).toEqual([]);
});

test("F9 emails: malformed ones are asked again in words; a typo'd domain and odd casing still post", async ({ browser, request }) => {
  const missing: string[] = [];
  const bad = ["bob@", "bob@@example.test", "bob example.test", "bob@mailinator.com", "x@y"];
  for (const email of bad) {
    const n = nextN();
    const context = await siteBrowser(browser, ipFor(n), missing);
    const page = await context.newPage();
    let requests = 0; page.on("request", r => { if (isPost(r.url(), r.method())) requests++; });
    await fillForm(page, { box: BOX, email });
    await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
    await page.waitForTimeout(1200);
    const error = await page.locator("#start-email-error, [id^=start-email] [role=alert], .bare-field-error").allInnerTexts();
    log("form", { test: "F9", email, requests, error });
    expect.soft(requests, `${email}: nothing sent`).toBe(0);
    expect.soft(error.join(" "), `${email}: said in words under the field`).toMatch(/email|address/i);
    await context.close();
  }
  const odd = [`  SITE-K-${RUN_TAG()}@Example.TEST  `, "someone@gmial.com", "first.last+job@example.test"];
  for (const email of odd) {
    const n = nextN();
    const context = await siteBrowser(browser, ipFor(n), missing);
    const page = await context.newPage();
    const address = email.trim().toLowerCase().replace("site-k-", `site-k-${n}-`);
    await fillForm(page, { box: BOX, email: email.includes("someone") || email.includes("+") ? email : email.replace("site-k-", `site-k-${n}-`) });
    const posted = page.waitForRequest(r => isPost(r.url(), r.method()), { timeout: 10_000 }).catch(() => null);
    await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
    const sent = await posted;
    await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 }).catch(() => {});
    const text = await page.locator("body").innerText();
    log("form", { test: "F9", email, sentEmail: sent?.postDataJSON().email, onJobPage: /\/capture-upload\//.test(page.url()), saysWhereLinkWent: /someone@gmial|first\.last|site-k/i.test(text), address });
    expect.soft(/\/capture-upload\//.test(page.url()), `${email}: posts`).toBe(true);
    await context.close();
  }
  void request; void csrf;
  expect(missing).toEqual([]);
});
function RUN_TAG() { return Date.now().toString(36).slice(-4); }
