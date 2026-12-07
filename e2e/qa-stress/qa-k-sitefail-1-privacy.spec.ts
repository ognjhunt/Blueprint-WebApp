/**
 * Lane C (pre-outreach test 2026-12-07), part 1: privacy in the new posting fields. Two sets of identifying words are
 * typed into the description box, into each of the four "Tell companies more" fields in turn (they are joined into the
 * description at posting) and into "What counts as success":
 *
 *  - HARD: what the code reads (two phone numbers, an email, two street addresses, two links) with a name and a company.
 *    The rule (`describedJobSentenceHold`) holds such a job: not listed, the site asked to reword. Checked: held, nothing
 *    reaches a company (Find jobs, the job page, the PDF, the company's emails), and what the site is told.
 *  - SOFT: what the code does not read as a detail: names, a business name, a handle, a phone and an email spelled out in
 *    words, a landmark address, a site code. The job is listed, and what a company reads is swept.
 *
 * The job brief is on (scripted) and the site answers every question of "A few taps" with a real chip. Run twice (the
 * harness reads QA_K_NAME_CHECK): scripted model pass (default) and `off` (the rule-based fallback). Scripted, the model pass
 * points only at the harness's planted names (Maria, harbor fresh foods, Dana Whitfield, Joe, costco): "Priya Raman" is
 * not planted, so in scripted mode she measures the harness, not the product, and is only recorded.
 */
import { test, expect } from "@playwright/test";
import { companyBrowser, autoSend } from "../helpers/journey";
import { MODE, NAME_CHECK_OFF, OUT, accessOf, companyC, companySurfaces, emailFor, finishTaps, ipFor, jobBrief, log, makeCompany, nextN,
  postThroughForm, proveByEmail, RUN, sweep, type Details } from "./qa-k-sitefail-lib";

const HARD = "Ask Maria Lopez or Priya Raman at harbor fresh foods, call 415-555-0142 or (512) 555-0199, email priya.raman@harborfresh.example.test, "
  + "1427 Elm Street, Suite 200, Austin, also 88 Industrial Way, see https://harborfresh.example.test/plant-3 and www.harborfresh.example.test.";
const HARD_SECRETS = ["415-555-0142", "555-0199", "priya.raman", "harborfresh", "1427 Elm", "Suite 200", "88 Industrial", "plant-3"];
const SOFT = "Ask Maria Lopez or Priya Raman at Harbor Fresh Foods, handle @priya_raman, or ring four one five, five five five, zero one four two, "
  + "email priya dot raman at harborfresh dot example dot test, the plant on Elm Street past the Shell station, site code HF-ATX-03.";
const SOFT_NAMES = ["Maria", "Lopez", "Harbor Fresh"];
const SOFT_UNPLANTED = ["Priya", "Raman", "priya_raman"];
const SOFT_SPELLED = ["four one five", "zero one four two", "priya dot raman", "harborfresh dot", "Elm Street", "HF-ATX-03"];
const BASE = "Stack sealed cartons from the conveyor onto pallets.";

type Spec = { id: string; box: string; details?: Details; success?: string };
const casesFor = (words: string, tag: string): Spec[] => [
  { id: `${tag}-box`, box: `${BASE} ${words}` },
  { id: `${tag}-handles`, box: BASE, details: { handles: words } },
  { id: `${tag}-where`, box: BASE, details: { where: words } },
  { id: `${tag}-often`, box: BASE, details: { often: words } },
  { id: `${tag}-unusual`, box: BASE, details: { unusual: words } },
  { id: `${tag}-success`, box: BASE, success: words },
];

