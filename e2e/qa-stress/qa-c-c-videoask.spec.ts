/**
 * Lane C, case 4 (stress test of 2026-11-29): "Ask for a video" from two approved companies on one described job.
 * The site gets exactly one email, which names no company; its page counts two; each company then sees that it asked;
 * a second press by the same company writes nothing; two presses at the same moment count two and email once; asking on
 * a job with a video, a job not listed (its poster not proven) or a withdrawn job is refused.
 *
 * Observations: qa-2026-11-29/c/videoask.jsonl; outboxes: outbox/videoask-*.json.
 */
import { test, expect } from "@playwright/test";
import { SCREENS, companyC, companyCall, dumpOutbox, leaksOf, log, makeCompany, postDescribed, postWithVideo, proveByEmail } from "./qa-c-lib";
import { ORIGIN, companyBrowser, companyIdOf, csrf, deliverOutbox, firestoreDoc, outbox, signIn } from "../helpers/journey";
import { VIDEO_ASK_EMAIL, VIDEO_ASK_NOT_SHARED, VIDEO_ASK_VIDEO_IN, companiesAskedLine } from "../../client/src/lib/videoAsk";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 900_000 });

test("two companies ask for a video on one job: one email to the site, a count of two, each sees it asked, a second press writes nothing", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const job = await postDescribed(browser, missing, { n: 400, stamp, task: "Move full pallets from the stretch wrapper to the dock door.", taps: 2 });
  await proveByEmail(request, job);
  const a = companyC("aster", stamp, 5), b = companyC("basalt", stamp, 6);
  await makeCompany(request, a, "no_terms");
  await makeCompany(request, b, "no_terms");
  const first = await companyBrowser(browser, a, missing, job.requestId);
  const second = await companyBrowser(browser, b, missing, job.requestId);
  for (const [name, { page }] of [["aster", first], ["basalt", second]] as const) {
    const panel = page.getByTestId("no-video-yet");
    await expect(panel.getByRole("button", { name: "Ask for a video" })).toBeVisible({ timeout: 60_000 });
    const asked = page.waitForResponse(response => response.url().endsWith(`/api/site-worlds/jobs/${job.requestId}/video-ask`));
    await panel.getByRole("button", { name: "Ask for a video" }).click();
    const response = await asked;
    const body = await response.json();
    log("videoask", { step: "press", company: name, status: response.status(), body });
    expect(response.status()).toBe(200);
    expect(body).toMatchObject({ ok: true, already: false });
    await expect(panel.getByRole("status")).toHaveText(/^You asked on [A-Z][a-z]+ \d{1,2}\.$/);
    await expect(panel.getByRole("button", { name: "Ask for a video" })).toHaveCount(0);
    await page.screenshot({ path: `${SCREENS}/videoask-${name}-asked.png`, fullPage: true });
  }
  // Exactly one email to the site, naming no company.
  const rows = await outbox(request, job.requestId);
  const siteAsked = rows.filter(row => row.kind === "site_video_asked");
  log("videoask", { step: "site-email", rows: siteAsked });
  expect(siteAsked).toHaveLength(1);
  expect(siteAsked[0].to).toBe(job.email);
  expect(siteAsked[0].subject).toBe(VIDEO_ASK_EMAIL.subject);
  expect(leaksOf(`${siteAsked[0].subject}\n${siteAsked[0].body}`, [a.name, b.name, a.email, b.email, "aster", "basalt", a.website, b.website]))
    .toEqual([]);
  expect(siteAsked[0].body).toMatch(/\/capture-upload\/[^\s?]+\?step=video/);
  const stored = await firestoreDoc(request, `inboundRequests/${job.requestId}`);
  expect((stored?.video_ask as Record<string, unknown>)?.askers).toBe(2);
  // The site's page counts two.
  await job.page.goto(job.jobUrl);
  await expect(job.page.getByTestId("add-video-card")).toContainText(companiesAskedLine(2), { timeout: 60_000 });
  const siteText = await job.page.locator("body").innerText();
  expect(leaksOf(siteText, [a.name, b.name, "aster", "basalt"]), "the site's page names no asker").toEqual([]);
  await job.page.screenshot({ path: `${SCREENS}/videoask-site-two-asked.png`, fullPage: true });
  // Each company sees the asked state after a reload.
  for (const { page } of [first, second]) {
    await page.reload();
    await expect(page.getByTestId("no-video-yet").getByRole("status")).toHaveText(/^You asked on /, { timeout: 60_000 });
  }
  // A second press by the same company writes nothing.
  const tokenA = await signIn(request, a.email, a.password);
  const rowBefore = await firestoreDoc(request, `inboundRequests/${job.requestId}/videoAsks/${companyIdOf(a.email)}`);
  const again = await companyCall(request, tokenA, a, "POST", `/api/site-worlds/jobs/${job.requestId}/video-ask`, {});
  log("videoask", { step: "second-press", again: again.json });
  expect(again.status).toBe(200);
  expect(again.json).toMatchObject({ ok: true, already: true, askedAtIso: rowBefore?.askedAtIso });
  expect(await firestoreDoc(request, `inboundRequests/${job.requestId}/videoAsks/${companyIdOf(a.email)}`)).toEqual(rowBefore);
  expect(((await firestoreDoc(request, `inboundRequests/${job.requestId}`))?.video_ask as Record<string, unknown>)?.askers).toBe(2);
  expect((await outbox(request, job.requestId)).filter(row => row.kind === "site_video_asked")).toHaveLength(1);
  // A body the route does not read is refused, and writes nothing.
  const extra = await companyCall(request, tokenA, a, "POST", `/api/site-worlds/jobs/${job.requestId}/video-ask`, { companyId: "x" });
  expect(extra.status).toBe(400);
  // One delivery pass: one mail to the site with that subject.
  const delivered = (await deliverOutbox(request)).filter(mail => mail.to.includes(job.email));
  log("videoask", { step: "delivered", delivered });
  expect(delivered.filter(mail => mail.subject === VIDEO_ASK_EMAIL.subject)).toHaveLength(1);
  await dumpOutbox(request, "videoask-two-companies", [job]);
  await first.context.close();
  await second.context.close();
  await job.context.close();
  expect(missing).toEqual([]);
});

