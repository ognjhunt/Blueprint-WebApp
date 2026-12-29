import { expect, test, type Page } from "@playwright/test";
import { JOB_EXAMPLES, isUntouchedExample, jobExampleHref } from "../client/src/lib/jobExamples";
import { DESTINATION_PERMISSION, WAITLIST_VERSION } from "../client/src/lib/taskUpdates";
import { deployableSetups } from "../client/src/data/deployableSetups";
import { pickSitePlace } from "./helpers/sitePlace";

const example = (key: string) => jobExampleHref(JOB_EXAMPLES.find(job => job.key === key)!);
const slug = "c-12345678901234567890";
const editToken = "b".repeat(40) + "." + "c".repeat(64);
const waitlistPath = "/api/task-updates/waitlist";
const joined = (page: Page) => page.getByRole("heading", { name: "Thanks for your request!", exact: true });
// The box takes typing before the saved copy is checked; words typed before then are kept as the person's own and the link's
// example is not taken up (`takeUpSavedCopy`), so the check screen never opens. Type only once the link's words are in.
async function openExample(page: Page, key: string) {
  await page.goto(example(key));
  await expect(page.locator("#start-task")).toHaveValue(JOB_EXAMPLES.find(job => job.key === key)!.starter);
}

// Vite adds an eight-hex-digit cache key to its local dependency scripts. It can
// contain the fixture's monthly pay (4333) before the visitor has typed anything.
// Strip just that version, keeping the entire path, other queries and referrer.
function exposesPrivateData(url: URL, origin: string, script: boolean, referrer = "") {
  const localModule = script && url.origin === origin &&
    /^\/@fs\/.*\/work\/site-reliability\/vite-cache\/deps\/[^/]+\.js$/.test(url.pathname);
  const target = localModule && /^\?v=[a-f0-9]{8}$/.test(url.search)
    ? url.href.replace(url.search, "") : url.href;
  return /updates%40|19\.73|payAnHour|4333|0\.50/.test(target) || /job=|example=/.test(referrer);
}

test("a Vite version can contain 4333, while private URLs and referrers still fail", ({ baseURL }) => {
  const asset = "/@fs/project/work/site-reliability/vite-cache/deps/react.js";
  const version = "?v=ac4333ef";
  const check = (path: string, script = true, referrer = "") =>
    exposesPrivateData(new URL(path, baseURL), baseURL!, script, referrer);
  expect(check(asset + version)).toBe(false);
  expect(check(asset + version, false)).toBe(true);
  expect(check(asset + version, true, "/post?job=private")).toBe(true);
  expect(check("https://other.invalid" + asset + version)).toBe(true);
  expect(check("/api/job-check" + version)).toBe(true);
  expect(check(asset + "?v=4333")).toBe(true);
  expect(check(asset + "?data=" + version)).toBe(true);
  expect(check(asset + "?v=00000000&pay=4333")).toBe(true);
  expect(check(asset.replace("react", "4333") + version)).toBe(true);
});

async function fixtures(page: Page, origin: string, failFirstJoin = true) {
  const writes: { path: string; body: any }[] = [];
  const analytics: string[] = [], leaks: string[] = [];
  await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
  let fail = failFirstJoin;
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (/analytics|gtag|pixel/.test(path)) analytics.push(path);
    if (exposesPrivateData(url, origin, request.method() === "GET" && request.resourceType() === "script", request.headers().referer)) leaks.push(path);
    if (url.origin !== origin) return send({});
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      writes.push({ path, body });
      if (path === "/api/inbound-request") return send({ requestId: body.requestId, captureUrl: "/capture-upload/fixture.capture" }, 201);
      if (path === waitlistPath) {
        if (fail) { fail = false; return send({}, 503); }
        return send({ ok: true, editToken }, 202);
      }
      if (path === "/api/task-updates/request" || path === "/api/task-updates/verify") return send({}, 409);
      if (path.startsWith("/api/task-updates/")) return send({ ok: true });
      return send({}, 409);
    }
    if (path === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
    if (path === "/api/public/job-offers") {
      const kind = url.searchParams.get("kind");
      return send({ companies: kind === "unloading" || kind === "laundry_folding" ? [] : [{
        slug, name: kind === "packing_kitting" ? "Fixture Packing" : "Fixture Stacking", robots: ["arm"], pastWorkOfKind: 0,
        offer: { kinds: [kind], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
          terms: { sitePays: { kind: "by_robot", setUp: 200 }, fleet: [{ kind: "arm", rates: { hour: 18 } }],
            itemsPerHour: 60, siteProvides: [], afterPilot: "subscription" } },
      }] });
    }
    if (path.startsWith("/api/")) return send({ items: [], questions: [], state: "held" });
    return route.continue();
  });
  return { writes, analytics, leaks };
}

for (const destination of ["home", "post", "suggestion"]) {
  test(`an email link to ${destination} is private until a check and survives a retry`, async ({ page, baseURL }) => {
    const { writes } = await fixtures(page, baseURL!);
    const task = "Sort returned tools into bins and flag missing parts.";
    const emailLink = "a1".repeat(24);
    const fragment = new URLSearchParams({ "job-email": emailLink });
    if (destination === "suggestion") fragment.set("job", task);
    const escaped: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if ((url.pathname !== "/api/job-check" && request.postData()?.includes(emailLink)) ||
          url.search.includes(emailLink) || request.headers().referer?.includes(emailLink)) escaped.push(url.pathname);
    });
    await page.goto((destination === "home" ? "/" : "/post") + "#" + fragment);
    const box = page.locator(destination === "home" ? ".hero-box textarea" : "#start-task");
    if (destination === "suggestion") await expect(box).toHaveValue(task);
    else await box.fill(task);
    await expect(page.locator(destination === "home" ? "#home-check" : "#ai-notice")).toContainText("original email invitation");
    expect(writes).toEqual([]);
    expect(new URL(page.url()).hash).toBe("");
    await page.getByRole("button", { name: "Check my job" }).click();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => writes.length).toBe(2);
    for (const entry of writes) expect(entry).toMatchObject({ path: "/api/job-check", body: { task, emailLink } });
    expect(await page.evaluate(() => JSON.stringify([location.href, history.state, localStorage, sessionStorage]))).not.toContain(emailLink);
    expect(escaped).toEqual([]);
    await page.reload();
    await expect(page.locator("#start-task")).toBeAttached();
    expect(await page.evaluate(() => window.__jobEmailLink)).toBeUndefined();
  });
}

test("starting over drops an outreach link before a different job", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto("/post?job=Inspect+boxes+before+packing#job-email=" + "cd".repeat(24));
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  await page.locator("#start-task").fill("Move small plastic trays from a rack into the washer.");
  await expect(page.locator("#ai-notice")).toHaveCount(0);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0].body).not.toHaveProperty("emailLink");
});

for (const width of [1440, 390]) {
  test(`suggestions and private updates at ${width}px`, async ({ page, baseURL }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    const { writes, analytics, leaks } = await fixtures(page, baseURL!);
    const box = page.locator("#start-task");
    const evidence = page.getByRole("region", { name: "What robots can do today" });
    const open = page.getByLabel("Work email");
    for (const [key, source, pay] of [["palletize", "Tutor Intelligence", "19"], ["fold", "Weave Robotics", "17"], ["pack", "Ultra", "17"]]) {
      await page.goto(example(key));
      await expect(page.getByText(/Suggested from your link/)).toBeVisible();
      await expect(evidence).toContainText(source);
      expect(new URL(page.url()).search).toBe("");
      await expect(page.locator("#start-pay")).toHaveValue(pay);
      await expect(page.locator("#start-per-hour")).toHaveValue("");
      await expect(open).toBeVisible();
      await expect(page.getByText("Loading the companies…")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(key + ".png"), fullPage: true });
    }
    await expect(evidence).toContainText("set out");
    await expect(page.getByText("Enter your pace to compare costs.")).toBeVisible();
    await page.getByLabel("Pay an hour ($)").fill("25");
    await page.getByLabel("Orders an hour").fill("50");
    const band = page.locator("[data-estimate-band]");
    await expect(band).toContainText("$4,333");
    await expect(band).toContainText("$0.50");
    await page.getByLabel("Orders an hour").fill("");
    await expect(band).not.toContainText("Per order");
    await expect(band).not.toContainText("a year");
    await page.getByRole("button", { name: "Ask to meet Fixture Packing" }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(box).toBeFocused();
    await box.fill("Build mixed kits");
    await expect(evidence).toContainText("mixed kits");
    await expect(page.getByRole("button", { name: "Post a job", exact: true })).toBeVisible();
    await open.click();
    await page.getByText("Add a condition (optional)").click();
    await page.getByLabel("What would make").selectOption("pace");
    await page.getByLabel("Minimum good").fill("73");
    await box.fill("Stack cases on a pallet");
    await expect(evidence).toContainText("Tutor Intelligence");
    await expect(page.getByRole("button", { name: "Ask to meet Fixture Stacking" })).toBeVisible();
    await expect(page.locator("#start-pay")).toHaveValue("25");
    await box.fill("Unload trucks");
    await expect(evidence).toContainText("still open");
    await expect(page.getByText(/No offer is available/)).toBeVisible();
    expect(writes).toEqual([]);
    await open.focus();
    await expect(open).toBeFocused();
    await expect(page.getByLabel("What would make")).toBeHidden();
    await page.screenshot({ path: info.outputPath("email-only.png"), fullPage: true });
    await page.getByText("Add a condition (optional)").click();
    await expect(page.getByLabel("What would make")).toHaveValue("");
    await page.getByLabel("What would make").selectOption("price");
    const price = page.getByLabel("Maximum service price");
    await expect(price).toHaveValue("");
    await price.fill("19.73");
    await page.getByLabel("Work email").fill("updates@example.test");
    await page.getByLabel("Job state").selectOption("TX");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("updates.png"), fullPage: true });
    await price.press("Enter");
    await expect(page.getByRole("alert")).toContainText("try again");
    await expect(price).toHaveValue("19.73");
    await expect(page.getByLabel("Work email")).toHaveValue("updates@example.test");
    await page.getByRole("button", { name: "Get updates" }).click();
    await expect(joined(page)).toBeFocused();
    await expect(page.getByLabel("Work email")).toBeHidden();
    await expect(page.getByLabel("Verification code")).toHaveCount(0);
    await expect(page.locator("#start-email")).toBeHidden();
    await page.goto(example("pack"));
    // Owner, 2026-12-17 ("Remove the link"): an example link never replaces the visitor's own words and makes no copy
    // of its own; it is offered above the box, and the draft keeps its words and numbers across a reload.
    const offer = page.getByRole("button", { name: "Use this example", exact: true });
    await expect(offer).toBeVisible();
    await expect(box).toHaveValue("Unload trucks");
    await expect(page.getByText(/earlier draft|previous job/i)).toHaveCount(0);
    await page.reload();
    await expect(offer).toBeVisible();
    await expect(box).toHaveValue("Unload trucks");
    await expect(page.locator("#start-pay")).toHaveValue("25");
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => /^bp-site-capture:.*:[0-9a-f-]{36}$/.test(key)))).toEqual([]);
    expect(writes.map(w => w.path)).toEqual([waitlistPath, waitlistPath]);
    expect(writes[0].body).toEqual({ request: { kind: "unloading", task: "Unload trucks", source: "edited", email: "updates@example.test",
      state: "TX", consent: WAITLIST_VERSION, criterion: { barrier: "price", maximum: { value: 19.73, unit: "usd_robot_hour" } } } });
    expect(writes[1].body).toEqual(writes[0].body);
    expect({ analytics, leaks }).toEqual({ analytics: [], leaks: [] });
  });
}

