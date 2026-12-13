/**
 * Every page's layout shifts on a first visit over a slow connection: each route the router renders (`appRoutes`; the
 * 110 old addresses the server answers with a 301 are left out, their targets are here), loaded with the browser's cache
 * off on slow 4G at a phone and a desktop width, then scrolled to the bottom. Records every layout shift with the elements
 * that moved and their rectangles before and after, and a video of each load. Playwright as a library; one JSON file and
 * one Markdown table per run.
 *
 *   npx tsx scripts/perf/layout-shifts.ts --base http://127.0.0.1:4183 --out output/perf/layout-shifts/before
 *     [--profile phone|desktop|both] [--seed seed.json] [--only <substring>[,<substring>…]] [--no-video]
 *
 * Run it against a built client served as production serves it (`scripts/qa/answer-journey-local-app.mjs` with
 * QA_CLIENT_DIST and QA_EDGE_COMPRESSION=1, as `scripts/perf/run-core-flow.mjs` does), so the prerendered markup,
 * critical CSS and chunks are the ones a site downloads.
 *
 * `--seed` (optional) is a JSON file that fills a route's parameters with real records and names signed-in visitors:
 *   { "paths": { "/companies/:slug": "/companies/c-…", "/capture-upload/:token": "/capture-upload/…" },
 *     "accounts": { "company": { "email": "…", "password": "…" } },
 *     "signedIn": [ { "account": "company", "path": "/settings" } ],
 *     "extra": [ { "label": "described-job", "path": "/capture-upload/…" } ] }
 * A route with no seeded path gets a sample value, which shows the page's own "not found" state. Protected routes are
 * also loaded signed out (each shows the sign-in step).
 *
 * Network: nothing leaves the machine (host-resolver rule, as `core-flow.ts`); the Firebase SDK is pointed at the local
 * emulators by its own defaults. The cache is turned off with CDP (`Network.setCacheDisabled`), not by request
 * interception. Slow 4G is Lighthouse's: 150 ms, 1.6 Mbps down, 750 kbps up; the phone's CPU is also slowed 4x.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import fs from "node:fs";
import path from "node:path";

import { appRoutes } from "../../client/src/app/routes";
import { minimalMarketingRedirects } from "../../client/src/data/minimalPublicSite";

// ---------------------------------------------------------------------------------------------------------------- args
const argv = process.argv.slice(2);
const arg = (name: string, fallback?: string) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const flag = (name: string) => argv.includes(`--${name}`);
const BASE = (arg("base", "http://127.0.0.1:4183") as string).replace(/\/$/, "");
const OUT = path.resolve(arg("out", "output/perf/layout-shifts/adhoc") as string);
const PROFILE_ARG = arg("profile", "both") as string;
const SEED_FILE = arg("seed");
const ONLY = arg("only")?.split(",").filter(Boolean);
const VIDEO = !flag("no-video");
if (!["phone", "desktop", "both"].includes(PROFILE_ARG)) throw new Error("--profile phone|desktop|both");

const BLOCK_OUTSIDE_HOSTS = ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost", "--no-proxy-server"];
const BROWSER_ENV = Object.fromEntries(Object.entries(process.env).filter(([name, value]) => !/proxy/i.test(name) && value !== undefined)) as Record<string, string>;
const EMULATORS = {
  firestore: process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080",
  auth: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
};
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 };

const PROFILES = {
  phone: {
    context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
      userAgent: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" },
    cpu: 4,
  },
  desktop: { context: { viewport: { width: 1280, height: 900 } }, cpu: 1 },
} as const;
type ProfileName = keyof typeof PROFILES;

type Seed = {
  paths?: Record<string, string>;
  accounts?: Record<string, { email: string; password: string }>;
  signedIn?: Array<{ account: string; path: string }>;
  /** More addresses to load, each under its own label (a second record of a route, in another state). */
  extra?: Array<{ label: string; path: string; account?: string }>;
};
const seed: Seed = SEED_FILE ? JSON.parse(fs.readFileSync(SEED_FILE, "utf8")) : {};

