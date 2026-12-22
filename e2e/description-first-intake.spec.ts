import { test, expect, devices, type Locator, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import { pickSitePlace } from "./helpers/sitePlace";

const OFFERED_PLACE = "Columbus, OH";
const topOf = (field: Locator) => field.evaluate(element => element.getBoundingClientRect().top);

/** The post form with a job described and its offers asked for; `load` lets them in, and waits until they are drawn. */
async function openWithOffersHeld(page: Page, offers: "a company" | "no company") {
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname.startsWith("/api/"), async route => {
    const url = new URL(route.request().url());
    const send = (json: object) => route.fulfill({ json });
    if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
    if (url.pathname === "/api/location-autocomplete") return send({ suggestions: [
      { label: OFFERED_PLACE, placeId: "synthetic-site-place", mainText: OFFERED_PLACE, secondaryText: "" }] });
    if (url.pathname === "/api/location-autocomplete/country") return send({ countryCode: "US", city: null, state: null });
    if (url.pathname !== "/api/public/job-offers") return send({});
    await held;
    return send({ companies: offers === "no company" ? [] : [{ slug: "c-0123456789abcdef0123", name: "Fixture Stacking",
      robots: ["arm"], pastWorkOfKind: 0, offer: { kinds: [url.searchParams.get("kind")],
        limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
        terms: { sitePays: { kind: "by_robot", setUp: 200 }, fleet: [{ kind: "arm", rates: { hour: 18 } }],
          itemsPerHour: 60, siteProvides: [], afterPilot: "subscription" } } }] });
  });
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Move sealed cartons from a conveyor onto a pallet.");
  const companies = page.locator(".dj-companies-section");
  await expect(companies).toContainText("Loading the companies");
  const height = () => companies.evaluate(element => element.clientHeight);
  const load = async () => {
    const before = await height();
    release();
    await expect(companies).toContainText(offers === "no company" ? "Not on Fullshift yet" : "Fixture Stacking");
    expect(await height() - before).toBeGreaterThan(100);
  };
  return { companies, load };
}

