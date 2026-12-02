/**
 * Lane B, case 1: when a job posted with no video is listed and sent (owner, 2026-11-29; `server/utils/describedJob.ts`).
 * Owner, 2026-12-02 ("post and done"): listed as it is posted, before its poster is proven, and sent to each approved
 * company exactly once; companies read "Poster's email not verified yet" until the emailed link (or its code) proves it.
 * Opening the link, again, or in a second tab, sends nothing more. A proof for another address does not count. A
 * signed-in account whose email is not verified is not proof until it opens the link; a verified one is.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, jobRecord, outbox, autoSend } from "../helpers/journey";
import { approvedCompany, companyView, dumpOutbox, emailedLink, laneIp, note, noteJob, openOwnerLinkApi, patchDoc, postDescribed,
  postSignedIn, postViaForm, posterKeyOf, shot, siteBrowser, siteEmail, siteStatus, tokenOfUrl, tokenPayload, unverifiedAccount,
  waitAccess, waitSends, fsString, fsMap, pressYourJobs, listLinkFor, type LaneCompany } from "./qa-b-helpers";
import { account } from "../helpers/journey";

test.describe.configure({ mode: "serial", timeout: 300_000 });

let companies: LaneCompany[] = [];
const TASK = "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.";

test.beforeAll(async ({ request }) => {
  companies = [await approvedCompany(request, "alderwick", 1), await approvedCompany(request, "brambleton", 2)];
});

/** The companies the send must reach: every approved one with the Terms accepted in this run (others may exist). */
function expectSentToEach(sends: Array<Record<string, unknown>>) {
  const ids = sends.map(send => String(send.companyId));
  expect(new Set(ids).size, "one send row per company").toBe(ids.length);
  for (const company of companies) expect(ids.filter(id => id === company.id), company.word).toHaveLength(1);
  for (const send of sends) expect(send).toMatchObject({ sentBy: "system" });
}

test("guest: listed and sent once at posting, before the emailed link; opening it, reopening and a second tab send nothing more", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("proof");
  const { context, page } = await siteBrowser(browser, laneIp(1, 1), missing);
  const posted = await postViaForm(page, { email, task: TASK }, "1-guest-proof");
  // The link handed to the browser proves nothing: it carries no `via`.
  expect(tokenPayload(posted.token).via).toBeUndefined();
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
  await shot(page, "1-guest-posted-before-proof");
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  await expect(page.getByTestId("described-status")).toContainText("Live", { timeout: 30_000 });
  await shot(page, "1-guest-job-page-before-proof");

  // Listed at posting, and sent once to each approved company; each reads the poster's email as not verified yet.
  await waitAccess(request, posted.requestId, { listed: true, reason: "no_video_yet" });
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, company.word).toEqual({ inList: true, job: 200, pdf: 200 });
    expect(view.card?.validated?.emailVerified, company.word).toBe(false);
  }

  // The emailed link (in the task_received row) is marked as emailed.
  const link = await emailedLink(request, posted.requestId);
  expect(tokenPayload(tokenOfUrl(link))).toMatchObject({ requestId: posted.requestId, scope: "owner", via: "email" });
  const rows = await outbox(request, posted.requestId);
  expect(rows.filter(row => row.kind === "task_received").map(row => row.to)).toEqual([email]);

  // Opening the emailed link proves the poster: still listed, sent once to each approved company, and now verified.
  const first = await jobRecord(request, posted.requestId);
  expectSentToEach(first.sends);
  const emailed = await context.newPage();
  await emailed.goto(link);
  await waitAccess(request, posted.requestId, { listed: true, reason: "no_video_yet" });
  await expect.poll(async () => (await companyView(request, companies[0], posted.requestId)).card?.validated?.emailVerified, { timeout: 30_000 })
    .toBe(true);
  await expect(emailed.getByTestId("described-status")).toContainText("Live", { timeout: 30_000 });
  await shot(emailed, "1-guest-job-page-after-proof");
  const alertsAfterFirst = (await outbox(request, posted.requestId)).filter(row => row.kind === "robot_team_new_task");
  for (const company of companies) expect(alertsAfterFirst.filter(row => row.to === company.email), company.word).toHaveLength(1);

  // Again, in a second tab and in the first tab, plus the sweep: nothing more is sent.
  const second = await context.newPage();
  await Promise.all([second.goto(link), emailed.reload(), page.reload()]);
  await openOwnerLinkApi(request, tokenOfUrl(link));
  await autoSend(request);
  await autoSend(request);
  await new Promise(resolve => setTimeout(resolve, 2_000));
  const after = await jobRecord(request, posted.requestId);
  expect(after.sends.map(send => send.id).sort()).toEqual(first.sends.map(send => send.id).sort());
  expect(after.sends.map(send => send.sentAtIso)).toEqual(first.sends.map(send => send.sentAtIso));
  expect((await outbox(request, posted.requestId)).filter(row => row.kind === "robot_team_new_task")).toHaveLength(alertsAfterFirst.length);

  // Now every company sees it: Find jobs, the job page, the PDF.
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus, pdfType: view.pdfType }, company.word)
      .toEqual({ inList: true, job: 200, pdf: 200, pdfType: "application/pdf" });
  }
  await dumpOutbox(request, "1-guest-proof", [posted.requestId]);
  note("1-proof", `guest ${posted.requestId}: sends=${after.sends.length} alerts=${alertsAfterFirst.length}`);
  await context.close();
  expect(missing).toEqual([]);
});

