/**
 * Lane C, case 3 (stress test of 2026-11-29): each answer a company gives on a listed described job (Apply, Not a fit,
 * Need more details), with words that hold a person's name, a business in lower case, an email, a phone number and a
 * link; what the site then reads (its page, its status, every API response it gets) and what is emailed; that nobody
 * reads the words before the name check succeeds (`/api/reliability/redactor-fails`); and changing an answer.
 *
 * Observations: qa-2026-11-29/c/answers.jsonl; outboxes: outbox/answers-*.json.
 */
import { test, expect, type Page } from "@playwright/test";
import { EVIDENCE, SCREENS, companyC, companyCall, dumpOutbox, leaksOf, log, makeCompany, postDescribed, proveByEmail, type SiteJob } from "./qa-c-lib";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, applicants, companyBrowser, deliverOutbox, outbox, respond, signIn } from "../helpers/journey";
import { COMPANY_WORDS_BEING_PREPARED } from "../../client/src/lib/companiesRead";
import { SITE_DESCRIPTION_CANT_BE_SHOWN } from "../../client/src/lib/companyJobPage";
import fs from "node:fs";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 900_000 });

const redactorFails = async (page: Page, calls: number) =>
  expect((await page.request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=${calls}`)).ok()).toBe(true);

/** Everything the site gets while its page is open: the page's words and every API response. */
async function siteView(job: SiteJob, saw: string[]) {
  saw.length = 0;
  await job.page.goto(job.jobUrl);
  const list = applicants(job.page);
  await expect(list).toBeVisible({ timeout: 60_000 });
  const status = await (await job.page.request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(job.token)}/status`)).text();
  return { list, shown: await list.innerText(), all: `${await job.page.locator("body").innerText()}\n${status}\n${saw.join("\n")}` };
}

const watch = (job: SiteJob) => {
  const saw: string[] = [];
  job.page.on("response", async response => {
    if (new URL(response.url()).pathname.startsWith("/api/")) saw.push(await response.text().catch(() => ""));
  });
  return saw;
};

