/**
 * The job matrix of the stress test of 2026-12-03: posting one row through the real start form, reading every surface a
 * company and the site read, and the invariants every row is held to (brief section 3i). Shared by `qa-matrix-*.spec.ts`;
 * nothing here is a test by itself.
 *
 * Same harness as the core journey (real handlers, Firebase emulators, scripted model passes, an outbox that never
 * reaches a mail provider). Synthetic data only: sites `site-mx-<row>-<run>@example.test`, companies at made-up
 * `<word>-robotics.example.test` domains, client addresses 10.33.x.y. Evidence for each row goes under
 * `test-results/qa-matrix/<row>/`.
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, PRICE_PATTERN, firestoreDoc, jobRecord, localOnly, outbox } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { JOB_DESCRIPTION_MAX_LENGTH, jobDescriptionTooLong } from "../../client/src/lib/jobDescriptionLimit";
import { companyCall, payloadOf, tokenOf, type Approved } from "./qa-g-lib";
import type { MatrixRow } from "./qa-matrix-data";

export const MATRIX_DIR = path.resolve(process.env.QA_MATRIX_DIR ?? "test-results/qa-matrix");
fs.mkdirSync(MATRIX_DIR, { recursive: true });
const AXE = path.join(MATRIX_DIR, "tools/package/axe.min.js");
/** One id per run, set by the config in the runner so a worker restarted after a failed row keeps it. */
export const RUN = process.env.QA_MATRIX_RUN || Date.now().toString(36).slice(-5);
/**
 * This worker's own number in the run, claimed once by creating a file no other worker has (`wx` fails when it exists).
 * Playwright starts a new worker after every failed row; a counter that started again at zero in each worker gave a
 * later worker the addresses an earlier one had used, and the intake's limit of 10 posts an address in 15 minutes
 * refused the matrix's own posts (stress run 2026-12-03).
 */
let workerSlot: number | null = null;
function slot(): number {
  if (workerSlot !== null) return workerSlot;
  const dir = path.join(MATRIX_DIR, "_summary", `ip-slots-${RUN}`);
  fs.mkdirSync(dir, { recursive: true });
  for (let k = 0; k < 250; k++) {
    try { fs.closeSync(fs.openSync(path.join(dir, String(k)), "wx")); workerSlot = k; return k; } catch { /* taken */ }
  }
  throw new Error("more than 250 workers in one matrix run");
}
const ipCounters = new Map<number, number>();
/**
 * A client address no other worker of this run uses: 10.<block + n / 250>.<worker>.<n % 250 + 1>, n counting this
 * worker's addresses in the block. Sites take block 33 (`nextIp`); each part's companies take their own.
 */
export function leasedIp(block: number): string {
  const n = ipCounters.get(block) ?? 0;
  ipCounters.set(block, n + 1);
  return `10.${block + Math.floor(n / 250)}.${slot()}.${(n % 250) + 1}`;
}
/** A fresh client address per simulated site, in the matrix's block (10.33.x.y and up). */
export const nextIp = () => leasedIp(33);
export const siteEmailFor = (row: string, n = 0) => `site-mx-${row.replace(/[^a-z0-9-]/gi, "").slice(0, 30)}-${RUN}${n ? `-${n}` : ""}@example.test`;

