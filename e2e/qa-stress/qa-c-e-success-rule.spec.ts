/**
 * Lane C (stress test of 2026-11-29): a described job whose site said what counts as success on the start form ("Add
 * details"). What the site is told companies read, against what a company's page and its job summary PDF show.
 *
 * Finding C-2 (needs owner): the site's "What companies read" lists "What counts as done" with the site's words, but the
 * company's page and PDF of a described job never show a success rule (`loadDescribedCompanyJobPage`). The test asserts
 * the two agree; it is marked failing until the owner decides which way.
 */
import { test, expect } from "@playwright/test";
import { SCREENS, companyC, companyCall, dumpOutbox, log, makeCompany, postDescribed, proveByEmail } from "./qa-c-lib";
import { COMPANIES_READ_SUCCESS_LABEL, COMPANIES_READ_TITLE } from "../../client/src/lib/companiesRead";
import { JOB_PAGE_HEADINGS } from "../../client/src/lib/companyJobPage";
import { pdfText } from "../../server/tests/helpers/pdfText";

test.use({ viewport: { width: 1440, height: 900 } });

test("a described job's success rule: what the site is told companies read is what a company reads", async ({ browser, request }) => {
  // C-2 recorded the site being told companies read its success rule while their page and PDF showed none. Lane F's F-7
  // took the success rule out of the site's "What companies read" (companies still read none: C-2 stays the owner's
  // question), so what the site is told is now what a company reads, and this passes.
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const rule = "The carton reaches the cart upright and undamaged.";
  const job = await postDescribed(browser, missing, { n: 600, stamp, task: "Move sealed cartons from the conveyor to the cart.", success: rule, taps: 1 });
  await proveByEmail(request, job);
  const company = companyC("mica", stamp, 17);
  const token = await makeCompany(request, company, "approved");
  // The site's page: "What companies read".
  await job.page.goto(job.jobUrl);
  const read = job.page.getByText(COMPANIES_READ_TITLE, { exact: true });
  await expect(read).toBeVisible({ timeout: 60_000 });
  const status = await (await job.page.request.get(`/api/site-task-brief/${encodeURIComponent(job.token)}/status`)).json();
  const siteTold = status?.companyStatus?.companiesRead ?? null;
  await job.page.screenshot({ path: `${SCREENS}/success-rule-site-told.png`, fullPage: true });
  // The company's page and PDF.
  const page = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${job.requestId}`);
  const pdf = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${job.requestId}/summary.pdf`);
  const pdfWords = pdfText(pdf.bytes).replace(/\s+/g, " ");
  log("success-rule", { siteTold, siteShowsDoneRow: await job.page.getByText(COMPANIES_READ_SUCCESS_LABEL).count(),
    companySuccessRule: page.json?.item?.successRule ?? null, companySuccessRulePending: page.json?.item?.successRulePending ?? null,
    pdfHasRule: pdfWords.includes(rule), pdfHasDoneHeading: pdfWords.includes(JOB_PAGE_HEADINGS.done) });
  await dumpOutbox(request, "success-rule", [job]);
  await job.context.close();
  const siteSaysCompaniesRead = Boolean(siteTold?.successRule);
  const companyReads = page.json?.item?.successRule === rule;
  expect(siteSaysCompaniesRead, "the site is told companies read its success rule").toBe(companyReads);
});
