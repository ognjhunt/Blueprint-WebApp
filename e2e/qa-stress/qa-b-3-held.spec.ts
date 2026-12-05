/**
 * Lane B, case 3: a described job whose sentence holds a contact detail or a street address is held
 * (`describedJobSentenceHold`): not listed, the site is told why and asked to reword it on its job page; reworded, it is
 * listed and sent; an edit of a listed job's sentence to a contact detail holds it again at once, everywhere a company
 * looks, and sends nothing. A success rule with map coordinates holds the job too (`describedJobWordsHold`, stress test
 * 2026-12-04), and is reworded in place on the job page.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, jobRecord, outbox, autoSend } from "../helpers/journey";
import { approvedCompany, companyView, dumpOutbox, emailedLink, laneIp, note, openOwnerLinkApi, postDescribed, postViaForm, shot,
  siteBrowser, siteEmail, siteStatus, tokenOfUrl, waitAccess, type LaneCompany } from "./qa-b-helpers";
import { REWORD_LINE } from "../../client/src/components/site/DescribedJob";

test.describe.configure({ mode: "serial", timeout: 300_000 });
let companies: LaneCompany[] = [];
const CLEAN = "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.";
const HELD: Record<string, string> = {
  phone: "Move each carton from the conveyor to the cart; call 614 555 0134 to arrange a look.",
  email: "Move each carton from the conveyor to the cart; questions to floorlead@harbor-dock.example.test please.",
  link: "Move each carton from the conveyor to the cart as shown at https://harbor-dock.example.test/our-line today.",
  street: "Move each carton from the dock at 12 Testfield Road to the cart by the wall.",
  spelledPhone: "Move each carton from the conveyor to the cart, ring six one four five five five zero one three four first.",
};

test.beforeAll(async ({ request }) => {
  companies = [await approvedCompany(request, "dunmarsh", 21), await approvedCompany(request, "eastholm", 22)];
});

const confirm = (request: Parameters<typeof openOwnerLinkApi>[0], token: string, summary: string) =>
  request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/confirm`, { data: { confirmedBy: "site", summary } });

test("each held sentence: proven but not listed, not sent, not seen; the site is told to reword it", async ({ request }) => {
  const ids: string[] = [];
  let index = 0;
  for (const [kind, sentence] of Object.entries(HELD)) {
    const posted = await postDescribed(request, { email: siteEmail(`held-${kind}`), task: sentence, ip: laneIp(3, ++index) }, `3-held-${kind}`);
    expect(posted.status, `${kind}: ${JSON.stringify(posted.body)}`).toBe(201);
    ids.push(posted.requestId);
    await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, posted.requestId)));
    await new Promise(resolve => setTimeout(resolve, 1_200));
    const record = await jobRecord(request, posted.requestId);
    note("3-held", `${kind}: access=${JSON.stringify(record.access)} sends=${record.sends.length}`);
    if (kind === "spelledPhone") continue; // recorded, not asserted: a number spelled in words is for the name check (lane F)
    expect(record.access, kind).toEqual({ listed: false, reason: "described_words_held" });
    expect(record.sends, kind).toEqual([]);
    const status = await siteStatus(request, posted.token!);
    expect(status?.companyStatus?.described, kind).toMatchObject({ posted: true, listed: false, waiting: "words" });
    // What the first email told this site about its job.
    const first = (await outbox(request, posted.requestId)).find(row => row.kind === "task_received");
    note("3-held", `${kind} first email middle: ${first?.body.split("\n\n")[1] ?? "(none)"}`);
    for (const company of companies) {
      const view = await companyView(request, company, posted.requestId);
      expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, `${kind} ${company.word}`).toEqual({ inList: false, job: 404, pdf: 404 });
    }
  }
  await autoSend(request);
  for (const id of ids.slice(0, 4)) expect((await jobRecord(request, id)).sends).toEqual([]);
  for (const id of ids.slice(0, 4)) expect((await outbox(request, id)).filter(row => row.kind === "robot_team_new_task")).toEqual([]);
  await dumpOutbox(request, "3-held-sentences", ids);
});

test("reworded on the job page: listed and sent once; an edit back to a phone holds it again everywhere at once; reworded again, not sent twice", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("held-reword");
  const { context, page } = await siteBrowser(browser, laneIp(3, 20), missing);
  const posted = await postViaForm(page, { email, task: HELD.phone }, "3-held-reword");
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await shot(page, "3-held-saved-state");
  // Proven through the emailed link, in this same browser.
  const link = await emailedLink(request, posted.requestId);
  await page.goto(link);
  await expect(page.getByTestId("described-status")).toContainText("Reword your job", { timeout: 30_000 });
  await expect(page.getByTestId("described-status")).toContainText(REWORD_LINE);
  await shot(page, "3-held-job-page-reword");
  expect((await jobRecord(request, posted.requestId)).access).toEqual({ listed: false, reason: "described_words_held" });

  const reword = page.getByRole("form", { name: "Reword your job" });
  await reword.getByRole("textbox").fill(CLEAN);
  const saved = page.waitForResponse(response => response.url().endsWith("/confirm") && response.request().method() === "POST");
  await reword.getByRole("button", { name: "Save and post" }).click();
  expect((await saved).status()).toBe(200);
  await waitAccess(request, posted.requestId, { listed: true, reason: "no_video_yet" });
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(companies.length);
  const sent = await jobRecord(request, posted.requestId);
  await expect(page.getByTestId("described-status")).toContainText("Live", { timeout: 30_000 });
  await shot(page, "3-held-after-reword-live");
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, company.word).toEqual({ inList: true, job: 200, pdf: 200 });
    expect(JSON.stringify(view.job)).not.toMatch(/614\D{0,3}555\D{0,3}0134/);
  }
  const alerts = (await outbox(request, posted.requestId)).filter(row => row.kind === "robot_team_new_task").length;

  // The listed job's sentence is edited to hold a phone number (the job page's own confirm route, as "Edit job" sends it).
  const edited = await confirm(request, posted.token, "Move each sealed carton from the conveyor onto the pallet; text 614-555-0177 first.");
  note("3-held", `edit of a listed job to a phone: ${edited.status()}`);
  expect(edited.status()).toBe(200);
  expect((await jobRecord(request, posted.requestId)).access).toEqual({ listed: false, reason: "described_words_held" });
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, company.word).toEqual({ inList: false, job: 404, pdf: 404 });
  }
  const statusHeld = await siteStatus(request, posted.token);
  expect(statusHeld?.companyStatus?.described).toMatchObject({ listed: false, waiting: "words" });
  await page.reload();
  await expect(page.getByTestId("described-status")).toContainText("Reword your job", { timeout: 30_000 });
  await shot(page, "3-held-listed-then-edited-to-phone");
  // The other ways in: the unnamed-job route refuses a named job, and an email address in place of the phone is held too.
  const statement = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(posted.token)}/task-statement`,
    { data: { summary: "Call 614 555 0188 about moving cartons." } });
  expect(statement.status()).toBe(409);
  expect((await confirm(request, posted.token, "Move cartons from the conveyor to the pallet, mail dockboss@harbor-dock.example.test.")).status()).toBe(200);
  expect((await jobRecord(request, posted.requestId)).access.reason).toBe("described_words_held");

  // Reworded again: listed again, and not sent a second time.
  expect((await confirm(request, posted.token, CLEAN)).status()).toBe(200);
  await waitAccess(request, posted.requestId, { listed: true });
  await autoSend(request);
  await new Promise(resolve => setTimeout(resolve, 1_500));
  const again = await jobRecord(request, posted.requestId);
  expect(again.sends.map(send => send.id).sort()).toEqual(sent.sends.map(send => send.id).sort());
  expect((await outbox(request, posted.requestId)).filter(row => row.kind === "robot_team_new_task")).toHaveLength(alerts);
  await dumpOutbox(request, "3-held-reword", [posted.requestId]);
  await context.close();
  expect(missing).toEqual([]);
});

// Stress test 2026-12-04: the success rule ("What counts as success?" under "Add details") is the site's own words a
// company reads beside the sentence, but only the sentence held the job: map coordinates in it were listed and read.
test("a success rule with map coordinates holds the job as the sentence does; reworded in place on the job page, it is listed", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("held-success");
  const rule = "Done when the carton is on the cart at 30.2672, -97.7431.";
  const { context, page } = await siteBrowser(browser, laneIp(3, 21), missing);
  const posted = await postViaForm(page, { email, task: CLEAN, success: rule }, "3-held-success-rule");
  expect(posted.body.successCriteria).toMatchObject({ successDefinition: rule });
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.goto(await emailedLink(request, posted.requestId));
  const status = page.getByTestId("described-status");
  await expect(status).toContainText("Reword your job", { timeout: 30_000 });
  await expect(status.locator("q", { hasText: "30.2672, -97.7431" })).toBeVisible();
  expect((await jobRecord(request, posted.requestId)).access).toEqual({ listed: false, reason: "described_words_held" });
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus, pdf: view.pdfStatus }, company.word).toEqual({ inList: false, job: 404, pdf: 404 });
  }
  await shot(page, "3-held-success-rule");
  const reword = page.getByRole("form", { name: "Reword your job" });
  const field = reword.getByRole("textbox", { name: "What counts as success?" });
  await expect(field).toHaveValue(rule);
  await field.fill("Done when the carton is on the cart upright.");
  const saved = page.waitForResponse(response => response.url().endsWith("/confirm") && response.request().method() === "POST");
  await reword.getByRole("button", { name: "Save and post" }).click();
  expect((await saved).status()).toBe(200);
  await waitAccess(request, posted.requestId, { listed: true, reason: "no_video_yet" });
  await expect(status).toContainText("Live", { timeout: 30_000 });
  for (const company of companies) {
    const view = await companyView(request, company, posted.requestId);
    expect({ inList: view.inList, job: view.jobStatus }, company.word).toEqual({ inList: true, job: 200 });
    expect(JSON.stringify(view.job)).not.toContain("30.2672");
  }
  await context.close();
  expect(missing).toEqual([]);
});
