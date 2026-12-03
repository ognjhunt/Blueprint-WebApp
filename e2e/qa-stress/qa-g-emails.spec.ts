/**
 * Lane G of the stress test of 2026-11-29 ("email audit"): every email either side receives in the describe-first
 * workflow, driven on the journey harness and read from the outbox before it goes, then delivered with repeated passes.
 *
 * G-journey: one described job through every email it can make: the companies' application emails (approved, declined,
 * the owner's notice), the job link, the new-job email, the open-jobs email, the offer-fits notice, both answers, the
 * clarification, the request for an offer, the ask for a video, both introduction emails, the outcome questions, the
 * sign-in link, the deletion notice; every row checked (no "pilot", no price, no phone, own origin, nothing of the site
 * to a company before an introduction, no company named where the product names none), every link opened in a browser
 * before the job is withdrawn, every sweep and delivery run again.
 * G-video: the site opens "A company asked to see your job" and adds its video on the step it lands on; the asking
 * companies get "The site added a video" once, however often the sweep runs.
 * G-stale: each email queued, its reason taken away, then delivered: it must be skipped (cancelled), not sent.
 * G-once: double presses, two tabs and overlapping delivery passes send each email once.
 *
 * Runs through the slot runner with `--emu` (see BRIEF-COMMON.md). Synthetic data only.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, VIDEO, companyBrowser, csrf, decide, firestoreDoc, localOnly, outbox } from "../helpers/journey";
import { acceptTerms, answer, applyOnly, approvedCompany, audit, companyCall, companyG, deliverAll, dumpRows, EVIDENCE, findAll,
  harnessPost, introduce, linksOf, local, offerBody, outboxAll, postJob, proveFromEmail, publishOffer, requestOffer, save, siteStatus,
  uniqueMail, withdraw, type Mail, type Row, type Site } from "./qa-g-lib";

const stamp = String(Date.now());
const DAY = 86_400_000;

async function freshContext(browser: Browser, ip: string, missing: string[]): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  return context;
}
const one = (rows: Row[], kind: string, to?: string) => rows.filter(row => row.kind === kind && (!to || row.to.toLowerCase() === to.toLowerCase()));
const bodyText = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");
const shortPath = (url: string) => { const parsed = new URL(url); return parsed.pathname.replace(/\/capture-upload\/[^/?]+/, "/capture-upload/<token>")
  .replace(/\/your-jobs\/[^/?]+/, "/your-jobs/<token>") + (parsed.search ? parsed.search.replace(/=([^&]{24,})/g, "=<token>") : ""); };
const listedNow = async (request: Parameters<typeof outbox>[0], requestId: string) =>
  (await request.get(`${ORIGIN}/api/reliability/job?requestId=${requestId}`).then(response => response.json())).access.listed as boolean;

/** Unsubscribe as a person does: open the email's link, press the page's button. */
async function unsubscribeInBrowser(browser: Browser, url: string, ip: string, missing: string[]) {
  const context = await freshContext(browser, ip, missing);
  const page = await context.newPage();
  const shown = await page.goto(local(url));
  const before = await bodyText(page);
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  const after = await bodyText(page);
  await page.screenshot({ path: `${EVIDENCE}/screens/unsubscribe-done.png`, fullPage: true });
  await context.close();
  return { status: shown?.status() ?? null, before: before.slice(0, 200), after: after.slice(0, 200) };
}

