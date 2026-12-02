import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { ORIGIN, applyAndApprove, companyBrowser, companyFor, jobOf, jobRecord, localOnly, outbox } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";

/**
 * Stress test lane F (2026-11-29): the name check and the job's summary line on a described job, in the browser, on the
 * journey harness (real routes and Firestore emulator; the name check and the summary pass scripted, no model called).
 * A site posts a job naming a person ("Maria", one of the harness's planted names); the poster is proven by the emailed
 * link; an approved company reads the sentence with the name out and the four chips beside it; the site sees the same
 * under "What companies read", presses "Wrong? Remove it", and the chips are gone for the company, for good.
 */
/** Lane F's evidence folder; another lane re-running this driver points QA_EVIDENCE_DIR at its own. */
const LANE_EVIDENCE = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/qa-2026-11-29/f";
const EVIDENCE = `${LANE_EVIDENCE}/screens`;
fs.mkdirSync(EVIDENCE, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `${EVIDENCE}/${name}.png`, fullPage: true });
const health = async (page: Page) => (await (await page.request.get(`${ORIGIN}/api/reliability/health`)).json()) as
  { redactor: { calls: number }; summaryLine: { calls: number } };

test.use({ viewport: { width: 1440, height: 900 } });

test("the name check and the summary line on a described job, both sides, and the site's remove press", async ({ page, request, browser }) => {
  const missing: string[] = [];
  const stamp = String(Date.now()).slice(-6);
  await localOnly(page.context(), missing);
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.6.1.${(Number(stamp.slice(-2)) % 200) + 1}` });
  const company = { ...companyFor(stamp, "F", 1), email: `qa-f-${stamp}@quillon-robotics.example.test`, ip: `10.6.2.${(Number(stamp.slice(-2)) % 200) + 1}` };
  await applyAndApprove(request, company);

  const sentence = "Stack sealed cartons from the conveyor onto the pallet and ask Maria.";
  const site = { email: `site-f-${stamp}@example.test` };
  // The passes are counted from before the post: a job is listed as it is posted (owner, 2026-12-02), so its one summary
  // pass may run before any company opens it.
  const before = await health(page);
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(sentence);
  await page.locator("#start-location").fill("Austin");
  await page.locator("#start-email").fill(site.email);
  await pickSitePlace(page);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const { requestId } = jobOf(jobUrl);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();

  // The poster opens the link we emailed: the proof lists the job.
  await expect.poll(async () => (await outbox(request, requestId)).filter(row => row.to === site.email && /\/capture-upload\//.test(row.body)).length,
    { timeout: 30_000 }).toBeGreaterThan(0);
  const mail = (await outbox(request, requestId)).find(row => row.to === site.email && /\/capture-upload\//.test(row.body))!;
  const emailed = /\/capture-upload\/[A-Za-z0-9._-]+/.exec(mail.body)![0];
  await page.goto(`${ORIGIN}${emailed}`);
  await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);

  // The company reads the sentence with the name out, and the chips beside it once the summary pass has run.
  const saw: string[] = [];
  const { context, page: companyPage } = await companyBrowser(browser, company, missing, requestId, { saw });
  const label = "Summary by Blueprint, from the site's words";
  try {
    await expect.poll(async () => {
      await companyPage.reload();
      await companyPage.getByRole("region", { name: "Job" }).waitFor({ timeout: 15_000 }).catch(() => undefined);
      return companyPage.getByRole("group", { name: label }).count();
    }, { timeout: 30_000 }).toBe(1);
  } catch (error) {
    await shot(companyPage, "f-company-job-no-summary");
    fs.writeFileSync(`${LANE_EVIDENCE}/browser-company-api.txt`, saw.filter(text => text.includes("summaryLine")
      || text.includes("sentence")).slice(-4).join("\n----\n"));
    throw error;
  }
  const companyText = await companyPage.locator("body").innerText();
  expect(companyText).not.toContain("Maria");
  expect(companyText).toContain("ask [removed]");
  await expect(companyPage.getByRole("group", { name: label })).toContainText("sealed cartons");
  await shot(companyPage, "f-company-job-summary");
  // This job's own card on Find jobs: other listed jobs in the same run carry chips of their own (2026-11-30).
  const card = companyPage.locator(`[id="job-${requestId}"]`);
  await companyPage.goto("/contact/robot-team");
  await expect(card.getByRole("group", { name: label })).toBeVisible({ timeout: 30_000 });
  expect(await companyPage.locator("body").innerText()).not.toContain("Maria");
  await shot(companyPage, "f-company-find-jobs-summary");

  // The site sees exactly that under "What companies read", with its one press.
  await page.goto(jobUrl);
  const read = page.getByRole("region", { name: "What companies read" });
  await expect(read).toBeVisible({ timeout: 30_000 });
  await expect(read).toContainText("ask [removed]");
  await expect(read).not.toContainText("Maria");
  await expect(read.getByRole("group", { name: "Blueprint's summary" })).toBeVisible({ timeout: 30_000 });
  await shot(page, "f-site-what-companies-read");
  const removed = page.waitForResponse(response => response.url().endsWith("/summary-line/remove"));
  await read.getByRole("button", { name: "Wrong? Remove it", exact: true }).click();
  expect((await removed).status()).toBe(200);
  await page.waitForTimeout(1_500);
  await shot(page, "f-site-after-remove");
  const confirmationShown = await page.getByText("Removed. Companies see your own words only.", { exact: true }).isVisible();
  await expect(read.getByRole("group", { name: "Blueprint's summary" })).toHaveCount(0);

  // Gone for the company, on the job page and on Find jobs, and no new pass reads that sentence.
  await companyPage.goto(`/jobs/${requestId}`);
  await expect(companyPage.getByText("ask [removed]", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await expect(companyPage.getByRole("group", { name: label })).toHaveCount(0);
  await shot(companyPage, "f-company-job-after-remove");
  await companyPage.goto("/contact/robot-team");
  await expect(card.getByText("ask [removed]", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByRole("group", { name: label })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "What companies read" }).getByRole("group", { name: "Blueprint's summary" })).toHaveCount(0);
  const after = await health(page);
  // Stress test 3 (2026-12-01): one title per job in every email (owner-approved 2026-11-30, companyJobTitle.ts). Every
  // email of this job to the company, subject and body, holds no name the check took out, and names the job as its page does.
  const companyMail = (await outbox(request, requestId)).filter(row => row.to === company.email.toLowerCase());
  const heading = (await companyPage.goto(`/jobs/${requestId}`).then(() => companyPage.locator("h1").first().innerText({ timeout: 30_000 }))).trim();
  const mailNames = companyMail.filter(row => /Maria/.test(`${row.subject}\n${row.body}`)).map(row => row.kind);
  const newJobTitle = /^New job on Blueprint: (.+)$/.exec(companyMail.find(row => row.kind === "robot_team_new_task")?.subject ?? "")?.[1] ?? null;
  fs.writeFileSync(`${LANE_EVIDENCE}/browser-run.json`, JSON.stringify({ requestId, before, after,
    summaryPassesForTheJob: after.summaryLine.calls - before.summaryLine.calls, confirmationShown, missing,
    companyMail: companyMail.map(row => ({ kind: row.kind, subject: row.subject })), heading, newJobTitle, mailNames }, null, 2));
  expect.soft(mailNames, "no email to the company names the person the check took out").toEqual([]);
  expect(after.summaryLine.calls - before.summaryLine.calls).toBe(1);
  expect(missing).toEqual([]);
  // F-9 (fixed): the confirmation after the press stayed on screen only until the page refreshed. Asserted last.
  expect(confirmationShown, "the site sees 'Removed. Companies see your own words only.' after its press").toBe(true);
  await context.close();
});
