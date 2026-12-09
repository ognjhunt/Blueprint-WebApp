/**
 * Helpers for jobs posted with no video, for the core journey's deployment-offer and introduction specs
 * (`e2e/site-journey-*.spec.ts`; first written for the stress test of 2026-11-29).
 *
 * A site posts from the start form's three fields in its own browser context (its own client address `10.5.x.y`), skips
 * or answers the quick taps on its job page, and proves its poster by opening the job link the outbox holds for it (the
 * link that went only to its email): the job is then listed and sent to the approved companies, as `describedJob.ts`
 * says. Companies apply, are approved by staff, accept the current Terms and publish their offer through the same routes
 * their pages use. Every outbox row of a job can be written to the evidence folder (`dumpOutbox`).
 *
 * Synthetic only: sites `site-e-<n>@example.test`, companies at made-up `<word>-robotics.example.test` domains.
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { ORIGIN, account, csrf, decide, jobOf, jobRecord, localOnly, outbox, signIn, type JobRecord, type OutboxRow } from "./journey";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { AUTO_INTRODUCE_CURRENT_VERSION, PILOT_OFFER_CURRENT_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { pickSitePlace } from "./sitePlace";

/** The evidence folder; a run that keeps its own evidence points QA_EVIDENCE_DIR at it. */
export const EVIDENCE = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "described-jobs");
export { COMPANY_RESPONSE_STATEMENT_VERSION };

/** One run's stamp in letters (digits in a company name read as a phone number). */
export const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);

export type QaCompany = { word: string; email: string; name: string; website: string; contact: string; password: string; ip: string;
  token?: string };
let companyCount = 0;
/** A made-up company at its own made-up domain, from its own client address. */
export function qaCompany(word: string, stamp: string): QaCompany {
  companyCount += 1;
  const domain = `${word}-robotics-${letters(stamp).slice(-5)}.example.test`;
  return { word, email: `ops@${domain}`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${letters(stamp).slice(-4)}`,
    website: `https://${domain}`, contact: `Rowan ${word[0].toUpperCase()}${word.slice(1)}well`, password: "qa-e-company-pass",
    ip: `10.5.250.${(companyCount % 200) + 20}` };
}

