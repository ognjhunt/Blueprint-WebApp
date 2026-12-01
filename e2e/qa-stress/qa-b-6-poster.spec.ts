/**
 * Lane B, case 6: several jobs from one poster (owner, 2026-11-28; `server/utils/sitePoster.ts`). "Your jobs" emails a
 * sealed list link to the poster's own address only; the list shows all and only that poster's jobs; one job's link
 * never opens it; each "Open" makes a fresh link to that one job. A company's "This site has N other jobs" and "1 of N
 * from one site" count only jobs that company could open: never an unproven, held, withdrawn or test job.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, jobRecord, outbox, outboxTo, account, firestoreDoc, companyBrowser } from "../helpers/journey";
import { approvedCompany, companyView, dumpOutbox, emailedLink, fsMap, fsString, laneIp, listLinkFor, note, openOwnerLinkApi, patchDoc,
  postDescribed, postSignedIn, pressYourJobs, shot, siteBrowser, siteEmail, siteStatus, tokenOfUrl, tokenPayload, waitAccess,
  type LaneCompany } from "./qa-b-helpers";
import { YOUR_JOBS_SENT, YOUR_JOBS_LINK_ENDED, SITE_ALSO_SEEN } from "../../client/src/lib/siteJobs";
import { EMAIL_HELD_LINE, FRESH_LINK_BUTTON, MAIL_LINE } from "../../client/src/components/site/DescribedJob";

test.describe.configure({ mode: "serial", timeout: 420_000 });
let companies: LaneCompany[] = [];
const TASKS = [
  "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.",
  "Pick up each empty tote from the packing table and stack it on the return cart.",
  "Carry each bagged order from the packing bench to the outbound shelf.",
];
const ids: Record<string, string> = {};
const tokens: Record<string, string> = {};
const P1 = siteEmail("poster-one"), P2 = siteEmail("poster-two"), P3 = siteEmail("poster-acct");

test.beforeAll(async ({ request }) => {
  companies = [await approvedCompany(request, "ivybridge", 61), await approvedCompany(request, "juniperdale", 62)];
});

// B-1 (owner-approved, 2026-11-30): the third job's page said "Open the link we emailed you" though no email was sent. It
// now says the link was not emailed and offers "Email me a new link"; proving the address on another job sends it (X2-2).
test("a guest's three jobs: the third gets no first email (daily cap), its page says so, and proving the address sends it", async ({ browser, request }) => {
  const missing: string[] = [];
  for (const [index, task] of TASKS.entries()) {
    const posted = await postDescribed(request, { email: P1, task, ip: laneIp(6, index + 1) }, "6-poster-guest");
    expect(posted.status, JSON.stringify(posted.body)).toBe(201);
    ids[`J${index + 1}`] = posted.requestId;
    tokens[`J${index + 1}`] = posted.token!;
  }
  // Before any proof: J3's first email was held by the per-address daily limit, and its page says so.
  const third = await outbox(request, ids.J3);
  const record3 = await firestoreDoc(request, `inboundRequests/${ids.J3}`) as any;
  note("6-poster", `J3 rows: ${JSON.stringify(third.map(row => row.kind))}; suppression: ${JSON.stringify(record3?.intake_message_suppression ?? null)}`);
  expect(third.filter(row => row.kind === "task_received")).toEqual([]);
  expect(record3?.intake_message_suppression).toMatchObject({ kind: "task_received", reason: "recipient_daily_limit" });
  expect((await jobRecord(request, ids.J3)).access).toEqual({ listed: false, reason: "poster_not_proven" });
  // What the site sees: that the link was not emailed, once, and the press that emails one; never "Check your email".
  const { context, page } = await siteBrowser(browser, laneIp(6, 9), missing);
  await page.goto(`/capture-upload/${tokens.J3}`);
  await expect(page.getByTestId("described-status")).toContainText(EMAIL_HELD_LINE, { timeout: 30_000 });
  await expect(page.getByText(EMAIL_HELD_LINE)).toHaveCount(1);
  await expect(page.getByTestId("described-status")).not.toContainText("Check your email");
  await expect(page.getByTestId("described-status")).not.toContainText(MAIL_LINE);
  await expect(page.getByTestId("described-status").getByRole("button", { name: FRESH_LINK_BUTTON })).toBeVisible();
  await shot(page, "6-third-job-no-email-says-so");

  // The first two are proven by their own emailed links. Since 2026-11-30 (X2-2, owner-approved; `releaseHeldFirstEmails`)
  // proving the address releases J3's held first email at once: one, to the address, as J3's first email with its code; J3
  // itself is still proven on its own, so it stays unlisted. Until then this driver read J3 after the proofs and expected
  // it still held (stress3 site, 2026-12-01).
  for (const job of ["J1", "J2"]) {
    await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, ids[job])));
    await waitAccess(request, ids[job], { listed: true });
  }
  await expect.poll(async () => (await outbox(request, ids.J3)).filter(row => row.kind === "task_received").map(row => row.to),
    { timeout: 15_000 }).toEqual([P1]);
  const released = (await outbox(request, ids.J3)).find(row => row.kind === "task_received")!;
  expect(released.body).toMatch(/code:\s*\d{3} ?\d{3}/);
  note("6-poster", `J3 after J1 and J2 proven: rows ${JSON.stringify((await outbox(request, ids.J3)).map(row => row.kind))}`);
  expect(((await firestoreDoc(request, `inboundRequests/${ids.J3}`)) as any)?.intake_message_suppression).toBeUndefined();
  expect((await jobRecord(request, ids.J3)).access).toEqual({ listed: false, reason: "poster_not_proven" });
  // Its page no longer says the link was not emailed.
  await page.goto(`/capture-upload/${tokens.J3}`);
  await expect(page.getByTestId("described-status")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(EMAIL_HELD_LINE)).toHaveCount(0);
  await shot(page, "6-third-job-first-email-released");
  // The first two jobs, whose emails went, keep the mail line.
  await page.goto(`/capture-upload/${tokens.J2}`);
  await expect(page.getByTestId("described-status")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(EMAIL_HELD_LINE)).toHaveCount(0);
  await context.close();

  // A company sees J1 and J2 together, never J3.
  for (const company of companies) {
    const one = await companyView(request, company, ids.J1);
    expect(one.job?.moreFromSite?.others, company.word).toBe(1);
    expect(one.card?.siteJobs, company.word).toBe(2);
    expect((one.job?.moreFromSite?.jobs ?? []).map((job: { id: string }) => job.id)).toEqual([ids.J2]);
    expect(one.items.some(item => item.id === ids.J3)).toBe(false);
  }
  expect(missing).toEqual([]);
});

test("Your jobs: emailed to the poster's own address only; lists all and only its jobs; Open proves the third job and posts it", async ({ browser, request }) => {
  const missing: string[] = [];
  const { context, page } = await siteBrowser(browser, laneIp(6, 10), missing);
  // The press, on J1's own page (Job settings).
  await page.goto(`/capture-upload/${tokens.J1}`);
  await expect(page.getByTestId("described-status")).toBeVisible({ timeout: 30_000 });
  const press = page.getByRole("button", { name: /^Your jobs/ });
  if (await press.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false)) {
    await press.click();
    await expect(page.getByText(YOUR_JOBS_SENT)).toBeVisible({ timeout: 15_000 });
    await shot(page, "6-your-jobs-pressed");
  } else {
    await shot(page, "6-your-jobs-press-not-found");
    note("6-poster", "the Your jobs press was not found on the page; pressed through its route");
    await pressYourJobs(request, tokens.J1);
  }
  const rows = (await outbox(request, ids.J1)).filter(row => row.kind === "your_jobs");
  expect(rows.map(row => row.to)).toEqual([P1]);
  expect((await outboxTo(request, P2)).filter(row => row.kind === "your_jobs")).toEqual([]);
  const listToken = await listLinkFor(request, ids.J1);

  // The list page: J1, J2, J3, and nothing of P2's.
  const p2 = await postDescribed(request, { email: P2, task: TASKS[0], ip: laneIp(6, 11) }, "6-poster-other");
  ids.J4 = p2.requestId; tokens.J4 = p2.token!;
  const list = await (await request.get(`${ORIGIN}/api/your-jobs/${listToken}`)).json();
  expect(list.jobs.map((job: { id: string }) => job.id).sort()).toEqual([ids.J1, ids.J2, ids.J3].sort());
  await page.goto(`/your-jobs/${listToken}`);
  await expect(page.getByRole("region", { name: "Your jobs" }).getByRole("listitem")).toHaveCount(3, { timeout: 30_000 });
  await shot(page, "6-your-jobs-list");
  // One job's own link never opens the list.
  expect((await request.get(`${ORIGIN}/api/your-jobs/${tokens.J1}`)).status()).toBe(404);
  const asList = await context.newPage();
  await asList.goto(`/your-jobs/${tokens.J1}`);
  await expect(asList.getByText(YOUR_JOBS_LINK_ENDED)).toBeVisible({ timeout: 30_000 });
  await shot(asList, "6-job-link-as-list-link");
  // Each Open: a fresh link to that one job, marked as emailed; another poster's job cannot be opened from it.
  const openOf = async (jobId: string) => request.post(`${ORIGIN}/api/your-jobs/${listToken}/open`, { data: { jobId } });
  const first = await (await openOf(ids.J1)).json();
  await new Promise(resolve => setTimeout(resolve, 1_100));
  const second = await (await openOf(ids.J1)).json();
  expect(first.url).not.toBe(second.url);
  for (const url of [first.url, second.url]) expect(tokenPayload(tokenOfUrl(url))).toMatchObject({ requestId: ids.J1, scope: "owner", via: "email" });
  expect((await openOf(ids.J4)).status()).toBe(404);

  // Open on J3 in the browser: proven by the list's email, posted, and sent once.
  const row3 = page.getByRole("listitem").filter({ hasText: TASKS[2] });
  await row3.getByRole("button", { name: /^Open/ }).click();
  await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  expect(tokenPayload(tokenOfUrl(page.url().split("?")[0]))).toMatchObject({ requestId: ids.J3, via: "email" });
  await waitAccess(request, ids.J3, { listed: true });
  await expect.poll(async () => (await jobRecord(request, ids.J3)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  await shot(page, "6-third-job-opened-from-list");
  for (const company of companies) {
    const one = await companyView(request, company, ids.J1);
    expect(one.job?.moreFromSite?.others, company.word).toBe(2);
    expect(one.card?.siteJobs, company.word).toBe(3);
  }
  // The site's own page says once that companies see its listed jobs side by side.
  expect((await siteStatus(request, tokens.J1))?.companyStatus?.sharing?.otherListedJobs).toBe(true);
  await page.goto(`/capture-upload/${tokens.J1}`);
  await expect(page.getByText(SITE_ALSO_SEEN).first()).toBeVisible({ timeout: 30_000 });
  await shot(page, "6-site-also-seen");
  await context.close();
  expect(missing).toEqual([]);
});

test("another poster's held job and a test job are never counted or linked; its list shows only its own jobs", async ({ request }) => {
  await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, ids.J4)));
  await waitAccess(request, ids.J4, { listed: true });
  const held = await postDescribed(request, { email: P2, task: "Move each carton from the dock to the cart; call 614 555 0199 first.",
    ip: laneIp(6, 12) }, "6-poster-held");
  ids.J5 = held.requestId; tokens.J5 = held.token!;
  await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, ids.J5)));
  await waitAccess(request, ids.J5, { listed: false, reason: "described_words_held" });
  // A third job of P2's, proven through the list (its first email is withheld), then marked as an internal test job.
  const test6 = await postDescribed(request, { email: P2, task: TASKS[1], ip: laneIp(6, 13) }, "6-poster-test-job");
  ids.J6 = test6.requestId; tokens.J6 = test6.token!;
  await pressYourJobs(request, tokens.J4);
  const listToken = await listLinkFor(request, ids.J4);
  const opened = await (await request.post(`${ORIGIN}/api/your-jobs/${listToken}/open`, { data: { jobId: ids.J6 } })).json();
  await openOwnerLinkApi(request, tokenOfUrl(opened.url));
  await waitAccess(request, ids.J6, { listed: true });
  await patchDoc(request, `inboundRequests/${ids.J6}`, { internal_test: fsMap({ label: fsString("lane-b synthetic test job") }) }, ["internal_test"]);
  expect((await jobRecord(request, ids.J6)).access).toEqual({ listed: false, reason: "internal_test_job" });
  for (const company of companies) {
    const four = await companyView(request, company, ids.J4);
    expect(four.job?.moreFromSite, company.word).toBeUndefined();
    expect(four.card?.siteJobs, company.word).toBeUndefined();
    expect(four.items.some(item => item.id === ids.J5 || item.id === ids.J6)).toBe(false);
    // P1's group is untouched by P2's jobs.
    expect((await companyView(request, company, ids.J1)).card?.siteJobs).toBe(3);
  }
  const list = await (await request.get(`${ORIGIN}/api/your-jobs/${listToken}`)).json();
  expect(list.jobs.map((job: { id: string }) => job.id).sort()).toEqual([ids.J4, ids.J5].sort());
  await dumpOutbox(request, "6-poster-guests", ["J1", "J2", "J3", "J4", "J5", "J6"].map(job => ids[job]));
});

test("a signed-in poster's jobs group by account; its guest job joins once one account job is proven by email; withdrawn leaves the count", async ({ request }) => {
  const idToken = await account(request, P3, "lane-b-site-pass");
  for (const [index, task] of TASKS.slice(0, 2).entries()) {
    const posted = await postSignedIn(request, idToken, { task, ip: laneIp(6, 20 + index) }, "6-poster-signed-in");
    expect(posted.status, JSON.stringify(posted.body)).toBeLessThan(300);
    ids[`A${index + 1}`] = posted.requestId; tokens[`A${index + 1}`] = posted.token!;
    await waitAccess(request, posted.requestId, { listed: true });
  }
  // The same person, not signed in, posts a third job with the same address and proves it by its emailed link.
  const guest = await postDescribed(request, { email: P3, task: TASKS[2], ip: laneIp(6, 22) }, "6-poster-signed-in-guest");
  ids.A3 = guest.requestId; tokens.A3 = guest.token!;
  const guestLinks = (await outbox(request, ids.A3)).filter(row => row.kind === "task_received");
  note("6-poster", `A3 first email rows: ${guestLinks.length}`);
  if (guestLinks.length) await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, ids.A3)));
  else {
    await pressYourJobs(request, tokens.A1);
    const listToken = await listLinkFor(request, ids.A1);
    await openOwnerLinkApi(request, tokenOfUrl((await (await request.post(`${ORIGIN}/api/your-jobs/${listToken}/open`, { data: { jobId: ids.A3 } })).json()).url));
  }
  await waitAccess(request, ids.A3, { listed: true });
  const company = companies[0];
  const before = { a1: (await companyView(request, company, ids.A1)).card?.siteJobs, a3: (await companyView(request, company, ids.A3)).card?.siteJobs };
  note("6-poster", `before the account job's email proof: A1 siteJobs=${before.a1} A3 siteJobs=${before.a3}`);
  expect(before.a1).toBe(2);
  expect(before.a3).toBeUndefined();
  // One account job opened from its own emailed link: the account and the address are the same poster now.
  await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, ids.A1)));
  await expect.poll(async () => (await companyView(request, company, ids.A3)).card?.siteJobs, { timeout: 15_000 }).toBe(3);
  expect((await companyView(request, company, ids.A2)).job?.moreFromSite?.others).toBe(2);
  // The poster's list (its own address): all three.
  await pressYourJobs(request, tokens.A2);
  const listToken = await listLinkFor(request, ids.A2);
  const list = await (await request.get(`${ORIGIN}/api/your-jobs/${listToken}`)).json();
  expect(list.jobs.map((job: { id: string }) => job.id).sort()).toEqual([ids.A1, ids.A2, ids.A3].sort());
  // Withdrawn: out of the list and the count at once.
  const withdrawn = await request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(tokens.A2)}/withdrawal`,
    { headers: await (await import("../helpers/journey")).csrf(request), data: { confirm: "withdraw_recording_permission" } });
  expect(withdrawn.status()).toBe(202);
  expect((await companyView(request, company, ids.A1)).card?.siteJobs).toBe(2);
  expect((await companyView(request, company, ids.A1)).job?.moreFromSite?.others).toBe(1);
  const after = await (await request.get(`${ORIGIN}/api/your-jobs/${listToken}`)).json();
  expect(after.jobs.map((job: { id: string }) => job.id).sort()).toEqual([ids.A1, ids.A3].sort());
  await dumpOutbox(request, "6-poster-signed-in", [ids.A1, ids.A2, ids.A3]);
});

test("the company's Find jobs page shows the chip and the filter for the guest poster's three jobs", async ({ browser, request }) => {
  const missing: string[] = [];
  const company = companies[1];
  const { context, page } = await companyBrowser(browser, company, missing, ids.J1, { acceptTerms: false });
  await expect(page.getByText(/This site has 2 other jobs/).first()).toBeVisible({ timeout: 30_000 });
  await shot(page, "6-company-more-from-this-site");
  // Find jobs (`TaskBrowse`, on the companies' contact page).
  await page.goto("/contact/robot-team");
  await expect(page.getByText("1 of 3 from one site").first()).toBeVisible({ timeout: 30_000 });
  await shot(page, "6-company-find-jobs-chip");
  await context.close();
  expect(missing).toEqual([]);
});
