/**
 * Lane D (2026-11-29 stress test): what changes when a described job takes a video. A described job is listed only once
 * its poster is proven and its sentence passes the hold (`server/utils/describedJob.ts`); a video job is listed by the
 * video rule (`teamJobAccess`). These drivers record what happens at the switch:
 * - a poster who never opened the emailed link adds a video;
 * - a sentence held for a phone number (the site was asked to reword it) takes a video;
 * - withdrawing: "Stop using my video" on a job that got its video later, and what companies then see.
 * They assert what the guides say should happen; where the code differs they are marked `test.fail()` with the finding.
 */
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { ORIGIN, firestoreDoc, jobRecord, localOnly, publishCompanyClip, tick, type Company } from "../helpers/journey";
import { VIDEO, agreeToRecording, approveCompany, chooseFile, companyD, companyJob, companyTerms, dumpOutbox, library, note, openAddVideo,
  pageText, postDescribed, proveByEmail, shot, siteFor, siteStatus, uploadStatus } from "./qa-d-helpers";

const TASK = "Pick up the sealed carton from the end of the conveyor and place it on the cart.";

async function addVideo(page: Page) {
  await openAddVideo(page);
  await agreeToRecording(page);
  expect((await chooseFile(page, VIDEO)).status).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
}

async function readyCompany(browser: Browser, request: APIRequestContext, company: Company, jobId: string) {
  const idToken = await approveCompany(request, company);
  return { company, idToken, ...await companyTerms(browser, company, jobId) };
}

test("a poster who never opened the emailed link adds a video: the job still waits for its poster's proof", async ({ page, request, browser }) => {
  // Finding D-5, fixed (owner, 2026-11-30): AGENTS.md "A job reaches companies once its site agreed to share it, its poster is
  // proven ..."; a job posted from its description is listed by its video only once its poster is proven (`teamJobAccess`).
  test.setTimeout(240_000);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const stamp = Date.now();
  const site = siteFor(stamp, "unproven");
  const { requestId } = await postDescribed(page, site, TASK);
  // Never opens the emailed link: the job waits for its poster's proof.
  expect((await jobRecord(request, requestId)).access).toEqual({ listed: false, reason: "poster_not_proven" });
  await shot(page, "unproven-before-video");
  await addVideo(page);
  expect((await tick(request, requestId)).finished).toBe(true);
  await publishCompanyClip(request, requestId);
  const access = (await jobRecord(request, requestId)).access;
  const A = await readyCompany(browser, request, companyD(stamp, 0), requestId);
  const reads = await companyJob(request, A.idToken, requestId);
  const lib = (await library(request, A.idToken)).body;
  const job = await firestoreDoc(request, `inboundRequests/${requestId}`);
  note("unproven-poster-video", { requestId, access, companyStatus: reads.status, companySentence: reads.body?.sentence ?? null,
    inLibrary: (lib?.items ?? []).some((item: Record<string, unknown>) => item.id === requestId), poster_email_proof: job?.poster_email_proof ?? null,
    account_owner_uid: job?.account_owner_uid ?? null, sends: (await jobRecord(request, requestId)).sends.length });
  await dumpOutbox(request, requestId, "unproven-poster-video");
  await A.context.close();
  expect(missing.concat(A.missing)).toEqual([]);
  expect(access).toEqual({ listed: false, reason: "poster_not_proven" });
});

test("a sentence held for a phone number takes a video: what companies read", async ({ page, request, browser }) => {
  test.setTimeout(240_000);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const stamp = Date.now();
  const site = siteFor(stamp, "held");
  const task = "Pick up the sealed carton from the conveyor and place it on the cart, call 937-555-0142 before the shift.";
  const { requestId } = await postDescribed(page, site, task);
  const ownerToken = await proveByEmail(page, request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access, { timeout: 30_000 }).toEqual({ listed: false, reason: "described_words_held" });
  await page.goto(`/capture-upload/${ownerToken}`);
  await expect(page.getByTestId("described-status")).toContainText("Reword your job", { timeout: 30_000 });
  await shot(page, "held-before-video");
  const heldText = await pageText(page);
  // The site adds a video instead of rewording.
  await addVideo(page);
  expect((await tick(request, requestId)).finished).toBe(true);
  await publishCompanyClip(request, requestId);
  const access = (await jobRecord(request, requestId)).access;
  const A = await readyCompany(browser, request, companyD(stamp, 1), requestId);
  const reads = await companyJob(request, A.idToken, requestId);
  const companyPage = await pageText(A.page);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your job" })).toBeVisible({ timeout: 30_000 });
  await shot(page, "held-after-video");
  const siteAfter = await pageText(page);
  note("held-sentence-video", { requestId, heldText, access, companyStatus: reads.status, companySentence: reads.body?.sentence ?? null,
    companyPage: companyPage.slice(0, 1500), siteAfter: siteAfter.slice(0, 1500) });
  await dumpOutbox(request, requestId, "held-sentence-video");
  await A.context.close();
  // Still held after the video, and still asked to reword it (finding D-12, fixed: a described job keeps its sentence's hold).
  expect(access).toEqual({ listed: false, reason: "described_words_held" });
  // Whatever the listing, the phone number never reaches a company.
  expect(JSON.stringify(reads.body ?? {})).not.toContain("555-0142");
  expect(companyPage).not.toContain("555-0142");
  expect(missing.concat(A.missing)).toEqual([]);
});

