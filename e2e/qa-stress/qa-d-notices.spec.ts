/**
 * Lane D (2026-11-29 stress test): companies ask for a video on a described job, the site adds one later, and the
 * companies that asked are told (`server/utils/videoAsks.ts`).
 * - Every company that asked is emailed "The site added a video" exactly once, after the clip is published and the
 *   worker's sweep runs (the harness's `/api/reliability/video-added-sweep`, added for this lane); a company that did not
 *   ask is not; one that asked and then lost its approval or its Terms is not.
 * - The site's "asked" count and the company's asked state; the job then read as a video job: listed by the video rule,
 *   "Video" on Find jobs, the video on the company's page, the sound-free clip only.
 * - A site email about the ask that is still queued when the video arrives is not delivered afterwards.
 */
import { expect, test, type APIRequestContext, type Browser } from "@playwright/test";
import { FieldValue } from "firebase-admin/firestore";
import { VIDEO_ADDED_EMAIL, VIDEO_ASK_EMAIL } from "../../client/src/lib/videoAsk";
import { ORIGIN, companyIdOf, decide, deliverOutbox, firestoreDoc, jobRecord, localOnly, outbox, publishCompanyClip, tick,
  type Company } from "../helpers/journey";
import { VIDEO, agreeToRecording, approveCompany, chooseFile, companyD, companyJob, companyPost, companyTerms, db, dumpOutbox, library,
  note, openAddVideo, pageText, postDescribed, proveByEmail, shot, siteFor, videoAddedSweep } from "./qa-d-helpers";

const TASK = "Pick up the sealed carton from the end of the conveyor and place it on the cart.";

async function readyCompany(browser: Browser, request: APIRequestContext, company: Company, jobId: string) {
  const idToken = await approveCompany(request, company);
  const browsed = await companyTerms(browser, company, jobId);
  return { company, idToken, ...browsed };
}

