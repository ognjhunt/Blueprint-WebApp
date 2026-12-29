import { expect, test, type Page } from "@playwright/test";
import { firstRequest } from "../server/utils/taskUpdateInput";

// Fictional measurements and the local synthetic transport movie only. This never
// sends a job, email, code or check to a real service or third-party video host.
const still = Buffer.from(
  "/9j/4AAQSkZJRgABAgAAAwAEAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABuAAEBAQAAAAAAAAAAAAAAAAAHBQYBAQEAAAAAAAAAAAAAAAAAAAEDEAACAgIBBAMBAQAAAAAAAAACAwQBBREGEgC0dAciNzEUEQABAgQFBQEBAAAAAAAAAAABBQMTERICFBYGMQRCMgBSQyIk/8AAEQgACQAQAwEiAAIRAAMRAP/aAAwDAQACEQMRAD8Aj5fiNRfiji6cJj5LbdCivmXS7txTmlHZKFm/ttbbYID/AAQGtd7LkfK24b5W403Hz0h1TIqpwkzSv8DQQuUbaurHQLs7Er10lW6vdaslwn5cv3L8lfb/AIf9TX6ZeMrtqzk5ooPDAhLzEGsN9Z4aqJV7Q+mXcZz8kpuuJGpUJHfuKg23dypPPSjEc+5UNgMUPWfzDlC1v87NW00nb//Z",
  "base64",
);
const task =
  "Put one sealed pack into each tray label up. Individually separated, varying positions. Finish 600 trays in an 8-hour shift.";
const evidence = {
  setup: "run-0123456789abcdef",
  source: "Test lab",
  href: "https://example.org/bench",
  arms: ["Example arm", "Example arm"],
  gripper: "Parallel grippers",
  cameras: "Two wrist views and an overhead camera",
  successes: 95,
  attempts: 100,
  elapsedSeconds: 4560,
  clips: [
    {
      source: "Test lab",
      href: "https://example.org/run",
      id: "clip-aaaaaaaaaaaaaaaa",
      title: "One pack into each tray",
      difference: "Confirm the pack size.",
      format: "video/mp4",
    },
  ],
};
async function check(page: Page, origin: string, scenario: "matched" | "outside" | "empty" = "matched") {
  const clips: boolean[] = [];
  const writes: any[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      "blueprint_cookie_consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false }),
    ),
  );
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    const send = (json: unknown) => route.fulfill({ json });
    if (url.origin !== origin) return send({});
    if (path === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
    if (path === "/api/job-check")
      return send({
        managedReview: true,
        kind: "packing_kitting",
        related: true,
        uncertain: false,
        focus: "packing trays",
        verdict: "likely",
        scope: "packing trays",
        goal: "output",
        approach: "A pair of arms can position one pack at a time.",
        question: null,
        facts: {
          steps: ["Put one sealed pack into each tray"],
          constraints: ["label up"],
          quantities: ["600 trays"],
          exceptions: [],
          bottlenecks: [],
          secondary: [],
          future: [],
          retained: null,
        },
        target: { value: 600, period: "shift", unit: "trays", quote: "Finish 600 trays in an 8-hour shift." },
        basis: { shiftHours: 8, people: 1, weekHours: 40, payroll: "unknown" },
        firstRobot: {
          task: "tray",
          item: "bag",
          feed: "separate",
          unit: "tray",
          variation: ["pose"],
          finish: ["single", "up"],
          scope: scenario === "outside" ? "out_of_scope" : "first_robot",
        },
      });
    if (path.startsWith("/api/task-updates/robot/")) {
      const data = req.postDataJSON();
      if (path.endsWith("/check"))
        return send(
          scenario === "empty"
            ? { reason: "no_evidence" }
            : data.work.units === 600
              ? { reason: "matched", run: evidence }
              : { reason: "pace" },
        );
      if (path.endsWith("/clip")) {
        clips.push(data.poster);
        return data.poster
          ? route.fulfill({ contentType: "image/jpeg", body: still })
          : route.fulfill({ contentType: "video/mp4", path: "e2e/fixtures/synthetic-transport.mp4" });
      }
      writes.push(data);
      return send({ ok: true });
    }
    if (path.startsWith("/api/")) return send({});
    return route.continue();
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Could a robot handle this task?" })).toBeVisible();
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  return { clips, writes, errors };
}

