/**
 * Lane D (2026-11-29 stress test): the site adds its video later, from its described job's page. Each test posts its own
 * job, opens the emailed link (the poster is then proven and the job listed as a described job), presses "Add a video",
 * agrees, and sends:
 * - a good .mp4 (the synthetic fixture), then the job read as a video job once its clip is published;
 * - a wrong file: text renamed .mp4, a PNG, a PNG renamed .mp4; then a good one;
 * - a .mov (made here with ffmpeg, a synthetic test pattern with a tone);
 * - a file over the 1 GB limit (1,000,000,000 bytes since 2026-12-02; sparse, made in the evidence folder and never
 *   committed): refused in the browser before any byte;
 * - an upload cut off by the network, then retried; a page closed and a page reloaded mid-upload, then sent again;
 * - a second upload: the same link again, and "Send a new video" (on the page, or under Job settings).
 * Every outbox is written to `<evidence>/outbox/<case>.json`.
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync, writeSync } from "node:fs";
import path from "node:path";
import { MAX_CAPTURE_VIDEO_BYTES, VIDEO_TOO_LARGE } from "../../client/src/lib/captureVideoLimit";
import { ORIGIN, firestoreDoc, jobRecord, localOnly, publishCompanyClip, tick } from "../helpers/journey";
import { EVIDENCE, VIDEO, agreeToRecording, approveCompany, chooseFile, companyD, companyJob, companyTerms, dumpOutbox, note, openAddVideo, pageText, postDescribed,
  proveByEmail, shot, siteFor, uploadStatus } from "./qa-d-helpers";

const FILES = path.join(EVIDENCE, "files");
const file = (name: string) => path.join(FILES, name);
const TASK = "Pick up the sealed carton from the end of the conveyor and place it on the cart.";

test.beforeAll(() => {
  mkdirSync(FILES, { recursive: true });
  writeFileSync(file("notes-renamed.mp4"), "This is a text file, not a video.\n".repeat(20));
  // A 1x1 PNG, then the same bytes named .mp4.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  writeFileSync(file("photo.png"), png);
  writeFileSync(file("photo-renamed.mp4"), png);
  if (!existsSync(file("synthetic.mov"))) execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=15:duration=3",
    "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
    "-f", "mov", file("synthetic.mov")]);
  // About 8 MB, for the uploads cut off on the way: the fixture's bytes, then random padding (the route reads only the head
  // before it stores; none of these uploads is meant to finish).
  if (!existsSync(file("padded-8mb.mp4"))) writeFileSync(file("padded-8mb.mp4"), Buffer.concat([readFileSync(VIDEO), randomBytes(8 * 1024 * 1024)]));
  // Over the 1 GB limit by one byte, sparse: it takes no disk space. Never committed (the evidence folder is untracked).
  const big = file("over-limit-sparse.mp4");
  if (!existsSync(big)) { const fd = openSync(big, "w"); closeSync(fd); }
  execFileSync("truncate", ["-s", String(MAX_CAPTURE_VIDEO_BYTES + 1), big]);
  const head = readFileSync(VIDEO).subarray(0, 64);
  const fd = openSync(big, "r+"); writeSync(fd, head, 0, head.length, 0); closeSync(fd);
});

/** A listed described job with the agreement given, the page on its upload step. */
async function readyToUpload(page: Page, request: APIRequestContext, label: string, task = TASK) {
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const site = siteFor(Date.now(), label);
  const { requestId } = await postDescribed(page, site, task);
  const ownerToken = await proveByEmail(page, request, requestId);
  await page.goto(`/capture-upload/${ownerToken}`);
  await expect(page.getByTestId("add-video-card")).toBeVisible({ timeout: 30_000 });
  await openAddVideo(page);
  await agreeToRecording(page);
  await expect(page.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
  return { site, requestId, ownerToken, missing };
}

test("a good upload: received, read, and the job then read as a video job", async ({ page, request }) => {
  const { requestId, ownerToken, missing } = await readyToUpload(page, request, "good");
  const sent = await chooseFile(page, VIDEO);
  expect(sent.status).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await shot(page, "upload-good-received");
  const received = await pageText(page);
  // Until its clip is published the job stays listed as a described job.
  const beforeClip = (await jobRecord(request, requestId)).access;
  expect((await tick(request, requestId)).finished).toBe(true);
  const afterTick = (await jobRecord(request, requestId)).access;
  await publishCompanyClip(request, requestId);
  const afterClip = (await jobRecord(request, requestId)).access;
  expect(afterClip).toEqual({ listed: true, reason: "simulation_not_ready" });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your job" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("add-video-card")).toHaveCount(0);
  await shot(page, "upload-good-listed");
  const job = await firestoreDoc(request, `inboundRequests/${requestId}`);
  note("upload-good", { requestId, upload: sent, beforeClip, afterTick, afterClip, received, listedText: await pageText(page),
    status: (await uploadStatus(request, ownerToken)).body, description_authority: (job!.request as any).description_authority,
    consent_attestation: (job!.request as any).consent_attestation, simulation_on_request: job!.simulation_on_request ?? null });
  await dumpOutbox(request, requestId, "upload-good");
  expect(missing).toEqual([]);
});

for (const [label, name, expected] of [
  ["text-renamed", "notes-renamed.mp4", "This file does not look like a video. Upload the .mov or .mp4 straight from your phone's camera."],
  ["png", "photo.png", "Upload a video straight from your phone — .mov or .mp4."],
  ["png-renamed", "photo-renamed.mp4", "This file does not look like a video. Upload the .mov or .mp4 straight from your phone's camera."],
] as const) {
  test(`a wrong file (${label}) is refused with its reason, nothing is kept, and a good one goes through after`, async ({ page, request }) => {
    const { requestId, ownerToken, missing } = await readyToUpload(page, request, `wrong-${label}`);
    const refused = await chooseFile(page, file(name));
    expect(refused.status).toBe(415);
    expect(refused.body?.error).toBe(expected);
    await expect(page.getByText(expected, { exact: false })).toBeVisible({ timeout: 30_000 });
    await shot(page, `upload-wrong-${label}`);
    const told = await pageText(page);
    const retryOffered = await page.getByRole("button", { name: "Try the selected video again" }).count();
    const status = (await uploadStatus(request, ownerToken)).body;
    expect(status?.captureReceived).not.toBe(true);
    expect((await jobRecord(request, requestId)).access).toEqual({ listed: true, reason: "no_video_yet" });
    const good = await chooseFile(page, VIDEO);
    expect(good.status).toBeLessThan(300);
    await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    note(`upload-wrong-${label}`, { requestId, refused, told, retryOffered, status, good });
    await dumpOutbox(request, requestId, `upload-wrong-${label}`);
    // Refused outright: the server's sentence is the whole answer, and the same file is not offered again (finding D).
    expect(told).not.toContain("We couldn't confirm your video arrived");
    expect(retryOffered).toBe(0);
    expect(missing).toEqual([]);
  });
}

test("a .mov is accepted, read and its clip published", async ({ page, request }) => {
  const { requestId, missing } = await readyToUpload(page, request, "mov");
  const sent = await chooseFile(page, file("synthetic.mov"));
  expect(sent.status).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const ticked = await tick(request, requestId);
  expect(ticked.finished).toBe(true);
  await publishCompanyClip(request, requestId);
  expect((await jobRecord(request, requestId)).access.listed).toBe(true);
  const health = await (await request.get(`${ORIGIN}/api/reliability/health`)).json();
  note("upload-mov", { requestId, sent, ticked, modelUploads: health.videoModel.uploads.slice(-2) });
  await dumpOutbox(request, requestId, "upload-mov");
  expect(missing).toEqual([]);
});

test("a file over the limit is refused before any byte is sent, in words the site can act on", async ({ page, request }) => {
  const { requestId, ownerToken, missing } = await readyToUpload(page, request, "toolarge");
  const posts: string[] = [];
  page.on("request", sent => { if (sent.method() === "POST" && /\/api\/self-capture\/uploads\/[^/]+$/.test(new URL(sent.url()).pathname)) posts.push(sent.url()); });
  expect(statSync(file("over-limit-sparse.mp4")).size).toBe(MAX_CAPTURE_VIDEO_BYTES + 1);
  await page.locator('input[type="file"]').first().setInputFiles(file("over-limit-sparse.mp4"));
  await expect(page.getByText(VIDEO_TOO_LARGE, { exact: true })).toBeVisible({ timeout: 30_000 });
  await shot(page, "upload-too-large");
  const told = await pageText(page);
  const retryOffered = await page.getByRole("button", { name: "Try the selected video again" }).count();
  note("upload-too-large", { requestId, posts, told, retryOffered, status: (await uploadStatus(request, ownerToken)).body });
  expect(posts).toEqual([]);
  // The same file cannot succeed, so the page does not offer to send it again (outreach-site-walk.spec.ts says the same).
  expect(retryOffered, "finding D: 'Try the selected video again' is offered for a file over the limit").toBe(0);
  await dumpOutbox(request, requestId, "upload-too-large");
  expect(missing).toEqual([]);
});

test("an upload cut off by the network: the site is told, retries, and the video is received", async ({ page, request }) => {
  const { requestId, ownerToken, missing } = await readyToUpload(page, request, "cutoff");
  let cut = 0;
  await page.route(url => /\/api\/self-capture\/uploads\/[^/]+$/.test(url.pathname), async route => {
    if (route.request().method() === "POST" && cut === 0) { cut++; return route.abort("connectionreset"); }
    return route.continue();
  });
  await page.locator('input[type="file"]').first().setInputFiles(file("padded-8mb.mp4"));
  const retry = page.getByRole("button", { name: "Try the selected video again" });
  await expect(retry).toBeVisible({ timeout: 30_000 });
  await shot(page, "upload-cutoff-told");
  const told = await pageText(page);
  const statusAfterCut = (await uploadStatus(request, ownerToken)).body;
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/self-capture\/uploads\/[^/]+$/.test(new URL(response.url()).pathname), { timeout: 120_000 });
  await retry.click();
  const second = await answered;
  expect(second.status(), await second.text().catch(() => "")).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  note("upload-cutoff", { requestId, cut, told, statusAfterCut: { captureReceived: statusAfterCut?.captureReceived, uploadState: statusAfterCut?.uploadState,
    state: statusAfterCut?.state } });
  await dumpOutbox(request, requestId, "upload-cutoff");
  expect(missing).toEqual([]);
});