for (const device of ["desktop", "mobile"] as const) {
  test.describe(device, { tag: "@posting" }, () => {
    if (device === "mobile") {
      const { defaultBrowserType: _browser, ...mobile } = devices["iPhone 13"];
      test.use(mobile);
    } else test.use({ viewport: { width: 1440, height: 1000 } });

    // Posted from its description (owner, 2026-11-29): a lost response is recovered on the three-field form, the same
    // body is resent byte for byte, and the recovered job opens its job page (no quick taps on a recovery).
    test("recovers a posted job after a lost response", async ({ page, context, baseURL }) => {
      const token = "synthetic-description-only";
      const bodies: string[] = [];
      await context.route("**/*", async route => {
        const request = route.request();
        const url = new URL(request.url());
        const send = (json: object, status = 200) => route.fulfill({ status, json });
        if (url.origin !== new URL(baseURL!).origin) return send({});
        if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
        if (url.pathname === "/api/inbound-request" && request.method() === "POST") {
          bodies.push(request.postData()!);
          if (bodies.length === 1) return send({ message: "The response was lost." }, 503);
          return send({ ok: true, captureUrl: `/capture-upload/${token}` }, 201);
        }
        if (url.pathname.startsWith("/api/")) return send({});
        return route.continue();
      });

      await page.goto("/contact/site-operator");
      const save = page.getByRole("button", { name: "Post my job", exact: true });
      // No line under the heading (owner, 2026-12-01): the fields say what the form asks.
      await expect(page.getByText(/No video needed/)).toHaveCount(0);
      await expect(page.locator("#start-footage")).toHaveCount(0);
      await pickSitePlace(page, "Austin");
      await page.getByRole("textbox", { name: "Your email" }).fill("qa@example.invalid");
      await page.getByLabel("Describe the job").fill("Move cartons from a conveyor onto a pallet.");
      await save.click();
      await expect(page.getByText("The response was lost.", { exact: true })).toBeVisible();
      await page.reload();
      await page.getByRole("button", { name: "Recover saved job" }).click();

      await expect(page).toHaveURL(`/capture-upload/${token}`);
      expect(bodies).toHaveLength(2);
      expect(bodies[1]).toBe(bodies[0]);
      expect(JSON.parse(bodies[0])).toMatchObject({
        // Pressing "Post my job" under the one line confirms the job, recorded under that line's version (owner, 2026-12-01).
        taskStatement: "Move cartons from a conveyor onto a pallet.", taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" },
        siteLocation: "Austin", captureRegion: "us", descriptionOnly: true,
        descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null, hasExistingFootage: false,
      });
    });

    // Owner's goal, 2026-12-06: the tag a site arrived with (`ref`, utm source, medium and campaign) reaches the posted
    // job. With the tab storage off (the default, until the Privacy Policy names it) the home page's own link carries the
    // tags in its address to the form, nothing is written to the browser, and no referring site is read.
    test("keeps the tag the site arrived with, from the home page to the posted job", async ({ page, context, baseURL }) => {
      const bodies: Record<string, any>[] = [];
      await context.route("**/*", async route => {
        const request = route.request(), url = new URL(request.url());
        const send = (json: object, status = 200) => route.fulfill({ status, json });
        if (url.origin !== new URL(baseURL!).origin) return send({});
        if (url.pathname === "/api/location-autocomplete") return send({ suggestions: [
          { label: "12 Main St, Austin, TX 78701, USA", placeId: "synthetic-site-place", mainText: "12 Main St", secondaryText: "Austin, TX 78701, USA" },
        ] });
        if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
        if (url.pathname === "/api/inbound-request" && request.method() === "POST") {
          bodies.push(request.postDataJSON());
          return send({ ok: true, captureUrl: "/capture-upload/synthetic-tagged" }, 201);
        }
        if (url.pathname.startsWith("/api/")) return send({});
        return route.continue();
      });
      await page.goto("/?ref=Robot-Week&utm_source=newsletter&utm_medium=email&utm_campaign=dec&job=private-value", {
        referer: "https://news.example/some/path?id=9" });
      // The header's "Post a job" carries the tags (an empty hero box stays on the home page, owner 2026-12-17).
      await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Post a job" }).click();
      await expect(page).toHaveURL(/\/post\?ref=robot-week&utm_source=newsletter&utm_medium=email&utm_campaign=dec$/);
      // An example button fills the box, and Continue (2026-12-10: the hero's box, to /post) hands the words over in the
      // history state beside the tags, not in the address; the job is the box's,
      // never the arriving address's.
      await page.goBack();
      const hero = page.locator("main .pp-hero");
      await hero.getByRole("button", { name: "Pack orders" }).click();
      await hero.getByRole("button", { name: "Check my job" }).click();
      await expect(page).toHaveURL(/\/post\?ref=robot-week&utm_source=newsletter&utm_medium=email&utm_campaign=dec$/);
      await expect(page.locator("#start-task")).toHaveValue("Pick the items for each order from bins and pack them into a box or mailer bag. We have a backlog at peak and want to handle orders faster.");
      expect(page.url()).not.toContain("private-value");
      expect(await page.evaluate(() => JSON.stringify(Object.keys(sessionStorage)))).not.toContain("arrivalSource");
      await page.getByRole("button", { name: "Post a job", exact: true }).click();
      await expect(page.locator("#start-post-heading")).toBeFocused();
      // This scenario checks attribution. Use a complete typed address so it does not
      // depend on an open suggestion list during navigation. Both providers are exercised below.
      const address = "12 Main St, Austin, TX 78701";
      await page.locator("#start-location").fill(address);
      await page.getByRole("textbox", { name: "Your email" }).fill("qa@example.invalid");
      await page.getByLabel("Describe the job").fill("Move cartons from a conveyor onto a pallet.");
      await page.getByRole("button", { name: "Post my job", exact: true }).click();
      await expect.poll(() => bodies.length).toBe(1);
      expect(bodies[0].siteLocation).toBe(address);
      expect(bodies[0].captureRegion).toBe("us");
      expect(bodies[0].context.arrivalSource).toEqual({ ref: "robot-week", utmSource: "newsletter", utmMedium: "email", utmCampaign: "dec" });
      expect(JSON.stringify(bodies[0].context.arrivalSource)).not.toMatch(/private-value|some\/path|id=9/);
    });

    for (const source of ["google_places", "photon"] as const) {
      // The picked place's structured parts, from the provider (mocked), survive a reload of the draft and a retry after
      // a refused send; typing over the picked place drops them.
      test(`sends a picked place's city, state and country, never typed text (${source})`, async ({ page, context, baseURL }) => {
        const bodies: Record<string, unknown>[] = [];
        let refuseNext = true;
        await context.route("**/*", async route => {
          const request = route.request(), url = new URL(request.url());
          const send = (json: object, status = 200) => route.fulfill({ status, json });
          if (url.hostname === "photon.komoot.io" && url.pathname === "/api/") {
            return send({ features: source === "photon" ? [{ properties: { housenumber: "12", street: "Main Street", city: "Austin",
              type: "house", state: "Texas", country: "United States", countrycode: "us", postcode: "78701" } }] : [] });
          }
          if (url.origin !== new URL(baseURL!).origin) return send({});
          if (url.pathname === "/api/location-autocomplete") {
            return source === "photon" ? send({ code: "not_configured" }, 503)
              : send({ suggestions: [{ label: "12 Main St, Austin, TX 78701, USA", placeId: "ChIJfixtureAustin", mainText: "12 Main St",
                secondaryText: "Austin, TX 78701, USA" }] });
          }
          if (url.pathname === "/api/location-autocomplete/country") return send({ countryCode: "US", city: "Austin", state: "Texas" });
          if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
          if (url.pathname === "/api/inbound-request" && request.method() === "POST") {
            bodies.push(request.postDataJSON());
            if (refuseNext) { refuseNext = false; return send({ message: "Synthetic refusal." }, 400); }
            return send({ ok: true, captureUrl: "/capture-upload/synthetic-place" }, 201);
          }
          if (url.pathname.startsWith("/api/")) return send({});
          return route.continue();
        });
        // A street address (owner, 2026-12-01), shown as the provider labels it.
        const label = source === "photon" ? "12 Main Street, Austin, Texas, United States" : "12 Main St, Austin, TX 78701, USA";
        const pick = async () => {
          await page.locator("#start-location").fill("12 Mai");
          await page.getByRole("option", { name: /^12 Main/ }).first().click();
          await expect(page.locator("#start-location")).toHaveValue(label);
          await expect(page.locator("#start-region")).toHaveCount(0);
        };
        const save = () => page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();

        await page.goto("/contact/site-operator");
        await expect(page.getByRole("button", { name: "Post my job", exact: true })).toBeEnabled();
        await page.locator("#start-task").fill("Move sealed cartons from a conveyor onto a pallet.");
        await page.locator("#start-email").fill("qa@example.invalid");
        // Typing over a picked place drops its country and parts: the press asks for an address from the list, with the
        // suggestions for the typed text open under the field, and sends nothing (owner, 2026-12-01: no country select).
        await pick();
        await page.locator("#start-location").fill("Acme Foods, 12 Main Street, Austin");
        await save();
        await expect(page.locator("#start-location-error")).toHaveText("Choose your address from the list, or add its state and ZIP code.");
        await expect(page.locator("#start-location")).toBeFocused();
        await expect(page.getByRole("listbox", { name: "Location suggestions" })).toBeVisible();
        await expect(page.locator("#start-region")).toHaveCount(0);
        expect(bodies).toHaveLength(0);

        // Picked again, then the page reloads: the saved draft keeps the place and its parts. The draft is saved
        // under a cross-tab lock, after the pick, so the reload waits for the saved copy to hold the pick.
        await pick();
        await expect.poll(() => page.evaluate(() => {
          const draft = JSON.parse(localStorage.getItem("bp-site-capture:v1:anonymous:default") ?? "null")?.draft;
          return draft ? { location: draft.location, placeParts: Boolean(draft.placeParts) } : null;
        })).toEqual({ location: label, placeParts: true });
        await page.reload();
        await expect(page.locator("#start-location")).toHaveValue(label);
        await expect(page.locator("#start-region")).toHaveCount(0);
        refuseNext = true;
        await save();
        await expect(page.getByText("Synthetic refusal.", { exact: true })).toBeVisible();
        // A retry after a refused send sends the same parts.
        await save();
        await expect.poll(() => bodies.length).toBe(2);
        for (const body of bodies) {
          expect(body).toMatchObject({ siteLocation: label, captureRegion: "us" });
          expect(body.siteLocationMetadata).toEqual({ source, city: "Austin", state: "Texas", country: "US" });
        }
        // The street address is the site's own (siteLocation); its parts never carry the street or postcode, and nothing
        // sends a place id or coordinates.
        expect(JSON.stringify(bodies.map(body => body.siteLocationMetadata))).not.toMatch(/78701|Main/);
        expect(JSON.stringify(bodies)).not.toMatch(/ChIJfixtureAustin|"lat"|"lng"|formattedAddress|postalCode/);
      });
    }

    // Owner direction 2026-11-11: a typed sentence, in the site's words, confirms the brief when it is submitted. Since
    // 2026-11-29 (owner: the video is optional) the job is posted from it under v7, and the video is added from the job
    // page under its own agreement (recording v6, "Agree and continue").
    // The suggestions close on any scroll of the page, so a list that opened below the screen's edge closed as it was
    // scrolled to and could not be picked (stress test 2026-12-03: WebKit as an iPhone, a long description above the
    // field). It opens in view instead.
    test("the place suggestions open in view under a field at the screen's bottom edge", async ({ page }) => {
      const label = "Columbus, OH";
      const details: string[] = [];
      await page.route(url => url.pathname === "/api/location-autocomplete", route => route.fulfill({ json: { suggestions: [
        { label, placeId: "synthetic-site-place", mainText: label, secondaryText: "" }] } }));
      await page.route(url => url.pathname === "/api/location-autocomplete/country", route => {
        details.push(route.request().url());
        return route.fulfill({ json: { countryCode: "US", city: null, state: null } });
      });
      await page.goto("/contact/site-operator");
      const field = page.locator("#start-location");
      // The field's lower edge on the screen's lower edge, as a phone's keyboard or a long description leaves it.
      const { width, height } = page.viewportSize()!;
      const fieldBottom = await field.evaluate(element => element.getBoundingClientRect().bottom + window.scrollY);
      if (fieldBottom < height) await page.setViewportSize({ width, height: Math.floor(fieldBottom) });
      await field.evaluate(element => element.scrollIntoView({ block: "end" }));
      const screenBottom = page.viewportSize()!.height;
      expect(await field.evaluate(element => element.getBoundingClientRect().bottom)).toBeGreaterThan(screenBottom - 2);
      await field.fill(label);
      const option = page.getByRole("listbox", { name: "Location suggestions" }).getByRole("option").first();
      await expect(option).toBeInViewport({ ratio: 1 });
      await expect(field).toBeInViewport({ ratio: 1 });
      await option.click();
      await expect.poll(() => details.length).toBe(1);
      await expect(field).toHaveValue(label);
    });

    // The offers above the post panel come after the page is in use: they are asked for once the description names the
    // work. As they came in they pushed the address box down, off a phone's screen, while it was typed in (2026-12-21).
    for (const { offers, top } of [
      { offers: "a company", top: "the offers" }, { offers: "no company", top: "the offers" },
      // Here the browser holds the page in place by itself, so nothing may be corrected twice.
      { offers: "no company", top: "the address box" },
    ] as const) {
      test(`the address box stays where it is as ${offers} loads above it, with ${top} at the top of the screen`, async ({ page }) => {
        if (device === "desktop") await page.setViewportSize({ width: 1280, height: 850 });
        const { companies, load } = await openWithOffersHeld(page, offers);
        const field = page.locator("#start-location");
        await field.click();
        await (top === "the offers" ? companies : field).evaluate(element =>
          window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - 40, behavior: "instant" }));
        await field.fill(OFFERED_PLACE);
        const option = page.getByRole("listbox", { name: "Location suggestions" }).getByRole("option").first();
        await expect(option).toBeInViewport({ ratio: 1 });
        const before = await topOf(field);
        await load();
        expect(Math.abs(await topOf(field) - before)).toBeLessThanOrEqual(1);
        // The suggestions stay open with it, and one can be picked.
        await expect(field).toBeFocused();
        await option.click();
        await expect(field).toHaveValue(OFFERED_PLACE);
      });
    }

    test("the email box for updates stays where it is as the offers load above it", async ({ page }) => {
      if (device === "desktop") await page.setViewportSize({ width: 1280, height: 850 });
      const { load } = await openWithOffersHeld(page, "no company");
      await page.locator("#request-updates").click();
      const field = page.getByRole("textbox", { name: "Email for updates" });
      await expect(field).toBeFocused();
      await expect(field).toBeInViewport({ ratio: 1 });
      const before = await topOf(field);
      await load();
      expect(Math.abs(await topOf(field) - before)).toBeLessThanOrEqual(1);
    });

    test("capture setup takes the typed task, posts the job, then adds the video from the job page", async ({ page, context, baseURL }, testInfo) => {
      const token = "synthetic-description-owner";
      const mutations: Array<{ path: string; body: any }> = [];
      const errors: string[] = [];
      let recordingGranted = false;
      page.on("pageerror", error => errors.push(error.message));
      await context.addInitScript(() => {
        if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new Error("QA prohibits opening a camera"); };
      });
      await context.route("**/*", async route => {
        const request = route.request(), url = new URL(request.url());
        const send = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
        if (url.origin !== new URL(baseURL!).origin) return send({});
        if (url.pathname === "/api/analytics/ingest") return send({ ok: true });
        if (request.method() !== "GET" && request.method() !== "HEAD") {
          const body = request.postDataJSON();
          mutations.push({ path: url.pathname, body });
          if (url.pathname === "/api/inbound-request") return send({ ok: true, requestId: body.requestId, captureUrl: `/capture-upload/${token}` }, 201);
          if (url.pathname === `/api/self-capture/uploads/${token}/recording-consent`) {
            recordingGranted = true;
            return send({ ok: true });
          }
          return send({ error: "Unexpected mutation blocked by QA" }, 409);
        }
        if (url.pathname === "/api/csrf") return send({ csrfToken: "synthetic-csrf" });
        if (url.pathname === `/api/site-task-brief/${token}`) return send({ ready: true, scope: "owner", account: null,
          brief: { summary: "Move sealed cartons from a conveyor onto a pallet.", captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: null } });
        if (url.pathname === `/api/self-capture/uploads/${token}/status`) return send({ ok: true, state: recordingGranted ? "ready" : "held",
          recordingConsentAvailable: !recordingGranted, captureReceived: false, uploadState: "not_received", accepts: ["mov", "mp4"],
          detail: "Confirm recording permission before adding footage.", holdReason: "recording_consent_required", blockers: [], openQuestions: [] });
        // The posted job as its own page reads it: a described job, posted as it is saved (owner, 2026-12-02).
        if (url.pathname === `/api/site-task-brief/${token}/status`) return send({ ok: true, scope: "owner", captureReceived: false,
          status: { decision: "confirm_brief", headline: "Check your job brief.", operatorAction: "Review your job brief.", missingViews: [], nextUpdateIso: null },
          companyStatus: { sharing: { state: "not_shared" }, described: { posted: true, listed: true, unproven: true, askers: 0 } } });
        if (url.pathname.startsWith("/api/")) return send({ ok: true, items: [], questions: [] });
        return route.continue();
      });
      const output = process.env.DESCRIPTION_INTAKE_QA_OUTPUT || testInfo.outputDir;
      await fs.mkdir(output, { recursive: true });
      const shot = async (name: string) => {
        const path = `${output}/${device}-${name}.png`;
        await page.screenshot({ path, fullPage: true });
        await testInfo.attach(`${device}-${name}`, { path, contentType: "image/png" });
      };
      await page.goto("/contact/site-operator");
      await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
      await expect(page.locator("#start-task")).toBeAttached();
      // No video on the start form (owner, 2026-11-29): the v11 sentence sits under "Post my job".
      await expect(page.locator("#start-footage")).toHaveCount(0);
      await expect(page.getByText("By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on our public jobs page, without your business's name, address or contact details.", { exact: true })).toBeVisible();
      await shot("intake");
      // Nothing is sent without the description, the place and the email.
      await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
      expect(mutations).toHaveLength(0);
      await page.locator("#start-task").fill("Move sealed cartons from a conveyor onto a pallet.");
      await expect(page.getByRole("checkbox", { name: "This is the job I want deployment companies to look at.", exact: true })).toHaveCount(0);
      // No line of its own asks to be agreed to (owner, 2026-12-01): the press under the one line confirms the job.
      await expect(page.getByText(/Typing it confirms|This is the job I want deployment companies to look at/)).toHaveCount(0);
      // Typed text is never read for a country (the privacy gate): the address is picked (owner, 2026-12-01).
      await pickSitePlace(page, "Austin, TX");
      await page.locator("#start-email").fill("qa@example.invalid");
      await expect(page.locator("#start-rights")).toHaveCount(0);
      await expect(page.locator("#start-region")).toHaveCount(0);
      await page.getByRole("button", { name: "Post my job", exact: true }).click();
      // Posted: the job page opens on its quick taps.
      await expect(page).toHaveURL(`/capture-upload/${token}?step=taps`);
      expect(mutations).toHaveLength(1);
      expect(mutations[0].body).toMatchObject({ taskStatement: "Move sealed cartons from a conveyor onto a pallet.",
        taskConfirmation: { granted: true, statementVersion: "2026-12-15.v11" }, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-12-15.v11" }, consentAttestation: null, hasExistingFootage: false });
      expect(mutations[0].body.matchFee).toBeUndefined();
      // The picked place's own parts only (here its country alone): nothing is taken from free text.
      expect(mutations[0].body.siteLocationMetadata).toEqual({ source: "google_places", country: "US" });
      expect(mutations[0].body).toMatchObject({ siteLocation: "Austin, TX", captureRegion: "us" });
      await page.getByRole("button", { name: "Skip for now", exact: true }).click();
      await page.getByRole("button", { name: "See my job", exact: true }).click();
      await shot("saved");
      // Nothing on the job page says a video is required; the video is one card's press away.
      await expect(page.getByText(/video is required/i)).toHaveCount(0);
      await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
      await expect(page).toHaveURL(`/capture-upload/${token}?step=video`);
      await expect(page.getByText("Check your job brief.", { exact: true })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Your job summary", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Open the camera|Choose or record|Upload a video file/ })).toHaveCount(0);
      await shot("capture-before-permission");
      // Recording statement v8, word for word, above the one button that agrees to it.
      await expect(page.getByText("By continuing, you agree to our Terms and Privacy Policy and confirm you're allowed to film and share this site. We share your job, including this video, the simulation we build from it if a deployment company asks for one, and the city and state it is in, with robot deployment companies we've approved.", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Agree and continue" }).click();
      await expect(page.getByRole("button", { name: /Choose or record a video|Upload a video file/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "Add footage when you are ready (optional)" })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Delivery proposals", exact: true })).toHaveCount(0);
      expect(mutations.map(row => row.path)).toEqual(["/api/inbound-request", `/api/self-capture/uploads/${token}/recording-consent`]);
      expect(mutations[1].body).toEqual({ granted: true, statementVersion: "2026-11-30.v8" });
      expect(errors).toEqual([]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      expect(overflow).toBe(false);
      await shot("capture-after-permission");
      await fs.writeFile(`${output}/${device}-evidence.json`, JSON.stringify({ mockedOnly: true, mutations, errors, overflow }, null, 2));
    });
  });
}
