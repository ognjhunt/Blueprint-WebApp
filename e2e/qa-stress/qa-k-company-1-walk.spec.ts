/**
 * Lane D, pre-outreach test 2026-12-07: four AI-robot deployment companies walk Blueprint the way outreach brings them, on the
 * core-journey harness. Run it before each outreach batch (own port, one emulator session, the shared lock):
 *   flock /tmp/blueprint-audit-emulators.lock env ANSWER_JOURNEY_APP_PORT=4504 npx -y firebase-tools@13.35.1 emulators:exec \
 *     --only firestore,storage,auth --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-stress.config.ts e2e/qa-stress/qa-k-company-1-walk.spec.ts --trace off --output test-results/lane-d"
 * The walk records (QA_K_EVIDENCE: steps, notes, screens at 1280 and 390, every email); a step that fails is logged and the walk
 * goes on. Findings D-nn sit at the end as `test.fail()` cases that read what the walk recorded.
 */
import { test, expect, type Page } from "@playwright/test";
import { ORIGIN, companyIdOf, decide, firestoreDoc, outboxTo, csrf, autoSend, deliverOutbox, account, signIn } from "../helpers/journey";
import { EVID, go, proveByEmail, freshContext, kCompany, letters, log, mainText, missing, note, postJob, saveJson, shoot, step, timings, urlIn, type KCompany, type KSite } from "./qa-k-company-lib";
import { companyAnswer, companyJob, saveOffer, readOffer, siteOffers, sitePress, offerFor, type QaCompany } from "./qa-e-helpers";
import { SAMPLE_JOBS } from "../../client/src/lib/publicCopy";

test.describe.configure({ mode: "serial", timeout: 420_000 });
test.use({ viewport: { width: 1280, height: 900 } });

/** A walk's error is recorded as a failed step and the next walk goes on (a failed press is a finding, not a stop). */
const walk = (name: string, fn: (args: any) => Promise<unknown>) => test(name, async ({ browser, request }) => { await step(name, () => fn({ browser, request })); });
const stamp = String(Date.now());
const co = {
  humanoid: kCompany("humanoidrent", "humanoid rented by the month", stamp),
  wheeled: kCompany("wheelarm", "wheeled arm", stamp),
  fixed: kCompany("fixedpick", "fixed-arm picking", stamp),
  integrator: kCompany("integrator", "deploys others' robots", stamp),
  late: kCompany("latecomer", "approved, never opened the invitation", stamp),
};
const found: Record<string, { ok: boolean; detail: unknown }> = {};
const gap = (id: string, ok: boolean, detail: unknown) => { found[id] = { ok, detail }; log("gaps", { id, ok, detail }); };
const mails = async (request: Parameters<typeof outboxTo>[0], company: KCompany) => outboxTo(request, company.email);

async function apply(page: Page, company: KCompany) {
  const form = page.getByRole("form", { name: "Deployment company application" });
  await form.getByLabel("Your name").fill(company.contact);
  await form.getByLabel("Work email").fill(company.email);
  await form.getByLabel("Company", { exact: true }).fill(company.name);
  await form.getByLabel("Company website").fill(company.website);
  await form.getByRole("button", { name: /^Apply/ }).click();
  await expect(page.getByRole("heading", { name: "Your application is saved." })).toBeVisible({ timeout: 30_000 });
}

