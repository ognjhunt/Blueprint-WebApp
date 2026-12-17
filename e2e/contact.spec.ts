import { test, expect } from "@playwright/test";
import { JOB_EXAMPLES, jobExampleHref } from "../client/src/lib/jobExamples";
import { seedCookieConsent } from "./helpers/cookie-consent";
import { mockExternalFonts } from "./helpers/static-assets";
import { pickSitePlace } from "./helpers/sitePlace";

/** The job, described: pressing the button under the one line confirms it (owner, 2026-12-01). */
async function describeTask(page: import("@playwright/test").Page) {
  await page.locator("#start-task").fill("Pick up each packed carton and place it at the end of the table");
}

test.beforeEach(async ({ page }) => {
  await seedCookieConsent({ page });
  await mockExternalFonts({ page });
  await page.route("**/api/csrf", route => route.fulfill({ json: { csrfToken: "e2e-safe-token" } }));
  await page.route("https://photon.komoot.io/**", route => route.fulfill({ json: { features: [] } }));
  // Google's suggestions never leave the browser here: the proxy answers as unconfigured, so Photon (above) is asked.
  await page.route("**/api/location-autocomplete**", route => route.fulfill({ status: 503, json: { code: "not_configured" } }));
  await page.route("**/api/site-worlds/tasks", route => route.fulfill({ json: { items: [], access: { gated: true, status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false } } }));
});

