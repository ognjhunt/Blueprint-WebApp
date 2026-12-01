/**
 * The proof follows the site across devices (stress test S-2, owner-approved 2026-11-30), end to end in a real browser:
 * a site posts its job from its laptop. Straight after posting, the laptop tab shows the address the link went to, with
 * "Send it again" and "Wrong address? Change it" (S-1). The site reads the email on its phone and opens its link there,
 * which proves the poster and lists the job; a company applies. On the laptop tab (its link was handed to the browser,
 * never emailed) Accept is refused, and the refusal sits next to the 6-digit code field. The site types the code from the
 * same email: the laptop tab then presses Accept and the introduction is made, once, with its billable event.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, applicants, applyAndApprove, autoSend, companyBrowser, companyFor, jobOf, jobRecord, localOnly, openEmailedLink, outbox,
  respond } from "./helpers/journey";
import { PROOF_CODE_ASK, PROOF_CODE_BUTTON, PROOF_CODE_FIELD, PROOF_CODE_PRESS_AGAIN, PROOF_CODE_PROMPT, mailSentTo, CHANGE_EMAIL_BUTTON,
  SEND_AGAIN_BUTTON } from "../client/src/lib/jobLinkEmail";
import { pickSitePlace } from "./helpers/sitePlace";

test.use({ viewport: { width: 1280, height: 900 } });

test("the laptop the job was posted from presses Accept after typing the code from the email the phone opened", async ({ page, request, browser }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.31.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}` });
  const email = `site-proof-${stamp}@example.test`;

  // The laptop posts the job from its description.
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill("Move each sealed carton from the end of the conveyor onto the pallet by the dock door.");
  await page.locator("#start-location").fill(`Quillfeather Harbour ${stamp}, Dockside`);
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const { requestId, token } = jobOf(jobUrl);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });

  // S-1: the posted state shows the address the link went to, in full, with its two presses. S2-1 (owner, 2026-11-30):
  // under it the code field, "Use code" its one solid press; the presses after it are quiet links.
  await expect(page.getByText(mailSentTo(email), { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel(PROOF_CODE_PROMPT)).toBeVisible();
  await expect(page.getByRole("button", { name: PROOF_CODE_BUTTON })).toHaveClass(/bare-button/);
  await expect(page.getByRole("button", { name: SEND_AGAIN_BUTTON })).toBeVisible();
  await expect(page.getByRole("button", { name: CHANGE_EMAIL_BUTTON })).toBeVisible();
  for (const quiet of [SEND_AGAIN_BUTTON, CHANGE_EMAIL_BUTTON, "See my job"])
    await expect(page.getByRole("button", { name: quiet, exact: true })).toHaveClass(/dj-skip/);
  await page.screenshot({ path: test.info().outputPath("posted-state-address.png") });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  // S-2: while the job waits for its proof, the job page takes the code in one field.
  await expect(page.getByLabel(PROOF_CODE_PROMPT)).toBeVisible({ timeout: 30_000 });

  // The site opens the email on its phone: another browser. That proves the poster and lists the job.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await localOnly(phone, missing);
  await openEmailedLink(phone, request, requestId);
  await phone.close();
  await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);

  const company = companyFor(stamp, "Q", 92);
  await applyAndApprove(request, company);
  const { context: companyContext, page: companyPage } = await companyBrowser(browser, company, missing, requestId);
  await autoSend(request);
  expect((await respond(companyPage, requestId, { state: "Apply", note: "We move cartons like these today." })).response?.status()).toBe(200);

  // Back on the laptop tab the start form opened: no mark from any emailed link.
  await page.goto(jobUrl);
  expect((await page.context().cookies(`${ORIGIN}/api/site-task-brief/`)).filter(cookie => cookie.name.startsWith("bp_site_"))).toEqual([]);
  const item = applicants(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name: company.name, exact: true }) });
  const accept = item.getByRole("button", { name: "Accept" });
  await expect(accept).toBeVisible({ timeout: 30_000 });
  const pressed = () => page.waitForResponse(response => response.url().endsWith(`/api/site-task-brief/${encodeURIComponent(token)}/introductions`)
    && response.request().method() === "POST");
  let reply = pressed();
  await accept.click();
  expect((await reply).status()).toBe(403);
  // The refusal sits next to the code field.
  await expect(item.getByRole("alert")).toHaveText(PROOF_CODE_ASK);
  const field = item.getByLabel(PROOF_CODE_FIELD);
  await expect(field).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("refused-press-code-field.png") });
  expect(await jobRecord(request, requestId)).toMatchObject({ introductions: [], billable: [] });

  // The code from the job's first email, as the site reads it on its phone.
  const first = (await outbox(request, requestId)).find(row => row.kind === "task_received");
  // The code leads the email, with the link (owner, 2026-11-30; S2-2, X2-9).
  const code = (/^Your code: (\d{3}) (\d{3})\. Enter it where you posted your job/.exec(first?.body ?? "") ?? []).slice(1).join("");
  expect(code, first?.body).toMatch(/^\d{6}$/);
  await field.fill(code!);
  const typed = page.waitForResponse(response => response.url().endsWith(`/api/site-task-brief/${encodeURIComponent(token)}/email-code`));
  await item.getByRole("button", { name: PROOF_CODE_BUTTON }).click();
  expect((await typed).status()).toBe(200);
  await expect(item.getByRole("status").filter({ hasText: PROOF_CODE_PRESS_AGAIN })).toBeVisible();
  expect((await page.context().cookies(`${ORIGIN}/api/site-task-brief/`)).some(cookie => cookie.name.startsWith("bp_site_"))).toBe(true);

  // The same tab, no reload: Accept is the site's own press now.
  reply = pressed();
  await accept.click();
  const made = await reply;
  expect(made.status(), await made.text()).toBe(200);
  await expect(item.getByRole("status").first()).toContainText(/We are emailing you/);
  const recorded = await jobRecord(request, requestId);
  expect(recorded.introductions).toHaveLength(1);
  expect(recorded.billable).toHaveLength(1);
  await page.screenshot({ path: test.info().outputPath("accepted-after-code.png") });
  await companyContext.close();
  expect(missing).toEqual([]);
});