for (const meet of [false, true]) test(`posting with meet=${meet} never subscribes`, async ({ page, baseURL }) => {
  const { writes, leaks } = await fixtures(page, baseURL!);
  await page.goto(example("pack"));
  await page.getByRole("button", { name: "Use this" }).click();
  await page.locator("#start-pay").fill("31.27");
  await page.locator("#start-per-hour").fill("50");
  if (meet) await page.getByRole("button", { name: "Ask to meet Fixture Packing" }).click();
  else {
    await expect(page.locator("#start-email")).toBeHidden();
    await page.getByRole("button", { name: "Post a job", exact: true }).click();
    await expect(page.locator("#start-post-heading")).toBeFocused();
  }
  await pickSitePlace(page, "Austin, TX");
  await page.locator("#start-email").fill("post@example.test");
  await page.getByRole("button", { name: meet ? "Post my job and ask to meet" : "Post my job", exact: true }).click();
  await expect(page).toHaveURL(/capture-upload\/fixture.capture/);
  expect(writes.map(w => w.path)).toEqual(["/api/inbound-request"]);
  expect(writes[0].body.jobNumbers).toEqual({ perHour: 50 });
  expect(JSON.stringify(writes)).not.toMatch(/31\.27|payAnHour|job=|example=|criterion|usd_item|task-updates/);
  expect(leaks).toEqual([]);
  const picked = await page.evaluate(() => sessionStorage.getItem("fs-picked-company:v1"));
  if (meet) expect(picked).toContain(slug);
  else expect(picked).toBeNull();
});


test("start over, return and reload keep update answers out of the draft", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto(example("pack"));
  const open = page.getByLabel("Work email");
  await open.click();
  await expect(page.getByText(/Suggested task/)).toBeVisible();
  await expect(page.locator("#start-location")).toBeHidden();
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  const box = page.locator("#start-task");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  await box.fill("Fold towels");
  await open.click();
  await expect(page.getByText(/Your own description/)).toBeVisible();
  await page.getByLabel("Work email").fill("private@example.test");
  await page.reload();
  await expect(box).toHaveValue("Fold towels");
  await expect(page.locator("#start-email")).toHaveValue("");
  await open.click();
  await expect(page.getByLabel("Work email")).toHaveValue("");
  expect(writes).toEqual([]);
});

test("a manual kind change clears the review and the stop code stays out of the address", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto(example("pack"));
  const open = page.getByLabel("Work email");
  await open.click();
  await page.getByText("Add a condition (optional)").click();
  await page.getByLabel("What would make").selectOption("step");
  await page.getByLabel("Which step?").fill("Seal the mailer");
  await page.getByRole("button", { name: /Change the kind of job/ }).click();
  await page.getByLabel("We read this as").selectOption("palletizing");
  await expect(page.locator("#start-pay")).toHaveValue("19");
  await expect(page.getByRole("region", { name: "What robots can do today" })).toContainText("Tutor Intelligence");
  await expect(page.getByRole("button", { name: "Ask to meet Fixture Stacking" })).toBeVisible();
  await open.click();
  await expect(page.getByText(/Edited suggestion/)).toBeVisible();
  await expect(page.getByLabel("What would make")).toHaveValue("");
  await page.getByRole("button", { name: "Ask to meet Fixture Stacking" }).click();
  await expect(page.getByRole("button", { name: "Post my job and ask to meet" })).toBeVisible();
  await page.route("**/api/task-updates/saved", route => {
    writes.push({ path: "/api/task-updates/saved", body: route.request().postDataJSON() });
    return route.fulfill({ json: { kind: "palletizing", task: "Stack cases on a pallet", state: "TX",
      criterion: { barrier: "step", step: "Seal the mailer" }, verified: true, until: Date.now() + 300 * 86400000 } });
  });
  await page.goto("/post#stop-updates");
  const token = "a".repeat(40) + "." + "b".repeat(64);
  await page.getByLabel("Stop code from your email").fill(token);
  await page.getByRole("button", { name: "Show my saved request" }).click();
  await expect(page.getByText("Stack cases on a pallet")).toBeVisible();
  await expect(page.getByText(/^Saved until /)).toBeVisible();
  expect(writes).toEqual([{ path: "/api/task-updates/saved", body: { token } }]);
  await page.getByRole("button", { name: "Stop updates and delete my request" }).click();
  await expect(page.getByText("Updates stopped and request deleted.")).toBeVisible();
  expect(page.url()).not.toContain(token);
  expect(writes).toEqual([{ path: "/api/task-updates/saved", body: { token } }, { path: "/api/task-updates/stop", body: { token } }]);
});

for (const width of [390, 1440]) test(`assess the steps and explain minimum billing at ${width}px`, async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width, height: 920 });
  const { writes, leaks } = await fixtures(page, baseURL!);
  await page.route("**/api/public/job-offers?*", route => route.fulfill({ json: { companies: [] } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Could a robot handle this task?");
  await page.screenshot({ path: info.outputPath("home.png") });
  await page.goto(example("palletize"));
  await page.locator("#start-week-hours").fill("10");
  await page.locator("#start-pay").fill("25");
  const outside = page.locator(".dj-not-joined");
  await expect(outside).toContainText("43 hours a month");
  await expect(outside).toContainText("at least 80");
  await expect(outside).toContainText("$1,120 to $1,440");
  await expect(outside).toContainText("$10,000");
  await expect(outside).toContainText("$37 more a month");
  await page.locator("#start-pay").fill("17");
  await expect(outside).toContainText("$383 more a month");
  await expect(page.getByLabel("Work email")).toBeVisible();
  await page.screenshot({ path: info.outputPath("minimum.png"), fullPage: true });
  const task = page.locator("#start-task"), report = page.locator(".dj-evidence");
  await task.fill("Pack one presorted T-shirt into a plastic mailer and seal the bag.");
  await expect(report).toContainText("one shirt laid flat");
  await page.locator("#start-per-hour").fill("40");
  await expect(report).toContainText("sustain 40");
  await task.fill("One to four glass bottles in a cardboard carton. Check order, insert slip, tape and label.");
  await page.locator("#start-per-hour").fill("200");
  await expect(report).toContainText("without breakage");
  await expect(report).toContainText("check the order, then insert the slip, then tape the carton, then apply the right label");
  await expect(report).toContainText("sustain 200");
  await expect(report).not.toContainText("shirt");
  await expect(page.getByLabel("Work email")).toBeVisible();
  await expect(page.locator(".dj-not-joined")).toBeVisible();
  await page.screenshot({ path: info.outputPath("carton.png"), fullPage: true });
  expect(writes).toEqual([]);
  expect(leaks).toEqual([]);
});

test("one email field is enough to confirm a suggested job and request a match", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!, false);
  await page.goto(example("fold"));
  await expect(page.locator("#start-email")).toBeHidden();
  await expect(page.locator("#start-location")).toBeHidden();
  await expect(page.getByLabel("Work email")).toBeVisible();
  const form = page.locator("form.dj-updates");
  await expect(form.locator("input:visible:not([type=checkbox]), textarea:visible, select:visible")).toHaveCount(3);
  await expect(form.getByRole("checkbox", { name: /monthly roundup/i })).not.toBeChecked();
  const city = form.getByLabel("Job site city (optional)");
  await expect(city).toBeVisible();
  await expect(city).toHaveValue("");
  await expect(city).toHaveJSProperty("required", false);
  const state = form.getByLabel("Job state (optional)");
  await expect(state).toBeVisible();
  await expect(state).toHaveValue("");
  await expect(state).toHaveJSProperty("required", false);
  const email = form.getByLabel("Work email");
  await expect(email).toHaveAttribute("required", "");
  await expect(email).not.toBeFocused();
  await email.fill("fold@example.test");
  expect(writes).toEqual([]);
  await email.press("Enter");
  await expect(joined(page)).toBeFocused();
  await expect(form.getByRole("status")).toHaveText("We’ll email you when we’ve verified a robot setup for your job. Past unsubscribes still apply.");
  expect(writes).toEqual([{ path: waitlistPath, body: { request: { email: "fold@example.test", kind: "laundry_folding",
    task: JOB_EXAMPLES.find(job => job.key === "fold")!.starter, source: "accepted", consent: WAITLIST_VERSION } } }]);
  const persisted = await page.evaluate(() => JSON.stringify([location.href, history.state, localStorage, sessionStorage]));
  expect(persisted).not.toContain("fold@example.test");
  expect(persisted).not.toContain(editToken);
});

