import { expect, test, type Page } from "@playwright/test";
import { JOB_EXAMPLES, jobExampleHref } from "../client/src/lib/jobExamples";
import { UPDATE_VERSION } from "../client/src/lib/taskUpdates";
import { pickSitePlace } from "./helpers/sitePlace";

const example = (key: string) => jobExampleHref(JOB_EXAMPLES.find(job => job.key === key)!);
const slug = "c-12345678901234567890";
async function fixtures(page: Page, origin: string) {
  const writes: { path: string; body: any }[] = [];
  const analytics: string[] = [], leaks: string[] = [];
  await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
  let fail = true;
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (/analytics|gtag|pixel/.test(path)) analytics.push(path);
    if (/updates%40|19\.73|payAnHour|4333|0\.50/.test(url.href) || /job=|example=/.test(request.headers().referer || "")) leaks.push(path);
    if (url.origin !== origin) return send({});
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      writes.push({ path, body });
      if (path === "/api/inbound-request") return send({ requestId: body.requestId, captureUrl: "/capture-upload/fixture.capture" }, 201);
      if (path === "/api/task-updates/request" && fail) { fail = false; return send({}, 503); }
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

for (const width of [1440, 390]) {
  test(`suggestions and private updates at ${width}px`, async ({ page, baseURL }, info) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    const { writes, analytics, leaks } = await fixtures(page, baseURL!);
    const box = page.locator("#start-task");
    const evidence = page.getByRole("region", { name: "What robots can do today" });
    const open = page.getByRole("button", { name: "Email me when there’s a match" });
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
    await expect(evidence).toContainText("presented item");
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
    await expect(page.getByRole("button", { name: "Post my job", exact: true })).toBeVisible();
    await open.click();
    await page.getByText("Add a condition or state (optional)").click();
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
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Email for updates")).toBeFocused();
    await expect(page.getByLabel("What would make")).toBeHidden();
    await page.screenshot({ path: info.outputPath("email-only.png"), fullPage: true });
    await page.getByText("Add a condition or state (optional)").click();
    await expect(page.getByLabel("What would make")).toHaveValue("");
    await page.getByLabel("What would make").selectOption("price");
    const price = page.getByLabel("Maximum service price");
    await expect(price).toHaveValue("");
    await price.fill("19.73");
    await page.getByLabel("Email for updates").fill("updates@example.test");
    await page.getByLabel("US state for coverage").selectOption("TX");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("updates.png"), fullPage: true });
    await price.press("Enter");
    await expect(page.getByRole("alert")).toContainText("try again");
    await page.getByRole("button", { name: /Confirm this task/ }).click();
    await page.getByRole("button", { name: "Review answers or retry" }).click();
    await expect(price).toHaveValue("19.73");
    await expect(page.getByLabel("Email for updates")).toHaveValue("updates@example.test");
    await page.getByRole("button", { name: /Confirm this task/ }).click();
    await page.getByLabel("Verification code").fill("123456");
    await page.getByRole("button", { name: "Verify my email" }).click();
    await expect(page.getByText("Email verified")).toBeVisible();
    await page.getByRole("button", { name: "Back to results" }).click();
    await expect(open).toBeFocused();
    await page.goto(example("pack"));
    await expect(box).toHaveValue("Unload trucks");
    await expect(page.getByText(/You have a job you started/)).toBeVisible();
    await page.reload();
    await expect(box).toHaveValue("Unload trucks");
    expect(writes.map(w => w.path)).toEqual(["/api/task-updates/request", "/api/task-updates/request", "/api/task-updates/request", "/api/task-updates/verify"]);
    expect(writes[0].body).toEqual({ kind: "unloading", task: "Unload trucks", source: "edited", email: "updates@example.test",
      state: "TX", consent: UPDATE_VERSION, criterion: { barrier: "price", maximum: { value: 19.73, unit: "usd_robot_hour" } } });
    expect(writes[1].body).toEqual(writes[0].body);
    expect(writes[2].body).toEqual(writes[0].body);
    expect(writes[3].body).toEqual({ request: writes[0].body, code: "123456" });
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
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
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
  const open = page.getByRole("button", { name: "Email me when there’s a match" });
  await open.click();
  await expect(page.getByText(/Suggested task/)).toBeVisible();
  await page.getByRole("button", { name: "Back to results" }).click();
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  const box = page.locator("#start-task");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  await box.fill("Fold towels");
  await open.click();
  await expect(page.getByText(/Your own description/)).toBeVisible();
  await page.getByLabel("Email for updates").fill("private@example.test");
  await page.reload();
  await expect(box).toHaveValue("Fold towels");
  await expect(page.locator("#start-email")).toHaveValue("");
  await open.click();
  await expect(page.getByLabel("Email for updates")).toHaveValue("");
  expect(writes).toEqual([]);
});

