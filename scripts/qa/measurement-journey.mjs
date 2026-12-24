/**
 * Exercise the built client without a server, accounts or network traffic.
 * Build with VITE_FULLSHIFT_ANALYTICS=on. Optional CHROMIUM_PATH points to a system browser.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import { chromium, expect } from "@playwright/test";

const root = resolve("dist/public");
const origin = "https://tryblueprint.io";
const ad = "123456789012345678";
const url = origin + "/?utm_source=meta&utm_medium=paid_social&utm_campaign=123456789&utm_content=" + ad + "&utm_term=1234567&fbclid=discardme";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
async function exercise(width, mode) {
  const context = await browser.newContext({ timezoneId: "Europe/London", viewport: { width, height: 844 }, serviceWorkers: "block" });
  const events = [], checks = [], vendors = [], pageErrors = [];
  await context.route("**/*", async route => {
    const request = route.request();
    const { origin: site, pathname } = new URL(request.url());
    if (site !== origin || pathname === "/measurement/meta-frame") {
      vendors.push(site + pathname);
      return route.abort();
    }
    if (pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fake" } });
    if (pathname === "/api/measurement") {
      // One request holds a flush of events, each with the visit's fields.
      const { events: batch, id: _flush, ...visit } = request.postDataJSON();
      for (const event of batch) events.push({ event: { ...visit, ...event }, referer: request.headers().referer });
      return route.fulfill({ status: 204 });
    }
    if (pathname === "/api/job-check") {
      checks.push(request.headers()["x-fullshift-visit"]);
      return route.fulfill({ json: { capability: "stack boxes", question: "Which sizes?" } });
    }
    if (request.method() === "GET") {
      const resource = pathname === "/" ? "index.html" : pathname === "/post" ? "app-shell.html" : pathname.slice(1);
      const file = resolve(root, resource);
      if (file.startsWith(root + sep) && existsSync(file) && !file.endsWith("/")) return route.fulfill({ path: file });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  if (mode === "gpc") await context.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", err => pageErrors.push(err.message.slice(0, 130)));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const box = page.locator(".hero-box textarea").first();
  await expect(box).toBeVisible();
  const choose = page.getByRole("button", { name: "Settings", exact: true });
  if (mode !== "gpc") await expect(choose).toBeVisible();
  else await expect(choose).toHaveCount(0);
  assert.equal(events.length, 0);
  if (mode === "decline") await page.getByRole("button", { name: "Decline", exact: true }).click();
  if (mode === "accept") {
    if (process.env.QA_SCREENSHOT_DIR) await page.screenshot({ path: resolve(process.env.QA_SCREENSHOT_DIR, "notice-" + width + ".png") });
    await choose.click();
    const choices = page.getByRole("dialog").getByRole("checkbox");
    await expect(choices.first()).not.toBeChecked();
    await choices.first().check();
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect.poll(() => events.length).toBeGreaterThan(0);
  }
  await box.fill("Stack privatecartons from a conveyor onto pallets in our Ohio warehouse for two shifts every weekday.");
  await page.locator(".hero-box").getByRole("button", { name: "Check my job" }).first().click();
  await expect.poll(() => checks.length).toBe(1);
  await expect(page.getByText("Which sizes?", { exact: false }).first()).toBeVisible();
  if (mode === "accept") {
    const record = JSON.parse(checks[0]);
    assert.equal(record.tags.ad, ad);
    assert.equal(record.page, "post");
    assert.equal(record.session, events[0].event.session);
    await expect.poll(() => events.map(({ event }) => event.name)).toContain("check_result");
    for (const name of ["click", "check_clicked", "job_typing"]) assert(events.some(row => row.event.name === name), name);
    for (const page of ["home", "post"]) assert(events.some(row => row.event.name === "page_view" && row.event.page === page), page);
    assert(events.every(row => !row.referer && row.event.x === undefined && row.event.marketing === false));
    assert.doesNotMatch(JSON.stringify([checks, events]), /privatecartons|discardme|Which sizes/);
  } else {
    assert.equal(checks[0], undefined);
    assert.equal(events.length, 0);
  }
  assert.deepEqual(vendors, []);
  assert.deepEqual(pageErrors, []);
  console.log("Passed", width, mode, events.map(row => row.event.name).join(", "));
  await context.close();
}
try {
  await exercise(390, "accept");
  await exercise(1280, "accept");
  await exercise(390, "decline");
  await exercise(1280, "gpc");
} finally {
  await browser.close();
}