test("a welcome email opens private matching answers only after a press", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  const token = "a".repeat(40) + "." + "d".repeat(64);
  const task = "Stack sealed cases on a pallet.";
  await page.route("**/api/task-updates/open-edit", route => {
    const request = route.request();
    const body = request.postDataJSON();
    writes.push({ path: "/api/task-updates/open-edit", body });
    expect(request.method()).toBe("POST");
    expect(request.headers().referer).toBeUndefined();
    return route.fulfill({ json: { kind: "palletizing", task, city: "Austin", state: "TX", editToken } });
  });
  await page.goto("/post#edit-updates=" + token);
  const open = page.getByRole("button", { name: "Open saved answers" });
  await expect(open).toBeVisible();
  expect(writes).toEqual([]);
  await expect(page.getByText(task)).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("");
  await open.click();
  await expect(page.getByRole("heading", { name: "Edit your saved answers" })).toBeFocused();
  await expect(page.getByText(task)).toBeVisible();
  await page.getByText("Location and output", { exact: true }).click();
  const city = page.getByLabel("Job site city (optional)");
  await expect(city).toHaveValue("Austin");
  await city.fill("Dallas");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("status")).toHaveText("Your answers were saved.");
  expect(writes).toEqual([
    { path: "/api/task-updates/open-edit", body: { token } },
    { path: "/api/task-updates/details", body: { token: editToken, city: "Dallas", state: "TX" } },
  ]);
  const persisted = await page.evaluate(() => JSON.stringify([location.href, history.state, localStorage, sessionStorage]));
  expect(persisted).not.toContain(token);
  expect(persisted).not.toContain(editToken);
});

for (const ask of [true, false]) {
  test(`a private match restores only the task after a choice, ask=${ask}`, async ({ page, baseURL }, info) => {
    const { writes, leaks, analytics } = await fixtures(page, baseURL!);
    await page.setViewportSize({ width: ask ? 390 : 1440, height: 880 });
    const task = "Stack sealed cases on a pallet.", token = "b".repeat(64);
    await page.route("**/api/task-updates/match", route => {
      expect(route.request().postDataJSON()).toEqual({ token });
      expect(route.request().headers().referer).toBeUndefined();
      return route.fulfill({ json: { task, kind: "palletizing", slug, company: "Fixture Stacking", summary: "$18 per robot-hour." } });
    });
    await page.goto("/post#review-match=" + token);
    const card = page.getByRole("region", { name: "A new offer for your task" });
    await expect(card).toContainText(task);
    await expect(card).toContainText("$18 per robot-hour");
    expect(new URL(page.url()).hash).toBe("");
    expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain(token);
    await expect(page.locator("#start-task")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("match.png") });
    await card.getByRole("button", { name: ask ? "Continue with Fixture Stacking" : "Edit and compare" }).press("Enter");
    await expect(page.locator("#start-task")).toHaveValue(task);
    const meeting = page.getByRole("button", { name: "Post my job and ask to meet" });
    if (ask) {
      await expect(meeting).toBeVisible();
      await expect(page.locator("#post-details")).toContainText("list your job publicly");
      await expect(page.locator("#start-pay")).toBeHidden();
      await expect(page.getByLabel("Work email")).toBeHidden();
    } else await expect(page.locator("#start-location")).toBeHidden();
    await page.locator("#start-task").fill("Fold clean laundry.");
    await expect(meeting).toBeHidden();
    await expect(page.locator("#start-pay")).toBeVisible();
    expect({ writes, leaks, analytics }).toEqual({ writes: [], leaks: [], analytics: [] });
  });
}

test("a plain outreach link opens results, and new explicit hours and pace replace old inputs", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto("/post?job=Pack+a+single+pre-sorted+T-shirt+into+a+poly+mailer+and+seal+it.");
  await expect(page.locator("#start-kind-read")).toContainText("Packing and kitting");
  await expect(page.locator(".dj-evidence")).toContainText("one shirt laid flat");
  await expect(page.getByLabel("Work email")).toBeVisible();
  await expect(page.locator("#start-location")).toBeHidden();
  await page.locator("#start-week-hours").fill("10");
  await page.locator("#start-per-hour").fill("40");
  await page.reload();
  await expect(page.locator("#start-week-hours")).toHaveValue("10");
  await page.locator("#start-task").fill("Pack a pre-sorted T-shirt in each mailer. 200 orders an hour, 80 hours a week.");
  await expect(page.locator("#start-per-hour")).toHaveValue("200");
  await expect(page.locator("#start-week-hours")).toHaveValue("80");
  await expect(page.locator(".dj-estimate")).toContainText("$5,893");
  await page.locator("#start-per-hour").fill("175");
  await page.reload();
  await expect(page.locator("#start-per-hour")).toHaveValue("175");
  expect(writes).toEqual([]);
});

test("example-only links and long tasks let the manager edit a private summary", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto("/contact/site-operator?example=pack");
  await expect(page.locator("#start-task")).toHaveValue(JOB_EXAMPLES[0].starter);
  const long = "Pack a pre-sorted T-shirt in each mailer. " + "Check size and color against the order. ".repeat(7);
  await page.locator("#start-task").fill(long);
  const brief = page.getByLabel("Description for private updates");
  await expect(brief).toHaveValue(/^Pack a pre-sorted/);
  await expect(brief).toHaveValue(long.trim());
  await brief.fill("Pack pre-sorted shirts into mailers.");
  await page.getByLabel("Work email").fill("test@example.test");
  await page.getByText("Add a condition (optional)").click();
  await page.getByLabel("What would make").selectOption("coverage");
  await page.getByRole("button", { name: "Get updates" }).click();
  await expect(page.getByLabel("Job state")).toBeFocused();
  expect(writes).toEqual([]);
  await page.getByLabel("Job state").selectOption("TX");
  await page.getByRole("button", { name: "Get updates" }).click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ task: "Pack pre-sorted shirts into mailers.", criterion: { barrier: "coverage" }, state: "TX" });
  expect(JSON.stringify(writes)).not.toContain("Check size");
  await expect(page.locator("#start-task")).toHaveValue(long);
});

test("an empty company search keeps the selected task and state for a private update", async ({ page, baseURL }, info) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/public/companies?*", route => route.fulfill({ json: { companies: [], total: 0, nextPage: null } }));
  await page.goto("/companies?kind=unloading&state=TX");
  const form = page.locator("form.dj-updates");
  await expect(form).toContainText("Unloading");
  await expect(form).toContainText("TX");
  await expect(form.getByLabel("Work email")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await form.screenshot({ path: info.outputPath("directory.png") });
  await form.getByLabel("Work email").fill("test@example.test");
  await form.getByLabel("Work email").press("Enter");
  await expect(form.getByRole("alert")).toContainText("try again");
  expect(writes).toEqual([{ path: waitlistPath, body: { request: { kind: "unloading", state: "TX", task: "Unloading",
    source: "accepted", email: "test@example.test", consent: WAITLIST_VERSION } } }]);
});

for (const width of [390, 1440]) test(`goal-aware home check and private criteria at ${width}px`, async ({ page, baseURL }, info) => {
  test.setTimeout(60000);
  const { writes, leaks } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width, height: 930 });
  await page.goto(example("palletize"));
  await page.locator("#start-week-hours").fill("10");
  await page.locator("#start-per-hour").fill("70");
  await page.goto("/");
  await page.route("**/api/job-check", route => route.fulfill({ status: 503 }));
  const words = "One person packs 300 pre-sorted T-shirts into mailers per eight-hour shift. We run five shifts a week and pay $25 an hour. Can we get to 350 per shift without adding staff?";
  await page.locator(".hero-box textarea").fill(words);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator("#start-task")).toHaveValue(words);
  await expect(page.locator("#start-task-from-link")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.locator("#start-task")).toBeHidden();
  await expect(page.locator(".dj-goals")).toHaveCount(0);
  await expect(page.locator(".dj-evidence")).toHaveCount(0);
  await expect(page.locator(".dj-company")).toHaveCount(0);
  const result = page.locator(".dj-goals-summary");
  for (const value of ["16.7%", "37.5", "43.75", "300", "350"]) await expect(result).toContainText(value);
  // An unavailable assessment must preserve the input without showing a hypothetical comparison.
  await expect(page.locator("#start-task")).toHaveValue(words);
  await expect(page.getByText("Compare costs")).toHaveCount(0);
  await expect(page.locator(".dj-estimate")).toHaveCount(0);
  const form = page.locator(".dj-updates");
  await expect(form).not.toContainText("$25");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("output.png"), fullPage: true });
  await page.locator(".dj-result-updates > summary").click();
  await expect(form.getByLabel("Minimum good units")).toHaveValue("43.75");
  await form.getByLabel("Work email").fill("orders@example.test");
  expect(writes).toEqual([]);
  await form.getByRole("button", { name: "Get updates" }).click();
  await expect(form.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request.criterion).toEqual({ barrier: "pace", minimum: { value: 43.75, unit: "good_units_hour" } });
  expect(writes[0].body.request.task).toContain("without adding staff");
  expect(JSON.stringify(writes)).not.toMatch(/\$25|payAnHour|4,333/);
  expect(leaks).toEqual([]);
});

test("exceptions stay in the alert and minor edits keep the unsent email and price", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto(example("fold"));
  const form = page.locator(".dj-updates");
  await form.getByLabel("Work email").fill("laundry@example.test");
  await form.getByText("Add a condition (optional)").click();
  await form.getByLabel("What would make").selectOption("price");
  await form.getByLabel("Maximum service price").fill("0.085");
  await form.getByLabel("Price unit").selectOption("usd_item");
  await form.getByLabel("Job state").selectOption("TX");
  await page.getByText("Add more about the job", { exact: true }).click();
  await page.locator("#start-detail-unusual").fill("Reject stained towels. Stack clean towels in piles of ten.");
  await page.locator("#start-task").fill("Fold clean bath towels.");
  await expect(form).toContainText("Reject stained towels");
  await expect(form).toContainText("piles of ten");
  await expect(form.getByLabel("Work email")).toHaveValue("laundry@example.test");
  await form.getByRole("button", { name: "Get updates" }).click();
  await expect(form.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ state: "TX", criterion: { maximum: { value: 0.085, unit: "usd_item" } } });
  expect(writes[0].body.request.task).toContain("Reject stained towels");
});