// The private form has a separate development fixture suite in playwright.fixtures.config.ts.
test("production lets a site explore a suggestion and choose private email updates without posting", async ({ page }) => {
  test.skip(process.env.BLUEPRINT_E2E_STATIC !== "1", "Requires the production build.");
  const writes: string[] = [];
  await page.route("**/*", route => {
    const request = route.request();
    if (request.method() !== "GET" || request.url().includes("/api/task-updates/")) {
      writes.push(request.url());
      return route.abort();
    }
    return route.fallback();
  });
  await page.route("**/api/public/job-offers?*", route => route.fulfill({ json: { companies: [] } }));
  await page.goto(jobExampleHref(JOB_EXAMPLES.find(item => item.key === "pack")!));
  await expect(page.getByRole("region", { name: "What robots can do today" })).toContainText("presented item");
  await expect(page.getByRole("button", { name: "Post my job", exact: true })).toBeEnabled();
  await expect(page.getByText("Email me when there’s a match")).toBeEnabled();
  await page.getByText("Email me when there’s a match").click();
  await expect(page.getByLabel("Email for updates")).toBeVisible();
  await page.goto("/post#stop-updates");
  await expect(page.getByRole("button", { name: "Post my job", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Stop code from your email")).toBeVisible();
  expect(writes).toEqual([]);
});

// Walk finding F1 (2026-12-02): a phone on a slow network saw only "Start a job / Loading…" for about 5 s. The form is in
// the prerendered page and is typed in at once; without the page's script nothing can be sent, not even by Enter.
test("prerendered intake can be typed in, and sends nothing while its scripts are unavailable", async ({ page }) => {
  test.skip(process.env.BLUEPRINT_E2E_STATIC !== "1", "Requires the production prerendered HTML.");
  const intakeRequests: string[] = [];
  page.on("request", request => {
    if (/\/api\/(?:inbound-request|workspace\/capture-start|self-capture\/uploads)/.test(request.url()) || request.method() !== "GET") {
      intakeRequests.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.route("**/*", route => route.request().resourceType() === "script"
    ? route.abort()
    : route.continue());
  await page.goto("/contact/site-operator", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("form", { name: "Post a job" })).toBeVisible();
  await expect(page.getByText("Loading…", { exact: true })).toHaveCount(0);
  await page.locator("#start-task").fill("Stack each sealed carton on the pallet by the dock door");
  await page.locator("#start-location").fill("12 Main St, Austin, TX");
  await page.locator("#start-email").fill("site@example.test");
  const post = page.getByRole("button", { name: "Post my job", exact: true });
  await expect(post).toBeVisible();
  await expect(post).toBeDisabled();
  // The form's default button is held, so Enter in a field cannot send it either.
  await page.locator("#start-email").press("Enter");
  await page.waitForTimeout(500);
  expect(intakeRequests).toEqual([]);
  await expect(page).toHaveURL(/\/contact\/site-operator$/);
  await expect(page.locator("#start-task")).toHaveValue("Stack each sealed carton on the pallet by the dock door");
});

// What is typed before the page's script runs is the person's own: it is kept when the script takes the form over and
// checks this browser's saved copy, and it is saved as the draft (walk finding F1).
test("what is typed before the page's script runs is kept and saved once it runs", async ({ page }) => {
  test.skip(process.env.BLUEPRINT_E2E_STATIC !== "1", "Requires the production prerendered HTML.");
  let release!: () => void;
  const released = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/assets/*.js", async route => { await released; await route.continue(); });
  // The page's scripts are held, so the document never finishes loading until they are let go.
  await page.goto("/contact/site-operator", { waitUntil: "commit" });
  await page.locator("#start-task").fill("Stack each sealed carton on the pallet by the dock door");
  await page.locator("#start-location").fill("12 Main St, Austin, TX");
  await page.locator("#start-email").fill("site@example.test");
  release();
  await expect(page.getByRole("button", { name: "Post my job", exact: true })).toBeEnabled();
  await expect(page.locator("#start-task")).toHaveValue("Stack each sealed carton on the pallet by the dock door");
  await expect(page.locator("#start-location")).toHaveValue("12 Main St, Austin, TX");
  await expect(page.locator("#start-email")).toHaveValue("site@example.test");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("bp-site-capture:v1:anonymous:default") ?? "null")?.draft))
    .toMatchObject({ task: "Stack each sealed carton on the pallet by the dock door", location: "12 Main St, Austin, TX", email: "site@example.test" });
  await page.unroute("**/assets/*.js");
  await page.reload();
  await expect(page.locator("#start-task")).toHaveValue("Stack each sealed carton on the pallet by the dock door");
  await expect(page.locator("#start-email")).toHaveValue("site@example.test");
});

// Bare bones (owner, 2026-11-11; describe first, 2026-11-29): the job described, where the job is and an email, with no
// video field (a video is added on the job page); "Post my job" follows them, and the optional details open in place.
// Owner, 2026-11-30 ("the site should be able to be as descriptive as possible"): the description box grows with the text.
// Owner, 2026-11-30 (friction audit S2-8): what helps opens from one quiet line under it and the empty box is three
// lines, so the first screen at 390 x 844 holds the description, the place, the email and "Post my job"
// (e2e/site-journey-fold-390.spec.ts measures it).
test("phone: the first screen holds the description box; the estimate, then the place, the email and the button follow; no video", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contact/site-operator", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
  const post = page.getByRole("button", { name: "Post my job", exact: true });
  await expect(post).toBeVisible();
  // The description box, three lines tall when empty, is on the first screen, and so are the email and the button.
  await expect.poll(async () => {
    const box = await page.locator("#start-task").boundingBox();
    return box ? box.y + box.height : Infinity;
  }).toBeLessThan(844);
  const lines = await page.locator("#start-task").evaluate(element => {
    const style = getComputedStyle(element);
    return (element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight);
  });
  expect(lines).toBeGreaterThanOrEqual(2.9);
  // Owner, 2026-12-16 (the approved mockup): the estimate and the companies come before the address, the email and the
  // button, so those are no longer on the first screen; they come in that order further down.
  const email = await page.locator("#start-email").boundingBox();
  const button = await post.boundingBox();
  const estimate = await page.getByRole("heading", { name: "Estimate your savings" }).boundingBox();
  expect(estimate!.y).toBeLessThan(email!.y);
  expect(email!.y).toBeLessThan(button!.y);
  await expect(page.locator("#start-footage")).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: /I have a video|Send video|Next: film the job/ })).toHaveCount(0);
  // The site's street address (owner, 2026-12-01).
  await expect(page.getByRole("combobox", { name: "Site address" })).toBeVisible();
  await expect(page.locator("#start-location")).toHaveAttribute("placeholder", "Street address");
  // "What helps" and "Add more about the job" are Bench's accordion rows (2026-12-11): no text underline (one that broke
  // under a descender was the owner's complaint, 2026-12-01), a rule above and below the row, and "+" at its right.
  // "Add more about the job" is there once the box has words (first-yes design, 3 and 11).
  await describeTask(page);
  await expect(page.locator(".dj-describe-more > summary")).toHaveCount(2);
  for (const summary of await page.locator(".dj-describe-more > summary").all()) {
    expect(await summary.evaluate(element => { const style = getComputedStyle(element);
      const rule = getComputedStyle(element.parentElement!);
      return { line: style.textDecorationLine, display: style.display, marker: getComputedStyle(element, "::after").content,
        rule: rule.borderBottomWidth }; }))
      .toEqual({ line: "none", display: "flex", marker: '"+"', rule: "1px" });
  }
  // On a phone the two rows are stacked, a full row each, and each title is on one line (2026-12-15: "Add more about the job"
  // wrapped when the rows sat side by side, half the width each).
  const rows = await page.locator(".dj-describe-more > summary").evaluateAll(summaries => {
    const links = summaries[0].closest(".dj-describe-links")!.getBoundingClientRect();
    return { links: links.width, boxes: summaries.map(summary => { const box = summary.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, width: box.width, height: box.height }; }) };
  });
  expect(rows.boxes[1].top).toBeGreaterThanOrEqual(rows.boxes[0].bottom - 1);
  for (const box of rows.boxes) {
    expect(Math.abs(box.width - rows.links)).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(46 + 2);
  }
  await expect(page.locator("#start-email")).toBeVisible();
  // The job is asked on the screen itself (owner, 2026-11-20); the rest waits in the optional details. No success
  // question and no robot tiles on the form (first-yes design, 3 and 11).
  await expect(page.locator("#start-task")).toBeVisible();
  await expect(page.locator("#start-success")).toHaveCount(0);
  await expect(page.locator("#start-robots")).toHaveCount(0);
  await expect(page.locator("#start-detail-unusual")).toBeHidden();
  // The optional details open in place, a drop-down on the same screen and address (owner, 2026-11-12).
  await page.getByText("Add more about the job", { exact: true }).click();
  await expect(page.locator("#start-detail-unusual")).toBeVisible();
  await expect(page.locator("#start-dates-start")).toBeVisible();
  await expect(page).toHaveURL(/\/contact\/site-operator$/);
  await expect(page.getByRole("heading", { level: 1, name: "Check your job" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Site address" })).toBeVisible();
  await page.getByText("Add more about the job", { exact: true }).click();
  await expect(page.locator("#start-detail-unusual")).toBeHidden();
  await expect(page.locator("#start-task")).toBeVisible();
  await expect(page.locator("#gate-sceneStability")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("capture takes the country only from a picked address, asks to choose a typed one, and keeps non-US filming held", async ({ page }) => {
  const submissions: any[] = [];
  await page.route("**/api/inbound-request", route => {
    submissions.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { ok: true, requestId: "captured", captureUrl: null } });
  });
  await page.goto("/contact/site-operator", { waitUntil: "domcontentloaded" });
  await describeTask(page);
  await page.locator("#start-location").fill("Berlin");
  await page.locator("#start-email").fill("owner@example.test");
  // Typed text never gives a country (owner, 2026-12-01: no country select): with suggestions for it, the press asks for
  // one from the list, under the field, which takes focus with the suggestions open, and nothing is sent.
  await page.route("https://photon.komoot.io/**", route => route.fulfill({ json: { features: [{ properties: {
    name: "Berlin", type: "city", country: "Germany", countrycode: "DE" } }] } }));
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
  await expect(page.locator("#start-location-error")).toHaveText("Choose your address from the list, or add its state and ZIP code.");
  await expect(page.locator("#start-location")).toBeFocused();
  await expect(page.getByRole("listbox", { name: "Location suggestions" })).toBeVisible();
  await expect(page.locator("#start-region")).toHaveCount(0);
  await expect(page.locator("#start-location")).not.toHaveAttribute("required", "");
  expect(submissions).toHaveLength(0);
  // The place is required (owner, 2026-11-30; S-7): cleared, it is asked for under its field and nothing is sent.
  await page.locator("#start-location").fill("");
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
  await expect(page.locator("#start-location-error")).toHaveText("Add the site's address.");
  await expect(page.locator("#start-location")).toBeFocused();
  expect(submissions).toHaveLength(0);
  await pickSitePlace(page, "Berlin", { country: "DE" });
  await expect(page.locator("#start-region")).toHaveCount(0);
  await page.getByRole("button", { name: "Save my job", exact: true }).click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).toMatchObject({ buyerType: "site_operator", siteLocation: "Berlin", captureRegion: "non_us", siteTaskGates: {}, consentAttestation: null,
    // "Save my job" under the outside-US line confirms the job, recorded under that line's version (owner, 2026-12-01).
    taskConfirmation: { granted: true, statementVersion: "2026-11-30.v9" } });
  await expect(page.getByRole("heading", { name: "Your job is saved.", exact: true })).toBeVisible();
  await expect(page.getByText("Deployment companies can't see your job: for now we list only jobs from sites in the United States.", { exact: true })).toBeVisible();
  await expect(page.getByText(/We will reply/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the camera" })).toHaveCount(0);
});

// Sharing is the service (2026-11-12): one plain line under the button says the job is shared with approved deployment
// companies. Since 2026-11-29 a job is posted from its description: the line is description authority v7, recorded with
// no recording grant (a video's own agreement is given on the job page when one is added). No share box.
test("posting shows the v11 sharing line, the rest one tap away, no share box, and records v11 with no recording grant", async ({ page }) => {
  const submissions: any[] = [];
  await page.route("**/api/inbound-request", route => {
    submissions.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { ok: true, requestId: "captured", captureUrl: null } });
  });
  await page.goto("/contact/site-operator", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("button", { name: "Post my job", exact: true });
  await expect(page.getByText("By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on our public jobs page, without your business's name, address or contact details.", { exact: true }).filter({ visible: true })).toHaveCount(1);
  // Nothing about filming is agreed at posting: no recording line, no video field.
  await expect(page.getByText(/By sending, you agree|allowed to film/)).toHaveCount(0);
  await expect(page.locator("#start-footage")).toHaveCount(0);
  await expect(page.locator("#start-rights")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /share an anonymised summary/ })).toHaveCount(0);
  // The rest of what pressing agrees to opens in place under the line (owner, 2026-11-12); the button stays put.
  await page.getByText("What you're agreeing to", { exact: true }).click();
  await expect(page.getByText("We share your name, address and contact details only with a company you agree to meet.", { exact: false })).toBeVisible();
  // The job's confirmation has no line of its own (owner, 2026-12-01): pressing under the one line confirms it.
  await expect(page.getByText(/Typing it confirms|Your description of the job|This is the job I want deployment companies to look at/)).toHaveCount(0);
  await expect(page.getByText("Only upload a video you may share.", { exact: false })).toHaveCount(0);
  await expect(page).toHaveURL(/\/contact\/site-operator$/);
  await expect(start).toBeVisible();
  await pickSitePlace(page, "Austin, TX");
  await page.locator("#start-email").fill("owner@example.test");
  await describeTask(page);
  await start.click();
  await expect.poll(() => submissions.length).toBe(1);
  expect(submissions[0]).toMatchObject({ captureRegion: "us", hasExistingFootage: false, descriptionOnly: true,
    descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null,
    taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" } });
  expect(submissions[0]).not.toHaveProperty("publicTaskListing");
});

// Bench's Get access to jobs (2026-12-11): the company application beside the intro, and "‹ Find jobs" back to its place on
// Find jobs.
test("robot teams get the application before approval, and the way back to it on Find jobs, without seeing private jobs", async ({ page }) => {
  await page.goto("/contact/robot-team");
  await expect(page.getByRole("form", { name: "Deployment company access request" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Find jobs", exact: true })).toHaveAttribute("href", "/jobs#partner-application");
  await expect(page.getByRole("form", { name: "Early access application" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Find jobs" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Post a job", exact: true })).toBeVisible();
});

test("the retired duplicate intake joins the capture flow and preserves context", async ({ page }) => {
  await page.goto("/app/tasks/new?source=workspace");
  await expect(page).toHaveURL(/\/post\?source=workspace/);
  await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
});