walk("1. Find jobs (/jobs) as outreach brings a company: the arrival link, the six sample jobs, at 1280 and 390", async ({ browser }) => {
  const context = await freshContext(browser, co.humanoid.ip);
  const page = await context.newPage();
  const started = Date.now();
  await go(page, "/jobs?ref=outreach-a&utm_source=email&utm_medium=outreach&utm_campaign=dec-batch");
  note("jobs first paint ms", Date.now() - started);
  await shoot(page, "01-jobs-arrival");
  const header = await page.evaluate(() => [...document.querySelectorAll("header a, nav a")].map(a => `${(a as HTMLElement).innerText.trim()} -> ${a.getAttribute("href")}`));
  note("jobs header links", header);
  note("jobs text", await mainText(page));
  const tabs = page.getByRole("tab");
  expect(await tabs.count()).toBe(SAMPLE_JOBS.length);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (let index = 0; index < SAMPLE_JOBS.length; index++) {
      await tabs.nth(index).click();
      const panel = page.locator("#sample-job-panel");
      const image = panel.locator("img").first();
      const read = await panel.evaluate(node => ({
        title: node.querySelector(".sample-job-name")?.textContent, links: [...node.querySelectorAll("a")].map(a => ({ href: a.getAttribute("href"), text: (a as HTMLElement).innerText.trim() })),
        playButton: Boolean(node.querySelector("button.sample-visual-play")), imgW: (node.querySelector("img") as HTMLImageElement | null)?.naturalWidth ?? null,
        imgBox: (() => { const box = node.querySelector(".sample-visual-frame")?.getBoundingClientRect(); return box ? [Math.round(box.width), Math.round(box.height)] : null; })(),
        facts: [...node.querySelectorAll("ul[aria-label='About the job'] li")].map(li => li.textContent) }));
      log("samples", { width, index, ...read, hasImage: await image.count() });
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (sideways) log("samples", { width, index, sideways: true });
      if (index === 0 || index === 5) await page.locator("#sample-job").screenshot({ path: `${EVID}/screens/01-sample-${index + 1}-${width}.png` });
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  // "Previous" and "Next", and the keyboard.
  await tabs.nth(0).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  // The play press: YouTube's player replaces the thumbnail only on a press (the harness blocks the host: the iframe is
  // looked for, its load is not).
  await page.locator("button.sample-visual-play").click();
  note("play press: iframe src", await page.locator("#sample-job-panel iframe").getAttribute("src"));
  // "Apply to see jobs" goes to the form.
  await page.getByRole("link", { name: /Apply to see jobs/ }).first().click();
  await step("apply link lands on the form", async () => { await page.waitForTimeout(800);
    note("apply link landed", await page.evaluate(() => ({ path: location.pathname, hash: location.hash, formThere: Boolean(document.querySelector("#partner-application")), formTop: Math.round(document.querySelector("#partner-application")?.getBoundingClientRect().top ?? -1), scrollY: Math.round(scrollY), vh: innerHeight }))); });
  note("storage after arrival", await page.evaluate(() => ({ session: { ...sessionStorage }, local: { ...localStorage } })));
  await context.close();
});

walk("2. the humanoid company applies from the outreach link: the receipt, its status page, the owner's notice", async ({ browser, request }) => {
  const c = co.humanoid;
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  await go(page, "/jobs?ref=outreach-a&utm_source=email&utm_medium=outreach&utm_campaign=dec-batch");
  const t0 = Date.now();
  await apply(page, c);
  note("apply to saved ms", Date.now() - t0);
  note("saved screen", await mainText(page));
  await shoot(page, "02-applied");
  c.recordId = companyIdOf(c.email);
  const record = await firestoreDoc(request, `robotTeamAccess/${c.recordId}`);
  note("humanoid record source", { status: record?.status, arrivalSource: record?.arrivalSource });
  gap("source-tag-kept", JSON.stringify(record?.arrivalSource ?? null).includes("outreach"), record?.arrivalSource);
  await expect.poll(async () => (await mails(request, c)).map(row => row.kind), { timeout: 20_000 }).toContain("robot_team_application_status");
  const receipt = (await mails(request, c)).find(row => row.kind === "robot_team_application_status")!;
  saveJson("humanoid-receipt", receipt);
  note("receipt", { subject: receipt.subject, body: receipt.body });
  const statusLink = urlIn(receipt.body, /\/partners\/application\//)!;
  await expect.poll(async () => (await firestoreDoc(request, `robotTeamAccess/${c.recordId}`))?.companyCheck, { timeout: 40_000 }).toBeTruthy();
  note("rule in the harness", (await firestoreDoc(request, `robotTeamAccess/${c.recordId}`))?.companyCheck);
  // The status page, opened fresh from the email.
  const fresh = await freshContext(browser, "10.44.200.9");
  const status = await fresh.newPage();
  await go(status, statusLink.replace("https://tryblueprint.io", ORIGIN));
  note("status page (waiting)", await mainText(status));
  await shoot(status, "02-status-waiting");
  await fresh.close();
  // The owner's notice: a row to the ops address, with the approve and decline links.
  const ops = await outboxTo(request, "ops@tryblueprint.io");
  note("owner rows", ops.map(row => ({ kind: row.kind, subject: row.subject, status: row.status })));
  const owner = ops.filter(row => row.kind === "ops_access_application");
  gap("owner-notified", owner.length >= 1, owner.map(row => row.subject));
  if (owner[0]) saveJson("owner-notice", owner[0]);
  await context.close();
});

walk("3. approved: the approval email, the invitation, the account, Terms, Find jobs with no job", async ({ browser, request }) => {
  const c = co.humanoid;
  await decide(request, c.email, "approved");
  const approval = (await mails(request, c)).find(row => row.kind === "robot_team_access_approved")!;
  expect(approval).toBeTruthy();
  saveJson("humanoid-approval", approval);
  note("approval email", { subject: approval.subject, body: approval.body });
  const invitation = urlIn(approval.body, /\/signup\/business\?invitation=/)!;
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  const t0 = Date.now();
  await go(page, invitation.replace("https://tryblueprint.io", ORIGIN));
  await shoot(page, "03-invitation");
  note("invitation page", await mainText(page));
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /^Create account/ }).click();
  await expect(page).toHaveURL(/\/contact\/robot-team/, { timeout: 30_000 });
  note("invitation to Find jobs ms", Date.now() - t0);
  await page.waitForTimeout(2000);
  note("find jobs, no job", await mainText(page));
  await shoot(page, "03-findjobs-empty");
  await context.storageState({ path: `${EVID}/humanoid-state.json` });
  await context.close();
});

