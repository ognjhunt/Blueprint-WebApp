/**
 * Lane D of the pre-outreach test of 2026-12-07 (the deployment company's whole walk, as outreach brings it): helpers.
 * Real handlers on the Firebase emulators, the scripted video model, an outbox that never reaches a mail provider. Nothing
 * here contacts anyone: companies are made-up `*.example.test` names, sites are `site-kd-*@example.test`.
 *
 * `step` records an error and the walk goes on (a failed press is a finding, not a stop); `note` records what a screen said;
 * `shoot` screenshots at 1280 and 390 and measures both. Evidence goes to QA_K_EVIDENCE (default qa-2026-12-07/d).
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, csrf, jobOf, jobRecord, localOnly, outbox } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";

export const EVID = process.env.QA_K_EVIDENCE || "/home/user/Blueprint-WebApp/qa-2026-12-07/d";
export const SCREENS = path.join(EVID, "screens");
export const LOGS = path.join(EVID, "logs");
export const OUTBOX = path.join(EVID, "outbox");
for (const dir of [SCREENS, LOGS, OUTBOX]) fs.mkdirSync(dir, { recursive: true });

export const missing: string[] = [];
export const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
export const mainText = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();

export function log(name: string, entry: unknown) {
  fs.appendFileSync(path.join(LOGS, `${name}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...(entry as object) })}\n`);
}
/** What the company saw or was told at a step. */
export const note = (key: string, value: unknown) => log("notes", { key, value });

export const timings: Array<{ step: string; ms: number; ok: boolean }> = [];
export async function step<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  const started = Date.now();
  try {
    const value = await fn();
    timings.push({ step: name, ms: Date.now() - started, ok: true });
    log("steps", { step: name, ok: true, ms: Date.now() - started });
    return value;
  } catch (error) {
    const message = String((error as Error)?.message ?? error).slice(0, 1500);
    timings.push({ step: name, ms: Date.now() - started, ok: false });
    log("steps", { step: name, ok: false, ms: Date.now() - started, error: message });
    return null;
  }
}