// --------------------------------------------------------------------------------------------------------- targets
type Target = { route: string; path: string; account: string | null };

function sample(routePath: string) {
  return seed.paths?.[routePath] ?? routePath.replace(/:([A-Za-z0-9_]+)/g, (_, name: string) => `sample-${name}`);
}

function targets(): Target[] {
  const redirects = new Set(Object.keys(minimalMarketingRedirects));
  const list: Target[] = appRoutes
    .filter(route => !route.path || !redirects.has(route.path))
    .map(route => ({ route: route.path ?? "(404)", path: route.path ? sample(route.path) : "/this-page-does-not-exist", account: null }));
  for (const entry of seed.signedIn ?? []) list.push({ route: entry.path, path: entry.path, account: entry.account });
  for (const entry of seed.extra ?? []) list.push({ route: entry.label, path: entry.path, account: entry.account ?? null });
  return list.filter(target => !ONLY || ONLY.some(part => target.path.includes(part) || target.route.includes(part)));
}

// ------------------------------------------------------------------------------------------------- in-page observer
/** Installed before any page script; pushes each shift to Node at once, so a client-side redirect loses nothing. */
function shiftObserver() {
  const w = window as any;
  if (w.__shiftsInstalled) return;
  w.__shiftsInstalled = true;
  const origin = performance.timeOrigin;
  const rect = (r: DOMRectReadOnly | null) => r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null;
  const one = (el: Element) => {
    const classes = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}` : "";
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${classes}`;
  };
  const describe = (node: Node | null) => {
    if (!node) return { node: "(removed)", path: "", text: "" };
    const el = node.nodeType === 1 ? node as Element : node.parentElement;
    const chain: string[] = [];
    for (let at = el?.parentElement ?? null, n = 0; at && n < 4 && at !== document.body; at = at.parentElement, n++) chain.unshift(one(at));
    return { node: node.nodeType === 1 ? one(node as Element) : "#text", path: chain.join(" > "),
      text: (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80) };
  };
  try {
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as any[]) {
        try {
          w.__shiftPush?.({ at: origin + entry.startTime, value: entry.value, hadRecentInput: entry.hadRecentInput, url: location.pathname,
            scrollY: Math.round(scrollY), sources: (entry.sources ?? []).map((source: any) => ({ ...describe(source.node),
              previous: rect(source.previousRect), current: rect(source.currentRect) })) });
        } catch { /* the binding is gone while the document unloads */ }
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch { /* unsupported */ }
}

// ------------------------------------------------------------------------------------------------------------- run
type Shift = { at: number; value: number; hadRecentInput: boolean; url: string; scrollY: number; sources: unknown[] };
type Result = Target & { profile: ProfileName; finalPath: string; status: number | null; startedAt: number; scrollStartedAt: number | null;
  loadMs: number | null; cls: number; loadCls: number; scrollCls: number; shifts: Array<Shift & { sinceStartMs: number; phase: "load" | "scroll" }>;
  video: string | null; error?: string };

async function newContext(browser: Browser, profile: ProfileName, videoDir: string | null) {
  const context = await browser.newContext({ ...PROFILES[profile].context, baseURL: BASE,
    ...(videoDir ? { recordVideo: { dir: videoDir, size: PROFILES[profile].context.viewport } } : {}) });
  await context.addInitScript("globalThis.__name = globalThis.__name || (fn => fn);");
  await context.addInitScript(hosts => { Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: hosts } }); }, EMULATORS);
  await context.addInitScript(shiftObserver);
  return context;
}

async function signIn(context: BrowserContext, account: { email: string; password: string }) {
  const page = await context.newPage();
  await page.goto("/sign-in", { waitUntil: "load" });
  await page.locator("#email").fill(account.email);
  await page.getByText("Use a password", { exact: true }).click();
  await page.locator("#password").fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(url => !url.pathname.startsWith("/sign-in"), { timeout: 30_000 });
  await page.waitForLoadState("networkidle").catch(() => undefined);
  const video = page.video();
  await page.close();
  if (video) await video.delete().catch(() => undefined);
}

