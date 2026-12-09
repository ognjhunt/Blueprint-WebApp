import { expect, test, type Page } from "@playwright/test";

/**
 * "Why it fits" and "What to check on the visit" (spec 2026-12-09, "AI in the middle", part D), in the browser: one offer card
 * on the site's job page at 1280 and 390 px, and the offer section of the company's job page at 1280 px (with the operator QA
 * sign-in, `VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1`). The lines are built by the real `fitLinesFor` from invented facts; every
 * API is mocked and no request leaves the browser. With `WHY_IT_FITS_SHOTS` set to a folder, an element screenshot of each is
 * saved there.
 */
const SHOTS = process.env.WHY_IT_FITS_SHOTS;
const JOB = "job-why-it-fits";
const SITE_TOKEN = "why-it-fits-fixture";
const REF = `p-${"d".repeat(32)}`;

test.use({ deviceScaleFactor: 2, serviceWorkers: "block" });

async function fixtures() {
  const { pilotOfferFit } = await import("../client/src/lib/pilotOfferFit");
  const { fitLinesFor } = await import("../client/src/lib/offerFitLines");
  const offer = { kinds: ["transport" as const], limits: { maxKg: 25, maxSide: null, minHours: "one_shift" as const, states: ["OH"] },
    terms: { weeks: 6, sitePays: { kind: "nothing" as const }, siteProvides: ["floor_space" as const, "power" as const],
      earliestStart: "within_month" as const, afterPilot: "per_task" as const } };
  // No state on record and no weight: one point stays under "Not checked yet" (the state), one goes to the visit (the weight).
  const job = { kind: "transport" as const, taskFamily: "Transport", usState: null, robotKinds: ["mobile_arm" as const],
    facts: { hours: "two_shifts", power: "none_near", floorSpace: "unsure", updatedAtIso: "2026-12-09T00:00:00.000Z",
      fromDescription: { hours: "two shifts, six days a week" } } as never };
  const robots = ["mobile_arm" as const];
  const fit = pilotOfferFit(offer, job, robots);
  const pastWork = [{ kind: "transport" as const, robot: "mobile_arm" as const, year: 2025,
    line: "Totes from a picking line to outbound carts at a regional warehouse, two shifts.", url: null }];
  const site = fitLinesFor({ reader: "site", offer, job, offerRobots: robots, fit, pastWork, pastWorkPublic: true })!;
  const company = fitLinesFor({ reader: "company", offer, job, offerRobots: robots, fit,
    shownWords: "Move totes from the conveyor to the outbound carts, two shifts, six days a week." })!;
  return { offer, fit, site, company };
}

async function blockOutside(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", error => { if (!/^Failed to construct 'WebSocket'/.test(error.message)) errors.push(error.message); });
  return errors;
}