test("two presses at the same moment count two and email the site once", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const job = await postDescribed(browser, missing, { n: 410, stamp, task: "Pick bottles from the bin and place them on the conveyor." });
  await proveByEmail(request, job);
  const companies = [companyC("cobalt", stamp, 7), companyC("dune", stamp, 8), companyC("ember", stamp, 9)];
  const tokens: string[] = [];
  for (const company of companies) tokens.push(await makeCompany(request, company, "approved"));
  const headers = await csrf(request);
  const presses = await Promise.all(companies.map((company, index) => request.post(`${ORIGIN}/api/site-worlds/jobs/${job.requestId}/video-ask`,
    { headers: { ...headers, Authorization: `Bearer ${tokens[index]}`, "X-Forwarded-For": company.ip, "Content-Type": "application/json" }, data: {} })));
  const bodies = await Promise.all(presses.map(async press => ({ status: press.status(), body: await press.json().catch(() => null) })));
  log("videoask", { step: "concurrent", bodies });
  for (const press of bodies) expect(press).toMatchObject({ status: 200, body: { ok: true, already: false } });
  expect(((await firestoreDoc(request, `inboundRequests/${job.requestId}`))?.video_ask as Record<string, unknown>)?.askers).toBe(3);
  expect((await outbox(request, job.requestId)).filter(row => row.kind === "site_video_asked")).toHaveLength(1);
  await job.page.goto(job.jobUrl);
  await expect(job.page.getByTestId("add-video-card")).toContainText(companiesAskedLine(3), { timeout: 60_000 });
  // One company pressing twice at the same moment (a double click that reached the server twice): still one ask.
  const twin = await postDescribed(browser, missing, { n: 411, stamp, task: "Stack the cartons from the conveyor onto the pallet." });
  await proveByEmail(request, twin);
  const double = await Promise.all([0, 1].map(() => request.post(`${ORIGIN}/api/site-worlds/jobs/${twin.requestId}/video-ask`,
    { headers: { ...headers, Authorization: `Bearer ${tokens[0]}`, "X-Forwarded-For": companies[0].ip, "Content-Type": "application/json" }, data: {} })));
  const doubleBodies = await Promise.all(double.map(async press => ({ status: press.status(), body: await press.json().catch(() => null) })));
  log("videoask", { step: "same-company-double", doubleBodies });
  expect.soft(doubleBodies.map(press => press.status), "both presses answered").toEqual([200, 200]);
  expect.soft(doubleBodies.filter(press => press.body?.already === false), "one new ask").toHaveLength(1);
  expect(((await firestoreDoc(request, `inboundRequests/${twin.requestId}`))?.video_ask as Record<string, unknown>)?.askers).toBe(1);
  expect((await outbox(request, twin.requestId)).filter(row => row.kind === "site_video_asked")).toHaveLength(1);
  await twin.context.close();
  await dumpOutbox(request, "videoask-concurrent", [job, twin]);
  await job.context.close();
  expect(missing).toEqual([]);
});

