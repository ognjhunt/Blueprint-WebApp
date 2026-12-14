/**
 * One measured pass of the core flow (a site posts and sets up its job; a deployment company applies, is approved, sets up
 * its profile and offer and applies to the job; the site accepts) against a running answer-journey harness
 * (`scripts/qa/answer-journey-local-app.mjs`). Playwright as a library, not the test runner. Every step is timed against an
 * explicit ready condition, detected in the page on every animation frame (not Playwright's 0-500 ms retry ladder), and
 * records navigation, interaction, CPU, stutter, memory and API figures. Writes one JSON file.
 *
 *   npx tsx scripts/perf/core-flow.ts --base http://127.0.0.1:4183 --profile desktop --out output/perf/results/x/desktop/iter-1.json
 *     [--coverage] [--cpuprofile S3.type-description] [--waterfall] [--shifts] [--shots <dir>] [--headed]
 *     [--ignore-https-errors [--trust-spki <base64 SHA-256 of the certificate's public key>]]
 *
 * Over HTTP/2 (`run-core-flow.mjs --h2`): `--base https://127.0.0.1:4443` is the local TLS front (`h2-front.mjs`), and
 * `--ignore-https-errors` makes every browser context accept its self-signed certificate. `--trust-spki` also names that
 * certificate's key to Chromium (`--ignore-certificate-errors-spki-list`), so that it counts as valid rather than as an
 * ignored error: Chromium does not keep responses with certificate errors in its HTTP cache, which the warm steps rely on
 * (a warm step's `network.fromCache` shows whether it did). The harness's own Node-side requests to the front need
 * NODE_TLS_REJECT_UNAUTHORIZED=0, which the runner sets for this mode only. The runner also starts the app with the front's
 * origin as its public one (QA_PUBLIC_ORIGIN, the app's APP_URL), so the links it makes are on `--base`: S5 follows the job
 * page link the post form opens only on its own origin, and the emailed links read from the outbox are on the front too.
 * Without these flags nothing here changes.
 *
 * Normally run by `scripts/perf/run-core-flow.mjs`, which owns the app process, clears the emulators and restarts the app
 * before each pass, so every pass starts from the same empty database and a cold server.
 *
 * No Playwright request interception is active (2026-12-12): `context.route` makes Playwright disable the browser's cache, so
 * every navigation re-downloaded everything. Outside hosts are blocked by a host-resolver rule at launch instead, Firebase
 * Auth talks to its emulator directly (`__FIREBASE_DEFAULTS__.emulatorHosts.auth`, over the real, throttled network), and the
 * address is typed as a site types it with no suggestion provider answering. Each navigation step states its cache: "cold"
 * (Network.clearBrowserCache first: a first visit, an emailed link, a later day) or "warm" (the same visit).
 *
 * Selectors and the harness calls (outbox, decide, tick, deliver-outbox, auto-send) are the e2e specs' own:
 * e2e/helpers/{journey,describedStart,sitePlace}.ts, e2e/site-answer-journey.spec.ts,
 * e2e/site-journey-adaptive-questions.spec.ts, e2e/outreach-company-links.spec.ts, e2e/site-journey-supply.spec.ts.
 */
import { chromium, type Browser, type BrowserContext, type CDPSession, type Page, type Locator } from "playwright";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------------------------------------------------------- args
const argv = process.argv.slice(2);
const arg = (name: string, fallback?: string) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const flag = (name: string) => argv.includes(`--${name}`);
const BASE = (arg("base", "http://127.0.0.1:4183") as string).replace(/\/$/, "");
const PROFILE = arg("profile", "desktop") as "desktop" | "phone";
const OUT = path.resolve(arg("out", `output/perf/results/adhoc/${PROFILE}/iter-1.json`) as string);
const OUT_DIR = path.dirname(OUT);
const ITER = arg("iter", "1") as string;
const COVERAGE = flag("coverage");
const WATERFALL = flag("waterfall");
const CPUPROFILE_STEP = arg("cpuprofile");
const HEADED = flag("headed");
const SHIFTS = flag("shifts");
/** Opt-in, for checking how pages look (not for timing runs): a full-page screenshot of each navigation step at its end, after
 * its figures are taken, as <dir>/<profile>-iter-<n>-<step>.png. */
const SHOTS_DIR = arg("shots");
/** Opt-in, for the local TLS front (`h2-front.mjs`): accept its self-signed certificate (see the comment at the top). */
const IGNORE_HTTPS_ERRORS = flag("ignore-https-errors");
const TRUST_SPKI = arg("trust-spki");
if (TRUST_SPKI !== undefined && !/^[A-Za-z0-9+/]{43}=$/.test(TRUST_SPKI)) throw new Error("--trust-spki <base64 SHA-256 of the certificate's SubjectPublicKeyInfo>");
const CONTEXT_TLS = IGNORE_HTTPS_ERRORS ? { ignoreHTTPSErrors: true } : {};
/** Nothing leaves the machine: every name resolves to nothing except the loopback ones (no interception needed). */
const BLOCK_OUTSIDE_HOSTS = ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost", "--no-proxy-server"];
/** The browser's environment without proxy settings: Chromium follows an https_proxy from its environment, and through a
 * proxy the host is resolved by the proxy, so the resolver rules above would not apply. */
const BROWSER_ENV = Object.fromEntries(Object.entries(process.env).filter(([name, value]) => !/proxy/i.test(name) && value !== undefined)) as Record<string, string>;
if (!["desktop", "phone"].includes(PROFILE)) throw new Error("--profile desktop|phone");

