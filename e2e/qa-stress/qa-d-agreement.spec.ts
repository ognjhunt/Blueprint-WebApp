/**
 * Lane D (2026-11-29 stress test): the recording agreement a described job meets when its site presses "Add a video".
 * - It is shown before any upload control, with the add-video sentence word for word (`addVideoRecordingStatement`: v6, or
 *   v8 once `ADD_VIDEO_STATEMENT_V8` is on, owner 2026-11-30) and one button, "Agree and continue".
 * - Declining it (the page's "‹ Back to my job") records nothing: the job stays a listed described job, and the upload
 *   route refuses a file.
 * - Agreeing records that statement's version at that moment and leaves the job's v7 description agreement and
 *   its listing record exactly as they were; until a video arrives the job is still read as a described job.
 */
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { RECORDING_RIGHTS_STATEMENT_V8_VERSION, addVideoRecordingStatement } from "../../client/src/lib/recordingRightsStatement";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { ORIGIN, firestoreDoc, jobRecord, localOnly } from "../helpers/journey";
import { VIDEO, agreeToRecording, dumpOutbox, note, openAddVideo, pageText, postDescribed, proveByEmail, shot, siteFor,
  uploadStatus } from "./qa-d-helpers";

/** The sentence "Add a video" shows in this build, and the version its press records. */
const ADD_VIDEO = addVideoRecordingStatement();