/** Waits until nothing moved and no request finished for `quietMs`, up to `maxMs`. */
async function settle(page: Page, shifts: Shift[], maxMs: number, quietMs = 2500) {
  const until = Date.now() + maxMs;
  let lastActivity = Date.now();
  let inflight = 0;
  const onRequest = () => { inflight++; lastActivity = Date.now(); };
  const onDone = () => { inflight = Math.max(0, inflight - 1); lastActivity = Date.now(); };
  page.on("request", onRequest); page.on("requestfinished", onDone); page.on("requestfailed", onDone);
  let seenShifts = shifts.length;
  while (Date.now() < until) {
    await page.waitForTimeout(250);
    if (shifts.length !== seenShifts) { seenShifts = shifts.length; lastActivity = Date.now(); }
    if (inflight === 0 && Date.now() - lastActivity >= quietMs) break;
  }
  page.off("request", onRequest); page.off("requestfinished", onDone); page.off("requestfailed", onDone);
}

async function measure(context: BrowserContext, profile: ProfileName, target: Target, videoOut: string | null): Promise<Result> {
  const shifts: Shift[] = [];
  const page = await context.newPage();
  await page.exposeBinding("__shiftPush", (_source, shift: Shift) => { shifts.push(shift); });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.clearBrowserCache");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
  if (PROFILES[profile].cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: PROFILES[profile].cpu });
  const result: Result = { ...target, profile, finalPath: "", status: null, startedAt: Date.now(), scrollStartedAt: null, loadMs: null,
    cls: 0, loadCls: 0, scrollCls: 0, shifts: [], video: null };
  try {
    const response = await page.goto(target.path, { waitUntil: "load", timeout: 90_000 });
    result.status = response?.status() ?? null;
    result.loadMs = Date.now() - result.startedAt;
    await settle(page, shifts, 30_000);
    // Then down the page, a screen at a time, as a reader scrolls: what arrives below the first screen moves too.
    result.scrollStartedAt = Date.now();
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const step = PROFILES[profile].context.viewport.height * 0.8;
    for (let y = step; y < height + step; y += step) {
      await page.evaluate(top => window.scrollTo(0, top), y);
      await page.waitForTimeout(500);
    }
    await settle(page, shifts, 10_000, 1500);
  } catch (error) {
    result.error = (error as Error).message.split("\n")[0];
  }
  result.finalPath = new URL(page.url()).pathname;
  for (const shift of shifts) {
    const phase = result.scrollStartedAt && shift.at >= result.scrollStartedAt ? "scroll" : "load";
    result.shifts.push({ ...shift, sinceStartMs: Math.round(shift.at - result.startedAt), phase });
  }
  const counted = result.shifts.filter(shift => !shift.hadRecentInput);
  const sum = (list: typeof counted) => Math.round(list.reduce((total, shift) => total + shift.value, 0) * 10_000) / 10_000;
  result.cls = sum(counted);
  result.loadCls = sum(counted.filter(shift => shift.phase === "load"));
  result.scrollCls = sum(counted.filter(shift => shift.phase === "scroll"));
  const video = page.video();
  await cdp.detach().catch(() => undefined);
  await page.close();
  if (video && videoOut) {
    fs.mkdirSync(path.dirname(videoOut), { recursive: true });
    await video.saveAs(videoOut);
    await video.delete().catch(() => undefined);
    result.video = path.relative(OUT, videoOut);
  }
  return result;
}

const slug = (target: Target) => `${target.account ? `${target.account}-` : ""}${target.route.replace(/^\//, "").replace(/[^A-Za-z0-9]+/g, "-") || "home"}`;

