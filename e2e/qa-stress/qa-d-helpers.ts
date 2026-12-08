/**
 * Lane D of the 2026-11-29 stress test ("video added later"): a site posts a job with no video, companies ask for one,
 * the site adds it later from its job page. Shared steps for the `qa-d-*.spec.ts` drivers, on the core journey's harness
 * (real handlers, Firebase emulators, scripted model passes, an outbox that never reaches a mail provider).
 *
 * Synthetic data only: sites `site-d-<n>@example.test`, companies at made-up `*-robotics.example.test` domains, client
 * addresses 10.4.x.y. Evidence goes to `QA_D_EVIDENCE` (default: the lane's evidence folder).
 */
import { expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { ORIGIN, PROJECT, account, csrf, decide, outbox, firestoreDoc, type Company } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";

export const EVIDENCE = process.env.QA_D_EVIDENCE ?? "/home/user/Blueprint-WebApp/qa-2026-11-29/d";
export const VIDEO = path.resolve("e2e/fixtures/synthetic-transport.mp4");
export const db = () => getFirestore(getApps()[0] ?? initializeApp({ projectId: PROJECT }));

/** A run's stamp in letters (a run of digits in a company name reads as a phone number). */
export const letters = (value: string | number) => String(value).replace(/\d/g, digit => "abcdefghij"[Number(digit)]);

let siteCount = 0;
/** A synthetic site: its email, place and a client address of its own in 10.4.x.y. */
export function siteFor(stamp: number, label: string) {
  siteCount += 1;
  const n = `${stamp % 100000}-${siteCount}`;
  return { email: `site-d-${label}-${n}@example.test`, place: "Dayton, OH",
    ip: `10.4.${(stamp % 200) + 1}.${(siteCount % 250) + 1}` };
}

const WORDS = ["ferngate", "quillmoor", "brackenhold", "tallowmere", "copperwick", "harrowdeen", "mistlebrook", "ashcombe"];
let companyCount = 0;
/** A synthetic deployment company at a made-up `*-robotics.example.test` domain, from its own 10.4.2xx.y address. */
export function companyD(stamp: number, index = companyCount++): Company {
  const word = `${WORDS[index % WORDS.length]}${letters(stamp % 10000)}`;
  return { email: `ops@${word}-robotics.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics`,
    website: `https://${word}-robotics.example.test`, contact: `Robin ${WORDS[(index + 3) % WORDS.length][0].toUpperCase()}${WORDS[(index + 3) % WORDS.length].slice(1)}`,
    password: "lane-d-company-pass", ip: `10.4.${200 + (index % 50)}.${(stamp % 200) + 1}` };
}

/** Apply (API) and approve (staff API), and make the account; no Terms yet. */
export async function approveCompany(request: APIRequestContext, company: Company) {
  const headers = await csrf(request);
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...headers, "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website } });
  expect(applied.status(), await applied.text()).toBe(202);
  await decide(request, company.email, "approved");
  return account(request, company.email, company.password);
}

/** The company's Terms through its own browser (the prompt on any job page), then its ID token for the API. */
export async function companyTerms(browser: Browser, company: Company, jobId: string) {
  const { companyBrowser } = await import("../helpers/journey");
  const missing: string[] = [];
  const { context, page } = await companyBrowser(browser, company, missing, jobId);
  return { context, page, missing };
}

export async function companyToken(request: APIRequestContext, company: Company) {
  const { signIn } = await import("../helpers/journey");
  return signIn(request, company.email, company.password);
}

/** The company's own read of a job page (`GET /api/site-worlds/jobs/:id`), as its page reads it. */
export async function companyJob(request: APIRequestContext, idToken: string, jobId: string) {
  const response = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobId)}`, { headers: { Authorization: `Bearer ${idToken}` } });
  const json = await response.json().catch(() => null) as Record<string, any> | null;
  // The page itself is `item`; a refusal carries only its error and access.
  return { status: response.status(), body: (json?.item ?? json) as Record<string, any> | null };
}

export async function companyPost(request: APIRequestContext, idToken: string, jobId: string, what: "video-ask" | "simulation-request", ip: string) {
  const headers = await csrf(request);
  const response = await request.post(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobId)}/${what}`, {
    headers: { ...headers, Authorization: `Bearer ${idToken}`, "X-Forwarded-For": ip }, data: {} });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

