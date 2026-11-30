/**
 * Lane C, case 5 and 6 (stress test of 2026-11-29): the companies that may not see jobs, on a listed described job and a
 * listed video job: one that applied and waits, one Blueprint declined, an approved one that has not accepted the
 * current Terms, a technology partner, Blueprint's internal test company (which sees no real job), and a visitor who is
 * not signed in. Each on Find jobs (API and page), the job page by its direct address, the job summary PDF, "Ask for a
 * video", the answer route and the deployment offer's press. Nothing of the job may reach any of them.
 *
 * Needs the harness to name the internal test company's inbox: run with QA_INTERNAL_TEST_COMPANY_EMAIL set to a
 * `*.example.test` address (`scripts/qa/answer-journey-local-app.mjs`). Observations: qa-2026-11-29/c/gates.jsonl.
 */
import { test, expect } from "@playwright/test";
import { EVIDENCE, SCREENS, companyC, companyCall, dumpOutbox, leaksOf, log, makeCompany, postDescribed, postWithVideo, proveByEmail,
  type CompanyState } from "./qa-c-lib";
import { companyBrowser, firestoreDoc, companyIdOf, outbox } from "../helpers/journey";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import type { Company } from "../helpers/journey";
import fs from "node:fs";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 1_200_000 });

const INTERNAL_INBOX = process.env.QA_INTERNAL_TEST_COMPANY_EMAIL ?? "";

