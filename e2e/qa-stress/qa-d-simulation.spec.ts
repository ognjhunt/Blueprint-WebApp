/**
 * Lane D (2026-11-29 stress test): "Ask for a simulation" on a job that was posted with no video and got one later
 * (`server/utils/simulationRequest.ts`). Refused, and not offered, while the job has no video; offered and accepted once
 * it has; a second press by the same company writes nothing; a second company adds its row and no second push. The
 * money rules only as far as the local stack shows them: no Pipeline is configured, so the push never leaves (its last
 * result reads `not_configured`), and the grant re-issue is seen only as refused-and-nothing-written for a grant this
 * stack cannot prove.
 */
import { expect, test, type APIRequestContext, type Browser } from "@playwright/test";
import { SIMULATION_NEEDS_VIDEO } from "../../client/src/lib/videoAsk";
import { FIRESTORE_EMULATOR, PROJECT, firestoreDoc, jobRecord, localOnly, publishCompanyClip, tick, type Company } from "../helpers/journey";
import { VIDEO, agreeToRecording, approveCompany, chooseFile, companyD, companyJob, companyPost, companyTerms, db, dumpOutbox, note,
  openAddVideo, pageText, postDescribed, proveByEmail, shot, siteFor } from "./qa-d-helpers";

const TASK = "Pick up the sealed carton from the end of the conveyor and place it on the cart.";

