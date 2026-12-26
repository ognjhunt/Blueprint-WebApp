import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

/**
 * Package C1, in the browser, with the operator QA sign-in (`VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1`, as
 * `npm run qa:operator` sets it): the "Deployment companies" staff tool on a job's page at `/admin/jobs`, and a signed-in
 * company's response in the job library with the third answer. Every API the pages read is mocked here; no request
 * leaves the browser.
 */
const JOB = "job-c1";
const NORTH = "a".repeat(64);
const listRow = { requestId: JOB, sentence: "Stack cartons onto the pallet.", internalTest: null, phase: "simulation_ready",
  standing: "Simulation ready", receivedAtIso: "2026-11-10T00:00:00.000Z" };
const detail = {
  requestId: JOB, job: { sentence: "Stack cartons onto the pallet.", drafted: false, site: { name: "Dock 4", place: "Springfield" }, internalTest: null },
  standing: { phase: "simulation_ready", phrase: "Simulation ready", siteSees: null, companies: "Shared and visible to approved companies.", pipeline: null },
  simulationPackageUrl: null, simulationPackage: null, cost: null, stops: [],
  events: [{ key: "received", text: "Job received", atIso: "2026-11-10T00:00:00.000Z" }],
};

/** Page errors other than the QA server's known missing HMR socket. */
async function blockOutside(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", error => {
    if (!/^Failed to construct 'WebSocket'/.test(error.message)) errors.push(error.message);
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    return ["127.0.0.1", "localhost"].includes(url.hostname) ? route.continue() : route.fulfill({ status: 204, body: "" });
  });
  return errors;
}

test("staff can review a task before downloading it and save only a stop for a closed job", async ({ page }, info) => {
  const errors = await blockOutside(page);
  let held = false;
  let reads = 0;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (path === `/api/admin/jobs/${JOB}` && route.request().method() === "GET") {
      reads++;
      return route.fulfill({ json: held
        ? { ...detail, standing: { ...detail.standing, phase: "ended_by_site", phrase: "Stopped by the site" } }
        : detail });
    }
    return route.fulfill({ status: 503, json: { error: "Only the selected job is available." } });
  });
  const save = async (label: string, name: string) => {
    const before = reads;
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label }).click()]);
    expect(reads).toBeGreaterThan(before);
    const path = info.outputPath(name);
    await download.saveAs(path);
    return JSON.parse(await readFile(path, "utf8"));
  };
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto(`/admin/jobs?job=${JOB}`);
  await page.getByRole("button", { name: "Prepare task for internal use" }).click();
  await page.getByRole("textbox", { name: /Task to save/ }).fill("Stack cartons.");
  expect(await save("Download task", "task.json")).toEqual({ requestId: JOB, sentence: "Stack cartons." });
  held = true;
  await page.reload();
  await expect(page.getByRole("button", { name: "Download stop notice" })).toBeVisible();
  expect(await save("Download stop notice", "stop.json")).toEqual({ requestId: JOB, phase: "on_hold" });
  expect(errors).toEqual([]);
});

