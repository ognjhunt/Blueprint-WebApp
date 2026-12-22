import { expect, test } from "@playwright/test";
import { pickSitePlace } from "./helpers/sitePlace";

const initialJobWorkflow = () => ({
  schemaVersion: "job_marketplace.v1", revision: "fixture-revision", stage: "job_submitted",
  requirements: { purchaseReadiness: "unsure", jobFrequency: null, requiredOutput: null,
    installationBudget: null, ongoingBudget: null, currentProcessCost: null, targetStartDate: null },
  briefAgreed: false, optionsAssessed: false, reviewRequired: false,
  nextAction: "Review the job brief with Fullshift.", actionOwner: "site",
  review: null,
});

test.skip(process.env.VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH !== "1", "Requires isolated fixture identity");

for (const width of [390, 1440]) {
  test(`invited site return, correction and retry, with no options review or proposal choice at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const unexpected: string[] = [];
    const posts: { path: string; body: Record<string, unknown> }[] = [];
    // The start form's task and box confirm the brief at submission (owner decision 2026-11-07).
    let confirmed = true;
    let confirmedAtSubmission = true;
    let received = false;
    let retried = false;
    let optionsAssessed = false;
    let withdrawn = false;
    let pilotIntent = { pilotConsideration: "subject_to_review", deploymentPath: "multiple_sites" };
    const review = { disposition: "options_identified", summary: "A fixed arm can do the scoped carton transfer in simulation.",
      nextAction: "Fullshift is checking which deployment company can deliver it.", reviewedAtIso: "2026-10-21T00:00:00Z", scopeRevision: "b".repeat(64) };
    const jobWorkflow = () => ({
      ...initialJobWorkflow(), briefAgreed: confirmed, optionsAssessed,
      stage: optionsAssessed ? "options_assessed" : confirmed ? "brief_agreed" : "job_submitted",
      nextAction: optionsAssessed ? review.nextAction : "Review the current job brief.",
      actionOwner: optionsAssessed ? "blueprint" : "site", review: optionsAssessed ? review : null,
    });

    // Every non-loopback request is blocked. Every API request must be named below.
    await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1"
      ? route.continue() : route.fulfill({ status: 204, body: "" }));
    await page.route("**/api/**", async route => {
      const url = new URL(route.request().url());
      // This newer route takes precedence over the catch-all, including external
      // geocoding paths containing /api/. Block those here as well.
      if (url.hostname !== "127.0.0.1") return route.fulfill({ status: 204, body: "" });
      const path = url.pathname;
      const post = route.request().method() === "POST";
      const body = post ? route.request().postDataJSON() : null;
      if (post) posts.push({ path, body });
      if (path === "/api/job-workflow/owner/synthetic-owner" && !post) return route.fulfill({ json: jobWorkflow() });
      if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "synthetic" } });
      if (path === "/api/location-autocomplete" && route.request().method() === "GET") return route.fulfill({ json: { features: [] } });
      if (path === "/api/analytics/ingest") return route.fulfill({ status: 204, body: "" });
      if (path === "/api/workspace/setup") return route.fulfill({ json: { workspaceType: "robot_team" } });
      // The footer asks once whether `/companies` lists a company (`useCompaniesListed`, 2026-12-09): none here.
      // The described carton task looks up the public terms for this kind only.
      if (route.request().method() === "GET" && path === "/api/public/job-offers" && url.search === "?kind=palletizing")
        return route.fulfill({ json: { companies: [] } });
      if (path === "/api/public/companies" && !post) return route.fulfill({ json: { companies: [], total: 0 } });
      if (path === "/api/inbound-request" && post) {
        expect(body).toMatchObject({ descriptionOnly: true, consentAttestation: null, accountSignup: false,
          taskDescription: "Cartons reach the pallet without damage", taskStatement: "Cartons reach the pallet without damage",
          // Pressing "Post my job" confirms the job, under the line it was pressed under (owner, 2026-12-01).
          taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" } });
        return route.fulfill({ json: { ok: true, captureUrl: "/capture-upload/synthetic-owner" } });
      }
      // The owner page reads whether recording permission was withdrawn.
      if (path === "/api/self-capture/uploads/synthetic-owner/withdrawal" && route.request().method() === "GET") return route.fulfill({ json: withdrawn
        ? { ok: true, withdrawn: true, withdrawal: { state: "uploads_stopped_cleanup_pending", requestedAtIso: "2026-10-13T00:00:00.000Z",
          pipelineAcknowledged: false, deletionConfirmed: false, legalHold: false,
          storageDeletion: { state: "pending", deletedObjectCount: 0, lateUploadCheckAtIso: null, completedAtIso: null } } }
        : { ok: true, withdrawn: false } });
      if (path === "/api/self-capture/uploads/synthetic-owner/status") return route.fulfill({ json: {
        ok: true, state: received && !withdrawn ? "ready" : "held", holdReason: "recording_consent_required",
        detail: withdrawn ? "Recording permission was withdrawn; processing is held." : "Confirm recording permission before adding footage.",
        recordingConsentAvailable: !withdrawn && !received, blockers: [], openQuestions: [], accepts: ["mov", "mp4"],
        captureReceived: received, uploadState: received ? retried ? "processing_ready" : "processing_pending" : "not_received",
        processingRetryAvailable: received && !retried && !withdrawn,
      } });
      if (path === "/api/site-task-brief/synthetic-owner") return route.fulfill({ json: {
        ready: received, scope: "owner", account: null, brief: { summary: "Cartons reach the pallet without damage", captureMode: "self_capture",
          proposed: [], unresolved: [], confirmedAtIso: confirmed ? "2026-10-06T00:00:00Z" : null, confirmedAtSubmission,
          confirmedBy: confirmedAtSubmission ? "site-job-0123456789abcdef0123456789abcdef01234567" : "Synthetic site owner",
          successCriteria: { successDefinition: "No damaged carton", successRate: 99, cycleTimeSeconds: 30, unknown: false }, pilotIntent },
      } });
      if (path === "/api/site-task-brief/synthetic-owner/confirm" && post) {
        pilotIntent = body.pilotIntent;
        confirmed = true;
        confirmedAtSubmission = false;
        return route.fulfill({ json: { disposition: "needs_conversation", stage: "description_received",
          nextAction: "Founder reviews the missing physical measurement with the site owner", stillNeeded: ["Physical cycle time"], beforeRecording: [] } });
      }
      if (path === "/api/site-task-brief/synthetic-owner/status") return route.fulfill({ json: {
        captureReceived: received, status: { decision: received ? "footage_received" : "description_received",
          headline: received ? "Video received; physical performance remains uncertain" : "Video needed to assess your job",
          operatorAction: received ? "Founder and site owner agree the next measurement" : "Upload or record the job to continue", nextUpdateIso: null, missingViews: [] },
      } });
      if (path === "/api/self-capture/uploads/synthetic-owner/processing-retry" && post) {
        retried = true;
        return route.fulfill({ json: { ok: true, captureReceived: true, uploadState: "processing_ready", processingRetryAvailable: false } });
      }
      if (path === "/api/task-listings/owner/synthetic-owner") return route.fulfill({ json: {
        listing: null, thumbnailPng: null,
      } });
      // The site sends its video and nothing else, so no item photos, measurements, follow-up questions or readiness
      // report (removed 2026-11-12) are ever read: any such request lands in `unexpected`.
      unexpected.push(`${route.request().method()} ${path}`);
      return route.fulfill({ status: 501, json: { error: "Unmapped fixture API" } });
    });

    await page.goto("/contact/site-operator");
    await page.locator("#start-task").fill("Cartons reach the pallet without damage");
    // Typed text is never read for a country (the privacy gate): the address is picked (owner, 2026-12-01).
    await pickSitePlace(page, "Austin, TX");
    // Posted (owner, 2026-11-29): the form opens the job page itself, on its quick taps when the job is a described one.
    await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
    await expect(page).toHaveURL(/\/capture-upload\/synthetic-owner\?step=taps$/);
    await expect(page.getByRole("region", { name: "Confirm recording permission", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Agree and continue", exact: true })).toBeEnabled();
    await expect(page.getByRole("heading", { name: "Your job summary", exact: true })).toHaveCount(0);
    await expect(page.getByText("Confirm your job description", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add footage when you are ready (optional)", exact: true })).toHaveCount(0);

    // Simulate an actual retained receipt from this existing fixture job. The
    // analyzed brief is reviewed only after video; no real capture or execution occurs.
    received = true;
    await page.reload();
    // Confirmed at submission: no second confirmation is asked for; a correction re-confirms in one click.
    await expect(page.getByText("You confirmed this job when you sent it.", { exact: false })).toBeVisible();
    await expect(page.getByText("Confirm your job description", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Change my job description", exact: true }).click();
    await expect(page.getByRole("button", { name: "This is right — confirm it", exact: true })).toBeVisible();
    await expect(page.locator("#confirm-name")).toHaveValue("");
    await page.getByText("Your recorded deployment preferences", { exact: true }).click();
    await expect(page.getByRole("combobox", { name: /would you consider a deployment/ })).toHaveValue("subject_to_review");
    await page.locator("#confirm-name").fill("Synthetic site owner");
    await page.locator("#pilot-consideration").selectOption("evaluation_only");
    await page.getByRole("button", { name: "This is right — confirm it", exact: true }).click();
    await expect(page.getByText(/Your job description is confirmed\./)).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Change my job description", exact: true }).click();
    await page.getByText("Your recorded deployment preferences", { exact: true }).click();
    await expect(page.locator("#pilot-consideration")).toHaveValue("evaluation_only");
    await page.reload();
    await page.getByRole("button", { name: "Change my job description", exact: true }).click();
    await page.getByText("Your recorded deployment preferences", { exact: true }).click();
    await expect(page.locator("#pilot-consideration")).toHaveValue("evaluation_only");
    await expect(page.locator("#deployment-path")).toHaveValue("multiple_sites");
    expect(posts.filter(entry => /recording-consent|uploads\/synthetic-owner$/.test(entry.path))).toHaveLength(0);

    // The retained video is still available through a processing retry.
    await page.reload();
    await expect(page.getByText("Your video is saved.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toBeHidden();
    await page.getByText("Processing status", { exact: true }).click();
    await page.getByRole("button", { name: "Start processing again", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toHaveCount(0);
    expect(posts.filter(entry => entry.path.endsWith("/processing-retry"))).toHaveLength(1);
    await expect(page.getByText("Video received; physical performance remains uncertain", { exact: true })).toBeVisible();

    // Fullshift's written options review was removed (2026-11-19): even one the server still sent is not shown, and the
    // site is never offered a proposal, booking, outcome or planning-details form.
    optionsAssessed = true;
    await page.reload();
    await expect(page.getByText("Video received; physical performance remains uncertain", { exact: true })).toBeVisible();
    await expect(page.getByText(review.summary, { exact: true })).toHaveCount(0);
    await expect(page.getByText("Planning details", { exact: false })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Delivery proposals", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Choose this/ })).toHaveCount(0);
    await expect(page.getByRole("form", { name: "Pilot outcome" })).toHaveCount(0);
    expect(posts.filter(entry => /\/(select|book|agreement|outcome)$/.test(entry.path))).toHaveLength(0);

    withdrawn = true;
    received = false;
    await page.reload();
    await expect(page.getByText("Recording permission was withdrawn; processing is held.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Start processing again", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Agree and continue", exact: true })).toHaveCount(0);
    expect(unexpected).toEqual([]);
  });
}