async function mockApis(page: Page) {
  const { offer, fit, site, company } = await fixtures();
  const { readyAnswer, serverOutlookFor } = await import("../client/tests/fixtures/siteAnswer");
  const { projectSimulationProof } = await import("../client/src/lib/simulationProof");
  const workflow = { schemaVersion: "job_marketplace.v1", revision: "fixture-revision", stage: "brief_agreed",
    requirements: { purchaseReadiness: "unsure", jobFrequency: null, requiredOutput: null, installationBudget: null, ongoingBudget: null,
      currentProcessCost: null, targetStartDate: null },
    briefAgreed: true, optionsAssessed: false, reviewRequired: false, nextAction: "Blueprint is preparing your job.", actionOwner: "blueprint",
    review: null, managedEvidence: [] };
  const sharing = { state: "visible", sharedAtIso: "2026-09-18T15:00:00.000Z" };
  const pilotOffers = { introductionStatementVersion: "introduction-request-2026-11-24",
    offers: [{ offerRef: REF, company: { name: "Quillfield Robotics", website: "https://quillfield-robots.example" }, offer,
      unknown: fit.unknown, fitLines: site }] };
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (path === "/api/analytics/ingest") return route.fulfill({ status: 204, body: "" });
    if (path === `/api/job-workflow/owner/${SITE_TOKEN}`) return route.fulfill({ json: workflow });
    if (path === `/api/self-capture/uploads/${SITE_TOKEN}/status`) return route.fulfill({ json: {
      ok: true, state: "open", captureReceived: true, uploadState: "processing_ready", accepts: ["mov", "mp4"] } });
    if (path === `/api/self-capture/uploads/${SITE_TOKEN}/withdrawal`) return route.fulfill({ json: { ok: true, withdrawn: false } });
    if (path === `/api/site-task-brief/${SITE_TOKEN}`) return route.fulfill({ json: { ready: true, scope: "owner", account: null, brief: {
      summary: readyAnswer.job.sentence, captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } } });
    if (path === `/api/site-task-brief/${SITE_TOKEN}/status`) return route.fulfill({ json: {
      scope: "owner", captureReceived: true, answer: { ...readyAnswer, introductionRequestedAtIso: null, jobCardListed: true, sharing,
        companies: { interested: false, entries: [] } },
      companyStatus: { sharing, companies: { interested: false, entries: [] }, pilotOffers },
      outlook: serverOutlookFor(readyAnswer, projectSimulationProof({ evaluation: [] as never, pick: null })),
      status: { decision: "footage_received", headline: "We have your recording.", operatorAction: null, missingViews: [], nextUpdateIso: null } } });
    if (path === `/api/site-task-brief/${SITE_TOKEN}/readiness`) return route.fulfill({ json: { ok: true, summary: null, report: null,
      briefPath: null, tracker: { steps: [], meanwhile: null } } });
    if (path === `/api/site-worlds/jobs/${JOB}`) return route.fulfill({ json: { item: {
      schemaVersion: "company_job_page.v1", id: JOB, title: "Totes from the conveyor to carts", taskFamily: "Transport",
      headline: "Move totes from the conveyor to carts", headlineFacts: ["Two shifts"], publishedAtIso: "2026-09-18T10:00:00.000Z",
      sentence: "Move totes from the conveyor to the outbound carts, two shifts, six days a week.", jobFacts: [], country: "United States",
      fitSummary: [{ key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" }], simulationStatus: null,
      visitMustConfirm: [], aboutSite: [], video: { state: "none" }, simulation: { state: "not_finished" },
      simulationDownload: { state: "not_finished" }, packetFacts: null, myAnswer: null,
      responseStatement: { version: "company-response-2026-12-01.1", text: "The site is told your answer." },
      pilotOfferFit: { terms: offer.terms }, fitLines: company } } });
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });
  return { site, company };
}

/** Nothing on the page is wider than the window. */
async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const width of [1280, 390]) {
  test(`the site's offer card says why it fits and what to check, at ${width} px`, async ({ page }) => {
    const errors = await blockOutside(page);
    const { site } = await mockApis(page);
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await page.goto(`/capture-upload/${SITE_TOKEN}?video=existing`);
    const card = page.locator("li.pilot-offer").first();
    await expect(card).toBeVisible();
    await expect(card.getByRole("list", { name: "Why it fits" }).getByRole("listitem")).toHaveText(site.why);
    await expect(card.getByRole("list", { name: "Why it fits" }).getByRole("listitem").first()).toHaveText("They take jobs like yours: moving things between places.");
    await expect(card.getByRole("list", { name: "What to check on the visit" }).getByRole("listitem")).toHaveText(site.checks);
    await expect(card.getByText(site.pastWork!)).toBeVisible();
    // The weight is a visit check, so only the state stays under "Not checked yet".
    await expect(card.getByRole("list", { name: "Not checked yet" }).getByRole("listitem")).toHaveText(["State not on record. Works in Ohio."]);
    await noSidewaysScroll(page);
    await card.scrollIntoViewIfNeeded();
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/why-it-fits-site-${width}.png` });
    expect(errors).toEqual([]);
  });
}

test("the company's offer section says why it fits and what to check, at 1280 px", async ({ page }) => {
  const errors = await blockOutside(page);
  const { company } = await mockApis(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/jobs/${JOB}`);
  const section = page.getByRole("region", { name: "Your deployment offer" });
  await expect(section).toBeVisible();
  await expect(section.getByRole("list", { name: "Why it fits" }).getByRole("listitem")).toHaveText(company.why);
  await expect(section.getByRole("list", { name: "Why it fits" }).getByRole("listitem").first()).toHaveText("Your offer takes jobs like this one: moving things between places.");
  await expect(section.getByRole("list", { name: "What to check on the visit" }).getByRole("listitem")).toHaveText(company.checks);
  await expect(section).not.toContainText("They say they have done this before");
  await section.scrollIntoViewIfNeeded();
  if (SHOTS) await section.screenshot({ path: `${SHOTS}/why-it-fits-company-1280.png` });
  expect(errors).toEqual([]);
});
