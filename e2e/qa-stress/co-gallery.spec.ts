/**
 * Screens of the deployment-company side, for the owner (2026-12-01: "What does the 'Find jobs' page look like when there
 * are jobs posted? What do the deployment companies see? Any thumbnails?"). Six synthetic sites in six US cities each post
 * one described job of a different kind and prove it by the link we emailed; a seventh posts a job and adds the synthetic
 * test-pattern video; one made-up approved company publishes a deployment offer for palletizing. Then: Find jobs as that
 * company (the whole list, two cards close up, two filters), its page for the video job and for a described job, the
 * public /jobs page, the company's home and its offer form, the public companies page and the application form.
 *
 * Local harness only (emulators, scripted passes, an outbox that never sends). The job brief's pass is the harness's
 * SCRIPTED rule, not a model, so each title is the description's first words. The harness has no Pipeline to hand over a
 * clip's bytes, so the video job's frame is made here the way `makeJobThumbnail` makes it (the same ffmpeg arguments on the
 * same synthetic video the site uploaded, the same sanitizer) and written to the emulator as that function writes it.
 * Every screen at 390 x 844 and 1280 x 900, deviceScaleFactor 1, into `GALLERY_OUT`. Measures nothing; shoots.
 * Adapted from `audit-gallery.spec.ts`.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, VIDEO, autoSend, companyBrowser, firestoreDoc, jobOf, jobRecord, localOnly,
  openEmailedLink, publishCompanyClip, startWithVideo, tick } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { FFMPEG_BINARY } from "../helpers/ffmpegBinary";
import { sanitizeTaskThumbnail } from "../../server/utils/taskThumbnail";
import { approvedCompany, companyAnswer, offerBody, offerFor, proveByEmail, qaCompany, saveOffer, sitePress, type Site } from "./qa-e-helpers";

test.describe.configure({ mode: "serial", timeout: 1_500_000 });
const OUT = process.env.GALLERY_OUT || path.join(process.cwd(), "test-results", "cogallery");
fs.mkdirSync(path.join(OUT, "screens"), { recursive: true });
fs.mkdirSync(path.join(OUT, "text"), { recursive: true });
const stamp = String(Date.now()).slice(-6);
const octet = (Number(stamp.slice(-2)) % 200) + 20;
const steps: Array<{ id: string; note: string; files: string[] }> = [];
const notes: string[] = [];

type Job = { key: string; address: string; city: string; state: string; task: string };
/** Six described jobs of six kinds, in six cities. Synthetic street addresses; the descriptions name no one. */
const JOBS: Job[] = [
  { key: "palletizing", address: "4100 Testfield Pkwy, Columbus, OH, USA", city: "Columbus", state: "OH", task: [
    "Stack sealed cartons onto pallets at the end of our packing line.",
    "Cartons arrive on a roller conveyor at about eight a minute, and today one person lifts each one and builds a five-layer stack in a fixed pattern with the labels facing out.",
    "Cartons are 16 by 12 by 10 inches and weigh 18 to 35 lb.",
    "Pallets are the standard 48 by 40 inch size and a full one holds 40 cartons.",
    "We run two eight-hour shifts on weekdays.",
    "Full pallets are stretch-wrapped by hand and taken away by forklift; the robot only needs to build the stack."].join(" ") },
  { key: "unloading", address: "880 Testfield Dr, Memphis, TN, USA", city: "Memphis", state: "TN", task: [
    "Unload loose cartons from 53-foot trailers at our receiving dock.",
    "Each trailer is floor-loaded with 900 to 1,200 cartons stacked up to 8 feet high, and two people take about two hours to empty one by hand onto an extendable conveyor.",
    "Cartons range from 10 to 24 inches on a side and weigh between 5 and 50 lb; a few are marked fragile.",
    "We receive six to eight trailers a day, Monday to Saturday.",
    "The robot would work from the dock door into the trailer and set each carton label-up on the conveyor."].join(" ") },
  { key: "machine-tending", address: "1525 Testfield Ave SW, Grand Rapids, MI, USA", city: "Grand Rapids", state: "MI", task: [
    "Load and unload a CNC machining center with aluminum blanks.",
    "Blanks are 6 by 4 by 1 inch and weigh about 2 lb; finished parts come out slightly lighter.",
    "Each cycle takes about four minutes, so the machine needs a new blank roughly 15 times an hour.",
    "Today an operator stands at the machine for most of the shift, opening the door, clearing chips with an air gun and clamping the next blank in a vise.",
    "Blanks come from trays on a cart beside the machine and finished parts go back to a separate tray.",
    "We run one ten-hour shift, four days a week."].join(" ") },
  { key: "pick-and-place", address: "300 Testfield Way, Reno, NV, USA", city: "Reno", state: "NV", task: [
    "Pick small items from shelf bins into order totes at our fulfillment station.",
    "Items are consumer goods in poly bags or small boxes, 2 to 12 inches long and under 3 lb each.",
    "A worker picks about 300 items an hour, scanning each barcode before dropping the item into one of six totes on a put wall.",
    "Totes are 24 by 16 by 12 inches and sit at waist height.",
    "We run two shifts, with peaks in November and December."].join(" ") },
  { key: "cleaning", address: "7200 Testfield Rd, Phoenix, AZ, USA", city: "Phoenix", state: "AZ", task: [
    "Scrub the warehouse floors every night after the second shift.",
    "The floors are sealed concrete, about 60,000 square feet with aisles 10 feet wide between the racks, plus a 15,000 square foot open staging area.",
    "Today one person drives a walk-behind scrubber for about three hours.",
    "The floors pick up tire marks, cardboard dust and the occasional spill of water.",
    "Forklift traffic stops by 11 pm, so the robot would have the floor to itself until 5 am."].join(" ") },
  { key: "transport", address: "950 Testfield Blvd, Charlotte, NC, USA", city: "Charlotte", state: "NC", task: [
    "Move full totes from kitting to shipping.",
    "The shipping area is about 250 feet from our kitting stations.",
    "Each tote is 24 by 16 by 10 inches and weighs up to 40 lb when full.",
    "The stations fill about 30 totes an hour, and today two people walk them over on push carts and bring the empty totes back.",
    "The route is a marked aisle on a flat sealed floor, with one fire door that stays open during the shift.",
    "We run two shifts on weekdays."].join(" ") },
];
const VIDEO_JOB = { address: "2600 Testfield St, Denver, CO, USA", task: [
  "Pick up sealed cartons at the end of our outbound conveyor and place them on a flat cart.",
  "Cartons are 14 by 10 by 8 inches and weigh 8 to 11 lb.",
  "They arrive about four a minute during the morning wave, and a person wheels each full cart of 24 cartons away.",
  "We run one shift, five days a week."].join(" ") };

