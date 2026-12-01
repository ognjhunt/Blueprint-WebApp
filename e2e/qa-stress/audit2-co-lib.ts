/**
 * Friction audit round 2 of 2026-11-30, the company side (auditor `co`, ids C2-): helpers for walking a deployment company's journey on the
 * core-journey harness and recording what each screen asks and shows. Evidence goes to the audit's own folder; nothing
 * here asserts product behaviour (the audit measures, it does not test).
 *
 * Synthetic data only: sites `site-co-<n>@example.test`, companies at made-up `<word>-robotics-<stamp>.example.test`
 * domains, client addresses 10.22.x.y.
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, csrf, jobOf, jobRecord, localOnly, outbox } from "../helpers/journey";

export const EVID = process.env.QA_AUDIT2_EVIDENCE || "/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/co";
export const SCREENS = path.join(EVID, "screens");
export const LOGS = path.join(EVID, "logs");
export const OUTBOX = path.join(EVID, "outbox");
for (const dir of [SCREENS, LOGS, OUTBOX]) fs.mkdirSync(dir, { recursive: true });

export const missing: string[] = [];
export const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);

export function log(name: string, entry: unknown) {
  fs.appendFileSync(path.join(LOGS, `${name}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...(entry as object) })}\n`);
}

/** One step of the walk: an error is recorded and the walk goes on (a failed press is a finding, not a stop). */
export async function step<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  const started = Date.now();
  try {
    const value = await fn();
    log("steps", { step: name, ok: true, ms: Date.now() - started });
    return value;
  } catch (error) {
    log("steps", { step: name, ok: false, ms: Date.now() - started, error: String((error as Error)?.message ?? error).slice(0, 1500) });
    return null;
  }
}

