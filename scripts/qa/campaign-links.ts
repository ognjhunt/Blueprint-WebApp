/** Loopback only. Run with tsx against a prerendered build with website analytics on. */
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { once } from "node:events";
import express from "express";
import { chromium, expect } from "@playwright/test";
import { buildMeasurementReport } from "../../server/utils/measurementReport";
import { storedEvents } from "../../server/utils/measurementRows";
import { landingExample } from "../../client/src/lib/campaignTags";
import { adRegistry, pilotAdSet, pilotCampaign, CHECK_AD_NOTICE } from "../../client/src/lib/paidSource";
import type { VisitContext, ClientMeasurement } from "../../client/src/lib/measurementContract";

const root = resolve(process.env.CLIENT_BUILD || "dist/public");
const checks: (VisitContext & { checkAdNotice: string })[] = [];
const events: ClientMeasurement[] = [];
const app = express();
app.use(express.json());
app.get("/", (req, res) => {
  const key = landingExample(new URL(req.url, "http://localhost").search);
  res.sendFile(resolve(root, key && key !== "generic" ? "../home-" + key + ".html" : "index.html"));
});
app.get("/api/csrf", (_req, res) => res.json({ csrfToken: "local" }));
app.post("/api/measurement", (req, res) => {
  events.push(...storedEvents(req.body) as unknown as ClientMeasurement[]);
  res.sendStatus(204);
});
app.post("/api/job-check", (req, res) => {
  checks.push(JSON.parse(req.get("x-fullshift-visit") || "null"));
  res.json({ kind: "packing_kitting", related: true, goal: "output", question: null,
    approach: "Check the variation.", capability: "handle these items", facts: { steps: ["Move items"],
      constraints: [], quantities: [], exceptions: [], bottlenecks: [], secondary: [], future: [], retained: null } });
});
app.use("/api", (_req, res) => res.json({ companies: [], items: [], questions: [], available: true }));
app.use(express.static(root, { setHeaders: res => res.setHeader("Cache-Control", "no-store") }));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address !== "string");
const origin = "http://127.0.0.1:" + address.port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--disable-background-networking"] });
const issues: string[] = [];
const from = ["fb", "ig", "th", "wa"];
const placements = ["facebook_mobile_feed", "instagram_reels", "threads_feed", "whatsapp_status"];
const link = (i: number) => {
  const { id, example } = adRegistry[i];
  const params = new URLSearchParams({ utm_source: from[i], utm_medium: "paid_social", utm_campaign: pilotCampaign,
    utm_content: id, utm_term: pilotAdSet, utm_placement: placements[i], fbclid: "omit-this-click-id" });
  if (example === "pick") params.set("fs_example", example);
  return origin + "/?" + params;
};
const phone = async (width: number, height: number) => {
  const p = await browser.newPage({ timezoneId: "Europe/London", viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
  p.on("pageerror", err => issues.push(err.message));
  await p.route("**/*", route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    issues.push("Unexpected external request");
    return route.abort();
  });
  p.setDefaultTimeout(12000);
  return p;
};
try {
  // Each visit uses the same tab. The second link must not inherit the first ad.
  const page = await phone(393, 852);
  for (const [i, ad] of adRegistry.entries()) {
    await page.goto(link(i), { waitUntil: "domcontentloaded" });
    await expect(page.locator("#root")).toHaveAttribute("data-home-example", ad.example);
    if (!i) {
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("checkbox", { name: /Website analytics/ }).check();
      await page.getByRole("button", { name: "Save preferences" }).click();
    }
    await expect.poll(() => events.filter(e => e.name === "page_view" && e.page === "home" && e.tags?.ad === ad.id).length).toBe(1);
    await page.locator(".hero-box textarea").fill("Our team moves different items from one bin to another on two shifts every day.");
    await page.locator(".hero-box button[type=submit]").click();
    await expect.poll(() => checks.length).toBe(i + 1);
    const visit = checks[i];
    assert(visit.analytics && !visit.marketing && visit.checkAdNotice === CHECK_AD_NOTICE);
    assert.equal(visit.tags?.ad, ad.id);
    assert.equal(visit.tags?.placement, placements[i]);
    assert.equal(visit.tags?.source, from[i]);
    await expect(page.locator(".dj-updates").first()).toBeVisible();
    assert.equal(await page.locator(".dj-updates input[name=email]").first().inputValue(), "");
    console.log(ad.label, "passed with no email");
  }
  assert.equal(new Set(checks.map(c => c.visitor)).size, 1);
  assert.equal(new Set(checks.map(c => c.session)).size, adRegistry.length);
  assert(!JSON.stringify([events, checks]).includes("omit-this-click-id"));
  assert(!JSON.stringify([events, checks]).includes("Our team"));
  // Replay the captured browser events through the dashboard aggregator.
  // Server-owned outcomes are tested separately with the local Firestore fixture.
  const now = Date.now();
  const report = buildMeasurementReport({ now, days: 7, truncated: false,
    events: events.map((event, i) => ({ ...event, at: now - events.length + i })) });
  assert.equal(report.analysis.journey.ads.length, adRegistry.length);
  for (const ad of adRegistry) {
    const row = report.analysis.journey.ads.find(group => group.ad === ad.id);
    assert(row && row.sessions === 1 && row.viewed === 1 && row.typed === 1 && row.clicked === 1 &&
      row.requested === 0 && row.verified === 0, JSON.stringify(row));
  }
  console.log("Dashboard aggregation passed for four browser sessions without email");
  await page.context().close();

  const failures: string[] = [];
  for (const [width, height, slow] of [[320,568], [375,667], [390,720], [430,760], [768,1024], [393,852,1], [393,852,1], [393,852,1]]) {
    const p = await phone(width, height);
    const client = await p.context().newCDPSession(p);
    if (slow) {
      await client.send("Network.enable");
      await client.send("Network.emulateNetworkConditions", { offline: false, latency: 140, downloadThroughput: 187500, uploadThroughput: 90000 });
      await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    await p.addInitScript(() => {
      const results = { cls: 0, before: 0 };
      Object.assign(window, { results });
      new PerformanceObserver(entries => {
        for (const e of entries.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[])
          if (!e.hadRecentInput) results.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
      const timer = setInterval(() => {
        const button = document.querySelector(".hero-box button[type=submit]");
        if (button && !document.querySelector(".ms-measure-notice")) results.before = button.getBoundingClientRect().top;
        else if (button) clearInterval(timer);
      }, 20);
    });
    await p.goto(link(2), { waitUntil: "domcontentloaded", timeout: 45000 });
    await p.getByRole("button", { name: "Settings", exact: true }).waitFor({ timeout: 45000 });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(450);
    const metrics = await p.evaluate(() => {
      const button = document.querySelector(".hero-box button[type=submit]")!.getBoundingClientRect();
      const notice = document.querySelector(".ms-measure-notice")!.getBoundingClientRect();
      const { before, cls } = (window as any).results;
      return { cls: Number(cls.toFixed(4)), moved: before ? Math.round(button.top - before) : null,
        clearance: Math.floor(notice.top - button.bottom), overflow: document.documentElement.scrollWidth > innerWidth };
    });
    console.log(width, height, metrics);
    if (metrics.cls > 0.1 || metrics.overflow || metrics.clearance < 0 || (slow && metrics.moved !== 0)) failures.push(JSON.stringify({ width, height, ...metrics }));
    if (process.env.QA_SCREENSHOT_DIR) await p.screenshot({ path: resolve(process.env.QA_SCREENSHOT_DIR, "notice-" + width + ".png") });
    await p.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(p.locator(".ms-measure-notice")).toHaveCount(0);
    await p.context().close();
  }
  assert.deepEqual(issues, []);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
  server.close();
}
