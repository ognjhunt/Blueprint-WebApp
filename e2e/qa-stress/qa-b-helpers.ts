/**
 * Lane B of the stress test of 2026-11-29 ("listing and lifecycle"): shared helpers for `e2e/qa-stress/qa-b-*.spec.ts`.
 * They drive the core journey's harness (`scripts/qa/answer-journey-local-app.ts`): real handlers on the Firebase
 * emulators, scripted model passes, an outbox that never reaches a mail provider. Synthetic data only: sites are
 * `site-b-…@example.test`, companies are `ops@<word>-robotics.example.test`, every client address is `10.2.x.y`.
 */
import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, AUTH_EMULATOR, PROJECT, FIRESTORE_EMULATOR, account, signIn, csrf, decide, companyIdOf, outbox, jobRecord,
  localOnly, type Company, type OutboxRow } from "../helpers/journey";
import { TERMS_VERSION, PRIVACY_VERSION } from "../../client/src/lib/legalAcceptance";
import { TASK_CONFIRMATION_VERSION } from "../../client/src/lib/taskConfirmationStatement";
import { pickSitePlace } from "../helpers/sitePlace";

/** Lane B's evidence folder; another lane re-running these drivers points QA_EVIDENCE_DIR at its own. */
export const EVIDENCE = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/qa-2026-11-29/b";
export const V7 = "2026-11-29.v7";
export const V5 = "2026-11-12.v5";
export const V3 = "2026-11-11.v3";
/** The harness's own fixture secret (scripts/qa/reliability-local-app.mjs): the poster key is an HMAC under it. */
const HARNESS_SECRET = "owned-local-reliability-fixture-secret-never-production";
export const RUN = Date.now().toString(36);
let sequence = 0;
/** A synthetic site address, unique in this run. */
export const siteEmail = (tag: string) => `site-b-${tag}-${RUN}${++sequence}@example.test`;
/** A synthetic client address in lane B's range. */
export const laneIp = (group: number, index: number) => `10.2.${group}.${index}`;

for (const dir of ["outbox", "screens", "logs"]) fs.mkdirSync(path.join(EVIDENCE, dir), { recursive: true });

/** One line per posted job, for the coverage count. */
export function noteJob(caseName: string, requestId: string, how: string) {
  fs.appendFileSync(path.join(EVIDENCE, "logs", "jobs-posted.tsv"), `${new Date().toISOString()}\t${RUN}\t${caseName}\t${requestId}\t${how}\n`);
}
export function note(caseName: string, line: string) {
  fs.appendFileSync(path.join(EVIDENCE, "logs", `${caseName}.log`), `${new Date().toISOString()} ${line}\n`);
}

/** The poster key the server writes for an address (`sitePoster.posterEmailKey`), under the harness's fixture secret. */
export const posterKeyOf = (email: string) =>
  `e1-${createHmac("sha256", HARNESS_SECRET).update(`blueprint-poster-email.v1\n${email.trim().toLowerCase()}`).digest("hex")}`;

export function tokenPayload(token: string): Record<string, any> {
  return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
}
export const tokenOfUrl = (url: string) => new URL(url, ORIGIN).pathname.split("/").pop()!;

export type Posted = { status: number; body: any; requestId: string; token: string | null; retryToken: string; payload: Record<string, unknown> };

/** The start form's own body for a job posted from its description (`SiteCaptureStart.tsx`). */
export function describedBody(input: { email: string; place?: string; task: string; region?: "us" | "non_us"; version?: string;
  requestId?: string; retryToken?: string }) {
  const place = input.place ?? "Columbus, Ohio";
  return {
    requestId: input.requestId ?? `capture-qa-b-${RUN}-${++sequence}`, retryToken: input.retryToken ?? `rt${RUN}${"x".repeat(40)}${++sequence}`,
    firstName: "", lastName: "", email: input.email.toLowerCase(), roleTitle: "Site operator", buyerType: "site_operator",
    accountSignup: false, acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, requestedLanes: [],
    siteName: place, siteLocation: place, taskStatement: input.task, taskDescription: input.task,
    taskConfirmation: { granted: true, statementVersion: TASK_CONFIRMATION_VERSION }, siteTaskGates: {}, siteTaskSpec: {},
    captureMode: "self_capture", captureRegion: input.region ?? "us", hasExistingFootage: false, descriptionOnly: true,
    descriptionAuthority: { granted: true, statementVersion: input.version ?? V7 }, consentAttestation: null,
    context: { sourcePageUrl: `${ORIGIN}/contact/site-operator` },
  };
}

/** Post a job from its description through the public intake, as the start form does, from one client address. */
export async function postDescribed(request: APIRequestContext, input: Parameters<typeof describedBody>[0] & { ip: string },
  caseName?: string): Promise<Posted> {
  const payload = describedBody(input);
  const response = await request.post(`${ORIGIN}/api/inbound-request`, { headers: { ...await csrf(request), "X-Forwarded-For": input.ip },
    data: payload });
  const body = await response.json().catch(() => null);
  const captureUrl = typeof body?.captureUrl === "string" ? body.captureUrl : null;
  if (caseName && response.status() < 300) noteJob(caseName, payload.requestId, `api:${input.version ?? V7}:${input.region ?? "us"}`);
  return { status: response.status(), body, requestId: payload.requestId, token: captureUrl ? tokenOfUrl(captureUrl) : null,
    retryToken: payload.retryToken, payload };
}

