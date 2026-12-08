/**
 * Friction measurement 2026-12-07, SITE side, written because `audit2-site-walk.spec.ts` went stale (its "Start a job" link,
 * its proof step, its Accept step). It measures and asserts nothing about the product: every step logs a JSON line (time,
 * presses, fields, emails, page text) to FRICTION_EVIDENCE (default /tmp/friction-evidence). Synthetic `*.example.test` only.
 *
 * Three jobs, three routes to the meeting:
 *   A  typical: arrival -> Post a job -> start form -> taps (all answered) -> See my job -> Ask to meet (refused: code asked)
 *      -> code typed (carries the press out) -> the company confirms -> meeting email
 *   B  minimum: post, skip taps, open the emailed link (proof), Ask to meet on an offer whose company agreed in advance
 *   C  accept: a company applies; the site (proved by link) presses Accept
 */
import { test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, localOnly, outbox, outboxTo, jobRecord } from "../helpers/journey";
import { qaCompany, approvedCompany, saveOffer, companyAnswer, companyPilotPress, type QaCompany } from "./qa-e-helpers";
import { pickSitePlace } from "../helpers/sitePlace";

test.describe.configure({ mode: "serial", timeout: 900_000 });
const EVID = process.env.FRICTION_EVIDENCE ?? "/tmp/friction-evidence";
fs.mkdirSync(path.join(EVID, "screens"), { recursive: true });
const LOG = path.join(EVID, "site.jsonl");
const stamp = String(Date.now()).slice(-6);
const stampByte = (Number(stamp.slice(-3)) % 200) + 20;
let ipN = 1;
const nextIp = () => `10.31.${stampByte}.${ipN++}`;
const missing: string[] = [];
const T0 = Date.now();
const flat = (text: string, max = 2500) => text.replace(/\s+/g, " ").trim().slice(0, max);
const mask = (value: string) => value.replace(/\/capture-upload\/[A-Za-z0-9_.-]+/g, "/capture-upload/<token>").replace(/(invitation|link)=[A-Za-z0-9._%-]+/g, "$1=<token>");
function log(step: string, data: Record<string, unknown> = {}) {
  fs.appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), t: Date.now() - T0, step, ...data })}\n`);
}
const text = async (page: Page, max = 2500) => flat(await page.locator("body").innerText().catch(() => ""), max);
async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(EVID, "screens", `${name}.png`), fullPage: true }).catch(() => undefined);
}
async function emailsOf(request: APIRequestContext, to: string) {
  return (await outboxTo(request, to)).map(row => ({ kind: row.kind, status: row.status, subject: row.subject }));
}
async function codeFor(request: APIRequestContext, email: string): Promise<string | null> {
  for (let attempt = 0; attempt < 20; attempt++) {
    for (const row of [...(await outboxTo(request, email))].reverse()) {
      const match = String(row.body).match(/code:\s*(\d{3}) ?(\d{3})/);
      if (match) return `${match[1]}${match[2]}`;
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  return null;
}

const TASK = [
  "Pick up each sealed carton from the end of the packing conveyor and place it on the cart beside it.",
  "Cartons are about 16 x 12 x 10 inches and weigh up to 25 lb. About 200 an hour over one 8-hour shift.",
  "The conveyor stops if a carton is not taken off within 20 seconds.",
].join("\n");

type Posted = { page: Page; email: string; requestId: string; token: string; ctx: Awaited<ReturnType<Browser["newContext"]>> };

async function postJob(browser: Browser, n: number, label: string, fromHome: boolean): Promise<Posted> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "X-Forwarded-For": nextIp() } });
  ctx.setDefaultTimeout(30_000);
  await localOnly(ctx, missing);
  const page = await ctx.newPage();
  const email = `site-fr-${n}-${stamp}@example.test`;
  let presses = 0; let fieldsTyped = 0;
  if (fromHome) {
    await page.goto("/", { waitUntil: "networkidle" });
    log(`${label} arrival home`, { text: await text(page, 1800) });
    await shot(page, `${label}-01-home`);
    const links = await page.getByRole("link", { name: /Post a job/ }).evaluateAll(els => els.map(e => `${(e as HTMLElement).innerText.trim()} -> ${e.getAttribute("href")}`));
    log(`${label} home links`, { links });
    try { await page.getByRole("link", { name: /^Post a job$/ }).first().click({ timeout: 10_000 }); presses++; await page.waitForURL(/contact\/site-operator/, { timeout: 15_000 }); }
    catch (error) { log(`${label} home click failed`, { error: flat(String(error), 500) }); await page.goto("/contact/site-operator", { waitUntil: "networkidle" }); }
    await page.waitForTimeout(600);
  } else {
    await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  }
  if (fromHome) {
    log(`${label} start form`, { text: await text(page, 2500),
      required: await page.locator("form [required]").evaluateAll(els => els.map(e => (e as HTMLElement).id || (e as HTMLInputElement).name)),
      controls: await page.locator("form input:not([type=hidden]), form textarea, form select").evaluateAll(els => els.map(e => `${e.tagName.toLowerCase()}#${(e as HTMLElement).id}`)),
      placeholder: await page.locator("#start-task").getAttribute("placeholder"),
      consent: flat(await page.locator("[data-consent-line]").first().innerText().catch(() => "(none)"), 600),
      more: flat(await page.locator("details.dj-more").innerText().catch(() => "(none)"), 400) });
    await shot(page, `${label}-02-start-empty`);
  }
  await page.locator("#start-task").fill(TASK); fieldsTyped++;
  await pickSitePlace(page, "Austin, TX"); fieldsTyped++; presses++;
  await page.locator("#start-email").fill(email); fieldsTyped++;
  const started = Date.now();
  const answered = page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click(); presses++;
  const res = await answered;
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const token = new URL(page.url()).pathname.split("/").pop()!;
  const requestId = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).requestId as string;
  log(`${label} posted`, { status: res.status(), presses, fieldsTyped, requiredFields: 3, msFromPress: Date.now() - started, emails: await emailsOf(request0!, email) });
  return { page, email, requestId, token, ctx };
}
let request0: APIRequestContext | undefined;

