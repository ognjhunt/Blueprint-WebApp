/**
 * Lane B, case 7: the daily intake limits as a site meets them in the browser (`betaAbuseCaps.ts`). Run ALONE, with the
 * harness's caps lowered through its default-preserving override (scripts/qa/answer-journey-local-app.mjs):
 *   QA_INTAKE_DAILY_LIMIT=4 QA_INTAKE_PER_IP_DAILY_LIMIT=2 QA_INTAKE_PER_EMAIL_DAILY_LIMIT=1
 * Each refusal: what the site reads, no job, no email, the draft kept. Skipped when the caps are not lowered.
 *
 * Owner-approved, 2026-11-30: the per-email refusal says what the general daily limit says (I-5); an address proven on
 * another of its jobs passes the per-email limits and gets every first email (B-1); the global cap counts only posts whose
 * poster is proven at posting, so unproven guests never close the form (I-6).
 */
import { test, expect, type Page } from "@playwright/test";
import { outboxTo, outbox, firestoreDoc } from "../helpers/journey";
import { dumpOutbox, emailedLink, jobsFor, laneIp, note, noteJob, shot, siteBrowser, siteEmail } from "./qa-b-helpers";
import { pickSitePlace } from "../helpers/sitePlace";

const GENERAL_DAILY_LIMIT = /reached today's limit for new jobs/;

test.describe.configure({ mode: "serial", timeout: 300_000 });
test.skip(process.env.QA_INTAKE_DAILY_LIMIT !== "4", "run with the lowered caps only (see the header)");
const TASK = "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.";

async function post(page: Page, email: string) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  const fresh = page.getByRole("button", { name: /^Start a new job/ });
  if (await fresh.isVisible().catch(() => false)) { await fresh.click(); await page.waitForTimeout(500); }
  await page.locator("#start-task").fill(TASK);
  await page.locator("#start-location").fill("Akron, Ohio");
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
  const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const response = await answered;
  return { status: response.status(), body: await response.json().catch(() => null) as any,
    requestId: (response.request().postDataJSON() as { requestId: string }).requestId };
}

async function expectRefused(page: Page, email: string, refused: Awaited<ReturnType<typeof post>>, code: string, words: RegExp, name: string,
  request: Parameters<typeof jobsFor>[0]) {
  expect(refused.status).toBe(429);
  expect(refused.body?.code).toBe(code);
  await expect(page.getByText(words).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, `7-cap-${name}`);
  // Nothing was made for the refused request, and nothing was queued for it.
  expect(await firestoreDoc(request, `inboundRequests/${refused.requestId}`)).toBeNull();
  expect(await outbox(request, refused.requestId)).toEqual([]);
  note("7-caps", `${name}: jobs for that address now ${JSON.stringify(await jobsFor(request, email))}, emails to it ${(await outboxTo(request, email)).length}`);
  const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  note("7-caps", `${name}: ${refused.status} ${refused.body?.code} | screen: ${text.slice(0, 400)}`);
}