const AUTH_EMULATOR = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`;
const FIRESTORE_EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const PROJECT = "demo-blueprint-reliability";
const VIDEO = path.resolve("e2e/fixtures/synthetic-transport.mp4");

/** Fixed inputs: every pass types the same words with the same delays. The emulators are cleared before each pass. */
const KEY_DELAY_MS = 25;
const SITE = {
  email: "perf-site@example.test",
  address: "1200 Harbor Freight Way, Columbus, OH 43215",
  ip: "10.77.40.11",
  // About 300 characters, a palletizing job whose weight, size and hours the scripted brief reads from the words.
  task: "Palletize sealed cartons from the end of our packing line onto wooden pallets. Each carton is up to 40 lb and "
    + "about 16 x 12 x 10 in. We run two shifts, five days a week. A full pallet is stretch-wrapped by hand before a forklift "
    + "takes it to the dock. Labels must face out so the scanner at shipping can read them.",
  dates: { start: "2027-01-05", end: "2027-02-02" },
};
const COMPANY = {
  contact: "Robin Perfield", email: "perf-company@example.test", name: "Perfield Mobile Robotics",
  website: "https://perfield-robots.example", ip: "10.9.40.12",
  note: "We palletize cartons like these today with a wheeled arm, two shifts.",
};
const STAFF = { email: "perf-staff@example.test", password: "perf-staff-pass" };

// ------------------------------------------------------------------------------------------------------- profiles
const PROFILES = {
  desktop: { context: { viewport: { width: 1280, height: 900 } }, cpu: 1, network: null as null | Record<string, unknown> },
  phone: {
    context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
      userAgent: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" },
    cpu: 4,
    // Roughly Lighthouse's slow 4G: 150 ms, 1.6 Mbps down, 750 kbps up (bytes per second for CDP).
    network: { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 },
  },
}[PROFILE];

// ------------------------------------------------------------------------------------------------ in-page observers
/**
 * Installed with addInitScript before any page script. Every observer is buffered and pushes its entries to Node at once
 * through one binding (`__perfPush`), so nothing is lost when a document navigates away. Light: no per-frame work besides
 * one rAF callback that reports only gaps over 50 ms.
 */
function pageObservers(options: { shifts: boolean }) {
  const w = window as any;
  if (w.__perfInstalled) return;
  w.__perfInstalled = true;
  // DOM changes, counted, so the ready check runs its full query only after something changed (see `readyCheck`).
  w.__perfMut = 0;
  try { new MutationObserver(() => { w.__perfMut++; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); }
  catch { w.__perfMut = undefined; }
  const origin = performance.timeOrigin;
  const push = (entry: Record<string, unknown>) => { try { w.__perfPush?.(entry); } catch { /* binding gone during unload */ } };
  try { performance.setResourceTimingBufferSize(5000); } catch { /* older engines */ }
  const observe = (type: string, onEntry: (entry: any) => void, extra: Record<string, unknown> = {}) => {
    try { new PerformanceObserver(list => { for (const entry of list.getEntries()) onEntry(entry); }).observe({ type, buffered: true, ...extra } as any); }
    catch { /* unsupported type */ }
  };
  observe("paint", e => push({ kind: "paint", name: e.name, at: origin + e.startTime, origin }));
  observe("largest-contentful-paint", e => push({ kind: "lcp", at: origin + e.startTime, size: e.size, origin,
    element: e.element ? `${e.element.tagName.toLowerCase()}${e.element.id ? `#${e.element.id}` : ""}${e.element.className && typeof e.element.className === "string" ? `.${e.element.className.split(/\s+/).slice(0, 2).join(".")}` : ""}` : null }));
  observe("layout-shift", e => { if (!e.hadRecentInput) push({ kind: "shift", at: origin + e.startTime, value: e.value, origin }); });
  if (options?.shifts) {
    const rect = (r: DOMRectReadOnly | null) => r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null;
    const describe = (node: Node | null) => {
      if (!node) return "(gone)";
      if (node.nodeType !== 1) return `#text "${(node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60)}"`;
      const el = node as Element;
      const classes = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}` : "";
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${classes} "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60)}"`;
    };
    observe("layout-shift", e => push({ kind: "shiftDetail", at: origin + e.startTime, sinceNavMs: Math.round(e.startTime), value: e.value,
      hadRecentInput: e.hadRecentInput, origin, sources: (e.sources ?? []).map((source: any) => ({ node: describe(source.node),
        previous: rect(source.previousRect), current: rect(source.currentRect) })) }));
  }
  observe("longtask", e => push({ kind: "longtask", at: origin + e.startTime, duration: e.duration, origin }));
  observe("long-animation-frame", e => push({ kind: "loaf", at: origin + e.startTime, duration: e.duration, blocking: e.blockingDuration, origin }));
  observe("event", e => push({ kind: "event", at: origin + e.startTime, duration: e.duration, name: e.name, interactionId: e.interactionId ?? 0,
    processing: e.processingEnd - e.processingStart, delay: e.processingStart - e.startTime, origin }), { durationThreshold: 16 });
  // Inputs (the start of an interaction step) and keystroke latency: keydown → the next animation frame after its input event.
  let pendingKey: number | null = null;
  addEventListener("pointerdown", e => { if (e.isTrusted) push({ kind: "input", at: origin + e.timeStamp, name: "pointerdown" }); }, true);
  addEventListener("keydown", e => { if (!e.isTrusted) return; pendingKey = e.timeStamp; push({ kind: "input", at: origin + e.timeStamp, name: "keydown" }); }, true);
  addEventListener("input", () => {
    if (pendingKey === null) return;
    const start = pendingKey; pendingKey = null;
    requestAnimationFrame(() => push({ kind: "key", at: origin + start, latency: performance.now() - start }));
  }, true);
  // Visible stutter: gaps between animation frames over 50 ms.
  let last = 0;
  const frame = (now: number) => {
    if (last && now - last > 50 && document.visibilityState === "visible") push({ kind: "gap", at: origin + last, gap: now - last });
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Ready conditions, checked in the page on every animation frame. Returns the wall time (epoch ms) it first held. */
type Ready =
  | { css: string; text?: string; exact?: boolean; re?: string; notText?: string; checked?: boolean; attached?: boolean }
  | { any: Ready[] }
  | { all: Ready[] }
  /** Holds once the page is no longer the one it was: a new document (timeOrigin) or another address (a route change). */
  | { moved: { origin: number; url: string } };
function readyCheck(spec: Ready): number | false {
  // The probe must not be the page's work: with nothing changed in the DOM since a check that failed, it fails again without
  // querying (re-checked anyway every 250 ms, for visibility that changes without a DOM change).
  const w = window as any;
  const key = JSON.stringify(spec), now = performance.now();
  if (w.__perfMut !== undefined && w.__perfReadyKey === key && w.__perfReadyMut === w.__perfMut && now - w.__perfReadyAt < 250) return false;
  const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
  const visible = (el: Element) => {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const check = (el as any).checkVisibility;
    return typeof check === "function" ? check.call(el, { visibilityProperty: true }) : true;
  };
  const one = (s: any): boolean => {
    if (s.moved) return performance.timeOrigin !== s.moved.origin || location.href !== s.moved.url;
    if (s.any) return s.any.some(one);
    if (s.all) return s.all.every(one);
    const wantsText = s.text !== undefined || s.re !== undefined || s.notText !== undefined;
    const re = s.re !== undefined ? new RegExp(s.re) : null;
    for (const el of Array.from(document.querySelectorAll(s.css))) {
      if (wantsText) {
        const raw = el.textContent ?? "";
        // Cheap rejections before normalizing: an exact text longer than the element's whole text cannot match.
        if (s.text !== undefined && raw.length < s.text.length) continue;
        const text = norm(raw);
        if (s.text !== undefined && (s.exact ? text !== s.text : !text.includes(s.text))) continue;
        if (re && !re.test(text)) continue;
        if (s.notText !== undefined && text === s.notText) continue;
      }
      if (s.checked !== undefined && (el as HTMLInputElement).checked !== s.checked) continue;
      if (!s.attached && !visible(el)) continue;
      return true;
    }
    return false;
  };
  if (one(spec)) return performance.timeOrigin + performance.now();
  w.__perfReadyKey = key; w.__perfReadyMut = w.__perfMut; w.__perfReadyAt = now;
  return false;
}

// ------------------------------------------------------------------------------------------------------- recording
type Pushed = { kind: string; at: number; [key: string]: unknown };
type Actor = { name: "site" | "company"; context: BrowserContext; page: Page; cdp: CDPSession; pushed: Pushed[];
  api: ApiCall[]; failed: string[]; console: string[]; encodings: Map<string, string>; priorities: Map<string, string> };
type ApiCall = { at: number; method: string; pattern: string; status: number; ms: number };
type StepResult = Record<string, unknown> & { id: string; actor: string; kind: "navigation" | "interaction" | "harness" };

const result: { meta: Record<string, unknown>; steps: StepResult[]; skipped: Array<{ id: string; why: string }>;
  observations: string[]; peakHeapBytes: number; failed?: { step: string; error: string; screenshot: string | null } } = {
  meta: { profile: PROFILE, base: BASE, iteration: Number(ITER), startedAt: new Date().toISOString(),
    edgeCompression: process.env.QA_EDGE_COMPRESSION === "1", http: "HTTP/1.1 (local harness; production is HTTP/2 behind Cloudflare)",
    cpuThrottle: PROFILES.cpu, network: PROFILES.network, viewport: PROFILES.context.viewport, keyDelayMs: KEY_DELAY_MS,
    diagnostics: { coverage: COVERAGE, waterfall: WATERFALL, cpuprofile: CPUPROFILE_STEP ?? null, shifts: SHIFTS },
    interception: "none (outside hosts blocked by host-resolver rules; Firebase Auth to its emulator directly; browser cache on)",
    firebaseEmulatorBanner: "the Firebase SDK shows its fixed-position emulator banner in these runs",
    ...(IGNORE_HTTPS_ERRORS || TRUST_SPKI ? { tls: { ignoreHTTPSErrors: IGNORE_HTTPS_ERRORS, trustedSpki: TRUST_SPKI ?? null } } : {}) },
  steps: [], skipped: [], observations: [], peakHeapBytes: 0,
};

const pct = (values: number[], p: number) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
};
const round = (n: number | null | undefined, digits = 1) => n === null || n === undefined || !Number.isFinite(n) ? null : Number(n.toFixed(digits));