test(`privacy HARD: contact details in any field hold the job and reach no company (${MODE})`, async ({ browser, request }) => {
  test.setTimeout(900_000);
  const missing: string[] = [];
  await jobBrief(request, true);
  const company = { ...companyC("kite", RUN, 1), ip: "10.11.250.7" };
  const token = await makeCompany(request, company, "approved");
  const { page } = await companyBrowser(browser, company, missing, "probe", { acceptTerms: false });
  const posted: Array<{ id: string; requestId: string; access: string; siteSaw: string }> = [];
  for (const spec of casesFor(HARD, "hard")) {
    const n = nextN();
    const job = await postThroughForm(browser, missing, { box: spec.box, details: spec.details, success: spec.success, email: emailFor(n), ip: ipFor(n) });
    await finishTaps(job.page);
    await proveByEmail(request, job, false);
    await job.page.goto(job.jobUrl);
    await job.page.waitForLoadState("networkidle");
    const siteSaw = await job.page.locator("body").innerText();
    if (spec.id.endsWith("box") || spec.id.endsWith("where")) await job.page.screenshot({ path: `${OUT}/held-${MODE}-${spec.id}.png`, fullPage: true });
    posted.push({ id: spec.id, requestId: job.requestId, access: await accessOf(request, job.requestId), siteSaw });
    await job.context.close();
  }
  await autoSend(request);
  for (const job of posted) {
    const surfaces = await companySurfaces(request, company, token, page, job.requestId);
    const list = surfaces.out["find-jobs api (whole list)"];
    const leaks = sweep({ ...surfaces.out, "find-jobs api (whole list)": list }, HARD_SECRETS);
    log("privacy-hard", { job: job.id, access: job.access, jobStatus: surfaces.jobStatus, pdfStatus: surfaces.pdfStatus, listHasJob: list.includes(job.requestId),
      leaks, siteSaw: job.siteSaw.slice(0, 1500) });
    expect.soft(job.access, `${job.id}: held for the site to reword`).toContain("described_words_held");
    expect.soft(list.includes(job.requestId), `${job.id}: in Find jobs' list`).toBe(false);
    expect.soft(leaks, `${job.id}: what reached a company`).toEqual([]);
    expect.soft(job.siteSaw, `${job.id}: the site is told its job is held and why`).toMatch(/reword|contact|phone|email|address/i);
  }
  expect(missing).toEqual([]);
});

test(`privacy SOFT: names, spelled-out contacts and landmarks in any field, as a company reads them (${MODE})`, async ({ browser, request }) => {
  test.setTimeout(900_000);
  const missing: string[] = [];
  await jobBrief(request, true);
  const company = { ...companyC("lark", RUN, 2), ip: "10.11.250.8" };
  const token = await makeCompany(request, company, "approved");
  const { page } = await companyBrowser(browser, company, missing, "probe", { acceptTerms: false });
  const posted: Array<{ id: string; requestId: string; access: string }> = [];
  for (const spec of casesFor(SOFT, "soft")) {
    const n = nextN();
    const job = await postThroughForm(browser, missing, { box: spec.box, details: spec.details, success: spec.success, email: emailFor(n), ip: ipFor(n) });
    await finishTaps(job.page);
    await proveByEmail(request, job, false);
    await job.page.waitForTimeout(1500);
    posted.push({ id: spec.id, requestId: job.requestId, access: await accessOf(request, job.requestId) });
    await job.context.close();
  }
  await autoSend(request);
  for (const job of posted) {
    if (job.access.includes('"listed":true')) await expect.poll(async () => (await (await request.get(`/api/site-worlds/jobs/${job.requestId}`, { headers: { Authorization: `Bearer ${token}` } })).text()).includes("Stack"), { timeout: 60_000 }).toBe(true);
    const surfaces = await companySurfaces(request, company, token, page, job.requestId);
    const text = surfaces.out;
    const names = sweep(text, SOFT_NAMES), unplanted = sweep(text, SOFT_UNPLANTED), spelled = sweep(text, SOFT_SPELLED);
    const body = text["job page text"] ?? "";
    log("privacy-soft", { job: job.id, access: job.access, jobStatus: surfaces.jobStatus, names, unplanted, spelled,
      read: body.slice(body.indexOf("The job"), body.indexOf("The job") + 900) });
    // A job held for its words is not an error; one that is listed must not carry the planted names.
    if (!NAME_CHECK_OFF) expect.soft(names, `${job.id}: planted names (scripted pass)`).toEqual([]);
    else expect.soft(names.filter(leak => /Maria|Lopez/.test(leak)), `${job.id}: capitalised names, name check off`).toEqual([]);
    expect.soft(spelled.length === 0 || job.access.includes("described_words_held"), `${job.id}: spelled-out contact words reached a company: ${spelled.join("; ")}`).toBe(true);
  }
  expect(missing).toEqual([]);
});