/** Apply (API), approve (staff), make the account, accept the current Terms (API). Sets `company.token`. */
export async function approvedCompany(request: APIRequestContext, company: QaCompany): Promise<string> {
  const headers = await csrf(request);
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...headers, "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website } });
  expect(applied.status(), await applied.text()).toBe(202);
  await decide(request, company.email, "approved");
  await account(request, company.email, company.password);
  company.token = await signIn(request, company.email, company.password);
  const accepted = await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, {
    headers: { ...await csrf(request), Authorization: `Bearer ${company.token}`, "X-Forwarded-For": company.ip },
    data: { acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
  expect(accepted.status(), await accepted.text()).toBe(200);
  return company.token;
}

export type OfferInput = {
  published?: boolean; kinds: string[]; maxKg?: number | null; maxSide?: string | null; minHours?: string | null;
  states?: string[] | "all_us"; weeks?: number; sitePays?: { kind: "nothing" } | { kind: "once" | "monthly"; low: number; high: number };
  siteProvides?: string[]; earliestStart?: string; afterPilot?: string; statementVersion?: string; autoIntroduce?: boolean;
  bookingUrl?: string | null; robots?: { kinds: string[]; models: string[] };
  pastWork?: Array<{ kind: string; robot: string; year: number; line: string; url?: string | null }>;
};
export function offerBody(input: OfferInput) {
  const statementVersion = input.statementVersion ?? PILOT_OFFER_CURRENT_STATEMENT_VERSION;
  return { published: input.published ?? true, kinds: input.kinds,
    limits: { maxKg: input.maxKg ?? null, maxSide: input.maxSide ?? null, minHours: input.minHours ?? null, states: input.states ?? "all_us" },
    terms: { weeks: input.weeks ?? 4, sitePays: input.sitePays ?? { kind: "nothing" }, siteProvides: input.siteProvides ?? ["floor_space", "power"],
      earliestStart: input.earliestStart ?? "within_month", afterPilot: input.afterPilot ?? "undecided" },
    statementVersion,
    ...(input.autoIntroduce !== undefined ? { autoIntroduce: input.autoIntroduce,
      ...(input.autoIntroduce ? { autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION } : {}) } : {}),
    ...(input.bookingUrl !== undefined ? { bookingUrl: input.bookingUrl } : {}),
    ...(input.robots ? { robots: input.robots } : {}), ...(input.pastWork ? { pastWork: input.pastWork } : {}) };
}

/** PUT the company's offer; returns the status and body. */
export async function saveOffer(request: APIRequestContext, company: QaCompany, input: OfferInput | Record<string, unknown>, raw = false) {
  const response = await request.put(`${ORIGIN}/api/site-worlds/pilot-offer`, {
    headers: { ...await csrf(request), Authorization: `Bearer ${company.token}`, "X-Forwarded-For": company.ip },
    data: raw ? input : offerBody(input as OfferInput) });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

export async function readOffer(request: APIRequestContext, company: QaCompany) {
  const response = await request.get(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { Authorization: `Bearer ${company.token}` } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

/** The company's page for one job. */
export async function companyJob(request: APIRequestContext, company: QaCompany, requestId: string) {
  const response = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(requestId)}`,
    { headers: { Authorization: `Bearer ${company.token}` } });
  const raw = await response.json().catch(() => null) as Record<string, any> | null;
  return { status: response.status(), body: (raw?.item ?? null) as Record<string, any> | null, text: await response.text().catch(() => "") };
}

/** Confirm (the site asked) or Send my offer, as the company's banner presses it. */
export async function companyPilotPress(request: APIRequestContext, company: QaCompany, requestId: string, decision: "confirm" | "offer") {
  const response = await request.post(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(requestId)}/pilot-request`, {
    headers: { ...await csrf(request), Authorization: `Bearer ${company.token}`, "X-Forwarded-For": company.ip },
    data: { decision, statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

/** An answer through the ordinary form route. */
export async function companyAnswer(request: APIRequestContext, company: QaCompany, requestId: string, state: string, inputs = "",
  details?: Record<string, unknown>) {
  const response = await request.post(`${ORIGIN}/api/site-worlds/tasks/${encodeURIComponent(requestId)}/interest`, {
    headers: { ...await csrf(request), Authorization: `Bearer ${company.token}`, "X-Forwarded-For": company.ip },
    data: { state, inputs, statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, ...(details ? { details } : {}) } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

export type Site = { n: number; email: string; place: string; task: string; ip: string; context: BrowserContext; page: Page;
  jobUrl: string; token: string; requestId: string; emailToken?: string };

/**
 * A site posts its job from its description in its own browser context, then leaves the quick taps with "Skip for now"
 * and "See my job" (or stays on them when `stayOnTaps`).
 */
export async function postDescribed(browser: Browser, missing: string[], input: { n: number; stamp: string; place: string; task: string;
  email?: string; stayOnTaps?: boolean; viewport?: { width: number; height: number } }): Promise<Site> {
  const ip = `10.5.${(Math.floor(input.n / 200) % 50) + 1 + (Number(input.stamp.slice(-2)) % 100)}.${(input.n % 200) + 20}`;
  const email = input.email ?? `site-e-${input.n}-${input.stamp}@example.test`;
  const context = await browser.newContext({ viewport: input.viewport ?? { width: 1440, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.locator("#start-footage")).toHaveCount(0);
  await page.locator("#start-task").fill(input.task);
  await page.locator("#start-location").fill(input.place);
  await page.locator("#start-email").fill(email);
  await pickSitePlace(page);
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/inbound-request$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const response = await answered;
  expect(response.status(), await response.text().catch(() => "")).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  if (!input.stayOnTaps) {
    await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: "See my job", exact: true }).click();
  }
  return { n: input.n, email, place: input.place, task: input.task, ip, context, page, jobUrl, ...jobOf(jobUrl) };
}

/** One quick-question answer, as a tap on the job page sends it. */
export async function tap(site: Site, key: string, code: string) {
  const response = await site.context.request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(site.token)}`, {
    headers: await csrf(site.context.request), data: { key, code } });
  expect(response.status(), `${key}=${code}: ${await response.text()}`).toBe(200);
}

/** The owner link the outbox holds for this job (the job link email), whose `via` is the email. */
export async function emailedOwnerToken(request: APIRequestContext, requestId: string): Promise<string> {
  const rows = await outbox(request, requestId);
  for (const row of rows) {
    const match = /\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(row.body ?? "");
    if (match && row.to && !row.kind.startsWith("robot_team")) return match[1];
  }
  throw new Error(`No emailed owner link for ${requestId}: ${rows.map(row => row.kind).join(", ")}`);
}

/** The site opens the link we emailed: its poster is proven and the job is listed and sent. */
export async function proveByEmail(request: APIRequestContext, site: Site): Promise<JobRecord> {
  site.emailToken = await emailedOwnerToken(request, site.requestId);
  const status = await site.context.request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.emailToken)}/status`);
  expect(status.status()).toBe(200);
  const record = await until(() => jobRecord(request, site.requestId), value => value.access.listed, 80);
  expect(record.access.listed, `listing of ${site.requestId}: ${record.access.reason}`).toBe(true);
  // The first proof sends the job at once (`sendJobToCompaniesIfListed`, not awaited by the read); the worker's sweep is
  // the same entry point, run here so the send has settled before the case goes on.
  const swept = await request.post(`${ORIGIN}/api/reliability/auto-send`);
  expect(swept.ok()).toBe(true);
  return jobRecord(request, site.requestId);
}

/** The site's job status, as its page reads it. */
export async function siteStatus(site: Site, token = site.token) {
  const response = await site.context.request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  expect(response.status()).toBe(200);
  return { body: await response.json() as Record<string, any>, text: await response.text() };
}

export type SiteOffer = { offerRef: string; company: { name: string; website: string | null }; offer: Record<string, any>; revision?: string;
  unknown: string[]; request?: Record<string, any>; introducesAtOnce?: true; weightPartly?: true; mark?: { digest: string } };
export async function siteOffers(site: Site): Promise<{ offers: SiteOffer[]; introductionStatementVersion: string; waitingForListing?: true } | null> {
  return (await siteStatus(site)).body.companyStatus?.pilotOffers ?? null;
}
export async function offerFor(site: Site, company: QaCompany): Promise<SiteOffer | undefined> {
  return (await siteOffers(site))?.offers.find(offer => offer.company.name === company.name);
}

/**
 * "Ask to meet" / "Accept this offer", as the card presses it: with the sentence's version and the revision of
 * the offer's terms the page shows (finding E-6). Without `revision`, the page as it reads now; a stale page passes the
 * revision it read.
 */
export async function sitePress(site: Site, offerRef: string, statementVersion?: string, revision?: string) {
  const shown = statementVersion && revision ? null : await siteOffers(site);
  const version = statementVersion ?? shown?.introductionStatementVersion;
  const offerRevision = revision ?? shown?.offers.find(offer => offer.offerRef === offerRef)?.revision;
  const response = await site.context.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/pilot-requests`, {
    headers: await csrf(site.context.request), data: { offerRef, statementVersion: version, ...(offerRevision ? { offerRevision } : {}) } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

/** Every outbox row of a job, written to the evidence folder. */
export async function dumpOutbox(request: APIRequestContext, name: string, requestIds: string[]) {
  const rows: Record<string, OutboxRow[]> = {};
  for (const id of requestIds) rows[id] = await outbox(request, id);
  await fs.mkdir(path.join(EVIDENCE, "outbox"), { recursive: true });
  await fs.writeFile(path.join(EVIDENCE, "outbox", `${name}.json`), JSON.stringify(rows, null, 2));
  return rows;
}

/** A JSON log line for the run's evidence. */
export async function log(name: string, value: unknown) {
  await fs.mkdir(path.join(EVIDENCE, "logs"), { recursive: true });
  await fs.appendFile(path.join(EVIDENCE, "logs", `${name}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...value as object })}\n`);
}

/** Retry a read until it holds (the outbox and the listing are written a moment after the press). */
export async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, tries = 40, waitMs = 250): Promise<T> {
  let value = await read();
  for (let attempt = 0; attempt < tries && !holds(value); attempt++) {
    await new Promise(resolve => setTimeout(resolve, waitMs));
    value = await read();
  }
  return value;
}

/**
 * A gap is recorded, not thrown: a failed test restarts the worker and loses the run's companies and jobs. Each file ends
 * with one test per known finding (`test.fail()`, naming it) that asserts the right behaviour from this record.
 */
export type Gap = { id: string; ok: boolean; detail: unknown };
export const gaps: Gap[] = [];
export async function gap(id: string, ok: boolean, detail: unknown) {
  gaps.push({ id, ok, detail });
  await log("gaps", { id, ok, detail });
}
export const gapHolds = (id: string) => gaps.filter(entry => entry.id === id);