test("the global, per-address and per-email daily caps: what the site reads, and nothing made", async ({ browser, request }) => {
  const missing: string[] = [];
  const ip1 = laneIp(7, 1);
  const a = siteEmail("cap-a");
  const site1 = await siteBrowser(browser, ip1, missing);
  const first = await post(site1.page, a);
  expect(first.status).toBe(201);
  noteJob("7-caps", first.requestId, "form:v7:us");

  // The same address again, from another network: refused by the per-email cap, in the general limit's words (I-5).
  const site2 = await siteBrowser(browser, laneIp(7, 2), missing);
  const again = await post(site2.page, a);
  await expectRefused(site2.page, a, again, "intake_email_daily_limit", GENERAL_DAILY_LIMIT, "per-email", request)
    .catch(async error => { await shot(site2.page, "7-cap-per-email-unexpected"); throw error; });
  await expect(site2.page.getByText(/This email address has started/)).toHaveCount(0);
  // Nothing was saved, and the form says so: it is open, and the site may post with another address.
  await expect(site2.page.getByText(/may already be saved/)).toHaveCount(0);
  await expect(site2.page.getByRole("button", { name: "Recover saved job" })).toHaveCount(0);
  const b = siteEmail("cap-b");
  await site2.page.locator("#start-email").fill(b, { timeout: 5_000 });
  const resent = site2.page.waitForResponse(response => response.request().method() === "POST"
    && new URL(response.url()).pathname === "/api/inbound-request", { timeout: 15_000 });
  await site2.page.getByRole("button", { name: "Post my job", exact: true }).click({ timeout: 5_000 });
  const resentResponse = await resent;
  const resentBody = resentResponse.request().postDataJSON() as { email?: string; requestId: string };
  expect(resentBody.email).toBe(b);
  expect(resentResponse.status()).toBe(201);
  noteJob("7-caps", resentBody.requestId, "form:v7:us");
  await site2.page.waitForURL(/\/capture-upload\//, { timeout: 30_000 });
  await shot(site2.page, "7-cap-per-email-after-changing-address");

  // A second site on the first network: allowed (2 of 2); a third on it: refused by the per-address cap.
  const c = siteEmail("cap-c");
  const site3 = await siteBrowser(browser, ip1, missing);
  const third = await post(site3.page, c);
  expect(third.status).toBe(201);
  noteJob("7-caps", third.requestId, "form:v7:us");
  const d = siteEmail("cap-d");
  const site4 = await siteBrowser(browser, ip1, missing);
  const fourth = await post(site4.page, d);
  await expectRefused(site4.page, d, fourth, "intake_ip_daily_limit", /Too many jobs have been started from this network today/, "per-address", request);

  // I-6: unproven guests do not use up the day's global cap: more of them than the cap, each from its own network.
  let index = 10;
  const guests: string[] = [];
  for (let made = 0; made < 5; made++) {
    const site = await siteBrowser(browser, laneIp(7, ++index), missing);
    const ok = await post(site.page, siteEmail(`cap-guest${made}`));
    note("7-caps", `unproven guest ${made}: ${ok.status}`);
    expect(ok.status, `unproven guest ${made}`).toBe(201);
    noteJob("7-caps", ok.requestId, "form:v7:us");
    guests.push(ok.requestId);
    await site.context.close();
  }

  // B-1: the first address opens its emailed link in a browser (proven, and that browser holds the address mark); from
  // that browser it then passes the per-email cap of 1, and each of its jobs gets its first email past the per-recipient
  // limit of 2. A browser that never opened the link is still held (the address mark, lead's review 2026-11-30). Its
  // posts count toward the global cap (4), and the fifth is refused by it.
  const owner = await siteBrowser(browser, laneIp(7, 40), missing);
  await owner.page.goto(await emailedLink(request, first.requestId), { waitUntil: "networkidle" });
  await expect.poll(async () => Boolean((await firestoreDoc(request, `inboundRequests/${first.requestId}`))?.poster_email_proof),
    { timeout: 20_000 }).toBe(true);
  const stranger = await siteBrowser(browser, laneIp(7, 39), missing);
  const typed = await post(stranger.page, a);
  await expectRefused(stranger.page, a, typed, "intake_email_daily_limit", GENERAL_DAILY_LIMIT, "per-email-unmarked-browser", request);
  await stranger.context.close();
  const proven: string[] = [];
  for (let made = 0; made < 4; made++) {
    // The same browser from another network each time, so the per-network cap of 2 is not what is tested here.
    await owner.context.setExtraHTTPHeaders({ "X-Forwarded-For": laneIp(7, 41 + made) });
    const ok = await post(owner.page, a);
    note("7-caps", `proven ${made}: ${ok.status} ${ok.body?.code ?? ""}`);
    expect(ok.status, `proven post ${made}`).toBe(201);
    noteJob("7-caps", ok.requestId, "form:v7:us");
    proven.push(ok.requestId);
    expect((await outbox(request, ok.requestId)).map(row => row.kind), `proven post ${made}: its first email`).toContain("task_received");
  }
  await owner.context.setExtraHTTPHeaders({ "X-Forwarded-For": laneIp(7, 50) });
  const site5 = owner;
  const over = await post(site5.page, a);
  await expectRefused(site5.page, a, over, "intake_global_daily_limit", GENERAL_DAILY_LIMIT, "global", request);
  // An unproven guest still posts once the proven posts have spent the day's global cap.
  const site6 = await siteBrowser(browser, laneIp(7, 51), missing);
  const lateGuest = await post(site6.page, siteEmail("cap-late-guest"));
  expect(lateGuest.status).toBe(201);
  noteJob("7-caps", lateGuest.requestId, "form:v7:us");
  // The draft is kept: after a reload the site can send it again (tomorrow).
  await site5.page.reload({ waitUntil: "networkidle" });
  await shot(site5.page, "7-cap-global-after-reload");
  note("7-caps", `after reload: ${(await site5.page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 300)}`);
  const made = (await Promise.all([a, b, c].map(address => jobsFor(request, address)))).flat();
  await dumpOutbox(request, "7-caps", [...made, ...guests, lateGuest.requestId, fourth.requestId, over.requestId, again.requestId]);
  for (const site of [site1, site2, site3, site4, site5, site6]) await site.context.close();
  expect(missing).toEqual([]);
});