test("each answer's words reach the site with names, a lower-case business and contact details out, and the site's email carries none", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const company = companyC("quarry", stamp, 2);
  await makeCompany(request, company, "no_terms");
  const jobs: SiteJob[] = [];
  for (const [index, task] of ["Stack the cartons from the conveyor onto the pallet.", "Load raw blanks into the CNC lathe and unload finished parts to the tray.",
    "Pick bottles from the bin and place them on the conveyor."].entries()) {
    const job = await postDescribed(browser, missing, { n: 300 + index, stamp, task, taps: 3 });
    await proveByEmail(request, job);
    jobs.push(job);
  }
  const { context, page } = await companyBrowser(browser, company, missing, jobs[0].requestId);
  const [first, last] = company.contact.split(" ");
  const cases = [
    { state: "Apply" as const, job: jobs[0], keep: "We palletize cartons every day",
      note: `We palletize cartons every day. Ask Maria or Joe about our cell at costco. Email maria.lopez@pallet-ops.example.test, `
        + `call +1 415 555 0142, book at https://calendly.example.test/joe-robotics or see https://quarry-robotics.example.test/work. ${first}`,
      visit: "Floor load; Dana Whitfield brings the drawings, text 415-555-0142" },
    { state: "Not a fit" as const, job: jobs[1], keep: "Too heavy for our arms",
      note: `Too heavy for our arms; walmart uses a cell from IBM for this. Write to joe@walmart-ops.example.test or 212-555-0177, Mr. ${last}.` },
    { state: "Need more details" as const, job: jobs[2], keep: "What is the floor load",
      note: `What is the floor load? Maria from harbor fresh said the dock is narrow. Call (646) 555-0123 or www.harbor-fresh.example.test/contact.` },
  ];
  const secrets = ["Maria", "Joe", "costco", "walmart", "IBM", "harbor fresh", "Dana", "Whitfield", "maria.lopez", "pallet-ops", "415 555 0142",
    "415-555-0142", "212-555-0177", "555-0123", "calendly", "joe-robotics", "walmart-ops", "harbor-fresh.example", company.email, company.contact,
    last, "quarry-robotics.example.test/work"];
  for (const answer of cases) {
    const saw = watch(answer.job);
    const sent = await respond(page, answer.job.requestId, { state: answer.state, note: answer.note, visit: answer.visit,
      ...(answer.state === "Apply" ? { charge: "Monthly subscription", low: "1,200", high: "1,800", similar: "1 to 5", start: "Within a month" } : {}) });
    expect(sent.response?.status(), `${answer.state} saved`).toBe(200);
    await expect(sent.status).toContainText("Saved.");
    const view = await siteView(answer.job, saw);
    const item = view.list.getByRole("listitem").filter({ has: answer.job.page.getByRole("heading", { name: company.name, exact: true }) });
    await expect(item, `${answer.state}: the site reads the kept words`).toContainText(answer.keep, { timeout: 60_000 });
    const after = await siteView(answer.job, saw);
    const leaks = leaksOf(after.all.replace(new RegExp(company.website.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), "g"), "<own-website>"), secrets);
    log("answers", { step: "site-view", state: answer.state, requestId: answer.job.requestId, shown: after.shown, leaks });
    expect.soft(leaks, `${answer.state}: nothing named or a contact detail reaches the site`).toEqual([]);
    await answer.job.page.screenshot({ path: `${SCREENS}/answers-site-${answer.state.replace(/ /g, "-").toLowerCase()}.png`, fullPage: true });
    // What is emailed to the site: the answer's label, the company's name once the job's poster is proven (owner, 2026-12-02:
    // the company agreed the site sees its name), and the link; never the answer's words or a contact detail.
    const rows = (await outbox(request, answer.job.requestId)).filter(row => row.to === answer.job.email);
    const answered = rows.filter(row => row.kind === "company_answered");
    expect.soft(answered.length, `${answer.state}: one email to the site`).toBe(1);
    // The link's signed token is random letters and digits, read without it ("giBmH" in one read as "IBM", 2026-11-30).
    const mail = answered.map(row => `${row.subject}\n${row.body}`).join("\n").replace(/\/capture-upload\/[^\s?#]+/g, "/capture-upload/<token>");
    expect.soft(leaksOf(mail, [...secrets, answer.keep]), `${answer.state}: the email carries no words or contact detail`).toEqual([]);
    expect.soft(mail, `${answer.state}: the proven site's email names the company`).toContain(company.name);
    log("answers", { step: "site-email", state: answer.state, subject: answered[0]?.subject, body: answered[0]?.body });
  }
  // One delivery pass: what the mail provider would have been handed (to and subject only).
  const delivered = await deliverOutbox(request);
  log("answers", { step: "delivered", delivered });
  // The subject says what the answer is (X-2, owner-approved 2026-11-30), and which company once the poster is proven
  // (owner, 2026-12-02). A test company's name is letters and spaces only.
  for (const answer of cases) expect.soft(delivered.filter(mail => mail.to.includes(answer.job.email)).map(mail => mail.subject))
    .toContainEqual(expect.stringMatching(new RegExp(`^${company.name} (applied to|asked a question about|said|answered)`)));
  // The company's page shows its own answer back, words as it typed them (they are its own).
  await page.goto(`/jobs/${jobs[0].requestId}`);
  await expect(page.getByRole("form", { name: "Your response" })).toBeVisible({ timeout: 60_000 });
  await expect.soft(page.getByText(/^Applied on /)).toBeVisible();
  await dumpOutbox(request, "answers-words", jobs);
  await context.close();
  for (const job of jobs) await job.context.close();
  expect(missing).toEqual([]);
});