test("G-journey: every email of one described job, both sides: true, once, a working link, nothing leaked", async ({ request, browser }) => {
  test.setTimeout(900_000);
  const missing: string[] = [];
  const log: Record<string, unknown> = { stamp };

  // Companies: A and B approved with the Terms and an offer that fits; C approved without the Terms yet; D declined; E waits.
  const A = await approvedCompany(request, companyG("alder", stamp, 1));
  const B = await approvedCompany(request, companyG("birch", stamp, 2));
  const C = await approvedCompany(request, companyG("cedar", stamp, 3), { terms: false });
  const D = companyG("dogwood", stamp, 4);
  await applyOnly(request, D);
  await decide(request, D.email, "declined");
  const E = companyG("elm", stamp, 5);
  await applyOnly(request, E);
  expect((await publishOffer(request, A)).status).toBe(200);
  expect((await publishOffer(request, B)).status).toBe(200);
  const companies = [A, B, C, D, E];

  // The site posts a job from its description with a street address as its place (never shared before an introduction).
  const site = await postJob(request, { email: `site-g-1-${stamp}@example.test`, place: "12 Testfield Road, Austin, TX" });
  expect((await outbox(request, site.requestId)).map(row => row.kind)).toEqual(["task_received"]);
  await proveFromEmail(request, site);
  await expect.poll(() => listedNow(request, site.requestId), { timeout: 30_000 }).toBe(true);
  // Three sweeps of the automatic send: the job is sent once and each company emailed once.
  for (let pass = 0; pass < 3; pass++) await harnessPost(request, "auto-send");
  // C accepts the Terms after the send (twice): one open-jobs email.
  await acceptTerms(request, C);
  await acceptTerms(request, C);

  // A applies (twice); B asks a question; the site answers it; the site asks for B's offer; A and B ask for a video.
  expect((await answer(request, A, site.requestId, "interested", "We move sealed cartons like these every day.")).status).toBe(200);
  expect((await answer(request, A, site.requestId, "interested", "We move sealed cartons like these every day.")).status).toBe(200);
  expect((await answer(request, B, site.requestId, "needs_something", "How heavy is the heaviest carton you move?")).status).toBe(200);
  const reply = await firestoreDoc(request, `inboundRequests/${site.requestId}/robotTeamInterest/${B.companyId}`);
  const aliases = (await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases as Record<string, string>;
  const answered = await request.post(`${ORIGIN}/api/site-task-brief/${site.emailedToken}/clarifications`, { headers: await csrf(request),
    data: { alias: aliases[B.companyId], questionId: reply?.questionId, answer: "About nine kilos at most, all sealed." } });
  log.clarification = { status: answered.status(), body: await answered.json().catch(() => null) };
  log.pilotRequest = await requestOffer(request, site.emailedToken!, B.name);
  log.videoAsk = { a: (await companyCall(request, A, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {})).status,
    b: (await companyCall(request, B, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {})).status };
  // The site's page before Accept: the offers that fit (read here, as the offer-fits email's link lands on it).
  const beforeIntro = await outboxAll(request);
  dumpRows("journey-1-before-introduction", beforeIntro);

  // The site presses Accept beside A (twice): the company's email first, then the site's "Meet" email.
  log.introduce = { first: await introduce(request, site.emailedToken!, aliases[A.companyId]),
    again: (await introduce(request, site.emailedToken!, aliases[A.companyId])).status };
  const withIntro = await outboxAll(request);
  dumpRows("journey-2-with-introduction", withIntro);

  // Every link a company was sent, opened before the job is withdrawn, signed out (as from an email).
  const links: Record<string, unknown> = {};
  const companyRows = () => [...new Map(withIntro.filter(row => row.body && companies.some(company => company.email.toLowerCase() === row.to.toLowerCase()))
    .map(row => [row.id, row])).values()];
  for (const row of companyRows()) {
    const company = companies.find(item => item.email.toLowerCase() === row.to.toLowerCase())!;
    let index = 0;
    for (const url of linksOf(row.body)) {
      index += 1;
      if (url.includes("/api/growth/email/unsubscribe") || url.endsWith("/privacy")) continue;
      const context = await freshContext(browser, company.ip, missing);
      const page = await context.newPage();
      const response = await page.goto(local(url));
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
      const label = `${row.kind}#${index}:${company.name.split(" ")[0]}`;
      links[label] = { link: shortPath(url), status: response?.status() ?? null, landed: shortPath(page.url()),
        heading: await page.locator("h1").first().innerText().catch(() => null) };
      await page.screenshot({ path: `${EVIDENCE}/screens/link-${row.kind}-${index}-${company.name.split(" ")[0].toLowerCase()}.png`, fullPage: true });
      await context.close();
    }
  }
  // Every link the site was sent so far, in the site's own browser.
  const siteContext = await freshContext(browser, site.ip, missing);
  const sitePage = await siteContext.newPage();
  for (const row of [...new Map(withIntro.filter(row => row.body && row.to.toLowerCase() === site.email.toLowerCase()).map(row => [row.id, row])).values()]) {
    const url = linksOf(row.body).find(link => link.includes("/capture-upload/"));
    if (!url) continue;
    await sitePage.goto(local(url));
    await sitePage.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    await sitePage.waitForTimeout(1_500);
    const text = await bodyText(sitePage);
    links[`${row.kind}:${row.id.split(":").pop()}`] = { link: shortPath(url), landed: shortPath(sitePage.url()),
      saw: { applicants: /Applicants/.test(text), requestThisDeployment: text.includes("Ask to meet"),
        agreeAndContinue: text.includes("Agree and continue"), addVideoCard: await sitePage.getByTestId("add-video-card").count() > 0,
        question: text.includes("How heavy is the heaviest carton") }, firstWords: text.slice(0, 160) };
    await sitePage.screenshot({ path: `${EVIDENCE}/screens/link-${row.kind}-site.png`, fullPage: true });
  }

  // Delivery, several passes; then the sweeps again and delivery again: nothing more goes.
  const sent1 = await deliverAll(request, 4);
  for (let pass = 0; pass < 2; pass++) { await harnessPost(request, "auto-send"); await harnessPost(request, "video-added-sweep"); }
  const sent2 = await deliverAll(request, 2);

  // The outcome questions 15 days on, swept three times, delivered, and one link opened (a GET records nothing).
  const at = Date.now() + 15 * DAY;
  for (let pass = 0; pass < 3; pass++) await harnessPost(request, `outcomes?atMs=${at}`);
  const withOutcomes = await outboxAll(request);
  dumpRows("journey-3-with-outcomes", withOutcomes);
  const outcomeRows = withOutcomes.filter(row => row.kind === "job_outcome_question" && row.requestId === site.requestId && row.body);
  for (const row of outcomeRows) {
    const url = linksOf(row.body)[0];
    const response = await request.get(local(url));
    links[`job_outcome_question:${row.id.split(":").slice(-2).join(":")}`] = { link: shortPath(url), status: response.status(),
      text: (await response.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160), subject: row.subject };
  }
  const sent3 = await deliverAll(request, 2);

  // A asks for a sign-in link twice in a row: one email.
  for (let pass = 0; pass < 2; pass++) await request.post(`${ORIGIN}/api/robot-team-access/sign-in-link`, {
    headers: { ...await csrf(request), "X-Forwarded-For": A.ip }, data: { email: A.email } });
  const withSignIn = await outboxAll(request);
  const sent4 = await deliverAll(request, 2);

  // The unsubscribe link of B's new-job email, pressed as a person does.
  const newJobB = withIntro.find(row => row.kind === "robot_team_new_task" && row.to.toLowerCase() === B.email.toLowerCase() && row.body);
  const unsubscribe = newJobB ? linksOf(newJobB.body).find(url => url.includes("/unsubscribe")) : undefined;
  if (unsubscribe) links.unsubscribe = { ...(await unsubscribeInBrowser(browser, unsubscribe, B.ip, missing)),
    suppression: await firestoreDoc(request, `email_suppressions/${encodeURIComponent(B.email.toLowerCase())}`) };

  // "Your jobs", asked twice (its route also starts a delivery pass of its own, so asked right after one); its link.
  await deliverAll(request, 1);
  for (let ask = 0; ask < 2; ask++) log[`yourJobs${ask}`] = (await request.post(`${ORIGIN}/api/site-task-brief/${site.emailedToken}/your-jobs`,
    { headers: { ...await csrf(request), "X-Forwarded-For": site.ip }, data: {} })).status();
  let yourJobs: Row | undefined;
  await expect.poll(async () => (yourJobs = (await outboxAll(request)).find(row => row.requestId === site.requestId && row.kind === "your_jobs"))
    ? "queued" : "not yet", { timeout: 20_000 }).toBe("queued").catch(() => undefined);
  if (yourJobs?.body) {
    await sitePage.goto(local(linksOf(yourJobs.body)[0]));
    await sitePage.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    await sitePage.waitForTimeout(1_500);
    links.your_jobs = { link: shortPath(linksOf(yourJobs.body)[0]), landed: shortPath(sitePage.url()), firstWords: (await bodyText(sitePage)).slice(0, 200),
      rows: (await outboxAll(request)).filter(row => row.requestId === site.requestId && row.kind === "your_jobs").length };
    await sitePage.screenshot({ path: `${EVIDENCE}/screens/link-your_jobs-site.png`, fullPage: true });
  }

  // The site withdraws: every company the job was sent to or that opened it is asked to delete its copy.
  log.withdraw = (await withdraw(request, site.emailedToken!)).status;
  const withWithdrawal = await outboxAll(request);
  dumpRows("journey-4-with-withdrawal", withWithdrawal);
  const sent5 = await deliverAll(request, 3);
  const after = await outboxAll(request);
  dumpRows("journey-5-after-delivery", after);

  // Last (its route starts a delivery pass of its own): a fresh link from an expired one, asked twice; its link.
  const { expiredOwnerToken } = await import("../helpers/journey");
  const fresh = await request.post(`${ORIGIN}/api/site-task-brief/${expiredOwnerToken(site.requestId)}/fresh-link`, { headers: { ...await csrf(request), "X-Forwarded-For": site.ip }, data: {} });
  await request.post(`${ORIGIN}/api/site-task-brief/${expiredOwnerToken(site.requestId)}/fresh-link`, { headers: { ...await csrf(request), "X-Forwarded-For": site.ip }, data: {} });
  log.siteAsks = { fresh: fresh.status() };
  const lastRows = (await outboxAll(request)).filter(row => row.requestId === site.requestId && ["your_jobs", "fresh_link"].includes(row.kind));
  // Only the fresh link here: "Your jobs" was opened above, before the withdrawal (a withdrawn job leaves that list).
  for (const row of lastRows.filter(item => item.body && item.kind === "fresh_link")) {
    const url = linksOf(row.body)[0];
    await sitePage.goto(local(url));
    await sitePage.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    await sitePage.waitForTimeout(1_500);
    links[row.kind] = { link: shortPath(url), landed: shortPath(sitePage.url()), firstWords: (await bodyText(sitePage)).slice(0, 200) };
    await sitePage.screenshot({ path: `${EVIDENCE}/screens/link-${row.kind}-site.png`, fullPage: true });
  }
  await siteContext.close();

  // ---- the checks
  const all = new Map<string, Row>();
  for (const row of [...beforeIntro, ...withIntro, ...withOutcomes, ...withSignIn, ...withWithdrawal, ...lastRows, ...(yourJobs ? [yourJobs] : [])])
    if (row.body) all.set(row.id, row);
  const rows = [...all.values()].filter(row => row.requestId === site.requestId || companies.some(company =>
    row.to.toLowerCase() === company.email.toLowerCase()) || row.kind === "ops_access_application");
  // A company may hold the site's details once introduced: its introduction email and its outcome questions carry them.
  const issues = audit(rows.filter(row => !(row.kind === "job_outcome_question" && row.id.includes(":company:"))), {
    // The job's own sentence is not among them: since 2026-12-02 (owner) the new-job email carries the words companies read,
    // after the name check (this sentence names nobody, so they are the site's words as typed).
    siteSecrets: { [site.requestId]: [site.email, "Testfield"] },
    companySecrets: companies.flatMap(company => [company.name, company.email, company.website.replace(/^https:\/\//, "")]),
    companyNamesForProvenSite: companies.map(company => company.name),
    companyEmails: companies.map(company => company.email), allowedHosts: companies.map(company => company.website) });
  const everySend = uniqueMail([sent1, sent2, sent3, sent4, sent5].flat());
  const sentRows = after.filter(row => row.status === "sent").length;
  log.kinds = [...new Set(rows.map(row => row.kind))].sort();
  log.rows = rows.length;
  log.issues = issues;
  log.sends = { payloads: everySend.length, sentRowsInOutbox: sentRows, passesAfterFirst: { sweepsAgain: sent2.length } };
  log.replyTo = everySend.map(mail => ({ subject: mail.subject, to: mail.to.map(to => to.replace(/^[^@]+/, "*")), replyTo: mail.replyTo?.replace(/^[^@]+/, "*") ?? null }));
  log.statusesAfter = after.filter(row => row.requestId === site.requestId).map(row => ({ id: row.id.replace(site.requestId, "<job>"), kind: row.kind,
    status: row.status, lastError: row.lastError, attempts: row.attempts }));
  log.links = links;
  log.missingRoutes = missing;
  save("journey.json", log);

  expect.soft(issues, JSON.stringify(issues, null, 2)).toEqual([]);
  expect.soft(everySend.length, "every payload belongs to one sent row").toBeLessThanOrEqual(sentRows);
  expect.soft(sent2, "sweeps and delivery again send nothing more").toEqual([]);
  expect.soft(one(rows, "task_received", site.email)).toHaveLength(1);
  expect.soft(one(rows, "robot_team_new_task", A.email).filter(row => row.id.startsWith("robot_team_new_task:"))).toHaveLength(1);
  expect.soft(one(rows, "robot_team_new_task", C.email).filter(row => row.id.startsWith("robot_team_open_jobs:"))).toHaveLength(1);
  expect.soft(one(rows, "site_offers_fit", site.email)).toHaveLength(1);
  expect.soft(one(rows, "site_video_asked", site.email)).toHaveLength(1);
  expect.soft(one(rows, "job_clarification", B.email)).toHaveLength(1);
  expect.soft(one(rows, "pilot_requested_company", B.email)).toHaveLength(1);
  expect.soft(one(rows, "introduction_made_company", A.email)).toHaveLength(1);
  expect.soft(one(rows, "introduction_made_site", site.email)).toHaveLength(1);
  expect.soft(one(rows, "robot_team_sign_in_link", A.email)).toHaveLength(1);
  expect.soft(one(rows, "job_withdrawn_company").length).toBeGreaterThanOrEqual(2);
  expect.soft(missing).toEqual([]);
});

test("G-video: the ask-for-a-video email's link opens the add-video step; the asking companies hear once that the video is in", async ({ request, browser }) => {
  test.setTimeout(600_000);
  const missing: string[] = [];
  const S = String(Number(stamp) + 3);
  const A = await approvedCompany(request, companyG("ash", S, 21));
  const B = await approvedCompany(request, companyG("beech", S, 22));
  const site = await postJob(request, { email: `site-g-video-${S}@example.test` });
  await proveFromEmail(request, site);
  await expect.poll(() => listedNow(request, site.requestId), { timeout: 30_000 }).toBe(true);
  await harnessPost(request, "auto-send");
  await deliverAll(request, 2);
  for (const company of [A, B, A]) expect((await companyCall(request, company, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {})).status).toBe(200);
  const asked = (await outbox(request, site.requestId)).filter(row => row.kind === "site_video_asked");
  const url = linksOf(asked[0]?.body ?? "")[0];
  const context = await freshContext(browser, site.ip, missing);
  const page = await context.newPage();
  await page.goto(local(url));
  await expect(page).toHaveURL(/[?&]step=video/);
  // The step it names: the recording agreement, then the upload.
  const agree = page.getByRole("button", { name: "Agree and continue", exact: true });
  await expect(agree).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${EVIDENCE}/screens/video-ask-link-step.png`, fullPage: true });
  await agree.click();
  const uploaded = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/self-capture\/uploads\/[^/]+(?:\/parts\/complete)?$/.test(new URL(response.url()).pathname), { timeout: 60_000 });
  await page.locator('input[type="file"]').first().setInputFiles(VIDEO);
  expect((await uploaded).status()).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const { tick, publishCompanyClip } = await import("../helpers/journey");
  await tick(request, site.requestId);
  await publishCompanyClip(request, site.requestId);
  for (let pass = 0; pass < 3; pass++) await harnessPost(request, "video-added-sweep");
  const rows = await outboxAll(request);
  const added = rows.filter(row => row.requestId === site.requestId && row.kind === "company_video_added");
  // Opened signed out, as from the email.
  const openings: Record<string, unknown> = {};
  for (const row of added) {
    const company = [A, B].find(item => item.email.toLowerCase() === row.to.toLowerCase())!;
    const other = await freshContext(browser, company.ip, missing);
    const companyPage = await other.newPage();
    await companyPage.goto(local(linksOf(row.body)[0]));
    await companyPage.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    // G-6: the company's one-use sign-in link for this job, as the new-job email carries.
    const link = new URL(linksOf(row.body)[0]);
    const token = link.searchParams.get("link");
    const payload = token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) : null;
    openings[company.name.split(" ")[0]] = { landed: shortPath(companyPage.url()), heading: await companyPage.locator("h1").first().innerText().catch(() => null),
      linkFor: payload ? { company: payload.sourceId === company.companyId, job: payload.job === site.requestId } : null };
    await companyPage.screenshot({ path: `${EVIDENCE}/screens/video-added-link-${company.name.split(" ")[0].toLowerCase()}.png`, fullPage: true });
    await other.close();
  }
  const sent = await deliverAll(request, 3);
  await harnessPost(request, "video-added-sweep");
  const again = await deliverAll(request, 2);
  dumpRows("video-added", rows.filter(row => row.requestId === site.requestId));
  // Lane D's D-4: the site's own "A company asked to see your job", still queued when its video is saved, is not sent.
  const askedAfter = (await outboxAll(request)).find(row => row.requestId === site.requestId && row.kind === "site_video_asked");
  save("video.json", { askedRows: asked.length, askedLink: shortPath(url), askedStatusAfterVideo: askedAfter?.status ?? null, addedRows: added.map(row => ({ to: row.to.replace(/^[^@]+/, "*"), subject: row.subject, body: row.body.replace(/\/jobs\/\S+/, "/jobs/<id>") })),
    openings, sent: sent.map(mail => mail.subject), again: again.map(mail => mail.subject), missing });
  await context.close();
  expect.soft(asked).toHaveLength(1);
  expect.soft(added.map(row => row.to.toLowerCase()).sort()).toEqual([A.email, B.email].map(email => email.toLowerCase()).sort());
  expect.soft(again).toEqual([]);
  expect.soft(askedAfter?.status, "D-4: the site's ask for a video is not sent once its video is saved").toBe("cancelled");
  // G-6: "The site added a video" opened signed out leads to sign-in for that job, with that company's own link.
  for (const opening of Object.values(openings)) expect.soft(opening).toMatchObject({ heading: "Sign in to see this job",
    linkFor: { company: true, job: true } });
});

/**
 * Each email queued, its reason then taken away, then delivered: it must be skipped. One job per case, so one case's
 * delivery pass cannot decide another's.
 */
test("G-stale: an email whose reason has gone is not delivered", async ({ request, browser }) => {
  test.setTimeout(900_000);
  const missing: string[] = [];
  const results: Record<string, unknown> = {};
  const S = String(Number(stamp) + 7);
  const listed = async (n: number) => {
    const site = await postJob(request, { email: `site-g-stale-${n}-${S}@example.test` });
    await proveFromEmail(request, site);
    await expect.poll(() => listedNow(request, site.requestId), { timeout: 30_000 }).toBe(true);
    return site;
  };
  // Every row due is delivered first (the job link, the new-job emails), so only the case's own row is left.
  const settle = async () => { await harnessPost(request, "auto-send"); await deliverAll(request, 2); };
  const statusOf = async (id: string) => (await outboxAll(request)).find(row => row.id === id) ?? null;
  const aliasesOf = async (site: Site) => (await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases as Record<string, string>;

  // 1. "A deployment company applied ... press Accept", then the company's approval is withdrawn.
  {
    const company = await approvedCompany(request, companyG("fir", S, 11));
    const site = await listed(1);
    await settle();
    expect((await answer(request, company, site.requestId, "interested", "We move sealed cartons every day.")).status).toBe(200);
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "company_answered")!;
    await decide(request, company.email, "declined");
    const page = await siteStatus(request, site.emailedToken!);
    const sent = await deliverAll(request, 2);
    const after = await statusOf(row.idempotencyKey);
    results.answeredThenApprovalWithdrawn = { queued: row.body.split("\n")[0], sitePageAfter: findAll(page.body, "alias").map(item => ({ alias: item.alias,
      canIntroduce: item.canIntroduce ?? null, notApprovedNow: item.notApprovedNow ?? null })),
      status: after?.status, lastError: after?.lastError, sentToSite: sent.filter(mail => mail.to.includes(site.email.toLowerCase())).map(mail => mail.subject) };
  }
  // 2. "A deployment company needs more details ... answer it on your job page", then the company's approval is withdrawn.
  {
    const company = await approvedCompany(request, companyG("hazel", S, 12));
    const site = await listed(2);
    await settle();
    expect((await answer(request, company, site.requestId, "needs_something", "How heavy is the heaviest carton?")).status).toBe(200);
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "company_answered")!;
    await decide(request, company.email, "declined");
    await deliverAll(request, 2);
    const after = await statusOf(row.idempotencyKey);
    results.questionThenApprovalWithdrawn = { status: after?.status, lastError: after?.lastError };
  }
  // 3. "The site answered your question", then the company's approval is withdrawn.
  {
    const company = await approvedCompany(request, companyG("juniper", S, 13));
    const site = await listed(3);
    await settle();
    expect((await answer(request, company, site.requestId, "needs_something", "How heavy is the heaviest carton?")).status).toBe(200);
    await deliverAll(request, 1);
    const reply = await firestoreDoc(request, `inboundRequests/${site.requestId}/robotTeamInterest/${company.companyId}`);
    const saved = await request.post(`${ORIGIN}/api/site-task-brief/${site.emailedToken}/clarifications`, { headers: await csrf(request),
      data: { alias: (await aliasesOf(site))[company.companyId], questionId: reply?.questionId, answer: "About nine kilos at most, all sealed." } });
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "job_clarification");
    await decide(request, company.email, "declined");
    await deliverAll(request, 2);
    const after = row ? await statusOf(row.idempotencyKey) : null;
    results.clarificationThenApprovalWithdrawn = { saved: saved.status(), queued: Boolean(row), status: after?.status, lastError: after?.lastError };
  }
  // 4. "A site asked for your deployment offer", then the site withdraws its job.
  {
    const company = await approvedCompany(request, companyG("larch", S, 14));
    expect((await publishOffer(request, company)).status).toBe(200);
    const site = await listed(4);
    await settle();
    const pressed = await requestOffer(request, site.emailedToken!, company.name);
    const row = (await outboxAll(request)).find(item => item.kind === "pilot_requested_company" && item.requestId === site.requestId);
    await withdraw(request, site.emailedToken!);
    await deliverAll(request, 2);
    const after = row ? await statusOf(row.id) : null;
    results.offerRequestThenWithdrawn = { pressed: pressed.status, queued: Boolean(row), status: after?.status, lastError: after?.lastError };
    await publishOffer(request, company, offerBody({ published: false }));
  }
  // 5. "A deployment offer fits your job", then the only fitting offer is paused. Every other published offer (other
  // tests' companies) is unpublished first as a fixture, so this company's is the only one.
  {
    const listing = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/pilotOffers?pageSize=300`,
      { headers: { Authorization: "Bearer owner" } });
    const others = ((await listing.json()).documents ?? []) as Array<{ name: string; fields: Record<string, any> }>;
    let unpublished = 0;
    for (const doc of others.filter(item => item.fields.published?.booleanValue === true)) {
      const patched = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/${doc.name}?updateMask.fieldPaths=published`,
        { headers: { Authorization: "Bearer owner" }, data: { fields: { published: { booleanValue: false } } } });
      if (patched.ok()) unpublished += 1;
    }
    const company = await approvedCompany(request, companyG("maple", S, 15));
    expect((await publishOffer(request, company)).status).toBe(200);
    const site = await listed(5);
    await harnessPost(request, "auto-send");
    // The notice is queued just after the job's send, which the proof starts in the background.
    let row: Row | undefined;
    await expect.poll(async () => (row = (await outboxAll(request)).find(item => item.kind === "site_offers_fit" && item.requestId === site.requestId))
      ? "queued" : "not yet", { timeout: 20_000 }).toBe("queued").catch(() => undefined);
    await publishOffer(request, company, offerBody({ published: false }));
    // Stress test 3 (2026-12-01): the row now waits two minutes before its first try (`SITE_OFFER_NOTICE_HOLD_MS`, X-4,
    // owner-approved 2026-11-30), so the page a site has open is seen first; its due time is brought to now, as the
    // hold ending would.
    const due = row ? await request.patch(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox/${encodeURIComponent(row.id)}?updateMask.fieldPaths=nextAttemptAtMs`,
      { headers: { Authorization: "Bearer owner" }, data: { fields: { nextAttemptAtMs: { integerValue: String(Date.now() - 1000) } } } }) : null;
    await deliverAll(request, 2);
    const after = row ? await statusOf(row.id) : null;
    results.offerFitsThenPaused = { otherOffersUnpublished: unpublished, queued: Boolean(row), holdEnded: due?.status() ?? null,
      status: after?.status, lastError: after?.lastError };
  }
  // 6. "New job on Blueprint", then the company unsubscribes with the email's own link (open, press Unsubscribe).
  {
    const company = await approvedCompany(request, companyG("oak", S, 16));
    const site = await listed(6);
    await harnessPost(request, "auto-send");
    const row = (await outboxAll(request)).find(item => item.kind === "robot_team_new_task" && item.requestId === site.requestId
      && item.to.toLowerCase() === company.email.toLowerCase());
    const unsubscribe = row ? linksOf(row.body).find(url => url.includes("/unsubscribe")) : undefined;
    const pressed = unsubscribe ? await unsubscribeInBrowser(browser, unsubscribe, company.ip, missing) : null;
    await deliverAll(request, 2);
    const after = row ? await statusOf(row.id) : null;
    results.newJobThenUnsubscribed = { queued: Boolean(row), unsubscribe: pressed, status: after?.status, lastError: after?.lastError };
  }
  // 7. "A company asked to see your job", then the site withdraws.
  {
    const company = await approvedCompany(request, companyG("pine", S, 17));
    const site = await listed(7);
    await settle();
    expect((await companyCall(request, company, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {})).status).toBe(200);
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "site_video_asked");
    await withdraw(request, site.emailedToken!);
    await deliverAll(request, 2);
    const after = row ? await statusOf(row.idempotencyKey) : null;
    results.videoAskThenWithdrawn = { queued: Boolean(row), status: after?.status, lastError: after?.lastError };
  }
  // 8. The job link email, then the site withdraws before it goes.
  {
    const site = await postJob(request, { email: `site-g-stale-8-${S}@example.test` });
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "task_received")!;
    await withdraw(request, site.token);
    await deliverAll(request, 2);
    const after = await statusOf(row.idempotencyKey);
    results.jobLinkThenWithdrawn = { status: after?.status, lastError: after?.lastError };
  }
  // 9. Accept pressed, then the company says "Not a fit" before its introduction email goes: both emails stop.
  {
    const company = await approvedCompany(request, companyG("rowan", S, 18));
    const site = await listed(9);
    await settle();
    expect((await answer(request, company, site.requestId, "interested", "We move sealed cartons every day.")).status).toBe(200);
    await deliverAll(request, 1);
    const pressed = await introduce(request, site.emailedToken!, (await aliasesOf(site))[company.companyId]);
    expect((await answer(request, company, site.requestId, "declined", "Not for us after all.")).status).toBe(200);
    await deliverAll(request, 3);
    const rows = (await outboxAll(request)).filter(item => item.requestId === site.requestId && item.kind.startsWith("introduction_made"));
    const job = await request.get(`${ORIGIN}/api/reliability/job?requestId=${site.requestId}`).then(response => response.json());
    results.introductionThenNotAFit = { pressed: pressed.status, rows: rows.map(item => ({ kind: item.kind, status: item.status, lastError: item.lastError })),
      introductions: job.introductions, billable: job.billable.map((event: Record<string, unknown>) => ({ status: event.status ?? null })) };
  }
  // 10. Outcome questions queued, then the site withdraws.
  {
    const company = await approvedCompany(request, companyG("spruce", S, 19));
    const site = await listed(10);
    await settle();
    expect((await answer(request, company, site.requestId, "interested", "We move sealed cartons every day.")).status).toBe(200);
    await deliverAll(request, 1);
    await introduce(request, site.emailedToken!, (await aliasesOf(site))[company.companyId]);
    await deliverAll(request, 3);
    await harnessPost(request, `outcomes?atMs=${Date.now() + 15 * DAY}`);
    const rows = (await outboxAll(request)).filter(item => item.requestId === site.requestId && item.kind === "job_outcome_question");
    await withdraw(request, site.emailedToken!);
    await deliverAll(request, 2);
    const after = await outboxAll(request);
    results.outcomeThenWithdrawn = { queued: rows.length, after: rows.map(item => after.find(row => row.id === item.id))
      .map(item => ({ side: item?.id.includes(":company:") ? "company" : "site", status: item?.status, lastError: item?.lastError })) };
  }
  results.missing = missing;
  save("stale.json", results);

  const statusOfCase = (value: unknown) => (value as { status?: string })?.status;
  expect.soft(statusOfCase(results.answeredThenApprovalWithdrawn), "G-1: an application's email after the company's approval is withdrawn").toBe("cancelled");
  expect.soft(statusOfCase(results.questionThenApprovalWithdrawn), "G-1: a question's email after the company's approval is withdrawn").toBe("cancelled");
  expect.soft(statusOfCase(results.clarificationThenApprovalWithdrawn)).toBe("cancelled");
  expect.soft(statusOfCase(results.offerRequestThenWithdrawn)).toBe("cancelled");
  expect.soft(statusOfCase(results.offerFitsThenPaused)).toBe("cancelled");
  expect.soft(statusOfCase(results.newJobThenUnsubscribed)).toBe("cancelled");
  expect.soft(statusOfCase(results.videoAskThenWithdrawn)).toBe("cancelled");
  expect.soft(statusOfCase(results.jobLinkThenWithdrawn)).toBe("cancelled");
  // G-11 (owner, 2026-11-30): after the site withdraws, the company's question already queued still goes; the site's does not.
  expect.soft((results.outcomeThenWithdrawn as { after?: Array<{ side: string; status?: string }> })?.after
    ?.map(item => `${item.side}:${item.status}`).sort()).toEqual(["company:sent", "site:cancelled"]);
  expect.soft(missing).toEqual([]);
});

