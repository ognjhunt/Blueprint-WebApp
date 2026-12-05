/**
 * A person's pace for the stress lanes and the matrix (stress test 2026-12-04, part A), an option of the configs that load
 * this module, never a copy of a lane: `QA_PACE=person`.
 *
 * Why: the second-upload lane passed 167 of 167 on Chromium at the driver's speed because it chose its file in the 0.1 s
 * before the page replaced its upload step; at a person's pace the page was a dead end in every browser (S-32). A lane
 * run at a person's pace meets the page as a person does.
 *
 * With `QA_PACE=person`, every action a lane takes through Playwright's page, locator, frame, keyboard or mouse:
 *  - is not taken in the first second of a page (after a main-frame navigation);
 *  - is followed, before the lane's next step, by a wait until every `/api/...` request the page sent has answered
 *    (at most 20 s; a page still reading after that is noted), then 2 to 3 seconds more. A press's result is therefore
 *    checked after the pause: what the press promised must still be on the screen then;
 *  - types at about 8 characters a second where the lane fills a field (`fill`), up to `PERSON_TYPE_MAX` characters;
 *    a longer text is pasted, as a person pastes a long description.
 * Reads (`innerText`, `isVisible`, `expect`) are not slowed: they are the lane looking, not the person acting.
 *
 * Two further options for Chromium, set on every page a context opens (DevTools protocol, so Chromium only):
 *  - `QA_THROTTLE=fast3g`: DevTools' Fast 3G (562.5 ms latency, 180 KB/s down, 84.375 KB/s up) and a 4× slower CPU;
 *  - `QA_PHONE=390`: every context a lane makes is 390 x 844, touch, a mobile viewport, whatever size the lane asked for.
 *
 * `QA_PACE_LOG=<file>` appends one JSON line per page that never stopped reading (its url, the reads still open).
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

export const PERSON = process.env.QA_PACE === "person";
const THROTTLE = process.env.QA_THROTTLE === "fast3g";
const PHONE = process.env.QA_PHONE === "390";
/** How much longer a run at a person's pace may take than the driver's (test timeouts are multiplied by it). */
export const PACE_FACTOR = PERSON ? 5 : 1;
/** About 8 characters a second. */
export const PERSON_KEY_DELAY_MS = 125;
/** Longer than this is pasted (a person pastes a long description; 5,000 typed characters would take ten minutes). */
export const PERSON_TYPE_MAX = 320;
const SETTLE_MAX_MS = 20_000;
const FIRST_SECOND_MS = 1_000;

type AnyPage = {
  on(event: string, listener: (...args: any[]) => void): void;
  isClosed(): boolean;
  url(): string;
  mainFrame(): unknown;
  context(): { newCDPSession(page: unknown): Promise<{ send(method: string, params?: unknown): Promise<unknown> }> };
};
type Tracked = { inflight: Map<unknown, string>; lastNavigationAt: number };
const tracked = new WeakMap<object, Tracked>();

function sleep(ms: number) { return new Promise(resolve => setTimeout(resolve, ms)); }

/** Follow one page: the `/api/` reads it has open, and when its main frame last navigated. */
export function track(page: AnyPage): Tracked {
  const known = tracked.get(page as object);
  if (known) return known;
  const state: Tracked = { inflight: new Map(), lastNavigationAt: Date.now() };
  tracked.set(page as object, state);
  const isApi = (request: { url(): string }) => {
    try { return new URL(request.url()).pathname.startsWith("/api/"); } catch { return false; }
  };
  page.on("request", (request: { url(): string; method(): string }) => {
    if (isApi(request)) state.inflight.set(request, `${request.method()} ${new URL(request.url()).pathname}`);
  });
  const done = (request: unknown) => { state.inflight.delete(request); };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  page.on("framenavigated", (frame: unknown) => { if (frame === page.mainFrame()) state.lastNavigationAt = Date.now(); });
  return state;
}

/** Not in the first second of a page. */
async function notInFirstSecond(page: AnyPage) {
  const state = track(page);
  const wait = state.lastNavigationAt + FIRST_SECOND_MS - Date.now();
  if (wait > 0) await sleep(wait);
}

/** Until the page's own reads have landed, then 2 to 3 seconds more. */
export async function settle(page: AnyPage) {
  if (page.isClosed()) return;
  const state = track(page);
  const until = Date.now() + SETTLE_MAX_MS;
  let quietSince = 0;
  for (;;) {
    if (page.isClosed()) return;
    const now = Date.now();
    if (state.inflight.size === 0) {
      quietSince ||= now;
      if (now - quietSince >= 300 && now - state.lastNavigationAt >= FIRST_SECOND_MS) break;
    } else quietSince = 0;
    if (now > until) {
      if (process.env.QA_PACE_LOG) fs.appendFileSync(path.resolve(process.env.QA_PACE_LOG), `${JSON.stringify({ at: new Date().toISOString(),
        url: page.url().replace(/[A-Za-z0-9_-]{40,}[^?]*/, "<token>"), open: [...state.inflight.values()] })}\n`);
      break;
    }
    await sleep(100);
  }
  await sleep(2_000 + Math.floor(Math.random() * 1_000));
}