test("the operator sees the sends and answers on record and stops showing the job with a reason, on the job's Deployment companies panel", async ({ page }) => {
  const errors = await blockOutside(page);
  const panel = {
    sharing: { state: "shared_visible", words: "Shared and visible to approved companies.", reason: null }, hold: null as null | object,
    consentRevoked: false, libraryUrl: `http://127.0.0.1/contact/robot-team#job-${JOB}`,
    companies: [{ id: NORTH, company: "North Robotics", email: "sales@north.example" }],
    sends: [{ sendId: `system-${NORTH}`, companyId: NORTH, company: "North Robotics", alias: "A", sentAtIso: "2026-11-12T10:00:00.000Z",
      sentBy: "system", voidedAtIso: null, voidedBy: null }],
    responses: [{ companyId: NORTH, company: "North Robotics", email: "sales@north.example", alias: "A", state: "needs_something",
      inputs: "We would need a second gripper.", updatedAtIso: "2026-11-12T11:00:00.000Z", recordedBy: "company" }],
  };
  const posts: Array<{ path: string; body: unknown }> = [];
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (path === "/api/admin/jobs" && request.method() === "GET") return route.fulfill({ json: { jobs: [listRow], nextCursor: null } });
    if (path === `/api/admin/jobs/${JOB}`) return route.fulfill({ json: detail });
    const base = `/api/admin/jobs/${JOB}/companies`;
    if (path === base) return route.fulfill({ json: panel });
    if (path.startsWith(base) && request.method() === "POST") {
      const body = request.postDataJSON();
      posts.push({ path: path.slice(base.length), body });
      if (path === `${base}/hold`) {
        panel.hold = body.held ? { atIso: "2026-11-12T12:00:00.000Z", by: "operator-qa@tryblueprint.local", reason: body.reason } : null;
        panel.sharing = body.held ? { state: "shared_not_visible", reason: "blueprint_hold",
          words: "Shared, but not visible to companies right now: Fullshift stopped showing it." }
          : { state: "shared_visible", words: "Shared and visible to approved companies.", reason: null };
      }
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/admin/jobs?job=${JOB}`);
  // A staff tool on the job's page: closed until opened.
  await page.getByText("Deployment companies", { exact: true }).click();
  const section = page.getByRole("region", { name: "Deployment companies" });
  await expect(section.getByText("Shared and visible to approved companies.", { exact: true })).toBeVisible();
  await expect(section.getByRole("region", { name: "Sends" })).toContainText("North Robotics (Company A to the site)");
  const responses = section.getByRole("region", { name: "Responses" });
  await expect(responses).toContainText("Need more details");
  await expect(responses).toContainText("“We would need a second gripper.”");
  await expect(section.getByRole("form", { name: "Record a send" })).toHaveCount(0);
  await expect(section.getByRole("form", { name: "Record a response" })).toHaveCount(0);
  await expect(section.getByRole("button", { name: "Void" })).toHaveCount(0);

  const holdForm = section.getByRole("form", { name: "Stop showing this job to companies" });
  await holdForm.getByRole("button", { name: "Stop showing this job to companies" }).click();
  // No reason, no hold: the browser keeps the form until one is given.
  expect(posts).toEqual([]);
  await holdForm.getByRole("textbox").fill("Checking the summary");
  await holdForm.getByRole("button", { name: "Stop showing this job to companies" }).click();
  await expect(section.getByText("Shared, but not visible to companies right now: Fullshift stopped showing it.", { exact: true })).toBeVisible();
  await section.getByRole("button", { name: "Show again" }).click();
  await expect(section.getByText("Shared and visible to approved companies.", { exact: true })).toBeVisible();

  expect(posts).toEqual([
    { path: "/hold", body: { held: true, reason: "Checking the summary" } },
    { path: "/hold", body: { held: false } },
  ]);
  expect(errors).toEqual([]);
});

test("a signed-in company opens a job from the library, watches the video and answers on the job's page", async ({ page }) => {
  const errors = await blockOutside(page);
  const answers: unknown[] = [];
  const videoRequests: string[] = [];
  const summaryRequests: string[] = [];
  const statement = "The site is told your answer. If you answer Interested or Tested it: can do and the site asks for an introduction, we give the site your company's name and your contact details, and give you theirs.";
  const videoUrl = `/api/company-media/jobs/${JOB}/video.mp4?capture=walkthrough-${JOB}&viewer=${NORTH}&expires=1&signature=x`;
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
    if (url.pathname === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
    if (url.pathname === "/api/site-worlds/tasks") return route.fulfill({ json: {
      access: { gated: true, status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false },
      items: [{ id: JOB, title: "Carton palletizing opportunity", taskFamily: "Pallet handling", siteType: "", region: "", objects: "Cartons",
        cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "preparing", evaluationAvailable: false,
        publishedAtIso: "2026-11-12T10:00:00.000Z", thumbnailUrl: null, jobUrl: `/jobs/${JOB}` }] } });
    if (url.pathname === `/api/site-worlds/jobs/${JOB}`) return route.fulfill({ json: { item: {
      schemaVersion: "company_job_page.v1", id: JOB, title: "Carton palletizing opportunity", taskFamily: "Pallet handling",
      headline: "Stack cartons on pallets", headlineFacts: ["Two shifts"],
      publishedAtIso: "2026-11-12T10:00:00.000Z", sentence: "Stack 12 kg cartons from the conveyor onto the pallet.",
      jobFacts: ["Weight: 5 to 15 kg (11 to 33 lb)"], country: "United States",
      fitSummary: [{ key: "weight", label: "Weight", value: "5 to 15 kg (11 to 33 lb)", state: "stated" },
        { key: "perHour", label: "Times an hour", value: null, state: "not_stated" },
        { key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" }],
      simulationStatus: "The simulation is being built from the site's video.",
      visitMustConfirm: ["How pallets arrive, where they are staged and how full ones leave."],
      aboutSite: ["You get the site's name and contact details when you both agree to meet."],
      video: { state: "ready", url: videoUrl, width: 640, height: 360, durationSeconds: 1 },
      simulation: { state: "not_finished" }, packetFacts: null,
      myAnswer: null, responseStatement: { version: "company-response-2026-11-12", text: statement } } } });
    // The job summary (owner, 2026-11-25): the page's words as a PDF, behind the page's own checks.
    if (url.pathname === `/api/site-worlds/jobs/${JOB}/summary.pdf`) {
      summaryRequests.push(request.method());
      return route.fulfill({ status: 200, headers: { "content-type": "application/pdf", "cache-control": "private, no-store",
        "content-disposition": 'attachment; filename="job-summary-c1.pdf"' }, body: Buffer.from("%PDF-1.4\n%%EOF\n") });
    }
    if (url.pathname === `/api/company-media/jobs/${JOB}/video.mp4`) {
      videoRequests.push(url.search);
      return route.fulfill({ status: 200, headers: { "content-type": "video/mp4", "cache-control": "private, no-store" }, body: Buffer.from("not-a-real-mp4") });
    }
    if (url.pathname === `/api/site-worlds/tasks/${JOB}/interest` && request.method() === "POST") {
      answers.push(request.postDataJSON());
      return route.fulfill({ json: { ok: true, nextAction: "Saved. The site sees this answer, without your company's name." } });
    }
    return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/contact/robot-team");
  const row = page.locator(`li#job-${JOB}`);
  await expect(row).toBeVisible();
  await expect(row.getByRole("form")).toHaveCount(0);
  await row.getByRole("link", { name: "View job" }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${JOB}$`));
  await expect(page.getByRole("heading", { name: "Stack cartons on pallets" })).toBeVisible();
  await expect(page.getByText("Stack 12 kg cartons from the conveyor onto the pallet.")).toBeVisible();
  const glance = page.getByLabel("The site's answers");
  await expect(glance.getByText("5 to 15 kg (11 to 33 lb)")).toBeVisible();
  // A skipped question is named on one line under the answers, not given a row (owner, 2026-11-25).
  await expect(glance.getByText("Not stated yet: Times an hour")).toBeVisible();
  // Simulation is switched off (owner, 2026-12-24): the page says nothing of one, even where an older answer still carries a line.
  await expect(page.locator("body")).not.toContainText(/simulat/i);
  // Cut to whether to apply (owner, 2026-11-25): no first look, and no "What counts as done" box the site left empty.
  await expect(page.getByRole("region", { name: "First look" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What counts as done" })).toHaveCount(0);
  // The visit list is the same for every job of its kind: folded to one line until opened (owner, 2026-11-25).
  await expect(page.getByRole("list", { name: "What a visit must confirm" })).toBeHidden();
  await page.getByText("What a visit must confirm", { exact: true }).click();
  await expect(page.getByRole("list", { name: "What a visit must confirm" })).toBeVisible();
  const video = page.getByLabel("The site's video, without sound");
  await expect(video).toHaveAttribute("src", videoUrl);
  await expect(video).toHaveAttribute("controlsList", /nodownload/);
  await expect.poll(() => videoRequests.length).toBeGreaterThan(0);

  // The job summary saves as a PDF named by a short job reference, from the top row, with nothing of the site in its name.
  const summary = page.getByRole("button", { name: "Download the job summary (PDF)" });
  await expect(summary).toBeVisible();
  const [saved] = await Promise.all([page.waitForEvent("download"), summary.click()]);
  expect(saved.suggestedFilename()).toBe("job-summary-c1.pdf");
  expect(summaryRequests).toEqual(["GET"]);

  // Back at the top, as a company arrives on the page at phone width.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.setViewportSize({ width: 390, height: 844 });
  const answerLink = page.getByRole("link", { name: "Apply or respond", exact: true });
  await expect(answerLink).toBeInViewport();
  await expect(summary).toBeInViewport();
  await answerLink.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const form = page.getByRole("form", { name: "Your response" });
  await expect(form).toBeInViewport();
  await expect(form.getByText(statement, { exact: true })).toBeVisible();
  await expect(form.getByRole("radio")).toHaveCount(3);
  await expect(form.getByLabel(/Tested it/)).toHaveCount(0);
  await form.getByLabel("Apply").check();
  await form.getByRole("textbox", { name: "How would you handle this job?" }).fill("We palletize cartons like these today.");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(form.getByRole("status")).toHaveText(/^Saved\. The site sees this answer/);
  expect(answers).toEqual([{ state: "interested", inputs: "We palletize cartons like these today.", statementVersion: "company-response-2026-11-12" }]);
  expect(errors).toEqual([]);
});

/**
 * The deployment record on both job pages (spec 2026-12-09, "The deployment record"), with a deployment that has marks, one
 * open problem, one fixed problem and an open end question, at 1280 and 390 px. Every API the pages read is mocked; no request
 * leaves the browser. Invented names only. With `DEPLOYMENT_RECORD_SHOTS` set to a folder, the pictures are saved there.
 */
const RECORD_SHOTS = process.env.DEPLOYMENT_RECORD_SHOTS;
const SITE_TOKEN = "deployment-record-fixture";
const RECORD_TERMS = { startDate: "2026-10-01", weeks: 8, robots: { count: 2, which: "Rover Arm 2" },
  work: "Move totes from the end of the conveyor to the outbound carts, and park the full carts by the dock doors.",
  successRule: "120 totes an hour, fewer than 1 in 200 dropped, across a full shift.", siteProvides: ["floor_space", "power", "wifi"],
  sitePays: { kind: "nothing" }, afterPilot: "undecided",
  ifItStops: { answer: "within_2_hours", onSite: "next_working_day", pay: "not_for_stopped_days" } };
const RECORD_VIEW = {
  versions: [{ n: 1, terms: RECORD_TERMS, sentAtIso: "2026-09-29T15:00:00.000Z", status: "agreed", agreedAtIso: "2026-10-02T09:00:00.000Z" }],
  showsEnding: true,
  problems: [
    { id: "p-fixed", by: "site", kind: "stopped", note: "The gripper drops wet totes at the end of the line, about one in fifty after the cooler door opens.",
      atIso: "2026-11-03T10:00:00.000Z", seenAtIso: "2026-11-03T10:40:00.000Z", fixedAtIso: "2026-11-04T08:00:00.000Z", fixedBy: "site" },
    { id: "p-open", by: "company", kind: "site_conditions", note: "The Wi-Fi drops near dock door 4, so the robot stops to wait.",
      atIso: "2026-11-20T14:00:00.000Z" },
  ],
  review: { open: true, answered: false },
};
const RECORD_MARKS = [
  { by: "company", state: "robot_on_site", atIso: "2026-10-09T00:00:00.000Z" },
  { by: "site", state: "robot_working", atIso: "2026-10-14T00:00:00.000Z" },
];

/** On a phone, the first screen as a phone shows it, then the page with the window as tall as the page (as `company-profile-record.spec.ts`). */
async function captureRecord(page: Page, name: string, width: number) {
  if (!RECORD_SHOTS) return;
  if (width < 600) {
    await page.screenshot({ path: `${RECORD_SHOTS}/${name}-${width}-first-screen.png` });
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${RECORD_SHOTS}/${name}-${width}.png` });
    return;
  }
  await page.screenshot({ path: `${RECORD_SHOTS}/${name}-${width}.png`, fullPage: true });
}

