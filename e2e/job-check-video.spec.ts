import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { ADVICE_VERSION } from "../client/src/lib/jobAdvice";
import { JOB_CHECK_VIDEO_STATEMENT, JOB_CHECK_VIDEO_STATEMENT_VERSION } from "../client/src/lib/jobCheckVideo";

// A video added to a job check on the home page (owner, 2026-12-20). Every server answer here is made up: nothing is sent
// to a real check, a real reader or real storage. Set JOB_CHECK_VIDEO_SHOTS to a folder to keep pictures of each step.
const SHOTS = process.env.JOB_CHECK_VIDEO_SHOTS;
const VIDEO = "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11";
const task = "Sort returns by condition in Columbus, Ohio. Flag unreadable labels for a person.";
// The first bytes of an MP4 and filler: enough to be a file, not a film. This browser cannot open it, so its length is
// left to the server, as for a phone's own format on another machine.
const clip = { name: "returns line.mp4", mimeType: "video/mp4", buffer: Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(4096)]) };
const advice = (capability: string) => ({ kind: "sorting", goal: "quality", related: true, capability, question: null,
  facts: { steps: ["Sort returns by condition"], constraints: [], quantities: [], exceptions: ["Flag unreadable labels for a person."],
    bottlenecks: [], secondary: [], future: [], retained: null } });
const FROM_WORDS = "flag unreadable labels for a person without stopping the line";
const WITH_VIDEO = "sort returns and set aside the ones with torn labels";

async function server(page: Page, origin: string, video: { upload?: number; states?: string[]; available?: boolean; secondCheck?: number } = {}) {
  const checks: { source: string | undefined; body: unknown }[] = [];
  const uploads: { statement: boolean; file: boolean; csrf: string | undefined }[] = [];
  const deleted: string[] = [];
  const states = [...(video.states ?? ["reading", "read"])];
  await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (url.origin !== origin) return send({});
    if (path === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
    if (path === "/api/job-check" && request.method() === "POST") {
      const body = request.postDataJSON();
      checks.push({ source: request.headers()["x-job-check-source"], body });
      if (body.video && video.secondCheck) return send({}, video.secondCheck);
      // The server says with its answer whether it used the video.
      return body.video ? route.fulfill({ json: advice(WITH_VIDEO), headers: { "X-Job-Check-Video": "used" } }) : send(advice(FROM_WORDS));
    }
    if (path === `/api/job-check/video/${VIDEO}` && request.method() === "DELETE") { deleted.push(path); return route.fulfill({ status: 204 }); }
    if (path === "/api/job-check/video" && request.method() === "POST") {
      const raw = request.postDataBuffer()?.toString("latin1") ?? "";
      uploads.push({ statement: raw.includes(JOB_CHECK_VIDEO_STATEMENT_VERSION), file: raw.includes('filename="returns line.mp4"'), csrf: request.headers()["x-csrf-token"] });
      return video.upload ? send({ code: "fixture" }, video.upload) : send({ video: VIDEO }, 201);
    }
    if (path === `/api/job-check/video/${VIDEO}`) return send({ status: states.length > 1 ? states.shift() : states[0] });
    if (path === "/api/public/job-check-video") return send({ available: video.available ?? true });
    if (path === "/api/public/job-offers") return send({ companies: [] });
    if (path.startsWith("/api/")) return send({ items: [], questions: [], state: "held" });
    return route.continue();
  });
  return { checks, uploads, deleted };
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function shot(page: Page, name: string, fullPage = false) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
}

