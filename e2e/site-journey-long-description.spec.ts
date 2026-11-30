/**
 * A detailed description, end to end (owner, 2026-11-30: "we need to stop just asking for 1 sentence - the site should be
 * able to be as descriptive as possible"). A site describes its job in about 3,000 characters, in paragraphs, on the start
 * form ("Describe the job", a box that grows with the text, what helps, a counter only near the 5,000-character limit) and
 * posts it. A phone number sits in its last paragraph, past the 2,000 characters the old limit stopped at: the job is held
 * before any company reads a word, because the hold reads the whole text. Reworded on its job page, it is listed, and an
 * approved company reads every word on the job's page under "The job, in the site's words", folded after about six lines
 * with "Show the whole description" (a button, opened here from the keyboard). The Find jobs card stays four lines.
 *
 * Screenshots (390 and 1280 px wide): the start form empty, filled long and near the limit, the company's page folded and
 * open, and the Find jobs card, in this test's output folder.
 *
 * Harness: real handlers on the Firebase emulators; the name check is scripted (`scripts/qa/answer-journey-local-app.ts`).
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { applyAndApprove, companyBrowser, companyFor, jobOf, jobRecord, localOnly, openEmailedLink } from "./helpers/journey";

const PARAGRAPHS = [
  "Pick up each sealed carton from the end of the packing conveyor and stack it on the pallet beside the conveyor, five layers high, with the labels facing out.",
  "The cartons are about 16 by 12 by 10 inches and weigh between 18 and 25 lb. They are closed with tape on the top and the bottom, and the corners are sometimes a little crushed.",
  "A carton arrives every 12 to 20 seconds, so about 250 to 300 an hour. The conveyor stops if a carton is not taken off within 20 seconds, and a person then has to restart it by hand.",
  "We run two 8 hour shifts, five days a week. The line stops for half an hour in the middle of each shift.",
  "The pallet sits on the floor, about 3 feet from the end of the conveyor. A full pallet is wrapped by hand and taken away by a forklift, which needs a clear path to the dock door behind the pallet.",
  "The floor is smooth concrete and dry. The aisle beside the conveyor is about 5 feet wide and people walk through it all day.",
  "Some cartons hold glass jars and must not be dropped or tipped. Those have a red stripe on the side.",
];
/** A description of exactly `length` characters in paragraphs, ending with `last`. */
function description(last: string, length = 3000) {
  let body = "";
  for (let index = 0; ; index += 1) {
    const next = `${body ? "\n\n" : ""}${PARAGRAPHS[index % PARAGRAPHS.length]}`;
    if (body.length + next.length + last.length + 2 > length) break;
    body += next;
  }
  const room = length - body.length - last.length;
  return `${body}${room > 0 ? ` ${"and so on ".repeat(room).slice(0, room - 2).replace(/ $/, "n")}.` : ""}${last}`;
}
const PHONE = "614 555 0134";
const HELD = description(`\n\nCall the shift lead on ${PHONE} before you visit.`);
const CLEAN = description("\n\nThe shift lead can show a visitor the line once we are introduced.");
const NEAR_LIMIT = description("\n\nThe shift lead can show a visitor the line once we are introduced.", 4700);

/** The box's height in lines, and whether it scrolls inside. */
const boxLines = (box: Locator) => box.evaluate(element => {
  const style = getComputedStyle(element);
  const chrome = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
  return { lines: (element.getBoundingClientRect().height - chrome) / parseFloat(style.lineHeight), scrolls: element.scrollHeight > element.clientHeight + 1 };
});
/** A text block's shown height in lines, and the height of all of it in lines. */
const shownLines = (block: Locator) => block.evaluate(element => {
  const line = parseFloat(getComputedStyle(element).lineHeight);
  return { shown: element.clientHeight / line, whole: element.scrollHeight / line };
});
async function shot(page: Page, name: string, target?: Locator) {
  const path = test.info().outputPath(`${name}.png`);
  if (target) await target.screenshot({ path }); else await page.screenshot({ path, fullPage: true });
}