test("a custom job check shares just the screened task after a press and stays separate from alerts", async ({ page, baseURL }, info) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(example("fold"));
  await expect(page.locator("#start-task")).toHaveValue(JOB_EXAMPLES.find(job => job.key === "fold")!.starter);
  await expect(page.locator(".dj-thinking")).toHaveCount(0);
  const requests: unknown[] = [];
  await page.route("**/api/job-check", async route => {
    const req = route.request();
    requests.push({ body: req.postDataJSON(), referrer: req.headers().referer, source: req.headers()["x-job-check-source"] });
    if (requests.length === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { capability: "detect stains in a mixed batch",
      question: "What stains should trigger rejection?", kind: "laundry_folding" } });
  });
  const box = page.locator("#start-task");
  const work = "Fold towels. Reject stains and stack clean towels in tens.";
  await box.fill(work + " We pay $26.35 an hour.");
  await page.locator("#start-pay").fill("29.89");
  await page.getByLabel("Work email").fill("private@example.test");
  await expect(page.locator(".dj-advice")).not.toContainText(work);
  await expect(page.locator("#ai-notice")).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.getByRole("button", { name: "Check my job" }).press("Enter");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".dj-advice")).toContainText("What stains");
  const expected = { body: { consent: "job-advice-2026-12-29.1", task: work + " We pay $26.35 an hour." }, referrer: undefined };
  expect(requests).toEqual([{ ...expected, source: "post" }, { ...expected, source: "retry" }]);
  await expect(page.getByLabel("Work email")).toHaveValue("private@example.test");
  await page.screenshot({ path: info.outputPath("ai-review.png"), fullPage: true });
  await box.fill("Fold towels for private@example.test");
  await expect(page.locator(".dj-thinking")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("a reviewed constraint reaches AI and the private request, even after accepting the suggested category", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await openExample(page, "pack");
  await page.locator("#start-task").fill("One person packs 300 shirts in mailers per eight-hour shift. We pay $25 an hour. We need 350 per shift without hiring.");
  await page.getByLabel("Where do orders pile up").selectOption("Sealing and labeling");
  const preview = page.locator(".dj-updates");
  await expect(preview).toContainText("Sealing and labeling");
  await expect(page.locator(".dj-evidence")).toContainText("match the right label");
  const reviewed = "One person packs 300 shirts in mailers per eight-hour shift. We need 350 per shift without hiring. Where do orders pile up? Sealing and labeling.";
  expect(reviewed).not.toMatch(/25|pay/);
  const requests: string[] = [];
  await page.route("**/api/job-check", route => {
    requests.push(route.request().postDataJSON().task);
    return route.fulfill({ json: { kind: "sorting", capability: "seal and label the right orders",
      question: "Which label errors count as rejects?" } });
  });
  await page.getByRole("button", { name: "Check my job" }).click();
  await page.getByRole("button", { name: "Check as Sorting" }).click();
  await expect(page.locator(".dj-advice")).toContainText("Which label errors");
  const form = page.locator(".dj-updates");
  await form.getByLabel("Work email").fill("bottleneck@example.test");
  await form.getByRole("button", { name: "Get updates" }).click();
  await expect(form.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request.task).toEqual(reviewed);
  await page.getByLabel("Where do orders pile up").selectOption("Packing");
  await expect(preview).toContainText("pile up? Packing.");
  expect(requests).toEqual([reviewed.replace("We need", "We pay $25 an hour. We need")]);
});

test("hotel coverage and the chosen intervention survive an actual opt-in payload", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await openExample(page, "fold");
  const hotel = "Our housekeepers strip used sheets off king beds and put them in a laundry cart. Night shifts are hard to fill. We need coverage in Austin, Texas, on weekends.";
  await page.locator("#start-task").fill(hotel);
  await page.getByLabel("Who can step in").selectOption("No one until morning");
  const form = page.locator(".dj-updates");
  const condition = form.locator(".dj-preferences > summary");
  await expect(condition).toBeVisible();
  await expect(condition).toContainText("TX");
  await form.getByLabel("Work email").fill("hotel@example.test");
  await form.getByRole("button", { name: "Get updates" }).click();
  await expect(form.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request.state).toBe("TX");
  expect(writes[0].body.request.task).toContain(hotel);
  expect(writes[0].body.request.task).toContain("No one until morning");
});

test("a service cap reaches AI and no avoidable hours means no replacement savings", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await openExample(page, "pack");
  await page.locator("#start-task").fill("Pack boxes at 50 orders per hour. We pay $25 an hour. We would pay up to $18 an hour for a robot. We want lower costs.");
  await page.getByLabel("How many paid hours").selectOption("None");
  await expect(page.locator("#start-pay")).toHaveValue("25");
  await expect(page.locator(".dj-estimate")).toContainText("wage savings are $0");
  await expect(page.locator(".dj-estimate")).not.toContainText("break even");
  await expect(page.locator(".dj-company-saving")).not.toContainText("save");
  let sent = "";
  await page.route("**/api/job-check", route => {
    sent = route.request().postDataJSON().task;
    return route.fulfill({ status: 503 });
  });
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect.poll(() => sent).toContain("Pack boxes");
  expect(sent).toContain("We pay $25 an hour. We would pay up to $18 an hour for a robot.");
  const form = page.locator(".dj-updates");
  const emailToggle = form.locator(".dj-result-updates > summary");
  await expect(emailToggle).toBeVisible();
  // The fallback uses a filled button. The form’s ordinary link color would hide its text.
  expect(await emailToggle.evaluate(el => {
    const style = getComputedStyle(el);
    return style.color !== style.backgroundColor;
  })).toBe(true);
  await expect(form.getByLabel("How would you prefer to pay?")).toBeVisible();
  await expect(form.getByLabel("What would help you decide?")).toBeVisible();
  await emailToggle.click();
  await expect(form.getByLabel("Maximum service price")).toHaveValue("18");
  await form.getByLabel("Work email").fill("cost@example.test");
  await form.getByRole("button", { name: "Get updates" }).click();
  await expect(form.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request.criterion).toEqual({ barrier: "price", maximum: { value: 18, unit: "usd_robot_hour" } });
  expect(JSON.stringify(writes[0].body)).not.toContain("25");
});

test("the matching directory keeps the current draft private and never carries it to a different category", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.route("**/api/public/companies?*", route => route.fulfill({ json: { companies: [], total: 0, nextPage: null } }));
  await openExample(page, "pack");
  await page.locator("#start-task").fill("Pack six glass bottles into each carton. Reject chipped bottles. We pay $22 an hour. We need 80 orders an hour.");
  await page.getByLabel("Where do orders pile up").selectOption("Sealing and labeling");
  await expect(page.getByRole("navigation", { name: "Main navigation" }).locator('a[href="/companies"]')).toHaveCount(0);
  await page.goto("/companies");
  const form = page.locator(".dj-updates");
  await expect(form).toContainText("Reject chipped bottles");
  await expect(form).toContainText("Sealing and labeling");
  await expect(form).toContainText("At least 80");
  await expect(form).not.toContainText("$22");
  expect(page.url()).not.toContain("bottles");
  await page.goto("/companies?kind=unloading");
  await expect(form).toContainText("Unloading");
  await expect(form).not.toContainText("bottles");
  expect(writes).toEqual([]);
});

test("a later AI category correction does not resubmit the original waitlist request", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await openExample(page, "pack");
  await page.locator("#start-task").fill("Pack customer returns by color into separate bins.");
  await page.locator("#start-per-hour").fill("62");
  await expect(page.locator(".dj-updates")).toContainText("62 completed per hour");
  await page.route("**/api/job-check", route => route.fulfill({ json: {
    kind: "sorting", uncertain: false, capability: "sort returns by color", question: null,
    facts: { steps: ["returns by color"], constraints: [], bottlenecks: [], quantities: [],
      exceptions: [], secondary: [], future: [], retained: null },
  } }));
  const form = page.locator(".dj-updates");
  await form.getByLabel("Work email").fill("join@example.test");
  const confirm = form.getByRole("button", { name: "Get updates" });
  await confirm.click();
  await expect(form.getByRole("alert")).toContainText("try again");
  await confirm.click();
  await expect(joined(page)).toBeVisible();
  expect(writes[1].body.request.kind).toBe("packing_kitting");
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator("#start-kind-read")).toContainText("Sorting");
  expect(writes[1].body.request.task).toContain("62 completed per hour");
  await expect(page.locator(".dj-advice")).toContainText("sort returns by color");
  await expect(joined(page)).toHaveCount(0);
  expect(writes.map(write => write.path)).toEqual([waitlistPath, waitlistPath]);
});

for (const width of [390, 1440]) test(`one press checks a home job and carries the answer to private updates at ${width}px`, async ({ page, baseURL }, info) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width, height: 844 });
  const requests: string[] = [];
  const task = "Sort returns by condition in Columbus, Ohio. Flag unreadable labels for a person.";
  let finish!: () => void;
  const wait = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/job-check", async route => {
    requests.push(route.request().postDataJSON().task);
    await wait;
    await route.fulfill({ json: { kind: "sorting", goal: "quality", related: true, capability: "flag unreadable labels for a person without stopping the line",
      question: null, facts: { steps: ["Sort returns by condition"], constraints: [], quantities: [], exceptions: ["Flag unreadable labels for a person."],
        bottlenecks: [], secondary: [], future: [], retained: null } } });
  });
  await page.goto("/");
  const typed = task + " We pay $23.50 an hour.";
  await expect(page.locator("#home-check")).toBeEmpty();
  await page.locator(".hero-box textarea").fill(typed);
  expect(requests).toEqual([]);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-thinking")).toBeVisible();
  await expect(page.locator(".dj-decision")).toBeHidden();
  await expect(page.locator(".dj-updates")).toBeHidden();
  await expect.poll(() => requests).toEqual([typed]);
  await page.screenshot({ path: info.outputPath("waiting.png") });
  finish();
  await expect(page.getByText(/flag unreadable labels/)).toBeVisible();
  await expect(page.locator("#start-task")).toBeHidden();
  await expect(page.locator("#start-pay")).toBeHidden();
  await expect(page.getByRole("button", { name: /Check my job|with AI/ })).toHaveCount(0);
  await expect(page.getByLabel("Work email")).toBeHidden();
  await expect(page.getByRole("heading", { name: "A robot could help with sorting." })).toBeVisible();
  await expect(page.getByText("1 provider lists service in Ohio")).toBeVisible();
  await expect(page.getByText("View offer", { exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("result.png"), fullPage: true });
  expect(writes).toEqual([]);
  await page.getByText("View offer", { exact: true }).click();
  await expect(page.locator(".dj-company")).toBeVisible();
  await page.getByText("View offer", { exact: true }).click();
  await page.locator(".dj-result-updates > summary").click();
  await page.getByLabel("Work email").fill("return@example.test");
  await page.getByRole("button", { name: "Get updates" }).click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ task, state: "OH", kind: "sorting", requirements: { primary: "quality", exceptions: ["Flag unreadable labels for a person."] } });
  await page.getByRole("button", { name: "Edit job", exact: true }).click();
  await page.locator("#start-task").fill("An edited description");
  await expect(page.getByText(/flag unreadable labels/)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#start-task")).toHaveValue("An edited description");
  expect(requests).toEqual([typed]);
});