async function walkTaps(page: Page, label: string, answer: boolean) {
  const shown: string[] = []; let presses = 0; const started = Date.now();
  await page.locator("#dj-taps-question").waitFor({ timeout: 20_000 }).catch(() => log(`${label} taps`, { note: "no question in 20 s" }));
  for (let i = 0; i < 12; i++) {
    const h = page.locator("#dj-taps-question");
    if (!(await h.count())) break;
    const q = await h.innerText().catch(() => "?");
    if (q.startsWith("Choosing questions")) { shown.push(`[${Date.now() - started}ms] ${q}`); await page.waitForTimeout(600); continue; }
    // The four business questions on one screen (owner, 2026-12-07): the walk leaves them unanswered and presses Next.
    if (q.startsWith("A few more questions")) { shown.push(`[${Date.now() - started}ms] ${q}`); await page.getByRole("button", { name: "Next", exact: true }).click(); presses++; await page.waitForTimeout(600); continue; }
    const count = await page.locator(".dj-taps-count").innerText().catch(() => "?");
    const chips = await page.locator(".dj-chips button").allInnerTexts().catch(() => []);
    const numeric = await page.locator(".dj-taps-number").count();
    shown.push(`${count}: ${q} [${numeric ? "NUMBER BOX + " : ""}${chips.join(" / ")}]`);
    if (!answer) { await page.getByRole("button", { name: "Skip for now", exact: true }).click(); presses++; break; }
    if (numeric) { await page.locator(".dj-taps-number input[name=value]").fill("12"); await page.locator(".dj-taps-number button[type=submit]").click(); }
    else await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click();
    presses++;
    await page.waitForTimeout(600);
  }
  const business = page.locator("#dj-taps-question");
  if (await business.count() && (await business.innerText().catch(() => "")).startsWith("A few more questions")) {
    shown.push(`[${Date.now() - started}ms] A few more questions`); await page.getByRole("button", { name: "Next", exact: true }).click(); presses++; await page.waitForTimeout(600);
  }
  log(`${label} taps`, { screens: shown.length, presses, ms: Date.now() - started, shown });
  await page.waitForTimeout(500);
  return presses;
}