const file = (id: string, width: number) => path.join(OUT, "screens", `${id}-${width}.png`);

async function settle(page: Page) {
  await page.mouse.move(0, 0);
  // Every picture on the page loaded (or failed) before the shot.
  await page.waitForFunction(() => [...document.images].every(image => image.complete), null, { timeout: 10_000 }).catch(() => undefined);
}

async function shot(page: Page, id: string, note: string, fullPage = true) {
  const files: string[] = [];
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    await settle(page);
    await page.screenshot({ path: file(id, width), fullPage, animations: "disabled" });
    files.push(file(id, width));
  }
  fs.writeFileSync(path.join(OUT, "text", `${id}.txt`), await page.evaluate(() => document.body.innerText));
  steps.push({ id, note, files });
}

/** One element at both widths (the element as laid out at each). */
async function elementShot(page: Page, locator: Locator, id: string, note: string) {
  const files: string[] = [];
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    await locator.scrollIntoViewIfNeeded();
    await settle(page);
    await locator.screenshot({ path: file(id, width), animations: "disabled" });
    files.push(file(id, width));
  }
  steps.push({ id, note, files });
}

/** A site posts its job from the start form in its own browser, picks its street address and leaves the quick questions. */
async function postJob(browser: import("@playwright/test").Browser, missing: string[], n: number, job: Job): Promise<Site> {
  const ip = `10.31.${n + 1}.${octet}`;
  const email = `site-cog-${n}-${stamp}@example.test`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1,
    extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(job.task);
  await pickSitePlace(page, job.address, { country: "US", city: job.city, state: job.state });
  await page.locator("#start-email").fill(email);
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const response = await answered;
  expect(response.status(), `post ${job.key}: ${await response.text().catch(() => "")}`).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  return { n, email, place: job.address, task: job.task, ip, context, page, jobUrl, ...jobOf(jobUrl) };
}