test("a 3,000-character description posts, is held for a phone number in its last paragraph, and a company reads all of it behind a fold", async ({ browser, request }) => {
  test.setTimeout(300_000);
  expect(HELD).toHaveLength(3000);
  expect(HELD.indexOf(PHONE)).toBeGreaterThan(2900);
  expect(CLEAN).toHaveLength(3000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const company = companyFor(stamp, "L", 63);
  await applyAndApprove(request, company);

  // The start form, at 390 px.
  const site = await browser.newContext({ viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "X-Forwarded-For": `10.63.${Number(stamp.slice(-2)) + 1}.${Number(stamp.slice(-4, -2)) + 1}` } });
  await localOnly(site, missing);
  const page = await site.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  const box = page.getByLabel("Describe the job");
  await expect(box).toBeVisible();
  // What helps opens in place from one quiet line under the box (owner, 2026-11-30; S2-8), and the empty box is three
  // lines (it grows with the text), so "Post my job" is above the fold (e2e/site-journey-fold-390.spec.ts).
  await expect(page.getByRole("list", { name: "What helps" })).toBeHidden();
  await page.getByText("What helps", { exact: true }).click();
  await expect(page.getByText("The more you tell companies, the better they can answer.")).toBeVisible();
  await expect(page.getByRole("list", { name: "What helps" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.locator("form")).not.toContainText(/sentence/i);
  const empty = await boxLines(box);
  expect(empty.lines).toBeGreaterThanOrEqual(2.9);
  expect(empty.lines).toBeLessThan(3.5);
  await shot(page, "start-empty-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot(page, "start-empty-1280");

  // Filled long: the box grows to its tallest and scrolls inside past it; no counter yet.
  await page.setViewportSize({ width: 390, height: 844 });
  await box.fill(HELD);
  const filled = await boxLines(box);
  expect(filled.lines).toBeGreaterThan(17.5);
  expect(filled.lines).toBeLessThan(18.5);
  expect(filled.scrolls).toBe(true);
  await expect(page.locator("#start-task-count")).toHaveCount(0);
  await shot(page, "start-filled-long-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot(page, "start-filled-long-1280");

  // Near the limit: the counter, and no error.
  await box.fill(NEAR_LIMIT);
  await expect(page.locator("#start-task-count")).toHaveText("4,700 of 5,000 characters");
  await expect(page.locator("#start-task-error")).toHaveCount(0);
  await shot(page, "start-near-limit-1280");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "start-near-limit-390");

  // Posted with the phone number in its last paragraph: the whole text is sent.
  await box.fill(HELD);
  await page.locator("#start-location").fill("Austin, TX");
  await page.locator("#start-region").selectOption("us");
  await page.locator("#start-email").fill(`journey-long-${stamp}@example.invalid`);
  const posted = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request");
  const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  expect((await posted).postDataJSON().taskStatement).toBe(HELD);
  expect((await answered).status()).toBe(201);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const { requestId } = jobOf(page.url().split("?")[0]);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });

  // Proven by the emailed link, and held for the phone number past character 2,900: nobody reads it.
  const token = await openEmailedLink(site, request, requestId);
  await expect.poll(async () => (await jobRecord(request, requestId)).access, { timeout: 30_000 })
    .toMatchObject({ listed: false, reason: "described_words_held" });
  await page.goto(`/capture-upload/${token}`);
  const status = page.getByTestId("described-status");
  await expect(status).toContainText("Reword your job", { timeout: 30_000 });
  const reword = page.getByRole("form", { name: "Reword your job" });
  const rewordBox = reword.getByRole("textbox", { name: "Describe the job" });
  await expect(rewordBox).toHaveValue(HELD);
  await shot(page, "site-held-reword-390");

  // Reworded: listed.
  await rewordBox.fill(CLEAN);
  const saved = page.waitForResponse(response => response.url().endsWith("/confirm") && response.request().method() === "POST");
  await reword.getByRole("button", { name: "Save and post" }).click();
  expect((await saved).status()).toBe(200);
  await expect.poll(async () => (await jobRecord(request, requestId)).access.listed, { timeout: 30_000 }).toBe(true);

  // The company's page: every word under "The job, in the site's words", folded after about six lines.
  const { context, page: companyPage } = await companyBrowser(browser, company, missing, requestId, { viewport: { width: 1280, height: 900 } });
  const theJob = companyPage.getByRole("region", { name: "The job" });
  await expect(theJob.getByRole("heading", { name: "The job, in the site's words" })).toBeVisible({ timeout: 30_000 });
  const words = theJob.locator("blockquote");
  await expect(words).toContainText("The shift lead can show a visitor the line once we are introduced.", { timeout: 30_000 });
  const read = await words.evaluate(element => element.textContent ?? "");
  // Every word, in its order, in the site's paragraphs (the describe box's probes, 2026-11-30): the screening reads a
  // blank line as one space, and the page puts the site's paragraphs back.
  expect(read).toBe(CLEAN);
  expect(read).not.toContain(PHONE);
  const folded = await shownLines(words);
  expect(folded.shown).toBeGreaterThan(5.5);
  expect(folded.shown).toBeLessThan(6.5);
  expect(folded.whole).toBeGreaterThan(folded.shown * 2);
  const toggle = theJob.getByRole("button", { name: "Show the whole description" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("aria-controls", (await words.getAttribute("id"))!);
  await shot(companyPage, "company-folded-1280", theJob);
  // From the keyboard: the button takes focus and Enter opens it.
  await toggle.focus();
  await companyPage.keyboard.press("Enter");
  await expect(theJob.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
  const open = await shownLines(words);
  expect(open.shown).toBeCloseTo(open.whole, 0);
  await shot(companyPage, "company-open-1280", theJob);
  await companyPage.setViewportSize({ width: 390, height: 844 });
  await companyPage.reload();
  await expect(theJob.getByRole("button", { name: "Show the whole description" })).toBeVisible({ timeout: 30_000 });
  expect((await shownLines(words)).shown).toBeLessThan(6.5);
  await shot(companyPage, "company-folded-390", theJob);

  // Find jobs: the card's words stay four lines, and the title above them is today's code-built one, short.
  for (const width of [390, 1280]) {
    await companyPage.setViewportSize({ width, height: 900 });
    await companyPage.goto("/contact/robot-team");
    const card = companyPage.locator(`li#job-${requestId}`);
    await expect(card).toBeVisible({ timeout: 30_000 });
    const sentence = card.locator(".opportunity-sentence");
    const lines = await shownLines(sentence);
    expect(lines.shown).toBeLessThan(4.5);
    expect(lines.whole).toBeGreaterThan(lines.shown);
    expect((await card.locator("h2").innerText()).length).toBeLessThan(80);
    await shot(companyPage, `find-jobs-card-${width}`, card);
  }
  await context.close();
  await site.close();
  expect(missing).toEqual([]);
});