async function checkRecord(page: Page) {
  const record = page.locator(".rb-deployment");
  await expect(record).toHaveCount(1);
  await expect(record.getByRole("list", { name: "Where it stands" })).toBeVisible();
  await expect(record.getByRole("region", { name: "Open problems" }).getByRole("alert")).toHaveCount(0);
  await expect(record.getByRole("region", { name: "How did it go?" })).toBeVisible();
  // One primary button: the open end question's Send.
  await expect(record.locator("button.ms-button")).toHaveCount(1);
  await expect(record.getByRole("region", { name: "How did it go?" }).locator("button.ms-button")).toHaveText("Send");
  await expect(record).not.toContainText(/pilot|\$/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test.describe("the deployment record", () => {
  test.use({ deviceScaleFactor: 2, serviceWorkers: "block" });
  for (const width of [1280, 390]) {
    test(`on the site's job page and the company's job page, at ${width} px`, async ({ page }) => {
      const errors = await blockOutside(page);
      const { readyAnswer, serverOutlookFor } = await import("../client/tests/fixtures/siteAnswer");
      const { projectSimulationProof } = await import("../client/src/lib/simulationProof");
      const workflow = { schemaVersion: "job_marketplace.v1", revision: "fixture-revision", stage: "brief_agreed",
        requirements: { purchaseReadiness: "unsure", jobFrequency: null, requiredOutput: null, installationBudget: null, ongoingBudget: null,
          currentProcessCost: null, targetStartDate: null },
        briefAgreed: true, optionsAssessed: false, reviewRequired: false, nextAction: "Fullshift is preparing your job.", actionOwner: "blueprint",
        review: null, managedEvidence: [] };
      const companies = { interested: true, entries: [{ kind: "answered", alias: "Company A", atIso: "2026-09-20T12:00:00.000Z",
        state: "interested", canIntroduce: false, introducedAtIso: "2026-09-22T12:00:00.000Z",
        company: { name: "Quillfield Robotics", contactName: "Avery Lin", email: "avery@quillfield-robots.example" },
        finalTerms: { ...RECORD_VIEW, statementVersion: "final-terms-site-2026-12-09.2" }, deploymentMarks: RECORD_MARKS }] };
      await page.route("**/api/**", async route => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        if (!["127.0.0.1", "localhost"].includes(url.hostname)) return route.fulfill({ status: 204, body: "" });
        if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "fixture" } });
        if (path === "/api/analytics/ingest") return route.fulfill({ status: 204, body: "" });
        if (path === `/api/job-workflow/owner/${SITE_TOKEN}`) return route.fulfill({ json: workflow });
        if (path === `/api/self-capture/uploads/${SITE_TOKEN}/status`) return route.fulfill({ json: {
          ok: true, state: "open", captureReceived: true, uploadState: "processing_ready", accepts: ["mov", "mp4"] } });
        if (path === `/api/self-capture/uploads/${SITE_TOKEN}/withdrawal`) return route.fulfill({ json: { ok: true, withdrawn: false } });
        if (path === `/api/site-task-brief/${SITE_TOKEN}`) return route.fulfill({ json: { ready: true, scope: "owner", account: null, brief: {
          summary: readyAnswer.job.sentence, captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } } });
        if (path === `/api/site-task-brief/${SITE_TOKEN}/status`) return route.fulfill({ json: {
          scope: "owner", captureReceived: true, answer: { ...readyAnswer, introductionRequestedAtIso: null, jobCardListed: true,
            sharing: { state: "visible", sharedAtIso: "2026-09-18T15:00:00.000Z" }, companies },
          outlook: serverOutlookFor(readyAnswer, projectSimulationProof({ evaluation: [] as never, pick: null })),
          status: { decision: "footage_received", headline: "We have your recording.", operatorAction: null, missingViews: [], nextUpdateIso: null } } });
        if (path === `/api/site-task-brief/${SITE_TOKEN}/readiness`) return route.fulfill({ json: { ok: true, summary: null, report: null,
          briefPath: null, tracker: { steps: [], meanwhile: null } } });
        if (path === `/api/site-worlds/jobs/${JOB}`) return route.fulfill({ json: { item: {
          schemaVersion: "company_job_page.v1", id: JOB, title: "Totes from the conveyor to carts", taskFamily: "Transport",
          headline: "Move totes from the conveyor to carts", headlineFacts: ["Two shifts"], publishedAtIso: "2026-09-18T10:00:00.000Z",
          sentence: "Move totes from the end of the conveyor to the outbound carts.", jobFacts: [], country: "United States",
          fitSummary: [{ key: "hours", label: "Hours a day", value: "Two shifts", state: "stated" }],
          simulationStatus: "The simulation is being built from the site's video.",
          visitMustConfirm: ["How carts arrive, where they are staged and how full ones leave."],
          aboutSite: ["You get the site's name and contact details when you both agree to meet."],
          video: { state: "none" }, simulation: { state: "not_finished" }, packetFacts: null,
          // A company with agreed terms applied and met the site: its own answer and the introduction, as the site's page has them.
          myAnswer: { state: "interested", inputs: "We move totes to carts on two shifts today.", updatedAtIso: "2026-09-20T12:00:00.000Z",
            statementVersion: "company-response-2026-12-01.1" },
          introduction: { requestedAtIso: "2026-09-22T12:00:00.000Z", emailedAtIso: "2026-09-22T12:00:00.000Z", path: "accepted" },
          responseStatement: { version: "company-response-2026-11-12", text: "The site is told your answer." },
          finalTerms: { ...RECORD_VIEW, ownFleet: [], statementVersion: "final-terms-company-2026-12-09.2", marks: RECORD_MARKS } } } });
        return route.fulfill({ status: 503, json: { error: "No live API calls in browser fixture" } });
      });

      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.goto(`/capture-upload/${SITE_TOKEN}?video=existing`);
      const siteRecord = page.locator(".rb-deployment");
      await expect(siteRecord).toBeVisible();
      await expect(siteRecord.getByRole("region", { name: "Open problems" }).getByRole("button", { name: "We're on it" })).toBeVisible();
      await expect(siteRecord.getByText("Marked fixed by you, 22 hours later.")).toBeVisible();
      await checkRecord(page);
      await siteRecord.scrollIntoViewIfNeeded();
      await captureRecord(page, "deployment-site", width);

      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.goto(`/jobs/${JOB}`);
      const companyRecord = page.locator(".rb-deployment");
      await expect(companyRecord).toBeVisible();
      await expect(companyRecord.getByRole("region", { name: "Open problems" }).getByRole("button", { name: "We're on it" })).toHaveCount(0);
      await expect(companyRecord.getByText("You said it is on it, 40 minutes later.")).toBeVisible();
      await checkRecord(page);
      await captureRecord(page, "deployment-company", width);
      expect(errors).toEqual([]);
    });
  }
});