test("G-once: double presses, two tabs and overlapping delivery passes send each email once", async ({ request }) => {
  test.setTimeout(600_000);
  const S = String(Number(stamp) + 11);
  const A = await approvedCompany(request, companyG("aspen", S, 31));
  const B = await approvedCompany(request, companyG("baobab", S, 32));
  // Two sites post the same job twice at once (a double click): the job link email per job, once.
  const site = await postJob(request, { email: `site-g-once-${S}@example.test` });
  await proveFromEmail(request, site);
  await expect.poll(() => listedNow(request, site.requestId), { timeout: 30_000 }).toBe(true);
  // The automatic send swept three times at once.
  await Promise.all([0, 1, 2].map(() => harnessPost(request, "auto-send")));
  // A presses Apply in two tabs at once; B asks for a video in two tabs at once; A asks too.
  const presses = await Promise.all([
    answer(request, A, site.requestId, "interested", "We move sealed cartons every day."),
    answer(request, A, site.requestId, "interested", "We move sealed cartons every day."),
    companyCall(request, B, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {}),
    companyCall(request, B, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {}),
    companyCall(request, A, "POST", `/api/site-worlds/jobs/${site.requestId}/video-ask`, {})]);
  // The site presses Accept in two tabs at once.
  const aliases = (await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases as Record<string, string>;
  const accepts = await Promise.all([0, 1].map(() => introduce(request, site.emailedToken!, aliases[A.companyId])));
  const rows = (await outboxAll(request)).filter(row => row.requestId === site.requestId);
  // Three delivery passes at once, then two more.
  const overlapping = await Promise.all([0, 1, 2].map(() => request.post(`${ORIGIN}/api/reliability/deliver-outbox`)
    .then(response => response.json()).then(body => (body.sent ?? []) as Mail[])));
  const later = await deliverAll(request, 2);
  // Each payload once (overlapping passes each report what was handed over while they ran).
  const everySend = uniqueMail([...overlapping.flat(), ...later]);
  const perRecipientSubject = new Map<string, number>();
  for (const mail of everySend) perRecipientSubject.set(`${mail.to.join(",")}|${mail.subject}`, (perRecipientSubject.get(`${mail.to.join(",")}|${mail.subject}`) ?? 0) + 1);
  const perKey = new Map<string, number>();
  for (const mail of everySend) if (mail.idempotencyKey) perKey.set(mail.idempotencyKey, (perKey.get(mail.idempotencyKey) ?? 0) + 1);
  const after = (await outboxAll(request)).filter(row => row.requestId === site.requestId);
  const counts = (kind: string) => rows.filter(row => row.kind === kind).length;
  const result = { presses: presses.map(press => press.status), accepts: accepts.map(accept => accept.status),
    rowsByKind: Object.fromEntries([...new Set(rows.map(row => row.kind))].map(kind => [kind, counts(kind)])),
    sends: everySend.length, sentRows: after.filter(row => row.status === "sent").length,
    duplicates: [...perRecipientSubject.entries()].filter(([, count]) => count > 1).map(([key, count]) => [key.replace(/^[^@|]+/, "*"), count]),
    providerKeysHandedOverTwice: [...perKey.values()].filter(count => count > 1).length, payloadsWithoutKey: everySend.filter(mail => !mail.idempotencyKey).length,
    statuses: after.map(row => ({ kind: row.kind, status: row.status, attempts: row.attempts })) };
  save("once.json", result);
  dumpRows("once", rows);
  expect.soft(result.duplicates).toEqual([]);
  expect.soft(result.providerKeysHandedOverTwice).toBe(0);
  expect.soft(counts("company_answered")).toBe(1);
  expect.soft(counts("site_video_asked")).toBe(1);
  expect.soft(counts("introduction_made_company")).toBe(1);
  expect.soft(counts("introduction_made_site")).toBe(1);
  expect.soft(after.every(row => row.attempts <= 1)).toBe(true);
});

/** A browser with no account signed in, as a company opening its email; the app's Firebase SDK on the emulators. */
async function signedOutContext(browser: Browser, ip: string, missing: string[]): Promise<BrowserContext> {
  const context = await freshContext(browser, ip, missing);
  await context.addInitScript(firestore => {
    Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } });
  }, FIRESTORE_EMULATOR);
  return context;
}
/** Whether an emailed one-use sign-in link was spent (its use marker, `companySignInLink.ts`). */
const linkSpent = async (request: Parameters<typeof outbox>[0], url: string) => {
  const token = new URL(url).searchParams.get("link")!;
  const jti = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).jti as string;
  return Boolean(await firestoreDoc(request, `companySignInLinkUses/${jti}`));
};
const linkPayload = (url: string) => {
  const token = new URL(url).searchParams.get("link");
  return token ? JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Record<string, unknown> : null;
};