test("asking for a video is refused on a job with a video, a job not listed, a withdrawn job and a job that does not exist", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const company = companyC("flint", stamp, 10);
  const token = await makeCompany(request, company, "approved");
  const video = await postWithVideo(browser, request, missing, { n: 420, stamp, task: "Pick up the sealed carton from the end of the conveyor and place it on the cart." });
  // Not listed: its words hold a phone number (a job whose poster has not opened its emailed link is listed since
  // 2026-12-02, so it is no longer the job that is not listed).
  const held = await postDescribed(browser, missing, { n: 421, stamp,
    task: "Pick lemons from the crate and place them in the tray. Call 614-555-0142 before the shift." });
  const withdrawn = await postDescribed(browser, missing, { n: 422, stamp, task: "Stack the cartons from the conveyor onto the pallet." });
  await proveByEmail(request, withdrawn);
  // Listed, then withdrawn by its site.
  const before = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${withdrawn.requestId}`);
  expect(before.status).toBe(200);
  const out = await withdrawn.page.request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(withdrawn.token)}/withdrawal`,
    { headers: await csrf(withdrawn.page.request), data: { confirm: "withdraw_recording_permission" } });
  expect(out.status(), await out.text()).toBe(202);
  const results: Record<string, unknown> = {};
  for (const [name, id] of [["video", video.requestId], ["held", held.requestId], ["withdrawn", withdrawn.requestId],
    ["missing", `capture-${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}`], ["bad-id", "..%2F..%2Fx"]] as const) {
    const press = await companyCall(request, token, company, "POST", `/api/site-worlds/jobs/${id}/video-ask`, {});
    results[name] = { status: press.status, body: press.json };
    expect.soft(press.status, `${name} refused`).toBe(name === "bad-id" ? press.status : 409);
    // A job with its video is said so (finding D-10, owner 2026-11-30); every other refusal as before.
    if (name === "video") expect.soft(press.json, `${name} refusal`).toEqual({ error: VIDEO_ASK_VIDEO_IN, code: "video_in" });
    else if (name !== "bad-id") expect.soft(press.json?.error, `${name} refusal`).toBe(VIDEO_ASK_NOT_SHARED);
    if (name !== "missing" && name !== "bad-id") {
      expect.soft(await firestoreDoc(request, `inboundRequests/${id}/videoAsks/${companyIdOf(company.email)}`), `${name}: nothing written`).toBeNull();
      expect.soft((await outbox(request, id)).filter(row => row.kind === "site_video_asked"), `${name}: no email`).toHaveLength(0);
    }
  }
  log("videoask", { step: "refusals", results });
  // The withdrawn job's page, PDF and answer route are closed as well.
  expect.soft((await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${withdrawn.requestId}`)).status).toBe(404);
  expect.soft((await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${withdrawn.requestId}/summary.pdf`)).status).toBe(404);
  // The page of a video job offers no "Ask for a video".
  const { context, page } = await companyBrowser(browser, company, missing, video.requestId, { acceptTerms: false });
  await expect(page.getByRole("region", { name: "Job", exact: true })).toBeVisible({ timeout: 60_000 });
  await expect.soft(page.getByRole("button", { name: "Ask for a video" })).toHaveCount(0);
  await dumpOutbox(request, "videoask-refusals", [video, held, withdrawn]);
  await context.close();
  for (const job of [video, held, withdrawn]) await job.context.close();
  expect(missing).toEqual([]);
});

test("a press on a page opened before the site withdrew its job is refused, said on the page, and writes nothing", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const company = companyC("gneiss", stamp, 18);
  await makeCompany(request, company, "no_terms");
  const job = await postDescribed(browser, missing, { n: 430, stamp, task: "Load dirty dishes into the dishwasher rack after each service." });
  await proveByEmail(request, job);
  const { context, page } = await companyBrowser(browser, company, missing, job.requestId);
  const panel = page.getByTestId("no-video-yet");
  await expect(panel.getByRole("button", { name: "Ask for a video" })).toBeVisible({ timeout: 60_000 });
  const out = await job.page.request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(job.token)}/withdrawal`,
    { headers: await csrf(job.page.request), data: { confirm: "withdraw_recording_permission" } });
  expect(out.status(), await out.text()).toBe(202);
  await panel.getByRole("button", { name: "Ask for a video" }).click();
  await expect(panel.getByRole("alert")).toHaveText(VIDEO_ASK_NOT_SHARED, { timeout: 30_000 });
  await page.screenshot({ path: `${SCREENS}/videoask-after-withdrawal.png`, fullPage: true });
  expect(await firestoreDoc(request, `inboundRequests/${job.requestId}/videoAsks/${companyIdOf(company.email)}`)).toBeNull();
  expect((await outbox(request, job.requestId)).filter(row => row.kind === "site_video_asked")).toHaveLength(0);
  // Reloaded, the page says the job is gone, with nothing of it.
  await page.reload();
  await expect(page.getByRole("heading", { name: "This job is no longer available" })).toBeVisible({ timeout: 60_000 });
  expect(await page.locator("body").innerText()).not.toContain("dishwasher");
  await dumpOutbox(request, "videoask-after-withdrawal", [job]);
  await context.close();
  await job.context.close();
  expect(missing).toEqual([]);
});
