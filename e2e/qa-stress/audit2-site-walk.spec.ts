/**
 * Friction audit round 2 of 2026-11-30 (evening), SITE side (auditor `site`, ids S2-n): walks a site's journey from arrival
 * to an introduction in the harness's Chromium, at 390 x 844 and 1280 x 900 (deviceScaleFactor 1), and records what each
 * screen asks, says and offers. It measures; it asserts no product behaviour (a gap is noted, never thrown), so one
 * failing step never loses the rest of the walk. Adapted from round 1's `audit-site-walk.spec.ts`.
 *
 * Same harness as the core journey: real handlers, Firebase emulators, scripted model passes, an outbox that never
 * reaches a mail provider. Synthetic data only: sites `site-s2-<n>-<stamp>@example.test`, companies at made-up
 * `<word>-robotics-*.example.test` domains, client addresses 10.21.x.y. The job brief's SCRIPTED pass is turned on only
 * inside test 3 and turned off at its end.
 */
import { test, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, localOnly, outbox, outboxTo, jobRecord, csrf, VIDEO } from "../helpers/journey";
import { qaCompany, approvedCompany, saveOffer, companyAnswer, companyPilotPress, type QaCompany } from "./qa-e-helpers";
import { pickSitePlace } from "../helpers/sitePlace";

test.describe.configure({ mode: "serial", timeout: 1_800_000 });

const EVID = process.env.QA_AUDIT2_EVIDENCE ?? "/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/site";
for (const dir of ["screens", "logs", "outbox"]) fs.mkdirSync(path.join(EVID, dir), { recursive: true });
const stamp = String(Date.now()).slice(-6);
const stampByte = (Number(stamp.slice(-3)) % 200) + 20;
let ipCounter = 1;
const nextIp = () => `10.21.${stampByte}.${ipCounter++}`;
const missing: string[] = [];
const LOG = path.join(EVID, "logs", process.env.AUDIT2_LOG ?? "walk.log");