/** A company asks a question on a fresh described job, and the site answers it: what both see, and the outbox rows. */
async function questionAnswered(request: Parameters<typeof outbox>[0], S: string, word: string, index: number,
  options: { redactorFails?: number } = {}) {
  const company = await approvedCompany(request, companyG(word, S, index));
  const site = await postJob(request, { email: `site-g-${word}-${S}@example.test` });
  await proveFromEmail(request, site);
  await expect.poll(() => listedNow(request, site.requestId), { timeout: 30_000 }).toBe(true);
  await harnessPost(request, "auto-send");
  await deliverAll(request, 2);
  expect((await answer(request, company, site.requestId, "needs_something", "How heavy is the heaviest carton?")).status).toBe(200);
  await deliverAll(request, 1);
  const reply = await firestoreDoc(request, `inboundRequests/${site.requestId}/robotTeamInterest/${company.companyId}`);
  const aliases = (await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases as Record<string, string>;
  if (options.redactorFails) expect((await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=${options.redactorFails}`)).ok()).toBe(true);
  const saved = await request.post(`${ORIGIN}/api/site-task-brief/${site.emailedToken}/clarifications`, { headers: await csrf(request),
    data: { alias: aliases[company.companyId], questionId: reply?.questionId, answer: "About nine kilos at most, all sealed." } });
  const rows = async () => (await outbox(request, site.requestId)).filter(item => item.kind === "job_clarification");
  const companyReads = async () => findAll((await companyCall(request, company, "GET", `/api/site-worlds/jobs/${site.requestId}`)).body,
    "clarification").map(item => item.clarification?.answer ?? null);
  return { company, site, aliases, questionId: String(reply?.questionId), saved: { status: saved.status(), body: await saved.json().catch(() => null) },
    rows, companyReads };
}

/**
 * G-8 (owner, 2026-11-30: fixed as recommended): "The site answered your question. Read it on the job page." is queued
 * only once the company can read the answer, from the point the name check over the site's reply succeeds; while it is
 * pending or failing (the provider does not answer) no email is queued or sent.
 */
test("G-8: the company is told the site answered only once it can read the answer", async ({ request }) => {
  test.setTimeout(400_000);
  const S = String(Number(stamp) + 13);
  let job: Awaited<ReturnType<typeof questionAnswered>>;
  const result: Record<string, unknown> = {};
  try {
    job = await questionAnswered(request, S, "willow", 20, { redactorFails: 50 });
    result.saved = job.saved;
    result.queuedWhileFailing = (await job.rows()).length;
    result.sentWhileFailing = (await deliverAll(request, 2)).filter(mail => mail.to.includes(job.company.email.toLowerCase())).map(mail => mail.subject);
    result.companyReadsWhileFailing = await job.companyReads();
    // The site's page is read meanwhile (a read starts the pass again once it is due): still nothing queued.
    await siteStatus(request, job.site.emailedToken!);
    result.queuedAfterSiteReadWhileFailing = (await job.rows()).length;
  } finally {
    await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=0`);
  }
  // The provider answers again. A failed pass is tried again a minute on, by the next read of either page.
  const started = Date.now();
  await expect.poll(async () => { await siteStatus(request, job.site.emailedToken!); return (await job.rows()).length; },
    { timeout: 180_000, intervals: [5_000] }).toBe(1);
  result.queuedAfterMs = Date.now() - started;
  result.companyReadsAfter = await job.companyReads();
  result.row = (await job.rows()).map(row => ({ status: row.status, subject: row.subject, firstLine: row.body.split("\n")[0] }));
  const sent = (await deliverAll(request, 2)).filter(mail => mail.to.includes(job.company.email.toLowerCase())).map(mail => mail.subject);
  // More reads of both pages and more passes queue and send nothing more.
  await siteStatus(request, job.site.emailedToken!);
  await job.companyReads();
  const again = (await deliverAll(request, 2)).filter(mail => mail.to.includes(job.company.email.toLowerCase())).map(mail => mail.subject);
  Object.assign(result, { sent, again, rowsAtEnd: (await job.rows()).map(row => row.status) });
  save("g8-clarification-after-name-check.json", result);
  expect(job.saved).toMatchObject({ status: 200, body: { answer: null, pending: true } });
  expect(result.queuedWhileFailing, "no email queued while the name check over the reply is failing").toBe(0);
  expect(result.sentWhileFailing).toEqual([]);
  expect(result.companyReadsWhileFailing).toContain(null);
  expect(result.queuedAfterSiteReadWhileFailing).toBe(0);
  expect(result.companyReadsAfter).toContain("About nine kilos at most, all sealed.");
  expect(sent).toEqual(["The site answered your question"]);
  expect(again).toEqual([]);
  expect(result.rowsAtEnd).toEqual(["sent"]);
});