for (const width of [390, 1280])
  test(`first robot · from home to measured run and private review at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 880 });
    const { clips, writes, errors } = await check(page, baseURL!);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await expect(page.locator("h1:visible")).toHaveText("Yes, this is possible now");
    await expect(page.getByText("2 × Example arm")).toBeVisible();
    await expect(page.getByText(/No match on Fullshift yet/)).toHaveCount(0);
    await expect(button("Watch a successful run")).toBeVisible();
    await expect(page.getByText(/95 of 100 attempts/)).toBeVisible();
    expect(clips).toEqual([true]);
    expect(writes).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.FULLSHIFT_UI_PROOF)
      await page.screenshot({ path: `${process.env.FULLSHIFT_UI_PROOF}/yes-${width}.png`, fullPage: true });
    await button("Watch a successful run").click();
    await expect(page.locator("video.fr-media")).toBeVisible();
    expect(clips).toEqual([true, false]);
    if (width === 390) {
      await button("Check or change job details").click();
      await page.getByLabel("Good units needed").fill("601");
      await expect(page.locator("h1:visible")).toHaveText("Not yet");
      await expect(page.locator(".fr-evidence")).toHaveCount(0);
      await expect(button("Tell me when it’s possible")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (process.env.FULLSHIFT_UI_PROOF)
        await page.screenshot({ path: `${process.env.FULLSHIFT_UI_PROOF}/no-${width}.png`, fullPage: true });
    } else {
      await button("Check the economics").click();
      await expect(page.getByRole("heading", { name: "Would it pay for itself?" })).toBeFocused();
      await button("Request a review").click();
      await page.getByLabel("Work email").fill("buyer@example.org");
      await page.getByLabel(/My business wants/).check();
      await button("Send me a code").click();
      await page.getByLabel("Email code").fill("223344");
      await button("Confirm review request").click();
      await expect(page.getByText("Review requested", { exact: true })).toBeVisible();
      expect(writes).toHaveLength(2);
      expect(writes[0].request).not.toHaveProperty("economics");
      expect(writes[1].request.work.units).toBe(600);
      expect(writes[1].request.shownSetup).toBe(evidence.setup);
      expect(writes[0].request).toEqual(writes[1].request);
      firstRequest.parse(writes[1].request);
    }
    expect(errors).toEqual([]);
  });

test("an empty database never falls through to the agent’s likely verdict", async ({ page, baseURL }) => {
  const { clips, writes, errors } = await check(page, baseURL!, "empty");
  await expect(page.locator("h1:visible")).toHaveText("Not yet");
  await expect(page.getByRole("button", { name: "Tell me when it’s possible" })).toBeVisible();
  await expect(page.locator(".fr-evidence")).toHaveCount(0);
  expect([clips, writes, errors]).toEqual([[], [], []]);
});

test("outside scope does not collect email, promote equipment or show a calculator", async ({ page, baseURL }) => {
  const { clips, writes, errors } = await check(page, baseURL!, "outside");
  await expect(page.locator("h1:visible")).toHaveText("Not something we do");
  await expect(page.locator(".fr-result button, .fr-result input, .fr-result video")).toHaveCount(0);
  expect([clips, writes, errors]).toEqual([[], [], []]);
});

// The public site can deploy before the private service. Exercise that real
// build separately from the older VITE_POSTING_OPEN fixture suite.
for (const width of [390, 1280])
  test(`published setup · a private comparison stays out of the delivery inquiry at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    // Keep the dated public review within its validity window in this test.
    await page.clock.setFixedTime(new Date("2026-12-29T18:00:00Z"));
    const writes: { path: string; body: any }[] = [];
    const token = "b".repeat(40) + "." + "c".repeat(64);
    await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent",
      JSON.stringify({ necessary: true, analytics: false, marketing: false })));
    await page.route("**/*", async (route) => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname;
      const send = (json: unknown, status = 200) => route.fulfill({ json, status });
      if (url.origin !== baseURL) return send({});
      if (path === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
      if (path === "/api/job-check") return send({
        kind: "other", related: false, uncertain: false, focus: "clearing the table", verdict: "likely",
        scope: "putting these items on a tray", siteState: "TX", goal: "staffing", demoId: "setup-clear-table-to-tray",
        approach: "Two arms can pick up loose, light items and put them on a tray.", question: null,
        facts: { steps: [], constraints: [], quantities: [], exceptions: [], bottlenecks: [], secondary: [], future: [], retained: null },
        firstRobot: { scope: "first_robot", task: "clearTable", item: "setting", feed: "table", unit: "tray",
          variation: ["pose"], finish: ["clear"] },
      });
      if (path.startsWith("/api/")) {
        if (req.method() === "POST") writes.push({ path, body: req.postDataJSON() });
        return path === "/api/task-updates/waitlist" ? send({ ok: true, editToken: token }, 202) : send({ ok: true });
      }
      return route.continue();
    });
    await page.goto("/");
    await page.locator(".hero-box textarea").fill("Clear cutlery, small lids and paper cups from a table in Texas onto a tray.");
    await page.getByRole("button", { name: "Check my job" }).click();
    await expect(page.locator("h1:visible")).toHaveText("A similar task has been demonstrated");
    const wanted = page.getByRole("region", { name: "Want this setup?" });
    await expect(wanted.locator("video")).toHaveAttribute("src", "/setups/tray.mp4");
    await expect(wanted).toContainText("24 of 25 right, at about 93 an hour");
    await expect(wanted).toContainText("2 × I2RT YAM");
    await page.getByText("Compare labor and robot costs").click();
    await page.getByLabel("Hours the robot would work").fill("65");
    await expect(page.getByText("$3 per active hour", { exact: true })).toBeVisible();
    await expect(page.getByText(/Equipment and setup estimate/)).toContainText("$13,016.50–$16,016.50");
    await page.getByLabel("Paid team hours today").fill("100");
    await page.getByLabel("Labor cost per hour").fill("25");
    await page.getByLabel("Paid hours you’d actually save").fill("60");
    await page.getByLabel("Upkeep and other costs").fill("5");
    await expect(page.getByText("13.1–16.1 months", { exact: true })).toBeVisible();
    await page.getByLabel("Hours the robot would work").fill("125");
    await expect(page.getByText(/31-day month/)).toBeVisible();
    await expect(page.getByText("13.1–16.1 months", { exact: true })).toHaveCount(0);
    await page.getByLabel("Hours the robot would work").fill("65");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(writes).toEqual([]);
    if (process.env.FULLSHIFT_UI_PROOF)
      await page.screenshot({ path: `${process.env.FULLSHIFT_UI_PROOF}/published-${width}.png`, fullPage: true });
    await page.getByText("Compare labor and robot costs").click();
    const form = page.locator("form.dj-updates");
    await form.getByLabel("Work email").fill("manager@example.test");
    await form.getByLabel("Work email").press("Enter");
    await expect(form.getByLabel("Who receives it?")).toBeVisible();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ path: "/api/task-updates/waitlist", body: { request: { setup: "setup-clear-table-to-tray" } } });
    expect(JSON.stringify(writes)).not.toMatch(/activeHours|economics|shareNumbers|firstRobot|destination/);
  });
