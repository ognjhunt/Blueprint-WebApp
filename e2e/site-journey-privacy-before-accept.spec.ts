/**
 * Privacy before Accept, end to end (2026-11-24, from a $0 stress test that found a site's words reaching companies with
 * names, phone numbers, web addresses and street numbers left in). A site types realistic identity into its sentence and
 * into its reply to a company's question. Everything the company can see before Accept is collected: its library, the
 * job page, every API response, every email queued to it, the signed-out gated page and the public live jobs. None of it
 * may name the site, a person, an address, a phone number or a web address.
 *
 * The site's own page shows exactly what companies read of its words. While the model pass over the words has not
 * succeeded (the harness's scripted pass made to fail), companies read none of them and the site is told so.
 *
 * A sentence holding a street address, a phone number or a web address is not shown to any company at all: a job posted
 * from its description stays held, and asked to reword it, even once it adds a video (owner, 2026-11-30; finding D-12).
 * The listed job's sentence here names people and a business, which only the model pass takes out.
 *
 * Harness: real handlers on the Firebase emulators; the video model and the model pass over free text are scripted
 * (`scripts/qa/answer-journey-local-app.ts`): the pass points at the names planted here, as a model would.
 */
import { test, expect } from "@playwright/test";
import { applyAndApprove, companyBrowser, companyFor, listedJob, autoSend, deliverOutbox, applicants, ORIGIN,
  jobRecord, localOnly, openEmailedLink, publishCompanyClip, respond, outboxTo, startWithVideo, tick } from "./helpers/journey";

test.use({ viewport: { width: 1440, height: 900 } });

const SENTENCE = "Maria will show you the line. Pick up the sealed carton from the end of the conveyor and place it on the cart "
  + "for harbor fresh.";
/** Held for its street address, phone number and web address, video or not (finding D-12). */
const HELD_SENTENCE = "Maria will show you the line. Pick up the sealed carton from the end of the conveyor and place it on the cart "
  + "at our plant at 12 N 5th St. Questions: call 1-800-FLOWERS or see harborfresh.farm.";
const REPLY = "Joe at harbor fresh foods counts about 12 a minute; call 1-800-FLOWERS.";
const SECRETS = ["Maria", "Joe", "12 N 5th", "5th St", "1-800-FLOWERS", "FLOWERS", "harborfresh.farm", "harbor fresh"];
/**
 * A signed token in a link (`<base64url payload>.<HMAC-SHA256 base64url>`, as `request-review-auth.ts` and the other
 * token modules sign them) is random letters: about one job link in 800 holds "joe" in some case by chance (main CI,
 * 2026-12-08, `emails: Joe` with no reply text in any email). A token is taken out before the search; the words around it,
 * web addresses included, are searched as before, and a name inside a token's base64 could not be read there anyway.
 */