function note(line: string) { fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`); }
const flat = (text: string, max = 1500) => text.replace(/\s+/g, " ").trim().slice(0, max);
async function safely(label: string, run: () => Promise<void>) {
  const started = Date.now();
  try { await run(); note(`OK ${label} (${Date.now() - started} ms)`); }
  catch (error) { note(`FAILED ${label}: ${flat(String(error), 700)}`); }
}

/** Both widths, then back to 390. */
async function shot(page: Page, step: string, options: { fullPage?: boolean } = {}) {
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(EVID, "screens", `${step}-${width}.png`), fullPage: options.fullPage ?? true }).catch(error =>
      note(`screenshot ${step}-${width} failed: ${flat(String(error), 200)}`));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
}

async function words(page: Page, label: string, max = 2500) {
  const text = await page.locator("body").innerText().catch(() => "");
  note(`TEXT ${label}: ${flat(text, max)}`);
  return text;
}

/** Where a control sits at 390 px: above the fold or how far below; the page height; sideways scroll. */
async function fold(page: Page, label: string, locator: ReturnType<Page["locator"]>) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const box = await locator.first().boundingBox().catch(() => null);
  const size = box ? `${Math.round(box.width)}x${Math.round(box.height)}` : "none";
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  note(`FOLD ${label}: ${box ? `top=${Math.round(box.y)} bottom=${Math.round(box.y + box.height)} ${box.y + box.height <= 844 ? "ABOVE" : "BELOW"} the fold at 390; size ${size}` : "not found"}; page height ${height}`);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (sideways) note(`SIDEWAYS SCROLL on ${label} at 390`);
}

async function siteContext(browser: Browser, options: { suggestions?: boolean } = {}) {
  const ip = nextIp();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  context.setDefaultTimeout(30_000);
  context.setDefaultNavigationTimeout(45_000);
  await localOnly(context, missing);
  if (options.suggestions) {
    // The production happy path the harness stubs empty: a city suggestion, and its country from the details call.
    await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
      route => route.fulfill({ json: { suggestions: [{ label: "Austin, TX, USA", placeId: "synthetic-austin" }] } }));
    await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete/country",
      route => route.fulfill({ json: { countryCode: "US", city: "Austin", state: "TX" } }));
  }
  return { context, ip };
}

function tokenPayload(token: string) {
  return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Record<string, unknown>;
}
const requestIdOf = (token: string) => tokenPayload(token).requestId as string;
const masked = (value: string) => value.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, address => `*@${address.split("@")[1]}`);

async function dumpOutbox(request: APIRequestContext, name: string, requestId: string) {
  const rows = await outbox(request, requestId).catch(() => []);
  fs.writeFileSync(path.join(EVID, "outbox", `${name}.json`), JSON.stringify(rows, null, 2));
  note(`OUTBOX ${name}: ${rows.length} rows: ${rows.map(row => `${row.kind}[${row.status}] to=${row.to ? row.to.replace(/^[^@]+/, "*") : "-"} "${row.subject}"`).join(" | ")}`);
  return rows;
}

/** The newest 6-digit code in an email to the site for this job (the job link email, "Send it again", the reminder). */
async function emailedCode(request: APIRequestContext, requestId: string, to?: string): Promise<string | null> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const rows = await outbox(request, requestId);
    for (const row of [...rows].reverse()) {
      if (!row.to || row.kind.startsWith("robot_team") || (to && row.to.toLowerCase() !== to.toLowerCase())) continue;
      // The code is written in two groups of three since 2026-11-30 ("Your code: 123 456."; S2-2, X2-9, c3e962703); until
      // then this read six digits together and found none (stress3 site, 2026-12-01).
      const match = String(row.body ?? "").match(/code:\s*(\d{3}) ?(\d{3})/);
      if (match) return `${match[1]}${match[2]}`;
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  return null;
}

/** The emailed owner link for the job (any email to the site), newest first. */
async function emailedToken(request: APIRequestContext, requestId: string, to?: string): Promise<string | null> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const rows = await outbox(request, requestId);
    for (const row of [...rows].reverse()) {
      if (!row.to || row.kind.startsWith("robot_team") || (to && row.to.toLowerCase() !== to.toLowerCase())) continue;
      for (const match of String(row.body ?? "").matchAll(/\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/g)) {
        try { const payload = tokenPayload(match[1]); if (payload.requestId === requestId && payload.via === "email") return match[1]; } catch { /* not a job link */ }
      }
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  return null;
}

async function untilListed(request: APIRequestContext, requestId: string, tries = 40) {
  for (let attempt = 0; attempt < tries; attempt++) {
    const record = await jobRecord(request, requestId);
    if (record.access.listed) return record;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return jobRecord(request, requestId);
}

type Posted = { page: Page; context: BrowserContext; token: string; requestId: string; jobUrl: string; email: string; ms: number };

/** Post from the start form: description, place (typed or chosen), email, country when asked, "Post my job". Counts presses. */
async function post(browser: Browser, input: { n: number; task: string; place?: string; email?: string; chooseSuggestion?: boolean;
  label: string; context?: BrowserContext }): Promise<Posted> {
  const context = input.context ?? (await siteContext(browser, { suggestions: input.chooseSuggestion })).context;
  const page = await context.newPage();
  const email = input.email ?? `site-s2-${input.n}-${stamp}@example.test`;
  let presses = 0; let fields = 0;
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.task); fields++;
  if (input.chooseSuggestion) {
    await page.locator("#start-location").pressSequentially("Austin", { delay: 30 }); fields++;
    const option = page.getByRole("option").first();
    await option.waitFor({ timeout: 8_000 });
    await option.click(); presses++;
    await page.waitForTimeout(500);
  } else {
    // Typed and then picked from the suggestions: the country comes only from a picked address (owner, 2026-12-01).
    await pickSitePlace(page, input.place ?? "Austin, TX"); fields++; presses++;
  }
  await page.locator("#start-email").fill(email); fields++;
  const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request");
  const started = Date.now();
  await page.getByRole("button", { name: "Post my job", exact: true }).click(); presses++;
  const response = await answered;
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const ms = Date.now() - started;
  const token = new URL(page.url()).pathname.split("/").pop()!;
  note(`POST ${input.label}: status ${response.status()}; fields filled ${fields} (country select shown: ${countryShown > 0}); presses ${presses}; ${ms} ms to the taps`);
  return { page, context, token, requestId: requestIdOf(token), jobUrl: `${ORIGIN}/capture-upload/${token}`, email, ms };
}

/** Walk the quick taps: answer each with its first real choice (or a number), shot the first and the end. */
async function walkTaps(page: Page, prefix: string, answer = true, shotEach = false) {
  const asked: string[] = [];
  let presses = 0;
  await page.locator("#dj-taps-question").waitFor({ timeout: 20_000 }).catch(() => note(`TAPS ${prefix}: no question appeared in 20 s`));
  const started = Date.now();
  for (let step = 0; step < 16; step++) {
    const heading = page.locator("#dj-taps-question");
    if (!(await heading.count())) break;
    const count = await page.locator(".dj-taps-count").innerText().catch(() => "?");
    const question = await heading.innerText().catch(() => "?");
    if (question.startsWith("Choosing questions")) {
      asked.push(`[${Date.now() - started} ms] ${question}`);
      if (step < 3) await shot(page, `${prefix}-choosing`, { fullPage: false });
      await page.waitForTimeout(700);
      continue;
    }
    const why = await page.locator(".dj-taps-why").innerText().catch(() => "");
    const chips = await page.locator(".dj-chips button").allInnerTexts().catch(() => []);
    const numeric = await page.locator(".dj-taps-number").count();
    asked.push(`${count}: ${question}${why ? ` (why: ${why})` : ""} [${numeric ? "NUMBER BOX + " : ""}${chips.join(" / ")}]`);
    if (step === 0) { await shot(page, `${prefix}-tap1`, { fullPage: false }); await fold(page, `${prefix} first tap Skip`, page.getByRole("button", { name: "Skip for now" })); }
    else if (shotEach) await shot(page, `${prefix}-tap${step + 1}`, { fullPage: false });
    if (!answer) break;
    if (numeric) {
      await page.locator(".dj-taps-number input[name=value]").fill("12");
      await page.locator(".dj-taps-number button[type=submit]").click(); presses += 1;
    } else {
      await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click(); presses += 1;
    }
    await page.waitForTimeout(700);
  }
  note(`TAPS ${prefix}: ${asked.length} screens shown, ${presses} presses, ${Date.now() - started} ms: ${asked.join(" || ")}`);
  if (!answer) { await page.getByRole("button", { name: "Skip for now", exact: true }).click(); presses += 1; }
  await page.waitForTimeout(800);
  return asked;
}

const TASK = [
  "Pick up each sealed carton from the end of the packing conveyor and place it on the cart beside it.",
  "Cartons are about 16 x 12 x 10 inches and weigh up to 25 lb. About 200 an hour over one 8-hour shift.",
  "The conveyor stops if a carton is not taken off within 20 seconds.",
].join("\n");
let mainJob: Posted | null = null;
const companies: QaCompany[] = [];

test("1 arrival and the start form (job brief off)", async ({ browser, request }) => {
  const { context } = await siteContext(browser);
  const page = await context.newPage();
  await safely("home", async () => {
    await page.goto("/", { waitUntil: "networkidle" });
    await shot(page, "01-home");
    await words(page, "home", 1800);
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.waitForTimeout(300);
      const header = await page.locator("header a, header button").evaluateAll(elements => elements
        .filter(element => (element as HTMLElement).offsetParent).map(element => (element.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean));
      note(`HEADER controls at ${width}: ${JSON.stringify(header)}`);
    }
    const starts = await page.getByRole("link", { name: /start a job|post a job/i }).count();
    note(`HOME links to start a job: ${starts}`);
    await fold(page, "home Start a job", page.getByRole("link", { name: /start a job/i }));
  });
  await safely("home -> start form", async () => {
    await page.getByRole("link", { name: /start a job/i }).first().click();
    await page.waitForURL(/contact\/site-operator/);
    await page.waitForTimeout(800);
    note(`START url ${new URL(page.url()).pathname}`);
    await shot(page, "02-start-empty");
    await words(page, "start empty", 3000);
    await fold(page, "start Post my job", page.getByRole("button", { name: "Post my job" }));
    await fold(page, "start Your email", page.locator("#start-email"));
    const box = await page.locator("#start-task").boundingBox();
    note(`START description box at 390: ${box ? `${Math.round(box.width)}x${Math.round(box.height)}` : "none"}; placeholder: ${flat(await page.locator("#start-task").getAttribute("placeholder") ?? "", 600)}`);
    const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    note(`START focus on arrival: ${focused}`);
    const required = await page.locator("form [required]").evaluateAll(elements => elements.map(element => element.id || (element as HTMLInputElement).name));
    note(`START required controls: ${JSON.stringify(required)}`);
  });
  await safely("start errors (empty press)", async () => {
    await page.getByRole("button", { name: "Post my job" }).click();
    await page.waitForTimeout(600);
    const errors = await page.locator(".bare-field-error").allInnerTexts();
    note(`START empty press errors: ${JSON.stringify(errors)}; focus ${await page.evaluate(() => document.activeElement?.id)}`);
    await shot(page, "03-start-errors");
  });
  await safely("start typed place asks country", async () => {
    await page.locator("#start-task").fill("Move each tote from the shelf to the packing table.");
    await page.locator("#start-location").fill("Austin, TX");
    await page.waitForTimeout(400);
    note(`START typed place: country select shown = ${await page.locator("#start-region").count()}; helper ${flat(await page.locator("#start-region").locator("xpath=ancestor::*[contains(@class,'bare-field')][1]").innerText().catch(() => ""), 300)}`);
    await shot(page, "04-start-country-asked", { fullPage: false });
  });
  await safely("start email hint for a mistyped domain", async () => {
    for (const typed of ["site.name@gmial.com", "site.name@gmail.con", "site.name@yahooo.com"]) {
      await page.locator("#start-email").fill(typed);
      await page.locator("#start-task").focus();
      await page.waitForTimeout(300);
      note(`START email hint for ${typed.replace(/^[^@]+/, "*")}: ${flat(await page.locator("#start-email").locator("xpath=ancestor::*[contains(@class,'bare-field')][1]").innerText().catch(() => ""), 300)}`);
    }
  });
  await safely("start long description", async () => {
    const paragraph = "Pick up each sealed carton from the end of the packing conveyor and stack it on the pallet by the dock door, labels out. ";
    const long = Array.from({ length: 42 }, () => paragraph).join("").slice(0, 4950);
    await page.locator("#start-task").fill(long);
    await page.waitForTimeout(400);
    const box = await page.locator("#start-task").boundingBox();
    const count = await page.locator("#start-task-count").innerText().catch(() => "(no counter)");
    note(`START 4950 characters: box ${box ? `${Math.round(box.width)}x${Math.round(box.height)}` : "none"}; counter "${count}"`);
    await shot(page, "05-start-long", { fullPage: false });
    await page.locator("#start-task").fill(long + "x".repeat(80));
    await page.waitForTimeout(300);
    note(`START over 5000: ${JSON.stringify(await page.locator("#start-task-error, #start-task-count").allInnerTexts())}`);
    const mid = "Pick up each sealed carton from the end of the conveyor and place it on the cart. ".repeat(5);
    await page.locator("#start-task").fill(mid);
    await page.waitForTimeout(300);
    const midBox = await page.locator("#start-task").boundingBox();
    note(`START ${mid.length} characters: box ${midBox ? `${Math.round(midBox.width)}x${Math.round(midBox.height)}` : "none"}; scrollHeight vs client ${await page.locator("#start-task").evaluate(element => `${element.scrollHeight}/${element.clientHeight}`)}`);
  });
  await safely("start add details and consent", async () => {
    note(`START Add details: ${flat(await page.locator("details.dj-more").innerText().catch(() => ""), 300)}`);
    note(`START consent line: ${flat(await page.locator("[data-consent-line]").first().innerText().catch(() => ""), 800)}`);
    note(`START typing confirms: ${flat(await page.locator(".dj-describe-confirms").innerText().catch(() => ""), 600)}`);
  });
  await safely("sign-in page lost link", async () => {
    await page.goto("/sign-in", { waitUntil: "networkidle" });
    await shot(page, "06-sign-in");
    await words(page, "sign-in", 2000);
    // One box since 2026-11-30 (S2-4, X2-5): "Your email" and "Email me a link", for any address (stress3 site, 2026-12-01).
    await fold(page, "sign-in Email me a link", page.getByRole("button", { name: "Email me a link", exact: true }));
  });
  await safely("other pages lead to posting", async () => {
    for (const route of ["/jobs", "/companies", "/how-it-works"]) {
      const response = await page.goto(route, { waitUntil: "networkidle" }).catch(() => null);
      const toForm = await page.locator('a[href*="/contact/site-operator"]').count();
      note(`PAGE ${route}: status ${response?.status()}; links to the start form: ${toForm}`);
    }
  });
  await context.close();
});

test("2 main job (brief off): post, taps, posted state, code, offers, request, answers, intro", async ({ browser, request }) => {
  await safely("post main job (chosen place)", async () => {
    mainJob = await post(browser, { n: 1, task: TASK, chooseSuggestion: true, label: "main" });
  });
  if (!mainJob) return;
  const job = mainJob;
  await safely("quick taps (answer all)", async () => { await walkTaps(job.page, "07-taps", true); });
  await safely("posted state", async () => {
    await job.page.waitForTimeout(800);
    await words(job.page, "posted state", 2000);
    await shot(job.page, "08-posted-state");
    await fold(job.page, "posted Send it again", job.page.getByRole("button", { name: "Send it again" }));
    await fold(job.page, "posted See my job", job.page.getByRole("button", { name: "See my job" }));
    note(`POSTED code field shown: ${await job.page.getByLabel(/6-digit code/).count()}`);
    const rows = await dumpOutbox(request, "main-after-post", job.requestId);
    const link = rows.find(row => row.to && !row.kind.startsWith("robot_team"));
    if (link) note(`JOB LINK EMAIL subject "${link.subject}" :: ${flat(masked(link.body.replace(/\/capture-upload\/[A-Za-z0-9_.-]+/g, "/capture-upload/<token>")), 2000)}`);
  });
  await safely("Send it again", async () => {
    const before = (await outbox(request, job.requestId)).length;
    await job.page.getByRole("button", { name: "Send it again" }).click();
    await job.page.waitForTimeout(1200);
    note(`SEND AGAIN said: ${flat(masked(await job.page.locator("[data-testid=link-email]").innerText().catch(() => "")), 400)}; outbox rows ${before} -> ${(await outbox(request, job.requestId)).length}`);
    await shot(job.page, "09-posted-send-again", { fullPage: false });
  });
  await safely("job page before proof", async () => {
    await job.page.getByRole("button", { name: "See my job" }).click();
    await job.page.waitForTimeout(1500);
    await words(job.page, "job page before proof", 3000);
    await shot(job.page, "10-job-before-proof");
    await fold(job.page, "before proof code field", job.page.getByLabel(/6-digit code/));
    await fold(job.page, "before proof Use code", job.page.getByRole("button", { name: "Use code" }));
  });
  await safely("wrong code, then the right code typed on the posting tab", async () => {
    const field = job.page.getByLabel(/6-digit code/).first();
    await field.fill("000000");
    await job.page.getByRole("button", { name: "Use code" }).first().click();
    await job.page.waitForTimeout(1000);
    note(`CODE wrong said: ${JSON.stringify(await job.page.locator("[role=alert]").allInnerTexts())}`);
    const code = await emailedCode(request, job.requestId);
    note(`CODE found in the email: ${code ? "yes" : "no"}`);
    if (!code) return;
    await field.fill(code);
    const started = Date.now();
    await job.page.getByRole("button", { name: "Use code" }).first().click();
    const record = await untilListed(request, job.requestId);
    note(`CODE: listed=${record.access.listed} reason=${record.access.reason} ${Date.now() - started} ms after Use code`);
    await job.page.waitForTimeout(2000);
    await words(job.page, "job page after code, no company", 3000);
    await shot(job.page, "11-job-after-code-no-company");
  });
  await safely("companies approved and offers", async () => {
    const elm = qaCompany("elm", stamp); const fir = qaCompany("fir", stamp); const oak = qaCompany("oak", stamp); const ash = qaCompany("ash", stamp);
    for (const company of [elm, fir, oak, ash]) { company.ip = nextIp(); await approvedCompany(request, company); companies.push(company); }
    note(`COMPANIES approved: ${companies.length}`);
    note(`OFFER elm: ${(await saveOffer(request, elm, { kinds: ["pick_and_place"], weeks: 4, sitePays: { kind: "nothing" } })).status}`);
    note(`OFFER fir: ${JSON.stringify((await saveOffer(request, fir, { kinds: ["pick_and_place"], weeks: 6, sitePays: { kind: "monthly", low: 2000, high: 4000 },
      robots: { kinds: ["cobot_arm"], models: ["Synthetic Arm 5"] } })).status)}`);
    note(`OFFER oak: ${(await saveOffer(request, oak, { kinds: ["pick_and_place"], maxKg: 5 })).status}`);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    await request.post(`${ORIGIN}/api/reliability/offer-notices`);
    await job.page.reload({ waitUntil: "networkidle" });
    await job.page.waitForTimeout(2500);
    await words(job.page, "job page live with offers", 6000);
    await shot(job.page, "12-job-live-offers");
    await fold(job.page, "first Request this deployment", job.page.getByRole("button", { name: "Request this deployment" }));
    note(`OFFER cards: ${await job.page.getByRole("button", { name: "Request this deployment" }).count()} Request buttons`);
    await dumpOutbox(request, "main-after-send", job.requestId);
  });
  await safely("offer card reading", async () => {
    const card = job.page.getByRole("button", { name: "Request this deployment" }).first().locator("xpath=ancestor::*[self::li or self::article][1]");
    note(`OFFER card text: ${flat(await card.innerText().catch(() => ""), 1500)}`);
    await card.screenshot({ path: path.join(EVID, "screens", "12b-offer-card-390.png") }).catch(() => undefined);
  });
  await safely("Request this deployment, company confirms", async () => {
    const press = job.page.getByRole("button", { name: "Request this deployment" }).first();
    await press.click();
    await job.page.waitForTimeout(2000);
    await words(job.page, "after Request this deployment", 3000);
    await shot(job.page, "13-after-request");
    await dumpOutbox(request, "main-after-request", job.requestId);
    let confirmedBy = "";
    for (const company of companies.slice(0, 3)) {
      const confirmed = await companyPilotPress(request, company, job.requestId, "confirm");
      note(`CONFIRM ${company.word}: ${confirmed.status} ${flat(JSON.stringify(confirmed.body), 200)}`);
      if (confirmed.status === 200) { confirmedBy = company.word; break; }
    }
    await job.page.reload({ waitUntil: "networkidle" });
    await job.page.waitForTimeout(2000);
    await words(job.page, `after ${confirmedBy} confirmed`, 6000);
    await shot(job.page, "14-introduced");
    note(`RECORD after confirm: introductions ${JSON.stringify((await jobRecord(request, job.requestId)).introductions.length)}; billable ${JSON.stringify((await jobRecord(request, job.requestId)).billable).slice(0, 600)}`);
  });
  await safely("company answers: a question, not a fit, an application", async () => {
    const [elm, fir, oak, ash] = companies;
    const question = "Is the cart always parked in the same spot?";
    note(`ASH needs_something: ${(await companyAnswer(request, ash, job.requestId, "needs_something", question, { question })).status}`);
    note(`OAK declined: ${(await companyAnswer(request, oak, job.requestId, "declined", "Our arms lift at most 5 kg; these cartons are heavier.")).status}`);
    note(`FIR interested: ${(await companyAnswer(request, fir, job.requestId, "interested", "We move cartons like these at two sites.")).status}`);
    void elm;
    await job.page.reload({ waitUntil: "networkidle" });
    await job.page.waitForTimeout(2500);
    await words(job.page, "job page with answers", 7000);
    await shot(job.page, "15-responses");
    await fold(job.page, "Accept button", job.page.getByRole("button", { name: "Accept", exact: true }));
    await fold(job.page, "Reply", job.page.getByText("Reply", { exact: true }));
    await fold(job.page, "Job settings", job.page.getByRole("button", { name: "Job settings" }).or(job.page.getByRole("link", { name: "Job settings" })));
    await fold(job.page, "Your jobs", job.page.getByRole("link", { name: /Your jobs/ }).or(job.page.getByRole("button", { name: /Your jobs/ })));
    await dumpOutbox(request, "main-after-answers", job.requestId);
  });
  await safely("reply to the question", async () => {
    const reply = job.page.getByLabel("Your reply");
    if (!(await reply.isVisible().catch(() => false))) { await job.page.getByText("Reply", { exact: true }).first().click(); await job.page.waitForTimeout(400); }
    await reply.fill("Yes, the cart is always in the same marked bay.");
    await job.page.getByRole("button", { name: "Send reply" }).click();
    await job.page.waitForTimeout(1500);
    await shot(job.page, "16-replied", { fullPage: false });
  });
  await safely("Accept the applicant", async () => {
    const accept = job.page.getByRole("button", { name: "Accept", exact: true }).first();
    note(`ACCEPT context: ${flat(await accept.locator("xpath=ancestor::*[self::li or self::article][1]").innerText().catch(() => ""), 900)}`);
    await accept.click();
    await job.page.waitForTimeout(2500);
    await words(job.page, "after Accept", 5000);
    await shot(job.page, "17-after-accept");
    const rows = await dumpOutbox(request, "main-after-accept", job.requestId);
    for (const row of rows.filter(row => /^Meet /.test(row.subject))) note(`INTRO EMAIL ${row.kind} to ${row.to.replace(/^[^@]+/, "*")}: "${masked(row.subject)}" :: ${flat(masked(row.body.replace(/\/capture-upload\/[A-Za-z0-9_.-]+/g, "/capture-upload/<token>")), 1200)}`);
    note(`RECORD at end: ${flat(JSON.stringify(await jobRecord(request, job.requestId)), 2500)}`);
  });
  await safely("Your jobs from the job page", async () => {
    const link = job.page.getByRole("link", { name: /Your jobs/ }).or(job.page.getByRole("button", { name: /Your jobs/ })).first();
    if (!(await link.count())) {
      const settings = job.page.getByRole("button", { name: "Job settings" }).or(job.page.getByRole("link", { name: "Job settings" }));
      note(`YOUR JOBS not on the page; Job settings shown ${await settings.count()}`);
      return;
    }
    await link.click();
    await job.page.waitForTimeout(1500);
    await words(job.page, "after Your jobs", 1200);
    await shot(job.page, "18-your-jobs-asked", { fullPage: false });
  });
});

test("3 the job brief chooses the questions (scripted pass on)", async ({ browser, request }) => {
  await safely("brief on, no delay: palletizing job", async () => {
    const on = await request.post(`${ORIGIN}/api/reliability/job-brief?on=1&delayMs=0`);
    note(`BRIEF on: ${on.status()} ${await on.text()}`);
    const job = await post(browser, { n: 2, chooseSuggestion: true, label: "brief-pallet",
      task: "Stack each sealed carton from the end of the conveyor onto the pallet by the dock door, five layers high.\nAbout 300 cartons an hour over two shifts." });
    await walkTaps(job.page, "20-brief-taps", true, true);
    await words(job.page, "brief posted state", 1200);
    await job.page.getByRole("button", { name: "See my job" }).click();
    await job.page.waitForTimeout(1500);
    await words(job.page, "brief job page", 3000);
    await shot(job.page, "21-brief-job-page");
    await job.context.close();
  });
  await safely("brief on, no delay: wiping job, skip at once", async () => {
    const job = await post(browser, { n: 3, chooseSuggestion: true, label: "brief-wipe",
      task: "Wipe the tables in the break room after each meal, about 40 tables, three times a day." });
    await walkTaps(job.page, "22-brief-wipe-taps", true, false);
    await job.context.close();
  });
  await safely("brief on, slow (8 s): the wait and today's questions", async () => {
    await request.post(`${ORIGIN}/api/reliability/job-brief?on=1&delayMs=8000`);
    const job = await post(browser, { n: 4, chooseSuggestion: true, label: "brief-slow",
      task: "Stack each sealed carton from the end of the conveyor onto the pallet by the dock door." });
    await walkTaps(job.page, "23-brief-slow-taps", true, false);
    await job.page.getByRole("button", { name: "See my job" }).click().catch(() => undefined);
    await job.page.waitForTimeout(9000);
    await job.page.reload({ waitUntil: "networkidle" });
    await job.page.waitForTimeout(1500);
    await words(job.page, "slow brief job page after the brief landed", 3000);
    await shot(job.page, "24-brief-slow-job-page");
    await job.context.close();
  });
  const off = await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`);
  note(`BRIEF off: ${off.status()} ${await off.text()}`);
});