/** `/api/site-task-brief/<token>/status` → `/api/site-task-brief/:id/status`. */
function apiPattern(pathname: string) {
  // An id or token has digits in it (a signed token, a request id, a hash); route words ("robot-team-access") do not.
  return pathname.split("/").map((part, index) => index < 3 || !part ? part
    : (/^[A-Za-z0-9_.~-]{12,}$/.test(part) && /\d/.test(part)) || /^\d+$/.test(part) ? ":id" : part).join("/");
}

async function metrics(cdp: CDPSession) {
  const { metrics: list } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(list.map(m => [m.name, m.value])) as Record<string, number>;
}

let browser: Browser;
const actors: Partial<Record<"site" | "company", Actor>> = {};

async function instrumentPage(actor: Omit<Actor, "page" | "cdp">, page: Page) {
  const cdp = await actor.context.newCDPSession(page);
  await cdp.send("Performance.enable", { timeDomain: "timeTicks" });
  await cdp.send("Network.enable");
  if (PROFILES.network) await cdp.send("Network.emulateNetworkConditions", PROFILES.network as any);
  if (PROFILES.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: PROFILES.cpu });
  if (WATERFALL) cdp.on("Network.requestWillBeSent", event => (actor as Actor).priorities.set(event.request.url, event.request.initialPriority));
  page.on("console", message => { if (message.type() === "error") actor.console.push(`${page.url().replace(BASE, "")}: ${message.text().slice(0, 300)}`); });
  page.on("pageerror", error => actor.console.push(`${page.url().replace(BASE, "")}: pageerror ${error.message.slice(0, 300)}`));
  return cdp;
}

async function newActor(name: "site" | "company", ip: string): Promise<Actor> {
  const context = await browser.newContext({ ...PROFILES.context, ...CONTEXT_TLS, baseURL: BASE, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  const partial = { name, context, pushed: [] as Pushed[], api: [] as ApiCall[], failed: [] as string[], console: [] as string[],
    encodings: new Map<string, string>(), priorities: new Map<string, string>() };
  // No request interception (it would turn the browser's cache off): outside hosts do not resolve (`BLOCK_OUTSIDE_HOSTS`), and
  // the Firebase SDK is pointed at its emulators by its own defaults (`getAuth` connects to `emulatorHosts.auth` itself).
  // tsx (esbuild, keepNames) wraps named inner functions in `__name(...)`; functions sent to the page need the helper.
  await context.addInitScript("globalThis.__name = globalThis.__name || (fn => fn);");
  await context.addInitScript(hosts => {
    Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: hosts } });
  }, { firestore: FIRESTORE_EMULATOR, auth: AUTH_EMULATOR_HOST });
  await context.exposeBinding("__perfPush", (_source, entry: Pushed) => { partial.pushed.push(entry); });
  await context.addInitScript(pageObservers, { shifts: SHIFTS });
  context.on("response", response => {
    const encoding = response.headers()["content-encoding"];
    partial.encodings.set(response.url(), encoding ?? "none");
  });
  context.on("requestfinished", async request => {
    const url = new URL(request.url());
    if (url.origin !== BASE || !url.pathname.startsWith("/api/")) return;
    const timing = request.timing();
    const response = await request.response().catch(() => null);
    partial.api.push({ at: timing.startTime, method: request.method(), pattern: apiPattern(url.pathname), status: response?.status() ?? 0,
      ms: timing.responseEnd >= 0 ? timing.responseEnd : -1 });
  });
  context.on("requestfailed", request => {
    const url = new URL(request.url());
    const why = request.failure()?.errorText ?? "failed";
    if (why === "net::ERR_NAME_NOT_RESOLVED" && !/^(127\.0\.0\.1|localhost)$/.test(url.hostname)) { partial.failed.push(`blocked ${url.host}${url.pathname}`); return; }
    partial.failed.push(`${request.method()} ${url.origin === BASE ? url.pathname : url.href} ${why}`);
  });
  context.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === BASE && response.status() >= 400) partial.failed.push(`${response.request().method()} ${url.pathname} → ${response.status()}`);
  });
  context.on("page", async page => {
    // Pages opened later (popups) get the same throttling.
    if (actors[name] && page !== actors[name]!.page) await instrumentPage(partial, page).catch(() => {});
  });
  const page = await context.newPage();
  const cdp = await instrumentPage(partial, page);
  const actor = { ...partial, page, cdp } as Actor;
  actors[name] = actor;
  return actor;
}

// ----------------------------------------------------------------------------------------------------- step runner
class StepFailed extends Error {}

/** Wait, on every animation frame, until `spec` holds; returns the epoch ms it first held. Survives navigations. */
async function readyAt(page: Page, spec: Ready, timeout: number): Promise<number> {
  const handle = await page.waitForFunction(readyCheck, spec, { polling: "raf", timeout });
  return Number(await handle.jsonValue());
}

/** Coverage: per script, total bytes and bytes that ran by the time the step was ready. */
function usedBytes(source: string, functions: Array<{ ranges: Array<{ startOffset: number; endOffset: number; count: number }> }>) {
  const ranges = functions.flatMap(f => f.ranges).sort((a, b) => (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset));
  const covered = new Uint8Array(source.length);
  for (const range of ranges) covered.fill(range.count > 0 ? 1 : 0, range.startOffset, Math.min(range.endOffset, source.length));
  let used = 0;
  for (let i = 0; i < covered.length; i++) used += covered[i];
  return used;
}

function topSelfTime(profile: any, limit = 20) {
  const self = new Map<number, number>();
  for (let i = 0; i < profile.samples.length; i++) self.set(profile.samples[i], (self.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i] ?? 0));
  const byFunction = new Map<string, { fn: string; url: string; line: number; selfMs: number }>();
  for (const node of profile.nodes) {
    const ms = (self.get(node.id) ?? 0) / 1000;
    if (!ms) continue;
    const frame = node.callFrame;
    const key = `${frame.functionName}|${frame.url}|${frame.lineNumber}`;
    const row = byFunction.get(key) ?? { fn: frame.functionName || "(anonymous)", url: frame.url.replace(BASE, ""), line: frame.lineNumber + 1, selfMs: 0 };
    row.selfMs += ms;
    byFunction.set(key, row);
  }
  return [...byFunction.values()].sort((a, b) => b.selfMs - a.selfMs).slice(0, limit).map(row => ({ ...row, selfMs: round(row.selfMs, 1) }));
}

type StepOptions = {
  id: string; actor: Actor; ready: Ready; timeout?: number;
  /** The timed action: a goto, a click, typing. Its first trusted input (or the new document's start) starts the clock. */
  act: () => Promise<unknown>;
  /** Untimed set-up just before the action (filling fields that are not the probe, opening a fold). */
  prepare?: () => Promise<unknown>;
  /** The ready condition already holds before the action (typing into a field): ready is checked once the action ends. */
  readyAfterAct?: boolean;
  /** A state that means the step failed (an error the page shows): checked beside `ready`, fails the step at once. */
  failOn?: Ready;
  note?: Record<string, unknown>;
  /** A step that moves to another page, and its cache: "cold" clears the browser's cache first (untimed). Recorded on the step;
   * whether the app loaded a new document or changed its route in place is recorded as `transition`. */
  navigation?: { cache: "cold" | "warm" };
};

