/**
 * Lane C of the stress test of 2026-11-29 (the company side): helpers for posting described jobs (no video) as many
 * simulated sites, proving each poster by the link we emailed, posting a few jobs with a video, and making companies in
 * every state (approved with and without the Terms, applied and waiting, declined, Fullshift's internal test company).
 *
 * Synthetic data only: sites `site-c-<n>@example.test`, companies at `<word>-robotics.example.test`, client addresses
 * 10.3.x.y. Runs on the journey harness (`scripts/qa/answer-journey-local-app.ts`) through the slot runner.
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, FIRESTORE_EMULATOR, PROJECT, account, companyIdOf, csrf, decide, jobOf, jobRecord, localOnly, outbox,
  openEmailedLink, publishCompanyClip, signIn, startWithVideo, tick, type Company } from "../helpers/journey";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { pickSitePlace } from "../helpers/sitePlace";

/** Lane C's evidence folder; another lane re-running these drivers points QA_EVIDENCE_DIR at its own. */
export const EVIDENCE = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "qa-c");
export const SCREENS = path.join(EVIDENCE, "screens");
fs.mkdirSync(SCREENS, { recursive: true });
fs.mkdirSync(path.join(EVIDENCE, "outbox"), { recursive: true });

/** A run-unique stamp in letters (a company name with a run of digits reads as a phone number and is refused). */
export const runLetters = (stamp: string) => stamp.slice(-6).replace(/\d/g, digit => "abcdefghij"[Number(digit)]);

export type SiteJob = { n: number; email: string; task: string; place: string; requestId: string; token: string; jobUrl: string;
  context: BrowserContext; page: Page; ip: string; video: boolean };

/** A site's own browser, from its own client address. */
export async function siteContext(browser: Browser, ip: string, missing: string[], photon?: { city: string; state: string }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  if (photon) {
    // The place picked from a suggestion (photon, mocked in this browser only), so the job carries a city and a state.
    await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
      route => route.fulfill({ status: 503, json: { code: "not_configured" } }));
    await context.route(/^https:\/\/photon\.komoot\.io\//, route => route.fulfill({ json: { features: [{ properties: {
      name: photon.city, type: "city", state: photon.state, country: "United States", countrycode: "us" } }] } }));
  }
  return context;
}