const companies: Record<string, QaCompany> = {};

test("setup: companies, offers (API, as the company's own pages send them)", async ({ request }) => {
  request0 = request;
  for (const word of ["elm", "fir", "oak"]) { const c = qaCompany(word, stamp); c.ip = nextIp(); const t0 = Date.now(); await approvedCompany(request, c); companies[word] = c; log("setup company approved", { word, ms: Date.now() - t0 }); }
  log("offer elm", { status: (await saveOffer(request, companies.elm, { kinds: ["pick_and_place"], weeks: 4, sitePays: { kind: "nothing" } })).status });
  log("offer fir (agrees to meet in advance)", { status: (await saveOffer(request, companies.fir, { kinds: ["pick_and_place"], weeks: 6, autoIntroduce: true })).status });
  log("offer oak", { status: (await saveOffer(request, companies.oak, { kinds: ["pick_and_place"], weeks: 8 })).status });
});

test("A typical: home -> post -> taps -> job page -> Ask to meet -> code -> company confirms", async ({ browser, request }) => {
  request0 = request;
  const a = await postJob(browser, 1, "A", true);
  const tapPresses = await walkTaps(a.page, "A", true);
  log("A after taps", { text: await text(a.page, 900), tapPresses });
  await shot(a.page, "A-03-posted");
  await a.page.getByRole("button", { name: "See my job" }).click();
  await a.page.waitForTimeout(1500);
  log("A job page no company", { text: await text(a.page, 3500), emails: await emailsOf(request, a.email) });
  const first = (await outboxTo(request, a.email)).find(r => r.kind === "task_received");
  log("A first email", { subject: first?.subject, body: mask(first?.body ?? "") });
  const t1 = Date.now();
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  await request.post(`${ORIGIN}/api/reliability/offer-notices`);
  await a.page.reload({ waitUntil: "networkidle" });
  await a.page.waitForTimeout(2000);
  log("A job page with offers", { text: await text(a.page, 4000), emails: await emailsOf(request, a.email), msSinceSend: Date.now() - t1 });
  await shot(a.page, "A-04-offers");
  const notice = (await outboxTo(request, a.email)).find(r => r.kind === "site_offers_fit");
  log("A offers-fit email", { subject: notice?.subject, body: mask(notice?.body ?? "") });
  // Ask to meet on elm (no advance agreement): first press, refused for proof.
  const cardOf = (page: Page, name: string) => page.getByText(new RegExp(`^${name} Robotics`)).first().locator("xpath=ancestor::*[.//button[normalize-space()='Ask to meet']][1]");
  const card = cardOf(a.page, "Elm");
  log("A elm card", { text: flat(await card.innerText().catch(() => ""), 700) });
  await card.getByRole("button", { name: "Ask to meet" }).click();
  await a.page.waitForTimeout(1500);
  log("A Ask to meet #1 (unproven)", { text: await text(a.page, 2200), codeFieldShown: await a.page.getByLabel(/6-digit code/).count() });
  await shot(a.page, "A-05-code-asked");
  const code = await codeFor(request, a.email);
  const t2 = Date.now();
  await a.page.getByLabel(/6-digit code/).first().fill(code ?? "000000");
  await a.page.getByRole("button", { name: "Use code" }).first().click();
  await a.page.waitForTimeout(2500);
  log("A after Use code", { ms: Date.now() - t2, text: await text(a.page, 2600), requestState: (await jobRecord(request, a.requestId)).access });
  await shot(a.page, "A-06-after-code");
  // One press: the code carries the refused press out (owner, 2026-12-07); there is no second Ask to meet.
  log("A Ask to meet buttons left on elm card after code", { count: await cardOf(a.page, "Elm").getByRole("button", { name: "Ask to meet" }).count(), introductionsSoFar: (await jobRecord(request, a.requestId)).introductions.length });
  log("A after the code (the one press)", { text: await text(a.page, 2600) });
  await shot(a.page, "A-07-requested");
  const rows = await emailsOf(request, a.email);
  log("A emails to the site now (after the code, before the company confirms)", { rows, coRows: await emailsOf(request, companies.elm.email), text: await text(a.page, 1800) });
  // From before the Confirm request, as B and C time from before their press.
  const t3 = Date.now();
  const conf = await companyPilotPress(request, companies.elm, a.requestId, "confirm");
  log("A company Confirm (API)", { status: conf.status, body: conf.body });
  for (let i = 0; i < 20; i++) { const r = await outboxTo(request, a.email); if (r.some(x => /^Meet /.test(x.subject))) break; await new Promise(res => setTimeout(res, 300)); }
  const siteRows = await outboxTo(request, a.email);
  const coRows = await outboxTo(request, companies.elm.email);
  log("A meeting emails", { msToEmail: Date.now() - t3,
    site: siteRows.filter(r => /^Meet /.test(r.subject)).map(r => ({ kind: r.kind, subject: r.subject, body: mask(r.body).slice(0, 1500) })),
    company: coRows.filter(r => !/new_task/.test(r.kind) || /^Meet /.test(r.subject)).map(r => ({ kind: r.kind, subject: r.subject, body: mask(r.body).slice(0, 1500) })) });
  log("A final emails", { site: await emailsOf(request, a.email), elm: await emailsOf(request, companies.elm.email) });
  fs.writeFileSync(path.join(EVID, "A-outbox-site.json"), JSON.stringify((await outboxTo(request, a.email)).map(r => ({ ...r, body: mask(r.body) })), null, 2));
  fs.writeFileSync(path.join(EVID, "A-outbox-elm.json"), JSON.stringify((await outboxTo(request, companies.elm.email)).map(r => ({ ...r, body: mask(r.body) })), null, 2));
  await a.page.reload({ waitUntil: "networkidle" });
  await a.page.waitForTimeout(1500);
  log("A job page after meeting", { text: await text(a.page, 3000), record: await jobRecord(request, a.requestId).then(r => ({ introductions: r.introductions.length, billable: r.billable.length })) });
  await shot(a.page, "A-08-met");
  await a.ctx.close();
});