test("companies that may not see jobs see nothing of a listed job, anywhere", async ({ browser, request }) => {
  test.skip(!/@[a-z0-9.-]+\.example\.test$/.test(INTERNAL_INBOX), "run with QA_INTERNAL_TEST_COMPANY_EMAIL=<inbox>@<word>.example.test");
  const stamp = String(Date.now());
  const missing: string[] = [];
  const sentence = "Unload molded parts from the injection molding machine onto the cart.";
  const described = await postDescribed(browser, missing, { n: 500, stamp, task: sentence, taps: 3 });
  await proveByEmail(request, described);
  const video = await postWithVideo(browser, request, missing, { n: 501, stamp, task: "Pick the boxed kettle from the shelf and place it in the tote." });
  // One approved company with the Terms, as the control: it sees both.
  const control = companyC("garnet", stamp, 11);
  const controlToken = await makeCompany(request, control, "approved");
  const controlList = await companyCall(request, controlToken, control, "GET", "/api/site-worlds/tasks");
  expect(controlList.json.items.map((item: { id: string }) => item.id)).toEqual(expect.arrayContaining([described.requestId, video.requestId]));

  const internal: Company = { ...companyC("helix", stamp, 12), email: INTERNAL_INBOX };
  const others: Array<{ state: CompanyState | "signed_out"; company: Company | null }> = [
    { state: "applied", company: companyC("iris", stamp, 13) },
    { state: "declined", company: companyC("jade", stamp, 14) },
    { state: "no_terms", company: companyC("kestrel", stamp, 15) },
    { state: "technology", company: companyC("lattice", stamp, 16) },
    { state: "internal_test", company: internal },
    { state: "signed_out", company: null },
  ];
  const results: Record<string, Record<string, unknown>> = {};
  const words = [sentence, "injection molding", "kettle", "Pick the boxed", described.email, video.email];
  for (const { state, company } of others) {
    const token = company && state !== "signed_out" ? await makeCompany(request, company, state as CompanyState) : null;
    const seen: Record<string, unknown> = {};
    const all: string[] = [];
    const call = async (name: string, method: "GET" | "POST", pathname: string, body?: unknown) => {
      const response = await companyCall(request, token, company, method, pathname, body);
      seen[name] = { status: response.status, body: response.json ?? (response.headers["content-type"] ?? "") };
      all.push(response.text);
      return response;
    };
    const list = await call("list", "GET", "/api/site-worlds/tasks");
    expect.soft(Array.isArray(list.json?.items) ? list.json.items.length : 0, `${state}: no job on the list`).toBe(0);
    for (const [label, job] of [["described", described], ["video", video]] as const) {
      const card = await call(`${label}-card`, "GET", `/api/site-worlds/tasks/${job.requestId}`);
      expect.soft([403, 404], `${state}: ${label} card refused`).toContain(card.status);
      const page = await call(`${label}-page`, "GET", `/api/site-worlds/jobs/${job.requestId}`);
      expect.soft([403, 404], `${state}: ${label} page refused`).toContain(page.status);
      const pdf = await call(`${label}-pdf`, "GET", `/api/site-worlds/jobs/${job.requestId}/summary.pdf`);
      expect.soft([403, 404], `${state}: ${label} PDF refused`).toContain(pdf.status);
      expect.soft(pdf.headers["content-type"] ?? "", `${state}: ${label} no PDF`).not.toContain("application/pdf");
      const ask = await call(`${label}-video-ask`, "POST", `/api/site-worlds/jobs/${job.requestId}/video-ask`, {});
      expect.soft([401, 403, 409], `${state}: ${label} video ask refused`).toContain(ask.status);
      const answer = await call(`${label}-answer`, "POST", `/api/site-worlds/tasks/${job.requestId}/interest`,
        { state: "interested", inputs: "We can do this job.", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
      expect.soft([401, 403, 409], `${state}: ${label} answer refused`).toContain(answer.status);
      const offer = await call(`${label}-offer`, "POST", `/api/site-worlds/jobs/${job.requestId}/pilot-request`,
        { decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
      expect.soft([401, 403, 409], `${state}: ${label} offer refused`).toContain(offer.status);
      if (company) {
        const companyId = companyIdOf(company.email);
        expect.soft(await firestoreDoc(request, `inboundRequests/${job.requestId}/videoAsks/${companyId}`), `${state}: no ask written`).toBeNull();
        expect.soft(await firestoreDoc(request, `inboundRequests/${job.requestId}/robotTeamInterest/${companyId}`), `${state}: no answer written`).toBeNull();
      }
    }
    expect.soft(leaksOf(all.join("\n"), words), `${state}: nothing of either job in any response`).toEqual([]);
    // The pages, in the company's own browser.
    if (company && token) {
      const { context, page } = await companyBrowser(browser, company, missing, described.requestId, { acceptTerms: false });
      await expect(page.getByText("Loading…")).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(1_500);
      const jobPage = await page.locator("body").innerText();
      await page.screenshot({ path: `${SCREENS}/gates-${state}-jobpage.png`, fullPage: true });
      await page.goto("/contact/robot-team");
      await expect(page.getByText("Loading…")).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(1_500);
      const browse = await page.locator("body").innerText();
      await page.screenshot({ path: `${SCREENS}/gates-${state}-findjobs.png`, fullPage: true });
      seen.pageWords = jobPage.slice(0, 800);
      seen.browseWords = browse.slice(0, 800);
      expect.soft(leaksOf(`${jobPage}\n${browse}`, words), `${state}: nothing of the job on its pages`).toEqual([]);
      expect.soft(await page.locator("li.opportunity-card").count(), `${state}: no card`).toBe(0);
      await context.close();
    } else {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`/jobs/${described.requestId}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
      const jobPage = await page.locator("body").innerText();
      await page.screenshot({ path: `${SCREENS}/gates-signed-out-jobpage.png`, fullPage: true });
      seen.pageWords = jobPage.slice(0, 800);
      expect.soft(leaksOf(jobPage, words), "signed out: nothing of the job").toEqual([]);
      await context.close();
    }
    results[state] = seen;
    log("gates", { state, seen });
  }
  fs.writeFileSync(`${EVIDENCE}/gates-results.json`, JSON.stringify(results, null, 2));
  // The internal test company is recognised as such: its answer is refused as a job closed to it (409, the internal
  // test company's own path), never as an unknown company (403).
  log("gates", { step: "internal-recognised", answer: results.internal_test?.["described-answer"] });
  expect((results.internal_test?.["described-answer"] as { status?: number })?.status, "the internal test company is recognised").toBe(409);
  // No email to any of them about either job.
  const rows = [...await outbox(request, described.requestId), ...await outbox(request, video.requestId)];
  const toThem = rows.filter(row => others.some(other => other.company && row.to === other.company.email.toLowerCase()));
  log("gates", { step: "emails-to-gated", rows: toThem.map(row => ({ kind: row.kind, to: row.to })) });
  expect.soft(toThem, "no email to a company that may not see jobs").toEqual([]);
  await dumpOutbox(request, "gates", [described, video]);
  await described.context.close();
  await video.context.close();
  expect(missing).toEqual([]);
});