/** The library a company reads on Find jobs (`GET /api/site-worlds/tasks`). */
export async function library(request: APIRequestContext, idToken: string) {
  const response = await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${idToken}` } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

export const tokenPayload = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Record<string, any>;

/**
 * Post a job from its description on the start form (the site's own browser), skip the quick taps and land on the job
 * page. Returns the job page's address, the owner token (handed to the browser) and the job's id.
 */
export async function postDescribed(page: Page, site: { email: string; place: string; ip: string }, task: string) {
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": site.ip });
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.locator("#start-footage")).toHaveCount(0);
  if (!await page.locator("#start-task").isVisible()) await page.getByText("Add details", { exact: true }).click();
  await page.locator("#start-task").fill(task);
  await page.locator("#start-location").fill(site.place);
  await page.locator("#start-email").fill(site.email);
  await pickSitePlace(page);
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/inbound-request$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const response = await answered;
  // The page leaves for the job page at once, so the body may be gone: read only on a refusal.
  if (response.status() >= 300) expect(response.status(), await response.text().catch(() => "")).toBeLessThan(300);
  const body = response.request().postDataJSON();
  expect(body.descriptionAuthority).toEqual({ granted: true, statementVersion: "2026-12-08.v10" });
  expect(body.consentAttestation ?? null).toBeNull();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const token = new URL(jobUrl).pathname.split("/").pop()!;
  const requestId = tokenPayload(token).requestId as string;
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  await expect(page.getByTestId("add-video-card")).toBeVisible({ timeout: 30_000 });
  return { jobUrl, token, requestId };
}

/** The owner link the site was emailed at posting (a token that says it went by email), from the outbox. */
export async function emailedOwnerLink(request: APIRequestContext, requestId: string) {
  let found: string | null = null;
  await expect.poll(async () => {
    for (const row of await outbox(request, requestId)) {
      for (const match of row.body.matchAll(/\/capture-upload\/([A-Za-z0-9_.-]+)/g)) {
        const payload = tokenPayload(match[1]);
        if (payload.via === "email" && payload.scope === "owner" && payload.requestId === requestId) { found = match[1]; return true; }
      }
    }
    return false;
  }, { timeout: 30_000 }).toBe(true);
  return found!;
}

/** Open the emailed link: the poster is then proven and a described job is listed (`describedJob.posterProven`). */
export async function proveByEmail(page: Page, request: APIRequestContext, requestId: string) {
  const token = await emailedOwnerLink(request, requestId);
  await page.goto(`/capture-upload/${token}`);
  await expect.poll(async () => (await firestoreDoc(request, `inboundRequests/${requestId}`))?.poster_email_proof ? "proven" : "not yet",
    { timeout: 30_000 }).toBe("proven");
  return token;
}

/** "Add a video" on the job page, then the recording agreement ("Agree and continue"). */
export async function openAddVideo(page: Page) {
  await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
  await expect(page).toHaveURL(/[?&]step=video/);
}

export async function agreeToRecording(page: Page) {
  const saved = page.waitForResponse(response => response.request().method() === "POST" && /\/recording-consent$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
  const response = await saved;
  expect(response.status(), await response.text().catch(() => "")).toBe(200);
  return response.json();
}

/** Choose a file in the page's upload input and wait for the upload's own answer. */
export async function chooseFile(page: Page, file: string, timeout = 120_000) {
  const uploaded = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/self-capture\/uploads\/[^/]+$/.test(new URL(response.url()).pathname), { timeout });
  await page.locator('input[type="file"]').first().setInputFiles(file);
  const response = await uploaded;
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

export async function videoAddedSweep(request: APIRequestContext) {
  const response = await request.post(`${ORIGIN}/api/reliability/video-added-sweep`);
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).queued as number;
}

/** Every outbox row of a job, written to `<evidence>/outbox/<case>.json` for lane G. */
export async function dumpOutbox(request: APIRequestContext, requestId: string, name: string, extra: Record<string, unknown> = {}) {
  const rows = await outbox(request, requestId);
  mkdirSync(path.join(EVIDENCE, "outbox"), { recursive: true });
  writeFileSync(path.join(EVIDENCE, "outbox", `${name}.json`), JSON.stringify({ requestId, ...extra, rows }, null, 2));
  return rows;
}

export function note(name: string, value: unknown) {
  mkdirSync(path.join(EVIDENCE, "notes"), { recursive: true });
  writeFileSync(path.join(EVIDENCE, "notes", `${name}.json`), JSON.stringify(value, null, 2));
}

export async function shot(page: Page, name: string) {
  mkdirSync(path.join(EVIDENCE, "screens"), { recursive: true });
  await page.screenshot({ path: path.join(EVIDENCE, "screens", `${name}.png`), fullPage: true });
}

export const pageText = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");

export async function siteStatus(request: APIRequestContext, token: string) {
  const response = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}

export async function uploadStatus(request: APIRequestContext, token: string) {
  const response = await request.get(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(token)}/status`);
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}
