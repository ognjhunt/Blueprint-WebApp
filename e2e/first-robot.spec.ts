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
    await expect(page.locator("h1:visible")).toHaveText("Yes, a robot has done this.");
    await expect(page.getByText("2 × Example arm")).toBeHidden();
    await page.getByText("Equipment and technical details").press("Enter");
    await expect(page.getByText("2 × Example arm")).toBeVisible();
    await page.getByText("Equipment and technical details").press("Enter");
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
      await expect(page.getByRole("heading", { name: "How much could you save?" })).toBeFocused();
      await button("Request a deployment review").click();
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
for (const width of [320, 390, 1280])
  test(`published setup · a private comparison stays out of the deployment review at ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    const withTargets = width !== 320;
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
        ...(withTargets && {
          target: { quote: "75 trays per hour", value: 75, period: "hour", unit: "trays" },
          metrics: [{ label: "success rate", goal: "quality", target: 96, bound: "", unit: "percent" }],
        }),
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
    await page.locator(".hero-box textarea").fill("Clear cutlery, small lids and paper cups from the table onto a tray in Texas." +
      (withTargets ? " We need 75 trays per hour with 96% success." : ""));
    await page.getByRole("button", { name: "Check my job" }).click();
    await expect(page.locator("h1:visible")).toHaveText(withTargets ? "Yes, a robot has done this." : "A similar task has been demonstrated");
    const wanted = page.getByRole("region", { name: "Demonstrated performance" });
    await expect(wanted.locator("video")).toHaveAttribute("src", "/setups/tray.mp4");
    await expect(wanted).toContainText("24 of 25 successful attempts");
    await expect(wanted).toContainText("~93");
    await expect(wanted.getByText("Not given")).toHaveCount(withTargets ? 0 : 2);
    await expect(wanted.getByText("Target met")).toHaveCount(withTargets ? 2 : 0);
    if (withTargets) {
      await expect(wanted.getByRole("cell", { name: "75", exact: true })).toBeVisible();
      await expect(wanted.getByRole("cell", { name: "96%", exact: true })).toBeVisible();
      await expect(page.getByText(/beat your speed target by about 18 trays an hour.*matched your 96% success target exactly/)).toBeVisible();
    }
    await expect(page.getByText(/2 × I2RT YAM/)).toBeHidden();
    await expect(page.getByRole("slider")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "For robot providers" })).toHaveCount(0);
    await expect(page.getByText("$3 per active hour", { exact: true })).toBeVisible();
    await expect(page.getByText("About $13,000–$16,000", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Labor cost per hour")).toHaveValue("");
    if (process.env.FULLSHIFT_UI_PROOF)
      await page.screenshot({ path: `${process.env.FULLSHIFT_UI_PROOF}/initial-${width}.png`, fullPage: true });
    if (!withTargets) await page.getByLabel("Trays per day").fill("300");
    await page.getByLabel("Hours on this task per day").fill("4");
    await page.getByLabel("Days per week").fill("5");
    await page.getByLabel("People doing it together").fill("1");
    await expect(page.getByText("35 hours", { exact: true })).toBeVisible();
    await expect(page.getByText("300 of 300 trays a day")).toBeVisible();
    await page.getByLabel("Labor cost per hour").fill("25");
    await expect(page.getByText("$390 saved")).toBeVisible();
    await expect(page.getByText("33.5–41.2 months", { exact: true })).toBeVisible();
    await page.getByLabel("What would change for your team?").selectOption("unchanged");
    await expect(page.getByText("$485 more")).toBeVisible();
    await expect(page.getByText("33.5–41.2 months")).toHaveCount(0);
    await page.getByLabel("What would change for your team?").selectOption("oneForOne");
    await expect(page.getByText("33.5–41.2 months", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(writes).toEqual([]);
    await page.getByRole("button", { name: "$100", exact: true }).click();
    await expect(page.getByText("$590 saved")).toBeVisible();
    await page.getByRole("button", { name: "$0", exact: true }).click();
    await expect(page.getByText("$690 saved")).toBeVisible();
    await expect(page.getByText(/Hypothetical only/)).toBeVisible();
    await page.getByRole("button", { name: "$300", exact: true }).click();
    if (process.env.FULLSHIFT_UI_PROOF)
      await page.screenshot({ path: `${process.env.FULLSHIFT_UI_PROOF}/published-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Add capacity" }).click();
    if (!withTargets) await page.getByLabel("Extra trays per day").fill("300");
    await expect(page.getByText("$390 less")).toBeVisible();
    await page.getByLabel(/We’d pay extra/).check();
    await expect(page.getByText("$476 more")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.FULLSHIFT_UI_PROOF)
      await page.screenshot({ path: `${process.env.FULLSHIFT_UI_PROOF}/growth-${width}.png`, fullPage: true });
    await expect(page.getByRole("button", { name: "Request a deployment review" })).toBeVisible();
    const form = page.locator("form.dj-updates");
    await form.getByLabel("Work email").fill("manager@example.test");
    await form.getByLabel("Work email").press("Enter");
    await expect(form.getByRole("heading", { name: "Deployment review requested" })).toBeFocused();
    await expect(form.getByLabel("Who receives it?")).toBeHidden();
    await form.getByText("Optional site and delivery details").click();
    await expect(form.getByLabel("Who receives it?")).toBeVisible();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ path: "/api/task-updates/waitlist", body: { request: { setup: "setup-clear-table-to-tray" } } });
    expect(JSON.stringify(writes)).not.toMatch(/activeHours|economics|shareNumbers|firstRobot|destination|hourlyCost|staffing":|oneForOne|monthlyLaborHours|overtime":/);
  });