let installed = false;
/** Wrap Playwright's client actions once per worker (the configs import this module; nothing happens without an option). */
export function installPersonPace() {
  if (installed || !(PERSON || THROTTLE || PHONE)) return;
  installed = true;
  const require = createRequire(import.meta.url);
  const client = path.join(path.dirname(require.resolve("playwright-core/package.json")), "lib/client");
  const { Frame } = require(path.join(client, "frame.js"));
  const { Page } = require(path.join(client, "page.js"));
  const { Keyboard, Mouse, Touchscreen } = require(path.join(client, "input.js"));
  const { BrowserContext } = require(path.join(client, "browserContext.js"));
  const { Browser } = require(path.join(client, "browser.js"));

  if (PHONE) {
    const newContext = Browser.prototype.newContext;
    Browser.prototype.newContext = function phoneContext(this: unknown, options: Record<string, unknown> = {}) {
      return newContext.call(this, { ...options, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    };
  }
  if (THROTTLE || PERSON) {
    const newPage = BrowserContext.prototype.newPage;
    BrowserContext.prototype.newPage = async function pacedPage(this: unknown, ...args: unknown[]) {
      const page = await newPage.apply(this, args);
      track(page);
      if (THROTTLE) {
        const session = await page.context().newCDPSession(page);
        await session.send("Network.enable");
        await session.send("Network.emulateNetworkConditions", { offline: false, latency: 562.5,
          downloadThroughput: (180 * 1024), uploadThroughput: (84.375 * 1024) });
        await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      }
      return page;
    };
  }
  if (!PERSON) return;

  // Every lane sets its own timeout (`test.describe.configure`, `test.setTimeout`); each goes through the worker's
  // TimeoutManager, so a person's pace lengthens them all by one factor without touching a lane.
  const playwright = path.dirname(require.resolve("playwright/package.json"));
  const managerFile = path.join(playwright, "lib/worker/timeoutManager.js");
  if (fs.existsSync(managerFile)) {
    const { TimeoutManager } = require(managerFile);
    const setTimeoutOf = TimeoutManager.prototype.setTimeout;
    TimeoutManager.prototype.setTimeout = function pacedTimeout(this: unknown, timeout: number) {
      return setTimeoutOf.call(this, timeout ? timeout * PACE_FACTOR : timeout);
    };
  }

  const pageOfFrame = (frame: { page(): AnyPage | null }) => frame.page();
  /** An action as a person takes it: not in a page's first second; then the page's reads, then 2 to 3 seconds. */
  const paced = (owner: any, name: string, pageOf: (self: any) => AnyPage | null) => {
    const original = owner.prototype[name];
    owner.prototype[name] = async function pacedAction(this: any, ...args: unknown[]) {
      const page = pageOf(this);
      if (page && !page.isClosed()) await notInFirstSecond(page);
      const result = await original.apply(this, args);
      if (page) await settle(page);
      return result;
    };
    return original;
  };
  for (const name of ["click", "dblclick", "tap", "press", "check", "uncheck", "setChecked", "selectOption", "setInputFiles", "type"])
    paced(Frame, name, pageOfFrame);
  for (const name of ["goto"]) paced(Frame, name, pageOfFrame);
  for (const name of ["reload", "goBack", "goForward"]) paced(Page, name, self => self);
  const keyboardType = paced(Keyboard, "type", self => self._page);
  paced(Keyboard, "press", self => self._page);
  paced(Mouse, "click", self => self._page);
  paced(Mouse, "dblclick", self => self._page);
  paced(Touchscreen, "tap", self => self._page);

  // `fill` types as a person does (about 8 characters a second); an empty value, or one longer than PERSON_TYPE_MAX, is
  // filled (cleared, or pasted). A field that cannot be typed into (a date, a hidden input) is filled.
  const fill = Frame.prototype.fill;
  const focus = Frame.prototype.focus;
  Frame.prototype.fill = async function pacedFill(this: any, selector: string, value: string, options: Record<string, unknown> = {}) {
    const page = pageOfFrame(this);
    if (page && !page.isClosed()) await notInFirstSecond(page);
    const text = String(value ?? "");
    let typed = false;
    if (page && text && text.length <= PERSON_TYPE_MAX) {
      try {
        await fill.call(this, selector, "", options);
        await focus.call(this, selector, options);
        // In pieces, so no one call runs past an action timeout; the keyboard types into the focused field.
        for (let at = 0; at < text.length; at += 24)
          await keyboardType.call((page as any).keyboard, text.slice(at, at + 24), { delay: PERSON_KEY_DELAY_MS });
        typed = true;
      } catch { typed = false; }
    }
    if (!typed) await fill.call(this, selector, value, options);
    if (page) await settle(page);
  };
  console.log(`[person pace] on: ${PERSON_KEY_DELAY_MS} ms a key, 2-3 s after each press${THROTTLE ? ", Fast 3G and 4x CPU" : ""}${PHONE ? ", 390 px" : ""}`);
}

installPersonPace();