test("Pack orders shows optional choices before email and keeps them private until signup", async ({ page, baseURL }) => {
  const { waitlistSchema } = await import("../server/utils/taskUpdateInput");
  const { writes, leaks, analytics } = await fixtures(page, baseURL!, false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const hero = page.locator(".hero-box");
  await hero.getByRole("button", { name: "Pack orders" }).click();
  await hero.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByRole("button", { name: "Check my own job" })).toBeInViewport();
  const choices = page.getByRole("group", { name: "Your preferences" });
  const payment = choices.getByLabel("How would you prefer to pay?");
  const pilot = choices.getByLabel("What would help you decide?");
  for (const field of [payment, pilot]) {
    await expect(field).toBeInViewport({ ratio: 1 });
    await expect(field).toHaveValue("");
    await expect(field).not.toHaveAttribute("required");
  }
  await expect(page.getByLabel("Work email")).toBeHidden();
  const manager = choices.getByLabel("Who should manage the robot?");
  await expect(manager).toBeHidden();
  await payment.selectOption("finance");
  await expect(manager).toHaveValue("");
  await manager.selectOption("fullshift");
  await pilot.selectOption("trial");
  await expect(choices).toContainText("doesn’t book a trial");
  await expect(page.getByLabel("Work email")).toBeHidden();
  await expect(page.getByLabel("Monthly limit", { exact: false })).toBeHidden();
  expect(writes).toEqual([]);
  expect(page.url()).not.toMatch(/finance|trial|nextStep|payment/);
  const toggle = page.locator(".dj-result-updates > summary");
  await toggle.click();
  await expect(page.getByLabel("Work email")).toBeFocused();
  await toggle.click();
  await expect(page.getByLabel("Work email")).toBeHidden();
  await expect(payment).toHaveValue("finance");
  await expect(manager).toHaveValue("fullshift");
  await expect(payment.locator("option")).toHaveText(["Clear choice", "Buy outright", "Finance", "Exploring"]);
  await payment.selectOption("exploring");
  await expect(manager).toBeHidden();
  await toggle.click();
  await page.getByLabel("Work email").fill("pack@example.test");
  expect(writes).toEqual([]);
  await page.getByRole("button", { name: "Get updates" }).click();
  await expect(joined(page)).toBeVisible();
  expect(writes.map(w => w.path)).toEqual([waitlistPath]);
  const request = waitlistSchema.parse(writes[0].body.request);
  expect(isUntouchedExample(request.task)).toBe(true);
  expect(request.details?.preferences).toEqual({ payment: "exploring", nextStep: "trial" });
  expect(request.progress).toBeUndefined();
  expect(request.roundup).toBeUndefined();
  expect(writes[0].body.reviewPermission).toBeUndefined();
  expect(leaks).toEqual([]);
  expect(analytics).toEqual([]);
});

test("without an offer the result leads to a private email request, with details available on demand", async ({ page, baseURL }, info) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  const task = "Fold clean towels in Austin, Texas. Keep torn ones separate.";
  await page.route("**/api/job-check", route => route.fulfill({ json: {
    kind: "laundry_folding", siteState: "TX", goal: "quality", related: true, capability: "spot torn towels and keep them separate from the folded towels",
    question: null, facts: { steps: ["Fold clean towels"], constraints: [], quantities: [], exceptions: ["Keep torn ones separate."],
      bottlenecks: [], secondary: [], future: [], retained: null },
  } }));
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-result h1")).toHaveText("What’s possible today");
  await expect(page.getByText(/We haven’t confirmed whether a robot can spot torn towels/)).toBeVisible();
  await expect(page.getByText("What to test")).toHaveCount(0);
  await expect(page.locator(".dj-outlook")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Get updates on this job" })).toBeVisible();
  await expect(page.locator(".dj-match-card")).toContainText("We haven’t verified a robot setup for this job yet.");
  await expect(page.locator(".dj-match-card")).not.toContainText(/find a team|team serving|No match on Fullshift/i);
  await expect(page.locator(".dj-watch-privacy")).toHaveText("Use a private inbox for your updates. Unsubscribe anytime.");
  await expect(page.locator(".dj-watch-updates")).not.toContainText("6 to 18 months");
  await expect(page.getByLabel("How would you prefer to pay?")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("What would help you decide?")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Monthly limit", { exact: false })).toBeHidden();
  await expect(page.getByLabel("Work email")).toBeVisible();
  await expect(page.locator('[name="roundup"]')).not.toBeChecked();
  const action = page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" });
  await expect(action).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("no-offer.png"), fullPage: true });
  await expect(page.getByLabel("Work email")).not.toBeFocused();
  await expect(page.getByLabel("Job state")).toBeHidden();
  await page.locator(".dj-match-fields > summary").click();
  const privacy = page.getByText(/Fullshift staff can review this request/);
  await expect(privacy).toBeHidden();
  await page.getByText("What we save", { exact: true }).click();
  await expect(privacy).toBeVisible();
  await page.getByText("What we save", { exact: true }).click();
  await page.getByText("Location and output", { exact: true }).click();
  await expect(page.locator(".dj-saved-preview")).toHaveText(task);
  await expect(page.getByLabel("Job state")).toHaveValue("TX");
  await expect(page.getByLabel("Key requirement")).toHaveValue("Keep torn ones separate.");
  await expect(page.locator('[name="minimum"]')).toHaveValue("");
  expect(writes).toEqual([]);
  await page.getByLabel("Work email").fill("example@example.test");
  await page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" }).click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ task, state: "TX", criterion: { barrier: "step", step: "Keep torn ones separate." } });
  expect(writes[0].body.request.roundup).toBeUndefined();
  expect(writes[0].body.request.details?.preferences).toBeUndefined();
  await page.getByRole("checkbox", { name: /monthly roundup/i }).check();
  await action.click();
  await expect(joined(page)).toBeVisible();
  expect(writes[1].body.request.roundup).toBe("robotics-monthly-2026-12-18.v1");
  await expect(page.getByRole("status").filter({ hasText: "We’ll email you when we’ve verified a robot setup" })).toBeVisible();
  expect(writes.map(write => write.path)).toEqual([waitlistPath, waitlistPath]);
});

test("one clarification rechecks the complete job and carries the answer to updates", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  const requests: string[] = [];
  const task = "I need help in the back room.";
  const question = "What work piles up?";
  const answer = "Folding towels in Austin, Texas.";
  const facts = { steps: [], constraints: [], quantities: [], exceptions: [], bottlenecks: [], secondary: [], future: [], retained: null };
  await page.route("**/api/job-check", route => {
    requests.push(route.request().postDataJSON().task);
    return route.fulfill({ json: requests.length === 1
      ? { kind: "other", related: false, uncertain: true, capability: null, question, facts }
      : { kind: "laundry_folding", related: true, capability: "fold the different sizes together", question: null, facts: { ...facts, steps: ["Folding towels"] } } });
  });
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  const field = page.getByLabel(question);
  await expect(field).toBeVisible();
  await expect(page.locator(".dj-availability")).toBeHidden();
  await field.fill("a".repeat(10000));
  await field.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Shorten");
  await field.fill(answer);
  expect(requests).toEqual([task]);
  await page.getByRole("button", { name: "Update answer" }).click();
  await expect(page.locator(".dj-advice")).toContainText("fold the different sizes together");
  await expect(field).toBeHidden();
  const complete = [task, question, answer].join(" ");
  expect(requests).toEqual([task, complete]);
  await page.getByLabel("Work email").fill("towels@example.test");
  await page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" }).click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ task: complete, kind: "laundry_folding", state: "TX" });
});

test("private updates offer a state with email when Texas is a destination, never send either back to AI", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  const task = "We pack shirts and ship them to customers in Texas.";
  let checks = 0;
  await page.route("**/api/job-check", route => {
    checks++;
    return route.fulfill({ json: { kind: "packing_kitting", siteState: null, related: true, capability: "seal mailers", question: null,
      facts: { steps: ["pack shirts"], constraints: [], quantities: [], exceptions: [], bottlenecks: [], secondary: [], future: [], retained: null } } });
  });
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-availability > h2")).not.toContainText("Texas");
  await page.locator(".dj-result-updates > summary").click();
  const state = page.getByLabel("Job state (optional)");
  await expect(state).toBeVisible();
  await expect(state).toHaveValue("");
  await page.getByLabel("Work email").fill("ship@example.test");
  await state.selectOption("OR");
  await page.getByRole("button", { name: "Get updates" }).click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ task, state: "OR" });
  await page.getByRole("button", { name: "Get updates" }).click();
  await expect(joined(page)).toBeVisible();
  expect(writes[1]).toEqual(writes[0]);
  expect(checks).toBe(1);
});

