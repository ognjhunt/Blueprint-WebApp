import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { pickSitePlace } from "./helpers/sitePlace";
const { PNG } = createRequire(import.meta.url)("pngjs");
const taskPhoto = PNG.sync.write({ width: 480, height: 300, data: Buffer.alloc(480 * 300 * 4, 180) });
const out = "output/qa/onboarding-p1";
const card = { id: "task-1", title: "Move sealed cartons from conveyor to pallet", taskFamily: "Palletizing", siteType: "Warehouse", region: "US Midwest", objects: "Sealed cartons", cycleTarget: "12 seconds", pilotTiming: "October", pilotBudget: "$20,000", pilotPriceStatus: "site_offer", pilotConditions: "Four weeks including setup and provider support", ongoingTarget: "$5,000 per month", opportunity: "open", stage: "ready", evaluationAvailable: true, thumbnailUrl: null, publishedAtIso: "2026-09-19T00:00:00Z" };
/** The job's outlook the status route sends; the card-approval test gives the job its answer part way. */
let statusOutlook: unknown = null;
async function fixtures(page: Page, items: unknown[] | { gated: true } = [card, { ...card, id: "task-2", title: "Sort small rigid parts into bins", taskFamily: "Pick and place", objects: "Small rigid parts", cycleTarget: "15 seconds", siteType: "Assembly area", pilotTiming: "December" }, { ...card, id: "task-3", title: "Transfer trays between two stations", taskFamily: "Transport", objects: "Loaded trays", siteType: "Manufacturing", cycleTarget: "20 seconds", pilotTiming: "November", stage: "capture", evaluationAvailable: false }]) {
  const mutations: { path: string; body: any }[] = [];
  await page.addLocatorHandler(page.getByRole("button", { name: "Reject all", exact: true }), async button => { await button.click(); });
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.fulfill({ status: 204, body: "" }));
  await page.route("**/api/**", async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (req.method() === "POST" && !path.startsWith("/api/analytics/")) mutations.push({ path, body: req.postDataJSON() });
    let data: unknown = {};
    if (path === "/api/site-worlds/tasks") data = Array.isArray(items) ? { items }
      : { items: [], access: { gated: true, status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false } };
    else if (path === "/api/robot-team-access/apply") data = { status: "applied" };
    else if (path === "/api/csrf") data = { csrfToken: "local-only" };
    else if (path.startsWith("/api/task-listings/owner/")) data = { listing: null, ok: true };
    else if (path === "/api/inbound-request") data = { ok: true, requestId: "task-1", captureUrl: new URL("/capture-upload/owner-fixture", req.url()).href };
    else if (path.startsWith("/api/self-capture/uploads/") && path.endsWith("/status")) data = { ok: true, state: "ready", uploadState: "not_received", captureReceived: false, accepts: ["mov", "mp4"], expiresAt: "2099-01-01T00:00:00Z" };
    else if (/^\/api\/self-capture\/uploads\/[^/]+$/.test(path) && req.method() === "GET") throw new Error("Receipt checks must use the pure upload status endpoint.");
    else if (path.startsWith("/api/site-task-brief/") && path.endsWith("/status")) data = { ok: true, outlook: statusOutlook, status: { decision: "received", headline: "We have your task and are checking your footage.", operatorAction: null, missingViews: [], nextUpdateIso: "2099-09-21T12:00:00Z" } };
    else if (path.endsWith("/items")) data = { items: [] };
    else if (path.startsWith("/api/site-task-brief/")) data = { ready: false, scope: "owner" };
    return route.fulfill({ json: data });
  });
  return mutations;
}
async function screenshot(page: Page, name: string) {
  mkdirSync(out, { recursive: true });
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

for (const mobile of [false, true]) test(`${mobile ? "phone" : "desktop"}: retained upload keeps retry optional across refresh and Back`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(mobile ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage();
  const mutations = await fixtures(page);
  let ready = false;
  const retries: string[] = [];
  await page.route("**/api/self-capture/uploads/retained-fixture**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/processing-retry")) {
      expect(request.method()).toBe("POST"); retries.push(path); ready = true;
      await route.fulfill({ json: { ok: true, state: "processing_ready", uploadState: "processing_ready", captureReceived: true, processingRetryAvailable: false } });
    } else if (path.endsWith("/withdrawal")) {
      // The owner page reads whether recording permission was withdrawn.
      expect(request.method()).toBe("GET");
      await route.fulfill({ json: { ok: true, withdrawn: false } });
    } else {
      expect(request.method()).toBe("GET");
      expect(path).toBe("/api/self-capture/uploads/retained-fixture/status");
      await route.fulfill({ json: { ok: true, state: "ready", uploadState: ready ? "processing_ready" : "processing_pending", captureReceived: true, processingRetryAvailable: !ready } });
    }
  });
  await page.goto("/capture-upload/retained-fixture");
  await expect(page.getByText("Video received.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toBeHidden();
  await expect(page.getByText("Your video is saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("We have your task and are checking your footage.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /phone|device/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Open the camera|Choose or record|Upload a video file/ })).toHaveCount(0);
  expect(retries).toEqual([]); expect(mutations).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toBeHidden();
  expect(retries).toEqual([]);
  // The header's Fullshift mark goes home, not to a second Start a job form. The job page wears the public header
  // since Bench (2026-12-11), so the mark replaced the old "Back to Fullshift" link.
  await page.getByRole("banner").getByRole("link", { name: "Fullshift home", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toBeHidden();
  await screenshot(page, `${mobile ? "phone" : "desktop"}-retained-processing-pending`);
  await page.getByText("Processing status", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Start processing again", exact: true }).click();
  await expect(page.getByRole("button", { name: /Start processing again|Starting…/ })).toHaveCount(0);
  await expect(page.getByText("Video received.", { exact: true })).toBeVisible();
  expect(retries).toHaveLength(1); expect(mutations).toEqual([]);
  await page.reload();
  await expect(page.getByRole("button", { name: /Start processing again|Upload a video file|Open the camera/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.close();
});

test("a retained video with changed consent shows the current hold without processing or recording actions", async ({ page }) => {
  const mutations = await fixtures(page);
  await page.route("**/api/self-capture/uploads/consent-fixture/status", route => route.fulfill({ json: {
    ok: true, state: "held", detail: "Confirm current consent before this video can be processed.", captureReceived: true,
    uploadState: "processing_pending", processingRetryAvailable: false,
  } }));
  await page.goto("/capture-upload/consent-fixture");
  await expect(page.getByText(/Confirm current consent/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Start processing again|Open the camera|Upload a video file/ })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /phone|device/ })).toHaveCount(0);
  expect(mutations).toEqual([]);
});

for (const mobile of [false, true]) test(`${mobile ? "phone" : "desktop"}: existing video opens an uploader with an optional device handoff`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(mobile ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage();
  const mutations = await fixtures(page);
  await page.goto("/capture-upload/existing-fixture?video=existing");
  await expect(page.getByRole("heading", { name: "Upload your video" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload a video file", exact: true })).toBeVisible();
  await expect(page.getByText("Your job is saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("We have your task and are checking your footage.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Open the camera|Choose or record/ })).toHaveCount(0);
  await expect(page.getByText("Ask someone else to film", { exact: true })).toHaveCount(0);
  await expect(page.locator('input[type="file"][accept=".mov,.mp4"]')).not.toHaveAttribute("capture");
  const handoff = page.locator("details").filter({ has: page.getByText("Video on another device?", { exact: true }) });
  await expect(handoff).not.toHaveAttribute("open");
  await expect(page.getByRole("img", { name: /phone|device/ })).toHaveCount(0);
  expect(mutations).toEqual([]);
  await screenshot(page, `${mobile ? "phone" : "desktop"}-existing-video-upload`);
  await context.close();
});
for (const mobile of [false, true]) {
  test(`${mobile ? "phone" : "desktop"}: browse before setup and offer a system for a job`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(mobile ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage(); const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    const mutations = await fixtures(page);
    await page.goto("/contact/robot-team");
    await expect(page.getByRole("heading", { name: card.title })).toBeVisible();
    // A company the library is shown to is not asked to apply.
    await expect(page.getByRole("heading", { level: 1, name: "Find jobs", exact: true })).toBeVisible();
    await expect(page.getByLabel("Work email", { exact: true }).first()).not.toBeVisible();
    // Every listed job is open, so the list has no open/past toggle (launch copy, 2026-11-20).
    await expect(page.getByRole("group", { name: "Job availability" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Sort small rigid parts into bins" })).toBeVisible();
    expect(mutations).toEqual([]);
    await screenshot(page, `${mobile ? "phone" : "desktop"}-browse`);
    const selected = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: card.title }) });
    // Running a company's own system on a job is "later" (frame of 2026-11-12): no link into the removed run pages.
    await expect(selected.getByRole("link", { name: "Offer your system for this job" })).toHaveCount(0);
    // The site's own first-stage price is stored but never shown (owner-approved, stress test 2026-11-29, K-2).
    await expect(selected.getByText("Site's proposed deployment price")).toHaveCount(0);
    await expect(selected.getByText("Four weeks including setup and provider support")).toBeVisible();
    await expect(selected.getByText("$20,000")).toHaveCount(0);
    await expect(selected.getByText("$5,000 per month")).toBeVisible();
    await expect(page.getByRole("button", { name: /Private evaluation|See what we would run|Queue these runs/ })).toHaveCount(0);
    expect(mutations).toEqual([]);
    expect(errors).toEqual([]); await context.close();
  });
}

test("an approved company's empty library says there are no jobs yet; an outage is not an empty library", async ({ page }) => {
  await fixtures(page, []); await page.goto("/contact/robot-team");
  await expect(page.getByText("No jobs yet.")).toBeVisible();
  // A job is posted from its description (owner, 2026-11-29): nothing says a job waits for its video.
  await expect(page.getByText("New jobs appear here as sites post them.", { exact: true })).toBeVisible();
  await expect(page.getByText(/when their video is ready/)).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Task preferences" })).toHaveCount(0);
  await screenshot(page, "empty-approved");
  await page.route("**/api/site-worlds/tasks", route => route.fulfill({ status: 503, json: { error: "offline" } }));
  await page.reload(); await expect(page.getByRole("form", { name: "Deployment company access request" })).toBeVisible();
  await expect(page.getByText("No jobs yet.")).toHaveCount(0);
});

test("a robot team outside early access applies, on the one application form, instead of browsing", async ({ page }) => {
  const mutations = await fixtures(page, { gated: true }); await page.goto("/contact/robot-team");
  await expect(page.getByRole("form", { name: "Early access application" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Request access", exact: true })).toBeVisible();
  // Bench's access page (2026-12-11, "Request access" since 2026-12-17): the application is on this page; "‹ Find jobs" leads to its place on Find jobs.
  await expect(page.getByRole("main").getByRole("link", { name: "Find jobs", exact: true })).toHaveAttribute("href", "/jobs#partner-application");
  const form = page.getByRole("form", { name: "Deployment company access request" });
  await expect(form).toBeVisible();
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await form.getByLabel("Work email").fill("ada@arm.example");
  await form.getByLabel("Company", { exact: true }).fill("Arm Co");
  await form.getByLabel("Company website").fill("https://arm.example");
  await form.getByRole("button", { name: "Request access" }).click();
  await expect(page.getByRole("heading", { name: "Your request is saved." })).toBeVisible();
  // Owner, 2026-12-02: one line, the same for every address; the inbox gets the link to follow it.
  await expect(page.getByText("We've emailed you a link to follow it.", { exact: false })).toBeVisible();
  // Four fields, and nothing agreed on the form (owner, 2026-11-23).
  expect(mutations.at(-1)).toEqual({ path: "/api/robot-team-access/apply", body: { name: "Ada Lovelace", email: "ada@arm.example",
    company: "Arm Co", website: "https://arm.example", partnerRole: "deployment" } });
  await screenshot(page, "early-access-applied");
});

test("desktop owner opens video capture with one status and no share settings", async ({ page }) => {
  statusOutlook = null;
  await page.setViewportSize({ width: 1440, height: 900 }); const mutations = await fixtures(page);
  await page.goto("/capture-upload/owner-fixture");
  await expect(page.getByRole("heading", { name: "Your job summary", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add footage when you are ready (optional)" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Point your phone at this." })).toBeVisible();
  await expect(page.getByText("We have your task and are checking your footage.")).toHaveCount(1);
  // No filler "will update" line under the status (ledger AL31).
  await expect(page.getByText("Fullshift will update this job as the work progresses.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Fullshift home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open the camera" })).toHaveCount(0);
  const upload = await page.getByRole("button", { name: "Upload a video file" }).boundingBox();
  const instruction = await page.getByText("Already have a video on this computer? Upload a .mov or .mp4 file.").boundingBox();
  // The upload is its own group (round 5 rhythm): its line, the footage notice and the button, 16 px apart. The button
  // stays right under its two lines, never pushed down the page (rewritten from < 110 px, which predates the rhythm).
  expect(upload!.y - instruction!.y).toBeLessThan(140);
  expect(upload!.y).toBeGreaterThan(instruction!.y + instruction!.height + 15);
  await screenshot(page, "desktop-capture");
  // Sharing is the service (2026-11-12): no Share settings and no public card controls in Job settings.
  await page.getByRole("button", { name: "Job settings ›" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Job settings" })).toBeVisible();
  await expect(page.getByText("Share settings", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish reviewed card" })).toHaveCount(0);
});

test("phone owner opens the recorder and keeps progress visible", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", isMobile: true, hasTouch: true });
  const page = await context.newPage(); await fixtures(page);
  await page.route("**/api/site-task-brief/*/status", route => route.fulfill({ json: { status: { decision: "assessing", headline: "Preparing your scene", nextUpdateIso: "2020-01-01T12:00:00Z" } } }));
  await page.goto("/capture-upload/phone-fixture");
  // A stale deadline left on the record is ignored: timed check-ins are retired.
  await expect(page.getByText("Fullshift will update this job as the work progresses.", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Update overdue|Next status update by/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Point your phone at this." })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your job summary", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add footage when you are ready (optional)" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Open the camera|Choose or record a video/ }).first()).toBeVisible();
  await screenshot(page, "phone-capture"); await context.close();
});

// Owner direction 2026-11-11: a typed sentence confirms the brief when submitted. Since 2026-11-29 (owner: the video is
// optional) the start form posts the job from its description under v11, the job page opens on its quick taps, and the
// recording is reached from the job page's "Add a video", under its own agreement (recording v6, "Agree and continue").
for (const mobile of [false, true]) test(`${mobile ? "phone" : "desktop"}: intake takes the typed task, posts the job, then records from the job page's Add a video`, { tag: "@posting" }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(mobile ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage(); const mutations = await fixtures(page);
  // The posted job as its own page reads it: a described job, posted as it is saved (owner, 2026-12-02).
  let recordingGranted = false;
  await page.route("**/api/site-task-brief/owner-fixture/status", route => route.fulfill({ json: { ok: true, scope: "owner",
    status: { decision: "received", headline: "We have your task and are checking your footage.", operatorAction: null, missingViews: [], nextUpdateIso: null },
    companyStatus: { sharing: { state: "not_shared" }, described: { posted: true, listed: true, unproven: true, askers: 0 } } } }));
  await page.route("**/api/self-capture/uploads/owner-fixture/status", route => route.fulfill({ json: recordingGranted
    ? { ok: true, state: "ready", uploadState: "not_received", captureReceived: false, accepts: ["mov", "mp4"], expiresAt: "2099-01-01T00:00:00Z" }
    : { ok: true, state: "held", holdReason: "recording_consent_required", recordingConsentAvailable: true, detail: "Confirm recording permission before adding footage.",
      blockers: [], openQuestions: [], captureReceived: false, uploadState: "not_received", accepts: ["mov", "mp4"] } }));
  await page.route("**/api/self-capture/uploads/owner-fixture/recording-consent", route => {
    mutations.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    recordingGranted = true;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/contact/site-operator");
  // The form is named for its heading: "Post a job" while empty, "Check your job" once a job is typed (site audit, 2026-12-17).
  const form = page.getByRole("form", { name: /^(Post a job|Check your job)$/ });
  // The page heading is shared by the two independent forms.
  await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Post a job" })).toBeVisible();
  await expect(form.locator("#start-task")).toHaveValue("");
  await expect(form.locator("#start-task")).toBeAttached();
  await form.locator("#start-task").fill("Pick up each packed carton and place it at the end of the table");
  // Let the results above the address settle before choosing a suggestion in the dropdown.
  await expect(form.getByText(/No offer is available here/)).toBeVisible();
  await form.locator("#start-email").fill("owner@example.test");
  await expect(form.locator("#start-rights")).toHaveCount(0);
  // Typed text is never read for a country (the privacy gate): the address is picked (owner, 2026-12-01).
  await pickSitePlace(page, "Chicago, Illinois");
  // No video on the start form: the one button posts the job.
  await expect(form.locator("#start-footage")).toHaveCount(0);
  await form.getByRole("button", { name: "Post my job", exact: true }).click();
  await expect(page).toHaveURL(/\/capture-upload\/owner-fixture\?step=taps$/);
  expect(mutations.find(mutation => mutation.path === "/api/inbound-request")?.body).toMatchObject({
    taskStatement: "Pick up each packed carton and place it at the end of the table",
    taskDescription: "Pick up each packed carton and place it at the end of the table",
    // Pressing "Post my job" confirms the job, under the line it was pressed under (owner, 2026-12-01).
    taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" }, captureMode: "self_capture", hasExistingFootage: false,
    descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null,
  });
  // The quick taps, left with "Skip for now"; then the job page and its "Add a video" card.
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  const addVideo = page.getByTestId("add-video-card");
  await expect(addVideo.getByText("Show companies the job. About 30 seconds on your phone.", { exact: true })).toBeVisible();
  expect(mutations.filter(mutation => mutation.path.includes("/recording-consent"))).toEqual([]);
  await addVideo.getByRole("button", { name: "Add a video", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add a video", exact: true })).toBeVisible();
  // Recording statement v8, word for word, beside the one button that agrees to it.
  await expect(page.getByText("By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video, the simulation we build from it if a deployment company asks for one, and the city and state it is in, with robot deployment companies we've approved.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
  // Then the recording, as before: the camera on a phone, the handoff code on a computer.
  if (mobile) {
    await expect(page.getByRole("button", { name: /Open the camera|Choose or record a video/ }).first()).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { name: "Point your phone at this.", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload a video file", exact: true })).toBeVisible();
  }
  expect(mutations.filter(mutation => mutation.path.includes("/recording-consent")).map(mutation => mutation.body))
    .toEqual([{ granted: true, statementVersion: "2026-11-30.v8" }]);
  await screenshot(page, `${mobile ? "phone" : "desktop"}-intake-handoff`); await context.close();
});

test("public photos fall back to illustrations when removed", async ({ page }) => {
  await fixtures(page, [{ ...card, thumbnailUrl: "/api/site-worlds/tasks/task-1/thumbnail" }]);
  await page.route("**/api/site-worlds/tasks/task-1/thumbnail", route => route.fulfill({ contentType: "image/png", body: taskPhoto }));
  await page.goto("/contact/robot-team");
  await expect(page.getByRole("img", { name: `A frame of the site's video: ${card.title}` })).toBeVisible();
  await expect(page.getByText("From the site's video", { exact: true })).toBeVisible();
  await page.route("**/api/site-worlds/tasks/task-1/thumbnail", route => route.fulfill({ status: 404, body: "" }));
  await page.reload();
  await expect(page.getByText("Job illustration · not a site photo", { exact: true })).toBeVisible();
});


test("free beta does not restore paid checkout controls after a reload", async ({ page }) => {
  const mutations = await fixtures(page);
  await page.goto("/contact/robot-team");
  for (let attempt = 0; attempt < 2; attempt++) {
    await expect(page.getByRole("heading", { name: "Find jobs", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Offer your system for this job" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Private evaluation|See what we would run|Queue these runs/ })).toHaveCount(0);
    await expect(page.locator("#plan-hardware")).toHaveCount(0);
    expect(mutations).toEqual([]);
    if (attempt === 0) await page.reload();
  }
});

test("site owner sees where the job stands before optional account saving", async ({ page }) => {
  const mutations = await fixtures(page);
  // Fullshift runs no robot software in the simulation (owner, 2026-11-14): an older run record reads as a ready simulation.
  await page.route("**/api/site-task-brief/*/status", route => route.fulfill({ json: {
    ok: true, status: { decision: "assessing", headline: "The simulation of your site is ready. Nothing is needed from you.", operatorAction: null, missingViews: [], nextUpdateIso: null },
    claimUrl: "/sign-in?claim=owner-fixture", sceneViewUrl: "https://scene.example.test/view/owner-scene",
  } }));
  await page.goto("/capture-upload/owner-fixture");
  await expect(page.getByText("The simulation of your site is ready. Nothing is needed from you.")).toBeVisible();
  const optionalAccount = page.locator("summary").getByText("Save to my account", { exact: true });
  await expect(optionalAccount).toBeVisible();
  await expect(page.getByRole("link", { name: "Save to my account", exact: true })).toBeHidden();
  await expect(page.getByRole("link", { name: "View the simulation of your site" })).toHaveAttribute("href", "https://scene.example.test/view/owner-scene");
  await optionalAccount.click();
  await expect(page.getByRole("link", { name: "Save to my account", exact: true })).toHaveAttribute("href", "/sign-in?claim=owner-fixture");
  expect(mutations).toEqual([]);
});