test("the agreement step: shown before any upload, declining leaves a listed described job, agreeing keeps v7", async ({ page, request }) => {
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const stamp = Date.now();
  const site = siteFor(stamp, "agree");
  const { requestId } = await postDescribed(page, site, "Pick up the sealed carton from the end of the conveyor and place it on the cart.");
  const ownerToken = await proveByEmail(page, request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access, { timeout: 30_000 }).toEqual({ listed: true, reason: "no_video_yet" });
  const before = await firestoreDoc(request, `inboundRequests/${requestId}`);
  const requestBefore = before!.request as Record<string, any>;
  expect(requestBefore.consent_attestation ?? null).toBeNull();
  expect(requestBefore.description_authority).toMatchObject({ granted: true, statement_version: "2026-12-08.v10" });

  // The described page, from the emailed link: "Add a video" opens the filming step on the agreement.
  await page.goto(`/capture-upload/${ownerToken}`);
  await expect(page.getByTestId("add-video-card")).toBeVisible({ timeout: 30_000 });
  await openAddVideo(page);
  await expect(page.getByRole("heading", { level: 1, name: "Add a video" })).toBeVisible();
  await expect(page.getByText(ADD_VIDEO.text, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Agree and continue", exact: true })).toBeVisible();
  // No upload control before the agreement.
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Upload a video file|Choose or record a video/ })).toHaveCount(0);
  await shot(page, "agreement-step-desktop");
  const agreementText = await pageText(page);

  // Declined: back to the job, nothing recorded, still listed as a described job; the upload route refuses a file.
  await page.getByRole("button", { name: "‹ Back to my job" }).click();
  await expect(page.getByTestId("add-video-card")).toBeVisible();
  await expect(page).not.toHaveURL(/step=video/);
  const declined = await firestoreDoc(request, `inboundRequests/${requestId}`);
  expect((declined!.request as Record<string, any>).consent_attestation ?? null).toBeNull();
  expect((await jobRecord(request, requestId)).access).toEqual({ listed: true, reason: "no_video_yet" });
  const refusedUpload = await request.post(`${ORIGIN}/api/self-capture/uploads/${ownerToken}`, {
    headers: { "X-Forwarded-For": site.ip }, multipart: { video: { name: "walk.mp4", mimeType: "video/mp4", buffer: readFileSync(VIDEO) } } });
  const refusedBody = await refusedUpload.json().catch(() => null);
  expect(refusedUpload.status()).toBe(409);
  expect(refusedBody?.code).toBe("recording_consent_required");

  // Agreed: the statement shown recorded now, v7 and the listing record untouched, the upload control shown, the job still described.
  await openAddVideo(page);
  const pressedAt = Date.now();
  const consent = await agreeToRecording(page);
  const after = await firestoreDoc(request, `inboundRequests/${requestId}`);
  const requestAfter = after!.request as Record<string, any>;
  expect(requestAfter.consent_attestation).toMatchObject({ granted: true, statement_version: ADD_VIDEO.version, recorded_by: "signed_owner_link" });
  const recordedAt = Date.parse(requestAfter.consent_attestation.recorded_at_iso);
  expect(recordedAt).toBeGreaterThanOrEqual(pressedAt - 5_000);
  expect(recordedAt).toBeLessThanOrEqual(Date.now());
  expect(requestAfter.description_authority).toEqual(requestBefore.description_authority);
  expect(after!.public_task_listing).toEqual(before!.public_task_listing);
  // v8's sentence says "you agree to our Terms and Privacy Policy" and records the current acceptance, keeping the one from
  // posting (finding D-7, owner 2026-11-30); under v6 the acceptance from posting stays as it was.
  if (ADD_VIDEO.version === RECORDING_RIGHTS_STATEMENT_V8_VERSION) {
    expect(after!.terms_acceptance).toMatchObject({ accepted_terms: true, terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION,
      accepted_at: requestAfter.consent_attestation.recorded_at_iso });
    expect(after!.terms_acceptance_earlier).toEqual([before!.terms_acceptance]);
  } else {
    expect(after!.terms_acceptance).toEqual(before!.terms_acceptance);
  }
  await expect(page.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
  expect((await jobRecord(request, requestId)).access).toEqual({ listed: true, reason: "no_video_yet" });
  await shot(page, "agreement-after-agree-desktop");
  const afterAgreeText = await pageText(page);
  // A reload keeps the filming step and does not ask again.
  await page.reload();
  await expect(page.getByRole("button", { name: "Agree and continue", exact: true })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
  const reloadText = await pageText(page);
  // Back to the job without a video: still the described page.
  await page.getByRole("button", { name: "‹ Back to my job" }).click();
  await expect(page.getByTestId("add-video-card")).toBeVisible();
  const status = await uploadStatus(request, ownerToken);

  note("agreement", { requestId, consent, before: { description_authority: requestBefore.description_authority, listing: before!.public_task_listing,
    terms_acceptance: before!.terms_acceptance ?? null },
  after: { consent_attestation: requestAfter.consent_attestation, description_authority: requestAfter.description_authority,
    listing: after!.public_task_listing, terms_acceptance: after!.terms_acceptance ?? null, terms_acceptance_earlier: after!.terms_acceptance_earlier ?? null },
  refusedUpload: { status: refusedUpload.status(), body: refusedBody }, uploadStatus: status.body,
  agreementText, afterAgreeText, reloadText });
  await dumpOutbox(request, requestId, "agreement");
  expect(missing).toEqual([]);
});

test("the agreement step on a phone: the same sentence and one button, nothing to scroll sideways", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  const missing: string[] = [];
  await localOnly(context, missing);
  await context.addInitScript(() => {
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("QA opens no camera"); };
  });
  const page = await context.newPage();
  const stamp = Date.now();
  const site = siteFor(stamp, "agreephone");
  const { requestId } = await postDescribed(page, site, "Move the tote from the shelf to the packing table.");
  const ownerToken = await proveByEmail(page, request, requestId);
  await page.goto(`/capture-upload/${ownerToken}`);
  await expect(page.getByTestId("add-video-card")).toBeVisible({ timeout: 30_000 });
  await openAddVideo(page);
  await expect(page.getByText(ADD_VIDEO.text, { exact: true })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "agreement-step-phone");
  await agreeToRecording(page);
  await expect(page.locator('input[type="file"]')).toHaveCount(1, { timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "agreement-after-agree-phone");
  note("agreement-phone", { requestId, text: await pageText(page) });
  await dumpOutbox(request, requestId, "agreement-phone");
  await context.close();
  expect(missing).toEqual([]);
});
