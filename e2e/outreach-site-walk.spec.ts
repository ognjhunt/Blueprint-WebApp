/**
 * Outreach audit, 2026-11-27: a site's journey walked in a browser against the local stack, as a person at a site
 * would, desktop and phone, for what the core journey (`site-answer-journey.spec.ts`) does not reach:
 * - the page once a room-only package is delivered, and after the job's window ends. Simulation is switched off (owner,
 *   2026-12-24): neither is said anywhere on it. What the page says about a delivered package (gap 5, 2026-11-27) is
 *   covered with the switch on in `client/tests/components/SiteAnswer.test.tsx`;
 * - what the withdrawal tells the site about the copy Fullshift keeps;
 * - a draft started with no video;
 * - a video over the upload limit (only when the server runs with a small `SELF_CAPTURE_MAX_UPLOAD_BYTES`, passed to
 *   this process as `OUTREACH_SITE_MAX_UPLOAD_BYTES`).
 *
 * Same harness as the core journey: real handlers, Firebase emulators, a scripted video model, nothing sent.
 * It writes the delivered package and a past grant straight to the Firestore EMULATOR, as the Pipeline's signed
 * callbacks would; nothing leaves this machine.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { crossRuntimeArtifactDigest } from "../server/utils/crossRuntimeCanonical";
import { videoTooLargeMessage } from "../client/src/lib/captureVideoLimit";
import { FILMING_NOTICE } from "../client/src/lib/footageNotice";
import { PROJECT, VIDEO, localOnly, openEmailedLink, publishCompanyClip, startWithVideo, tick } from "./site-answer-journey-helpers";
import { pickSitePlace } from "./helpers/sitePlace";

const ORIGIN = `http://127.0.0.1:${process.env.ANSWER_JOURNEY_APP_PORT ?? "4183"}`;
const db = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT }));
// The recording statement under a share button still names a simulation until the owner approves its new words.
const noSimulationSection = async (page: Page) => {
  await expect(page.locator("#site-job-simulation")).toHaveCount(0);
  await expect(page.locator(".jp-chapter-packet, .jp-chapter-first-look").filter({ hasText: /simulation of your site|3D view/i })).toHaveCount(0);
};

function roomOnlyPackage(captureId: string) {
  const value = { schema_version: "website_company_simulation.v1", capture_id: captureId,
    simulation_revision: `sha256:${"4".repeat(64)}`, state: "ready", format: "zip_usd_scene_object_success_rule",
    content_type: "application/zip", digest: `sha256:${"5".repeat(64)}`, size_bytes: 1234,
    files: ["README.txt", "scene.usda", "scene/room.usdz", "scene/room_collision.usdz"],
    permission_basis: "site_sharing_statement", statement_version: "2026-11-23.v6", updated_at_epoch: 1_794_000_000,
    object_included: false };
  return { ...value, simulation_digest: crossRuntimeArtifactDigest(value, "simulation_digest") };
}

const pageText = async (page: Page) => (await page.locator("main, body").first().innerText()).replace(/\s+/g, " ");

for (const [label, viewport] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`${label}: the site's page from video to a delivered room-only package, the window's end, and withdrawal`, async ({ page, request }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(viewport);
    const missing: string[] = [];
    await localOnly(page.context(), missing);
    const stamp = Date.now();
    const started = await startWithVideo(page, `outreach-site-${label}-${stamp}@example.invalid`, `Testville ${stamp}, TX`);
    const { requestId } = started;
    const captureId = `walkthrough-${requestId}`;
    console.log(`[${label}] done screen:`, (await pageText(page)).slice(0, 600));
    await started.link.click();
    await expect(page.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible();
    console.log(`[${label}] job page, video in:`, (await pageText(page)).slice(0, 900));

    await tick(request, requestId);
    await publishCompanyClip(request, requestId);
    // Its poster opens the emailed link: a job posted from its description is listed, video or not, only then (finding D-5).
    await openEmailedLink(page.context(), request, requestId);
    await page.reload();
    await expect(page.getByText("Your job is ready for deployment companies, but no approved company can see it yet.")).toBeVisible();
    console.log(`[${label}] listed, no company approved:`, (await pageText(page)).slice(0, 1600));

    // The Pipeline delivers a room-only package (object_included: false), as it did for 7 of the 9 built.
    await db().doc(`captureUploadSessions/${captureId}`).set({ company_simulation: roomOnlyPackage(captureId) }, { merge: true });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible();
    await expect(page.getByText("Your job is ready for deployment companies, but no approved company can see it yet.")).toBeVisible();
    await noSimulationSection(page);
    if (label === "phone") {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(process.env.OUTREACH_SITE_SHOTS ?? tmpdir(), `outreach-site-${label}-room-only.png`), fullPage: true });
    }

    // The job's 7-day window ends (a grant already past), and the production sweep runs.
    const nowEpoch = Math.floor(Date.now() / 1000);
    await db().doc(`inboundRequests/${requestId}`).set({ website_scene_sponsorship: { schema_version: "website_scene_sponsorship.v1",
      request_id: requestId, authority_digest: `sha256:${"6".repeat(64)}`, expires_at_epoch: nowEpoch - 3600 } }, { merge: true });
    const swept = await request.post(`${ORIGIN}/api/reliability/job-window-sweep?requestId=${encodeURIComponent(requestId)}&atMs=${Date.now()}`);
    const sweepResult = await swept.json();
    console.log(`[${label}] window sweep:`, JSON.stringify(sweepResult));
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible();
    await expect(page.locator("section.job-more")).toBeAttached();
    await noSimulationSection(page);
    expect(await pageText(page)).not.toContain("The time for this job ran out.");

    // Withdrawal: what the site reads about each copy.
    await page.locator("section.job-more").getByText("Stop using my video", { exact: true }).click();
    console.log(`[${label}] withdrawal confirm:`, (await page.locator("section.job-more").innerText()).replace(/\s+/g, " "));
    await page.getByRole("button", { name: "Yes, stop using my video" }).click();
    await expect(page.getByText("Video withdrawn.", { exact: true })).toBeVisible();
    console.log(`[${label}] after withdrawal:`, (await pageText(page)).slice(0, 1200));
    expect(missing).toEqual([]);
  });
}

// Owner, 2026-11-29: a job is posted from its description; the video is optional and added on the job page.
test("a job with no video: what the site is asked and told", async ({ page }) => {
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.78.${Math.floor(Math.random() * 250) + 1}.9` });
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  console.log("[described] start form:", (await pageText(page)).slice(0, 1500));
  await page.locator("#start-task").fill("Pick up the sealed carton from the table and place it on the cart.");
  await page.locator("#start-location").fill("Testville, TX");
  const email = `outreach-site-draft-${Date.now()}@example.invalid`;
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
  const button = page.getByRole("button", { name: /^(Post my job|Save my job)$/ });
  await expect(button).toHaveText("Post my job");
  await expect(page.locator("#start-footage")).toHaveCount(0);
  await expect(page.locator("form").first()).not.toContainText(/video is required|Film or upload a video/i);
  const posted = page.waitForRequest(request => request.method() === "POST" && /\/api\/inbound-request$/.test(new URL(request.url()).pathname));
  await button.click();
  const body = (await posted).postDataJSON();
  expect(body.descriptionOnly).toBe(true);
  expect(body.descriptionAuthority).toEqual({ granted: true, statementVersion: "2026-12-15.v11" });
  expect(body.consentAttestation ?? null).toBeNull();
  // The job page opens on the quick taps; leaving them, the job is posted (owner, 2026-12-02: no trip to the inbox first),
  // and the page offers a video.
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
  await expect(page.getByText(/Open the link we emailed you|in front of companies/)).toHaveCount(0);
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  await expect(page.getByTestId("add-video-card")).toBeVisible();
  const after = await pageText(page);
  console.log("[described] job page:", after.slice(0, 1200));
  expect(after).not.toMatch(/video is required|required to post/i);
  expect(missing).toEqual([]);
});

test("a video over the upload limit: what the site reads", async ({ page }) => {
  const limit = Number(process.env.OUTREACH_SITE_MAX_UPLOAD_BYTES ?? "");
  test.skip(!Number.isFinite(limit) || limit <= 0, "Needs the server's SELF_CAPTURE_MAX_UPLOAD_BYTES passed as OUTREACH_SITE_MAX_UPLOAD_BYTES");
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const big = path.join(mkdtempSync(path.join(tmpdir(), "outreach-site-")), "too-big.mp4");
  const head = readFileSync(VIDEO);
  writeFileSync(big, Buffer.concat([head, Buffer.alloc(limit + 64 * 1024 - head.length, 0)]));
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.79.${Math.floor(Math.random() * 250) + 1}.9` });
  // The video is added on the job page (owner, 2026-11-29): post, then Add a video, agree, choose the file.
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill("Pick up the sealed carton from the table and place it on the cart.");
  await page.locator("#start-location").fill("Testville, TX");
  await page.locator("#start-email").fill(`outreach-site-big-${Date.now()}@example.invalid`);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
  await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
  const uploaded = page.waitForResponse(response => response.request().method() === "POST" && /\/api\/self-capture\/uploads\/[^/]+$/.test(new URL(response.url()).pathname));
  await page.locator('input[type="file"]').first().setInputFiles(big);
  const response = await uploaded;
  console.log("[too big] server:", response.status(), await response.text());
  // Fixed 2026-11-27 (D1): 413 with a sentence the site can act on, shown alone. It names the limit the server runs with
  // (owner, 2026-12-02: 1 GB by default; here the small limit this run set).
  expect(response.status()).toBe(413);
  await expect(page.getByText(videoTooLargeMessage(limit))).toBeVisible();
  console.log("[too big] the site reads:", (await pageText(page)).slice(0, 1000));
  expect(await pageText(page)).not.toContain("We couldn't confirm your video arrived");
  // The same file cannot be sent again from here.
  await expect(page.getByRole("button", { name: "Try the selected video again" })).toHaveCount(0);
  expect(missing).toEqual([]);
});