test("B minimum: post, skip taps, open the emailed link, Ask to meet an offer agreed in advance", async ({ browser, request }) => {
  request0 = request;
  const t0 = Date.now();
  const b = await postJob(browser, 2, "B", false);
  const skipPresses = await walkTaps(b.page, "B", false);
  log("B skipped taps", { skipPresses });
  // Open the emailed link in the same browser: proof.
  const row = (await outboxTo(request, b.email)).find(r => r.kind === "task_received")!;
  const link = /\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(row.body)![1];
  await b.page.goto(`${ORIGIN}/capture-upload/${link}`, { waitUntil: "networkidle" });
  await b.page.waitForTimeout(1500);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  await request.post(`${ORIGIN}/api/reliability/offer-notices`);
  await b.page.reload({ waitUntil: "networkidle" });
  await b.page.waitForTimeout(2000);
  log("B job page proven, offers", { text: await text(b.page, 3000) });
  await shot(b.page, "B-01-proven-offers");
  const card = b.page.getByText(/^Fir Robotics/).first().locator("xpath=ancestor::*[.//button[normalize-space()='Ask to meet']][1]");
  const labels = await card.getByRole("button").allInnerTexts().catch(() => []);
  log("B fir card buttons", { labels, cardText: flat(await card.innerText().catch(() => ""), 900) });
  const tp = Date.now();
  await card.getByRole("button", { name: /Ask to meet|Accept this offer|Meet/ }).first().click();
  for (let i = 0; i < 20; i++) { const r = await outboxTo(request, b.email); if (r.some(x => /^Meet /.test(x.subject))) break; await new Promise(res => setTimeout(res, 300)); }
  log("B after the press", { msToMeetingEmail: Date.now() - tp, text: await text(b.page, 2400),
    siteEmails: await emailsOf(request, b.email), firEmails: await emailsOf(request, companies.fir.email) });
  const meet = (await outboxTo(request, b.email)).filter(r => /^Meet /.test(r.subject));
  log("B meeting email to site", { rows: meet.map(r => ({ kind: r.kind, subject: r.subject, body: mask(r.body).slice(0, 1500) })) });
  await shot(b.page, "B-02-met");
  log("B total wall", { ms: Date.now() - t0 });
  fs.writeFileSync(path.join(EVID, "B-outbox-site.json"), JSON.stringify((await outboxTo(request, b.email)).map(r => ({ ...r, body: mask(r.body) })), null, 2));
  fs.writeFileSync(path.join(EVID, "B-outbox-fir.json"), JSON.stringify((await outboxTo(request, companies.fir.email)).map(r => ({ ...r, body: mask(r.body) })), null, 2));
  await b.ctx.close();
});