test("every company that asked is emailed once when the video is in; one that did not ask, or lost approval or Terms, is not", async ({ page, request, browser }) => {
  test.setTimeout(420_000);
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const stamp = Date.now();
  const site = siteFor(stamp, "notice");
  const { requestId } = await postDescribed(page, site, TASK);
  const ownerToken = await proveByEmail(page, request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access, { timeout: 30_000 }).toEqual({ listed: true, reason: "no_video_yet" });

  const [a, b, c, d, e] = [0, 1, 2, 3, 4].map(index => companyD(stamp, index));
  const A = await readyCompany(browser, request, a, requestId);
  const B = await readyCompany(browser, request, b, requestId);
  const C = await readyCompany(browser, request, c, requestId);
  const D = await readyCompany(browser, request, d, requestId);
  const E = await readyCompany(browser, request, e, requestId);

  // A asks on its own page; B, D and E with the same request their page sends. C only reads.
  const noVideo = A.page.getByTestId("no-video-yet");
  await expect(noVideo).toBeVisible({ timeout: 30_000 });
  await expect(A.page.getByRole("button", { name: "Ask for a simulation" })).toHaveCount(0);
  await shot(A.page, "notice-company-no-video");
  await noVideo.getByRole("button", { name: "Ask for a video" }).click();
  await expect(noVideo.getByRole("status")).toContainText("You asked on", { timeout: 30_000 });
  await shot(A.page, "notice-company-asked");
  const asks = { B: await companyPost(request, B.idToken, requestId, "video-ask", b.ip), D: await companyPost(request, D.idToken, requestId, "video-ask", d.ip),
    E: await companyPost(request, E.idToken, requestId, "video-ask", e.ip) };
  for (const ask of Object.values(asks)) expect(ask.status, JSON.stringify(ask.body)).toBe(200);
  // A second press by A writes nothing new.
  const againA = await companyPost(request, A.idToken, requestId, "video-ask", a.ip);
  expect(againA.body).toMatchObject({ ok: true, already: true });
  expect((await firestoreDoc(request, `inboundRequests/${requestId}`))!.video_ask).toMatchObject({ askers: 4, video_added_notice_owed: true });
  const companyReadsAsked = { A: (await companyJob(request, A.idToken, requestId)).body?.videoAsk ?? null,
    C: (await companyJob(request, C.idToken, requestId)).body?.videoAsk ?? null };

  // The site: one email about the ask, and the count on its page.
  const siteRowsAfterAsks = (await outbox(request, requestId)).filter(row => row.kind === "site_video_asked");
  expect(siteRowsAfterAsks).toHaveLength(1);
  expect(siteRowsAfterAsks[0]).toMatchObject({ subject: VIDEO_ASK_EMAIL.subject, to: site.email });
  for (const company of [a, b, c, d, e]) {
    expect(siteRowsAfterAsks[0].body).not.toContain(company.name);
    expect(siteRowsAfterAsks[0].body).not.toContain(company.email);
  }
  await page.goto(`/capture-upload/${ownerToken}`);
  await expect(page.getByTestId("add-video-card")).toContainText("4 companies asked to see it.", { timeout: 30_000 });
  await shot(page, "notice-site-asked-count");
  const deliveredBeforeVideo = await deliverOutbox(request);

  // D loses its approval and E its Terms before the video arrives.
  await decide(request, d.email, "declined");
  await db().doc(`robotTeamAccess/${companyIdOf(e.email)}`).update({ termsAcceptedByUid: FieldValue.delete() });

  // The site adds its video; nothing is owed to the askers until its clip is published.
  await openAddVideo(page);
  await agreeToRecording(page);
  expect((await chooseFile(page, VIDEO)).status).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const sweptBeforeClip = await videoAddedSweep(request);
  expect(sweptBeforeClip).toBe(0);
  const companyReadsDuringPreparation = (await companyJob(request, A.idToken, requestId)).body;
  expect((await tick(request, requestId)).finished).toBe(true);
  await publishCompanyClip(request, requestId);
  expect((await jobRecord(request, requestId)).access).toEqual({ listed: true, reason: "simulation_not_ready" });

  const swept = await videoAddedSweep(request);
  const sweptAgain = await videoAddedSweep(request);
  const added = (await outbox(request, requestId)).filter(row => row.kind === "company_video_added");
  const rows = await dumpOutbox(request, requestId, "notices-five-companies", { companies: { asked: ["A", "B", "D (declined after)", "E (Terms lost after)"], notAsked: ["C"] } });
  expect(added.map(row => row.to).sort()).toEqual([a.email, b.email].sort());
  expect(added.every(row => row.subject === VIDEO_ADDED_EMAIL.subject)).toBe(true);
  expect(swept).toBe(2);
  expect(sweptAgain).toBe(0);
  const delivered = await deliverOutbox(request);
  const videoAddedSent = delivered.filter(mail => mail.subject === VIDEO_ADDED_EMAIL.subject);
  expect(videoAddedSent.map(mail => mail.to[0]).sort()).toEqual([a.email, b.email].sort());
  // D and E come back: the notice is no longer owed, so nothing more is queued.
  await decide(request, d.email, "approved");
  await db().doc(`robotTeamAccess/${companyIdOf(e.email)}`).update({ termsAcceptedByUid: "restored-by-lane-d" });
  const sweptAfterRestore = await videoAddedSweep(request);

  // The job read as a video job by a company that asked and one that did not.
  const readsA = (await companyJob(request, A.idToken, requestId)).body!;
  const readsC = (await companyJob(request, C.idToken, requestId)).body!;
  const libA = (await library(request, A.idToken)).body;
  const item = (libA?.items ?? libA?.tasks ?? []).find((row: Record<string, unknown>) => row.id === requestId) ?? null;
  await A.page.reload();
  await expect(A.page.getByTestId("no-video-yet")).toHaveCount(0, { timeout: 30_000 });
  await shot(A.page, "notice-company-video-in");
  const companyPageText = await pageText(A.page);
  const videoUrl = typeof readsA.video?.url === "string" ? new URL(readsA.video.url, ORIGIN).href : null;
  const videoFetch = videoUrl ? await request.get(videoUrl, { headers: { Authorization: `Bearer ${A.idToken}` } }) : null;
  // Find jobs, with "Has a video".
  await A.page.goto("/contact/robot-team?video=1");
  await A.page.waitForLoadState("networkidle");
  await shot(A.page, "notice-find-jobs-has-video");
  const findJobsText = await pageText(A.page);
  // The site's page once the video is in.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your job" })).toBeVisible({ timeout: 30_000 });
  await shot(page, "notice-site-video-in");
  const siteText = await pageText(page);
  // A company asking now, on a job that has its video.
  const lateAsk = await companyPost(request, C.idToken, requestId, "video-ask", c.ip);
  const session = await firestoreDoc(request, `captureUploadSessions/walkthrough-${requestId}`);

  note("notices-five-companies", { requestId, asks, againA: againA.body, companyReadsAsked, sweptBeforeClip, swept, sweptAgain, sweptAfterRestore,
    deliveredBeforeVideo: deliveredBeforeVideo.filter(mail => [site.email, a.email, b.email, c.email, d.email, e.email].includes(mail.to[0])),
    videoAddedSent, rowKinds: rows.map(row => `${row.kind} -> ${row.to === site.email ? "site" : [a, b, c, d, e].findIndex(x => x.email === row.to)} (${row.status})`),
    companyReadsDuringPreparation: { described: companyReadsDuringPreparation?.described, video: companyReadsDuringPreparation?.video,
      videoAsk: companyReadsDuringPreparation?.videoAsk, simulationRequest: companyReadsDuringPreparation?.simulationRequest },
    readsA: { described: readsA.described ?? null, video: readsA.video, videoAsk: readsA.videoAsk ?? null, simulationRequest: readsA.simulationRequest ?? null,
      simulationStatus: readsA.simulationStatus ?? null },
    readsC: { described: readsC.described ?? null, video: readsC.video, simulationRequest: readsC.simulationRequest ?? null },
    libraryItem: item, libraryKeys: libA ? Object.keys(libA) : null,
    videoFetch: videoFetch ? { status: videoFetch.status(), type: videoFetch.headers()["content-type"] ?? null, body: (await videoFetch.text()).slice(0, 300) } : null,
    clip: session?.company_clip ?? null, companyPageText, findJobsText, siteText, lateAsk });
  expect(sweptAfterRestore).toBe(0);
  expect(readsA.video?.state).toBe("ready");
  expect(item?.hasVideo).toBe(true);
  for (const one of [A, B, C, D, E]) { await one.context.close(); missing.push(...one.missing); }
  expect(missing).toEqual([]);
});

