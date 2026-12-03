/**
 * Lane C (stress test of 2026-11-29): a described job whose site said what counts as success on the start form ("Add
 * details"). What the site is told companies read, against what a company's page and its job summary PDF show.
 *
 * Finding C-2 (F-8): the site was told companies read "What counts as done", but a described job's company page and PDF
 * never showed a success rule. The owner approved showing it to approved companies after the name check, as a video
 * job's page does (2026-11-29): these check that a company reads it as the name check leaves it (a business typed in
 * lower case taken out), that nothing of it is read before that pass succeeds, and that the site is told exactly that.
 */
import { test, expect } from "@playwright/test";
import { SCREENS, companyC, companyCall, dumpOutbox, log, makeCompany, postDescribed, proveByEmail } from "./qa-c-lib";
import { ORIGIN } from "../helpers/journey";
import { COMPANIES_READ_SUCCESS_LABEL, COMPANIES_READ_TITLE, SUCCESS_RULE_CANT_BE_SHOWN } from "../../client/src/lib/companiesRead";
import { JOB_PAGE_HEADINGS } from "../../client/src/lib/companyJobPage";
import { pdfText } from "../../server/tests/helpers/pdfText";

test.use({ viewport: { width: 1440, height: 900 } });

/** A business typed in lower case (one of the harness's planted names): only the name check takes it out. */
const RULE = "The carton reaches the cart upright and undamaged, as harbor fresh checks it.";
const RULE_AS_READ = "The carton reaches the cart upright and undamaged, as [removed] checks it.";
const RULE_WORDS = "The carton reaches the cart upright and undamaged";

test("a described job's success rule: a company reads it as the name check leaves it, and the site is told exactly that", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const job = await postDescribed(browser, missing, { n: 600, stamp, task: "Move sealed cartons from the conveyor to the cart.", success: RULE, taps: 1 });
  await proveByEmail(request, job);
  const company = companyC("mica", stamp, 17);
  const token = await makeCompany(request, company, "approved");
  // The company's page and PDF.
  const page = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${job.requestId}`);
  expect(page.status).toBe(200);
  const pdf = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${job.requestId}/summary.pdf`);
  expect(pdf.status).toBe(200);
  const pdfWords = pdfText(pdf.bytes).replace(/\s+/g, " ");
  // The site's page: "What companies read".
  await job.page.goto(job.jobUrl);
  const read = job.page.getByText(COMPANIES_READ_TITLE, { exact: true });
  await expect(read).toBeVisible({ timeout: 60_000 });
  const status = await (await job.page.request.get(`/api/site-task-brief/${encodeURIComponent(job.token)}/status`)).json();
  const siteTold = status?.companyStatus?.companiesRead ?? null;
  await expect(job.page.getByText(COMPANIES_READ_SUCCESS_LABEL, { exact: true })).toBeVisible();
  await expect(job.page.getByText(`“${RULE_AS_READ}”`)).toBeVisible();
  await job.page.screenshot({ path: `${SCREENS}/success-rule-site-told.png`, fullPage: true });
  log("success-rule", { siteTold, siteShowsDoneRow: await job.page.getByText(COMPANIES_READ_SUCCESS_LABEL).count(),
    companySuccessRule: page.json?.item?.successRule ?? null, companySuccessRulePending: page.json?.item?.successRulePending ?? null,
    pdfHasRule: pdfWords.includes(RULE_AS_READ), pdfHasDoneHeading: pdfWords.includes(JOB_PAGE_HEADINGS.done) });
  await dumpOutbox(request, "success-rule", [job]);
  await job.context.close();
  expect(missing, "routes outside the harness").toEqual([]);
  // The company reads the rule with the lower-case business taken out, in the page's place and in the PDF.
  expect(page.json?.item?.successRule).toBe(RULE_AS_READ);
  expect(page.json?.item?.successRulePending).toBeUndefined();
  expect(page.text.toLowerCase()).not.toContain("harbor fresh");
  expect(pdfWords).toContain(`${JOB_PAGE_HEADINGS.done} ${RULE_AS_READ}`);
  expect(pdfWords.toLowerCase()).not.toContain("harbor fresh");
  // What the site is told companies read is what a company reads.
  expect(siteTold?.successRule).toEqual({ text: page.json?.item?.successRule });
  expect(siteTold?.sentence).toEqual({ text: page.json?.item?.sentence });
});

test("a described job's success rule: before the name check has read it, a company reads none of it", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  // Every pass fails from here (a provider that does not answer), until the end of this test. Switched on before posting: a
  // job is listed as it is posted (owner, 2026-12-02), so its words are read at once.
  expect((await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=50`)).ok()).toBe(true);
  try {
    const job = await postDescribed(browser, missing, { n: 601, stamp, task: "Move sealed cartons from the conveyor to the cart.", success: RULE, taps: 1 });
    await proveByEmail(request, job);
    const company = companyC("mica", stamp, 18);
    const token = await makeCompany(request, company, "approved");
    const page = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${job.requestId}`);
    expect(page.status).toBe(200);
    const pdf = await companyCall(request, token, company, "GET", `/api/site-worlds/jobs/${job.requestId}/summary.pdf`);
    expect(pdf.status).toBe(200);
    const pdfWords = pdfText(pdf.bytes).replace(/\s+/g, " ");
    const status = await (await job.page.request.get(`/api/site-task-brief/${encodeURIComponent(job.token)}/status`)).json();
    const siteTold = status?.companyStatus?.companiesRead ?? null;
    log("success-rule-before-check", { siteTold, companySuccessRule: page.json?.item?.successRule ?? null,
      companySuccessRulePending: page.json?.item?.successRulePending ?? null, pdfSaysCantBeShown: pdfWords.includes(SUCCESS_RULE_CANT_BE_SHOWN) });
    await job.context.close();
    expect(missing, "routes outside the harness").toEqual([]);
    expect(page.json?.item?.successRule).toBeUndefined();
    expect(page.json?.item?.successRulePending).toBe(true);
    expect(page.text).not.toContain(RULE_WORDS);
    expect(pdfWords).toContain(`${JOB_PAGE_HEADINGS.done} ${SUCCESS_RULE_CANT_BE_SHOWN}`);
    expect(pdfWords).not.toContain(RULE_WORDS);
    expect(siteTold?.successRule).toEqual({ pending: true });
  } finally {
    await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=0`);
  }
});