async function runProfile(browser: Browser, profile: ProfileName): Promise<Result[]> {
  const results: Result[] = [];
  const videoTmp = VIDEO ? path.join(OUT, ".video-tmp", profile) : null;
  const contexts = new Map<string, BrowserContext>();
  const contextFor = async (account: string | null) => {
    const key = account ?? "";
    if (!contexts.has(key)) {
      const context = await newContext(browser, profile, videoTmp);
      if (account) {
        const credentials = seed.accounts?.[account];
        if (!credentials) throw new Error(`No account "${account}" in the seed`);
        await signIn(context, credentials);
      }
      contexts.set(key, context);
    }
    return contexts.get(key)!;
  };
  for (const target of targets()) {
    const context = await contextFor(target.account);
    const videoOut = VIDEO ? path.join(OUT, "videos", profile, `${slug(target)}.webm`) : null;
    const result = await measure(context, profile, target, videoOut);
    results.push(result);
    console.log(`${profile.padEnd(7)} ${(target.account ?? "-").padEnd(8)} ${target.route.padEnd(36)} → ${result.finalPath.slice(0, 40).padEnd(40)} `
      + `CLS ${result.cls.toFixed(4)} (load ${result.loadCls.toFixed(4)}, scroll ${result.scrollCls.toFixed(4)}) shifts ${result.shifts.length}`
      + `${result.error ? `  ERROR ${result.error}` : ""}`);
  }
  for (const context of contexts.values()) await context.close();
  return results;
}

function markdown(results: Result[]) {
  const lines = ["# Layout shifts, first visit on slow 4G, cache off", "", `- Base: ${BASE}`, `- Run: ${new Date().toISOString()}`,
    "- Phone: 390x844, DPR 3, CPU 4x slower. Desktop: 1280x900. Both: 150 ms, 1.6 Mbps down, 750 kbps up; cache disabled.",
    "- CLS here is the sum of every shift without recent input (load, then scrolled a screen at a time to the bottom).", "",
    "| Profile | Visitor | Route | Final path | CLS | Load | Scroll | Shifts |", "|---|---|---|---|---:|---:|---:|---:|"];
  for (const result of [...results].sort((a, b) => b.cls - a.cls)) {
    lines.push(`| ${result.profile} | ${result.account ?? "signed out"} | \`${result.route}\` | \`${result.finalPath.slice(0, 48)}\` | ${result.cls.toFixed(4)} `
      + `| ${result.loadCls.toFixed(4)} | ${result.scrollCls.toFixed(4)} | ${result.shifts.length}${result.error ? ` (error: ${result.error})` : ""} |`);
  }
  lines.push("", "## Each shift", "");
  for (const result of results.filter(r => r.shifts.length)) {
    lines.push(`### ${result.profile} · ${result.account ?? "signed out"} · \`${result.route}\``, "");
    for (const shift of result.shifts) {
      lines.push(`- ${shift.sinceStartMs} ms (${shift.phase}${shift.hadRecentInput ? ", after input" : ""}, scrollY ${shift.scrollY}) value ${shift.value.toFixed(4)} on \`${shift.url}\``);
      for (const source of shift.sources as Array<{ node: string; path: string; text: string; previous: unknown; current: unknown }>) {
        lines.push(`  - \`${source.path ? `${source.path} > ` : ""}${source.node}\` "${source.text.slice(0, 50)}" ${JSON.stringify(source.previous)} → ${JSON.stringify(source.current)}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n");
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: BLOCK_OUTSIDE_HOSTS, env: BROWSER_ENV });
  const profiles: ProfileName[] = PROFILE_ARG === "both" ? ["phone", "desktop"] : [PROFILE_ARG as ProfileName];
  const results = (await Promise.all(profiles.map(profile => runProfile(browser, profile)))).flat();
  await browser.close();
  fs.rmSync(path.join(OUT, ".video-tmp"), { recursive: true, force: true });
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2));
  fs.writeFileSync(path.join(OUT, "summary.md"), markdown(results));
  const shifted = results.filter(result => result.cls > 0);
  console.log(`\n${results.length} loads, ${shifted.length} with a layout shift → ${path.relative(process.cwd(), OUT)}/summary.md`);
}

main().catch(error => { console.error(error); process.exit(1); });