test("a long inspection job stays intact through results, pricing and waitlist signup", async ({ page, baseURL }, info) => {
  const { readFileSync } = await import("node:fs");
  const words = readFileSync("scripts/qa/fixtures/footwear-returns.txt", "utf8");
  const { writes, leaks } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  const checks: string[] = [];
  await page.route("**/api/job-check", route => {
    checks.push(route.request().postDataJSON().task);
    return route.fulfill({ json: {
      kind: "sorting", focus: "spotting mismatched shoes", illustration: "shoe_sizes", errors: { current: 3, target: 1, below: true },
      siteState: "KY", related: false, goal: "quality", uncertain: false, question: null,
      capability: "judge wear across different materials reliably enough for resale",
      facts: { steps: ["inspect the soles"], secondary: ["output"], quantities: ["below 1%"],
        constraints: ["without adding employees"], exceptions: ["two left shoes"], future: ["returned electronics"],
        retained: "not planning to eliminate any of the four current positions", bottlenecks: ["comparing the actual products"] }
    } });
  });
  await page.goto("/");
  const input = page.locator(".hero-box textarea");
  await input.fill(words.padEnd(10001, "x"));
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByRole("alert")).toContainText("10,001");
  await expect(input).toHaveValue(words.padEnd(10001, "x"));
  await input.fill(words);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-result h1")).toHaveText("What’s possible today");
  await expect(page.locator(".dj-match-context")).toContainText("mismatched shoes");
  expect(checks).toHaveLength(1);
  expect(checks[0]).toContain(words.slice(-200));
  for (const amount of ["$21.50", "$32", "$40,000"]) expect(checks[0]).toContain(amount);
  const image = page.getByRole("img", { name: /mismatched pair/ });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator(".dj-goals-summary")).toContainText("200 → 300");
  await expect(page.locator(".dj-goals-summary")).toContainText("3% → <1%");
  await expect(page.locator("#start-task")).toBeHidden();
  await expect(page.locator(".dj-watch-updates .dj-update-address button")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("footwear.png"), fullPage: true });
  await expect(page.getByText("Compare costs")).toHaveCount(0);
  await page.locator(".dj-match-fields > summary").click();
  await page.locator(".dj-match-groups summary").filter({ hasText: "Staffing and pay" }).click();
  await expect(page.locator(".dj-match-body")).toContainText("$14,907");
  await expect(page.locator('[name="setupMaximum"]')).toHaveValue("40000");
  await expect(page.locator('[name="maximum"]')).toHaveValue("32");
  await page.locator(".dj-match-fields > summary").click();
  await expect(page.getByLabel("Job state")).toHaveValue("KY");
  await expect(page.getByLabel("Job state")).toBeHidden();
  await page.getByLabel("Work email").fill("returns@example.test");
  const send = page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" });
  await send.click();
  await expect(page.getByRole("alert")).toContainText("try again");
  await send.click();
  await expect(joined(page)).toBeVisible();
  expect(await page.locator("body").innerText()).not.toContain(words.slice(-120));
  expect(JSON.stringify(writes[1].body)).not.toContain("21.50");
  expect(writes[1].body.request.task).toContain(words.slice(-200));
  expect(writes[1].body.request).toMatchObject({ kind: "sorting", state: "KY",
    criterion: { barrier: "price", maximum: { value: 32, unit: "usd_robot_hour" }, minimum: { value: 300 }, setupMaximum: 40000 },
    requirements: { primary: "quality", secondary: ["output"], future: ["returned electronics"] } });
  expect(writes.map(write => write.path)).toEqual([waitlistPath, waitlistPath]);
  await page.getByRole("button", { name: "Edit job", exact: true }).click();
  await expect(page.locator("#start-task")).toHaveValue(words);
  expect(leaks).toEqual([]);
});

test("a greenhouse job with retained staff reaches review and keeps quality, capacity and both limits", async ({ page, baseURL }, info) => {
  const { readFileSync } = await import("node:fs");
  const { adviceRequest, getJobAdvice } = await import("../server/utils/jobAdvice");
  const { waitlistSchema } = await import("../server/utils/taskUpdateInput");
  const words = readFileSync("scripts/qa/fixtures/greenhouse.txt", "utf8").trim();
  const { writes } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  const checks: string[] = [];
  const modelCalls: string[] = [];
  await page.route("**/api/job-check", async route => {
    const { task } = adviceRequest.parse(route.request().postDataJSON());
    checks.push(task);
    // Exercise both privacy screens, the actual model response parser and the
    // resulting request. Only the provider responses and email service are fixtures.
    const result = await getJobAdvice(task, new AbortController().signal, async (path, body) => {
      modelCalls.push(path);
      for (const amount of ["$21.50", "$38", "$25,000"]) expect(JSON.stringify(body)).toContain(amount);
      const review = {
        kind: "other", goal: "quality", siteState: "North Carolina", related: false, uncertain: false,
        focus: { label: "transplanting seedlings", quote: "transplant it into a larger pot" },
        approach: "A robot could support the plug from below.",
        limitation: "Trying to lift tangled seedlings can tear their roots.", question: null,
        match: "transplant seedlings gently at your target pace",
        outlook: "Robots already move whole trays between benches. Lifting one tangled seedling without tearing it is the gap that is left.",
        baseline: { quote: "3,200 successfully transplanted plants per shift", value: 3200, unit: "plants", period: "shift" },
        target: { quote: "4,800 finished plants through this station during the same eight-hour shift", value: 4800, unit: "plants", period: "shift" },
        facts: { steps: ["remove each individual plant", "inspect it briefly", "transplant it into a larger pot"],
          secondary: ["output"], quantities: ["eight-hour shift", "within the first week", "below 2%"],
          constraints: ["within about a quarter of an inch"], exceptions: ["leave questionable ones for an employee to inspect separately"],
          future: ["transporting those carts to different growing areas"], retained: "still need all three employees on payroll", bottlenecks: [] },
        visual: { illustration: null, split: { normal: "Healthy", exception: "Questionable" }, workflow: [
          { activity: "inspect", label: "Check seedling", quote: "inspect it briefly" },
          { activity: "place", label: "Plant in pot", quote: "transplant it into a larger pot" },
          { activity: "review", label: "Leave for staff", quote: "leave questionable ones for an employee" },
        ] },
        metrics: [{ label: "Loss rate", goal: "quality", unit: "percent", currentQuote: "lose approximately 6% of our plants", targetQuote: "get that below 2%" }],
      };
      return { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(review) }] }] };
    });
    await route.fulfill({ json: result });
  });
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(words);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByText(/lift tangled seedlings/)).toBeVisible();
  expect(checks).toHaveLength(1);
  expect(modelCalls).toEqual(["responses"]);
  await expect(page.locator(".dj-result h1")).toHaveText("What’s possible today");
  await expect(page.locator(".dj-match-context")).toContainText("Transplanting seedlings");
  await expect(page.locator(".dj-result-source")).toHaveCount(0);
  await expect(page.locator(".dj-advice")).toContainText("support the plug from below");
  await expect(page.locator(".dj-match-card")).toContainText("transplant seedlings gently at your target pace");
  await expect(page.locator(".dj-outlook")).toContainText("What’s changing? Robots already move whole trays");
  await expect(page.locator(".dj-outlook")).toContainText("without tearing it is the gap that is left.");
  expect(checks[0]).toContain(words.slice(-150).replace(/\s+/g, " "));
  expect(checks[0]).toBe(words.replace(/[\r\n\t]+/g, " "));
  await expect(page.locator(".dj-goals-summary")).toContainText("400 → 600");
  await expect(page.locator(".dj-goals-summary")).toContainText("Loss rate");
  await expect(page.locator(".dj-goals-summary")).toContainText("6% → <2%");
  await expect(page.locator(".dj-fork-check")).toHaveText("Check seedling");
  await expect(page.locator(".dj-fork dt")).toHaveText(["Healthy", "Questionable"]);
  await expect(page.locator(".dj-fork dd")).toHaveText(["Plant in pot", "Leave for staff"]);
  await expect(page.getByText(/Basic estimate only|couldn’t finish|portioning food/)).toHaveCount(0);
  await expect(page.locator(".dj-watch-updates .dj-update-address button")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath("greenhouse.png"), fullPage: true });
  await expect(page.getByText("Compare costs")).toHaveCount(0);
  await expect(page.locator('[name="setupMaximum"]')).toHaveValue("25000");
  await expect(page.locator('[name="maximum"]')).toHaveValue("38");
  await page.getByLabel("Work email").fill("grower@example.test");
  const send = page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" });
  await send.click();
  await expect(page.getByRole("alert")).toContainText("The waitlist is temporarily unavailable");
  await expect(page.getByLabel("Work email")).toHaveValue("grower@example.test");
  await send.click();
  await expect(joined(page)).toBeVisible();
  expect(JSON.stringify(writes[1].body)).not.toContain("21.50");
  expect(writes[1].body.request.task).toContain(words.slice(-150).replace(/\s+/g, " "));
  expect(waitlistSchema.parse(writes[1].body.request)).toMatchObject({ kind: "other", state: "NC",
    criterion: { barrier: "price", maximum: { value: 38, unit: "usd_robot_hour" }, minimum: { value: 600 }, setupMaximum: 25000 },
    requirements: { primary: "quality", secondary: ["output"], retained: "still need all three employees on payroll",
      future: ["transporting those carts to different growing areas"] } });
  expect(writes.map(write => write.path)).toEqual([waitlistPath, waitlistPath]);
  await page.getByRole("button", { name: "Edit job", exact: true }).click();
  await expect(page.locator("#start-task")).toHaveValue(words);
});

test("hard jobs reach the AI endpoint from the homepage, even when the provider is offline", async ({ page, baseURL }) => {
  test.setTimeout(180000);
  const { ADVICE_VERSION } = await import("../client/src/lib/jobAdvice");
  const { waitlistSchema } = await import("../server/utils/taskUpdateInput");
  const { stress } = await import("../scripts/qa/job-advice-stress");
  const { prepare } = await import("../scripts/qa/job-advice-benchmark");
  const { writes } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 1087, height: 680 });
  for (const s of stress) await test.step(s.id, async () => {
    await page.goto("/");
    const before = writes.length;
    await page.locator(".hero-box textarea").fill(s.words);
    expect(writes).toHaveLength(before);
    await page.getByRole("button", { name: "Check my job", exact: true }).click();
    // The fixture sends an error for unhandled POSTs. An early local rejection
    // has no request and no Retry. Both checks must hold for this case.
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    const { task, matchingTask } = prepare(s);
    expect(writes.slice(before)).toEqual([{ path: "/api/job-check", body: { consent: ADVICE_VERSION, task } }]);
    await expect(page.locator("#start-task")).toHaveValue(s.words);
    if (s.words.length <= 5000 && !s.expected?.pay) return;
    await page.locator(".dj-result-updates > summary").click();
    await page.getByLabel("Work email").fill("offline@example.test");
    const send = page.getByRole("button", { name: "Get updates" });
    const firstJoin = !writes.some(write => write.path === waitlistPath);
    await send.click();
    if (firstJoin) {
      await expect(page.getByRole("alert")).toContainText("try again");
      await send.click();
    }
    await expect(joined(page)).toBeVisible();
    const request = writes.at(-1)?.body.request;
    expect(waitlistSchema.parse(request).task).toBe(matchingTask);
    expect(writes.at(-1)?.path).toBe(waitlistPath);
  });
});

