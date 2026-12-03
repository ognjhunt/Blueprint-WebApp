/**
 * The press that shares the site's details needs the browser that opened the emailed link (owner, 2026-11-30; finding
 * I-2), end to end in a real browser: a site posts from its desktop (listed at once, owner 2026-12-02) and opens the job's
 * email on its phone, which proves the poster. A company applies. On the desktop tab the start form opened (its link was
 * handed to the browser, never emailed), Accept is refused with one sentence beside that company, next to the field for
 * the 6-digit code from the email and "Email me a code" (S-2), and nothing is recorded. The desktop browser then opens the emailed link in another tab, and Accept works from the original tab, with no
 * reload: the browser, not the link, holds the proof (an HttpOnly cookie, `server/utils/siteProof.ts`).
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, applicants, applyAndApprove, autoSend, companyBrowser, companyFor, jobRecord, localOnly, openEmailedLink, outbox,
  publishCompanyClip, respond, startWithVideo, tick } from "./helpers/journey";
import { SITE_PROOF_REQUIRED } from "../client/src/lib/siteIntroductions";
import { EMAIL_ME_A_CODE, PROOF_CODE_ASK, PROOF_CODE_FIELD } from "../client/src/lib/jobLinkEmail";

test.use({ viewport: { width: 1440, height: 900 } });

test("a browser that never opened the emailed link reads why Accept is refused; once it opens the link, Accept works from the same tab", async ({ page, request, browser }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  const email = `journey-proof-${stamp}@example.test`;
  const started = await startWithVideo(page, email, `Quillfeather Harbour ${stamp}, Dockside`);
  const jobUrl = new URL((await started.link.getAttribute("href"))!, ORIGIN).href;
  expect((await tick(request, started.requestId)).finished).toBe(true);
  await publishCompanyClip(request, started.requestId);

  // The site opens the job's email on its phone: another browser.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await localOnly(phone, missing);
  await openEmailedLink(phone, request, started.requestId);
  await phone.close();
  await expect.poll(async () => (await jobRecord(request, started.requestId)).access.listed, { timeout: 30_000 }).toBe(true);

  const company = companyFor(stamp, "P", 91);
  await applyAndApprove(request, company);
  const { context: companyContext, page: companyPage } = await companyBrowser(browser, company, missing, started.requestId);
  await autoSend(request);
  expect((await respond(companyPage, started.requestId, { state: "Apply", note: "We move cartons like these today." })).response?.status()).toBe(200);

  // The desktop tab the start form opened: its link never went to the address, and this browser never opened one that did.
  await page.goto(jobUrl);
  expect((await page.context().cookies(`${ORIGIN}/api/site-task-brief/`)).filter(cookie => cookie.name.startsWith("bp_site_"))).toEqual([]);
  const item = applicants(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name: company.name, exact: true }) });
  const accept = item.getByRole("button", { name: "Accept" });
  await expect(accept).toBeVisible({ timeout: 30_000 });
  const refused = page.waitForResponse(response => response.url().endsWith(`/api/site-task-brief/${encodeURIComponent(started.token)}/introductions`)
    && response.request().method() === "POST");
  await accept.click();
  expect((await refused).status()).toBe(403);
  // The tab can take the 6-digit code from the email (S-2, owner-approved 2026-11-30): the refusal sits next to its field,
  // with "Email me a code" beside it (owner, 2026-12-02).
  await expect(item.getByRole("alert")).toHaveText(PROOF_CODE_ASK);
  await expect(item.getByLabel(PROOF_CODE_FIELD)).toBeVisible();
  await expect(item.getByRole("button", { name: EMAIL_ME_A_CODE })).toBeVisible();
  expect(PROOF_CODE_ASK).not.toBe(SITE_PROOF_REQUIRED);
  await expect(accept).toBeEnabled();
  await expect(item).not.toContainText("We are emailing you");
  expect(await jobRecord(request, started.requestId)).toMatchObject({ introductions: [], billable: [] });
  expect((await outbox(request, started.requestId)).filter(row => row.kind.startsWith("introduction_"))).toEqual([]);

  // The desktop browser opens the emailed link in another tab; back on the original tab, with no reload, Accept works.
  await openEmailedLink(page.context(), request, started.requestId);
  await page.bringToFront();
  const made = page.waitForResponse(response => response.url().endsWith(`/api/site-task-brief/${encodeURIComponent(started.token)}/introductions`)
    && response.request().method() === "POST");
  await accept.click();
  const reply = await made;
  expect(reply.status(), await reply.text()).toBe(200);
  await expect(item.getByRole("status")).toContainText(/We are emailing you/);
  const recorded = await jobRecord(request, started.requestId);
  expect(recorded.introductions).toHaveLength(1);
  expect(recorded.billable).toHaveLength(1);
  expect((await outbox(request, started.requestId)).filter(row => row.kind.startsWith("introduction_")).map(row => row.to).sort())
    .toEqual([company.email.toLowerCase(), email.toLowerCase()].sort());
  await companyContext.close();
  expect(missing).toEqual([]);
});