/** G-8: a row queued before the name check over the reply succeeded (as the code before the fix queued it) never goes. */
test("G-8: a 'The site answered your question' row queued before the company can read the answer is not delivered", async ({ request }) => {
  test.setTimeout(300_000);
  const S = String(Number(stamp) + 15);
  try {
    const job = await questionAnswered(request, S, "rowan", 25, { redactorFails: 50 });
    const key = `job_clarification:${job.site.requestId}:${job.company.companyId}:${job.questionId}`;
    const now = new Date().toISOString();
    const str = (value: string) => ({ stringValue: value });
    const written = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox/${encodeURIComponent(key)}`,
      { headers: { Authorization: "Bearer owner" }, data: { fields: { idempotencyKey: str(key), requestId: str(job.site.requestId),
        kind: str("job_clarification"), to: str(job.company.email.toLowerCase()), subject: str("The site answered your question"),
        body: str(`Read it on the job page.\n\nOpen the job:\n${ORIGIN}/jobs/${job.site.requestId}`), replyTo: { nullValue: null },
        status: str("pending"), attempts: { integerValue: "0" }, createdAtIso: str(now), createdAt: { timestampValue: now },
        sentAtIso: { nullValue: null }, lastError: { nullValue: null } } } });
    expect(written.ok(), await written.text()).toBe(true);
    const sent = (await deliverAll(request, 2)).filter(mail => mail.to.includes(job.company.email.toLowerCase())).map(mail => mail.subject);
    const rows = (await job.rows()).map(row => row.status);
    const companyReads = await job.companyReads();
    save("g8-row-queued-before-name-check.json", { saved: job.saved, sent, rows, companyReads });
    expect(companyReads).toContain(null);
    expect(sent, "a row queued before the company can read the answer is not sent").toEqual([]);
    expect(rows).toEqual(["cancelled"]);
  } finally {
    await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=0`);
  }
});