const SIGNED_TOKEN = /[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
/**
 * The new-job email's unsubscribe link carries a sealed token with no dot (`createUnsubscribeToken`: AES-256-GCM, a random
 * IV, base64url, about 171 letters), so `SIGNED_TOKEN` leaves it: "joe" turns up in it about one run in 200 (main CI,
 * 2026-12-17, `emails: Joe`). Only that link's `token` value is taken out; the address in front of it is searched as before.
 */
const UNSUBSCRIBE_TOKEN = /(\/api\/growth\/email\/unsubscribe\?token=)[A-Za-z0-9_-]+/g;
const withoutSignedTokens = (text: string) => text.replace(SIGNED_TOKEN, "<token>").replace(UNSUBSCRIBE_TOKEN, "$1<token>");

test("nothing a company sees before Accept names the site, a person, an address, a phone or a web address", async ({ page, request, browser }) => {
  test.setTimeout(420_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  // A sentence with a street address, a phone number and a web address, from another site's browser: held, with its video
  // and its poster proven.
  const heldContext = await browser.newContext();
  await localOnly(heldContext, missing);
  const held = await startWithVideo(await heldContext.newPage(), `journey-held-${stamp}@example.invalid`, `Quillfeather Harbour ${stamp}, Dockside`,
    HELD_SENTENCE);
  expect((await tick(request, held.requestId)).finished).toBe(true);
  await publishCompanyClip(request, held.requestId);
  await openEmailedLink(heldContext, request, held.requestId);
  await expect.poll(async () => (await jobRecord(request, held.requestId)).access, { timeout: 30_000 })
    .toEqual({ listed: false, reason: "described_words_held" });
  await heldContext.close();
  const { requestId, site, jobUrl } = await listedJob(page, request, missing, stamp, { task: SENTENCE });
  const company = companyFor(stamp, "P", 7);
  await applyAndApprove(request, company);
  const saw: string[] = [];
  const { context, page: companyPage } = await companyBrowser(browser, company, missing, requestId, { saw });
  await autoSend(request);

  // The site's own page: exactly what companies read of its words, and how to change them.
  await page.goto(jobUrl);
  const read = page.getByRole("region", { name: "What companies read" });
  await expect(read).toBeVisible({ timeout: 30_000 });
  await expect(read).toContainText("We take names, addresses and contact details out of your words before companies read them.");
  await expect(read).toContainText("Pick up the sealed carton from the end of the conveyor and place it on the cart");
  const siteReads = await read.innerText();

  // The library and the job page.
  await companyPage.goto("/contact/robot-team");
  const row = companyPage.locator(`li#job-${requestId}`);
  await expect(row).toBeVisible({ timeout: 30_000 });
  const libraryText = await row.innerText();
  await row.getByRole("link", { name: "View job" }).click();
  const theJob = companyPage.getByRole("region", { name: "The job" });
  await expect(theJob).toBeVisible({ timeout: 30_000 });
  const companySentence = (await theJob.locator("blockquote").innerText()).trim();
  // The site's page showed the very words the company reads.
  expect(siteReads).toContain(companySentence);
  const jobText = await companyPage.locator("body").innerText();

  // The company asks; the site replies with identity in it; both read the reply as the company reads it.
  await respond(companyPage, requestId, { state: "Need more details", note: "How many cartons a minute, and who do we ask?" });
  await page.goto(jobUrl);
  const item = applicants(page).getByRole("listitem").filter({ has: page.getByRole("heading", { name: company.name, exact: true }) });
  await item.getByText("Reply", { exact: true }).click();
  await item.getByLabel("Your reply").fill(REPLY);
  await item.getByRole("button", { name: "Send reply" }).click();
  await expect(item.getByText(/Your reply/)).toBeVisible();
  await expect(item).toContainText(`This is your reply as ${company.name} reads it, with names and contact details taken out.`);
  const siteSawReply = await item.innerText();
  await companyPage.reload();
  const answerRegion = companyPage.getByRole("region", { name: "Answer from the site" });
  await expect(answerRegion).toBeVisible({ timeout: 30_000 });
  const replyText = await answerRegion.innerText();
  const companyReply = replyText.split("Answer from the site").pop()!.trim();
  expect(companyReply).toContain("counts about 12 a minute");
  expect(siteSawReply).toContain(companyReply);

  // Read before delivery: a sent row's details are cleared.
  const toCompany = await outboxTo(request, company.email.toLowerCase());
  await deliverOutbox(request);

  // Signed out: the gated page and the public list.
  const anon = await browser.newContext();
  await localOnly(anon, missing);
  const anonPage = await anon.newPage();
  await anonPage.goto(`/jobs/${requestId}`);
  await expect(anonPage.getByRole("heading", { level: 1, name: "Sign in to see this job" })).toBeVisible();
  const gateText = await anonPage.locator("body").innerText();
  const publicJobs = await (await anonPage.request.get(`${ORIGIN}/api/public/live-jobs`)).text();
  const jobsJson = await (await anonPage.request.get(`${ORIGIN}/jobs.json`)).text();
  await anonPage.goto("/jobs", { waitUntil: "networkidle" });
  const jobsPageText = await anonPage.locator("body").innerText();

  const surfaces: Record<string, string> = { library: libraryText, jobPage: jobText, reply: replyText, gate: gateText,
    publicJobs, jobsJson, jobsPage: jobsPageText, apiResponses: saw.join("\n"),
    emails: toCompany.map(rowItem => `${rowItem.kind}: ${rowItem.subject}\n${rowItem.body}`).join("\n---\n") };
  const secrets = [...SECRETS, site.email, site.address, "Quillfeather"];
  const leaks: string[] = [];
  for (const [where, text] of Object.entries(surfaces)) for (const secret of secrets)
    if (withoutSignedTokens(text).toLowerCase().includes(secret.toLowerCase())) leaks.push(`${where}: ${secret}`);
  // What the site reads of its own words leaks nothing either.
  for (const secret of SECRETS) if (`${siteReads}\n${companyReply}`.toLowerCase().includes(secret.toLowerCase())) leaks.push(`site's view: ${secret}`);
  await anon.close();
  await context.close();
  expect(missing).toEqual([]);
  expect(leaks).toEqual([]);
});

test("while the model pass over a site's words has not succeeded, companies read none of them and the site is told", async ({ page, request, browser }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const refuse = async (calls: number) => expect((await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=${calls}`)).ok()).toBe(true);
  await refuse(50);
  try {
    const { requestId, jobUrl } = await listedJob(page, request, missing, stamp, {
      task: "Pick up the sealed carton from the end of the conveyor and place it on the cart for Maria." });
    const company = companyFor(stamp, "Q", 8);
    await applyAndApprove(request, company);
    const { context, page: companyPage } = await companyBrowser(browser, company, missing, requestId);
    await autoSend(request);
    await page.goto(jobUrl);
    const read = page.getByRole("region", { name: "What companies read" });
    await expect(read).toContainText("Companies do not see these words yet.", { timeout: 30_000 });
    await companyPage.goto(`/jobs/${requestId}`);
    const theJob = companyPage.getByRole("region", { name: "The job" });
    await expect(theJob).toBeVisible({ timeout: 30_000 });
    // The rest of the job is there; the site's words are not.
    await expect(theJob).toContainText("The site's description can't be shown right now.");
    await expect(companyPage.locator("body")).not.toContainText("sealed carton from the end of the conveyor");
    await expect(companyPage.locator("body")).not.toContainText("Maria");
    await context.close();
  } finally {
    await refuse(0);
  }
  expect(missing).toEqual([]);
});