test("two tabs open the emailed link at the same moment: one send per company, one email per company", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("twotab");
  const posted = await postDescribed(request, { email, task: TASK, ip: laneIp(1, 2) }, "1-two-tabs");
  expect(posted.status).toBe(201);
  const link = await emailedLink(request, posted.requestId);
  const { context } = await siteBrowser(browser, laneIp(1, 2), missing);
  const tabs = await Promise.all([context.newPage(), context.newPage(), context.newPage()]);
  // Three tabs and two bare reads, all at once.
  await Promise.all([...tabs.map(tab => tab.goto(link)), openOwnerLinkApi(request, tokenOfUrl(link)), openOwnerLinkApi(request, tokenOfUrl(link))]);
  await waitAccess(request, posted.requestId, { listed: true });
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  await autoSend(request);
  await new Promise(resolve => setTimeout(resolve, 2_000));
  const record = await jobRecord(request, posted.requestId);
  expectSentToEach(record.sends);
  const alerts = (await outbox(request, posted.requestId)).filter(row => row.kind === "robot_team_new_task");
  expect(new Set(alerts.map(row => row.to)).size).toBe(alerts.length);
  await dumpOutbox(request, "1-two-tabs", [posted.requestId]);
  await context.close();
  expect(missing).toEqual([]);
});

test("a proof for another address does not count: a changed contact email after proof, a proof copied from another job, another poster's list", async ({ request }) => {
  const a = siteEmail("addr-a"), b = siteEmail("addr-b"), c = siteEmail("addr-c");
  const jobA = await postDescribed(request, { email: a, task: TASK, ip: laneIp(1, 3) }, "1-other-address");
  const jobB = await postDescribed(request, { email: b, task: TASK, ip: laneIp(1, 4) }, "1-other-address");
  const jobC = await postDescribed(request, { email: c, task: TASK, ip: laneIp(1, 5) }, "1-other-address");
  for (const job of [jobA, jobB, jobC]) expect(job.status).toBe(201);
  // A and B are proven by their own emailed links.
  for (const job of [jobA, jobB]) {
    await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, job.requestId)));
    await waitAccess(request, job.requestId, { listed: true });
  }
  // The send settles the job's one title first (the name check and the summary line, each waited for a few seconds:
  // `companyJobTitle.ts`, owner-approved 2026-11-30), so it lands a moment after the job is listed. Until then this driver
  // read the count as soon as the job was listed (stress3 site, 2026-12-01).
  await expect.poll(async () => (await jobRecord(request, jobA.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  const sendsA = (await jobRecord(request, jobA.requestId)).sends.length;

  // 1. A's contact email changes after the proof (seeded: no route changes it, so the stored key is set to a new address's
  // key): the proof was for the old address, so the poster is not proven. Listed all the same (owner, 2026-12-02), and
  // each company reads its email as not verified yet.
  await patchDoc(request, `inboundRequests/${jobA.requestId}`, { poster_email_key: fsString(posterKeyOf(siteEmail("addr-new"))) },
    ["poster_email_key"]);
  await waitAccess(request, jobA.requestId, { listed: true });
  for (const company of companies) expect((await companyView(request, company, jobA.requestId)).card?.validated?.emailVerified, company.word).toBe(false);

  // 2. C carries a proof recorded for B's address (copied from B's job): not proven (listed, its email not verified yet).
  await patchDoc(request, `inboundRequests/${jobC.requestId}`, { poster_email_proof: fsMap({ key: fsString(posterKeyOf(b)),
    proven_at_iso: fsString(new Date().toISOString()) }) }, ["poster_email_proof"]);
  expect((await jobRecord(request, jobC.requestId)).access).toMatchObject({ listed: true });
  expect((await companyView(request, companies[0], jobC.requestId)).card?.validated?.emailVerified).toBe(false);

  // 3. B's own "Your jobs" list cannot open C's job (a link emailed to another job's address).
  await pressYourJobs(request, tokenOfUrl(await emailedLink(request, jobB.requestId)));
  const listToken = await listLinkFor(request, jobB.requestId);
  const listed = await (await request.get(`${ORIGIN}/api/your-jobs/${listToken}`)).json();
  expect(listed.jobs.map((job: { id: string }) => job.id)).toEqual([jobB.requestId]);
  const openC = await request.post(`${ORIGIN}/api/your-jobs/${listToken}/open`, { data: { jobId: jobC.requestId } });
  expect(openC.status()).toBe(404);
  const openA = await request.post(`${ORIGIN}/api/your-jobs/${listToken}/open`, { data: { jobId: jobA.requestId } });
  expect(openA.status()).toBe(404);

  // 4. C opens its own emailed link: now proven for its own address.
  await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, jobC.requestId)));
  await expect.poll(async () => (await companyView(request, companies[0], jobC.requestId)).card?.validated?.emailVerified, { timeout: 30_000 })
    .toBe(true);
  // A's own emailed link proves A's own contact address again (and rewrites the key from it); the send happened once
  // already and is not repeated.
  await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, jobA.requestId)));
  await waitAccess(request, jobA.requestId, { listed: true });
  expect((await jobRecord(request, jobA.requestId)).sends.length).toBe(sendsA);
  await dumpOutbox(request, "1-other-address", [jobA.requestId, jobB.requestId, jobC.requestId]);
});