async function screenshotFor(id: string, actor?: Actor) {
  if (!actor) return null;
  const file = path.join(OUT_DIR, `iter-${ITER}-FAILED-${id.replace(/[^A-Za-z0-9.-]+/g, "_")}.png`);
  await actor.page.screenshot({ path: file, fullPage: true }).catch(() => {});
  return file;
}

async function step(options: StepOptions): Promise<StepResult> {
  const { id, actor, ready, act, prepare } = options;
  const page = actor.page;
  const urlBefore = page.url();
  try {
    if (prepare) await prepare();
    if (options.navigation?.cache === "cold") await actor.cdp.send("Network.clearBrowserCache");
  } catch (error) {
    throw new StepFailed(`${id} (prepare): ${(error as Error).message.split("\n")[0]}`);
  }
  const profiling = CPUPROFILE_STEP === id;
  if (profiling) { await actor.cdp.send("Profiler.enable"); await actor.cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await actor.cdp.send("Profiler.start"); }
  const covering = COVERAGE;
  if (covering) await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
  const from = options.navigation ? await page.evaluate(() => ({ origin: performance.timeOrigin, url: location.href })) : null;
  const before = await metrics(actor.cdp);
  const t0 = Date.now();
  let readyWall: number;
  try {
    const timeout = options.timeout ?? (PROFILE === "phone" ? 90_000 : 45_000);
    // A navigation step counts its ready condition only on the page it moves to: the condition may already hold on the page
    // it starts from (a reload, the emailed link opened from the same job page), and a check answered by the old document
    // would end the step before the navigation commits. In-page interactions are watched as before.
    const onNewPage = (spec: Ready): Ready => from ? { all: [{ moved: from }, spec] } : spec;
    const watched: Ready = options.failOn ? { any: [onNewPage(ready), onNewPage(options.failOn)] } : onNewPage(ready);
    if (options.readyAfterAct) { await act(); readyWall = await readyAt(page, watched, timeout); }
    else readyWall = await Promise.all([act(), readyAt(page, watched, timeout)]).then(([, at]) => at);
    if (options.failOn && await page.evaluate(readyCheck, options.failOn) && !await page.evaluate(readyCheck, ready))
      throw new Error(`the page showed: ${(await page.locator("[role=alert]").allInnerTexts().catch(() => [])).join(" | ").slice(0, 300)}`);
  } catch (error) {
    if (profiling) await actor.cdp.send("Profiler.stop").catch(() => {});
    if (covering) await page.coverage.stopJSCoverage().catch(() => {});
    throw new StepFailed(`${id}: ${(error as Error).message.split("\n")[0]}`);
  }
  const after = await metrics(actor.cdp);
  const tReady = Date.now();
  let profileTop: unknown = null;
  if (profiling) {
    const { profile } = await actor.cdp.send("Profiler.stop");
    fs.writeFileSync(path.join(OUT_DIR, `iter-${ITER}-${id}.cpuprofile`), JSON.stringify(profile));
    profileTop = topSelfTime(profile);
  }
  let coverage: unknown = null;
  if (covering) {
    const entries = await page.coverage.stopJSCoverage();
    // A step that loads a new document reports a script once per document: keep the last (the document at ready).
    const latest = new Map(entries.filter(entry => entry.url.startsWith(BASE) && entry.source).map(entry => [entry.url, entry]));
    coverage = [...latest.values()].map(entry => {
      const total = entry.source!.length, used = usedBytes(entry.source!, entry.functions as any);
      return { url: new URL(entry.url).pathname, totalBytes: total, usedBytes: used, unusedPct: round(100 * (1 - used / Math.max(1, total)), 1) };
    }).sort((a, b) => (b.totalBytes - b.usedBytes) - (a.totalBytes - a.usedBytes));
  }

  // The document as it stands at ready. A step that loaded a new document is a navigation step.
  const docState = async () => page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return { timeOrigin: performance.timeOrigin, readyState: document.readyState,
      nav: nav ? { responseStart: nav.responseStart, responseEnd: nav.responseEnd, domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, type: nav.type,
        transferSize: nav.transferSize, encodedBodySize: nav.encodedBodySize, decodedBodySize: nav.decodedBodySize } : null,
      resources: performance.getEntriesByType("resource").map(entry => {
        const r = entry as PerformanceResourceTiming;
        return { name: r.name, start: r.startTime, end: r.responseEnd, duration: r.duration, transferSize: r.transferSize,
          encodedBodySize: r.encodedBodySize, decodedBodySize: r.decodedBodySize, initiatorType: r.initiatorType,
          renderBlocking: (r as any).renderBlockingStatus ?? null, status: (r as any).responseStatus ?? null };
      }) };
  });
  let doc = await docState();
  const isNavigation = doc.timeOrigin >= t0 - 5;
  const transition = isNavigation ? "document" : page.url() !== urlBefore ? "route" : "none";
  if (isNavigation && doc.readyState !== "complete") {
    // `load` is recorded once it fires (untimed, after ready); nothing else waits on it.
    await page.waitForFunction(() => document.readyState === "complete", null, { timeout: 60_000 }).catch(() => {});
    doc = await docState();
  }
  // Settle: entries pushed through the binding just before ready.
  await new Promise(resolve => setTimeout(resolve, 50));
  await actor.cdp.send("HeapProfiler.collectGarbage");
  const afterGc = await metrics(actor.cdp);
  result.peakHeapBytes = Math.max(result.peakHeapBytes, afterGc.JSHeapUsedSize ?? 0);

  const inWindow = (entry: Pushed) => entry.at >= t0 - 2 && entry.at <= readyWall + 1;
  const pushed = actor.pushed.filter(inWindow);
  const inputs = pushed.filter(entry => entry.kind === "input");
  const start = isNavigation ? doc.timeOrigin : inputs.length ? Math.min(...inputs.map(entry => entry.at)) : t0;
  const of = (kind: string) => pushed.filter(entry => entry.kind === kind);
  const events = of("event").map(entry => entry.duration as number);
  const longtasks = of("longtask").map(entry => entry.duration as number);
  const loafs = of("loaf");
  const gaps = of("gap").map(entry => entry.gap as number);
  const keys = of("key").map(entry => entry.latency as number);
  const delta = (name: string) => {
    const d = (after[name] ?? 0) - (before[name] ?? 0);
    return round((d < 0 ? after[name] ?? 0 : d) * 1000, 1);
  };
  const resources = doc.resources.filter(r => doc.timeOrigin + r.start >= t0 - 2 && doc.timeOrigin + r.start <= readyWall + 1);
  const jsResources = resources.filter(r => /\.m?js(\?|$)/.test(r.name));
  // From the browser's cache: a same-origin response that has a body and no bytes on the wire.
  const cached = resources.filter(r => r.name.startsWith(BASE) && r.transferSize === 0 && r.decodedBodySize > 0);
  const encodingOf = (name: string) => actor.encodings.get(name) ?? "unknown";
  const navResource = isNavigation && doc.nav ? { transferSize: doc.nav.transferSize, encodedBodySize: doc.nav.encodedBodySize,
    decodedBodySize: doc.nav.decodedBodySize } : null;
  const sum = (list: Array<{ transferSize: number }>, key: "transferSize" | "decodedBodySize" | "encodedBodySize") =>
    list.reduce((total, r) => total + ((r as any)[key] ?? 0), 0);
  const record: StepResult = {
    id, actor: actor.name, kind: isNavigation || options.navigation ? "navigation" : "interaction", transition,
    ...(options.navigation ? { cache: options.navigation.cache } : {}), url: page.url().replace(BASE, "").replace(/\/capture-upload\/[^?#]+/, "/capture-upload/:token"),
    readyMs: round(readyWall - start), stepWallMs: tReady - t0,
    cpu: { taskMs: delta("TaskDuration"), scriptMs: delta("ScriptDuration"), layoutMs: delta("LayoutDuration"), styleMs: delta("RecalcStyleDuration") },
    longTasks: { count: longtasks.length, totalMs: round(longtasks.reduce((a, b) => a + b, 0)), longestMs: round(longtasks.length ? Math.max(...longtasks) : 0) },
    loaf: { count: loafs.length, longestMs: round(loafs.length ? Math.max(...loafs.map(entry => entry.duration as number)) : 0),
      blockingMs: round(loafs.reduce((total, entry) => total + (entry.blocking as number), 0)) },
    frames: { gapsOver50: gaps.length, longestGapMs: round(gaps.length ? Math.max(...gaps) : 0) },
    memory: { heapUsedBytes: afterGc.JSHeapUsedSize ?? null, domNodes: afterGc.Nodes ?? null },
    network: { requests: resources.length + (navResource ? 1 : 0),
      transferBytes: sum(resources, "transferSize") + (navResource?.transferSize ?? 0),
      decodedBytes: sum(resources, "decodedBodySize") + (navResource?.decodedBodySize ?? 0),
      fromCache: cached.length, fromCacheDecodedBytes: sum(cached, "decodedBodySize"),
      jsRequests: jsResources.length, jsTransferBytes: sum(jsResources, "transferSize"), jsDecodedBytes: sum(jsResources, "decodedBodySize"),
      encodings: Object.fromEntries(Object.entries(resources.reduce((counts, r) => {
        const key = `${/\.m?js(\?|$)/.test(r.name) ? "js" : /\.css(\?|$)/.test(r.name) ? "css" : new URL(r.name).pathname.startsWith("/api/") ? "api" : "other"}:${encodingOf(r.name)}`;
        counts[key] = (counts[key] ?? 0) + 1; return counts;
      }, (navResource ? { [`document:${encodingOf(page.url())}`]: 1 } : {}) as Record<string, number>))) },
    api: actor.api.filter(call => call.at >= t0 - 2 && call.at <= readyWall + 1).map(call => ({ method: call.method, pattern: call.pattern, status: call.status, ms: round(call.ms) })),
  };
  if (isNavigation && doc.nav) {
    const paints = of("paint"), lcps = pushed.filter(entry => entry.kind === "lcp" && entry.origin === doc.timeOrigin);
    const fcp = paints.find(entry => entry.name === "first-contentful-paint" && entry.origin === doc.timeOrigin);
    const lastLcp = lcps.at(-1);
    const shifts = actor.pushed.filter(entry => entry.kind === "shift" && entry.origin === doc.timeOrigin && entry.at <= readyWall + 1);
    // Under CDP throttling Chromium adds the emulated latency to the body, not the headers: `ttfbMs` then shows the server
    // alone, and `documentResponseEndMs` (the HTML fully arrived) carries the emulated latency and bandwidth.
    record.nav = { ttfbMs: round(doc.nav.responseStart), documentResponseEndMs: round(doc.nav.responseEnd), fcpMs: fcp ? round(fcp.at - doc.timeOrigin) : null,
      lcpMs: lastLcp ? round(lastLcp.at - doc.timeOrigin) : null, lcpElement: lastLcp?.element ?? null,
      domContentLoadedMs: round(doc.nav.domContentLoaded), loadMs: doc.nav.load ? round(doc.nav.load) : null,
      cls: round(shifts.reduce((total, entry) => total + (entry.value as number), 0), 4), navType: doc.nav.type,
      documentTransferBytes: doc.nav.transferSize, documentDecodedBytes: doc.nav.decodedBodySize };
  } else if (options.navigation) {
    // A route change in the same document: no paint or load timings of its own; the shifts after the click count.
    const shifts = actor.pushed.filter(entry => entry.kind === "shift" && entry.at >= start && entry.at <= readyWall + 1);
    record.nav = { cls: round(shifts.reduce((total, entry) => total + (entry.value as number), 0), 4) };
  }
  if (SHIFTS && options.navigation) {
    const origin = isNavigation ? doc.timeOrigin : null;
    // Every shift of the step's page up to now (after ready, load and the settle), marked when it came after ready.
    record.shifts = actor.pushed.filter(entry => entry.kind === "shiftDetail" && (origin !== null ? entry.origin === origin : entry.at >= start))
      .map(entry => ({ value: round(entry.value as number, 4), sinceNavMs: origin !== null ? entry.sinceNavMs : round((entry.at as number) - start),
        afterReady: (entry.at as number) > readyWall + 1, hadRecentInput: entry.hadRecentInput, sources: entry.sources }));
  }
  if (!isNavigation || events.length) {
    record.interaction = { eventCount: events.length, maxEventMs: round(events.length ? Math.max(...events) : 0), p98EventMs: round(pct(events, 98) ?? 0) };
  }
  if (keys.length) record.typing = { keys: keys.length, p50Ms: round(pct(keys, 50)), p95Ms: round(pct(keys, 95)), maxMs: round(Math.max(...keys)) };
  if (WATERFALL && isNavigation) {
    record.waterfall = resources.sort((a, b) => a.start - b.start).map(r => ({ url: r.name.replace(BASE, ""), startMs: round(r.start), durationMs: round(r.duration),
      transferBytes: r.transferSize, decodedBytes: r.decodedBodySize, initiator: r.initiatorType, priority: actor.priorities.get(r.name) ?? null,
      renderBlocking: r.renderBlocking, encoding: encodingOf(r.name) }));
  }
  if (coverage && isNavigation) record.coverage = coverage;
  if (profileTop) {
    record.cpuProfileTop = profileTop;
    console.log(`\nTop self time, ${id}:`);
    for (const row of profileTop as Array<Record<string, unknown>>) console.log(`  ${String(row.selfMs).padStart(8)} ms  ${row.fn}  ${row.url}:${row.line}`);
  }
  if (options.note) record.note = options.note;
  if (SHOTS_DIR && options.navigation) {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, `${PROFILE}-iter-${ITER}-${id.replace(/[^A-Za-z0-9.-]+/g, "_")}.png`), fullPage: true, animations: "disabled", caret: "hide" }).catch(() => {});
  }
  result.steps.push(record);
  console.log(`${id.padEnd(30)} ${record.kind.padEnd(11)} ${transition.padEnd(8)} ${(options.navigation?.cache ?? "").padEnd(4)} ready ${String(record.readyMs).padStart(7)} ms  cpu ${String((record.cpu as any).taskMs).padStart(7)} ms  req ${(record.network as any).requests} cached ${(record.network as any).fromCache}`);
  return record;
}

