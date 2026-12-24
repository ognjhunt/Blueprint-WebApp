/** Offline V1 browser regression suite. No service, network traffic, real signups or model calls. */
import { chromium, expect } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import assert from "node:assert/strict";

const root = resolve(process.env.CLIENT_BUILD || "dist/public");
const origin = "https://preview.invalid";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--disable-background-networking"] });
const task = "Move sealed cartons from the conveyor to pallets every shift. The sizes vary.";
const email = "review@example.test";
async function journey(mode, width, height) {
  const context = await browser.newContext({ timezoneId: "Europe/London", viewport: { width, height }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", offline: true, serviceWorkers: "block" });
  const events = [], visits = [], issues = [], requests = [];
  const city = ["checked", "late-direct"].includes(mode) ? "San José" : undefined;
  let checks = 0, verifications = 0;
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url()), path = url.pathname;
    if (url.origin !== origin || path.startsWith("/measurement/")) {
      issues.push("external resource");
      return route.abort();
    }
    if (path === "/api/measurement") {
      const { events: batch, id: _flush, ...visit } = request.postDataJSON();
      events.push(...batch.map(event => ({ ...visit, ...event })));
      return route.fulfill({ status: 204 });
    }
    if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (path === "/api/public/job-offers") return route.fulfill({ json: { companies: [] } });
    if (path === "/api/job-check" || path.startsWith("/api/task-updates/")) {
      visits.push(JSON.parse(request.headers()["x-fullshift-visit"] ?? "null"));
      if (path === "/api/job-check") {
        checks++;
        return route.fulfill({ json: { kind: "palletizing", related: true, goal: "output",
          approach: "Test different carton sizes at the conveyor.", capability: "handle these cartons",
          question: null, facts: { steps: ["Move sealed cartons"], constraints: [], quantities: [], exceptions: ["The sizes vary."],
            bottlenecks: [], secondary: [], future: [], retained: null } } });
      }
      requests.push(request.postDataJSON());
      if (path.endsWith("/verify")) {
        if (++verifications === 1) return route.fulfill({ status: 400, json: { ok: false } });
        return route.fulfill({ json: { ok: true, editToken: "fixture" } });
      }
      return route.fulfill({ json: { ok: true } });
    }
    if (path.startsWith("/api/")) return route.fulfill({ json: { items: [], questions: [], available: true } });
    if (request.method() !== "GET") return route.abort();
    for (const dir of [root, resolve("client/public")]) {
      const file = resolve(dir, path === "/" || path === "/post" ? "index.html" : path.slice(1));
      if (file.startsWith(dir + sep) && existsSync(file)) return route.fulfill({ path: file });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  const page = await context.newPage();
  page.on("pageerror", error => issues.push(error.name));
  page.setDefaultTimeout(6000);
  const snap = async name => {
    if (process.env.QA_SCREENSHOT_DIR && mode === "checked") {
      await page.screenshot({ path: resolve(process.env.QA_SCREENSHOT_DIR, "V1-" + name + ".png"), animations: "disabled" });
    }
  };
  const ad = mode === "checked" ? "120252725030760564" : mode === "example" ? "6789123456" : "120252725164200564";
  const hint = mode === "example" ? "&fs_example=pick" : "";
  await page.goto(origin + "/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=" + ad + hint + "&utm_term=120252725030750564");
  const choose = page.getByRole("button", { name: "Settings", exact: true });
  const accept = async () => {
    await choose.click();
    await page.getByRole("dialog").getByRole("checkbox").first().check();
    await page.getByText("Save preferences", { exact: true }).click();
  };
  await expect(choose).toBeVisible();
  const lead = mode === "checked" ? "Stack cases" : mode === "example" ? "Pick items" : "Pack orders";
  await expect(page.locator(".hero-starter").first()).toContainText(lead);
  await expect(page.locator(".clip-card .bare-example-name:visible")).toContainText(lead);
  await expect(page.locator(".hero-box textarea")).toHaveValue("");
  if (mode === "decline") {
    await page.getByRole("button", { name: "Decline", exact: true }).click();
    const box = page.locator(".hero-box textarea");
    await box.fill(task);
    await page.locator(".hero-box input[type=file]").setInputFiles("client/public/example-clips/palletize.mp4");
    await expect(page.getByRole("button", { name: "Remove video" })).toBeVisible();
    const preview = page.getByRole("button", { name: /Preview video/ });
    await preview.click();
    await expect(page.getByRole("dialog", { name: "Video preview" })).toBeVisible();
    await page.getByRole("button", { name: "Close preview" }).click();
    await page.getByRole("button", { name: "Remove video" }).click();
    await expect(box).toHaveValue(task);
    await page.locator(".hero-box button[type=submit]").click();
    const form = page.locator(".dj-updates").first();
    await form.locator("input[name=email]").fill(email);
    await form.locator('[data-measure-target="email_updates"]').first().click();
    await expect(form.locator("input[name=code]")).toBeVisible();
    await expect(form.locator("input[name=reviewPermission]")).toHaveCount(0);
    for (const code of ["000000", "111111"]) {
      await form.locator("input[name=code]").fill(code);
      await form.locator('[data-measure-target="verify_email"]').click();
      if (code === "000000") await expect(form.getByRole("alert")).toBeVisible();
    }
    await expect(form.getByText("Email verified", { exact: true })).toBeVisible();
    assert.equal(requests.at(-1).reviewPermission, undefined);
    assert(visits.every(v => v === null));
    assert.deepEqual(events, []);
    assert.deepEqual(issues, []);
    console.log("Passed optional measurement declined, video preview and removal", width);
    await context.close();
    return;
  }
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Close menu" }).click();
  await expect(page.locator(".hero-starter")).toHaveCount(6);
  await expect(page.locator("main").getByRole("link", { name: "I deploy robots" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Example description" })).toBeVisible();
  await expect(page.locator(".hero-box-video")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const btn = page.locator(".hero-box button[type=submit]");
  await expect(btn).toBeInViewport({ ratio: 1 });
  assert.equal(events.length, 0);
  const late = mode === "late" || mode === "late-direct";
  const direct = mode.endsWith("direct");
  if (!late) await accept();
  if (direct) {
    await page.locator(".home-end a[href='/post']").first().click();
    await page.locator("#start-task").fill(task);
  } else {
    if (mode === "example") await page.locator(".hero-starter").first().click();
    else await page.locator(".hero-box textarea").fill(task);
    await btn.click();
  }
  await expect(page).toHaveURL(/\/post/);
  if (late) {
    assert.equal(events.length, 0);
    await accept();
  }
  const form = page.locator(".dj-updates").first();
  await form.waitFor({ state: "attached" });
  if (mode === "example") await page.locator(".dj-result-updates > summary").click();
  const address = form.locator("input[name=email]");
  await expect(address).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  const location = form.getByLabel("Job site city (optional)");
  await expect(location).toBeVisible();
  await expect(location).toHaveValue("");
  await snap("result");
  await address.scrollIntoViewIfNeeded();
  await expect.poll(() => events.some(e => e.name === "signup_shown")).toBe(true);
  await address.fill(email);
  if (city) await location.fill(city);
  if (mode === "checked") {
    await form.locator(".dj-match-fields > summary").click();
    const buttons = form.locator('[data-measure-target="email_updates"]');
    await expect(buttons).toHaveText(["Notify me when there’s a match", "Notify me when there’s a match"]);
    await buttons.last().click();
  } else await form.locator('[data-measure-target="email_updates"]').first().click();
  const code = form.locator("input[name=code]");
  await expect(code).toBeVisible();
  await snap("verify");
  if (mode === "checked") {
    await form.getByRole("button", { name: "Review answers or retry" }).click();
    await expect(location).toHaveValue(city);
    await address.fill(email);
    await form.locator('[data-measure-target="email_updates"]').first().click();
    await expect(code).toBeVisible();
    await expect.poll(() => events.some(e => e.name === "verification_retry")).toBe(true);
  }
  const credit = form.locator("input[name=reviewPermission]");
  await expect(credit).toBeVisible();
  await expect(credit).not.toBeChecked();
  if (mode === "checked") await credit.check();
  await code.fill("000000");
  await form.locator('[data-measure-target="verify_email"]').click();
  await expect(form.getByRole("alert")).toBeVisible();
  await code.fill("111111");
  await form.locator('[data-measure-target="verify_email"]').click();
  await expect(form.getByText("Email verified", { exact: true })).toBeVisible();
  await snap("verified");
  assert.equal(checks, mode === "example" || direct ? 0 : 1);
  assert.equal(verifications, 2);
  assert.equal(requests[0].reviewPermission, undefined);
  assert.equal(requests.at(-1).reviewPermission, mode === "checked" ? "facility-outcome-v1" : undefined);
  assert.equal(requests[0].city, city);
  assert.equal(requests.at(-1).request.city, city);
  await expect.poll(() => events.filter(e => e.name === "verification_started").length).toBe(1);
  assert.equal(visits.at(-1).tags.ad, ad);
  if (mode === "late") assert.equal(visits[0], null);
  for (const name of ["email_started", "verification_failed", mode === "example" ? "example_signup" : direct ? "direct_signup" : "result_signup"]) {
    assert(events.some(e => e.name === name), name);
  }
  if (mode === "checked") {
    const fields = form.locator(".dj-match-fields");
    if (!await fields.evaluate(el => el.open)) await fields.locator("summary").first().click();
    await fields.locator("select[name=role]").selectOption("responsible");
    await fields.getByText("Location and output", { exact: true }).click();
    await expect(location).toHaveValue(city);
    await location.fill("Austin");
    await form.getByRole("button", { name: "Save details" }).click();
    await expect(form.getByText("Your matching details are saved.")).toBeVisible();
    assert.equal(requests.at(-1).city, "Austin");
    assert.equal(requests.at(-1).details.role, "responsible");
  }
  assert(!page.url().includes("fs_example"));
  assert(!JSON.stringify([visits, events, requests]).includes("fs_example"));
  const measured = JSON.stringify([visits, events]);
  for (const value of [task, email, "San José", "Austin", "responsible", "facility-outcome-v1", '"000000"', '"111111"']) assert(!measured.includes(value));
  assert(!page.url().includes("Austin") && !decodeURIComponent(page.url()).includes("San José"));
  assert.deepEqual(issues, []);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("Passed", mode, width, events.map(e => e.name).join(", "));
  await context.close();
}
try {
  await journey("checked", 390, 844);
  await journey("direct", 375, 667);
  await journey("example", 320, 640);
  await journey("late", 412, 915);
  await journey("late-direct", 375, 667);
  await journey("decline", 360, 800);
} finally { await browser.close(); }