/** What a screen holds, measured in the browser. */
export async function metrics(page: Page) {
  return page.evaluate(() => {
    const shown = (el: Element) => {
      const box = el.getBoundingClientRect(); const style = getComputedStyle(el);
      return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const describe = (el: Element) => ((el as HTMLElement).innerText || el.getAttribute("aria-label") || (el as HTMLInputElement).name || "")
      .replace(/\s+/g, " ").trim().slice(0, 60);
    const interactive = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab]")].filter(shown);
    const small = interactive.filter(el => {
      const box = el.getBoundingClientRect();
      if (box.width >= 24 && box.height >= 24) return false;
      if (el.tagName === "A" && getComputedStyle(el).display === "inline") return false;
      if (el.tagName === "INPUT" && ["checkbox", "radio"].includes((el as HTMLInputElement).type) && el.closest("label")) return false;
      return true;
    }).map(el => `${el.tagName.toLowerCase()} "${describe(el)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
    // Anything wider than the screen (the sideways scroll's cause).
    const wide = [...document.querySelectorAll("body *")].filter(el => shown(el) && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1
      && !el.closest("[role=tablist], pre, .sr-only")).slice(0, 5).map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
    return { url: location.pathname + location.search + location.hash,
      h1: [...document.querySelectorAll("h1")].filter(shown).map(h => (h as HTMLElement).innerText.trim()),
      h2: [...document.querySelectorAll("h2")].filter(shown).map(h => (h as HTMLElement).innerText.trim()).slice(0, 14),
      sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, scrollWidth: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight, smallTargetCount: small.length, smallTargets: small.slice(0, 8), wide,
      words: (document.body.innerText || "").split(/\s+/).filter(Boolean).length };
  });
}

/** Screenshots at 1280 x 900 and 390 x 844 (full page), named `<name>-<width>.png`, and each width's measures. */
export async function shoot(page: Page, name: string, options: { settle?: number; fullPage?: boolean } = {}) {
  const original = page.viewportSize();
  const result: Record<number, Awaited<ReturnType<typeof metrics>> | { error: string }> = {};
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(options.settle ?? 500);
    await page.screenshot({ path: path.join(SCREENS, `${name}-${width}.png`), fullPage: options.fullPage ?? true })
      .catch(error => log("shots", { name, width, error: String(error) }));
    result[width] = await metrics(page).catch(error => ({ error: String(error) }));
    log("screens", { name, width, ...result[width] });
  }
  if (original) await page.setViewportSize(original);
  return result;
}

/** A browser of its own, from its own client address, Firestore pointed at the emulator; thumbnails from YouTube's image host
 * (blocked in the harness) are answered with a plain picture so the layout is exercised. */
export async function freshContext(browser: Browser, ip: string, viewport = { width: 1280, height: 900 }): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  context.setDefaultNavigationTimeout(30_000); context.setDefaultTimeout(30_000);
  await localOnly(context, missing);
  const grey = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  await context.route(/^https:\/\/i\.ytimg\.com\//, route => route.fulfill({ status: 200, contentType: "image/png", body: grey }));
  await context.addInitScript(firestore => {
    Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } });
  }, FIRESTORE_EMULATOR);
  return context;
}

export type KCompany = { key: string; kind: string; email: string; name: string; website: string; contact: string; password: string; ip: string;
  token?: string; recordId?: string };
let count = 0;
/** A made-up company at its own made-up domain, from its own client address. */
export function kCompany(key: string, kind: string, stamp: string): KCompany {
  count += 1;
  const domain = `${key}-${letters(stamp).slice(-5)}.example.test`;
  const cap = key[0].toUpperCase() + key.slice(1);
  return { key, kind, email: `ops@${domain}`, name: `${cap} Robotics ${letters(stamp).slice(-4)}`, website: `https://${domain}`,
    contact: `Robin ${cap}field`, password: "qa-k-company-pass", ip: `10.44.${count}.${(Number(stamp.slice(-2)) % 200) + 20}` };
}

export type KSite = { n: number; email: string; place: string; task: string; ip: string; context: BrowserContext; page: Page; jobUrl: string;
  token: string; requestId: string; taps: string[] };

/**
 * A site posts from /post: the box's words, optional detail answers (the four fields under "Tell companies more", found by
 * their order), the place and email; then answers "A few taps" (every question, its first choice) or leaves them.
 */
export async function postJob(browser: Browser, input: { n: number; stamp: string; task: string; details?: string[]; city?: string; st?: string;
  answer?: boolean; viewport?: { width: number; height: number } }): Promise<KSite> {
  const ip = `10.45.${10 + input.n}.${(Number(input.stamp.slice(-2)) % 200) + 20}`;
  const email = `site-kd-${input.n}-${input.stamp}@example.test`;
  const city = input.city ?? "Austin", st = input.st ?? "TX";
  const context = await freshContext(browser, ip, input.viewport);
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
    route => route.fulfill({ json: { suggestions: [{ label: `${city}, ${st}, USA`, placeId: `synthetic-kd-${input.n}` }] } }));
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete/country",
    route => route.fulfill({ json: { countryCode: "US", city, state: st } }));
  const page = await context.newPage();
  await page.goto("/post", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.task);
  await page.waitForTimeout(1200);
  const kindSelect = page.locator("#start-details-kind-select");
  log("post-kind", { n: input.n, kind: await kindSelect.inputValue().catch(() => null),
    labels: await page.locator(".dj-details label.bare-label").allInnerTexts().catch(() => []) });
  const fields = page.locator(".dj-details textarea");
  await expect(fields.first()).toBeVisible({ timeout: 10_000 });
  for (let index = 0; index < (input.details?.length ?? 0); index++) await fields.nth(index).fill(input.details![index]);
  await page.locator("#start-location").pressSequentially(city, { delay: 20 });
  await page.getByRole("option").first().waitFor({ timeout: 8_000 });
  await page.getByRole("option").first().click();
  await page.locator("#start-email").fill(email);
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  expect((await answered).status()).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const heading = page.locator(".dj-taps h1, .dj-posted h1").first();
  await heading.waitFor({ timeout: 30_000 });
  const taps: string[] = [];
  for (let guard = 0; guard < 30; guard++) {
    const question = (await heading.innerText().catch(() => "")).trim();
    if (!question || /^Your job is (saved|posted)/.test(question)) break;
    if (question.startsWith("Choosing questions")) { await expect(heading).not.toHaveText(question, { timeout: 15_000 }).catch(() => undefined); continue; }
    taps.push(question);
    if (!input.answer) {
      const skip = page.getByRole("button", { name: "Skip for now", exact: true });
      if (await skip.isVisible().catch(() => false)) { await skip.click(); await page.waitForTimeout(400); continue; }
      break;
    } else if (await page.getByRole("spinbutton").count()) {
      await page.getByRole("spinbutton").fill(/hour/i.test(question) ? "16" : /weigh|heav|kg|lb/i.test(question) ? "14" : "12");
      await page.getByRole("button", { name: "Save", exact: true }).click();
    } else if (await page.locator(".dj-chips button:not(.dj-chip-quiet)").count()) {
      await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click();
    } else break;
    await expect(heading).not.toHaveText(question, { timeout: 15_000 }).catch(() => undefined);
  }
  await page.getByRole("button", { name: "See my job", exact: true }).click({ timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
  return { n: input.n, email, place: `${city}, ${st}`, task: input.task, ip, context, page, jobUrl, taps, ...jobOf(jobUrl) };
}

/** The owner link we emailed for the job: the site opens it in its own browser (proves the poster; the job is then listed and sent). */
export async function proveByEmail(request: APIRequestContext, site: KSite) {
  await expect.poll(async () => (await outbox(request, site.requestId)).some(row => /\/capture-upload\//.test(row.body ?? "")
    && !row.kind.startsWith("robot_team")), { timeout: 30_000 }).toBe(true);
  const row = (await outbox(request, site.requestId)).find(item => /\/capture-upload\//.test(item.body ?? "") && !item.kind.startsWith("robot_team"))!;
  const token = /\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(row.body)![1];
  await site.page.goto(`${ORIGIN}/capture-upload/${token}`);
  await expect.poll(async () => (await jobRecord(request, site.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  return token;
}

export const urlIn = (body: string, pattern: RegExp) => body.split(/\s+/).find(part => pattern.test(part)) ?? null;

export function saveJson(name: string, value: unknown) {
  fs.writeFileSync(path.join(OUTBOX, `${name}.json`), JSON.stringify(value, null, 2));
}
export { ORIGIN, csrf };
export type { APIRequestContext };

/** Open a page and wait for the network to be quiet; a page that never goes quiet is logged (a finding candidate), not waited for. */
export async function go(page: Page, url: string) {
  const started = Date.now();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const quiet = await page.waitForLoadState("networkidle", { timeout: 15_000 }).then(() => true).catch(() => false);
  if (!quiet) log("slow", { url: url.replace(/[A-Za-z0-9_-]{40,}/g, "<token>"), note: "network not idle in 15 s" });
  return Date.now() - started;
}