test("C accept: a company applies, the site presses Accept; plus Need more details / Not a fit as the site sees them", async ({ browser, request }) => {
  request0 = request;
  const c = await postJob(browser, 3, "C", false);
  await walkTaps(c.page, "C", false);
  const row = (await outboxTo(request, c.email)).find(r => r.kind === "task_received")!;
  const link = /\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(row.body)![1];
  await c.page.goto(`${ORIGIN}/capture-upload/${link}`, { waitUntil: "networkidle" });
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  const ta = Date.now();
  log("C oak applies (API)", { status: (await companyAnswer(request, companies.oak, c.requestId, "interested", "We run arms with a vacuum gripper; first stage eight weeks.")).status });
  log("C elm needs more", { status: (await companyAnswer(request, companies.elm, c.requestId, "needs_something", "Is the cart always parked in the same spot?", { question: "Is the cart always parked in the same spot?" })).status });
  for (let i = 0; i < 20; i++) { const r = await outboxTo(request, c.email); if (r.some(x => x.kind === "company_answered")) break; await new Promise(res => setTimeout(res, 300)); }
  log("C answer emails", { msToEmail: Date.now() - ta, rows: (await outboxTo(request, c.email)).filter(r => r.kind === "company_answered").map(r => ({ status: r.status, subject: r.subject, body: mask(r.body).slice(0, 1200) })) });
  await c.page.reload({ waitUntil: "networkidle" });
  await c.page.waitForTimeout(2500);
  log("C job page with answers", { text: await text(c.page, 4000) });
  await shot(c.page, "C-01-answers");
  const accept = c.page.getByRole("button", { name: /^Accept( this offer)?$/ });
  log("C accept buttons", { labels: await accept.allInnerTexts() });
  const tp = Date.now();
  await accept.first().click();
  for (let i = 0; i < 20; i++) { const r = await outboxTo(request, c.email); if (r.some(x => /^Meet /.test(x.subject))) break; await new Promise(res => setTimeout(res, 300)); }
  fs.writeFileSync(path.join(EVID, "C-outbox-site.json"), JSON.stringify((await outboxTo(request, c.email)).map(r => ({ ...r, body: mask(r.body) })), null, 2));
  fs.writeFileSync(path.join(EVID, "C-outbox-oak.json"), JSON.stringify((await outboxTo(request, companies.oak.email)).map(r => ({ ...r, body: mask(r.body) })), null, 2));
  log("C after Accept", { ms: Date.now() - tp, text: await text(c.page, 2400), siteEmails: await emailsOf(request, c.email) });
  await shot(c.page, "C-02-accepted");
  await c.ctx.close();
});