/** A described job posted by a signed-in account, through the workspace (`/api/workspace/capture-start`). */
export async function postSignedIn(request: APIRequestContext, idToken: string, input: { task: string; place?: string; ip: string;
  requestId?: string }, caseName?: string) {
  const requestId = input.requestId ?? `capture-qa-b-acct-${RUN}-${++sequence}`;
  const place = input.place ?? "Dayton, Ohio";
  const response = await request.post(`${ORIGIN}/api/workspace/capture-start`, { headers: { ...await csrf(request),
    Authorization: `Bearer ${idToken}`, "X-Forwarded-For": input.ip }, data: {
    requestId, siteLocation: place, taskStatement: input.task, captureMode: "self_capture", captureRegion: "us",
    hasExistingFootage: false, descriptionOnly: true, acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION,
    descriptionAuthority: { granted: true, statementVersion: V7 },
    taskConfirmation: { granted: true, statementVersion: TASK_CONFIRMATION_VERSION } } });
  const body = await response.json().catch(() => null);
  if (caseName && response.status() < 300) noteJob(caseName, requestId, "workspace:v7:us");
  return { status: response.status(), body, requestId, token: typeof body?.captureUrl === "string" ? tokenOfUrl(body.captureUrl) : null };
}

/** An Auth emulator account whose email is NOT verified. */
export async function unverifiedAccount(request: APIRequestContext, email: string, password: string) {
  const created = await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, {
    headers: { Authorization: "Bearer owner" }, data: { email, password } });
  expect(created.ok(), await created.text()).toBe(true);
  return signIn(request, email, password);
}

/** Every owner link the outbox wrote for this job, in the rows of the given kinds, newest last. */
export async function emailedLinks(request: APIRequestContext, requestId: string, kinds = ["task_received"]): Promise<string[]> {
  const rows = (await outbox(request, requestId)).filter(row => kinds.includes(row.kind));
  return rows.flatMap(row => [...row.body.matchAll(/https?:\/\/[^\s"'<>]+\/capture-upload\/[A-Za-z0-9_.-]+/g)].map(match => match[0]));
}
export async function emailedLink(request: APIRequestContext, requestId: string, kinds = ["task_received"]): Promise<string> {
  const links = await emailedLinks(request, requestId, kinds);
  expect(links.length, `an emailed owner link (${kinds.join(",")}) for ${requestId}`).toBeGreaterThan(0);
  return links[links.length - 1];
}

/** Open an owner link the way the job page does on load (its status read). */
export async function openOwnerLinkApi(request: APIRequestContext, token: string) {
  const response = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  return { status: response.status(), body: await response.json().catch(() => null) as any };
}

export async function waitAccess(request: APIRequestContext, requestId: string, expected: { listed: boolean; reason?: string | null },
  timeout = 30_000) {
  await expect.poll(async () => {
    const access = (await jobRecord(request, requestId)).access;
    return expected.reason === undefined ? { listed: access.listed } : access;
  }, { timeout, intervals: [300, 600, 1_000] }).toEqual(expected.reason === undefined ? { listed: expected.listed } : expected);
}

export async function waitSends(request: APIRequestContext, requestId: string, count: number, timeout = 30_000) {
  await expect.poll(async () => (await jobRecord(request, requestId)).sends.length, { timeout, intervals: [300, 600, 1_000] }).toBe(count);
}

export type LaneCompany = Company & { word: string; token: string; id: string };
/** A deployment company at a made-up domain: applies, is approved by staff, and accepts the current Terms (API). */
export async function approvedCompany(request: APIRequestContext, word: string, ipIndex: number): Promise<LaneCompany> {
  const domain = `${word}-robotics.example.test`;
  const company: Company = { email: `ops@${domain}`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics`, website: `https://${domain}`,
    contact: "Casey Testline", password: "lane-b-company-pass", ip: laneIp(250, ipIndex) };
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website } });
  expect(applied.status(), await applied.text()).toBe(202);
  await decide(request, company.email, "approved");
  const token = await account(request, company.email, company.password);
  const accepted = await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, { headers: { ...await csrf(request),
    Authorization: `Bearer ${token}`, "X-Forwarded-For": company.ip }, data: { acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
  expect(accepted.status(), await accepted.text()).toBe(200);
  return { ...company, word, token, id: companyIdOf(company.email) };
}

/** What one company sees of a job: Find jobs (ids), the job page, its PDF and "More from this site". */
export async function companyView(request: APIRequestContext, company: LaneCompany, requestId: string) {
  const auth = { Authorization: `Bearer ${company.token}` };
  const [list, job, pdf] = await Promise.all([
    request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: auth }),
    request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(requestId)}`, { headers: auth }),
    request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(requestId)}/summary.pdf`, { headers: auth }),
  ]);
  const listBody = await list.json().catch(() => null) as any;
  const jobBody = await job.json().catch(() => null) as any;
  const items: any[] = listBody?.items ?? [];
  const card = items.find(item => item.id === requestId) ?? null;
  return { inList: Boolean(card), card, items, jobStatus: job.status(), job: jobBody?.item ?? null, pdfStatus: pdf.status(),
    pdfType: pdf.headers()["content-type"] ?? "" };
}