test("4 a held description says where", async ({ browser, request }) => {
  await safely("held: a phone number in a long description", async () => {
    const task = [
      "Pick up each sealed carton from the end of the packing conveyor and place it on the cart beside it.",
      "Cartons are about 16 x 12 x 10 inches and weigh up to 25 lb.",
      "If anything jams, the shift lead is on 512 555 0142 and walks over.",
      "About 200 an hour over one 8-hour shift.",
    ].join("\n");
    const job = await post(browser, { n: 5, chooseSuggestion: true, label: "held", task });
    await walkTaps(job.page, "25-held-taps", false);
    await words(job.page, "held posted state", 1500);
    await shot(job.page, "25-held-posted");
    await job.page.getByRole("button", { name: "See my job" }).click();
    await job.page.waitForTimeout(1500);
    await words(job.page, "held job page", 3000);
    await shot(job.page, "26-held-job-page");
    const box = job.page.locator("#dj-reword");
    await fold(job.page, "held reword box", box);
    await box.fill(task.replace("If anything jams, the shift lead is on 512 555 0142 and walks over.\n", ""));
    await job.page.getByRole("button", { name: "Save and post" }).click();
    await job.page.waitForTimeout(2000);
    await words(job.page, "held after reword", 2000);
    await shot(job.page, "27-held-after-reword", { fullPage: false });
    note(`HELD record after reword: ${JSON.stringify((await jobRecord(request, job.requestId)).access)}`);
    await job.context.close();
  });
});