test("signed in: an unverified account is not proof until it opens the link; a verified account is listed and sent at posting", async ({ request }) => {
  const unverifiedEmail = siteEmail("unverified");
  const idToken = await unverifiedAccount(request, unverifiedEmail, "lane-b-site-pass");
  const unverified = await postSignedIn(request, idToken, { task: TASK, ip: laneIp(1, 6) }, "1-signed-in-unverified");
  note("1-proof", `unverified post: ${unverified.status} ${JSON.stringify(unverified.body).slice(0, 300)}`);
  expect(unverified.status).toBeLessThan(300);
  // Listed at posting (owner, 2026-12-02), its poster not proven.
  expect((await jobRecord(request, unverified.requestId)).access).toEqual({ listed: true, reason: "no_video_yet" });
  // Its own page (the link the browser got) does not prove it either.
  if (unverified.token) await openOwnerLinkApi(request, unverified.token);
  await new Promise(resolve => setTimeout(resolve, 1_500));
  const status = await siteStatus(request, unverified.token!);
  expect(status?.companyStatus?.described).toMatchObject({ posted: true, listed: true, unproven: true });
  const link = await emailedLink(request, unverified.requestId);
  await openOwnerLinkApi(request, tokenOfUrl(link));
  await waitAccess(request, unverified.requestId, { listed: true });
  await expect.poll(async () => (await jobRecord(request, unverified.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  expectSentToEach((await jobRecord(request, unverified.requestId)).sends);

  const verifiedEmail = siteEmail("verified");
  const verifiedToken = await account(request, verifiedEmail, "lane-b-site-pass");
  const verified = await postSignedIn(request, verifiedToken, { task: TASK, ip: laneIp(1, 7) }, "1-signed-in-verified");
  expect(verified.status).toBeLessThan(300);
  await waitAccess(request, verified.requestId, { listed: true, reason: "no_video_yet" });
  await expect.poll(async () => (await jobRecord(request, verified.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  expectSentToEach((await jobRecord(request, verified.requestId)).sends);
  // Its first email says it is posted (no link to open first).
  const received = (await outbox(request, verified.requestId)).filter(row => row.kind === "task_received");
  note("1-proof", `verified task_received: ${JSON.stringify(received.map(row => row.body))}`);
  await dumpOutbox(request, "1-signed-in", [unverified.requestId, verified.requestId]);
});

test("a guest job saved to a verified account with its own address (the claim) is proven: listed, and sent", async ({ request }) => {
  const email = siteEmail("claim");
  const posted = await postDescribed(request, { email, task: TASK, ip: laneIp(1, 8) }, "1-claim");
  expect(posted.status).toBe(201);
  // Listed at posting (owner, 2026-12-02); the claim proves the poster.
  expect((await jobRecord(request, posted.requestId)).access).toEqual({ listed: true, reason: "no_video_yet" });
  const claimToken = String(posted.body?.claimUrl ?? "").split("/").pop();
  expect(claimToken).toBeTruthy();
  const idToken = await account(request, email, "lane-b-site-pass");
  const { csrf } = await import("../helpers/journey");
  const { TERMS_VERSION, PRIVACY_VERSION } = await import("../../client/src/lib/legalAcceptance");
  const auth = { ...await csrf(request), Authorization: `Bearer ${idToken}`, "X-Forwarded-For": laneIp(1, 8) };
  // As the job page's "Save to my account" does it: set up a site workspace with the claim, then attach the job.
  const setup = await request.post(`${ORIGIN}/api/workspace/setup`, { headers: auth, data: { name: "site", organization: "My site",
    workspaceType: "site_operator", acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, siteClaimToken: claimToken } });
  note("1-proof", `workspace setup: ${setup.status()} ${(await setup.text()).slice(0, 160)}`);
  const claimed = await request.post(`${ORIGIN}/api/workspace/claim`, { headers: auth, data: { token: claimToken, acceptedTerms: true } });
  note("1-proof", `claim: ${claimed.status()} ${(await claimed.text()).slice(0, 200)}`);
  expect(claimed.status()).toBeLessThan(300);
  await waitAccess(request, posted.requestId, { listed: true });
  // Sent at once by the claim (finding B-5), not at the worker's next sweep; the sweep then sends nothing more.
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(companies.length);
  note("1-proof", `claim: sends right after the claim (no sweep): ${(await jobRecord(request, posted.requestId)).sends.length}`);
  await autoSend(request);
  expectSentToEach((await jobRecord(request, posted.requestId)).sends);
  await dumpOutbox(request, "1-claim", [posted.requestId]);
});