test("a manual kind change clears the review and the stop code stays out of the address", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto(example("pack"));
  const open = page.getByRole("button", { name: "Email me when there’s a match" });
  await open.click();
  await page.getByText("Add a condition or state (optional)").click();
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
  await page.goto("/post#stop-updates");
  const token = "a".repeat(40) + "." + "b".repeat(64);
  await page.getByLabel("Stop code from your email").fill(token);
  await page.getByRole("button", { name: "Stop updates and delete my request" }).click();
  await expect(page.getByText("Updates stopped and request deleted.")).toBeVisible();
  expect(page.url()).not.toContain(token);
  expect(writes).toEqual([{ path: "/api/task-updates/stop", body: { token } }]);
});

for (const width of [390, 1440]) test(`assess the steps and explain minimum billing at ${width}px`, async ({ page, baseURL }, info) => {
  await page.setViewportSize({ width, height: 920 });
  const { writes, leaks } = await fixtures(page, baseURL!);
  await page.route("**/api/public/job-offers?*", route => route.fulfill({ json: { companies: [] } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Could a robot do your job?");
  await page.screenshot({ path: info.outputPath("home.png") });
  await page.goto(example("palletize"));
  await page.locator("#start-week-hours").fill("10");
  await page.locator("#start-pay").fill("25");
  const outside = page.locator(".dj-not-joined");
  await expect(outside).toContainText("43 hours a month");
  await expect(outside).toContainText("at least 80");
  await expect(outside).toContainText("$1,120 to $1,440");
  await expect(outside).toContainText("$10,000");
  await expect(outside).toContainText("exceeds your current labor cost");
  await expect(page.locator(".dj-invite button")).toBeVisible();
  await page.screenshot({ path: info.outputPath("minimum.png"), fullPage: true });
  const task = page.locator("#start-task"), report = page.locator(".dj-evidence");
  await task.fill("Pack one presorted T-shirt into a plastic mailer and seal the bag.");
  await expect(report).toContainText("presented shirt");
  await page.locator("#start-per-hour").fill("40");
  await expect(report).toContainText("sustain 40");
  await task.fill("One to four glass bottles in a cardboard carton. Check order, insert slip, tape and label.");
  await page.locator("#start-per-hour").fill("200");
  await expect(report).toContainText("without breakage");
  await expect(report).toContainText("check the order, then insert the slip, then tape the carton, then apply the right label");
  await expect(report).toContainText("sustain 200");
  await expect(report).not.toContainText("shirt");
  await expect(page.locator(".dj-invite button")).toBeVisible();
  await expect(page.locator(".dj-not-joined")).toBeVisible();
  await page.screenshot({ path: info.outputPath("carton.png"), fullPage: true });
  expect(writes).toEqual([]);
  expect(leaks).toEqual([]);
});

test("one email field is enough to confirm a suggested job and request a match", async ({ page, baseURL }) => {
  const { writes } = await fixtures(page, baseURL!);
  await page.goto(example("fold"));
  await expect(page.locator("#start-email")).toBeHidden();
  await expect(page.locator("#start-location")).toBeHidden();
  await page.getByRole("button", { name: "Email me when there’s a match" }).click();
  const form = page.locator("form.dj-updates");
  await expect(form.locator("input:visible, textarea:visible, select:visible")).toHaveCount(1);
  const email = form.getByLabel("Email for updates");
  await expect(email).toBeFocused();
  await email.fill("fold@example.test");
  expect(writes).toEqual([]);
  await email.press("Enter");
  await expect(form.getByRole("alert")).toContainText("try again");
  await email.press("Enter");
  const code = form.getByLabel("Verification code");
  await expect(code).toBeFocused();
  await code.fill("123456");
  await code.press("Enter");
  await expect(page.getByText("Email verified")).toBeVisible();
  expect(writes.map(w => w.path)).toEqual(["/api/task-updates/request", "/api/task-updates/request", "/api/task-updates/verify"]);
  expect(writes[1].body).toEqual({ email: "fold@example.test", kind: "laundry_folding", task: JOB_EXAMPLES.find(job => job.key === "fold")!.starter,
    source: "accepted", consent: UPDATE_VERSION });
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
    const meeting = page.getByRole("button", { name: "Post my job and request contact" });
    if (ask) {
      await expect(meeting).toBeVisible();
      await expect(page.locator("#post-details")).toContainText("list your job publicly");
      await expect(page.locator("#start-pay")).toBeHidden();
      await expect(page.locator("#request-updates")).toBeHidden();
    } else await expect(page.locator("#start-location")).toBeHidden();
    await page.locator("#start-task").fill("Fold clean laundry.");
    await expect(meeting).toBeHidden();
    await expect(page.locator("#start-pay")).toBeVisible();
    expect({ writes, leaks, analytics }).toEqual({ writes: [], leaks: [], analytics: [] });
  });
}