/**
 * G-6 (owner, 2026-11-30: fixed as recommended): "The site answered your question" and "The site added a video" carry the
 * company's one-use sign-in link for that job (`jobEmailUrl`, as the new-job email), so a company opening its email
 * signed out is signed in on the way; the introduction email, which carries the site's details and may be forwarded,
 * links to sign-in with the job as its next step and no credential. ("The site added a video" is opened in G-video.)
 */
test("G-6: a company email's job link leads an approved company signed out to sign in, not to apply", async ({ request, browser }) => {
  test.setTimeout(400_000);
  const missing: string[] = [];
  const S = String(Number(stamp) + 17);
  const job = await questionAnswered(request, S, "yew", 23);
  const { company, site } = job;
  // Another company, approved but not yet under the current Terms: it may not see jobs.
  const other = await approvedCompany(request, companyG("hazel", S, 24), { terms: false });
  await expect.poll(async () => (await job.rows()).length, { timeout: 30_000 }).toBe(1);
  const clarificationLink = linksOf((await job.rows())[0].body)[0];
  const result: Record<string, unknown> = { clarificationLink: shortPath(clarificationLink), payload: { ...linkPayload(clarificationLink), email: "<company>" } };
  expect(new URL(clarificationLink).pathname).toBe(`/jobs/${site.requestId}`);
  expect(linkPayload(clarificationLink)).toMatchObject({ email: company.email.toLowerCase(), sourceId: company.companyId, job: site.requestId });

  // Another company, signed in as itself, opens it: it is not signed in as the company the link was made for, sees no
  // job, and the link stays unspent.
  const { context: otherContext, page: otherPage } = await companyBrowser(browser, other, missing, site.requestId, { acceptTerms: false });
  await otherPage.goto(local(clarificationLink));
  await otherPage.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  await otherPage.waitForTimeout(2_000);
  result.otherCompany = { landed: shortPath(otherPage.url()),
    heading: await otherPage.locator("h1").first().innerText({ timeout: 2_000 }).catch(() => null),
    termsPrompt: await otherPage.getByRole("button", { name: "I agree to the Terms and Privacy Policy" }).count(),
    responseForm: await otherPage.getByRole("form", { name: "Your response" }).count(), linkSpent: await linkSpent(request, clarificationLink) };
  await otherPage.screenshot({ path: `${EVIDENCE}/screens/g6-clarification-link-other-company.png`, fullPage: true });
  await otherContext.close();

  // The company itself opens it signed out: one press signs it in and opens the job with the site's answer.
  const context = await signedOutContext(browser, company.ip, missing);
  const page = await context.newPage();
  await page.goto(local(clarificationLink));
  await expect(page.getByRole("heading", { name: "Sign in to see this job" })).toBeVisible({ timeout: 30_000 });
  result.clarificationHeading = await page.locator("h1").first().innerText();
  await page.screenshot({ path: `${EVIDENCE}/screens/g6-clarification-link.png`, fullPage: true });
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("form", { name: "Your response" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("About nine kilos at most, all sealed.").first()).toBeVisible({ timeout: 30_000 });
  result.afterSignIn = { landed: shortPath(page.url()), linkSpent: await linkSpent(request, clarificationLink) };
  await page.screenshot({ path: `${EVIDENCE}/screens/g6-clarification-signed-in.png`, fullPage: true });
  await context.close();

  // The company applies, the site accepts: the introduction email carries the company's one-use sign-in link for the job,
  // as its other job emails do (X-9, owner-approved 2026-11-30); one press signs it in and opens the job.
  expect((await answer(request, company, site.requestId, "interested", "We move sealed cartons like these every day.")).status).toBe(200);
  expect((await introduce(request, site.emailedToken!, job.aliases[company.companyId])).status).toBe(200);
  const intro = (await outbox(request, site.requestId)).find(row => row.kind === "introduction_made_company");
  expect(intro).toBeTruthy();
  const introLink = linksOf(intro!.body).find(url => new URL(url).origin === new URL(ORIGIN).origin)!;
  result.introductionLink = shortPath(introLink);
  expect(new URL(introLink).pathname).toBe(`/jobs/${site.requestId}`);
  expect(linkPayload(introLink)).toMatchObject({ email: company.email.toLowerCase(), sourceId: company.companyId, job: site.requestId });
  const introContext = await signedOutContext(browser, company.ip, missing);
  const introPage = await introContext.newPage();
  await introPage.goto(local(introLink));
  await expect(introPage.getByRole("heading", { name: "Sign in to see this job" })).toBeVisible({ timeout: 30_000 });
  await introPage.screenshot({ path: `${EVIDENCE}/screens/g6-introduction-link.png`, fullPage: true });
  await introPage.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(introPage.getByRole("region", { name: "The job" })).toBeVisible({ timeout: 30_000 });
  await expect(introPage).toHaveURL(new RegExp(`/jobs/${site.requestId}$`), { timeout: 30_000 });
  result.introductionLanded = shortPath(introPage.url());
  await introContext.close();
  save("g6-company-email-links.json", { ...result, missing });
  expect(result.otherCompany).toMatchObject({ responseForm: 0, linkSpent: false });
  expect(result.afterSignIn).toMatchObject({ landed: `/jobs/${site.requestId}`, linkSpent: true });
});