test("a related step can link to a video without implying a match or loading outside media", async ({ page, baseURL }) => {
  await fixtures(page, baseURL!);
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00Z"));
  await page.setViewportSize({ width: 390, height: 844 });
  const external: string[] = [];
  page.on("request", req => { if (new URL(req.url()).host === "www.dyna.co") external.push(req.url()); });
  await page.route("**/api/public/job-demo-preview/dyna-shirts", route =>
    route.fulfill({ path: "client/public/example-clip-posters/fold-towels.webp", contentType: "image/webp" }));
  await page.route("**/api/job-check", route => route.fulfill({ json: {
    kind: "other", goal: "quality", focus: "aligning shirts for printing", related: false, question: null,
    demoId: "dyna-shirts", approach: "A camera could check the seams after smoothing.",
    limitation: "Stretch can move the print area.",
    facts: { steps: ["Lay shirts flat"], secondary: [], constraints: [], exceptions: [], bottlenecks: [],
      quantities: [], future: [], retained: null },
  } }));
  await page.goto("/");
  await page.locator(".hero-box textarea").fill("Lay shirts flat and align them for printing.");
  await page.getByRole("button", { name: "Check my job" }).click();
  const link = page.getByRole("link", { name: /Laying out shirts before folding.*Dyna Robotics · Video/ });
  await expect(link).toHaveAttribute("href", /^https:\/\/www\.dyna\.co\/videos\/.*\.mp4$/);
  await expect.poll(() => link.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await expect(link.locator(".dj-demo-preview svg")).toBeVisible();
  await expect(page.locator(".dj-result h1")).toHaveText("What’s possible today");
  await expect(page.locator(".dj-result-source")).toHaveCount(0);
  await expect(page.locator(".dj-watch-updates .dj-update-address button")).toBeVisible();
  expect(external).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Edit job" }).click();
  await expect(link).toHaveCount(0);
});

test("reviewed payroll and limits survive calculator corrections and waitlist signup", async ({ page, baseURL }) => {
  const { readFileSync } = await import("node:fs");
  const { waitlistSchema } = await import("../server/utils/taskUpdateInput");
  const words = readFileSync("scripts/qa/fixtures/candles.txt", "utf8").trim();
  const { writes } = await fixtures(page, baseURL!);
  const checks: string[] = [];
  await page.route("**/api/job-check", async route => {
    checks.push(route.request().postDataJSON().task);
    await route.fulfill({ json: {
      kind: "palletizing", goal: "output", uncertain: false, related: false, siteState: "OH",
      focus: "stacking boxes on pallets", approach: "A gripper could turn each layer.",
      limitation: "Damaged cartons can slip.", question: null, match: "continue while the operator moves pallets",
      basis: { people: 2, after: 1, shiftHours: 8, weekHours: 40, pay: 22.5, payroll: "unchanged",
        maximum: { unit: "usd_robot_hour", value: 32 }, setupMaximum: 18000 },
      baseline: { quote: "800 boxes per eight-hour shift", value: 800, period: "shift", unit: "boxes" },
      target: { quote: "1,200 boxes per shift", value: 1200, period: "shift", unit: "boxes" },
      facts: { steps: ["stack them onto wooden pallets"], constraints: ["12 feet by 15 feet"], exceptions: ["shipping label missing"],
        quantities: ["two employees"], secondary: [], bottlenecks: [], future: ["moving pallets into the warehouse"],
        retained: "The other employee would move to a different department" },
    } });
  });
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(words);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-goals-summary")).toContainText("100 → 150");
  // The manager's own figures bound the result: 2 people × 40 hours × $22.50 × 52 / 12.
  await expect(page.getByText("Compare costs")).toHaveCount(0);
  await page.locator(".dj-match-fields > summary").click();
  await page.locator(".dj-match-groups summary").filter({ hasText: "Staffing and pay" }).click();
  const costs = page.locator(".dj-match-body");
  await expect(costs).toContainText("$7,800");
  await expect(costs).not.toContainText("Example numbers");
  await expect(page.getByLabel("Hours per week")).toHaveValue("80");
  await page.locator('[name="pay"]').fill("24.75");
  await page.locator('[name="teamHours"]').fill("72");
  await expect(costs).toContainText("$7,722");
  await page.getByText("Pace and budget", { exact: true }).click();
  await expect(page.locator('[name="setupMaximum"]')).toHaveValue("18000");
  await expect(page.locator('[name="maximum"]')).toHaveValue("32");
  await page.getByLabel("Work email").fill("synthetic@example.test");
  const send = page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" });
  await send.click();
  await expect(page.getByRole("alert")).toContainText("The waitlist is temporarily unavailable");
  await send.click();
  await expect(joined(page)).toBeVisible();
  expect(checks).toEqual([words.replace(/[\r\n\t]+/g, " ")]);
  const saved = waitlistSchema.parse(writes[1].body.request);
  expect(saved).toMatchObject({ kind: "palletizing", state: "OH", requirements: { primary: "output" },
    criterion: { barrier: "price", maximum: { value: 32, unit: "usd_robot_hour" }, minimum: { value: 150 }, setupMaximum: 18000 } });
  expect(saved.details).toMatchObject({ people: 2, teamHours: 72 });
  expect(JSON.stringify(saved)).not.toMatch(/22\.5|24\.75|payAnHour/);
  expect(writes.map(write => write.path)).toEqual([waitlistPath, waitlistPath]);
});

test("a daily workload needs no invented shift or wage, and one optional answer supplies pace", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  const task = "One person packs 270 kits a day. We'd like to avoid hiring.";
  const question = "How long does a typical day's packing take?";
  const baseline = { quote: "270 kits a day", value: 270, unit: "kits", period: "day" };
  const calls: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/job-check", route => {
    calls.push(route.request().postDataJSON().task);
    const answered = calls.length > 1;
    return route.fulfill({ json: {
      kind: "packing_kitting", focus: "packing kits", goal: "staffing", related: false, uncertain: false,
      siteState: null, question: answered ? null : question, baseline,
      approach: "A feeder could present the parts for each kit.", limitation: "Refills still take staff time at 270 kits per day.",
      match: "pack kits without needing extra staff for refills",
      basis: { people: 1, payroll: "unknown", ...(answered ? { dailyHours: 3 } : {}) },
      facts: { steps: ["packs"], constraints: ["avoid hiring"], quantities: [baseline.quote, ...(answered ? ["3 hours"] : [])],
        exceptions: [], bottlenecks: [], secondary: [], future: [], retained: null },
    } });
  });
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-watch-updates .dj-update-address button")).toBeVisible();
  await expect(page.getByText("Compare costs")).toHaveCount(0);
  const related = page.getByText("Related companies · fit unconfirmed");
  await related.click();
  await expect(page.getByRole("link", { name: "Fixture Packing" })).toBeVisible();
  await expect(page.locator(".dj-company-rate, .dj-company-result")).toHaveCount(0);
  await related.click();
  await expect(page.locator('[name="people"]')).toHaveValue("1");
  for (const name of ["pay", "teamHours", "minimum"]) await expect(page.locator('[name="' + name + '"]')).toHaveValue("");
  await expect(page.getByLabel(question)).toBeHidden();
  await expect(page.getByLabel("Work email")).toBeVisible();
  await page.locator(".dj-match-fields > summary").click();
  await page.getByLabel(question).fill("3 hours");
  expect(calls).toEqual([task]);
  await page.getByRole("button", { name: "Update answer" }).click();
  // The page does not divide the manager's own workload back to them. The pace waits in the details, offered in the job's own unit.
  await expect(page.locator(".dj-goals-summary")).toHaveCount(0);
  await expect(page.getByLabel(question)).toHaveCount(0);
  await page.locator(".dj-match-fields > summary").click();
  await page.getByText("Location and output", { exact: true }).click();
  await expect(page.getByText("Current pace · 90 kits per hour")).toBeVisible();
  await expect(page.locator('[name="teamHours"]')).toHaveValue("");
  await expect(page.locator('[name="pay"]')).toHaveValue("");
  const complete = [task, question, "3 hours"].join(" ");
  expect(calls).toEqual([task, complete]);
  await page.getByLabel("Work email").fill("kits@example.test");
  await page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" }).click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).toMatchObject({ task: complete, requirements: {
    primary: "staffing", quantities: [baseline.quote, "3 hours"],
  } });
  expect(writes[0].body.request.criterion?.minimum).toBeUndefined();
});