test("nobody reads a company's words, or the site's sentence, before the name check succeeds", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const company = companyC("ridge", stamp, 3);
  await makeCompany(request, company, "no_terms");
  const job = await postDescribed(browser, missing, { n: 310, stamp, task: "Pick lemons from the crate and place them in the tray.", taps: 2 });
  await proveByEmail(request, job);
  const { context, page } = await companyBrowser(browser, company, missing, job.requestId);
  const token = await signIn(request, company.email, company.password);
  try {
    // From now on every model pass fails, as a provider that does not answer.
    await redactorFails(page, 50);
    const saw = watch(job);
    const words = "We pick citrus daily. Ask maria about it; email ops@ridge-citrus.example.test.";
    const sent = await respond(page, job.requestId, { state: "Apply", note: words, visit: "Crate height and the costco pallet spec" });
    expect(sent.response?.status()).toBe(200);
    const view = await siteView(job, saw);
    const item = view.list.getByRole("listitem").filter({ has: job.page.getByRole("heading", { name: company.name, exact: true }) });
    await expect(item).toBeVisible({ timeout: 60_000 });
    await expect.soft(item, "the site is told the words are on their way").toContainText(COMPANY_WORDS_BEING_PREPARED);
    const pending = await siteView(job, saw);
    const leaks = leaksOf(pending.all, ["We pick citrus daily", "maria", "ridge-citrus", "Crate height", "costco"]);
    log("answers", { step: "pending-view", shown: pending.shown, leaks });
    expect.soft(leaks, "none of the words while the pass fails").toEqual([]);
    await job.page.screenshot({ path: `${SCREENS}/answers-site-words-pending.png`, fullPage: true });
    // A new described job posted while the pass fails: companies read none of its sentence, the card nor the PDF.
    const fresh = await postDescribed(browser, missing, { n: 311, stamp, task: "Pick the dave crates from the shelf and place them on the cart." });
    await proveByEmail(request, fresh);
    const freshPage = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${fresh.requestId}`);
    const freshList = await companyCall(request, token, company, "GET", "/api/site-worlds/tasks");
    const card = (freshList.json.items as Array<Record<string, any>>).find(item => item.id === fresh.requestId);
    const freshPdf = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${fresh.requestId}/summary.pdf`);
    const { pdfText } = await import("../../server/tests/helpers/pdfText");
    const pdf = pdfText(freshPdf.bytes).replace(/\s+/g, " ");
    log("answers", { step: "fresh-while-failing", sentence: freshPage.json?.item?.sentence, summary: freshPage.json?.item?.summaryLine ?? null,
      card: card?.sentence, pdfHasCantBeShown: pdf.includes(SITE_DESCRIPTION_CANT_BE_SHOWN) });
    expect.soft(freshPage.json?.item?.sentence, "the page holds no sentence").toBe("");
    expect.soft(freshPage.json?.item?.summaryLine, "and no summary").toBeUndefined();
    expect.soft(card?.sentence ?? "", "the card holds no sentence").toBe("");
    expect.soft(leaksOf(`${freshPage.text}\n${freshList.text}\n${pdf}`, ["dave crates", "Pick the dave"]), "nothing of it anywhere").toEqual([]);
    expect.soft(pdf).toContain(SITE_DESCRIPTION_CANT_BE_SHOWN);
    await page.goto(`/jobs/${fresh.requestId}`);
    await expect.soft(page.getByRole("region", { name: "The job" })).toContainText(SITE_DESCRIPTION_CANT_BE_SHOWN, { timeout: 60_000 });
    await page.screenshot({ path: `${SCREENS}/answers-company-sentence-pending.png`, fullPage: true });
    // The pass answers again: the words reach the site, with the name and the address out.
    await redactorFails(page, 0);
    await expect.poll(async () => (await siteView(job, saw)).shown, { timeout: 90_000, intervals: [3_000] }).toContain("We pick citrus daily");
    const done = await siteView(job, saw);
    expect.soft(leaksOf(done.all, ["maria", "ridge-citrus", "costco"]), "the name check took them out").toEqual([]);
    log("answers", { step: "after-pass", shown: done.shown });
    // The sentence's own pass waits out its back-off after the failures (one minute, then four: freeTextScreening.ts
    // retryAfterMs), then succeeds on a later read of the page.
    const startedAt = Date.now();
    await expect.poll(async () => (await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${fresh.requestId}`)).json?.item?.sentence ?? "",
      { timeout: 420_000, intervals: [15_000] }).toContain("crates from the shelf");
    const freshAfter = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${fresh.requestId}`);
    log("answers", { step: "fresh-after-pass", waitedMs: Date.now() - startedAt, sentence: freshAfter.json?.item?.sentence,
      summary: freshAfter.json?.item?.summaryLine ?? null });
    expect.soft(freshAfter.json?.item?.sentence ?? "").not.toMatch(/dave/i);
    await dumpOutbox(request, "answers-before-check", [job, fresh]);
    await fresh.context.close();
  } finally {
    await redactorFails(page, 0);
    await context.close();
    await job.context.close();
  }
  expect(missing).toEqual([]);
});