for (const when of ["after the upload", "after the clip is published"] as const) {
  test(`a site email about an ask, still queued when the video arrives, is not delivered (${when})`, async ({ page, request, browser }) => {
    test.setTimeout(300_000);
    const missing: string[] = [];
    await localOnly(page.context(), missing);
    const stamp = Date.now();
    const site = siteFor(stamp, when.startsWith("after the upload") ? "queued-upload" : "queued-clip");
    const { requestId } = await postDescribed(page, site, TASK);
    const ownerToken = await proveByEmail(page, request, requestId);
    await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);
    const F = await readyCompany(browser, request, companyD(stamp, when.startsWith("after the upload") ? 5 : 6), requestId);
    expect((await companyPost(request, F.idToken, requestId, "video-ask", F.company.ip)).status).toBe(200);
    const queued = (await outbox(request, requestId)).filter(row => row.kind === "site_video_asked");
    expect(queued).toHaveLength(1);
    expect(queued[0].status).toBe("pending");
    // The site adds its video before the email goes out (it opened its page another way).
    await page.goto(`/capture-upload/${ownerToken}`);
    await openAddVideo(page);
    await agreeToRecording(page);
    expect((await chooseFile(page, VIDEO)).status).toBeLessThan(300);
    await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    if (when === "after the clip is published") {
      expect((await tick(request, requestId)).finished).toBe(true);
      await publishCompanyClip(request, requestId);
    }
    const access = (await jobRecord(request, requestId)).access;
    const delivered = await deliverOutbox(request);
    const toSite = delivered.filter(mail => mail.to.includes(site.email));
    const rows = await dumpOutbox(request, requestId, `queued-site-ask-${when.replace(/\s+/g, "-")}`);
    note(`queued-site-ask-${when.replace(/\s+/g, "-")}`, { requestId, access, toSite, rows: rows.map(row => ({ kind: row.kind, status: row.status, subject: row.subject })) });
    await F.context.close();
    missing.push(...F.missing);
    expect(toSite.map(mail => mail.subject), `finding D: "${VIDEO_ASK_EMAIL.subject}" delivered ${when}`).not.toContain(VIDEO_ASK_EMAIL.subject);
    expect(missing).toEqual([]);
  });
}