for (const width of [390, 1440, 320]) test(`a private match can be improved before or after joining the waitlist at ${width}px`, async ({ page, baseURL }, info) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.route("**/api/public/job-offers?*", route => route.fulfill({ json: { companies: [] } }));
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.setViewportSize({ width, height: width === 1440 ? 1080 : 844 });
  const task = "We wick and label 600 candle jars a day in Ohio. We have two jar sizes. Two people work 25 hours a week each at $16 per hour.";
  const question = "Do you run both jar sizes together or in separate batches?";
  await page.route("**/api/job-check", route => route.fulfill({ json: {
    kind: "other", focus: "candle jars", siteState: "OH", related: false, uncertain: false,
    approach: "A labeler alone would still leave your team placing 600 wicks a day. We haven’t verified a robot that can center them in both jar sizes.",
    outlook: "AI robots are getting faster and more accurate at placing small parts.",
    match: "center wicks and label both jar sizes at your pace", question,
    baseline: { value: 600, unit: "jars", period: "day", quote: "600 candle jars a day" },
    basis: { people: 2, weekHours: 25, pay: 16, payroll: "unknown" },
    facts: { steps: ["wick and label"], constraints: ["two jar sizes"], quantities: [], exceptions: [],
      bottlenecks: [], secondary: [], future: [], retained: null },
  } }));
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  const cta = page.locator(".dj-match-card .dj-chip-solid").first();
  await expect(page.getByRole("heading", { name: "What’s possible today" })).toBeVisible();
  await expect(page.getByText("Compare costs")).toHaveCount(0);
  await expect(page.getByLabel(question)).toBeHidden();
  await expect(page.locator(".dj-match-context")).toContainText("Ohio");
  await expect(page.locator(".dj-match-card")).toContainText("we’ve verified that a robot can center wicks and label both jar sizes at your pace");
  await expect(page.locator(".dj-match-card")).not.toContainText("serving Ohio");
  if (width >= 390) await expect(cta).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => document.fonts.ready);
  // The bold lead-in must flow in the same paragraph even on a narrow phone.
  const outlook = page.locator(".dj-outlook");
  await expect(outlook).toHaveCSS("display", "block");
  await expect(outlook.locator("strong")).toHaveCSS("display", "inline");
  if (width >= 390) expect(await outlook.locator("strong").evaluate(node => node.getClientRects().length)).toBe(1);
  await page.screenshot({ path: info.outputPath("result.png"), fullPage: true });
  const toggle = page.locator(".dj-match-fields > summary");
  await toggle.click();
  await page.locator(".dj-match-fields").screenshot({ path: info.outputPath("optional.png") });
  await page.getByText("Location and output", { exact: true }).click();
  await page.locator(".dj-match-groups summary").filter({ hasText: "Staffing and pay" }).click();
  await page.getByText("Pace and budget", { exact: true }).click();
  await expect(page.getByLabel("Current output")).toHaveValue("600");
  await expect(page.getByLabel("Hours per week")).toHaveValue("50");
  await expect(page.locator(".dj-match-body")).toContainText("$3,467");
  await expect(page.locator('[name="sharePay"]')).not.toBeChecked();
  await page.screenshot({ path: info.outputPath("details.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByLabel(question).fill("We change sizes between batches.");
  await page.getByLabel("Top priority").selectOption("quality");
  await page.getByLabel("Service limit").fill("30");
  await toggle.click();
  await page.getByLabel("Work email").fill("manager@example.test");
  await cta.click();
  await expect(page.getByRole("alert")).toContainText("try again");
  await cta.click();
  await expect(joined(page)).toBeVisible();
  expect(writes[1].body.request).toMatchObject({ state: "OH", criterion: { maximum: { value: 30 } }, details: {
    followUp: { question, answer: "We change sizes between batches." }, people: 2, teamHours: 50, priority: "quality",
    volume: { value: 600, unit: "jars", period: "day" },
  } });
  expect(writes[1].body.request.details.wage).toBeUndefined();
  expect(writes[1].body.request.roundup).toBeUndefined();
  await expect(page.getByText("You can edit a new request here for 30 minutes.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("joined.png"), fullPage: true });
  await toggle.click();
  await expect(page.getByLabel(question)).toHaveValue("We change sizes between batches.");
  await page.getByLabel("Job state").selectOption("IN");
  await page.getByLabel("Save my hourly").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("status").filter({ hasText: "details are saved" })).toBeVisible();
  expect(writes.at(-1)).toMatchObject({ path: "/api/task-updates/details", body: {
    token: editToken, state: "IN", details: { wage: { hourly: 16, permission: "private-matching-wage-v1" } },
  } });
  expect(errors).toEqual([]);
});

test("a job-specific answer suggests the stated site city and respects a correction or clear", async ({ page, baseURL }) => {
  const { writes, leaks } = await fixtures(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 844 });
  const task = "We pack mixed orders in Ontario, California. We want to keep up in busy months without a third packer.";
  await page.route("**/api/job-check", route => route.fulfill({ json: {
    kind: "packing_kitting", related: false, uncertain: false, focus: "packing orders",
    verdict: "not_yet", scope: "your busiest packing shifts", siteState: "CA", siteCity: "Ontario", goal: "staffing",
    approach: "An arm could load boxes. The speed needed during a rush is unconfirmed.",
    match: "pack mixed orders at peak speed", benefit: "handle peak season without a third packer",
    outlook: "An arm that adjusts its grip could switch items faster.", question: null,
    facts: { steps: ["pack mixed orders"], constraints: [], quantities: [], exceptions: [],
      bottlenecks: [], secondary: [], future: [], retained: null },
  } }));
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-result h1")).toHaveText("Not yet for your busiest packing shifts.");
  await expect(page.locator(".dj-outlook")).toContainText("We think that could change soon.");
  await expect(page.locator(".dj-match-card")).toContainText("Want to handle peak season without a third packer?");
  const city = page.getByLabel("Job site city (optional)");
  await expect(city).toHaveValue("Ontario");
  await city.clear();
  await page.getByLabel("Work email").fill("updates@example.test");
  const action = page.locator(".dj-match-card").getByRole("button", { name: "Email me when a setup fits" });
  await action.click();
  await expect(page.getByRole("alert")).toContainText("try again");
  expect(writes[0].body.request).not.toHaveProperty("city");
  await expect(city).toHaveValue("");
  await city.fill("Chino");
  await action.click();
  await expect(joined(page)).toBeVisible();
  expect(writes[1]).toMatchObject({ path: waitlistPath, body: { request: { task, city: "Chino", state: "CA" } } });
  expect(JSON.stringify(writes)).not.toMatch(/peak season|busiest packing shifts|adjusts its grip/);
  expect(leaks).toEqual([]);
});

test("a related offer preserves the assessment and a personal reason to hear about more matches", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  const task = "We stack identical cases on pallets in Waco, Texas. We want to spare the crew the heavy lifting.";
  await page.route("**/api/job-check", route => route.fulfill({ json: {
    kind: "palletizing", related: true, uncertain: false, focus: "stacking cases", verdict: "likely",
    scope: "stacking these cases", siteState: "TX", siteCity: "Waco", goal: "staffing",
    approach: "An arm can repeat the same lift. The top layer must be within reach.",
    match: "lift your cases to the top layer", benefit: "spare your crew the heavy lifting", question: null,
    facts: { steps: ["stack identical cases on pallets"], constraints: [], quantities: [], exceptions: [],
      bottlenecks: [], secondary: [], future: [], retained: null },
  } }));
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.locator(".dj-result h1")).toHaveText("Yes, stacking these cases looks feasible.");
  await page.getByText("Email me about new matches", { exact: true }).click();
  await expect(page.getByText(/Want to spare your crew the heavy lifting/)).toBeVisible();
  await expect(page.getByLabel("Job site city (optional)")).toHaveValue("Waco");
  await expect(page.getByText(/No match on Fullshift yet/)).toHaveCount(0);
  expect(writes).toEqual([]);
});

for (const width of [390, 1280]) {
  test(`a listed setup keeps technical and delivery details optional at ${width}px`, async ({ page, baseURL }, info) => {
    const { writes, leaks } = await fixtures(page, baseURL!, false);
    await page.setViewportSize({ width, height: 900 });
    const setup = deployableSetups[0];
    await page.route("**/api/job-check", route => route.fulfill({ json: {
      kind: "other", related: false, uncertain: false, focus: "clearing the table", verdict: "likely",
      scope: "putting these items on a tray", siteState: "TX", goal: "staffing", demoId: setup.id,
      approach: "Two arms can pick up loose, light items and put them on a tray.", question: null,
      facts: { steps: [], constraints: [], quantities: [], exceptions: [], bottlenecks: [], secondary: [], future: [], retained: null },
    } }));
    await page.goto("/");
    await page.locator(".hero-box textarea").fill("Clear cutlery, small lids and paper cups from a table in Texas onto a tray.");
    await page.getByRole("button", { name: "Check my job" }).click();
    const wanted = page.locator("details.ro-technical");
    await expect(page.getByRole("region", { name: "Demonstrated performance" })).toBeVisible();
    await wanted.screenshot({ path: info.outputPath("setup.png") });
    // The equipment disclosure and both nested lists open from the keyboard.
    for (const summary of await wanted.locator("summary").all()) await summary.press("Enter");
    await expect(wanted.getByRole("listitem").filter({ has: page.getByRole("link") })).toHaveCount(setup.equipment.length);
    await expect(wanted.getByText(/Allow another \$2,000 to \$5,000/)).toBeVisible();
    await expect(wanted.getByText(/Fullshift coordinates a site assessment/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await wanted.screenshot({ path: info.outputPath("setup-open.png") });
    const form = page.locator("form.dj-updates");
    await form.getByLabel("Work email").fill("manager@example.test");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Deployment review requested" })).toBeFocused();
    // The request is complete. Site details stay optional and usable by keyboard.
    await expect(form.getByLabel("Who receives it?")).toBeHidden();
    await page.keyboard.press("Tab");
    await expect(form.getByText("Optional site and delivery details")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(form.getByLabel("Who receives it?")).toBeFocused();
    await page.keyboard.type("Sam Rivera");
    for (const words of ["sam@example.test", "500 Example Street, Fort Worth, TX 76102", "Weekdays, 8 am to 3 pm", "Packing area"]) {
      await page.keyboard.press("Tab");
      await page.keyboard.type(words);
    }
    await form.getByLabel("Power outlet there?").selectOption("yes");
    await form.screenshot({ path: info.outputPath("where-it-goes.png") });
    await form.getByLabel("Where exactly will it stand?").press("Enter");
    await expect(form.getByText("Saved. You can change this here until 30 minutes after you asked.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(writes.at(-2)).toMatchObject({ path: waitlistPath, body: { request: { setup: setup.id } } });
    expect(writes.at(-1)).toEqual({ path: "/api/task-updates/destination", body: { token: editToken, destination: { name: "Sam Rivera", contact: "sam@example.test",
      address: "500 Example Street, Fort Worth, TX 76102", hours: "Weekdays, 8 am to 3 pm", spot: "Packing area", power: true, permission: DESTINATION_PERMISSION } } });
    expect(leaks).toEqual([]);
    const persisted = await page.evaluate(() => JSON.stringify([location.href, history.state, localStorage, sessionStorage]));
    expect(persisted).not.toMatch(/Rivera|Example Street|sam@example/);
  });
}
