// Lane F: read-only look at the live public pages. Run: node e2e/qa-stress/F-public-pages.mjs
import { chromium } from "@playwright/test";
const OUT = "test-results/F";
const base = "https://tryblueprint.io";
const browser = await chromium.launch();
const report = {};
for (const [name, w, h] of [["390", 390, 844], ["1280", 1280, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  for (const path of ["/", "/post", "/jobs"]) {
    const page = await ctx.newPage();
    const errs = [];
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
    page.on("pageerror", (e) => errs.push(`pageerror: ${e.message.slice(0, 200)}`));
    page.on("requestfailed", (r) => errs.push(`requestfailed: ${r.url().slice(0, 100)} ${r.failure()?.errorText}`));
    const t0 = Date.now();
    const resp = await page.goto(base + path, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => ({ status: () => "ERR " + e.message }));
    const slug = (path === "/" ? "home" : path.slice(1)) + "-" + name;
    await page.screenshot({ path: `${OUT}/${slug}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    report[slug] = { status: resp.status(), ms: Date.now() - t0, horizontalOverflowPx: overflow, console: errs };
    await page.close();
  }
  await ctx.close();
}
// sample videos on /jobs
for (const [name, w, h] of [["390", 390, 844], ["1280", 1280, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(base + "/jobs", { waitUntil: "networkidle" });
  const cards = page.locator("article, [data-testid*='sample']");
  const buttons = page.getByRole("button", { name: /play/i });
  const n = await buttons.count();
  report["videos-" + name] = { playButtons: n, items: [] };
  for (let i = 0; i < n; i++) {
    const b = page.getByRole("button", { name: /play/i }).first();
    const label = await b.getAttribute("aria-label");
    await b.scrollIntoViewIfNeeded();
    await b.click();
    await page.waitForTimeout(5000);
    const frame = page.locator("iframe").last();
    const src = await frame.getAttribute("src").catch(() => null);
    const fh = page.frameLocator("iframe").last();
    const text = await fh.locator("body").innerText({ timeout: 3000 }).catch(() => "(frame unreadable)");
    const unavailable = /unavailable|error|not available/i.test(text);
    await page.screenshot({ path: `${OUT}/jobs-video-${name}-${i + 1}.png` });
    report["videos-" + name].items.push({ i: i + 1, label, iframeSrc: src && src.slice(0, 80), frameText: text.slice(0, 120).replace(/\n/g, " | "), unavailable });
  }
  await ctx.close();
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