/** A harness call between browser steps (the outbox, the approval, the scheduler ticks): timed, recorded apart. */
async function harness<T>(id: string, run: () => Promise<T>): Promise<T> {
  const t0 = Date.now();
  try {
    const value = await run();
    result.steps.push({ id, actor: "harness", kind: "harness", stepWallMs: Date.now() - t0 });
    return value;
  } catch (error) {
    throw new StepFailed(`${id}: ${(error as Error).message.split("\n")[0]}`);
  }
}

// ---------------------------------------------------------------------------------------------------- harness API
async function api(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(url.startsWith("http") ? url : `${BASE}${url}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url} → ${response.status} ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}
async function csrfHeaders() {
  const response = await fetch(`${BASE}/api/csrf`);
  const cookie = (response.headers.getSetCookie?.() ?? []).map(c => c.split(";")[0]).join("; ");
  return { "X-CSRF-Token": (await response.json()).csrfToken as string, cookie };
}
async function staffToken() {
  const created = await api("POST", `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, STAFF, { Authorization: "Bearer owner" });
  await api("POST", `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`,
    { localId: created.localId, emailVerified: true, customAttributes: JSON.stringify({ admin: true }) }, { Authorization: "Bearer owner" });
  const signed = await api("POST", `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-fixture-key`,
    { ...STAFF, returnSecureToken: true });
  return signed.idToken as string;
}
async function outboxRows(requestId: string) {
  return (await api("GET", `/api/reliability/outbox?requestId=${encodeURIComponent(requestId)}`)).rows as Array<{ kind: string; body: string; to: string }>;
}
/** Every outbox row to one address, from the Firestore emulator (as `outboxTo` in e2e/helpers/journey.ts). */
async function outboxTo(email: string) {
  const rows: Array<{ kind: string; body: string }> = [];
  let token = "";
  for (let n = 0; n < 50; n++) {
    const body = await api("GET", `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`,
      undefined, { Authorization: "Bearer owner" });
    for (const doc of body.documents ?? []) {
      const field = (name: string) => doc.fields?.[name]?.stringValue ?? "";
      if (field("to").toLowerCase() === email.toLowerCase()) rows.push({ kind: field("kind"), body: field("body") });
    }
    if (!body.nextPageToken) break;
    token = body.nextPageToken;
  }
  return rows;
}
async function poll<T>(what: string, read: () => Promise<T | null | undefined | false>, timeout = 30_000, every = 250): Promise<T> {
  const until = Date.now() + timeout;
  for (;;) {
    const value = await read().catch(() => null);
    if (value) return value as T;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise(resolve => setTimeout(resolve, every));
  }
}
/** The owner link emailed for the job (as `emailedOwnerLink` in e2e/helpers/journey.ts). */
async function emailedOwnerToken(requestId: string) {
  return poll("the emailed owner link", async () => {
    for (const row of [...await outboxRows(requestId)].reverse()) {
      if (!row.to || row.kind.startsWith("robot_team")) continue;
      for (const match of String(row.body ?? "").matchAll(/\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/g)) {
        try {
          const payload = JSON.parse(Buffer.from(match[1].split(".")[0], "base64url").toString("utf8"));
          if (payload.requestId === requestId && payload.scope !== "film" && payload.via === "email" && Number(payload.exp) * 1000 > Date.now()) return match[1];
        } catch { /* not a job link */ }
      }
    }
    return null;
  });
}
const jobOf = (href: string) => {
  const token = new URL(href, BASE).pathname.split("/").pop()!;
  return { token, requestId: JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string };
};
const companyIdOf = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex");

