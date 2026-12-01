/**
 * The site's own screens after "Post my job", shot before and after the job page redesign (owner, 2026-12-01): one
 * synthetic guest site in the US describes one job, answers the quick questions chosen for it, proves it with the 6-digit
 * code from its email, and sees made-up approved companies answer: one declines with its reason, one applies, and one
 * whose offer fits is asked for it and confirms. Local harness only (emulators, scripted passes, an outbox that never
 * sends). Every screen at 390 x 844 and 1280 x 900, deviceScaleFactor 1, into `GALLERY_OUT`. Measures nothing; shoots.
 * Adapted from the owner's gallery of 2026-11-30 (`audit-gallery.spec.ts`).
 */
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, localOnly, outbox, jobRecord } from "../helpers/journey";
import { approvedCompany, companyAnswer, companyPilotPress, offerFor, qaCompany, saveOffer, sitePress, type Site } from "./qa-e-helpers";

test.describe.configure({ mode: "serial", timeout: 900_000 });
const OUT = process.env.GALLERY_OUT || path.join(process.cwd(), "test-results", "jobui", "shots");
fs.mkdirSync(OUT, { recursive: true });
const stamp = String(Date.now()).slice(-6);
const TASK = [
  "Stack sealed cartons from our packing line onto pallets.",
  "Cartons come off a roller conveyor about six a minute, and today one person lifts each one and stacks it five layers high with the labels facing out.",
  "Cartons are 12 to 18 inches on a side and weigh up to 30 lb.",
  "We run two shifts on weekdays.",
  "Full pallets are wrapped by hand and moved by forklift; the robot only needs to build the stack.",
  "Success is a full pallet with every label facing out and no dropped cartons.",
].join(" ");
const steps: Array<{ id: string; note: string }> = [];

async function shot(page: Page, id: string, note: string, fullPage = true) {
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(OUT, `${id}-${width}.png`), fullPage, animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  steps.push({ id, note });
}