// ---- the sites the harness posts: several kinds, the new detail fields filled, the taps answered ----
const sites: Record<string, KSite> = {};
const descriptionCuts: Array<{ key: string; width: number; shown: number; whole: number; cut: boolean }> = [];
const siteOfferNames: Record<string, string[]> = {};
let periodLinks = 0;
const JOBS: Array<{ key: string; task: string; details: string[]; city: string; st: string; answer: boolean }> = [
  { key: "totes", task: "Bring totes of linens from the loading dock to the third-floor supply room.", city: "Austin", st: "TX", answer: true,
    details: ["Totes up to 30 lb, 20 in a trip.", "From the dock to the supply room on three.", "Two doors and one elevator, busy halls at shift change.", "About 20 trips a day, 6am to 6pm."] },
  { key: "pallets", task: "Stack sealed cartons on pallets at the end of the line.", city: "Columbus", st: "OH", answer: true,
    details: ["Sealed cartons up to 30 lb, two sizes.", "From the end of the line to a pallet by the dock door.", "About 12 cases a minute, two shifts.", "Five layers high, labels facing out."] },
  { key: "packing", task: "Pack orders: a bottle, a jar and a slip go in each box.", city: "Dallas", st: "TX", answer: true,
    details: ["A bottle, a jar and a slip in one box.", "From shelf bins to the outbound conveyor.", "About 200 orders an hour, two shifts.", ""] },
  { key: "cleaning", task: "Mop and vacuum the lobby and two hallways every night.", city: "Phoenix", st: "AZ", answer: false,
    details: ["Floors and glass doors, light dust.", "A lobby and two hallways, sealed concrete.", "Every night after 10pm, about two hours.", "Chairs left out and cords on the floor."] },
  { key: "laundry", task: "Fold bath towels and hand towels from the laundry cart.", city: "Denver", st: "CO", answer: true,
    details: ["Bath towels and hand towels, dry.", "From the laundry cart to the folding table.", "About 300 pieces an hour, 8 hours a day.", "A three-way fold."] },
];

walk("4. the harness sites post five jobs of five kinds, with the detail fields and the taps (as a site would, at 390 for one)", async ({ browser, request }) => {
  let n = 0;
  for (const job of JOBS) {
    n += 1;
    const site = await step(`post ${job.key}`, () => postJob(browser, { n, stamp, task: job.task, details: job.details, city: job.city, st: job.st,
      answer: job.answer, viewport: job.key === "cleaning" ? { width: 390, height: 844 } : undefined }));
    if (!site) continue;
    sites[job.key] = site;
    note(`taps asked (${job.key})`, site.taps);
    await step(`prove ${job.key}`, () => proveByEmail(request, site));
  }
  await autoSend(request);
  note("jobs posted", Object.fromEntries(Object.entries(sites).map(([key, site]) => [key, site.requestId])));
  expect(Object.keys(sites).length).toBeGreaterThanOrEqual(4);
});

walk("5. the humanoid company signs in again (an emailed link, as a second visit would), and sees the jobs: Find jobs, a job's page", async ({ browser, request }) => {
  const c = co.humanoid;
  // The email a company gets for a new job, read before anything is delivered.
  const rows = await mails(request, c);
  note("humanoid emails so far", rows.map(row => ({ kind: row.kind, subject: row.subject })));
  saveJson("humanoid-all-1", rows);
  const newJob = rows.filter(row => row.kind === "robot_team_new_task");
  note("new-job emails (before Terms)", newJob.map(row => ({ subject: row.subject, body: row.body })));
  gap("new-job-email-before-terms", newJob.length > 0, { count: newJob.length });
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  const link = newJob[0] ? urlIn(newJob[0].body, /\/jobs\/[^?\s]+\?link=/) : null;
  if (link) {
    const t0 = Date.now();
    await go(page, link.replace("https://tryblueprint.io", ORIGIN));
    note("new-job link, first screen", await mainText(page));
    await shoot(page, "05-newjob-link");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("form", { name: "Your response" })).toBeVisible({ timeout: 30_000 });
    note("new-job link to job ms", Date.now() - t0);
  }
  await go(page, "/contact/robot-team");
  await page.waitForTimeout(1500);
  note("find jobs with five jobs", await mainText(page));
  await shoot(page, "05-findjobs-five");
  (globalThis as any).__humanoidContext = context;
});

walk("6. the humanoid company's job pages: everything needed to decide whether a visit is worth it, at 1280 and 390", async () => {
  const context = (globalThis as any).__humanoidContext;
  const page: Page = await context.newPage();
  for (const [key, site] of Object.entries(sites)) {
    await step(`job page ${key}`, async () => {
      const t0 = Date.now();
      const tOpen = Date.now();
      await page.goto(`/jobs/${site.requestId}`, { waitUntil: "domcontentloaded" });
      const terms = page.getByRole("button", { name: "I agree to the Terms and Privacy Policy" });
      if (await terms.isVisible().catch(() => false)) { await terms.click(); await page.waitForTimeout(1500); note("terms prompt", "shown on first job"); }
      await expect(page.getByRole("form", { name: "Your response" })).toBeVisible({ timeout: 30_000 });
      note(`job page ms to the form (${key})`, Date.now() - tOpen);
      const text = await mainText(page);
      note(`job page text (${key})`, text);
      await shoot(page, `06-job-${key}`);
      const headings = await page.evaluate(() => [...document.querySelectorAll("main h2, main h3, .company-job h2, .company-job h3")].map(h => (h as HTMLElement).innerText.trim()));
      note(`job page headings (${key})`, headings);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        const cut = await page.evaluate(() => { const el = document.querySelector(".company-job-description") as HTMLElement | null;
          return el ? { shown: el.clientHeight, whole: el.scrollHeight, cut: el.scrollHeight > el.clientHeight + 2 } : null; });
        note(`description cut (${key}, ${width})`, cut);
        if (cut) descriptionCuts.push({ key, width, ...cut });
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    });
  }
  await page.close();
});

