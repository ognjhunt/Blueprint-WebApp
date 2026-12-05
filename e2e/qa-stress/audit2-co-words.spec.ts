/**
 * Friction audit round 2 of 2026-11-30, company side (auditor `co`), second walk: what a company reads of a site's words
 * that hold "there", "here" and a dash (the intake's placeholder name for a blank first name is "there", last name "—"),
 * the introduction and request emails as the company would get them (read before any delivery pass), and the sign-in page
 * path for a returning company. Measures; asserts nothing about the product.
 *
 * Run: /home/user/qa-tools/slot --emu -- 'npx playwright test --config playwright.qa-stress.config.ts --trace off --workers=1 \
 *   --output=/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/co/pw-out2 e2e/qa-stress/audit2-co-words.spec.ts'
 */
import { test } from "@playwright/test";
import { ORIGIN, outboxTo } from "../helpers/journey";
import { approvedCompany, companyAnswer, companyJob, companyPilotPress, offerFor, qaCompany, saveOffer, sitePress } from "./qa-e-helpers";
import { EVID, freshContext, log, mainText, postAdaptive, proveByEmail, saveRows, shoot, step } from "./audit2-co-lib";

test.setTimeout(900_000);
test.use({ actionTimeout: 20_000, navigationTimeout: 45_000 });
const stamp = String(Date.now());
const masked = (rows: Array<{ kind: string; subject: string; body: string }>) => rows.map(row => ({ kind: row.kind, subject: row.subject,
  body: row.body.replace(/(invitation|link|token)=[A-Za-z0-9._%-]+/g, "$1=<token>") }));

test("what a company reads, and its emails, round 2", async ({ browser, request }) => {
  await request.post(`${ORIGIN}/api/reliability/job-brief?on=1&delayMs=0`);
  try {
    const birch = qaCompany("birchfield", stamp);
    birch.ip = "10.22.251.31";
    await step("company: approved, offer published (palletizing)", async () => {
      await approvedCompany(request, birch);
      const saved = await saveOffer(request, birch, { kinds: ["palletizing"] });
      log("words", { case: "offer", status: saved.status });
    });
    const task = "Stack cartons onto pallets at the end of line 3. There is room for a cell next to the conveyor, and power is there too. "
      + "Cartons weigh 10 to 30 lb — most are 20 lb — and come about six a minute. Here the floor is sealed concrete.";
    let site: Awaited<ReturnType<typeof postAdaptive>> | null = null;
    await step("site: posts with there, here and dashes; proven", async () => {
      site = await postAdaptive(browser, { n: 31, stamp, task, city: "Dayton", st: "OH", answer: true });
      await proveByEmail(request, site);
    });
    await step("company: reads the job (API and page)", async () => {
      const job = await companyJob(request, birch, site!.requestId);
      log("words", { case: "company reads", typed: task, read: job.body?.sentence ?? null, headline: job.body?.headline ?? null });
      const context = await freshContext(browser, birch.ip);
      const page = await context.newPage();
      await page.goto(`/sign-in?next=${encodeURIComponent(`/jobs/${site!.requestId}`)}`);
      await page.locator("#email").fill(birch.email);
      await page.locator("#password").fill(birch.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(/\/jobs\//, { timeout: 30_000 });
      await page.getByRole("heading", { name: "Your response" }).waitFor({ timeout: 30_000 });
      log("words", { case: "page text", text: (await mainText(page)).slice(0, 1_500) });
      await shoot(page, "m01-job-words-there-dash");
      // What the site itself reads under "What companies read".
      await site!.page.goto(site!.jobUrl, { waitUntil: "load" });
      await site!.page.waitForTimeout(2_500);
      const siteText = await mainText(site!.page);
      const at = siteText.indexOf("Stack cartons");
      log("words", { case: "site's own page", around: at >= 0 ? siteText.slice(Math.max(0, at - 200), at + 600) : siteText.slice(0, 1_500) });
      await shoot(site!.page, "m02-site-what-companies-read");
      await context.close();
    });
    await step("emails: the request, then Confirm; the introduction email read before delivery", async () => {
      const offer = await offerFor(site as never, birch);
      const pressed = offer ? await sitePress(site as never, offer.offerRef) : null;
      log("words", { case: "site requests", pressed: pressed?.status ?? null });
      const confirmed = await companyPilotPress(request, birch, site!.requestId, "confirm");
      log("words", { case: "confirm", status: confirmed.status, body: confirmed.body });
      saveRows("birch-request-and-introduction", masked(await outboxTo(request, birch.email)));
    });
    await step("emails: an application the site accepts; the introduction email", async () => {
      const second = await postAdaptive(browser, { n: 32, stamp, task: "Stack bags of flour onto pallets by the dock door.", city: "Akron", st: "OH", answer: false });
      await proveByEmail(request, second);
      const answered = await companyAnswer(request, birch, second.requestId, "interested", "We can do this with one arm.");
      log("words", { case: "apply", status: answered.status, body: answered.body });
      await second.page.goto(second.jobUrl);
      // Birch's offer fits the job, so its application carries it and the card's one press is "Accept this offer" (F3,
      // `SiteAnswer.tsx`); the walk looked for Accept alone (stress test 2026-12-04, runs person-chromium and webkit2).
      const accept = second.page.getByRole("button", { name: /^Accept( this offer)?$/ }).first();
      await accept.waitFor({ timeout: 30_000 });
      await accept.click();
      await second.page.waitForTimeout(2_500);
      saveRows("birch-all-before-delivery", masked(await outboxTo(request, birch.email)));
    });
    await step("return: sign-in page, emailed link, Sign in with this link", async () => {
      const context = await freshContext(browser, birch.ip, { width: 390, height: 844 });
      const page = await context.newPage();
      await page.goto("/sign-in", { waitUntil: "load" });
      await page.locator("#email").fill(birch.email);
      // The sign-in page's one box for any address, "Your email" and "Email me a link" (S2-4, X2-5, owner-approved
      // 2026-11-30; `emailMeALink.ts`): an approved company's address gets its sign-in link from it.
      await page.getByRole("button", { name: /^(Email me a link|Email me a sign-in link)/ }).first().click();
      await page.waitForTimeout(1_500);
      await shoot(page, "m03-sign-in-link-asked");
      const row = (await outboxTo(request, birch.email)).filter(item => item.kind === "robot_team_sign_in_link").pop();
      const link = row?.body.split(/\s+/).find(part => /\/sign-in\?link=/.test(part)) ?? null;
      if (link) {
        await page.goto(link.replace(/^https?:\/\/[^/]+/, ORIGIN));
        await page.waitForTimeout(1_000);
        await shoot(page, "m04-sign-in-link-opened");
        const started = Date.now();
        await page.getByRole("button", { name: "Sign in with this link" }).click({ timeout: 30_000 });
        await page.waitForURL(url => !url.pathname.startsWith("/sign-in"), { timeout: 30_000 }).catch(() => undefined);
        await page.waitForTimeout(2_000);
        log("words", { case: "signed in by link", ms: Date.now() - started, landed: page.url().replace(ORIGIN, "") });
        await shoot(page, "m05-after-link-sign-in");
      }
      await context.close();
    });
  } finally {
    await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`);
    log("run", { case: "words spec done", evidence: EVID });
  }
});