test("5 recovery: typo, change it, second job, lost link, edit, video, withdraw", async ({ browser, request }) => {
  let typo: Posted | null = null;
  const right = `site-s2-6-${stamp}@example.test`;
  await safely("typo email, Change it", async () => {
    typo = await post(browser, { n: 6, chooseSuggestion: true, label: "typo", email: `site-s2-6-${stamp}@exmaple.test`,
      task: "Move each tote from the shelf to the packing table, about 120 an hour." });
    await walkTaps(typo.page, "30-typo-taps", false);
    const page = typo.page;
    await page.getByRole("button", { name: "Wrong address? Change it" }).click();
    await page.waitForTimeout(400);
    await shot(page, "30-typo-change-open", { fullPage: false });
    await page.locator("#dj-change-email").fill(right);
    await page.getByRole("button", { name: "Send the link here" }).click();
    await page.waitForTimeout(1500);
    note(`CHANGE said: ${flat(masked(await page.locator("[data-testid=link-email]").innerText().catch(() => "")), 300)}`);
    await shot(page, "31-typo-changed", { fullPage: false });
    const rows = await dumpOutbox(request, "typo-after-change", typo.requestId);
    note(`CHANGE outbox: to right address ${rows.filter(row => row.to === right).length}, to typo ${rows.filter(row => row.to.endsWith("@exmaple.test")).length}`);
  });
  await safely("open the emailed link on a phone (another browser)", async () => {
    if (!typo) return;
    const job: Posted = typo;
    const token = await emailedToken(request, job.requestId, right);
    note(`PHONE emailed link found: ${token ? "yes" : "no"}`);
    if (!token) return;
    const { context } = await siteContext(browser);
    const phone = await context.newPage();
    await phone.goto(`/capture-upload/${token}`, { waitUntil: "networkidle" });
    const record = await untilListed(request, job.requestId);
    note(`PHONE open: listed=${record.access.listed} reason=${record.access.reason}`);
    await phone.waitForTimeout(1500);
    await words(phone, "phone job page via emailed link", 2500);
    await shot(phone, "32-phone-emailed-link");
    await context.close();
    await job.page.waitForTimeout(7000);
    await words(job.page, "laptop tab after the phone opened the link", 2000);
  });
  await safely("second job from the same browser", async () => {
    if (!typo) return;
    const job: Posted = typo;
    const page = await job.context.newPage();
    await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await words(page, "start form again, same browser", 1500);
    await shot(page, "33-start-again", { fullPage: false });
    const startNew = page.getByRole("button", { name: /Start a new job/ });
    if (await startNew.count()) { await startNew.click(); await page.waitForTimeout(1200); }
    note(`SECOND JOB email prefilled: "${masked(await page.locator("#start-email").inputValue().catch(() => "(no field)"))}"`);
    await page.close();
    const second = await post(browser, { n: 6, chooseSuggestion: true, label: "second", email: right, context: job.context,
      task: "Move each empty tote from the packing table back to the shelf." });
    await walkTaps(second.page, "34-second-taps", false);
    note(`SECOND JOB record before its own link: ${JSON.stringify((await jobRecord(request, second.requestId)).access)}`);
    await words(second.page, "second job posted state", 1200);
    await shot(second.page, "34-second-posted", { fullPage: false });
  });
  await safely("lost link: Email me a link (the sign-in page's one box)", async () => {
    const { context } = await siteContext(browser);
    const page = await context.newPage();
    await page.goto("/sign-in", { waitUntil: "networkidle" });
    await page.locator("#email").fill(right);
    await page.getByRole("button", { name: "Email me a link", exact: true }).click();
    await page.waitForTimeout(1500);
    note(`LOST LINK said: ${flat(await page.locator("form.auth-link-form").innerText().catch(() => ""), 300)}`);
    await shot(page, "35-lost-link-asked", { fullPage: false });
    const rows = await outboxTo(request, right);
    note(`LOST LINK outbox to that address: ${rows.map(row => `${row.kind}[${row.status}] "${row.subject}"`).join(" | ")}`);
    const list = [...rows].reverse().find(row => /your-jobs\//.test(row.body));
    const href = list?.body.match(/\/your-jobs\/([A-Za-z0-9_.-]+)/)?.[0];
    if (list) note(`YOUR JOBS EMAIL "${list.subject}" :: ${flat(masked(list.body.replace(/\/(your-jobs|capture-upload)\/[A-Za-z0-9_.-]+/g, "/$1/<token>")), 900)}`);
    if (!href) { await context.close(); return; }
    await page.goto(href, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    await words(page, "your jobs list", 2000);
    await shot(page, "36-your-jobs-list");
    await context.close();
  });
  await safely("change the description from Job settings", async () => {
    if (!mainJob) return;
    const page = mainJob.page;
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    const settings = page.getByRole("button", { name: "Job settings" }).or(page.getByRole("link", { name: "Job settings" }));
    await settings.first().click();
    await page.waitForTimeout(800);
    await words(page, "job settings", 1500);
    await shot(page, "37-job-settings", { fullPage: false });
    await page.getByText("Change my job description").first().click();
    await page.waitForTimeout(800);
    await shot(page, "38-change-description", { fullPage: false });
    const box = page.locator("textarea").first();
    const labels = await page.locator("main label, main summary").allInnerTexts().catch(() => []);
    note(`EDIT fields: textareas ${await page.locator("textarea").count()}, inputs ${await page.locator("main input:visible").count()}; labels ${JSON.stringify(labels.slice(0, 15))}`);
    await box.fill(`${TASK}\nThe cart is always in the same marked bay.`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.waitForTimeout(2000);
    await words(page, "after description saved", 1500);
    await shot(page, "39-description-saved", { fullPage: false });
    await dumpOutbox(request, "main-after-edit", mainJob.requestId);
  });
  await safely("add a video later", async () => {
    if (!typo) return;
    const job: Posted = typo;
    await job.page.goto(job.jobUrl, { waitUntil: "networkidle" });
    await job.page.waitForTimeout(1500);
    const card = job.page.getByTestId("add-video-card");
    await fold(job.page, "Add a video card", card);
    await card.getByRole("button", { name: "Add a video" }).click();
    await job.page.waitForTimeout(1200);
    await words(job.page, "add video step", 3000);
    await shot(job.page, "40-add-video-step");
    const agree = job.page.getByRole("button", { name: /Agree/ });
    note(`ADD VIDEO agree buttons: ${JSON.stringify(await agree.allInnerTexts())}`);
    if (await agree.count()) { await agree.first().click(); await job.page.waitForTimeout(800); await words(job.page, "add video upload step", 2000); await shot(job.page, "41-add-video-upload"); }
    const uploaded = job.page.waitForResponse(response => response.request().method() === "POST"
      && /\/api\/self-capture\/uploads\/[^/]+(?:\/parts\/complete)?$/.test(new URL(response.url()).pathname), { timeout: 60_000 });
    await job.page.locator('input[type="file"]').first().setInputFiles(VIDEO);
    note(`ADD VIDEO upload: ${(await uploaded).status()}`);
    await job.page.waitForTimeout(4000);
    await words(job.page, "after video upload", 3000);
    await shot(job.page, "42-video-received");
  });
  await safely("withdraw a job never listed", async () => {
    const leaving = await post(browser, { n: 7, chooseSuggestion: true, label: "withdraw", task: "Move each tote from the shelf to the packing table." });
    await walkTaps(leaving.page, "43-withdraw-taps", false);
    await leaving.page.getByRole("button", { name: "See my job" }).click();
    await leaving.page.waitForTimeout(1200);
    const settings = leaving.page.getByRole("button", { name: "Job settings" }).or(leaving.page.getByRole("link", { name: "Job settings" }));
    await settings.first().click(); await leaving.page.waitForTimeout(800);
    await leaving.page.getByText("Withdraw my job").first().click();
    await leaving.page.waitForTimeout(800);
    await words(leaving.page, "withdraw opened", 1500);
    await shot(leaving.page, "43-withdraw-open", { fullPage: false });
    await leaving.page.getByRole("button", { name: /withdraw/i }).last().click();
    await leaving.page.waitForTimeout(2000);
    await words(leaving.page, "after withdraw (never listed)", 1200);
    await shot(leaving.page, "44-withdrawn", { fullPage: false });
    await leaving.context.close();
  });
  await safely("main job emails, all", async () => {
    if (!mainJob) return;
    const rows = await outboxTo(request, mainJob.email);
    note(`MAIN SITE all emails (${rows.length}): ${rows.map(row => `${row.kind}[${row.status}] "${masked(row.subject)}"`).join(" | ")}`);
  });
  note(`ROUTES outside the harness: ${JSON.stringify([...new Set(missing)])}`);
});