/**
 * Keep this page's upload on its way while the page is closed or reloaded. In Chromium, its network emulation slows the
 * upload so a few MB take many seconds, and part of the body reaches the server. WebKit and Firefox have no such
 * emulation (a DevTools session is Chromium's alone, stress test 2026-12-04 run webkit-pick): there the first upload is
 * held before it leaves the browser and never answered, so the page goes while its upload is still in flight and no byte
 * of it reaches the server (a body cut off part-way at the server is the test below). Later uploads go through.
 */
async function slowUploads(page: Page, bytesPerSecond: number) {
  if (page.context().browser()?.browserType().name() === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: bytesPerSecond });
    return;
  }
  let held = 0;
  await page.route(url => /\/api\/self-capture\/uploads\/[^/]+$/.test(url.pathname), async route => {
    if (route.request().method() === "POST" && held++ === 0) return;
    return route.continue();
  });
}

for (const how of ["closed", "reloaded"] as const) {
  test(`a page ${how} mid-upload: nothing half-kept, and the video is sent again from the link`, async ({ page, request, browser }) => {
    const { site, requestId, ownerToken, missing } = await readyToUpload(page, request, `mid-${how}`);
    await slowUploads(page, 128 * 1024);
    await page.locator('input[type="file"]').first().setInputFiles(file("padded-8mb.mp4"));
    await expect(page.getByRole("progressbar", { name: "Upload progress" })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(5_000);
    const progressText = await pageText(page);
    const statusMidway = (await uploadStatus(request, ownerToken)).body;
    await shot(page, `upload-mid-${how}-before`);
    let target = page;
    if (how === "closed") {
      await page.close();
      const context = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": site.ip } });
      await localOnly(context, missing);
      target = await context.newPage();
      await target.goto(`/capture-upload/${ownerToken}`);
    } else {
      await page.reload();
    }
    await expect(target.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    // Give the server time to notice the dropped request.
    await target.waitForTimeout(3_000);
    const statusAfter = (await uploadStatus(request, ownerToken)).body;
    const pageAfter = await pageText(target);
    await shot(target, `upload-mid-${how}-after`);
    // Sent again from the link (the upload step, the file input, the video), unless the bytes in flight still arrived
    // before the browser dropped the request (seen once: the throttle ends with the page).
    await expect(target.getByTestId("add-video-card").or(target.locator('input[type="file"]')).or(target.getByText("We're watching your video.")))
      .toBeVisible({ timeout: 30_000 }).catch(() => undefined);
    const arrivedAnyway = statusAfter?.captureReceived === true;
    if (!arrivedAnyway && await target.getByTestId("add-video-card").count()) await openAddVideo(target);
    if (!arrivedAnyway) await expect(target.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
    const again = arrivedAnyway ? { status: 0, body: { skipped: "the interrupted upload arrived whole" } } : await chooseFile(target, VIDEO);
    note(`upload-mid-${how}`, { requestId, progressText, statusMidway: { captureReceived: statusMidway?.captureReceived, uploadState: statusMidway?.uploadState },
      statusAfter: { captureReceived: statusAfter?.captureReceived, uploadState: statusAfter?.uploadState, state: statusAfter?.state,
        holdReason: statusAfter?.holdReason }, pageAfter, again });
    expect(statusMidway?.captureReceived, "the throttled upload was still on its way").not.toBe(true);
    if (!arrivedAnyway) expect(again.status, JSON.stringify(again.body)).toBeLessThan(300);
    expect((await uploadStatus(request, ownerToken)).body?.captureReceived).toBe(true);
    await dumpOutbox(request, requestId, `upload-mid-${how}`);
    expect(missing).toEqual([]);
  });
}

test("the server: a body cut off part-way leaves nothing stored and no lock, and the next upload goes through", async ({ page, request }) => {
  const { site, requestId, ownerToken, missing } = await readyToUpload(page, request, "socket-cut");
  const port = Number(new URL(ORIGIN).port);
  const boundary = "----laneDcut";
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="video"; filename="cut.mp4"\r\nContent-Type: video/mp4\r\n\r\n`);
  const bytes = readFileSync(file("padded-8mb.mp4"));
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const total = head.length + bytes.length + tail.length;
  const outcome = await new Promise<string>(resolve => {
    const sent = http.request({ host: "127.0.0.1", port, method: "POST", path: `/api/self-capture/uploads/${ownerToken}`, headers: {
      "Content-Type": `multipart/form-data; boundary=${boundary}`, "Content-Length": String(total), "X-Forwarded-For": site.ip } });
    sent.on("response", response => { resolve(`answered ${response.statusCode}`); response.resume(); });
    sent.on("error", error => resolve(`error ${error.message}`));
    sent.write(head);
    sent.write(bytes.subarray(0, 2 * 1024 * 1024), () => setTimeout(() => { sent.destroy(); resolve("cut after 2 MB"); }, 500));
  });
  await page.waitForTimeout(2_000);
  const statusAfter = (await uploadStatus(request, ownerToken)).body;
  const health = await (await request.get(`${ORIGIN}/api/reliability/health`)).json();
  // The site sends again from its page.
  await page.reload();
  if (await page.getByTestId("add-video-card").count()) await openAddVideo(page);
  await expect(page.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
  const again = await chooseFile(page, VIDEO);
  note("upload-socket-cut", { requestId, outcome, statusAfter: { captureReceived: statusAfter?.captureReceived, uploadState: statusAfter?.uploadState,
    state: statusAfter?.state }, again, health: { generateCalls: health.videoModel?.generateCalls } });
  expect(statusAfter?.captureReceived).not.toBe(true);
  expect(again.status, JSON.stringify(again.body)).toBeLessThan(300);
  await dumpOutbox(request, requestId, "upload-socket-cut");
  expect(missing).toEqual([]);
});

test("a second upload: the same link again, then 'Send a new video' on the job page", async ({ page, request, browser }) => {
  // Finding D-8, fixed (owner, 2026-11-30): while the new video is prepared, companies keep the earlier sound-free clip
  // (`companyClipShown`), never "No video yet" and "Ask for a video" on a job that had a video.
  const { site, requestId, ownerToken, missing } = await readyToUpload(page, request, "second");
  expect((await chooseFile(page, VIDEO)).status).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  expect((await tick(request, requestId)).finished).toBe(true);
  await publishCompanyClip(request, requestId);
  expect((await jobRecord(request, requestId)).access).toEqual({ listed: true, reason: "simulation_not_ready" });
  // The same link, a second file straight to the route: refused, the first video kept, and the way to replace it named.
  const again = await request.post(`${ORIGIN}/api/self-capture/uploads/${ownerToken}`, { headers: { "X-Forwarded-For": site.ip },
    multipart: { video: { name: "second.mp4", mimeType: "video/mp4", buffer: readFileSync(file("padded-8mb.mp4")) } } });
  const againBody = await again.json().catch(() => null);
  expect(again.status()).toBe(409);
  expect(againBody).toMatchObject({ code: "capture_already_saved", captureReceived: true });
  // "Send a new video": on the page before the first look; under Job settings once the job's answer shows. Looked for
  // once the job's status is read, which decides between the two: opened before, it moved as the answer came (WebKit,
  // stress test 2026-12-03; this page shows no "Checking where your job stands…" to wait out).
  const statusRead = page.waitForResponse(response => new URL(response.url()).pathname === `/api/site-task-brief/${ownerToken}/status`
    && response.ok(), { timeout: 30_000 });
  await page.reload();
  await statusRead;
  await expect(page.getByRole("heading", { level: 1, name: "Your job" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Checking where your job stands…")).toHaveCount(0, { timeout: 30_000 });
  if (!await page.getByText("Send a new video", { exact: true }).count()) await page.getByRole("button", { name: "Job settings ›" }).click();
  const settings = page.getByText("Send a new video", { exact: true });
  await expect(settings.first()).toBeVisible({ timeout: 30_000 });
  const newVideo = page.getByRole("button", { name: "Send a new video" });
  if (!await newVideo.count()) await settings.first().click();
  await newVideo.click();
  await page.waitForURL(url => url.pathname.startsWith("/capture-upload/") && !url.pathname.endsWith(ownerToken), { timeout: 30_000 });
  await expect(page.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
  const replacementPage = await pageText(page);
  const sent = await chooseFile(page, file("synthetic.mov"));
  const replacement = { status: sent.status, body: sent.body, url: page.url() };
  expect(sent.status).toBeLessThan(300);
  const accessDuringReplacement = (await jobRecord(request, requestId)).access;
  // A company's read while the new video is prepared.
  const company = companyD(Date.now(), 7);
  const idToken = await approveCompany(request, company);
  const terms = await companyTerms(browser, company, requestId);
  const companyDuring = (await companyJob(request, idToken, requestId)).body as Record<string, any> | null;
  await shot(terms.page, "upload-second-company-during-replacement");
  await terms.context.close();
  await tick(request, requestId);
  const afterReplacement = (await jobRecord(request, requestId)).access;
  const job = await firestoreDoc(request, `inboundRequests/${requestId}`);
  note("upload-second", { requestId, again: { status: again.status(), body: againBody }, replacement, replacementPage,
    accessDuringReplacement, afterReplacement, active_capture_id: job?.active_capture_id ?? null,
    companyDuring: companyDuring ? { described: companyDuring.described ?? null, video: companyDuring.video ?? null, videoAsk: companyDuring.videoAsk ?? null } : null });
  await dumpOutbox(request, requestId, "upload-second");
  expect(missing).toEqual([]);
  expect(companyDuring?.described ?? null).toBeNull();
  expect(companyDuring?.video?.state).toBe("ready");
  expect(companyDuring?.videoAsk ?? null).toBeNull();
  expect(accessDuringReplacement.listed).toBe(true);
});
