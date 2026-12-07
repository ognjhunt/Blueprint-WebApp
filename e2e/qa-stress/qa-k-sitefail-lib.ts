/**
 * Lane C of the pre-outreach test (2026-12-07): "what goes wrong for a site posting a job". Helpers for driving the real
 * start form (box, the four "Tell companies more" fields, the kind's "Change" select, the place, the email), reading what
 * a company can see of a job (Find jobs' API, the job page's API, the summary PDF, its emails) and sweeping it for
 * what the site typed.
 *
 * Synthetic only: sites `site-k-<n>-<run>@example.test`, companies `ops-<letters>@<word>-robotics.example.test`, client
 * addresses 10.11.x.y. Runs on the journey harness (scripts/qa/qa-k-local-app.mjs, port 4503). Nothing leaves the machine.
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, csrf, localOnly, outbox, outboxTo, type Company } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { collectPageErrors } from "../helpers/pageErrors";
import { pdfText } from "../../server/tests/helpers/pdfText";
import { JOB_DETAIL_KEYS } from "../../client/src/lib/jobExamples";
import { companyC, companyCall, makeCompany } from "./qa-c-lib";

export const OUT = process.env.QA_K_OUT || "/home/user/Blueprint-WebApp/test-results/qa-k-sitefail/evidence";
fs.mkdirSync(OUT, { recursive: true });
export const NAME_CHECK_OFF = process.env.QA_K_NAME_CHECK === "off";
export const MODE = NAME_CHECK_OFF ? "check-off" : "scripted";
export const RUN = Date.now().toString(36).slice(-5);
export const letters = (text: string) => text.replace(/\d/g, d => "abcdefghij"[Number(d)]);
let counter = 0;
export const nextN = () => ++counter;
/** A client address in lane C's block (10.11.x.y), one per simulated site. */
export const ipFor = (n: number) => `10.11.${Math.floor(n / 200) + 1 + (Number(process.env.QA_K_IP_BASE ?? 0))}.${(n % 200) + 10}`;
export const emailFor = (n: number, tag = "") => `site-k-${n}-${RUN}${tag}@example.test`;
export function log(name: string, entry: unknown) {
  fs.appendFileSync(path.join(OUT, `${name}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), mode: MODE, ...(entry as object) })}\n`);
}

export type Details = Partial<Record<(typeof JOB_DETAIL_KEYS)[number], string>>;
export type FormInput = { box: string; details?: Details; kind?: string; email: string; place?: string; success?: string; ip: string;
  viewport?: { width: number; height: number }; url?: string };

export async function siteBrowser(browser: Browser, ip: string, missing: string[], viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  return context;
}

/** Fill the form as a person does (box, then details, kind, place, email). Does not press the button. */
export async function fillForm(page: Page, input: Omit<FormInput, "ip" | "viewport">) {
  await page.goto(input.url ?? "/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.box);
  if (input.kind) {
    await page.locator("#start-details-kind").getByRole("button", { name: "Change" }).click();
    await page.locator("#start-details-kind-select").selectOption(input.kind);
  }
  for (const key of JOB_DETAIL_KEYS) if (input.details?.[key]) await page.locator(`#start-detail-${key}`).fill(input.details[key]!);
  if (input.success) { await page.locator("details.dj-more > summary").click(); await page.locator("#start-success").fill(input.success); }
  await pickSitePlace(page, input.place ?? "Austin, TX");
  await page.locator("#start-email").fill(input.email);
}

export const isPost = (url: string, method: string) => method === "POST" && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(url).pathname);

export type PostedJob = { requestId: string; token: string; jobUrl: string; body: Record<string, any>; page: Page; context: BrowserContext; email: string; ip: string };

/** The whole posting: fill, press, wait for the job page's taps step; returns the request body the form sent. */
export async function postThroughForm(browser: Browser, missing: string[], input: FormInput, errors: string[] = []): Promise<PostedJob> {
  const context = await siteBrowser(browser, input.ip, missing, input.viewport);
  const page = await context.newPage();
  collectPageErrors(page, errors);
  await fillForm(page, input);
  const posted = page.waitForRequest(request => isPost(request.url(), request.method()));
  const answered = page.waitForResponse(response => isPost(response.url(), response.request().method()));
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  const body = (await posted).postDataJSON();
  expect((await answered).status(), "the post answered").toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const token = jobUrl.split("/capture-upload/")[1];
  const requestId = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string;
  return { requestId, token, jobUrl, body, page, context, email: input.email, ip: input.ip };
}

/** Finish the taps step: answer every question with its first chip (a number question with 10), then See my job. */
export async function finishTaps(page: Page, limit = 6) {
  for (let i = 0; i < limit; i++) {
    const chips = page.locator(".dj-chips");
    if (!await chips.isVisible().catch(() => false)) {
      const number = page.locator(".dj-taps-number input[name=value]");
      if (await number.isVisible().catch(() => false)) { await number.fill("10"); await page.locator(".dj-taps-number button[type=submit]").click(); await page.waitForTimeout(300); continue; }
      break;
    }
    const heading = await page.locator("#dj-taps-question").innerText().catch(() => "");
    const saved = page.waitForResponse(r => new URL(r.url()).pathname.startsWith("/api/job-facts/") && r.request().method() === "POST", { timeout: 10_000 }).catch(() => null);
    await chips.getByRole("button").first().click();
    const r = await saved;
    log("taps", { heading, status: r?.status() });
    await page.waitForTimeout(250);
  }
  const skip = page.getByRole("button", { name: "Skip for now", exact: true });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  const see = page.getByRole("button", { name: "See my job", exact: true });
  if (await see.isVisible({ timeout: 5_000 }).catch(() => false)) await see.click();
}

/** The site opens the link we emailed it, which proves its poster and lists the job. */
export async function proveByEmail(request: APIRequestContext, job: PostedJob, expectListed = true) {
  await expect.poll(async () => (await outbox(request, job.requestId)).some(row => row.kind === "task_received"), { timeout: 30_000 }).toBe(true);
  const row = (await outbox(request, job.requestId)).find(item => item.kind === "task_received")!;
  const url = /https?:\/\/\S+\/capture-upload\/\S+/.exec(row.body)?.[0];
  expect(url, "the job link email names a link").toBeTruthy();
  await job.page.goto(new URL(new URL(url!).pathname, ORIGIN).href);
  if (!expectListed) { await job.page.waitForLoadState("networkidle"); return url!; }
  await expect.poll(async () => accessOf(request, job.requestId), { timeout: 30_000 }).toContain('"listed":true');
  return url!;
}

export async function accessOf(request: APIRequestContext, requestId: string) {
  const r = await request.get(`${ORIGIN}/api/reliability/job?requestId=${encodeURIComponent(requestId)}`);
  return JSON.stringify((await r.json()).access);
}

export async function jobBrief(request: APIRequestContext, on: boolean, query = "") {
  const r = await request.post(`${ORIGIN}/api/reliability/job-brief?on=${on ? 1 : 0}${query}`);
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
}

/** Everything a company reads of a job, as text, by surface. Each read has its own 25 s limit and is timed (`surface-timing`). */
export async function companySurfaces(request: APIRequestContext, company: Company, token: string, page: Page, requestId: string) {
  const out: Record<string, string> = {};
  const timing: Record<string, number | string> = {};
  const step = async <T>(name: string, run: () => Promise<T>, fallback: T): Promise<T> => {
    const started = Date.now();
    try { return await Promise.race([run(), new Promise<T>((_, reject) => setTimeout(() => reject(new Error("step limit 25 s")), 25_000))]); }
    catch (error) { timing[`${name} error`] = String(error).slice(0, 120); return fallback; }
    finally { timing[name] = Date.now() - started; }
  };
  out["find-jobs api (whole list)"] = await step("live-jobs", async () => JSON.stringify(await (await request.get(`${ORIGIN}/api/public/live-jobs`, { timeout: 20_000 })).json()), "{}");
  const jobApi = await step("job api", () => companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${requestId}`), { status: 0, text: "" } as any);
  out["job page api"] = jobApi.text;
  const pdf = await step("pdf", () => companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${requestId}/summary.pdf`), { status: 0, bytes: Buffer.alloc(0) } as any);
  out["pdf"] = pdf.status === 200 ? pdfText(pdf.bytes).replace(/\s+/g, " ") : `PDF status ${pdf.status}`;
  await step("job page", async () => {
    await page.goto(`/jobs/${requestId}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("region", { name: "Job", exact: true }).waitFor({ timeout: jobApi.status === 200 ? 20_000 : 5_000 }).catch(() => undefined);
    out["job page text"] = await page.locator("body").innerText();
  }, undefined);
  await step("find jobs card", async () => {
    await page.goto("/jobs", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    out["find-jobs card"] = await page.locator(`li#job-${requestId}`).innerText({ timeout: 3000 }).catch(() => "(no card)");
  }, undefined);
  out["emails to the company"] = await step("outbox", async () => (await outbox(request, requestId)).filter(row => row.to === company.email.toLowerCase()).map(row => `${row.subject}\n${row.body}`).join("\n----\n"), "");
  log("surface-timing", { requestId, timing });
  return { out, pdfStatus: pdf.status as number, jobStatus: jobApi.status as number };
}

export const sweep = (surfaces: Record<string, string>, secrets: readonly string[]) => {
  const leaks: string[] = [];
  for (const [where, text] of Object.entries(surfaces)) {
    const low = text.toLowerCase();
    for (const secret of secrets) if (low.includes(secret.toLowerCase())) leaks.push(`${where}: ${secret}`);
  }
  return leaks;
};

export { companyC, makeCompany, companyCall, outbox, outboxTo, csrf, ORIGIN };