test("changing an answer: the site reads the current one, each new state is emailed once, a stale email is not sent", async ({ browser, request }) => {
  const stamp = String(Date.now());
  const missing: string[] = [];
  const company = companyC("tundra", stamp, 4);
  await makeCompany(request, company, "no_terms");
  const job = await postDescribed(browser, missing, { n: 320, stamp, task: "Palletize the bags of flour coming off the packing line.", taps: 4 });
  await proveByEmail(request, job);
  const { context, page } = await companyBrowser(browser, company, missing, job.requestId);
  const saw = watch(job);
  const steps = [
    { state: "Apply" as const, note: "We can run this line.", label: "Applied" },
    { state: "Not a fit" as const, note: "Our gripper cannot take the bags.", label: "Not a fit" },
    { state: "Need more details" as const, note: "How heavy is each bag of flour?", label: "Need more details" },
    { state: "Apply" as const, note: "Bags under 25 kg are fine for us.", label: "Applied" },
  ];
  const trail: unknown[] = [];
  for (const step of steps) {
    const sent = await respond(page, job.requestId, { state: step.state, note: step.note });
    expect(sent.response?.status(), `${step.state} saved`).toBe(200);
    await page.goto(`/jobs/${job.requestId}`);
    const form = page.getByRole("form", { name: "Your response" });
    await expect(form.getByLabel(step.state, { exact: true }), "the form shows the answer on record").toBeChecked({ timeout: 60_000 });
    const view = await siteView(job, saw);
    const item = view.list.getByRole("listitem").filter({ has: job.page.getByRole("heading", { name: company.name, exact: true }) });
    await expect.soft(item).toContainText(step.note.replace(/\?$/, ""), { timeout: 60_000 });
    const now = await item.innerText();
    const rows = (await outbox(request, job.requestId)).filter(row => row.kind === "company_answered");
    trail.push({ state: step.state, siteSees: now, emails: rows.map(row => ({ key: row.idempotencyKey, status: row.status, body: row.body })) });
    for (const earlier of steps.filter(other => other.note !== step.note)) expect.soft(now, `${step.state}: an earlier answer's words are gone`)
      .not.toContain(earlier.note.replace(/\?$/, ""));
    expect.soft(view.list.getByRole("listitem").filter({ has: job.page.getByRole("heading", { name: company.name, exact: true }) }),
      "one entry per company").toHaveCount(1);
  }
  fs.writeFileSync(`${EVIDENCE}/answers-change-trail.json`, JSON.stringify(trail, null, 2));
  const rows = (await outbox(request, job.requestId)).filter(row => row.kind === "company_answered");
  // One row per state given, each told once (X-2, owner-approved 2026-11-30, `siteAnswerDigest.ts`): the first answer's
  // email goes on its own; the answers in the 15 minutes after it are written `combined` and join the window's one digest
  // row, due at the window's end (a company's later answer takes its earlier one's place in it).
  const keys = rows.map(row => row.idempotencyKey.split(":").pop()!);
  expect.soft(keys.filter(key => !key.startsWith("digest-")).sort(), "one row per state given")
    .toEqual(["A-declined", "A-interested", "A-needs_something"]);
  expect.soft(keys.filter(key => key.startsWith("digest-")), "one digest for the answers after the first").toHaveLength(1);
  for (const later of ["A-declined", "A-needs_something"]) expect.soft(rows.find(row => row.idempotencyKey.endsWith(later))?.status,
    `${later} joins the digest`).toBe("combined");
  const delivered = await deliverOutbox(request);
  const after = (await outbox(request, job.requestId)).filter(row => row.kind === "company_answered");
  log("answers", { step: "change-delivery", delivered: delivered.filter(mail => mail.to.includes(job.email)), rows: after.map(row => ({ key: row.idempotencyKey, status: row.status })) });
  // Only the email still true at dispatch goes: the current answer is Apply, told by the first email.
  expect.soft(after.find(row => row.idempotencyKey.endsWith("A-interested"))?.status).toBe("sent");
  for (const stale of ["A-declined", "A-needs_something"]) expect.soft(after.find(row => row.idempotencyKey.endsWith(stale))?.status,
    `${stale} not sent once the answer changed`).not.toBe("sent");
  // The digest waits for its window's end; brought forward to now (a fixture write on the emulator), it is built again from
  // the answers still true then: the company's answer is Apply again, already told, so nothing is left and it is not sent.
  const digest = after.find(row => /:company_answered:digest-\d+$/.test(row.idempotencyKey));
  expect.soft(digest?.status, "the digest waits for its window's end").toBe("pending");
  if (digest) {
    const due = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox/`
      + `${encodeURIComponent(digest.idempotencyKey)}?updateMask.fieldPaths=nextAttemptAtMs`, { headers: { Authorization: "Bearer owner" },
      data: { fields: { nextAttemptAtMs: { integerValue: String(Date.now()) } } } });
    expect(due.ok(), await due.text()).toBe(true);
    const atWindowEnd = (await deliverOutbox(request)).filter(mail => mail.to.includes(job.email));
    const ended = (await outbox(request, job.requestId)).filter(row => row.kind === "company_answered");
    log("answers", { step: "change-digest-at-window-end", delivered: atWindowEnd, rows: ended.map(row => ({ key: row.idempotencyKey, status: row.status })) });
    expect.soft(ended.find(row => row.idempotencyKey === digest.idempotencyKey)?.status, "a digest of answers no longer true is not sent")
      .not.toBe("sent");
    expect.soft(atWindowEnd.filter(mail => /^A deployment company/.test(mail.subject)), "no answer email at the window's end").toEqual([]);
  }
  await dumpOutbox(request, "answers-change", [job]);
  await context.close();
  await job.context.close();
  expect(missing).toEqual([]);
});
