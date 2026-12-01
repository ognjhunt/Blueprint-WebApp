import { test, expect, chromium, type BrowserContext } from "@playwright/test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pickSitePlace } from "./helpers/sitePlace";

/** Real application handlers and Firestore/Storage emulators. No providers or mail. */
// Blueprint filming visits are retired (2026-11-11), so only the phone path remains.
const cases = ["phone"].flatMap(method => ["Austin, TX", "Toronto, Canada"].flatMap(location =>
  ["draft-reload", "lost-response", "saved-reload", "second-tab", "browser-restart"].map(boundary => ({ method, location, boundary }))));
for (const [index, parameters] of cases.entries()) test(`A-J-${String(index + 1).padStart(3, "0")} ${JSON.stringify(parameters)}`, async ({}, testInfo) => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "blueprint-reliability-browser-"));
  const output = process.env.RELIABILITY_A_OUTPUT || "/workspace/reliability-program/A/journeys";
  await mkdir(output, { recursive: true });
  let context: BrowserContext;
  const start = async () => {
    context = await chromium.launchPersistentContext(profile, { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, headless: true, extraHTTPHeaders: { "X-Forwarded-For": `192.0.2.${index + 1}` } });
    // External browser requests are blocked; application API uses real loopback handlers.
    await context.route("**/*", async route => {
      const host = new URL(route.request().url()).hostname;
      if (host !== "127.0.0.1" && host !== "localhost") return route.abort("blockedbyclient");
      return route.continue();
    });
    await context.tracing.start({ screenshots: true, snapshots: true });
    return context.newPage();
  };
  let page = await start();
  let submittedBodies: string[] = [];
  const responseDiagnostics: Array<{ httpStatus: number; message?: string; code?: string }> = [];
  const record = () => {
    page.on("response", async response => {
      if (new URL(response.url()).pathname === "/api/inbound-request") {
        const payload = await response.json().catch(() => ({}));
        responseDiagnostics.push({ httpStatus: response.status(), message: payload.message || payload.error, code: payload.code });
      }
    });
    page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/inbound-request" && request.method() === "POST") {
      submittedBodies.push(request.postData()!);

    }
  });
  };
  record();
  try {
    await page.goto("http://127.0.0.1:4181/contact/site-operator");
    // The optional sentence confirms the brief at submission (owner direction 2026-11-11).
    if (!await page.locator("#start-task").isVisible()) await page.getByText("Add details", { exact: true }).click(); await page.locator("#start-task").fill("Move sealed cartons from the conveyor onto a pallet.");
    await page.locator("#start-location").fill(parameters.location);
    await page.locator("#start-email").fill(`reliability-${index + 1}@example.invalid`);
    // A job is posted from its description (owner, 2026-11-29): the start form has no video field and no method choice.
    await expect(page.locator("#start-footage")).toHaveCount(0);
    if (parameters.boundary === "draft-reload") {
      // The draft is saved under a cross-tab lock, after the typing, so the reload waits for the saved copy to hold
      // what was typed (the same wait as e2e/description-first-intake.spec.ts).
      await expect.poll(() => page.evaluate(() => {
        const draft = JSON.parse(localStorage.getItem("bp-site-capture:v1:anonymous:default") ?? "null")?.draft;
        return draft ? { location: draft.location, email: draft.email } : null;
      })).toEqual({ location: parameters.location, email: `reliability-${index + 1}@example.invalid` });
      await page.reload();
      await expect(page.locator("#start-task")).toHaveValue("Move sealed cartons from the conveyor onto a pallet.");
    }
    if (parameters.boundary === "lost-response") {
      let lost = false;
      await page.route("**/api/inbound-request", async route => {
        if (!lost) {
          lost = true;
          const realResponse = await route.fetch();
          expect(realResponse.ok()).toBe(true);
          // Fault occurs after the actual handler persisted the customer record.
          return route.abort("connectionreset");
        }
        return route.continue();
      });
    }
    await expect(page.locator("#start-email")).toHaveValue(`reliability-${index + 1}@example.invalid`);
    await expect(page.locator("#start-location")).toHaveValue(parameters.location);
    // Typed text is never read for a country (the privacy gate): the address is picked (owner, 2026-12-01).
    await pickSitePlace(page, undefined, { country: parameters.location.startsWith("Austin") ? "US" : "CA" });
    if (!parameters.location.startsWith("Austin")) await expect(page.getByText(/For now we list only jobs from sites in the United States\. You can save your job, but deployment companies won't see it\./)).toBeVisible();
    await page.getByRole("button", { name: parameters.location.startsWith("Austin") ? "Post my job" : "Save my job", exact: true }).click();
    if (parameters.boundary === "lost-response") {
      await expect(page.getByRole("alert")).toContainText("could not reach Blueprint");
      await page.reload();
      // The unacknowledged submission is retained; the form offers to recover
      // that same job (same body, same request id) instead of a fresh start.
      await page.getByRole("button", { name: "Recover saved job", exact: true }).click();
    }
    const canRecord = parameters.location.startsWith("Austin") && parameters.method === "phone";
    // A posted job (in the United States) opens its job page at once: on its quick taps the first time, and plainly when
    // the form recovered or returned to a saved job. A job outside it stays on "Your job is saved." with no job page.
    const jobPage = /^\/capture-upload\/[^/?#]+$/;
    const landedToken = async (firstVisit: boolean) => {
      await page.waitForURL(url => jobPage.test(url.pathname) && url.search === (firstVisit ? "?step=taps" : ""), { timeout: 30_000 });
      return new URL(page.url()).pathname;
    };
    const expectSavedHere = async () => {
      await expect(page.getByRole("heading", { name: "Your job is saved.", exact: true })).toBeVisible();
      await expect(page).toHaveURL(/\/contact\/site-operator$/);
      await expect(page.locator('a[href*="/capture-upload/"]')).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Open my job", exact: true })).toHaveCount(0);
    };
    // Browser storage never keeps the private (bearer) job link, so a fresh form shows the saved job behind "Return to
    // saved job", which replays the same idempotent submission to fetch the link again.
    const returnToSaved = async () => {
      const returnButton = page.getByRole("button", { name: "Return to saved job", exact: true });
      await expect(returnButton).toBeVisible();
      await returnButton.click();
    };
    const target = canRecord ? await landedToken(parameters.boundary !== "lost-response") : null;
    if (canRecord) expect(target).toMatch(/\/capture-upload\//);
    else await expectSavedHere();
    if (parameters.boundary === "lost-response") {
      expect(submittedBodies).toHaveLength(2);
      expect(submittedBodies[1]).toBe(submittedBodies[0]);
    }
    // A posted job has left the form for its job page: the form is opened again, where each boundary is crossed.
    if (canRecord && parameters.boundary !== "second-tab" && parameters.boundary !== "browser-restart") await page.goto("http://127.0.0.1:4181/contact/site-operator");
    if (parameters.boundary === "saved-reload") await page.reload();
    if (parameters.boundary === "second-tab") {
      page = await context!.newPage();
      await page.goto("http://127.0.0.1:4181/contact/site-operator");
    }
    if (parameters.boundary === "browser-restart") {
      await context!.tracing.stop({ path: path.join(output, `A-J-${index + 1}-before-restart.zip`) });
      await context!.close();
      page = await start();
      await page.goto("http://127.0.0.1:4181/contact/site-operator");
    }
    if (!canRecord && !["second-tab", "browser-restart", "saved-reload"].includes(parameters.boundary)) await page.reload();
    await returnToSaved();
    if (canRecord) {
      // Returning re-issues the private link (a fresh expiry, so a new signature)
      // for the SAME job: compare what the link names, not its bytes.
      const linkSubject = (href: string) => {
        const { exp: _exp, ...subject } = JSON.parse(Buffer.from(new URL(href, "http://127.0.0.1:4181").pathname.split("/").pop()!.split(".")[0], "base64url").toString("utf8"));
        return subject;
      };
      const returned = await landedToken(false);
      expect(linkSubject(returned)).toEqual(linkSubject(target!));
      // The job page of a posted job: no video is asked for at posting. The recording permission is asked only once the
      // site presses "Add a video", and no upload control shows before it is given.
      const addVideo = page.getByTestId("add-video-card");
      await expect(addVideo).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("button", { name: "Agree and continue", exact: true })).toHaveCount(0);
      await addVideo.getByRole("button", { name: "Add a video", exact: true }).click();
      await expect(page.getByRole("button", { name: "Agree and continue", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: /^(Upload a video file|Choose or record a video)$/ })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Your job summary", exact: true })).toHaveCount(0);
      // The retained owner link authorizes the capture route; a draft is not an assessment before video arrives.
      const token = new URL(page.url()).pathname.split("/").pop()!;
      const response = await context!.request.get(`http://127.0.0.1:4181/api/site-task-brief/${encodeURIComponent(token)}`);
      expect(response.ok()).toBe(true);
      expect(await response.json()).toMatchObject({ scope: "owner" });
    } else {
      // Regions awaiting transfer terms must not expose an active recording path.
      await expectSavedHere();
    }
    await writeFile(path.join(output, `A-J-${String(index + 1).padStart(3, "0")}.json`), JSON.stringify({
      caseId: `A-J-${String(index + 1).padStart(3, "0")}`, parameters, layer: "real-backend/firebase-emulators/no-provider",
      persistedProjectionAuthorized: canRecord ? true : null, submittedRequests: submittedBodies.length,
      uniqueIntakeIdentities: new Set(submittedBodies.map(body => JSON.parse(body).requestId)).size,
      privateIdentifiersRedacted: true, providerDispatch: false, notifications: "durable-outbox-only/no-delivery",
    }, null, 2));
    await context!.tracing.stop({ path: path.join(output, `A-J-${index + 1}.zip`) });
  } catch (error) {
    await context!.tracing.stop({ path: path.join(output, `A-J-${index + 1}-failed.zip`) }).catch(() => undefined);
    await page.screenshot({ path: path.join(output, `A-J-${index + 1}-failed.png`), fullPage: true }).catch(() => undefined);
    await writeFile(path.join(output, `A-J-${String(index + 1).padStart(3, "0")}-failure.json`), JSON.stringify({
      caseId: `A-J-${String(index + 1).padStart(3, "0")}`, parameters, responseDiagnostics,
      submittedRequests: submittedBodies.length, status: "failed", privateIdentifiersRedacted: true,
    }, null, 2));
    throw error;
  } finally {
    await context!.close();
    await rm(profile, { recursive: true, force: true });
  }
});