/** The frame `makeJobThumbnail` would make from the clip, written where it writes it (the harness has no Pipeline). */
async function frameThumbnail(request: import("@playwright/test").APIRequestContext, requestId: string) {
  const listing = (await firestoreDoc(request, `inboundRequests/${requestId}`))?.public_task_listing as Record<string, unknown> | undefined;
  if (typeof listing?.thumbnailDigest === "string") return "made by the app";
  // `frameArguments(file, frameSearchStart(2))`: a third of the way into the 2-second clip.
  const png = execFileSync(FFMPEG_BINARY, ["-hide_banner", "-nostdin", "-v", "error", "-ss", "0.67", "-i", VIDEO,
    "-vf", "thumbnail=60,scale=480:300:force_original_aspect_ratio=decrease", "-frames:v", "1", "-an",
    "-f", "image2pipe", "-c:v", "png", "pipe:1"]);
  const image = sanitizeTaskThumbnail(png.toString("base64"));
  const base = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents`;
  const str = (value: string) => ({ stringValue: value });
  const stored = await request.patch(`${base}/taskThumbnails/${requestId}`, { headers: { Authorization: "Bearer owner" },
    data: { fields: { consentVersion: str("job-thumbnail-v1"), source: str("company_clip_frame"), digest: str(image.digest),
      pngBase64: str(image.pngBase64), clipDigest: str(`sha256:${"2".repeat(64)}`), createdAtIso: str(new Date().toISOString()) } } });
  expect(stored.ok(), await stored.text()).toBe(true);
  const named = await request.patch(`${base}/inboundRequests/${requestId}?updateMask.fieldPaths=public_task_listing.thumbnailDigest`
    + `&updateMask.fieldPaths=public_task_listing.thumbnailSource`, { headers: { Authorization: "Bearer owner" },
    data: { fields: { public_task_listing: { mapValue: { fields: { thumbnailDigest: str(image.digest),
      thumbnailSource: str("company_clip_frame") } } } } } });
  expect(named.ok(), await named.text()).toBe(true);
  return "written by this spec (frame of the uploaded synthetic video)";
}

test("the deployment-company side with seven jobs posted, every screen", async ({ browser, request }) => {
  test.setTimeout(1_500_000);
  const missing: string[] = [];
  // The scripted job brief at posting (as the owner's gallery runs it), so each job has a title for companies.
  expect((await request.post(`${ORIGIN}/api/reliability/job-brief?on=1`)).ok()).toBe(true);

  // One approved company with a published deployment offer for palletizing.
  const elm = qaCompany("elm", stamp);
  elm.ip = `10.31.240.${octet}`;
  await approvedCompany(request, elm);
  // Offer 1 as a company saved it before offers had their own robots (the company's robots only), so the form and the
  // home read them back for it; offer 2 says its own robots (owner, 2026-12-01).
  const offer = await saveOffer(request, elm, { kinds: ["palletizing"], bookingUrl: `${elm.website}/book`,
    robots: { kinds: ["arm"], models: ["Synthetic Arm 10"] } });
  expect(offer.status, JSON.stringify(offer.body)).toBe(200);
  const second = await saveOffer(request, elm, { ...offerBody({ kinds: ["cleaning"] }), offerIndex: 2,
    robotKinds: ["cleaning", "mobile"] }, true);
  expect(second.status, JSON.stringify(second.body)).toBe(200);
  // A made-up approved company with nothing yet: its home's empty states.
  const fir = qaCompany("fir", stamp);
  fir.ip = `10.31.241.${octet}`;
  await approvedCompany(request, fir);

  // Six described jobs, each proven by the link we emailed its own address.
  const posted: Array<{ key: string; requestId: string; site: Site }> = [];
  for (const [n, job] of JOBS.entries()) {
    const site = await postJob(browser, missing, n, job);
    await proveByEmail(request, site);
    posted.push({ key: job.key, requestId: site.requestId, site });
  }

  // The seventh job: posted, then the synthetic test-pattern video added on the job page.
  const videoIp = `10.31.40.${octet}`;
  const videoContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": videoIp } });
  await localOnly(videoContext, missing);
  const videoPage = await videoContext.newPage();
  const started = await startWithVideo(videoPage, `site-cog-video-${stamp}@example.test`, VIDEO_JOB.address, VIDEO_JOB.task, videoIp);
  expect((await tick(request, started.requestId)).finished).toBe(true);
  await publishCompanyClip(request, started.requestId);
  await openEmailedLink(videoContext, request, started.requestId);
  await expect.poll(async () => (await jobRecord(request, started.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  await autoSend(request);
  const videoId = started.requestId;
  notes.push(`Video job thumbnail: ${await frameThumbnail(request, videoId)}.`);
  const palletId = posted.find(job => job.key === "palletizing")!.requestId;


  // The list as the company's browser reads it, kept beside the screens.
  const list = await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${elm.token}`, "X-Forwarded-For": elm.ip } });
  const items = ((await list.json()) as { items?: Array<Record<string, any>> }).items ?? [];
  fs.writeFileSync(path.join(OUT, "list.json"), JSON.stringify(items.map(item => ({ id: item.id, headline: item.headline, title: item.title,
    taskFamily: item.taskFamily, region: item.region, sentence: item.sentence, summaryLine: item.summaryLine ?? null,
    headlineFacts: item.headlineFacts, hasVideo: item.hasVideo, simulationStage: item.simulationStage, thumbnailUrl: Boolean(item.thumbnailUrl),
    thumbnailSource: item.thumbnailSource ?? null, offerFit: item.offerFit ?? null })), null, 1));

  // ---- 1. Find jobs, signed in as the approved company.
  const company = await companyBrowser(browser, elm, missing, videoId, { viewport: { width: 1280, height: 900 }, acceptTerms: false });
  const cpage = company.page;
  company.context.setDefaultTimeout(30_000);
  const problems: string[] = [];
  cpage.on("pageerror", error => problems.push(`pageerror ${cpage.url()}: ${error.message}`));
  cpage.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === ORIGIN && response.status() >= 400) problems.push(`${response.status()} ${response.request().method()} ${url.pathname} (on ${cpage.url()})`);
  });
  await cpage.goto("/contact/robot-team", { waitUntil: "networkidle" });
  const browse = cpage.getByRole("region", { name: "Find jobs" });
  const count = browse.getByRole("status").first();
  await expect(count).toHaveText("7 jobs", { timeout: 60_000 });
  await cpage.waitForTimeout(1500);
  await shot(cpage, "c01-browse", "Find jobs (/contact/robot-team) signed in as the approved company: all 7 listed jobs, full page.");
  await elementShot(cpage, cpage.locator(`li#job-${videoId}`), "c01-card-video",
    "One card close up: the job with a video, its picture a frame of the site's video (the synthetic test pattern).");
  await elementShot(cpage, cpage.locator(`li#job-${palletId}`), "c01-card-drawing",
    "One card close up: the described palletizing job (no video), its picture the line drawing for palletizing, with \"Fits your offer\".");

  // ---- 2. The same list filtered.
  await browse.getByLabel("Fits your offer").check();
  await cpage.waitForTimeout(500);
  await shot(cpage, "c02-filter-fits", `Find jobs with "Fits your offer" on: ${await count.innerText()}.`);
  await browse.getByLabel("Fits your offer").uncheck();
  await browse.getByLabel("Has a video").check();
  await cpage.waitForTimeout(500);
  await shot(cpage, "c02-filter-video", `Find jobs with "Has a video" on: ${await count.innerText()}.`);
  await browse.getByLabel("Has a video").uncheck();

  // ---- 3. The company's page for the video job and for a described job.
  await cpage.goto(`/jobs/${videoId}`, { waitUntil: "networkidle" });
  await cpage.waitForTimeout(2500);
  await shot(cpage, "c03-job-video-top", "The company's page for the video job, top of the page.", false);
  await shot(cpage, "c03-job-video-full", "The company's page for the video job, full page.");
  await cpage.goto(`/jobs/${palletId}`, { waitUntil: "networkidle" });
  await cpage.waitForTimeout(2500);
  await shot(cpage, "c03-job-described-top", "The company's page for the described palletizing job (no video), top of the page.", false);
  await shot(cpage, "c03-job-described-full", "The company's page for the described palletizing job (no video), full page.");

  // ---- 4. The public /jobs page, signed out.
  const publicContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1,
    extraHTTPHeaders: { "X-Forwarded-For": `10.31.250.${octet}` } });
  await localOnly(publicContext, missing);
  publicContext.setDefaultTimeout(30_000);
  const ppage = await publicContext.newPage();
  await ppage.goto("/jobs", { waitUntil: "networkidle" });
  await ppage.getByRole("heading", { name: "Live jobs" }).waitFor({ timeout: 30_000 }).catch(() => notes.push("/jobs: no Live jobs heading."));
  await ppage.waitForTimeout(1500);
  await shot(ppage, "c04-public-jobs", "The public /jobs page, signed out, with the 7 jobs posted: full page.");

  // What waits on the company and what it did: the palletizing site asks for its offer (Ask to meet), and the company
  // applies on one job and asks a question on another, through the routes their pages use.
  const palletSite = posted.find(job => job.key === "palletizing")!.site;
  const elmOffer = await offerFor(palletSite, elm);
  notes.push(`Palletizing site's offers from ${elm.name}: ${elmOffer ? "one" : "none"}.`);
  if (elmOffer) {
    const pressed = await sitePress(palletSite, elmOffer.offerRef);
    notes.push(`Palletizing site pressed Ask to meet: ${pressed.status} ${JSON.stringify(pressed.body).slice(0, 200)}`);
  }
  const pickId = posted.find(job => job.key === "pick-and-place")!.requestId;
  const transportId = posted.find(job => job.key === "transport")!.requestId;
  notes.push(`Applied on pick and place: ${(await companyAnswer(request, elm, pickId, "interested", "We pick items like these at two sites.")).status}.`);
  const question = "Are the totes the same size every time?";
  notes.push(`Asked on transport: ${(await companyAnswer(request, elm, transportId, "needs_something", question, { question })).status}.`);

  // ---- 5. Where a signed-in company lands, its home and its offer form.
  const landingContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1,
    extraHTTPHeaders: { "X-Forwarded-For": elm.ip } });
  await localOnly(landingContext, missing);
  landingContext.setDefaultTimeout(30_000);
  await landingContext.addInitScript(firestore => {
    Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } });
  }, FIRESTORE_EMULATOR);
  const lpage = await landingContext.newPage();
  await lpage.goto("/sign-in", { waitUntil: "networkidle" });
  await lpage.locator("#email").fill(elm.email);
  await lpage.locator("#password").fill(elm.password);
  await lpage.getByRole("button", { name: "Sign in", exact: true }).click();
  await lpage.waitForURL(url => url.pathname !== "/sign-in", { timeout: 30_000 });
  await lpage.waitForLoadState("networkidle");
  await lpage.waitForTimeout(2000);
  const landing = new URL(lpage.url()).pathname;
  await shot(lpage, "c05-landing", `Where the company lands after signing in at /sign-in with no next page: ${landing} (top of the page).`, false);
  await cpage.goto("/app", { waitUntil: "networkidle" });
  await cpage.waitForTimeout(2500);
  const setup = cpage.getByRole("form", { name: "Account setup" });
  if (await setup.isVisible().catch(() => false)) {
    // The seed made the company's sign-in straight in the auth emulator (no account type on its profile), so /app first
    // asks for one: shot as it is, then answered on the page's own form as the company would.
    await shot(cpage, "c05-home-setup", "/app for this approved company before it has an account type: the account setup form it shows.");
    try {
      await setup.getByLabel("Account type").selectOption("robot_team");
      await setup.getByLabel("Your name").fill(elm.contact);
      await setup.getByLabel("Company", { exact: true }).fill(elm.name);
      const terms = setup.locator("input[type=checkbox]");
      if (await terms.count()) await terms.first().check();
      await setup.getByRole("button", { name: /Continue/ }).click();
      await cpage.waitForURL(url => url.pathname !== "/app", { timeout: 30_000 });
      notes.push(`Account setup on /app answered as a deployment company; it went on to ${new URL(cpage.url()).pathname}.`);
    } catch (error) {
      notes.push(`Account setup on /app could not be completed: ${String(error).slice(0, 300)}`);
    }
    await cpage.goto("/app", { waitUntil: "networkidle" });
    await cpage.waitForTimeout(2500);
  }
  await shot(cpage, "c05-home", "The company's home, /app (the workspace overview), with a site waiting on it, one job applied on, "
    + "one question asked and two offers: full page.");
  await shot(cpage, "c05-home-top", "The company's home, top of the page.", false);
  await cpage.goto("/settings/deployment-offer", { waitUntil: "networkidle" });
  await cpage.waitForTimeout(2500);
  await shot(cpage, "c05-offer-form", "The company's offer form, /settings/deployment-offer, offer 1 (palletizing; robots saved for the company before offers had their own): full page.");
  await cpage.getByText("More about your offer (optional)", { exact: true }).click();
  await cpage.evaluate(() => window.scrollTo(0, 0));
  await cpage.mouse.move(0, 0);
  await cpage.waitForTimeout(500);
  await shot(cpage, "c05-offer-form-more", "The offer form with \"More about your offer (optional)\" open: full page.");
  await cpage.goto("/settings/deployment-offer?offer=2", { waitUntil: "networkidle" });
  await cpage.waitForTimeout(2500);
  await shot(cpage, "c05-offer-form-2", "The offer form, offer 2 (cleaning, with its own robots): full page.");

  // ---- 5b. A fresh approved company's home: nothing yet.
  const fresh = await companyBrowser(browser, fir, missing, palletId, { viewport: { width: 1280, height: 900 }, acceptTerms: false });
  fresh.context.setDefaultTimeout(30_000);
  await fresh.page.goto("/app", { waitUntil: "networkidle" });
  await fresh.page.waitForTimeout(2500);
  const freshSetup = fresh.page.getByRole("form", { name: "Account setup" });
  if (await freshSetup.isVisible().catch(() => false)) {
    try {
      await freshSetup.getByLabel("Account type").selectOption("robot_team");
      await freshSetup.getByLabel("Your name").fill(fir.contact);
      await freshSetup.getByLabel("Company", { exact: true }).fill(fir.name);
      const terms = freshSetup.locator("input[type=checkbox]");
      if (await terms.count()) await terms.first().check();
      await freshSetup.getByRole("button", { name: /Continue/ }).click();
      await fresh.page.waitForURL(url => url.pathname !== "/app", { timeout: 30_000 });
    } catch (error) {
      notes.push(`Account setup for the fresh company could not be completed: ${String(error).slice(0, 300)}`);
    }
    await fresh.page.goto("/app", { waitUntil: "networkidle" });
    await fresh.page.waitForTimeout(2500);
  }
  await shot(fresh.page, "c05-home-empty", "A fresh approved company's home, /app, with no offer and nothing yet: full page.");
  await fresh.page.goto("/settings/deployment-offer", { waitUntil: "networkidle" });
  await fresh.page.waitForTimeout(2500);
  await shot(fresh.page, "c05-offer-form-new", "The offer form for a company with no offer yet: full page.");
  await fresh.context.close();

  // ---- 6. The public companies page and the application form, signed out.
  await ppage.goto("/companies", { waitUntil: "networkidle" });
  await ppage.waitForTimeout(2000);
  await shot(ppage, "c06-companies", "The public companies page, /companies, signed out: full page.");
  // Pressed at each width, so the page scrolls to the form as laid out at that width.
  const applyFiles: string[] = [];
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await ppage.setViewportSize({ width, height });
    await ppage.goto("/jobs", { waitUntil: "networkidle" });
    await ppage.waitForTimeout(800);
    await ppage.getByRole("link", { name: "Apply to see jobs" }).first().click();
    await ppage.waitForTimeout(1000);
    await settle(ppage);
    await ppage.screenshot({ path: file("c06-apply-view", width), animations: "disabled" });
    applyFiles.push(file("c06-apply-view", width));
  }
  steps.push({ id: "c06-apply-view", note: "/jobs after pressing \"Apply to see jobs\" at the top: what the screen shows (viewport).", files: applyFiles });
  await elementShot(ppage, ppage.locator("#partner-application"), "c06-apply-form", "The public application form on /jobs, the whole form.");

  fs.writeFileSync(path.join(OUT, "steps.json"), JSON.stringify({ stamp, steps, notes, landing, missing, problems,
    jobs: [...posted.map(job => ({ key: job.key, requestId: job.requestId })), { key: "video", requestId: videoId }] }, null, 1));
  await company.context.close();
  await landingContext.close();
  await publicContext.close();
  await videoContext.close();
  for (const job of posted) await job.site.context.close();
  await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`);
});