for (const when of ["before its clip", "after its clip"] as const) {
  test(`"Stop using my video" on a job that got its video later (${when}): what the site is offered and what companies see`, async ({ page, request, browser }) => {
    test.setTimeout(240_000);
    const missing: string[] = [];
    await localOnly(page.context(), missing);
    const stamp = Date.now();
    const site = siteFor(stamp, `withdraw-${when.startsWith("before") ? "pre" : "post"}`);
    const { requestId } = await postDescribed(page, site, TASK);
    const ownerToken = await proveByEmail(page, request, requestId);
    await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);
    const A = await readyCompany(browser, request, companyD(stamp, when.startsWith("before") ? 2 : 3), requestId);
    await page.goto(`/capture-upload/${ownerToken}`);
    // Before any video: the page's way to stop.
    const describedWithdrawal = await page.getByText(/Withdraw my job|Stop using my video/).allInnerTexts();
    await addVideo(page);
    if (when === "after its clip") {
      expect((await tick(request, requestId)).finished).toBe(true);
      await publishCompanyClip(request, requestId);
    }
    const accessBefore = (await jobRecord(request, requestId)).access;
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    // The page settles once its status is read (the way to stop moves under Job settings once there is an answer).
    await expect(page.getByText("Checking where your job stands…")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    // Where the way to stop is now: on the page, or under Job settings.
    let stop = page.getByText("Stop using my video", { exact: true });
    if (!await stop.count()) {
      const settings = page.getByRole("button", { name: /Job settings/ });
      if (await settings.count()) await settings.first().click();
      stop = page.getByText("Stop using my video", { exact: true });
    }
    const offeredText = await pageText(page);
    await shot(page, `withdraw-${when.replace(/\s+/g, "-")}-offered`);
    const options = await page.getByText(/only the video|keep my job|withdraw my job/i).allInnerTexts();
    await stop.first().click();
    const confirmText = await pageText(page);
    await shot(page, `withdraw-${when.replace(/\s+/g, "-")}-confirm`);
    await page.getByRole("button", { name: "Yes, stop using my video" }).click();
    await expect(page.getByText("Video withdrawn.", { exact: true })).toBeVisible({ timeout: 30_000 });
    const afterText = await pageText(page);
    await shot(page, `withdraw-${when.replace(/\s+/g, "-")}-after`);
    const accessAfter = (await jobRecord(request, requestId)).access;
    const reads = await companyJob(request, A.idToken, requestId);
    await A.page.reload();
    await expect(A.page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    const companyPage = await pageText(A.page);
    await shot(A.page, `withdraw-${when.replace(/\s+/g, "-")}-company`);
    const lib = (await library(request, A.idToken)).body;
    const job = await firestoreDoc(request, `inboundRequests/${requestId}`);
    note(`withdraw-${when.replace(/\s+/g, "-")}`, { requestId, describedWithdrawal, accessBefore, offeredText: offeredText.slice(0, 2000), options,
      confirmText: confirmText.slice(0, 2500), afterText: afterText.slice(0, 1500), accessAfter, companyStatus: reads.status,
      companyBody: reads.body, companyPage: companyPage.slice(0, 800),
      inLibrary: (lib?.items ?? []).some((item: Record<string, unknown>) => item.id === requestId),
      description_authority: (job?.request as any)?.description_authority ?? null, capture_withdrawal: job?.capture_withdrawal ?? null,
      uploadStatus: (await uploadStatus(request, ownerToken)).body, siteStatus: (await siteStatus(request, ownerToken)).body?.companyStatus ?? null });
    await dumpOutbox(request, requestId, `withdraw-${when.replace(/\s+/g, "-")}`);
    await A.context.close();
    expect(accessAfter.listed).toBe(false);
    expect(reads.status).not.toBe(200);
    expect(missing.concat(A.missing)).toEqual([]);
  });
}

test("a stale company page: 'Ask for a video' pressed after the site's video is in", async ({ page, request, browser }) => {
  // Finding D-10, fixed (owner, 2026-11-30): the company was told "This job is not open for that any more." about a job that
  // is open and now has its video. It is now told the site added a video, and its page reads the job again.
  test.setTimeout(240_000);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const stamp = Date.now();
  const site = siteFor(stamp, "stale");
  const { requestId } = await postDescribed(page, site, TASK);
  const ownerToken = await proveByEmail(page, request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  const A = await readyCompany(browser, request, companyD(stamp, 5), requestId);
  const ask = A.page.getByTestId("no-video-yet").getByRole("button", { name: "Ask for a video" });
  await expect(ask).toBeVisible({ timeout: 30_000 });
  // The site's video arrives while the company's page is open.
  await page.goto(`/capture-upload/${ownerToken}`);
  await addVideo(page);
  expect((await tick(request, requestId)).finished).toBe(true);
  await publishCompanyClip(request, requestId);
  const answered = A.page.waitForResponse(response => response.url().endsWith(`/api/site-worlds/jobs/${requestId}/video-ask`));
  await ask.click();
  const reply = await answered;
  const told = await reply.json() as { error?: string; code?: string };
  // The page reads the job again and shows the video where the panel was.
  await expect(A.page.getByLabel("The site's video, without sound")).toBeVisible({ timeout: 30_000 });
  await expect(A.page.getByTestId("no-video-yet")).toHaveCount(0);
  await shot(A.page, "stale-ask-after-video");
  note("stale-ask", { requestId, told, access: (await jobRecord(request, requestId)).access });
  await dumpOutbox(request, requestId, "stale-ask");
  await A.context.close();
  // The job is open, with a video: the company is not told the job is closed to it.
  expect(reply.status()).toBe(409);
  expect(told).toEqual({ error: "The site added a video.", code: "video_in" });
  expect(missing.concat(A.missing)).toEqual([]);
});

void ORIGIN;