export function rowDir(row: string) {
  const dir = path.join(MATRIX_DIR, row);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
export function save(row: string, name: string, data: unknown) {
  fs.writeFileSync(path.join(rowDir(row), name), typeof data === "string" ? data : JSON.stringify(data, null, 2));
}

/* ------------------------------------------------------------------ findings */

export type Finding = { row: string; invariant: string; detail: string };
const FINDINGS_FILE = path.join(MATRIX_DIR, `findings-${RUN}.jsonl`);
/** A failing invariant: recorded for the report and failed softly, so the row's other checks still run. */
export function finding(row: string, invariant: string, ok: boolean, detail: unknown) {
  if (ok) return;
  const entry: Finding = { row, invariant, detail: typeof detail === "string" ? detail.slice(0, 1500) : JSON.stringify(detail).slice(0, 1500) };
  fs.appendFileSync(FINDINGS_FILE, `${JSON.stringify(entry)}\n`);
  expect.soft(ok, `${row} ${invariant}: ${entry.detail}`).toBe(true);
}

/* ------------------------------------------------------------------ words */

/** Words no page or email may say (CLAUDE.md, client/src/AGENTS.md, the guard tests). */
export const WORD_RULES: ReadonlyArray<[string, RegExp]> = [
  ["pilot", /\bpilots?\b/i],
  ["introduction", /\bintroduc(?:e|es|ed|ing|tion|tions)\b/i],
  ["price", PRICE_PATTERN],
  // A promise of a reply (brief 3i.3), or any guarantee but the disclaimer's own words, which `bannedWords` takes out first
  // as the words guard does (`client/tests/publicClaims.guard.test.ts`): "Blueprint does not check or guarantee it".
  ["promise", /\b(?:will|shall) (?:respond|reply|answer|contact you|get back|be in touch|hear)|you(?:'|’)ll hear|you will hear|\bguarantee(?:s|d)?\b/i],
];
/** The rules broken by these words, links and the site's own words left out (a site may write "pilot"). */
export function bannedWords(text: string, siteWords: readonly string[] = []): string[] {
  let words = text.replace(/https?:\/\/\S+/g, " ").replace(/\b(?:does|do)\s+not\s+(?:check\s+or\s+)?guarantee\b/gi, " ")
    .replace(/\bnever\s+guarantees?\b/gi, " ");
  for (const own of siteWords) if (own.trim()) words = words.split(own).join(" ");
  return WORD_RULES.filter(([, pattern]) => pattern.test(words)).map(([name]) => name);
}

/* ------------------------------------------------------------------ the browser */

export type Watch = { pageErrors: string[]; consoleErrors: string[]; failedRequests: string[]; serverErrors: string[]; missing: string[];
  aborted: string[] };
export function newWatch(): Watch { return { pageErrors: [], consoleErrors: [], failedRequests: [], serverErrors: [], missing: [], aborted: [] }; }
/** Errors a page must not have (invariant 8); the harness's own blocked outbound requests are recorded in `missing`. */
export function watchPage(page: Page, watch: Watch) {
  // WebKit (Safari's engine) names a read the page cancelled "Load request cancelled" where Chromium says ERR_ABORTED,
  // and also logs it as "Fetch API cannot load <url> due to access control checks.", which Playwright's WebKit reports as
  // a page error although the page's own code caught it (seen 2026-12-03: the start form's status read, cancelled by the
  // move to the job page; no unhandled rejection, nothing sent to /api/errors). Such a message counts as the cancelled
  // read only once that same request is seen cancelled; any other page error stays an error.
  const cancelled = new Set<string>();
  const heldMessages = new Map<string, string>();
  const unheld = (url: string) => {
    const message = heldMessages.get(url);
    if (message === undefined) return;
    heldMessages.delete(url);
    const at = watch.pageErrors.indexOf(message);
    if (at >= 0) watch.pageErrors.splice(at, 1);
  };
  page.on("pageerror", error => {
    const message = error.message.slice(0, 300);
    const fetchUrl = /Fetch API cannot load (\S+) due to access control checks\./.exec(error.stack ?? "")?.[1];
    if (fetchUrl && cancelled.has(fetchUrl)) return;
    watch.pageErrors.push(message);
    if (fetchUrl) heldMessages.set(fetchUrl, message);
  });
  // The harness aborts outbound requests (`localOnly`, recorded in `missing`); Chromium logs each as ERR_BLOCKED_BY_CLIENT.
  page.on("console", message => { if (message.type() === "error" && !/net::ERR_BLOCKED_BY_CLIENT/.test(message.text()))
    watch.consoleErrors.push(message.text().slice(0, 300)); });
  page.on("requestfailed", request => {
    const url = new URL(request.url());
    const error = request.failure()?.errorText ?? "";
    // ERR_ABORTED (WebKit: "Load request cancelled") is the page cancelling its own read (a poll replaced, a navigation):
    // counted apart, not a failure.
    if (url.origin !== ORIGIN) return;
    if (/ERR_ABORTED|^Load request cancelled$/.test(error)) {
      watch.aborted.push(`${request.method()} ${url.pathname.replace(/[A-Za-z0-9_-]{40,}(?:\.[A-Za-z0-9_-]+)?/g, "<token>")}`);
      cancelled.add(request.url());
      unheld(request.url());
    } else watch.failedRequests.push(`${request.method()} ${url.pathname} ${error}`);
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === ORIGIN && response.status() >= 500) watch.serverErrors.push(`${response.status()} ${response.request().method()} ${url.pathname}`);
  });
}

export async function siteContext(browser: Browser, viewport: "390" | "1280", watch: Watch, ip = nextIp()) {
  const size = viewport === "390" ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  context.setDefaultTimeout(30_000);
  await localOnly(context, watch.missing);
  return { context, ip };
}

/** Horizontal overflow, small primary tap targets, and (when the copy is there) axe's serious and critical findings. */
export async function screenAudit(page: Page, options: { axe?: boolean } = {}) {
  const overflow = await page.evaluate(() => {
    const width = window.innerWidth;
    const scroll = document.scrollingElement?.scrollWidth ?? 0;
    const offenders = scroll > width + 1 ? [...document.querySelectorAll<HTMLElement>("body *")].filter(element => {
      const box = element.getBoundingClientRect();
      return box.right > width + 1 && box.width > 0 && getComputedStyle(element).position !== "fixed";
    }).slice(0, 5).map(element => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 40)}`) : [];
    return { scroll, width, offenders };
  });
  const smallPrimary = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("button.ms-button, a.ms-button, button[type=submit], .primary, [data-primary]")]
    .filter(element => element.offsetParent).map(element => ({ text: (element.innerText || element.getAttribute("aria-label") || "").trim().slice(0, 40),
      h: Math.round(element.getBoundingClientRect().height), w: Math.round(element.getBoundingClientRect().width) }))
    .filter(box => box.h < 44 || box.w < 44));
  let axe: Array<{ id: string; impact: string | null; nodes: number }> | null = null;
  if (options.axe && fs.existsSync(AXE)) {
    await page.addScriptTag({ path: AXE }).catch(() => undefined);
    axe = await page.evaluate(async () => {
      const runner = (window as never as { axe?: { run: (context: Document, options: unknown) => Promise<{ violations: Array<{ id: string; impact: string | null; nodes: unknown[] }> }> } }).axe;
      if (!runner) return null;
      const result = await runner.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
      return result.violations.filter(item => item.impact === "serious" || item.impact === "critical").map(item => ({ id: item.id, impact: item.impact, nodes: item.nodes.length }));
    }).catch(() => null);
  }
  return { overflow, smallPrimary, axe };
}

/* ------------------------------------------------------------------ posting */

export type Posted = {
  row: MatrixRow; email: string; ip: string; context: BrowserContext; page: Page;
  requestId?: string; token?: string; refusedOnForm?: string | null;
  timings: { postAnsweredMs?: number; firstQuestionMs?: number; statusReadMs?: number;
    /** The page's status read: sent this long after the post answered; the server's wait; the body's transfer. */
    statusSentMs?: number; statusServerMs?: number; statusBodyMs?: number;
    /** From the post's answer: the job page's address committed, its status read answered (the first question's parts). */
    pageCommittedMs?: number; statusAnsweredMs?: number | null };
  /** The description answered every question: the step went straight on. */
  noQuestions?: boolean;
  /** Set when neither a question nor the end of the taps showed in 30 s: what the page showed meanwhile. */
  firstQuestionMissed?: { seen: string[]; url: string };
  /** What the page showed between its address and the first question (or the end of the taps), each state once. */
  firstQuestionStates?: string[];
  taps: { asked: string[]; counts: string[]; backwards: boolean };
};

/** Post one row through the start form at its width, as a site would: description, place picked, email, "Post my job". */
export async function postRow(browser: Browser, row: MatrixRow, watch: Watch, options: { email?: string } = {}): Promise<Posted> {
  const email = options.email ?? siteEmailFor(row.id);
  const { context, ip } = await siteContext(browser, row.viewport, watch);
  const page = await context.newPage();
  watchPage(page, watch);
  const posted: Posted = { row, email, ip, context, page, timings: {}, taps: { asked: [], counts: [], backwards: false } };
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1, name: "Start a job" })).toBeVisible();
  await page.locator("#start-task").fill(row.text);
  await pickSitePlace(page, row.place.label, { country: row.place.country ?? "US", city: row.place.city, state: row.place.state });
  await page.locator("#start-email").fill(email);
  const nonUs = Boolean(row.place.country && row.place.country !== "US");
  const button = page.getByRole("button", { name: nonUs ? "Save my job" : "Post my job", exact: true });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await page.screenshot({ path: path.join(rowDir(row.id), `form-${row.viewport}.png`), fullPage: true }).catch(() => undefined);
  if (row.expect === "refused-form") {
    let sent = 0;
    page.on("request", request => { if (request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request") sent++; });
    await button.click();
    await expect(page.getByText(jobDescriptionTooLong(row.text.trim().length), { exact: true })).toBeVisible();
    await page.waitForTimeout(600);
    posted.refusedOnForm = await page.locator("#start-task-error, .bare-field-error").first().innerText().catch(() => null);
    expect(sent, "a description over the limit sends nothing").toBe(0);
    expect(row.text.trim().length).toBeGreaterThan(JOB_DESCRIPTION_MAX_LENGTH);
    await page.screenshot({ path: path.join(rowDir(row.id), `refused-${row.viewport}.png`), fullPage: true }).catch(() => undefined);
    return posted;
  }
  const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request");
  const started = Date.now();
  await button.click();
  const response = await answered;
  posted.timings.postAnsweredMs = Date.now() - started;
  const body = await response.json().catch(() => ({})) as { captureUrl?: string; requestId?: string };
  expect(response.status(), JSON.stringify(body).slice(0, 400)).toBeLessThan(300);
  if (nonUs) {
    await expect(page.getByRole("heading", { name: "Your job is saved." })).toBeVisible({ timeout: 30_000 });
    posted.token = tokenOf(body.captureUrl) ?? undefined;
    posted.requestId = posted.token ? String(payloadOf(posted.token).requestId) : body.requestId;
    return posted;
  }
  // The question shows once the page is drawn and its status read: never the page's whole `load` (its images and fonts),
  // which the default of `waitForURL` waits for.
  // The status read's own timing too: when the page sent it (its start-up before it) and how long the server took.
  let statusTiming: { sentAt: number; waitingMs: number; receivingMs: number } | null = null;
  const statusAnswered = page.waitForResponse(answer => /^\/api\/site-task-brief\/[^/]+\/status$/.test(new URL(answer.url()).pathname),
    { timeout: 30_000 }).then(async answer => {
      await answer.finished().catch(() => undefined);
      const timing = answer.request().timing();
      statusTiming = { sentAt: timing.startTime, waitingMs: Math.round(timing.responseStart - timing.requestStart),
        receivingMs: Math.round(timing.responseEnd - timing.responseStart) };
      return Date.now();
    }).catch(() => null);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000, waitUntil: "commit" });
  posted.timings.pageCommittedMs = Date.now() - started - posted.timings.postAnsweredMs;
  posted.token = new URL(page.url()).pathname.split("/").pop()!;
  posted.requestId = String(payloadOf(posted.token).requestId);
  // The first real question (not "Choosing questions…"), or the end of the taps.
  const heading = page.locator("#dj-taps-question");
  const end = tapsEnd(page);
  let shownAt = 0;
  const seen: string[] = [];
  let lastState = "";
  for (let waited = 0; waited < 30_000; waited += 100) {
    if (await end.isVisible().catch(() => false)) { posted.noQuestions = true; shownAt = Date.now(); break; }
    // Read without waiting: `innerText` waits for its element (no action timeout is set), and a job with nothing to ask
    // never draws the question.
    const text = await heading.count() ? await heading.innerText({ timeout: 200 }).catch(() => "") : "";
    if (text && !/^Choosing questions/.test(text)) { shownAt = Date.now(); break; }
    // What the page showed meanwhile, each new state once (its h1 and the question line).
    const h1 = page.locator("h1").first();
    const state = `${await h1.count() ? await h1.innerText({ timeout: 200 }).catch(() => "-") : "-"} | ${text || "-"}`.slice(0, 160);
    if (state !== lastState) seen.push(`${Date.now() - started - posted.timings.postAnsweredMs} ms: ${state}`.slice(0, 200));
    lastState = state;
    await page.waitForTimeout(100);
  }
  posted.timings.firstQuestionMs = Date.now() - started - posted.timings.postAnsweredMs;
  posted.firstQuestionStates = seen;
  if (!shownAt) {
    // Neither a question nor the end in 30 s: keep what the page showed, to read the cause.
    posted.firstQuestionMissed = { seen, url: page.url().replace(/[A-Za-z0-9_-]{40,}[^?]*/, "<token>") };
    await page.screenshot({ path: path.join(rowDir(row.id), `first-question-missed-${row.viewport}.png`), fullPage: true }).catch(() => undefined);
  }
  const statusAt = await statusAnswered;
  posted.timings.statusAnsweredMs = statusAt === null ? null : statusAt - started - posted.timings.postAnsweredMs;
  const read = statusTiming as { sentAt: number; waitingMs: number; receivingMs: number } | null;
  if (read) Object.assign(posted.timings, { statusSentMs: Math.round(read.sentAt - started - posted.timings.postAnsweredMs),
    statusServerMs: read.waitingMs, statusBodyMs: read.receivingMs });
  return posted;
}

/** The taps are over: the posted state, or the job page itself when the description left nothing to ask. */
const tapsEnd = (page: Page) => page.locator(".dj-posted h1").or(page.getByRole("heading", { level: 1, name: "Your job" })).first();

/** Walk the quick questions as the row says; the "N of M" count must never go backwards (brief 3e). */
export async function walkTaps(posted: Posted) {
  const { page, row } = posted;
  const heading = page.locator("#dj-taps-question");
  const end = tapsEnd(page);
  let lastShown = 0;
  for (let step = 0; step < 14; step++) {
    await expect(heading.or(end).first()).toBeVisible({ timeout: 30_000 });
    if (await end.isVisible().catch(() => false)) break;
    // The heading can go between the look above and this read: "Choosing questions" on a job with nothing to ask gives
    // way to the job page (seen on WebKit, 2026-12-03). Gone, it is looked for again with the end, not waited for.
    const question = (await heading.innerText({ timeout: 1_000 }).catch(() => null))?.trim();
    if (question === undefined) continue;
    if (/^Choosing questions/.test(question)) { await page.waitForTimeout(300); continue; }
    const count = (await page.locator(".dj-taps-count").innerText().catch(() => "")).trim();
    posted.taps.counts.push(count);
    const shown = Number(/(\d+)\s+of\s+\d+/i.exec(count)?.[1] ?? 0);
    if (shown && shown < lastShown) posted.taps.backwards = true;
    lastShown = Math.max(lastShown, shown);
    if (!posted.taps.asked.includes(question)) posted.taps.asked.push(question);
    if (step === 0) await page.screenshot({ path: path.join(rowDir(row.id), `taps-${row.viewport}.png`), fullPage: true }).catch(() => undefined);
    if (row.taps === "skip") { await page.getByRole("button", { name: "Skip for now", exact: true }).click(); break; }
    const numeric = await page.locator(".dj-taps-number").count();
    if (numeric && row.taps === "all") {
      await page.locator(".dj-taps-number input[name=value]").fill("12");
      await page.locator(".dj-taps-number button[type=submit]").click();
    } else {
      const notSure = page.locator(".dj-chips").getByRole("button", { name: "Not sure", exact: true });
      if (row.taps === "not-sure" && await notSure.count()) await notSure.click();
      else if (numeric) await notSure.first().click();
      else await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click();
    }
    await expect(heading.filter({ hasText: question })).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
  }
  await expect(end).toBeVisible({ timeout: 30_000 });
}

/* ------------------------------------------------------------------ reading what each side sees */

/** The link in the job's receipt email: opening it proves the poster (`siteProof.ts`). */
export async function proveByEmailedLink(request: APIRequestContext, requestId: string) {
  await expect.poll(async () => (await outbox(request, requestId)).some(row => row.kind === "task_received"), { timeout: 30_000 }).toBe(true);
  const received = (await outbox(request, requestId)).find(row => row.kind === "task_received")!;
  const emailed = tokenOf(/https?:\/\/\S+\/capture-upload\/\S+/.exec(received.body)?.[0]);
  expect(emailed, "the receipt carries the job's link").toBeTruthy();
  expect((await request.get(`${ORIGIN}/api/site-task-brief/${emailed}/status`)).status()).toBe(200);
  await expect.poll(async () => (await firestoreDoc(request, `inboundRequests/${requestId}`))?.poster_email_proof ?? null, { timeout: 20_000 }).not.toBeNull();
  return emailed!;
}

export async function timedSiteStatus(request: APIRequestContext, token: string) {
  const started = Date.now();
  const response = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  return { ms: Date.now() - started, status: response.status(), body: await response.json().catch(() => null) as any };
}

/** Everything one approved company can read about one job: its card on Find jobs, its page, its PDF. */
export async function companySurfaces(request: APIRequestContext, company: Approved, requestId: string) {
  const startedList = Date.now();
  const list = await companyCall(request, company, "GET", "/api/site-worlds/tasks");
  const listMs = Date.now() - startedList;
  const card = (list.body?.items ?? []).find((item: { id?: string }) => item.id === requestId) ?? null;
  const page = await companyCall(request, company, "GET", `/api/site-worlds/jobs/${encodeURIComponent(requestId)}`);
  const pdf = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(requestId)}/summary.pdf`,
    { headers: { Authorization: `Bearer ${company.idToken}`, "X-Forwarded-For": company.ip } });
  const pdfBytes = pdf.ok() ? await pdf.body() : Buffer.alloc(0);
  return { listMs, listStatus: list.status, card, pageStatus: page.status, item: page.body?.item ?? null,
    pdfStatus: pdf.status(), pdfText: pdfText(pdfBytes) };
}

/** The text a simple, uncompressed PDF shows (`companyJobSummary.ts` writes plain text operators). */
export function pdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const parts: string[] = [];
  for (const match of raw.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g))
    parts.push(match[1].replace(/\\([()\\])/g, "$1").replace(/\\(\d{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8))));
  for (const match of raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) parts.push(Buffer.from(match[1], "hex").toString("latin1"));
  return parts.length ? parts.join("\n") : raw;
}