// ----------------------------------------------------------------------------------------------------------- helpers
const typeInto = (locator: Locator, text: string) => locator.pressSequentially(text, { delay: KEY_DELAY_MS });
const tapsHeading = ".dj-taps h1, .dj-posted h1";

// -------------------------------------------------------------------------------------------------------------- flow
async function siteFlow() {
  await api("POST", "/api/reliability/job-brief?on=1&delayMs=0");
  result.meta.jobBrief = "on (scripted, delay 0)";
  const site = await newActor("site", SITE.ip);
  const page = site.page;

  await step({ id: "S1.home", actor: site, navigation: { cache: "cold" }, ready: { css: "h1", text: "Post a job" }, act: () => page.goto("/", { waitUntil: "commit" }) });

  // The home page's call to action ("Post a job", the hero's own link to /post).
  await step({ id: "S2.open-post-form", actor: site, navigation: { cache: "warm" }, ready: { all: [{ css: "#start-task" }, { css: "#start-email" }] },
    act: () => page.locator('main a[href="/post"]').first().click() });

  await step({ id: "S3.type-description", actor: site, ready: { css: "#start-task" }, readyAfterAct: true,
    act: async () => { await typeInto(page.locator("#start-task"), SITE.task); } });
  // `ready` of a typing step is the end of the typing; its figures are the keystroke latencies.

  // The address typed as a site types it, with no suggestion provider answering (the harness has no geocoder: its
  // /api/location-autocomplete answers 404), so the form takes a typed US address ending in a ZIP code (`typedUsAddress`,
  // AGENTS.md "Place"); then the email. New id (2026-12-12): before, a suggestion was stubbed and picked (`S4.address-and-email`).
  await step({ id: "S4.typed-address-and-email", actor: site, ready: { css: "#start-email" }, readyAfterAct: true, act: async () => {
    await typeInto(page.locator("#start-location"), SITE.address);
    await typeInto(page.locator("#start-email"), SITE.email);
  } });

  await step({ id: "S5.post-job", actor: site, navigation: { cache: "warm" }, ready: { css: ".dj-taps h1" }, timeout: 60_000, failOn: { css: "[role=alert]", re: "\\S" },
    act: () => page.getByRole("button", { name: "Post my job", exact: true }).click() });
  const { token, requestId } = jobOf(page.url().split("?")[0]);
  result.meta.requestId = requestId;

  // The brief (scripted, no delay) reads the weight from the words: wait for "We read" so every pass walks the same screens.
  const briefLanded = await readyAt(page, { css: '[data-testid="we-read"]' }, 30_000).then(() => true, () => false);
  if (!briefLanded) result.observations.push("The job brief's \"We read\" did not appear within 30 s; the taps were walked without it.");

  // S6: every quick-question screen answered (a choice, or a number and Save, or the business screen's rows and Next).
  const asked: string[] = [];
  for (let n = 1; n <= 8; n++) {
    const question = (await page.locator(tapsHeading).first().innerText()).trim();
    if (/^Your job is (saved|posted)\.$/.test(question)) break;
    asked.push(question);
    const id = `S6.tap-${n}`;
    const next: Ready = { css: tapsHeading, notText: question };
    const number = page.locator(".dj-taps-number");
    const business = page.locator(".dj-taps-business-row");
    if (await business.count()) {
      await step({ id, actor: site, ready: next, note: { question, screen: "business" }, prepare: async () => {
        const rows = await business.count();
        for (let row = 0; row < rows; row++) {
          const choice = business.nth(row).getByRole("button").first();
          await choice.click();
          await page.waitForFunction(el => el?.getAttribute("aria-pressed") === "true", await choice.elementHandle(), { timeout: 15_000 });
        }
      }, act: () => page.getByRole("button", { name: "Next", exact: true }).click() });
    } else if (await number.count()) {
      const value = /heavy|weigh/i.test(question) ? "40" : /big|side|size/i.test(question) ? "16" : "12";
      await step({ id, actor: site, ready: next, note: { question, screen: "number", value },
        prepare: () => number.getByRole("spinbutton").fill(value),
        act: () => number.getByRole("button", { name: "Save", exact: true }).click() });
    } else {
      const chip = page.locator(".dj-chips").getByRole("button").first();
      const label = (await chip.innerText()).trim();
      await step({ id, actor: site, ready: next, note: { question, screen: "chips", chip: label }, act: () => chip.click() });
    }
  }
  result.meta.tapsAsked = asked;

  await step({ id: "S7.see-my-job", actor: site, ready: { css: '[data-testid="add-video-card"]' },
    act: () => page.getByRole("button", { name: "See my job", exact: true }).click() });

  // S8: Job settings → Dates → Save; back; Add a video → Agree → upload; the video read; a warm reload.
  await step({ id: "S8.open-job-settings", actor: site, ready: { css: "details#job-dates summary" },
    act: () => page.getByRole("button", { name: /^Job settings/ }).first().click() });
  await step({ id: "S8.save-dates", actor: site, ready: { css: ".jd-editor [role=status]", text: "Saved. Companies read your new dates." },
    prepare: async () => {
      await page.locator("details#job-dates summary").click();
      await page.locator("#job-dates-start").fill(SITE.dates.start);
      await page.locator("#job-dates-end").fill(SITE.dates.end);
    }, act: () => page.locator("details#job-dates").getByRole("button", { name: "Save", exact: true }).click() });
  await step({ id: "S8.back-to-job", actor: site, ready: { css: '[data-testid="add-video-card"]' },
    act: () => page.locator("button.bare-back").first().click() });
  await step({ id: "S8.add-video-open", actor: site, ready: { css: "button", text: "Agree and continue", exact: true },
    act: () => page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click() });
  // The file input itself may be visually hidden: ready is the input being in the page.
  await step({ id: "S8.agree", actor: site, ready: { css: 'input[type="file"]', attached: true },
    act: () => page.getByRole("button", { name: "Agree and continue", exact: true }).click() });
  await step({ id: "S8.upload-video", actor: site, timeout: 120_000,
    ready: { any: [{ css: "body *", text: "Video received.", exact: true }, { css: "body *", text: "We're watching your video.", exact: true }] },
    act: async () => {
      const t = Date.now();
      await page.locator('input[type="file"]').first().setInputFiles(VIDEO);
      // setInputFiles is not a trusted input event: the clock starts here.
      site.pushed.push({ kind: "input", at: t, name: "setInputFiles" });
    } });
  const ticked = await harness("S8.harness-tick-video-read", () => api("POST", `/api/reliability/tick?requestId=${encodeURIComponent(requestId)}`));
  if (!ticked.finished) result.observations.push(`The video read's tick did not finish: ${JSON.stringify(ticked)}`);
  await step({ id: "S8.reload-job-page", actor: site, navigation: { cache: "warm" }, ready: { css: "h1", text: "Your job", exact: true },
    act: () => page.reload({ waitUntil: "commit" }) });

  // S9: the emailed owner link, in the site's browser (proof for the presses later).
  const emailed = await harness("S9.harness-read-outbox", () => emailedOwnerToken(requestId));
  // As `openEmailedLink`: the job's status read through the emailed link marks this browser (an HttpOnly cookie).
  let statusRead: Promise<unknown> = Promise.resolve();
  await step({ id: "S9.open-emailed-link", actor: site, navigation: { cache: "cold" }, ready: { css: "h1", text: "Your job", exact: true },
    act: () => {
      statusRead = page.waitForResponse(response => response.url().includes(`/api/site-task-brief/${encodeURIComponent(emailed)}/status`)
        && response.request().method() === "GET", { timeout: 60_000 });
      return page.goto(`/capture-upload/${emailed}`, { waitUntil: "commit" });
    } });
  await statusRead;
  const proven = await poll("the proof cookie", async () =>
    (await site.context.cookies(`${BASE}/api/site-task-brief/`)).some(cookie => cookie.name.startsWith("bp_site_")), 10_000).catch(() => false);
  if (!proven) throw new StepFailed("S9.open-emailed-link: the emailed link did not mark this browser (no bp_site_ cookie)");
  await harness("S9.harness-wait-listed", () => poll("the job listed", async () =>
    (await api("GET", `/api/reliability/job?requestId=${encodeURIComponent(requestId)}`)).access?.listed === true, 60_000));
  return { site, token, requestId, emailed };
}