walk("7. the wheeled-arm company arrives on the plain /jobs page, applies, is approved, never opens the email: the owner sends a new link; the status page is a way in too", async ({ browser, request }) => {
  const c = co.wheeled;
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  await go(page, "/jobs");
  note("plain /jobs with live jobs", await mainText(page));
  await shoot(page, "07-jobs-live");
  const liveLinks = await page.evaluate(() => [...document.querySelectorAll("a.live-job")].map(a => ({ href: a.getAttribute("href"), text: (a as HTMLElement).innerText.replace(/\s+/g, " ") })));
  note("live job rows on /jobs", liveLinks);
  await apply(page, c);
  c.recordId = companyIdOf(c.email);
  const record = await firestoreDoc(request, `robotTeamAccess/${c.recordId}`);
  note("wheeled record source (plain /jobs)", record?.arrivalSource ?? null);
  const receipt = (await mails(request, c)).find(row => row.kind === "robot_team_application_status");
  const statusLink = receipt ? urlIn(receipt.body, /\/partners\/application\//) : null;
  await decide(request, c.email, "approved");
  // Who is told what: the approval email, once.
  const approvals = (await mails(request, c)).filter(row => row.kind === "robot_team_access_approved");
  note("wheeled approval emails", approvals.map(row => row.subject));
  // The owner's list: "Approved, not in yet" and "Send a new link".
  const staffToken = await account(request, `lane-d-staff-${stamp}@example.invalid`, "lane-d-staff-pass", { admin: true });
  const sent = await request.post(`${ORIGIN}/api/admin/robot-team-access/${c.recordId}/new-link`,
    { headers: { ...await csrf(request), Authorization: `Bearer ${staffToken}` } });
  note("owner Send a new link", { status: sent.status(), body: await sent.json().catch(() => null) });
  const again = (await mails(request, c)).filter(row => row.kind === "robot_team_access_approved");
  note("wheeled approval emails after new link", again.map(row => ({ subject: row.subject, body: row.body })));
  gap("new-link-second-email", again.length === 2, { count: again.length });
  const [first, second] = again;
  const linkOf = (row?: { body: string }) => row ? urlIn(row.body, /\/signup\/business\?invitation=/) : null;
  // The status page of an approved company shows "Set up your account".
  if (statusLink) {
    const fresh = await freshContext(browser, "10.44.201.9");
    const status = await fresh.newPage();
    await go(status, statusLink.replace("https://tryblueprint.io", ORIGIN));
    note("status page (approved)", await mainText(status));
    await shoot(status, "07-status-approved");
    const setUp = status.getByRole("link", { name: "Set up your account" });
    gap("status-page-set-up-link", await setUp.isVisible().catch(() => false), null);
    await fresh.close();
  }
  // Open the newest invitation fresh, create the account.
  const invite = linkOf(second ?? first)!;
  const fresh = await freshContext(browser, c.ip);
  const signup = await fresh.newPage();
  await go(signup, invite.replace("https://tryblueprint.io", ORIGIN));
  await signup.getByRole("checkbox").check();
  await signup.getByRole("button", { name: /^Create account/ }).click();
  await expect(signup).toHaveURL(/\/contact\/robot-team/, { timeout: 30_000 });
  await signup.waitForTimeout(1500);
  note("wheeled find jobs after account", await mainText(signup));
  await shoot(signup, "07-wheeled-findjobs");
  (globalThis as any).__wheeledContext = fresh;
  await context.close();
});

walk("7b. an approved company that never opens the invitation asks for a sign-in link on /sign-in (the lapsed-link stuck case)", async ({ browser, request }) => {
  const c = co.late;
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  await go(page, "/jobs?ref=outreach-e");
  await apply(page, c);
  await decide(request, c.email, "approved");
  await go(page, "/sign-in");
  await page.locator("#email").fill(c.email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  note("late: sign-in answer", await page.getByRole("status").allInnerTexts());
  await expect.poll(async () => (await mails(request, c)).map(row => row.kind), { timeout: 20_000 }).toContain("robot_team_sign_in_link");
  const row = (await mails(request, c)).find(item => item.kind === "robot_team_sign_in_link")!;
  note("late: sign-in email", { subject: row.subject, body: row.body.replace(/[A-Za-z0-9_-]{60,}/g, "<tok>") });
  const link = urlIn(row.body, /\/sign-in\?link=/)!;
  const fresh = await freshContext(browser, c.ip);
  const next = await fresh.newPage();
  await go(next, link.replace("https://tryblueprint.io", ORIGIN));
  await next.getByRole("button", { name: "Sign in with this link" }).click();
  await next.waitForTimeout(4000);
  note("late: after the sign-in link", { url: next.url().replace(ORIGIN, ""), text: await mainText(next) });
  await shoot(next, "07b-late-after-link");
  await context.close(); await fresh.close();
});

walk("8. the fixed-arm company arrives on a live job's page signed out (a job link), applies there, is approved, and the approval email brings it back to that job", async ({ browser, request }) => {
  const c = co.fixed;
  const job = sites.pallets ?? Object.values(sites)[0];
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  await go(page, `/jobs/${job.requestId}?ref=outreach-c`);
  await page.waitForTimeout(1500);
  note("signed-out job page", await mainText(page));
  await shoot(page, "08-job-signed-out");
  const form = page.getByRole("form", { name: "Deployment company application" });
  if (await form.isVisible().catch(() => false)) {
    await apply(page, c);
    note("saved on a job's page", await mainText(page));
  } else {
    gap("job-page-has-apply-form", false, await mainText(page));
    await go(page, "/jobs");
    await apply(page, c);
  }
  c.recordId = companyIdOf(c.email);
  const record = await firestoreDoc(request, `robotTeamAccess/${c.recordId}`);
  note("fixed record", { source: record?.arrivalSource ?? null, returnToJob: record?.returnToJob ?? null });
  await decide(request, c.email, "approved");
  const approval = (await mails(request, c)).find(row => row.kind === "robot_team_access_approved")!;
  note("fixed approval email", { subject: approval.subject, body: approval.body });
  const invite = urlIn(approval.body, /\/signup\/business\?invitation=/)!;
  const fresh = await freshContext(browser, c.ip);
  const signup = await fresh.newPage();
  await go(signup, invite.replace("https://tryblueprint.io", ORIGIN));
  await signup.getByRole("checkbox").check();
  await signup.getByRole("button", { name: /^Create account/ }).click();
  await signup.waitForURL(/\/(jobs|contact\/robot-team)/, { timeout: 30_000 });
  note("fixed lands after account", signup.url().replace(ORIGIN, ""));
  gap("approval-returns-to-job", signup.url().includes(job.requestId), signup.url().replace(ORIGIN, ""));
  await shoot(signup, "08-fixed-after-account");
  (globalThis as any).__fixedContext = fresh;
  await context.close();
});

walk("9. the integrator is not approved: its status page, the note, applying again", async ({ browser, request }) => {
  const c = co.integrator;
  const context = await freshContext(browser, c.ip);
  const page = await context.newPage();
  await go(page, "/jobs?ref=outreach-d");
  await apply(page, c);
  c.recordId = companyIdOf(c.email);
  const staffToken = await account(request, `lane-d-staff2-${stamp}@example.invalid`, "lane-d-staff-pass", { admin: true });
  const declined = await request.post(`${ORIGIN}/api/admin/robot-team-access/${c.recordId}/decision`,
    { headers: { ...await csrf(request), Authorization: `Bearer ${staffToken}` }, data: { status: "declined", note: "We could not tell from your website that you deploy robots at customer sites." } });
  expect(declined.status()).toBe(200);
  const rows = await mails(request, c);
  note("integrator emails", rows.map(row => ({ kind: row.kind, subject: row.subject, body: row.body })));
  gap("decline-email-sent", rows.some(row => row.kind === "robot_team_access_declined"), rows.map(row => row.kind));
  const receipt = rows.find(row => row.kind === "robot_team_application_status")!;
  const statusLink = urlIn(receipt.body, /\/partners\/application\//)!;
  const status = await context.newPage();
  await go(status, statusLink.replace("https://tryblueprint.io", ORIGIN));
  note("status page (declined)", await mainText(status));
  await shoot(status, "09-status-declined");
  const again = status.getByRole("form", { name: "Deployment company application" });
  await again.getByRole("button", { name: /^Apply again/ }).click();
  await expect(status.getByRole("heading", { name: "Your application is saved." })).toBeVisible({ timeout: 30_000 });
  const after = await mails(request, c);
  note("integrator emails after applying again", after.map(row => row.kind));
  await context.close();
});

// ---- offers, answers, video asks, introductions, emails ----
import { PILOT_OFFER_JOB_TYPE_LABELS } from "../../client/src/lib/pilotOffers";
import { respond, PRICE_PATTERN, jobRecord, outbox } from "../helpers/journey";

const ctxOf = (key: "humanoid" | "wheeled" | "fixed"): any => (globalThis as any)[`__${key}Context`];
const priceHits: Array<{ where: string; hits: string[] }> = [];
const scanPrice = (where: string, text: string) => {
  const hits = [...text.matchAll(new RegExp(PRICE_PATTERN.source, "gi"))].map(match => text.slice(Math.max(0, match.index! - 40), match.index! + 60));
  if (hits.length) { priceHits.push({ where, hits: hits.slice(0, 6) }); log("price-words", { where, hits: hits.slice(0, 6) }); }
};

/** One offer through the company's own form: kinds, an optional robot card with its hourly rate, or a per-item amount. */
async function publishOffer(page: Page, index: number, o: { kinds: string[]; robot?: { name: string; hourly?: string; min?: string };
  perItem?: { low: string; high: string }; agree?: boolean; shot?: string }) {
  await go(page, index > 1 ? `/settings/deployment-offer?offer=${index}` : "/settings/deployment-offer");
  const form = page.locator("form.of-form");
  await expect(form).toBeVisible({ timeout: 30_000 });
  for (const kind of o.kinds) {
    const tile = form.locator("label.of-tile", { hasText: (PILOT_OFFER_JOB_TYPE_LABELS as Record<string, string>)[kind] }).first();
    if (!(await tile.locator("input").isChecked())) await tile.click();
  }
  if (o.agree) { const toggle = form.getByRole("switch"); if (!(await toggle.isChecked())) await toggle.click(); }
  if (o.robot) {
    await form.getByRole("button", { name: "Add a robot" }).click();
    const name = form.getByRole("combobox", { name: "Robot name" }).last();
    await name.fill(o.robot.name);
    const option = page.getByRole("option").first();
    if (await option.isVisible().catch(() => false)) await option.click();
    if (o.robot.hourly) await form.getByLabel("Hourly").last().fill(o.robot.hourly);
    if (o.robot.min) await form.getByLabel(/^Minimum booking/).last().fill(o.robot.min);
    await form.getByRole("button", { name: /Works on its own|On its own|Runs on its own/i }).first().click().catch(() => undefined);
  }
  if (o.perItem) {
    await form.locator("details.of-charge > summary").click();
    await form.getByLabel(/An amount per item/).check();
    await form.getByLabel("From, in US dollars").first().fill(o.perItem.low);
    await form.getByLabel("To, in US dollars").first().fill(o.perItem.high);
  }
  note(`offer form text (${index}, ${o.kinds.join("+")})`, await mainText(page));
  if (o.shot) await shoot(page, o.shot);
  await form.getByRole("button", { name: /^(Publish|Save changes)$/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /published|Saved|saved/i }).first()).toBeVisible({ timeout: 30_000 });
  note(`offer saved message (${index})`, await page.getByRole("status").allInnerTexts());
}

walk("10. the humanoid company publishes three offers (one per kind of job) with robot cards and the hourly rate, at 1280 and 390", async () => {
  const page: Page = await ctxOf("humanoid").newPage();
  await publishOffer(page, 1, { kinds: ["transport", "cleaning"], robot: { name: "Digit", hourly: "18", min: "30" }, agree: true, shot: "10-offer-1" });
  await publishOffer(page, 2, { kinds: ["laundry_folding", "packing_kitting"], robot: { name: "Figure 03", hourly: "22" }, shot: "10-offer-2" });
  await publishOffer(page, 3, { kinds: ["palletizing", "unloading"], perItem: { low: "0.05", high: "0.12" }, shot: "10-offer-3" });
  await go(page, "/settings/deployment-offer");
  note("offer list (nav)", await page.locator("nav.of-offers").innerText().catch(() => null));
  await shoot(page, "10-offer-list");
  await page.close();
});

walk("11. the other two companies publish: wheeled arm (per item) and fixed-arm picking (hourly robot, agrees to meet at once)", async () => {
  const wheeled: Page = await ctxOf("wheeled").newPage();
  await publishOffer(wheeled, 1, { kinds: ["packing_kitting", "sorting"], perItem: { low: "0.08", high: "0.20" }, shot: "11-wheeled-offer" });
  await wheeled.close();
  const fixed: Page = await ctxOf("fixed").newPage();
  await publishOffer(fixed, 1, { kinds: ["palletizing", "pick_and_place"], robot: { name: "UR10e", hourly: "14", min: "10" }, agree: true, shot: "11-fixed-offer" });
  await fixed.close();
});

walk("12. where a rate is shown, and to whom: the public company pages, a fitting site's offer card, the company's own job page", async ({ browser, request }) => {
  const anon = await freshContext(browser, "10.44.210.1");
  const page = await anon.newPage();
  await go(page, "/companies");
  const list = await mainText(page);
  note("public /companies", list);
  scanPrice("public /companies (signed out)", list);
  const slugs = await page.evaluate(() => [...document.querySelectorAll("a[href^='/companies/']")].map(a => a.getAttribute("href")));
  note("public company page links", slugs);
  for (const href of (slugs as string[]).slice(0, 3)) {
    await go(page, href);
    const text = await mainText(page);
    note(`public ${href}`, text);
    scanPrice(`public ${href} (signed out)`, text);
    await shoot(page, `12-public-${href.split("/").pop()}`);
  }
  await anon.close();
  // The site's own view of the offers that fit its job (the card's "Cost to you").
  for (const key of ["totes", "packing", "pallets"]) {
    const site = sites[key];
    if (!site) continue;
    const offers = await siteOffers(site as any);
    note(`site offers (${key})`, JSON.stringify(offers?.offers?.map(offer => ({ company: offer.company.name, terms: offer.offer?.terms, fleet: offer.offer?.terms?.fleet, introducesAtOnce: offer.introducesAtOnce }))));
    scanPrice(`site API offers (${key})`, JSON.stringify(offers));
    siteOfferNames[key] = (offers?.offers ?? []).map(offer => offer.company.name);
    await site.page.goto(site.jobUrl, { waitUntil: "domcontentloaded" }); await site.page.waitForTimeout(2500);
    const text = await mainText(site.page);
    note(`site page text (${key})`, text);
    scanPrice(`site page (${key})`, text);
    await shoot(site.page, `12-site-${key}`);
  }
});

walk("13. answering: Apply (with a rate range), Not a fit (with why), Need more details (a question); one at 390", async () => {
  const page: Page = await ctxOf("humanoid").newPage();
  const t0 = Date.now();
  if (sites.totes) {
    const r = await respond(page, sites.totes.requestId, { state: "Apply", note: "We run Digit on tote moves; the dock to the third floor fits.", charge: "Per hour of work", low: "16", high: "20", start: "Within a month" as any, visit: "The elevator door timing." });
    note("apply: status line", await r.status.innerText().catch(() => null));
    note("apply ms", Date.now() - t0);
    await shoot(page, "13-after-apply");
  }
  if (sites.cleaning) {
    const r = await respond(page, sites.cleaning.requestId, { state: "Not a fit", note: "We do not do floor cleaning; our robots are arms and humanoids." });
    note("not a fit: status line", await r.status.innerText().catch(() => null));
    await shoot(page, "13-after-notafit");
  }
  if (sites.pallets) {
    const r = await respond(page, sites.pallets.requestId, { state: "Need more details", note: "What is the heaviest carton, and is the pallet position fixed?" });
    note("need more: status line", await r.status.innerText().catch(() => null));
    await shoot(page, "13-after-needmore");
  }
  await page.close();
});

walk("14. ask for a video; a site asks for an offer and the company confirms (the second press is the introduction); a company sends its offer and a site accepts", async ({ request }) => {
  const humanoid: Page = await ctxOf("humanoid").newPage();
  const fixed: Page = await ctxOf("fixed").newPage();
  const wheeled: Page = await ctxOf("wheeled").newPage();
  // Ask for a video on a job with none (wheeled arm, packing).
  if (sites.packing) {
    await go(wheeled, `/jobs/${sites.packing.requestId}`);
    const terms = wheeled.getByRole("button", { name: "I agree to the Terms and Privacy Policy" });
    if (await terms.isVisible().catch(() => false)) await terms.click();
    const ask = wheeled.getByRole("button", { name: /^Ask for a video$/ });
    note("ask for a video visible", await ask.isVisible().catch(() => false));
    await shoot(wheeled, "14-wheeled-packing");
    if (await ask.isVisible().catch(() => false)) { await ask.click(); await wheeled.waitForTimeout(1500); note("after ask for video", await wheeled.getByRole("status").allInnerTexts()); }
    const site = sites.packing;
    await site.page.goto(site.jobUrl, { waitUntil: "domcontentloaded" }); await site.page.waitForTimeout(2500);
    note("site sees video ask", (await mainText(site.page)).match(/video[^.]{0,160}/gi));
    await shoot(site.page, "14-site-after-video-ask");
  }
  // Site first: totes site asks the humanoid company's offer; the company presses Confirm.
  if (sites.totes) {
    const offer = await offerFor(sites.totes as any, co.humanoid as unknown as QaCompany);
    note("totes: humanoid offer fits", Boolean(offer));
    if (offer) {
      const pressed = await sitePress(sites.totes as any, offer.offerRef);
      note("site asks (totes)", { status: pressed.status, body: pressed.body });
      const t0 = Date.now();
      await go(humanoid, `/jobs/${sites.totes.requestId}#your-response`);
      await shoot(humanoid, "14-humanoid-site-asked");
      const confirm = humanoid.getByRole("button", { name: /^Confirm$/ });
      note("Confirm visible after site asked", await confirm.isVisible().catch(() => false));
      if (await confirm.isVisible().catch(() => false)) { await confirm.click(); await humanoid.waitForTimeout(2000); note("after Confirm", await mainText(humanoid)); note("confirm ms", Date.now() - t0); await shoot(humanoid, "14-humanoid-confirmed"); }
    }
  }
  // Company first: fixed-arm company sends its offer on pallets; the site accepts.
  if (sites.pallets) {
    await go(fixed, `/jobs/${sites.pallets.requestId}`);
    const terms = fixed.getByRole("button", { name: "I agree to the Terms and Privacy Policy" });
    if (await terms.isVisible().catch(() => false)) await terms.click();
    await shoot(fixed, "14-fixed-pallets");
    const send = fixed.getByRole("button", { name: /^Send my offer$/ });
    note("Send my offer visible", await send.isVisible().catch(() => false));
    if (await send.isVisible().catch(() => false)) {
      await send.click(); await fixed.waitForTimeout(2000);
      note("after Send my offer", await mainText(fixed));
      const offer = await offerFor(sites.pallets as any, co.fixed as unknown as QaCompany);
      if (offer) { const accepted = await sitePress(sites.pallets as any, offer.offerRef); note("site accepts offer (pallets)", { status: accepted.status, body: accepted.body }); }
    }
  }
  for (const page of [humanoid, fixed, wheeled]) await page.close();
});

walk("15. every email each company got: words and links, each link opened fresh", async ({ browser, request }) => {
  const fresh = await freshContext(browser, "10.44.220.2");
  const page = await fresh.newPage();
  const jobRows: Array<{ job: string; kind: string; to: string; subject: string; body: string }> = [];
  for (const [key, site] of Object.entries(sites)) for (const row of await outbox(request, site.requestId))
    jobRows.push({ job: key, kind: row.kind, to: row.to, subject: row.subject, body: row.body });
  saveJson("job-rows", jobRows);
  note("job rows (kinds per job)", jobRows.map(row => `${row.job}: ${row.kind} -> ${row.to ? row.to.replace(/^[^@]+/, "*") : "(cleared)"} | ${row.subject}`));
  for (const row of jobRows.filter(r => /company|introduction|pilot|follow|outcome/.test(r.kind))) {
    scanPrice(`job email ${row.kind}`, `${row.subject}\n${row.body}`);
    note(`email words: ${row.job} ${row.kind}`, { subject: row.subject, body: row.body.replace(/[A-Za-z0-9_-]{40,}/g, "<token>") });
  }
  for (const c of Object.values(co)) {
    const rows = await mails(request, c);
    saveJson(`all-${c.key}`, rows);
    note(`emails (${c.key})`, rows.map(row => ({ kind: row.kind, status: row.status, subject: row.subject })));
    for (const row of rows) {
      if (!row.body) continue;
      scanPrice(`email ${row.kind} (${c.key})`, `${row.subject}\n${row.body}`);
      periodLinks += (row.body.match(/https?:\/\/\S+[A-Za-z0-9\/]\.(?=\s|$)/g) ?? []).length;
      const links = [...new Set(row.body.match(/https?:\/\/[^\s)>"]+/g) ?? [])];
      for (const link of links) {
        const local = link.replace("https://tryblueprint.io", ORIGIN);
        if (!local.startsWith(ORIGIN)) { log("links", { c: c.key, kind: row.kind, link: "external", host: new URL(link).host }); continue; }
        if (/\/sign-in\?link=|invitation=|\?link=|api\/job-outcomes/.test(local) && !/api\/job-outcomes/.test(local)) { log("links", { c: c.key, kind: row.kind, link: "one-use, not opened here (opened in the walks)" }); continue; }
        const response = await fresh.request.get(local).catch(() => null);
        let text = ""; if (response?.status() === 200 && /text\/html/.test(response.headers()["content-type"] ?? "")) { await go(page, local); text = (await mainText(page)).slice(0, 300); }
        log("links", { c: c.key, kind: row.kind, link: local.replace(/[A-Za-z0-9_-]{40,}/g, "<token>"), status: response?.status() ?? null, text });
      }
    }
  }
  await fresh.close();
});

walk("15b. a real delivery pass: what actually goes out, and to whom", async ({ request }) => {
  const sent = await deliverOutbox(request);
  note("delivered subjects", sent.map(mail => ({ to: mail.to.map(addr => addr.replace(/^[^@]+/, "*")), subject: mail.subject })));
});

walk("16. the rate audit: every place a price-like word was met", async () => {
  note("price words met", priceHits);
  saveJson("price-hits", priceHits);
  log("timings", timings);
});


// ---- findings (each documents a bug with test.fail(); it turns green when the bug is fixed) ----
test("D-01 (house rule) no company's rate or price is stated on a site's or a company's job page, offer card or email", async () => {
  test.fail(true, "D-01: rates per robot-hour and per item show as 'Cost to you' / 'Site pays' (labelled the company's figure, not a quote)");
  expect(priceHits.filter(hit => !/email/.test(hit.where))).toEqual([]);
});
test("D-02 a packing job's site is shown the offers that take packing and kitting", async () => {
  test.fail(true, "D-02: with no description kind from the brief, the packing job matched only the pick-and-place offer");
  expect(siteOfferNames.packing ?? []).toEqual(expect.arrayContaining([co.wheeled.name, co.humanoid.name]));
});
test("D-03 the company reads the site's four detail answers on the job page without pressing Show the whole description", async () => {
  test.fail(true, "D-03: the description is cut after about three paragraphs at 1280 and one at 390");
  expect(descriptionCuts.filter(cut => cut.cut)).toEqual([]);
});
test("D-04 no email ends a link with a full stop", async () => {
  test.fail(true, "D-04: the approval and decline emails end a sentence with the link");
  expect(periodLinks).toBe(0);
});