test("the site's screens after posting, every one", async ({ browser, request }) => {
  // The scripted job brief at posting, a few seconds slow, so "Choosing questions for your job…" shows once.
  expect((await request.post(`${ORIGIN}/api/reliability/job-brief?on=1&delayMs=6000`)).ok()).toBe(true);
  // One approved company with a published offer for palletizing, so the job has an offer that fits on paper.
  const elm = qaCompany("elm", stamp);
  elm.ip = `10.21.240.${(Number(stamp.slice(-2)) % 200) + 20}`;
  await approvedCompany(request, elm);
  expect((await saveOffer(request, elm, { kinds: ["palletizing"], bookingUrl: `${elm.website}/book`,
    robots: { kinds: ["arm"], models: ["Synthetic Arm 10"] } })).status).toBe(200);
  // Two more approved companies with no offer: one declines with its reason, one applies.
  const oak = qaCompany("oak", stamp);
  oak.ip = `10.21.242.${(Number(stamp.slice(-2)) % 200) + 20}`;
  await approvedCompany(request, oak);
  const fir = qaCompany("fir", stamp);
  fir.ip = `10.21.243.${(Number(stamp.slice(-2)) % 200) + 20}`;
  await approvedCompany(request, fir);

  const siteIp = `10.21.241.${(Number(stamp.slice(-2)) % 200) + 20}`;
  const siteEmail = `site-jobui-${stamp}@example.test`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1,
    extraHTTPHeaders: { "X-Forwarded-For": siteIp } });
  await localOnly(context, []);
  // The place suggestion production shows (the harness has no place service): one city and its country.
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
    route => route.fulfill({ json: { suggestions: [{ label: "Austin, TX, USA", placeId: "synthetic-austin" }] } }));
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete/country",
    route => route.fulfill({ json: { countryCode: "US", city: "Austin", state: "TX" } }));
  context.setDefaultTimeout(30_000);
  context.setDefaultNavigationTimeout(45_000);
  const page = await context.newPage();

  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(TASK);
  await page.locator("#start-location").pressSequentially("Austin", { delay: 30 });
  await page.getByRole("option").first().waitFor({ timeout: 8_000 });
  await page.getByRole("option").first().click();
  await page.waitForTimeout(500);
  await page.locator("#start-email").fill(siteEmail);
  if (await page.locator("#start-region").count()) await page.locator("#start-region").selectOption("us");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const token = new URL(page.url()).pathname.split("/").pop()!;
  const requestId = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string;

  const heading = page.locator(".dj-taps h1, .dj-posted h1").first();
  await heading.waitFor({ timeout: 30_000 });
  let choosingShot = false;
  for (let n = 1, guard = 0; n <= 14 && guard < 40; guard++) {
    const question = (await heading.innerText()).trim();
    if (question === "Your job is saved." || question === "Your job is posted.") break;
    if (question.startsWith("Choosing questions")) {
      if (!choosingShot) { choosingShot = true; await shot(page, "06-choosing", "While the job's own questions are being chosen.", false); }
      await expect(heading).not.toHaveText(question, { timeout: 15_000 });
      continue;
    }
    await shot(page, `07-tap-${n}`, `Quick question ${n}: "${question}".`, false);
    if (await page.getByRole("spinbutton").count()) {
      await page.getByRole("spinbutton").fill(/hour/i.test(question) ? "16" : /weigh|heav|kg|lb/i.test(question) ? "14" : "12");
      await page.getByRole("button", { name: "Save", exact: true }).click();
    } else {
      await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click();
    }
    await expect(heading).not.toHaveText(question, { timeout: 15_000 });
    n++;
  }
  await shot(page, "08-saved", "After the last question: the job is saved, with the 6-digit code.", false);
  await page.getByRole("button", { name: "See my job" }).click();
  await page.waitForTimeout(2500);
  await shot(page, "09-job-before-proof", "The job page before the emailed link is opened.");

  // The email the site gets, for its code.
  let body = "";
  for (let attempt = 0; attempt < 30 && !body; attempt++) {
    const rows = await outbox(request, requestId);
    const row = rows.find(r => r.kind === "task_received") ?? rows.find(r => r.to && /capture-upload\//.test(String(r.body)));
    if (row) body = String(row.body);
    else await page.waitForTimeout(400);
  }
  const code = /(\d{3})\s?(\d{3})/.exec(body.split("\n").find(line => /code/i.test(line) && /\d{3}\s?\d{3}/.test(line)) ?? "");
  const field = page.locator("input[name=code][autocomplete=one-time-code]").first();
  if (code && await field.count()) {
    await field.fill(`${code[1]}${code[2]}`);
    await page.getByRole("button", { name: "Use code", exact: true }).first().click();
    await page.waitForTimeout(1500);
  } else {
    const link = /https?:\/\/\S+\/capture-upload\/[A-Za-z0-9_.-]+/.exec(body)?.[0];
    await page.goto(link || `/capture-upload/${token}`, { waitUntil: "networkidle" });
    steps.push({ id: "note-proof", note: "The code field was not found; the job was proven by opening the emailed link." });
  }
  for (let attempt = 0; attempt < 60; attempt++) {
    if ((await jobRecord(request, requestId)).access.listed) break;
    await page.waitForTimeout(250);
  }
  expect((await request.post(`${ORIGIN}/api/reliability/auto-send`)).ok()).toBe(true);
  await page.goto(`/capture-upload/${token}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await shot(page, "11-job-live", "After the code: the job is live, with the deployment offer that fits it and no responses yet.");

  // Two responses: one company declines with its reason, one applies.
  expect((await companyAnswer(request, oak, requestId, "declined", "Our arms lift at most 5 kg; these cartons are heavier.")).status).toBe(200);
  expect((await companyAnswer(request, fir, requestId, "interested", "We move cartons like these at two sites.")).status).toBe(200);
  await page.waitForTimeout(1500);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await shot(page, "12-job-responses", "Two responses: one company will not take the job and says why; one applied.");

  // The site asks for the company's deployment offer; the company confirms: the introduction.
  const site = { context, token, requestId } as unknown as Site;
  const offer = await offerFor(site, elm);
  expect(offer, "elm's offer fits the job").toBeTruthy();
  const pressed = await sitePress(site, offer!.offerRef);
  expect(pressed.status, JSON.stringify(pressed.body)).toBe(200);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  await shot(page, "15-site-asked", "The site pressed Request this deployment: waiting for the company to confirm.");
  const confirmed = await companyPilotPress(request, elm, requestId, "confirm");
  expect(confirmed.body?.introduced, JSON.stringify(confirmed.body)).toBe(true);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await shot(page, "18-site-introduced", "The site's page after the introduction.");
  await page.goto(`/capture-upload/${token}#settings`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await shot(page, "19-settings", "Job settings.");

  fs.writeFileSync(path.join(OUT, "steps.json"), JSON.stringify({ steps }, null, 1));
  await context.close();
  await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`);
});