async function companyFlow(requestId: string) {
  // The public jobs list reads a shared cache for a few minutes; the harness forgets it so the new job is listed now.
  await api("POST", "/api/reliability/forget-shared-reads");
  const company = await newActor("company", COMPANY.ip);
  const page = company.page;

  await step({ id: "C1.jobs-public", actor: company, navigation: { cache: "cold" }, ready: { css: "#open-jobs-heading" }, act: () => page.goto("/jobs", { waitUntil: "commit" }) });
  result.steps.at(-1)!.note = { publicJobCards: await page.locator(".pj-card").count() };

  const form = page.getByRole("form", { name: "Deployment company access request" });
  await step({ id: "C2.type-application", actor: company, ready: { css: 'form[aria-label="Deployment company access request"]' }, readyAfterAct: true,
    act: async () => {
      await typeInto(form.getByLabel("Your name"), COMPANY.contact);
      await typeInto(form.getByLabel("Work email"), COMPANY.email);
      await typeInto(form.getByLabel("Company", { exact: true }), COMPANY.name);
      await typeInto(form.getByLabel("Company website"), COMPANY.website);
    } });
  await step({ id: "C2.apply-submit", actor: company, ready: { css: "h1, h2, h3", text: "Your request is saved." }, timeout: 60_000,
    act: () => form.getByRole("button", { name: /^Request access/ }).click() });

  // C3: approved through the staff route the specs use (`decide`), and the invitation read from the outbox.
  const invitation = await harness("C3.harness-approve-and-read-invitation", async () => {
    const token = await staffToken();
    const headers = await csrfHeaders();
    await api("POST", `/api/admin/robot-team-access/${companyIdOf(COMPANY.email)}/decision`, { status: "approved" },
      { "X-CSRF-Token": headers["X-CSRF-Token"], cookie: headers.cookie, Authorization: `Bearer ${token}` });
    return poll("the invitation email", async () => {
      const row = (await outboxTo(COMPANY.email)).find(item => item.kind === "robot_team_access_approved");
      return row?.body.split(/\s+/).find(part => /\/signup\/business\?invitation=/.test(part)) ?? null;
    });
  });
  await harness("C3.harness-auto-send", () => api("POST", "/api/reliability/auto-send"));

  await step({ id: "C4.open-invitation", actor: company, navigation: { cache: "cold" }, ready: { css: "h1, h2", text: "Create your account" },
    act: () => page.goto(invitation.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "commit" }) });
  await step({ id: "C4.accept-and-see-jobs", actor: company, navigation: { cache: "warm" }, ready: { css: `li#job-${requestId}` }, timeout: 60_000,
    act: () => page.getByRole("button", { name: /^Accept and see jobs/ }).click() });

  // C5: the account's own details (Settings), the standing deployment offer, the company's statements, reached the way a
  // person moves: Find jobs' own left column → Account settings; Settings' link → the deployment offer. New ids (2026-12-12):
  // before, both were typed addresses (`C5.settings-load`, `C5.offer-load`).
  await step({ id: "C5.nav-settings", actor: company, navigation: { cache: "warm" }, ready: { css: 'form[aria-label="Account"] input[name="organization"]' },
    act: () => page.locator('nav[aria-labelledby="ch-aside"] a[href="/settings"]').first().click() });
  await step({ id: "C5.settings-save", actor: company, ready: { any: [{ css: "[role=status]", re: "\\S" }, { css: "[role=alert]", re: "\\S" }] },
    prepare: async () => {
      const account = page.locator('form[aria-label="Account"]');
      await account.locator('input[name="name"]').fill("");
      await typeInto(account.locator('input[name="name"]'), COMPANY.contact);
      await account.locator('input[name="organization"]').fill("");
      await typeInto(account.locator('input[name="organization"]'), COMPANY.name);
    }, act: () => page.locator('form[aria-label="Account"]').getByRole("button", { name: "Save changes" }).click() });
  result.steps.at(-1)!.note = { message: await page.locator("[role=status], [role=alert]").first().innerText().catch(() => null) };

  await step({ id: "C5.nav-offer", actor: company, navigation: { cache: "warm" }, ready: { css: 'form[aria-label] .of-job-tiles' },
    act: () => page.getByRole("link", { name: "Your deployment offer", exact: true }).first().click() });
  const offer = page.locator("form.of-form").first();
  await step({ id: "C5.offer-publish", actor: company, ready: { css: "form.of-form [role=status]", text: "Saved." }, timeout: 60_000,
    prepare: async () => {
      await offer.getByRole("checkbox", { name: "Palletizing" }).check();
      const robots = offer.getByRole("group", { name: "Your robots" });
      await robots.getByRole("button", { name: "Add a robot" }).click();
      const first = robots.locator("li.of-robot-card").nth(0);
      await typeInto(first.getByRole("combobox", { name: "Robot name" }), "Digit");
      await first.getByRole("listbox").getByRole("option", { name: /^Digit/ }).click();
      await typeInto(first.getByRole("textbox", { name: "Daily" }), "120");
      await typeInto(first.getByRole("textbox", { name: "Weekly" }), "700");
      await typeInto(first.getByRole("textbox", { name: "Monthly" }), "2500");
      await first.getByRole("button", { name: "With an operator on site" }).click();
      await offer.getByText("More about your offer (optional)").click();
      await typeInto(offer.getByLabel("Heaviest item you handle, in kg (leave empty for no limit)"), "25");
      await offer.getByRole("group", { name: "Smallest job you take" }).getByLabel("How often the job is done").selectOption("60_300");
      await offer.getByRole("checkbox", { name: "The site pays only once it runs at the agreed rate" }).check();
      const booking = offer.locator("#booking-link input");
      if (await booking.count()) await typeInto(booking, "https://perfield-robots.example/book");
      const pastWork = offer.locator("#past-work");
      if (await pastWork.count()) {
        await pastWork.getByRole("button", { name: /Add/ }).click();
        const entry = pastWork.locator(".ws-past-entry").first();
        await typeInto(entry.getByLabel("Year"), "2025");
        await typeInto(entry.locator("input").nth(1), "Palletized cartons for a beverage plant, two shifts");
      }
    }, act: () => offer.getByRole("button", { name: "Publish" }).click() });

  const statements = page.locator("section.of-statements");
  if (await statements.count()) {
    await step({ id: "C5.statements-save", actor: company, ready: { css: "section.of-statements [role=status]", text: "Saved." },
      prepare: async () => {
        const block = statements.locator("form");
        await block.getByRole("checkbox", { name: "We carry general liability insurance" }).check();
        await block.getByLabel("Valid to").fill("2027-06");
        for (const fieldset of await block.locator("fieldset.of-choices").all()) await fieldset.locator("input[type=radio]").nth(1).check();
      }, act: () => statements.getByRole("button", { name: "Save", exact: true }).click() });
  } else result.skipped.push({ id: "C5.statements-save", why: "the statements block was not on the offer page" });

  // C6: the offer page's "Overview" → the home's left column, Find jobs → the site's job → Apply with a note. New ids
  // (2026-12-12): before, Find jobs was a typed address (`C6.find-jobs`).
  await step({ id: "C6.nav-overview", actor: company, navigation: { cache: "warm" }, ready: { css: "body *", text: "Your deployment team's home", exact: true },
    act: () => page.locator("a.cw-back", { hasText: "Overview" }).first().click() });
  await step({ id: "C6.nav-find-jobs", actor: company, navigation: { cache: "warm" }, ready: { css: `li#job-${requestId}` },
    act: () => page.locator('nav[aria-labelledby="ch-aside"] a[href="/contact/robot-team"]').first().click() });
  await step({ id: "C6.open-job", actor: company, navigation: { cache: "warm" }, ready: { css: 'form[aria-label="Your response"]' },
    act: () => page.locator(`li#job-${requestId}`).getByRole("link", { name: "View job" }).click() });
  const response = page.getByRole("form", { name: "Your response" });
  await step({ id: "C6.apply-to-job", actor: company, ready: { css: 'form[aria-label="Your response"] [role=status]', re: "^Saved\\." },
    prepare: async () => {
      await response.getByLabel("Apply").check();
      await typeInto(response.getByRole("textbox", { name: "How would you handle this job?" }), COMPANY.note);
    }, act: () => response.getByRole("button", { name: "Send" }).click() });
  result.steps.at(-1)!.note = { confirmation: await response.getByRole("status").innerText().catch(() => null) };

  // The company comes back another day: its home, typed or bookmarked, with a cold cache.
  await step({ id: "C7.company-home", actor: company, navigation: { cache: "cold" }, ready: { css: "body *", text: "Your deployment team's home", exact: true },
    act: () => page.goto("/app", { waitUntil: "commit" }) });
  return { company };
}