for (const width of [390, 1280]) test(`the words answer first, then the check runs again with the video, at ${width}px`, async ({ page, baseURL }) => {
  const { checks, uploads } = await server(page, baseURL!);
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/");
  // The button is in the row; nothing about a video is said until one is chosen.
  await expect(page.getByRole("button", { name: "Add video" })).toBeVisible();
  await expect(page.getByText(JOB_CHECK_VIDEO_STATEMENT)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check my job" })).toBeInViewport({ ratio: 1 });
  await shot(page, `home-${width}`);

  await page.getByLabel("Choose a video").setInputFiles(clip);
  await expect(page.getByText(`Video added: returns line.mp4. ${JOB_CHECK_VIDEO_STATEMENT}`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove video" })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.locator(".hero-box textarea").fill(task);
  await shot(page, `home-video-chosen-${width}`);
  // Choosing a file sends nothing. The press does.
  expect(uploads).toEqual([]);
  expect(checks).toEqual([]);

  await page.getByRole("button", { name: "Check my job" }).click();
  // The answer from the words comes first, with one line about the video under it.
  await expect(page.getByText(new RegExp(FROM_WORDS))).toBeVisible();
  await expect(page.locator(".dj-video")).toContainText(/Uploading your video|Reading your video/);
  await shot(page, `post-reading-${width}`, true);
  // Then the check runs once more with the video, and says so.
  await expect(page.getByText("This result includes your video.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(new RegExp(WITH_VIDEO))).toBeVisible();
  expect(checks).toEqual([
    { source: "home", body: { consent: ADVICE_VERSION, task } },
    { source: "video", body: { consent: ADVICE_VERSION, task, video: VIDEO } },
  ]);
  // One upload: the statement's version, the file, and the same CSRF token the check sends.
  expect(uploads).toEqual([{ statement: true, file: true, csrf: "synthetic-csrf" }]);
  expect(await fits(page)).toBe(true);
  await shot(page, `post-with-video-${width}`, true);
});

test("a video that is not taken or not read leaves the first answer in place and says so", async ({ page, baseURL }) => {
  const refused = await server(page, baseURL!, { upload: 429 });
  await page.goto("/");
  await page.getByLabel("Choose a video").setInputFiles(clip);
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByText(new RegExp(FROM_WORDS))).toBeVisible();
  await expect(page.locator(".dj-video")).toHaveText("We can’t take more videos today. This result uses your description only.");
  await shot(page, "post-video-not-taken", true);
  expect(refused.checks).toEqual([{ source: "home", body: { consent: ADVICE_VERSION, task } }]);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  const unread = await server(page, baseURL!, { states: ["unread"] });
  await page.goto("/");
  await page.getByLabel("Choose a video").setInputFiles(clip);
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByText(new RegExp(FROM_WORDS))).toBeVisible();
  await expect(page.locator(".dj-video")).toHaveText("We couldn’t read your video. This result uses your description only.", { timeout: 20_000 });
  expect(unread.checks).toEqual([{ source: "home", body: { consent: ADVICE_VERSION, task } }]);
});

test("without a video the home box sends exactly what it always sent", async ({ page, baseURL }) => {
  const { checks, uploads } = await server(page, baseURL!);
  await page.goto("/");
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByText(new RegExp(FROM_WORDS))).toBeVisible();
  await expect(page.locator(".dj-video")).toHaveCount(0);
  expect(checks).toEqual([{ source: "home", body: { consent: ADVICE_VERSION, task } }]);
  expect(uploads).toEqual([]);
});

test("the button is taken away when the server says no video can be read right now", async ({ page, baseURL }) => {
  await server(page, baseURL!, { available: false });
  const asked = page.waitForResponse(response => new URL(response.url()).pathname === "/api/public/job-check-video");
  await page.goto("/");
  await asked;
  await expect(page.getByRole("button", { name: "Add video" })).toHaveCount(0);
  await expect(page.getByLabel("Choose a video")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check my job" })).toBeVisible();
  await expect(page.getByRole("link", { name: "I deploy robots" }).first()).toBeVisible();
  await shot(page, "home-video-off");
});

// Independent review, 2026-12-20: a second check that failed used to turn a good answer into "We couldn't finish the check."
test("a second check that fails leaves the first answer and everything under it exactly as they were", async ({ page, baseURL }) => {
  const { checks } = await server(page, baseURL!, { secondCheck: 503 });
  await page.goto("/");
  await page.getByLabel("Choose a video").setInputFiles(clip);
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByText(new RegExp(FROM_WORDS))).toBeVisible();
  // The page settles by itself a moment after the first answer: with no company listed for this work, the heading goes
  // from "A robot could help…" to this once the list of companies has loaded. Wait for that before taking it as "before".
  const heading = "No match on Fullshift yet.";
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  // The line reads the same while the second check is out and after it has failed, so wait for the check itself to
  // have been made and answered before looking at the page (checking the list straight after the line raced on CI).
  await expect.poll(() => checks.map(check => check.source), { timeout: 20_000 }).toEqual(["home", "video"]);
  await page.waitForTimeout(750);
  await expect(page.locator(".dj-video")).toContainText("Your video was read. Your next check will include it.");
  // The same heading and the same answer; no failed check, no retry button, and the email form is still there.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  await expect(page.getByText(new RegExp(FROM_WORDS))).toBeVisible();
  await expect(page.getByText(/couldn’t finish the check|Try again/)).toHaveCount(0);
  await expect(page.getByLabel("Email for updates")).toBeVisible();
  await shot(page, "post-second-check-failed", true);
});

test("Remove video takes the video out of later checks and asks the server to delete it", async ({ page, baseURL }) => {
  const { deleted } = await server(page, baseURL!);
  await page.goto("/");
  await page.getByLabel("Choose a video").setInputFiles(clip);
  await page.locator(".hero-box textarea").fill(task);
  await page.getByRole("button", { name: "Check my job" }).click();
  await expect(page.getByText("This result includes your video.")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Remove video" }).click();
  await expect(page.locator(".dj-video")).toHaveText("Video removed. Your next check won’t use it.");
  await expect(page.getByRole("button", { name: "Remove video" })).toHaveCount(0);
  await expect.poll(() => deleted).toEqual([`/api/job-check/video/${VIDEO}`]);
  await shot(page, "post-video-removed", true);
});

// Owner, 2026-12-21: "Add video" belongs in the bottom left of the text box itself, as the Tab hint is in its bottom right.
// It was in the button row, where between about 800 and 1035 pixels wide it pushed "I deploy robots" onto a second line.
test("Add video sits in the bottom left of the text box at every width, and the two buttons keep their line", async ({ page, baseURL }) => {
  await server(page, baseURL!);
  for (const [width, height] of [[320, 640], [375, 667], [390, 844], [580, 900], [581, 900], [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const hero = page.locator("main .pp-hero");
    const at = `at ${width}x${height}`;
    const text = (await hero.getByRole("textbox").boundingBox())!;
    const add = (await hero.getByRole("button", { name: "Add video" }).boundingBox())!;
    // Inside the box, hard against its bottom left corner.
    expect(add.x - text.x, `left edge ${at}`).toBeGreaterThanOrEqual(0);
    expect(add.x - text.x, `left edge ${at}`).toBeLessThanOrEqual(16);
    expect(text.y + text.height - (add.y + add.height), `bottom edge ${at}`).toBeGreaterThanOrEqual(0);
    expect(text.y + text.height - (add.y + add.height), `bottom edge ${at}`).toBeLessThanOrEqual(10);
    expect(add.x + add.width, `inside the box ${at}`).toBeLessThanOrEqual(text.x + text.width);
    // The box keeps that strip clear: its own padding is at least as tall as the button's place in it, so words never run under.
    const reserved = await hero.getByRole("textbox").evaluate(el => parseFloat(getComputedStyle(el).paddingBottom));
    expect(reserved, `strip kept clear ${at}`).toBeGreaterThanOrEqual(text.y + text.height - add.y - 2);
    // The two buttons share their line, as they did before there was a video.
    const check = (await hero.getByRole("button", { name: "Check my job" }).boundingBox())!;
    const deploy = (await hero.getByRole("link", { name: "I deploy robots" }).boundingBox())!;
    expect(Math.abs((check.y + check.height / 2) - (deploy.y + deploy.height / 2)), `one line ${at}`).toBeLessThanOrEqual(2);
    expect(await fits(page), `nothing runs off the side ${at}`).toBe(true);
    if (width === 390 || width === 1280) await shot(page, `home-in-box-${width}`);
  }
  // Six lines of words: the box grows, and the button stays in its corner with the words above it.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const hero = page.locator("main .pp-hero");
  await hero.getByRole("textbox").fill(Array.from({ length: 6 }, (_, line) => `Line ${line + 1} of the description of the job.`).join("\n"));
  const text = (await hero.getByRole("textbox").boundingBox())!;
  const add = (await hero.getByRole("button", { name: "Add video" }).boundingBox())!;
  expect(text.y + text.height - (add.y + add.height)).toBeLessThanOrEqual(10);
  const lastLineBottom = await hero.getByRole("textbox").evaluate((el: HTMLTextAreaElement) =>
    el.getBoundingClientRect().top + el.clientTop + el.scrollHeight - parseFloat(getComputedStyle(el).paddingBottom));
  expect(lastLineBottom).toBeLessThanOrEqual(add.y + 2);
  await shot(page, "home-in-box-six-lines");
});

test("preview plays locally, closes, and allows removing and reselecting the same file", async ({ page, baseURL }) => {
  const { checks, uploads } = await server(page, baseURL!);
  await page.goto("/");
  const file = { name: "WhatsApp Video 2026-10-23 at 10.08.43 AM (1).mp4", mimeType: "video/mp4",
    buffer: fs.readFileSync("client/public/example-clips/cafe-cups.av1.mp4") };
  const picker = page.getByLabel("Choose a video");
  const preview = page.getByRole("button", { name: /Preview video/ });
  const dialog = page.getByRole("dialog", { name: "Video preview" });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await picker.setInputFiles(file);
    await expect(preview).toContainText(/\d+:\d\d · Preview video/);
    await expect.poll(() => preview.locator("video").evaluate(v => v.readyState)).toBeGreaterThanOrEqual(2);
    expect(await fits(page)).toBe(true);
    await shot(page, `preview-${width}`);
    await preview.click();
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.locator("video").evaluate(v => v.currentTime)).toBeGreaterThan(0);
    if (width === 390) await dialog.getByRole("button", { name: "Close preview" }).click();
    else await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator(".video-dialog video")).toHaveJSProperty("paused", true);
    await page.getByRole("button", { name: "Remove video" }).click();
    await expect(preview).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add video" })).toBeVisible();
  }
  expect(uploads).toEqual([]);
  expect(checks).toEqual([]);
});