/** Write fields straight into a Firestore document (admin write on the emulator), as a seeded older record. */
export async function patchDoc(request: APIRequestContext, docPath: string, fields: Record<string, unknown>, mask: string[]) {
  const query = mask.map(field => `updateMask.fieldPaths=${encodeURIComponent(field)}`).join("&");
  const response = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}?${query}`,
    { headers: { Authorization: "Bearer owner" }, data: { fields } });
  expect(response.ok(), await response.text()).toBe(true);
}
export const fsString = (value: string) => ({ stringValue: value });
export const fsMap = (fields: Record<string, unknown>) => ({ mapValue: { fields } });

/** Dump every listed job's outbox and its record (sends, introductions, listed) to the evidence folder, for lane G. */
export async function dumpOutbox(request: APIRequestContext, caseName: string, requestIds: string[]) {
  const jobs: Record<string, { rows: OutboxRow[]; record: unknown }> = {};
  for (const id of requestIds) jobs[id] = { rows: await outbox(request, id), record: await jobRecord(request, id) };
  fs.writeFileSync(path.join(EVIDENCE, "outbox", `${caseName}.json`), JSON.stringify({ run: RUN, caseName, jobs }, null, 2));
  return jobs;
}

/** A site's browser: its own client address, outside traffic blocked. */
export async function siteBrowser(browser: Browser, ip: string, missing: string[], viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  return { context, page: await context.newPage() };
}

/** Post from the start form (no video), as a site does; returns the job page's token and the request's body. */
export async function postViaForm(page: Page, input: { email: string; place?: string; task: string; success?: string }, caseName?: string) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.task);
  await page.locator("#start-location").fill(input.place ?? "Columbus, Ohio");
  await page.locator("#start-email").fill(input.email);
  // The success rule, under "Add details" ("What counts as success?").
  if (input.success !== undefined) {
    await page.locator("summary", { hasText: "Add details" }).click();
    await page.locator("#start-success").fill(input.success);
  }
  await pickSitePlace(page);
  const posted = page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const body = (await posted).postDataJSON();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const token = tokenOfUrl(page.url().split("?")[0]);
  if (caseName) noteJob(caseName, body.requestId, "form:v7:us");
  return { token, requestId: body.requestId as string, body, jobUrl: page.url().split("?")[0] };
}

export async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(EVIDENCE, "screens", `${name}.png`), fullPage: true });
}

/** The job page's own status read, as the site's page gets it. */
export async function siteStatus(request: APIRequestContext, token: string) {
  return (await openOwnerLinkApi(request, token)).body;
}

/** Withdraw through the owner link (the job page's "Stop using my video" / withdrawal). */
export async function withdraw(request: APIRequestContext, token: string) {
  const response = await request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(token)}/withdrawal`,
    { headers: await csrf(request), data: { confirm: "withdraw_recording_permission" } });
  expect(response.status(), await response.text()).toBe(202);
}

/** The site's "Your jobs" press on one job page: the sealed list link is emailed to the job's own address. */
export async function pressYourJobs(request: APIRequestContext, token: string) {
  const response = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/your-jobs`);
  expect(response.status()).toBe(202);
}
export async function listLinkFor(request: APIRequestContext, requestId: string): Promise<string> {
  const rows = (await outbox(request, requestId)).filter(row => row.kind === "your_jobs");
  expect(rows.length, "a your_jobs email").toBeGreaterThan(0);
  const match = /https?:\/\/[^\s"'<>]+\/your-jobs\/(yj1\.[A-Za-z0-9_-]+)/.exec(rows[rows.length - 1].body);
  expect(match).not.toBeNull();
  return match![1];
}

/** Every job whose stored poster key is this address's (paged listing of the emulator, filtered here). */
export async function jobsFor(request: APIRequestContext, email: string): Promise<string[]> {
  const key = posterKeyOf(email);
  const ids: string[] = [];
  let pageToken = "";
  for (let pageNumber = 0; pageNumber < 50; pageNumber++) {
    const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/inboundRequests?pageSize=300&mask.fieldPaths=poster_email_key${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      { headers: { Authorization: "Bearer owner" } });
    expect(response.ok(), await response.text()).toBe(true);
    const body = await response.json() as { documents?: Array<{ name: string; fields?: Record<string, { stringValue?: string }> }>; nextPageToken?: string };
    for (const doc of body.documents ?? []) if (doc.fields?.poster_email_key?.stringValue === key) ids.push(doc.name.split("/").pop()!);
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return ids;
}
