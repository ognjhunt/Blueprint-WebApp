import { test, expect } from "@playwright/test";
import { pickSitePlace } from "./helpers/sitePlace";
for (const width of [1440, 390]) {
  test(`saved site job offers optional account setup at ${width}px`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 1000 });
    const mutations: string[] = [], errors: string[] = [], intakeBodies: Record<string, unknown>[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await context.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      const send = (json: unknown, status = 200) => route.fulfill({ json, status });
      if (url.origin !== new URL(baseURL!).origin) return send({});
      if (url.pathname === "/api/analytics/ingest") return send({ ok: true });
      if (request.method() !== "GET" && request.method() !== "HEAD") {
        mutations.push(url.pathname);
        if (url.pathname === "/api/inbound-request") {
          const body = request.postDataJSON();
          intakeBodies.push(body);
          return send({ ok: true, requestId: body.requestId, captureUrl: "/capture-upload/fixture.capture", claimUrl: "/claim/fixture.claim" }, 201);
        }
        return send({ error: "Unexpected QA mutation" }, 409);
      }
      if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
      if (url.pathname === "/api/site-claim/fixture.claim") return send({ ok: true, requestId: "fixture-job", alreadyClaimed: false, claimEmail: "qa@example.invalid", siteTermsAcceptedCurrent: true, accountDefaults: { name: "Site operator", organization: "Synthetic QA site" }, site: { siteName: "Synthetic QA site", siteLocation: "Austin, TX", taskStatement: "Pack cartons", qualificationState: "submitted" } });
      if (url.pathname.startsWith("/api/")) return send({ ok: true, captureReceived: false, state: "held", items: [], questions: [] });
      return route.continue();
    });
    await page.goto("/signup/business?buyerType=site_operator");
    await expect(page).toHaveURL(/\/contact\/site-operator$/);
    // Pressing the button with no address asks for the address under its field; no country select (owner, 2026-12-01).
    await page.locator("#start-email").fill("qa@example.invalid");
    await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
    await expect(page.locator("#start-location-error")).toBeVisible();
    await expect(page.locator("#start-region")).toHaveCount(0);
    await expect(page.locator("#start-location")).not.toHaveAttribute("required", "");
    await expect(page.locator("#start-location")).toHaveValue("");
    // The place is required (owner, 2026-11-30; S-7), and its country comes only from the address picked.
    await pickSitePlace(page, "Austin, TX");
    await page.locator("#start-email").fill("qa@example.invalid");
    // The optional sentence confirms the brief at submission (owner direction 2026-11-11).
    if (!await page.locator("#start-task").isVisible()) await page.getByText("Add details", { exact: true }).click(); await page.locator("#start-task").fill("Pack cartons");
    await expect(page.locator("#start-company")).toHaveCount(0);
    await expect(page.locator("#start-password")).toHaveCount(0);
    await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
    // Posted (owner, 2026-11-29): the job page opens on its quick taps. An account stays optional: no account step comes
    // before the job, and the private claim link (from the job page's settings) opens the optional account form.
    await expect(page).toHaveURL(/\/capture-upload\/fixture\.capture\?step=taps$/);
    expect(mutations).toEqual(["/api/inbound-request"]);
    expect(intakeBodies).toEqual([expect.objectContaining({ siteName: "Austin, TX", siteLocation: "Austin, TX", captureRegion: "us", accountSignup: false,
      // Pressing "Post my job" confirms the job, under the line it was pressed under (owner, 2026-12-01).
      taskStatement: "Pack cartons", taskConfirmation: { granted: true, statementVersion: "2026-11-29.v7" },
      descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" } })]);
    await page.goto("/claim/fixture.claim");
    await expect(page.getByRole("heading", { name: "Keep track of Synthetic QA site.", exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: /^Email/ })).toHaveValue("qa@example.invalid");
    await expect(page.getByRole("textbox", { name: /^Email/ })).toHaveAttribute("readonly", "");
    await expect(page.locator("#claim-password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByText(/Set up your (workspace|account)|Await approval|Request an invitation/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// A link that carries the job (owner, 2026-12-05): `?job=<words>` opens the form with the words in the box, said to be
// from the link. The person changes what is wrong and presses the button themselves; their own words outlive a reload.
test("a link that carries the job fills the description box, and the person posts it", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const errors: string[] = [], intakeBodies: Record<string, any>[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await context.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    const send = (json: unknown, status = 200) => route.fulfill({ json, status });
    if (url.origin !== new URL(baseURL!).origin) return send({});
    if (url.pathname === "/api/analytics/ingest") return send({ ok: true });
    if (request.method() !== "GET" && request.method() !== "HEAD") {
      if (url.pathname !== "/api/inbound-request") return send({ error: "Unexpected QA mutation" }, 409);
      const body = request.postDataJSON();
      intakeBodies.push(body);
      return send({ ok: true, requestId: body.requestId, captureUrl: "/capture-upload/fixture.capture", claimUrl: "/claim/fixture.claim" }, 201);
    }
    if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
    if (url.pathname.startsWith("/api/")) return send({ ok: true, captureReceived: false, state: "held", items: [], questions: [] });
    return route.continue();
  });
  const link = "/contact/site-operator?job=Deburr+machined+aluminum+parts+by+hand%2C+two+shifts&ref=BP-000001";
  await page.goto(link);
  const box = page.locator("#start-task");
  await expect(box).toHaveValue("Deburr machined aluminum parts by hand, two shifts");
  await expect(page.locator("#start-task-from-link")).toHaveText("Filled in from your link. Change anything that isn't right.");
  // Nothing is posted by opening the link.
  expect(intakeBodies).toEqual([]);
  // The person's own words are kept over the link's when the same link is opened again.
  await box.fill("Deburr machined aluminum parts by hand, one shift");
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("bp-site-capture:v1:"))
    .map(key => JSON.parse(localStorage.getItem(key)!).draft?.task))).toContain("Deburr machined aluminum parts by hand, one shift");
  await page.goto(link);
  await expect(box).toHaveValue("Deburr machined aluminum parts by hand, one shift");
  await expect(page.locator("#start-task-from-link")).toHaveCount(0);
  await pickSitePlace(page, "Austin, TX");
  await page.locator("#start-email").fill("qa@example.invalid");
  await page.getByRole("button", { name: "Post my job" }).click();
  await expect(page).toHaveURL(/\/capture-upload\/fixture\.capture\?step=taps$/);
  // One job, in the person's words; the link it came from is kept with it (`context.sourcePageUrl`).
  expect(intakeBodies).toEqual([expect.objectContaining({ taskStatement: "Deburr machined aluminum parts by hand, one shift",
    context: expect.objectContaining({ sourcePageUrl: expect.stringContaining("ref=BP-000001") }) })]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