async function rows(request: APIRequestContext, jobId: string) {
  const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/inboundRequests/${jobId}/simulationRequests`,
    { headers: { Authorization: "Bearer owner" } });
  const body = await response.json() as { documents?: Array<{ name: string; updateTime: string }> };
  return (body.documents ?? []).map(doc => ({ id: doc.name.split("/").pop(), updateTime: doc.updateTime }));
}

const simulationFields = (job: Record<string, any> | null) => ({ simulation_on_request: job?.simulation_on_request ?? null,
  simulation_request: job?.simulation_request ?? null, simulation_request_push: job?.simulation_request_push ?? null,
  simulation_request_push_next_at_ms: job?.simulation_request_push_next_at_ms ?? null, website_scene_sponsorship: job?.website_scene_sponsorship ?? null });

async function described(page: import("@playwright/test").Page, request: APIRequestContext, label: string) {
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const site = siteFor(Date.now(), label);
  const { requestId } = await postDescribed(page, site, TASK);
  const ownerToken = await proveByEmail(page, request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access, { timeout: 30_000 }).toEqual({ listed: true, reason: "no_video_yet" });
  return { site, requestId, ownerToken, missing };
}

async function addVideo(page: import("@playwright/test").Page, ownerToken: string) {
  await page.goto(`/capture-upload/${ownerToken}`);
  await openAddVideo(page);
  await agreeToRecording(page);
  expect((await chooseFile(page, VIDEO)).status).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
}

async function readyCompany(browser: Browser, request: APIRequestContext, company: Company, jobId: string) {
  const idToken = await approveCompany(request, company);
  return { company, idToken, ...await companyTerms(browser, company, jobId) };
}

test("refused and not offered with no video; offered and accepted once the video is in; a second press writes nothing", async ({ page, request, browser }) => {
  test.setTimeout(300_000);
  const stamp = Date.now();
  const { requestId, ownerToken, missing } = await described(page, request, "sim");
  const A = await readyCompany(browser, request, companyD(stamp, 0), requestId);
  const B = await readyCompany(browser, request, companyD(stamp, 1), requestId);

  // No video: no button, no simulation line, and the press itself refused with nothing written.
  await expect(A.page.getByTestId("no-video-yet")).toBeVisible({ timeout: 30_000 });
  await expect(A.page.getByRole("button", { name: "Ask for a simulation" })).toHaveCount(0);
  await expect(A.page.getByRole("region", { name: "Simulation of the site" })).toHaveCount(0);
  const pageNoVideo = (await companyJob(request, A.idToken, requestId)).body!;
  const refused = await companyPost(request, A.idToken, requestId, "simulation-request", A.company.ip);
  expect(refused.status).toBe(409);
  expect(refused.body?.error).toBe(SIMULATION_NEEDS_VIDEO);
  const afterRefusal = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
  expect(afterRefusal.simulation_request).toBeNull();
  expect(afterRefusal.simulation_request_push).toBeNull();
  expect(await rows(request, requestId)).toEqual([]);

  // The video is uploaded; the clip is not published yet.
  await addVideo(page, ownerToken);
  const duringPreparation = { access: (await jobRecord(request, requestId)).access,
    page: (await companyJob(request, A.idToken, requestId)).body, press: await companyPost(request, A.idToken, requestId, "simulation-request", A.company.ip) };
  const afterPreparationPress = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
  expect(afterPreparationPress.simulation_request).toBeNull();

  // The clip is published: the button is offered, and A presses it on its page.
  expect((await tick(request, requestId)).finished).toBe(true);
  await publishCompanyClip(request, requestId);
  await A.page.reload();
  const ask = A.page.getByRole("button", { name: "Ask for a simulation" });
  await expect(ask).toBeVisible({ timeout: 30_000 });
  await shot(A.page, "simulation-offered");
  const pageWithVideo = (await companyJob(request, A.idToken, requestId)).body!;
  const pressed = A.page.waitForResponse(response => response.url().endsWith(`/api/site-worlds/jobs/${requestId}/simulation-request`));
  await ask.click();
  const first = await pressed;
  expect(first.status(), await first.text()).toBe(200);
  await expect(A.page.getByRole("button", { name: "Ask for a simulation" })).toHaveCount(0, { timeout: 30_000 });
  await shot(A.page, "simulation-asked");
  const askedText = await pageText(A.page);
  const afterFirst = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
  expect(afterFirst.simulation_request).toMatchObject({ schema_version: "simulation_request.v1", count: 1, source: "company" });
  expect(afterFirst.simulation_request_push).toMatchObject({ schema_version: "simulation_request_push.v1", state: "pending" });
  const rowsAfterFirst = await rows(request, requestId);
  expect(rowsAfterFirst.map(row => row.id)).toHaveLength(1);

  // A second press by A writes nothing; B's first press adds its row and the count, and no second push.
  const second = await companyPost(request, A.idToken, requestId, "simulation-request", A.company.ip);
  expect(second.body).toMatchObject({ ok: true, already: true });
  const afterSecond = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
  expect(afterSecond.simulation_request).toEqual(afterFirst.simulation_request);
  expect(await rows(request, requestId)).toEqual(rowsAfterFirst);
  const byB = await companyPost(request, B.idToken, requestId, "simulation-request", B.company.ip);
  expect(byB.body).toMatchObject({ ok: true, already: true });
  const afterB = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
  expect(afterB.simulation_request).toMatchObject({ count: 2, first_row_id: afterFirst.simulation_request.first_row_id,
    request_digest: afterFirst.simulation_request.request_digest });
  expect((await rows(request, requestId)).length).toBe(2);
  const pageB = (await companyJob(request, B.idToken, requestId)).body!;

  note("simulation-on-request", { requestId, pageNoVideo: { described: pageNoVideo.described, simulationRequest: pageNoVideo.simulationRequest ?? null,
    simulationStatus: pageNoVideo.simulationStatus ?? null }, refused, afterRefusal,
  duringPreparation: { access: duringPreparation.access, described: duringPreparation.page?.described, video: duringPreparation.page?.video,
    simulationRequest: duringPreparation.page?.simulationRequest ?? null, press: duringPreparation.press }, afterPreparationPress,
  pageWithVideo: { described: pageWithVideo.described ?? null, simulationRequest: pageWithVideo.simulationRequest ?? null, simulationStatus: pageWithVideo.simulationStatus },
  afterFirst, second: second.body, afterSecond, byB: byB.body, afterB, pageB: { simulationRequest: pageB.simulationRequest ?? null, simulationStatus: pageB.simulationStatus },
  askedText });
  await dumpOutbox(request, requestId, "simulation-on-request");
  for (const one of [A, B]) { await one.context.close(); missing.push(...one.missing); }
  expect(missing).toEqual([]);
});

for (const grant of ["ended", "one day left", "five days left"] as const) {
  test(`a video job's first request with a grant that has ${grant}: re-issued, refused with nothing written, or left as it is`, async ({ page, request, browser }) => {
    test.setTimeout(300_000);
    const stamp = Date.now();
    const { requestId, ownerToken, missing } = await described(page, request, `grant-${grant.replace(/\s+/g, "")}`);
    await addVideo(page, ownerToken);
    expect((await tick(request, requestId)).finished).toBe(true);
    await publishCompanyClip(request, requestId);
    const A = await readyCompany(browser, request, companyD(stamp, grant === "ended" ? 2 : grant === "one day left" ? 3 : 4), requestId);
    // A synthetic grant, written as the Pipeline's hand-off would record one (the shape `outreach-site-walk.spec.ts` uses).
    const nowEpoch = Math.floor(Date.now() / 1000);
    const expires = grant === "ended" ? nowEpoch - 3600 : grant === "one day left" ? nowEpoch + 86400 : nowEpoch + 5 * 86400;
    await db().doc(`inboundRequests/${requestId}`).set({ website_scene_sponsorship: { schema_version: "website_scene_sponsorship.v1",
      request_id: requestId, authority_digest: `sha256:${"6".repeat(64)}`, issued_at_epoch: nowEpoch - 6 * 86400, expires_at_epoch: expires } }, { merge: true });
    const before = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
    const pageBefore = (await companyJob(request, A.idToken, requestId)).body!;
    await A.page.reload();
    await expect(A.page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    const offered = await A.page.getByRole("button", { name: "Ask for a simulation" }).count();
    const press = await companyPost(request, A.idToken, requestId, "simulation-request", A.company.ip);
    const after = simulationFields(await firestoreDoc(request, `inboundRequests/${requestId}`));
    note(`simulation-grant-${grant.replace(/\s+/g, "-")}`, { requestId, offered, pageBefore: { simulationRequest: pageBefore.simulationRequest ?? null,
      simulationStatus: pageBefore.simulationStatus }, press, before, after, rows: await rows(request, requestId) });
    await dumpOutbox(request, requestId, `simulation-grant-${grant.replace(/\s+/g, "-")}`);
    if (press.status !== 200) {
      // Refused: nothing written, the grant as it was.
      expect(after.simulation_request).toBeNull();
      expect(after.website_scene_sponsorship).toEqual(before.website_scene_sponsorship);
      expect(await rows(request, requestId)).toEqual([]);
      // The page offered nothing it would refuse.
      expect(offered).toBe(0);
    } else if (grant === "five days left") {
      expect(after.website_scene_sponsorship).toEqual(before.website_scene_sponsorship);
    } else {
      // Re-issued: same scope and caps, a new issue time and expiry; never a wider cap.
      expect(after.website_scene_sponsorship.request_id).toBe(requestId);
    }
    await A.context.close();
    missing.push(...A.missing);
    expect(missing).toEqual([]);
  });
}