async function siteAccepts(site: Actor) {
  const page = site.page;
  await step({ id: "S10.reload-see-application", actor: site, navigation: { cache: "warm" }, ready: { css: "h2, h3, h4", text: COMPANY.name, exact: true }, timeout: 60_000,
    act: () => page.reload({ waitUntil: "commit" }) });
  const entries = page.getByRole("region", { name: "Applicants", exact: true });
  const reply = page.waitForResponse(r => /\/api\/site-task-brief\/[^/]+\/(introductions|pilot-requests)$/.test(new URL(r.url()).pathname) && r.request().method() === "POST", { timeout: 60_000 }).catch(() => null);
  await step({ id: "S10.accept", actor: site, ready: { any: [{ css: "body *", re: "^You accepted" }, { css: "body *", re: "^We are emailing you and .+ each other's contact details\\.$" }] }, timeout: 60_000,
    act: () => entries.getByRole("button", { name: "Accept" }).click() });
  const answered = await reply;
  if (!answered) throw new StepFailed("S10.accept: no introductions request was answered");
  result.steps.at(-1)!.note = { endpoint: new URL(answered.url()).pathname.replace(/\/site-task-brief\/[^/]+/, "/site-task-brief/:id") };
  if (answered.status() !== 200) throw new StepFailed(`S10.accept: introductions answered ${answered.status()}`);
  // The introduction is made when its emails are sent (the outbox), as in the core journey spec.
  await harness("S10.harness-deliver-outbox", async () => { for (let n = 0; n < 3; n++) await api("POST", "/api/reliability/deliver-outbox"); });
  await step({ id: "S10.reload-introduced", actor: site, navigation: { cache: "warm" }, ready: { css: "body *", re: `^You accepted ${COMPANY.name} on .+\\.` }, timeout: 60_000,
    act: () => page.reload({ waitUntil: "commit" }) });
}

/** Proof that an outside host fails fast in this browser without interception (a throwaway context; nothing is measured). */
async function outsideHostCheck() {
  const context = await browser.newContext({ ...CONTEXT_TLS });
  const page = await context.newPage();
  const t = Date.now();
  const error = await page.goto("https://www.example.com/", { timeout: 10_000 }).then(() => null, (e: Error) => e.message.split("\n")[0]);
  const ms = Date.now() - t;
  await context.close();
  if (!error) throw new Error("An outside host answered: the host-resolver block is not in effect");
  return { url: "https://www.example.com/", ms, error };
}

// -------------------------------------------------------------------------------------------------------------- main
async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const health = await api("GET", "/api/reliability/health");
  result.meta.harness = { layer: health.layer, videoModelMode: health.videoModelMode };
  browser = await chromium.launch({ headless: !HEADED, env: BROWSER_ENV,
    args: TRUST_SPKI ? [...BLOCK_OUTSIDE_HOSTS, `--ignore-certificate-errors-spki-list=${TRUST_SPKI}`] : BLOCK_OUTSIDE_HOSTS });
  result.meta.browser = browser.version();
  result.meta.outsideHostCheck = await outsideHostCheck();
  const t0 = Date.now();
  let current = "start";
  try {
    const { site, requestId } = await siteFlow();
    current = "company";
    await companyFlow(requestId);
    current = "S10";
    await siteAccepts(site);
  } catch (error) {
    const message = (error as Error).message;
    const id = message.split(":")[0] || current;
    const actor = id.startsWith("C") ? actors.company : actors.site;
    result.failed = { step: id, error: message, screenshot: await screenshotFor(id, actor) };
  }
  result.meta.passWallMs = Date.now() - t0;
  for (const actor of Object.values(actors)) {
    if (!actor) continue;
    if (actor.console.length) result.observations.push(...[...new Set(actor.console)].map(line => `${actor.name} console: ${line}`));
    const failed = [...new Set(actor.failed)];
    if (failed.length) result.observations.push(...failed.map(line => `${actor.name} request: ${line}`));
  }
  await browser.close();
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  if (result.failed) {
    console.error(`FAILED at ${result.failed.step}: ${result.failed.error}\nscreenshot: ${result.failed.screenshot}`);
    process.exit(1);
  }
  console.log(`pass ${ITER} (${PROFILE}) done in ${(result.meta.passWallMs as number) / 1000} s → ${OUT}`);
}

await main();