/** The start form's three fields and "Post my job", then the quick taps (answer `taps` of them, then "Skip for now"). */
export async function postDescribed(browser: Browser, missing: string[], input: { n: number; stamp: string; task: string;
  place?: string; photon?: { city: string; state: string }; taps?: number; email?: string; success?: string }): Promise<SiteJob> {
  const ip = `10.3.${10 + Math.floor(input.n / 200)}.${(input.n % 200) + 20}`;
  const email = input.email ?? `site-c-${input.n}-${input.stamp}@example.test`;
  const context = await siteContext(browser, ip, missing, input.photon);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.task);
  const place = input.photon ? `${input.photon.city}, ${input.photon.state}, United States` : input.place ?? "Austin, TX";
  if (input.photon) {
    await page.locator("#start-location").fill(input.photon.city.slice(0, -1));
    await page.getByRole("option", { name: new RegExp(`^${input.photon.city}`) }).first().click();
    await expect(page.locator("#start-region")).toHaveCount(0);
  } else {
    await pickSitePlace(page, place);
  }
  await page.locator("#start-email").fill(email);
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  expect((await answered).status(), `post job ${input.n}`).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  // The taps step, or (nothing to ask) the posted state, once the page has read the job.
  await expect(page.locator(".dj-taps, .dj-posted").first()).toBeVisible({ timeout: 30_000 });
  for (let tap = 0; tap < (input.taps ?? 0); tap++) {
    const group = page.locator(".dj-chips");
    if (!await group.isVisible().catch(() => false)) break;
    const saved = page.waitForResponse(response => new URL(response.url()).pathname.startsWith("/api/job-facts/"));
    // The first real choice (never "Not sure"), so a company has an answer to read.
    await group.getByRole("button").first().click();
    expect((await saved).status()).toBe(200);
    await expect(page.locator(".dj-taps-count, .dj-posted").first()).toBeVisible();
    await page.waitForTimeout(200);
  }
  const skip = page.getByRole("button", { name: "Skip for now", exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await page.getByRole("button", { name: "See my job", exact: true }).click({ timeout: 30_000 });
  const { token, requestId } = jobOf(jobUrl);
  if (input.success) {
    // What counts as success, in the site's own words: asked after posting (first-yes design, 3, 6 and 11), saved here
    // through the route the job page uses.
    const confirmed = await page.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/confirm`,
      { headers: await csrf(page.request), data: { confirmedBy: "site", successCriteria: { successDefinition: input.success } } });
    expect(confirmed.status(), `success rule for job ${input.n}`).toBeLessThan(300);
  }
  return { n: input.n, email, task: input.task, place, requestId, token, jobUrl, context, page, ip, video: false };
}

/** The site opens the link we emailed it (`task_received`): its poster is proven and the job is listed. */
export async function proveByEmail(request: APIRequestContext, job: SiteJob, expectListed = true) {
  // The job link email is queued just after the post answers: wait for its row.
  await expect.poll(async () => (await outbox(request, job.requestId)).some(row => row.kind === "task_received"),
    { timeout: 30_000, message: `task_received for ${job.requestId}` }).toBe(true);
  const received = (await outbox(request, job.requestId)).find(row => row.kind === "task_received");
  const url = /https?:\/\/\S+\/capture-upload\/\S+/.exec(received!.body)?.[0];
  expect(url).toBeTruthy();
  await job.page.goto(new URL(new URL(url!).pathname, ORIGIN).href);
  if (expectListed) await expect.poll(async () => (await jobRecord(request, job.requestId)).access, { timeout: 30_000 })
    .toMatchObject({ listed: true });
  return url!;
}

/**
 * The site's third job of the day from one address gets no job link email (the per-recipient cap on first emails, 2 a
 * day): its poster proves it through "Your jobs" instead, the list we email its own address, and that list's "Open".
 */
export async function proveByYourJobs(request: APIRequestContext, job: SiteJob) {
  const asked = await job.page.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(job.token)}/your-jobs`,
    { headers: await csrf(job.page.request), data: {} });
  expect(asked.status(), await asked.text()).toBe(202);
  await expect.poll(async () => (await outbox(request, job.requestId)).some(row => row.kind === "your_jobs"), { timeout: 30_000 }).toBe(true);
  const row = (await outbox(request, job.requestId)).find(item => item.kind === "your_jobs")!;
  const listToken = /\/your-jobs\/([^\s/?#]+)/.exec(row.body)?.[1];
  expect(listToken, row.body).toBeTruthy();
  const opened = await job.page.request.post(`${ORIGIN}/api/your-jobs/${listToken}/open`,
    { headers: await csrf(job.page.request), data: { jobId: job.requestId } });
  expect(opened.status(), await opened.text()).toBe(200);
  await job.page.goto(new URL(new URL((await opened.json()).url).pathname, ORIGIN).href);
  await expect.poll(async () => (await jobRecord(request, job.requestId)).access, { timeout: 30_000 }).toMatchObject({ listed: true });
}

/** A job with a video, listed by the video rule once its poster is proven (scripted video model, the company clip stood in for). */
export async function postWithVideo(browser: Browser, request: APIRequestContext, missing: string[], input: { n: number; stamp: string;
  task: string; place?: string }): Promise<SiteJob> {
  const ip = `10.3.${10 + Math.floor(input.n / 200)}.${(input.n % 200) + 20}`;
  const email = `site-c-${input.n}-${input.stamp}@example.test`;
  const context = await siteContext(browser, ip, missing);
  const page = await context.newPage();
  const place = input.place ?? "Denver, CO";
  const started = await startWithVideo(page, email, place, input.task, ip);
  const jobUrl = new URL((await started.link.getAttribute("href"))!, ORIGIN).href;
  expect((await tick(request, started.requestId)).finished).toBe(true);
  await publishCompanyClip(request, started.requestId);
  // A job posted from its description is listed by its video only once its poster opens the emailed link (finding D-5).
  await openEmailedLink(context, request, started.requestId);
  await expect.poll(async () => (await jobRecord(request, started.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  return { n: input.n, email, task: input.task, place, requestId: started.requestId, token: started.token, jobUrl, context, page, ip, video: true };
}

/** A made-up deployment company at its own made-up domain, from its own client address. */
export function companyC(word: string, stamp: string, index: number): Company {
  const letters = runLetters(stamp);
  return { email: `ops-${letters}@${word}-robotics.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${letters}`,
    website: `https://${word}-robotics.example.test`, contact: `Riley ${word[0].toUpperCase()}${word.slice(1)}son`,
    password: "lane-c-company-pass", ip: `10.3.${200 + index}.${(Number(stamp.slice(-2)) % 200) + 1}` };
}

export type CompanyState = "approved" | "no_terms" | "applied" | "declined" | "internal_test" | "technology";

/** Apply (API), then decide as the state needs, then make the account. The Terms are accepted for "approved" only. */
export async function makeCompany(request: APIRequestContext, company: Company, state: CompanyState): Promise<string> {
  const headers = await csrf(request);
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...headers, "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website,
      ...(state === "technology" ? { partnerRole: "technology" } : {}) } });
  expect(applied.status(), await applied.text()).toBe(202);
  if (state === "approved" || state === "no_terms" || state === "internal_test" || state === "technology")
    await decide(request, company.email, "approved");
  if (state === "declined") await decide(request, company.email, "declined");
  const token = await account(request, company.email, company.password);
  if (state === "internal_test") {
    // The marker only the signed internal route writes (`internalTestCompany.ts`), written here as a fixture.
    const docPath = `robotTeamAccess/${companyIdOf(company.email)}`;
    const patched = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`
      + `?updateMask.fieldPaths=internal_test_company&updateMask.fieldPaths=partnerRole`, { headers: { Authorization: "Bearer owner" },
      data: { fields: { partnerRole: { stringValue: "deployment" },
        internal_test_company: { mapValue: { fields: { created_at_iso: { stringValue: new Date().toISOString() },
          created_by: { stringValue: "pipeline_sync_signature" } } } } } } });
    expect(patched.ok(), await patched.text()).toBe(true);
  }
  if (state === "approved") {
    const accepted = await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, { headers: { ...await csrf(request),
      Authorization: `Bearer ${token}`, "X-Forwarded-For": company.ip }, data: await acceptTermsBody(request) });
    expect(accepted.status(), await accepted.text()).toBe(200);
  }
  return signIn(request, company.email, company.password);
}

/** The body the Terms prompt sends (the versions it shows, `CompanyTermsPrompt`). */
async function acceptTermsBody(_request: APIRequestContext) {
  return { acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION };
}

/** A company's JSON call with its token, from its own address. */
export async function companyCall(request: APIRequestContext, token: string | null, company: Company | null, method: "GET" | "POST",
  pathname: string, body?: unknown) {
  const headers: Record<string, string> = { ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(company ? { "X-Forwarded-For": company.ip } : {}) };
  const response = method === "GET" ? await request.get(`${ORIGIN}${pathname}`, { headers })
    : await request.post(`${ORIGIN}${pathname}`, { headers: { ...headers, ...await csrf(request), "Content-Type": "application/json" },
      data: body ?? {} });
  const text = await response.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON (a PDF) */ }
  return { status: response.status(), json, text, bytes: method === "GET" ? await response.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0),
    headers: response.headers() };
}

/** Dump a job's outbox for lane G. */
export async function dumpOutbox(request: APIRequestContext, caseName: string, jobs: Array<{ requestId: string }>) {
  const out: Record<string, unknown> = {};
  for (const job of jobs) out[job.requestId] = await outbox(request, job.requestId);
  fs.writeFileSync(path.join(EVIDENCE, "outbox", `${caseName}.json`), JSON.stringify(out, null, 2));
  return out;
}

/** Append a line to the lane's run log (JSON lines). */
export function log(name: string, entry: unknown) {
  fs.appendFileSync(path.join(EVIDENCE, `${name}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...entry as object })}\n`);
}

/** Words that name a site: what the planted identity must never be seen as. */
export function leaksOf(text: string, secrets: readonly string[]) {
  const low = text.toLowerCase();
  return secrets.filter(secret => secret && low.includes(secret.toLowerCase()));
}