/** Every outbox row of this job (the emulator, every field the audit reads). */
export async function jobRows(request: APIRequestContext, requestId: string) {
  return (await outbox(request, requestId)).map(row => ({ ...row, to: String(row.to ?? "").toLowerCase() }));
}

/** The job's model lane holds and their settlements (`modelLaneReservations`): the money invariant. */
export async function laneHolds(request: APIRequestContext, requestId: string) {
  const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/inboundRequests/${requestId}/modelLaneReservations?pageSize=300`,
    { headers: { Authorization: "Bearer owner" } });
  const body = await response.json().catch(() => ({})) as { documents?: Array<{ name: string; fields: Record<string, any> }> };
  const number = (value: any) => Number(value?.doubleValue ?? value?.integerValue ?? NaN);
  return (body.documents ?? []).map(doc => {
    const admission = doc.fields.admission?.mapValue?.fields ?? {};
    const settlement = doc.fields.settlement?.mapValue?.fields ?? null;
    return { id: doc.name.split("/").pop()!, lane: doc.fields.lane?.stringValue ?? null, heldUsd: number(admission.maximum_cost_usd),
      settled: settlement ? settlement.status?.stringValue === "settled" : false, actualUsd: settlement ? number(settlement.actual_cost_usd) : null };
  });
}

/** The job's spend as its cap counts it: each settled call at its cost, else its full hold. */
export function spendOf(holds: Awaited<ReturnType<typeof laneHolds>>) {
  return holds.reduce((sum, hold) => sum + (hold.settled && Number.isFinite(hold.actualUsd) ? hold.actualUsd! : hold.heldUsd), 0);
}

export async function waitListed(request: APIRequestContext, requestId: string, listed = true, timeout = 30_000) {
  let last = (await jobRecord(request, requestId)).access;
  for (const until = Date.now() + timeout; Date.now() < until && last.listed !== listed;) {
    await new Promise(resolve => setTimeout(resolve, 250));
    last = (await jobRecord(request, requestId)).access;
  }
  return last;
}

/** Where a secret shows, on one surface: case-insensitive, whole text. */
export function leaks(surfaces: Record<string, string>, secrets: readonly string[]) {
  const found: Array<{ surface: string; secret: string }> = [];
  for (const [surface, text] of Object.entries(surfaces))
    for (const secret of secrets) if (secret && text.toLowerCase().includes(secret.toLowerCase())) found.push({ surface, secret });
  return found;
}
