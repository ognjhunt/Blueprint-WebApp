/**
 * Friction audit round 2 (2026-11-30, evening), SITE side: the checks the main walk (`audit2-site-walk.spec.ts`) leaves
 * out. Measures only; asserts no product behaviour. Same harness, synthetic data only, client addresses 10.21.x.y.
 *
 * - A site that lost its link types its email in the sign-in page's one box ("Your email", "Email me a link"; the
 *   lost-link box at the bottom is gone since 2026-11-30): what it reads, and what is queued to its address.
 * - A company sends its offer ("Send my offer"): what the site's page shows for it (card and Applicants), and the press.
 * - A second browser holding only the posting link presses "Request this deployment": the refusal and the code beside it.
 * - A company that said "Not a fit" while its offer still fits on paper.
 */
import { test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, localOnly, outbox, outboxTo, jobRecord } from "../helpers/journey";
import { qaCompany, approvedCompany, saveOffer, companyAnswer, companyPilotPress, type QaCompany } from "./qa-e-helpers";

test.describe.configure({ mode: "serial", timeout: 1_200_000 });

const EVID = process.env.QA_AUDIT2_EVIDENCE ?? "/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/site";
const stamp = String(Date.now()).slice(-6);
const stampByte = (Number(stamp.slice(-3)) % 200) + 20;
let ipCounter = 100;
const nextIp = () => `10.21.${stampByte}.${ipCounter++}`;
const missing: string[] = [];
const LOG = path.join(EVID, "logs", "extra.log");
// Its own evidence folders, so it runs alone as well as beside the site walk (a review of PR #1492).
for (const folder of ["logs", "screens"]) fs.mkdirSync(path.join(EVID, folder), { recursive: true });
function note(line: string) { fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`); }
const flat = (text: string, max = 1500) => text.replace(/\s+/g, " ").trim().slice(0, max);
const masked = (value: string) => value.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, address => `*@${address.split("@")[1]}`);
async function safely(label: string, run: () => Promise<void>) {
  const started = Date.now();
  try { await run(); note(`OK ${label} (${Date.now() - started} ms)`); }
  catch (error) { note(`FAILED ${label}: ${flat(String(error), 700)}`); }
}
async function shot(page: Page, step: string, fullPage = true) {
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(EVID, "screens", `${step}-${width}.png`), fullPage }).catch(() => undefined);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
async function fold(page: Page, label: string, locator: ReturnType<Page["locator"]>) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  const box = await locator.first().boundingBox().catch(() => null);
  note(`FOLD ${label}: ${box ? `top=${Math.round(box.y)} ${box.y + box.height <= 844 ? "ABOVE" : "BELOW"} the fold at 390` : "not found"}`);
}
async function siteContext(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": nextIp() } });
  context.setDefaultTimeout(30_000);
  await localOnly(context, missing);
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
    route => route.fulfill({ json: { suggestions: [{ label: "Austin, TX, USA", placeId: "synthetic-austin" }] } }));
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete/country",
    route => route.fulfill({ json: { countryCode: "US", city: "Austin", state: "TX" } }));
  return context;
}
const payload = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Record<string, unknown>;

async function postAndProve(browser: Browser, request: APIRequestContext, n: number, task: string) {
  const context = await siteContext(browser);
  const page = await context.newPage();
  const email = `site-s2x-${n}-${stamp}@example.test`;
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(task);
  await page.locator("#start-location").pressSequentially("Austin", { delay: 30 });
  await page.getByRole("option", { name: /Austin/ }).first().click();
  await page.waitForTimeout(400);
  await page.locator("#start-email").fill(email);
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const postingToken = new URL(page.url()).pathname.split("/").pop()!;
  const requestId = payload(postingToken).requestId as string;
  await page.locator("#dj-taps-question").waitFor({ timeout: 20_000 });
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await page.getByRole("button", { name: "See my job" }).click();
  await page.waitForTimeout(1200);
  let code: string | null = null;
  for (let attempt = 0; attempt < 20 && !code; attempt++) {
    // The code is written in two groups of three since 2026-11-30 ("Your code: 123 456."; S2-2, X2-9); until then this
    // read six digits together and found none (stress3 site, 2026-12-01).
    for (const row of await outbox(request, requestId)) {
      const match = String(row.body ?? "").match(/code:\s*(\d{3}) ?(\d{3})/);
      code = code ?? (match ? `${match[1]}${match[2]}` : null);
    }
    if (!code) await page.waitForTimeout(400);
  }
  if (code) {
    await page.getByLabel(/6-digit code/).first().fill(code);
    await page.getByRole("button", { name: "Use code" }).first().click();
    await page.waitForTimeout(1500);
  }
  note(`POSTED ${n}: code ${code ? "typed" : "missing"}; access ${JSON.stringify((await jobRecord(request, requestId)).access)}`);
  return { context, page, email, requestId, postingUrl: `${ORIGIN}/capture-upload/${postingToken}` };
}

test("extra: sign-in first box, offers sent, a press from a browser without proof, Not a fit with an offer", async ({ browser, request }) => {
  const companies: QaCompany[] = [];
  let job: Awaited<ReturnType<typeof postAndProve>> | null = null;
  await safely("site posts and proves", async () => {
    job = await postAndProve(browser, request, 1, "Pick up each tote from the end of the conveyor and place it on the cart beside it. About 150 an hour.");
  });
  await safely("sign-in page: a site types its email in the first box", async () => {
    if (!job) return;
    const context = await siteContext(browser);
    const page = await context.newPage();
    await page.goto("/sign-in", { waitUntil: "networkidle" });
    await page.locator("#email").fill(job.email);
    const before = (await outboxTo(request, job.email)).length;
    await page.getByRole("button", { name: "Email me a link", exact: true }).click();
    await page.waitForTimeout(1500);
    note(`SIGN-IN FIRST BOX said: ${flat(await page.locator("form.auth-link-form").innerText().catch(() => ""), 400)}`);
    const after = await outboxTo(request, job.email);
    note(`SIGN-IN FIRST BOX: emails to the site's address ${before} -> ${after.length}: ${after.slice(before).map(row => `${row.kind} "${row.subject}"`).join(" | ")}`);
    await shot(page, "50-sign-in-first-box-site", false);
    await context.close();
  });
  // The sign-in page has one box since 2026-11-30 (S2-4, X2-5): the step above already asked for the list; this one asks
  // again from a fresh browser and opens the list it emails (stress3 site, 2026-12-01).
  await safely("lost link: the one box, then the list of jobs", async () => {
    if (!job) return;
    const j = job as NonNullable<typeof job>;
    const context = await siteContext(browser);
    const page = await context.newPage();
    await page.goto("/sign-in", { waitUntil: "load" });
    await page.locator("#email").fill(j.email);
    await page.getByRole("button", { name: "Email me a link", exact: true }).click();
    await page.waitForTimeout(1500);
    const rows = await outboxTo(request, j.email);
    const href = [...rows].reverse().find(row => /your-jobs\//.test(row.body))?.body.match(/\/your-jobs\/[A-Za-z0-9_.-]+/)?.[0];
    note(`LOST LINK list link found: ${href ? "yes" : "no"}`);
    if (href) {
      await page.goto(href, { waitUntil: "load" });
      await page.waitForTimeout(3000);
      note(`YOUR JOBS list: ${flat(masked(await page.locator("body").innerText()), 1500)}`);
      await shot(page, "56-your-jobs-list");
    }
    await context.close();
  });
  await safely("companies: one sends its offer, one says Not a fit with a fitting offer", async () => {
    if (!job) return;
    const j = job as NonNullable<typeof job>;
    for (const word of ["birch", "cedar", "maple"]) { const company = qaCompany(word, stamp); company.ip = nextIp(); await approvedCompany(request, company); companies.push(company); }
    for (const company of companies) note(`OFFER ${company.word}: ${(await saveOffer(request, company, { kinds: ["pick_and_place"] })).status}`);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    const sent = await companyPilotPress(request, companies[0], j.requestId, "offer");
    note(`SEND MY OFFER birch: ${sent.status} ${flat(JSON.stringify(sent.body), 200)}`);
    note(`CEDAR declined: ${(await companyAnswer(request, companies[1], j.requestId, "declined", "We do not work in Texas this year.")).status}`);
    await j.page.reload({ waitUntil: "networkidle" });
    await j.page.waitForTimeout(2500);
    note(`TEXT with an offer sent and a Not a fit: ${flat(masked(await j.page.locator("body").innerText()), 6000)}`);
    await shot(j.page, "51-offer-sent-and-not-a-fit");
    const acceptOffer = j.page.getByRole("button", { name: "Accept this offer" });
    const accept = j.page.getByRole("button", { name: "Accept", exact: true });
    const requestPress = j.page.getByRole("button", { name: "Request this deployment" });
    note(`PRESSES: Accept this offer ${await acceptOffer.count()}, Accept ${await accept.count()}, Request this deployment ${await requestPress.count()}`);
    await fold(j.page, "Accept this offer", acceptOffer);
    // The company that said Not a fit: is its offer still offered, and what does a press on it do?
    const cedarCard = j.page.locator("li, article").filter({ hasText: companies[1].name }).filter({ has: j.page.getByRole("button", { name: "Request this deployment" }) }).first();
    note(`NOT A FIT card still requestable: ${await cedarCard.count()}`);
    if (await cedarCard.count()) {
      await cedarCard.getByRole("button", { name: "Request this deployment" }).click();
      await j.page.waitForTimeout(2000);
      note(`NOT A FIT card after the press: ${flat(await cedarCard.innerText().catch(() => "(card gone)"), 600)}`);
      const rows = await outbox(request, j.requestId);
      note(`NOT A FIT company emailed a request: ${rows.filter(row => row.kind === "pilot_requested_company" && row.to.includes("cedar")).length}`);
      await shot(j.page, "51b-not-a-fit-requested");
    }
  });
  await safely("a second browser with only the posting link presses", async () => {
    if (!job) return;
    const j = job as NonNullable<typeof job>;
    const context = await siteContext(browser);
    const page = await context.newPage();
    await page.goto(j.postingUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    note(`OTHER BROWSER code field before any press: ${await page.getByLabel(/6-digit code/).count()}; Request buttons ${await page.getByRole("button", { name: "Request this deployment" }).count()}; Accept this offer ${await page.getByRole("button", { name: "Accept this offer" }).count()}`);
    const press = page.getByRole("button", { name: "Request this deployment" }).last();
    if (await press.count()) {
      await press.click();
      await page.waitForTimeout(1500);
      note(`OTHER BROWSER after the press: ${flat(await press.locator("xpath=ancestor::*[self::li or self::article][1]").innerText().catch(() => ""), 700)}`);
      await shot(page, "52-other-browser-refused", false);
    }
    await context.close();
  });
  await safely("Accept this offer", async () => {
    if (!job) return;
    const j = job as NonNullable<typeof job>;
    const press = j.page.getByRole("button", { name: "Accept this offer" }).first();
    await press.click();
    await j.page.waitForTimeout(2000);
    note(`AFTER Accept this offer: ${flat(masked(await j.page.locator("body").innerText()), 3000)}`);
    note(`RECORD: introductions ${(await jobRecord(request, j.requestId)).introductions.length}`);
    await shot(j.page, "53-after-accept-offer");
    note(`SITE emails: ${(await outboxTo(request, j.email)).map(row => `${row.kind}[${row.status}] "${masked(row.subject)}"`).join(" | ")}`);
  });
  await safely("second job from the browser that typed the code", async () => {
    if (!job) return;
    const j = job as NonNullable<typeof job>;
    const page = await j.context.newPage();
    await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const startNew = page.getByRole("button", { name: /Start a new job/ });
    note(`SECOND (proven browser): Return to saved job ${await page.getByRole("button", { name: "Return to saved job" }).count()}, Start a new job ${await startNew.count()}`);
    if (await startNew.count()) { await startNew.click(); await page.waitForTimeout(1200); }
    note(`SECOND (proven browser) email prefilled: "${masked(await page.locator("#start-email").inputValue().catch(() => "(no field)"))}"`);
    await page.locator("#start-task").fill("Move each empty tote from the cart back to the end of the conveyor.");
    await page.locator("#start-location").pressSequentially("Austin", { delay: 30 });
    await page.getByRole("option", { name: /Austin/ }).first().click();
    await page.waitForTimeout(400);
    await page.locator("#start-email").fill(j.email);
    await page.getByRole("button", { name: "Post my job", exact: true }).click();
    await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
    const requestId = payload(new URL(page.url()).pathname.split("/").pop()!).requestId as string;
    await page.waitForTimeout(1500);
    note(`SECOND (proven browser) record: ${JSON.stringify((await jobRecord(request, requestId)).access)}`);
    await page.close();
  });
  await safely("held description: proven by code, then held, says where, reworded", async () => {
    const task = [
      "Pick up each sealed carton from the end of the packing conveyor and place it on the cart beside it.",
      "Cartons are about 16 x 12 x 10 inches and weigh up to 25 lb.",
      "If anything jams, the shift lead is on 512 555 0142 and walks over.",
      "About 200 an hour over one 8-hour shift.",
    ].join("\n");
    const held = await postAndProve(browser, request, 2, task);
    const rows = await outbox(request, held.requestId);
    for (const row of rows.filter(row => row.to && !row.kind.startsWith("robot_team"))) note(`HELD EMAIL "${row.subject}" :: ${flat(masked(row.body.replace(/\/capture-upload\/[A-Za-z0-9_.-]+/g, "/capture-upload/<token>")), 900)}`);
    await held.page.reload({ waitUntil: "networkidle" });
    await held.page.waitForTimeout(1500);
    note(`HELD page after proof: ${flat(masked(await held.page.locator("body").innerText()), 2500)}`);
    await shot(held.page, "54-held-after-proof");
    await fold(held.page, "held reword Save and post", held.page.getByRole("button", { name: "Save and post" }));
    const box = held.page.locator("#dj-reword");
    if (await box.count()) {
      await box.fill(task.replace("If anything jams, the shift lead is on 512 555 0142 and walks over.\n", ""));
      await held.page.getByRole("button", { name: "Save and post" }).click();
      await held.page.waitForTimeout(2500);
      note(`HELD after reword: ${flat(await held.page.locator("[data-testid=described-status]").innerText().catch(() => ""), 400)}; access ${JSON.stringify((await jobRecord(request, held.requestId)).access)}`);
      await shot(held.page, "55-held-reworded", false);
    }
    await held.context.close();
  });
  note(`ROUTES outside the harness: ${JSON.stringify([...new Set(missing)])}`);
});
