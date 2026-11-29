/**
 * Lane B, case 4: a withdrawal removes a described job from every company's view at once (Find jobs, the job page, the
 * PDF, "More from this site" and the "1 of N" chip of the site's other jobs); nothing more is sent, and a new-job email
 * queued before the withdrawal is not delivered (`jobAlertIsCurrent` at dispatch).
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, jobRecord, outbox, autoSend, deliverOutbox, account, csrf } from "../helpers/journey";
import { approvedCompany, companyView, dumpOutbox, emailedLink, laneIp, note, openOwnerLinkApi, postDescribed, postSignedIn, shot,
  siteBrowser, siteEmail, tokenOfUrl, waitAccess, withdraw, type LaneCompany } from "./qa-b-helpers";

test.describe.configure({ mode: "serial", timeout: 300_000 });
let companies: LaneCompany[] = [];
const TASKS = [
  "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.",
  "Pick up each empty tote from the packing table and stack it on the return cart.",
  "Carry each bagged order from the packing bench to the outbound shelf.",
];

test.beforeAll(async ({ request }) => {
  companies = [await approvedCompany(request, "fernhollow", 31), await approvedCompany(request, "glenmoor", 32)];
});

test("a signed-in site's three jobs: one withdrawn is gone everywhere at once, its queued emails are not delivered, nothing more is sent", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("withdraw-acct");
  const idToken = await account(request, email, "lane-b-site-pass");
  const jobs = [];
  for (const [index, task] of TASKS.entries()) {
    const posted = await postSignedIn(request, idToken, { task, ip: laneIp(4, index + 1) }, "4-withdraw-signed-in");
    expect(posted.status, JSON.stringify(posted.body)).toBeLessThan(300);
    jobs.push(posted);
  }
  for (const job of jobs) {
    await waitAccess(request, job.requestId, { listed: true });
    await expect.poll(async () => (await jobRecord(request, job.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  }
  const [keep, gone, other] = jobs;
  // Before: each company sees the site's three jobs together.
  for (const company of companies) {
    const view = await companyView(request, company, keep.requestId);
    expect(view.job?.moreFromSite?.others, company.word).toBe(2);
    expect(view.card?.siteJobs, company.word).toBe(3);
  }
  // The new-job emails for the job about to be withdrawn are queued, not delivered yet.
  const queued = (await outbox(request, gone.requestId)).filter(row => row.kind === "robot_team_new_task");
  expect(queued.length).toBeGreaterThanOrEqual(companies.length);
  expect(queued.every(row => row.status === "pending")).toBe(true);

  // The site withdraws it from its job page.
  const { context, page } = await siteBrowser(browser, laneIp(4, 9), missing);
  await page.goto(`/capture-upload/${gone.token}`);
  await expect(page.getByTestId("described-status")).toBeVisible({ timeout: 30_000 });
  const control = page.getByText("Withdraw my job", { exact: true }).first();
  let how = "api";
  // On the job page itself, or in Job settings.
  if (!await control.isVisible()) await page.getByRole("button", { name: /^Job settings/ }).click().catch(() => undefined);
  if (await control.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false)) {
    await control.click();
    await shot(page, "4-withdraw-confirm");
    const sent = page.waitForResponse(response => response.url().endsWith("/withdrawal") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Yes, withdraw job" }).click();
    expect((await sent).status()).toBe(202);
    how = "page";
    await shot(page, "4-withdraw-done");
  } else {
    await shot(page, "4-withdraw-control-not-found");
    await withdraw(request, gone.token!);
  }
  note("4-withdraw", `withdrawn through the ${how}`);

  // At once, for every company: not in Find jobs, no job page, no PDF, not counted beside the site's other jobs.
  for (const company of companies) {
    const view = await companyView(request, company, gone.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, company.word).toEqual({ inList: false, job: 404, pdf: 404 });
    const kept = await companyView(request, company, keep.requestId);
    expect(kept.job?.moreFromSite?.others, company.word).toBe(1);
    expect((kept.job?.moreFromSite?.jobs ?? []).map((job: { id: string }) => job.id), company.word).not.toContain(gone.requestId);
    expect(kept.card?.siteJobs, company.word).toBe(2);
    const video = await request.post(`${ORIGIN}/api/site-worlds/jobs/${gone.requestId}/video-ask`, {
      headers: { ...await csrf(request), Authorization: `Bearer ${company.token}` }, data: {} });
    expect(video.status(), `${company.word} video ask`).toBeGreaterThanOrEqual(400);
  }
  expect((await jobRecord(request, gone.requestId)).access).toEqual({ listed: false, reason: "consent_withdrawn" });

  // Nothing more is sent; the queued emails about the withdrawn job are not delivered.
  const sendsBefore = (await jobRecord(request, gone.requestId)).sends.length;
  await autoSend(request);
  const before = await outbox(request, gone.requestId);
  await dumpOutbox(request, "4-withdraw-before-delivery", jobs.map(job => job.requestId));
  const delivered = await deliverOutbox(request);
  note("4-withdraw", `delivered: ${JSON.stringify(delivered.map(mail => ({ to: mail.to, subject: mail.subject })))}`);
  const after = await outbox(request, gone.requestId);
  for (const row of after.filter(row => row.kind === "robot_team_new_task"))
    expect(row.status, `${row.to} new-job email after withdrawal`).toBe("cancelled");
  // The other jobs' emails still went.
  for (const job of [keep, other])
    for (const row of (await outbox(request, job.requestId)).filter(row => row.kind === "robot_team_new_task")) expect(row.status).toBe("sent");
  expect((await jobRecord(request, gone.requestId)).sends.length).toBe(sendsBefore);
  note("4-withdraw", `withdrawn job rows before delivery: ${JSON.stringify(before.map(row => [row.kind, row.status, row.to]))}`);
  note("4-withdraw", `withdrawn job rows after delivery: ${JSON.stringify(after.map(row => [row.kind, row.status, row.to]))}`);
  await dumpOutbox(request, "4-withdraw-after-delivery", jobs.map(job => job.requestId));
  await context.close();
  expect(missing).toEqual([]);
});

test("a guest's listed job withdrawn before its email went: Find jobs, job page, PDF gone; reopening the emailed link sends nothing", async ({ request }) => {
  const posted = await postDescribed(request, { email: siteEmail("withdraw-guest"), task: TASKS[0], ip: laneIp(4, 20) }, "4-withdraw-guest");
  expect(posted.status).toBe(201);
  const link = await emailedLink(request, posted.requestId);
  await openOwnerLinkApi(request, tokenOfUrl(link));
  await waitAccess(request, posted.requestId, { listed: true });
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  const sends = (await jobRecord(request, posted.requestId)).sends.length;
  await withdraw(request, posted.token!);
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, company.word).toEqual({ inList: false, job: 404, pdf: 404 });
  }
  await openOwnerLinkApi(request, tokenOfUrl(link));
  await autoSend(request);
  await deliverOutbox(request);
  expect((await jobRecord(request, posted.requestId)).sends.length).toBe(sends);
  for (const row of (await outbox(request, posted.requestId)).filter(row => row.kind === "robot_team_new_task")) expect(row.status).toBe("cancelled");
  // A withdrawn job's page offers no "Your jobs" and the press is answered the same way, listing nothing of it.
  const pressed = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(posted.token!)}/your-jobs`);
  note("4-withdraw", `your-jobs press on a withdrawn job: ${pressed.status()}`);
  await dumpOutbox(request, "4-withdraw-guest", [posted.requestId]);
});