/** What a screen holds, measured in the browser: headings, the presses on it and where they sit, inputs, small targets. */
export async function metrics(page: Page) {
  return page.evaluate(() => {
    const shown = (el: Element) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const describe = (el: Element) => ((el as HTMLElement).innerText || el.getAttribute("aria-label") || (el as HTMLInputElement).name
      || (el as HTMLInputElement).placeholder || "").replace(/\s+/g, " ").trim().slice(0, 60);
    const interactive = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]")]
      .filter(shown);
    // WCAG 2.5.8 (24 by 24), leaving out inline links in a sentence and boxes inside their own label.
    const small = interactive.filter(el => {
      const box = el.getBoundingClientRect();
      if (box.width >= 24 && box.height >= 24) return false;
      if (el.tagName === "A" && getComputedStyle(el).display === "inline") return false;
      if (el.tagName === "INPUT" && ["checkbox", "radio"].includes((el as HTMLInputElement).type) && el.closest("label")) return false;
      return true;
    }).map(el => `${el.tagName.toLowerCase()} "${describe(el)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
    const presses = [...document.querySelectorAll("button, a.ms-button, a.auth-primary, a.bare-button, .ws-primary, a[class*=button]")]
      .filter(shown).map(el => ({ text: describe(el), top: Math.round(el.getBoundingClientRect().top + window.scrollY) }));
    const fields = [...document.querySelectorAll("input:not([type=hidden]), select, textarea")].filter(shown);
    return {
      url: location.pathname + location.search + location.hash, title: document.title,
      h1: [...document.querySelectorAll("h1")].filter(shown).map(h => (h as HTMLElement).innerText.trim()),
      h2: [...document.querySelectorAll("h2")].filter(shown).map(h => (h as HTMLElement).innerText.trim()).slice(0, 20),
      sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      scrollWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
      presses: presses.slice(0, 25), fields: fields.length,
      requiredFields: fields.filter(el => (el as HTMLInputElement).required).length,
      smallTargets: small.slice(0, 12), smallTargetCount: small.length,
      words: (document.body.innerText || "").split(/\s+/).filter(Boolean).length,
      headerLinks: [...document.querySelectorAll("header a, nav a")].filter(shown).map(a => `${describe(a)} -> ${a.getAttribute("href")}`).slice(0, 20),
    };
  });
}

/** Screenshots at 390 x 844 and 1280 x 900 (full page), named `<step>-<width>.png`, and the measures of each. */
export async function shoot(page: Page, name: string, options: { settle?: number } = {}) {
  const original = page.viewportSize();
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(options.settle ?? 600);
    await page.screenshot({ path: path.join(SCREENS, `${name}-${width}.png`), fullPage: true }).catch(error => log("shots", { name, width, error: String(error) }));
    const measured = await metrics(page).catch(error => ({ error: String(error) }));
    log("screens", { name, width, ...measured });
  }
  if (original) await page.setViewportSize(original);
}

export const mainText = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ").trim();

/** A browser of its own, from its own client address, its Firestore pointed at the emulator. */
export async function freshContext(browser: Browser, ip: string, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  await context.addInitScript(firestore => {
    Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } });
  }, FIRESTORE_EMULATOR);
  return context;
}

export type Site = { n: number; email: string; place: string; task: string; ip: string; context: BrowserContext; page: Page;
  jobUrl: string; token: string; requestId: string };

/** A site posts from the start form (sentence, place, email; optional success words), skips the taps, opens its job. */
export async function postDescribed(browser: Browser, input: { n: number; stamp: string; task: string; place?: string;
  photon?: { city: string; state: string }; success?: string; taps?: number }): Promise<Site> {
  const ip = `10.22.${10 + input.n}.${(Number(input.stamp.slice(-2)) % 200) + 20}`;
  const email = `site-co-${input.n}-${input.stamp}@example.test`;
  const context = await freshContext(browser, ip);
  if (input.photon) {
    const photon = input.photon;
    await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
      route => route.fulfill({ status: 503, json: { code: "not_configured" } }));
    await context.route(/^https:\/\/photon\.komoot\.io\//, route => route.fulfill({ json: { features: [{ properties: {
      name: photon.city, type: "city", state: photon.state, country: "United States", countrycode: "us" } }] } }));
  }
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.task);
  const place = input.photon ? `${input.photon.city}, ${input.photon.state}, United States` : input.place ?? "Austin, TX";
  if (input.photon) {
    await page.locator("#start-location").fill(input.photon.city.slice(0, -1));
    await page.getByRole("option", { name: new RegExp(`^${input.photon.city}`) }).first().click();
  } else {
    await page.locator("#start-location").fill(place);
    await page.locator("#start-region").selectOption("us");
  }
  await page.locator("#start-email").fill(email);
  if (input.success) {
    await page.locator("details.dj-more > summary").click();
    await page.locator("#start-success").fill(input.success);
  }
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  expect((await answered).status()).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  await expect(page.locator(".dj-taps, .dj-posted").first()).toBeVisible({ timeout: 30_000 });
  for (let tap = 0; tap < (input.taps ?? 0); tap++) {
    const group = page.locator(".dj-chips");
    if (!await group.isVisible().catch(() => false)) break;
    const saved = page.waitForResponse(response => new URL(response.url()).pathname.startsWith("/api/job-facts/"));
    await group.getByRole("button").first().click();
    await saved;
    await page.waitForTimeout(250);
  }
  const skip = page.getByRole("button", { name: "Skip for now", exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole("button", { name: "See my job", exact: true }).click({ timeout: 30_000 }).catch(() => undefined);
  return { n: input.n, email, place, task: input.task, ip, context, page, jobUrl, ...jobOf(jobUrl) };
}

/** The owner link we emailed for the job: the site opens it in its own browser (proves the poster; marks the browser). */
export async function proveByEmail(request: APIRequestContext, site: Site) {
  await expect.poll(async () => (await outbox(request, site.requestId)).some(row => /\/capture-upload\//.test(row.body ?? "")
    && !row.kind.startsWith("robot_team")), { timeout: 30_000 }).toBe(true);
  const row = (await outbox(request, site.requestId)).find(item => /\/capture-upload\//.test(item.body ?? "") && !item.kind.startsWith("robot_team"))!;
  const token = /\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(row.body)![1];
  const opened = site.context.waitForEvent("response", { predicate: response => response.url().includes(`/api/site-task-brief/${encodeURIComponent(token)}/status`), timeout: 30_000 }).catch(() => null);
  await site.page.goto(`${ORIGIN}/capture-upload/${token}`);
  await opened;
  await expect.poll(async () => (await jobRecord(request, site.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  return token;
}

/** The site's job status, as its page reads it (through the job's own link). */
export async function siteStatus(site: Site, token = site.token) {
  const response = await site.context.request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  return (await response.json().catch(() => ({}))) as Record<string, any>;
}

/** "Request this deployment" / "Accept this offer", as the site's offer card presses it. */
export async function sitePress(site: Site, offerRef: string) {
  const shown = (await siteStatus(site)).companyStatus?.pilotOffers;
  const revision = shown?.offers?.find((offer: { offerRef: string }) => offer.offerRef === offerRef)?.revision;
  const response = await site.context.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/pilot-requests`, {
    headers: await csrf(site.context.request), data: { offerRef, statementVersion: shown?.introductionStatementVersion, ...(revision ? { offerRevision: revision } : {}) } });
  return { status: response.status(), body: await response.json().catch(() => null) };
}

/** Every outbox row to one address, written to the evidence folder. */
export function saveRows(name: string, rows: unknown) {
  fs.writeFileSync(path.join(OUTBOX, `${name}.json`), JSON.stringify(rows, null, 2));
}

/**
 * Round 2: a site posts from the start form as production shows it (a picked place suggestion), then answers the quick
 * questions the job brief chose (`answer`: every question, its first choice), or skips them. Returns the site's handle.
 */
export async function postAdaptive(browser: Browser, input: { n: number; stamp: string; task: string; city: string; st: string;
  answer: boolean }): Promise<Site & { taps: string[] }> {
  const ip = `10.22.${10 + input.n}.${(Number(input.stamp.slice(-2)) % 200) + 20}`;
  const email = `site-co2-${input.n}-${input.stamp}@example.test`;
  const context = await freshContext(browser, ip, { width: 390, height: 844 });
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
    route => route.fulfill({ json: { suggestions: [{ label: `${input.city}, ${input.st}, USA`, placeId: `synthetic-${input.n}` }] } }));
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete/country",
    route => route.fulfill({ json: { countryCode: "US", city: input.city, state: input.st } }));
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.task);
  await page.locator("#start-location").pressSequentially(input.city, { delay: 20 });
  await page.getByRole("option").first().waitFor({ timeout: 8_000 });
  await page.getByRole("option").first().click();
  await page.locator("#start-email").fill(email);
  if (await page.locator("#start-region").count()) await page.locator("#start-region").selectOption("us").catch(() => undefined);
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
      const quiet = page.locator(".dj-chips button.dj-chip-quiet").first();
      if (await quiet.isVisible().catch(() => false)) { await quiet.click(); } else break;
    } else if (await page.getByRole("spinbutton").count()) {
      await page.getByRole("spinbutton").fill(/hour/i.test(question) ? "16" : /weigh|heav|kg|lb/i.test(question) ? "14" : "12");
      await page.getByRole("button", { name: "Save", exact: true }).click();
    } else {
      await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click();
    }
    await expect(heading).not.toHaveText(question, { timeout: 15_000 }).catch(() => undefined);
  }
  await page.getByRole("button", { name: "See my job", exact: true }).click({ timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(1_000);
  return { n: input.n, email, place: `${input.city}, ${input.st}`, task: input.task, ip, context, page, jobUrl, ...jobOf(jobUrl), taps };
}

/** Where things sit on a company's job page at the current width: the presses a company needs, and the fold. */
export async function jobPageLayout(page: Page) {
  return page.evaluate(() => {
    const top = (selector: string) => { const el = document.querySelector(selector); return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null; };
    const byText = (tag: string, text: RegExp) => { const el = [...document.querySelectorAll(tag)].find(node => text.test((node as HTMLElement).innerText));
      return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null; };
    const description = document.querySelector(".company-job-description") as HTMLElement | null;
    return {
      width: innerWidth, height: document.documentElement.scrollHeight,
      h1: (document.querySelector("h1") as HTMLElement | null)?.innerText ?? null,
      validated: (document.querySelector(".job-validated") as HTMLElement | null)?.innerText.replace(/\s+/g, " ") ?? null,
      descriptionShown: description ? description.clientHeight : null, descriptionWhole: description ? description.scrollHeight : null,
      showWhole: byText("button", /^Show the whole description/), applyOrRespond: byText("a", /^(Apply or respond|Your response)/),
      responseForm: top("form[aria-label='Your response']"), sendButton: byText("button", /^Send$/),
      visit: top(".company-job-visit"), notStated: (document.querySelector(".company-fit-skipped") as HTMLElement | null)?.innerText ?? null,
      glance: (document.querySelector(".company-fit") as HTMLElement | null)?.innerText.replace(/\s+/g, " ").slice(0, 600) ?? null,
      confirm: byText("button", /^Confirm$/), sendOffer: byText("button", /^Send my offer$/),
      askVideo: byText("button", /^Ask for a video$/),
    };
  });
}
