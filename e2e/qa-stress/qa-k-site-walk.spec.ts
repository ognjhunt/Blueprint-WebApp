/**
 * Lane B of the pre-outreach test (2026-12-07): the sites the owner will reach, walked on a phone, all the way.
 * Six kinds of site, each arriving as outreach brings them (a link with the job in it, or the plain home page), at 390 px
 * (Chromium; the WebKit config runs the same file as an iPhone) and once at 1280. Each walk: arrival, "Post a job", the box,
 * "Tell companies more" (the four questions for the kind, "Change", answers kept across a kind change), the address, the
 * email, "Post my job", "A few taps", the job page, what an approved company reads of it, the first email and its private
 * link opened on another device, a video added later, companies answering, the site seeing who will take the job and why,
 * the introduction asked for, both introduction emails, and the follow-up questions later.
 *
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "ANSWER_JOURNEY_APP_PORT=4512 npx playwright test --config playwright.qa-stress.config.ts e2e/qa-stress/qa-k-site-walk.spec.ts --trace off --output test-results/qa-k/_pw"
 *   (QA_K_ONLY=hotel-laundry runs one person; the notes and screenshots go to test-results/qa-k/<run>/.)
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import {
  BANNED, ORIGIN, OUT, PERSONAS, RUN, banned, bodyText, briefOff, briefOn, check, companyIdOf, csrf, deliverOutbox, firestoreDoc, flat, jobDetailLabels,
  jobKindLabel, jobRecord, layout, newWatch, nextIp, note, outbox, pickSitePlace, requestIdOfToken, shot, siteContext, timer, tokenOf, untilListed, untilRows,
  watchPage, type Persona, type Watch,
} from "./qa-k-site-lib";
import { approvedCompany, companyAnswer, companyJob, companyPilotPress, qaCompany, saveOffer, type QaCompany } from "./qa-e-helpers";
import { PILOT_OFFER_JOB_TYPE_LABELS } from "../../client/src/lib/pilotOffers";
import { companyBrowser } from "../helpers/journey";
import { composeJobDescription } from "../../client/src/lib/jobDetails";

test.describe.configure({ mode: "serial", timeout: 900_000 });

const stamp = String(Date.now());
const companies: Record<string, QaCompany> = {};
const only = process.env.QA_K_ONLY;
const personas = PERSONAS.filter(p => !only || only.split(",").includes(p.id));

test.beforeAll(async ({ request }) => {
  await briefOn(request, 0);
  for (const word of ["alder", "birch", "cedar"]) {
    companies[word] = qaCompany(word, stamp);
    await approvedCompany(request, companies[word]);
  }
  // Alder takes every kind of job, Birch takes the heavier ones, Cedar the food and linen jobs; each offer is its own.
  await saveOffer(request, companies.alder, { kinds: ["laundry_folding", "transport", "palletizing", "cleaning", "food_portioning", "packing_kitting"], states: "all_us" });
  await saveOffer(request, companies.birch, { kinds: ["palletizing", "transport", "packing_kitting"], states: "all_us", maxKg: 40 });
  await saveOffer(request, companies.cedar, { kinds: ["food_portioning", "laundry_folding", "packing_kitting"], states: "all_us" });
});
test.afterAll(async ({ request }) => { await briefOff(request); });

type Walk = { persona: Persona; size: "phone" | "desktop"; browser: Browser; request: import("@playwright/test").APIRequestContext };

/** Phase 1: arrive, post. Returns the page, the job's token, and what was posted. */
async function postSite({ persona, size, browser }: Walk, via: "link" | "home", watch: Watch) {
  const id = `${persona.id}-${size}`;
  const t = timer(id);
  const { context, ip } = await siteContext(browser, size, watch);
  const page = await context.newPage();
  watchPage(page, watch);
  const email = `site-k-${persona.id}-${size}-${RUN}@example.test`;
  const words = persona.link?.job ?? persona.words ?? "";
  const label = jobKindLabel(persona.kind);

  /* arrival */
  if (via === "link" && persona.link) {
    const qs = new URLSearchParams({ job: persona.link.job, ...(persona.link.example ? { example: persona.link.example } : {}), ...(persona.link.ref ? { ref: persona.link.ref } : {}) });
    await page.goto(`/post?${qs}`, { waitUntil: "networkidle" });
    await expect(page.locator("#start-task")).toHaveValue(persona.link.job);
    check(`${id}:link-line`, /Filled in from your link/.test(await bodyText(page)), "the line that says the box was filled from the link is missing");
  } else {
    await page.goto(persona.link?.ref ? `/?ref=${persona.link.ref}` : "/", { waitUntil: "networkidle" });
    await shot(page, id, "01-home");
    note(`HOME ${id}: ${flat(await bodyText(page), 1200)}`);
    if (persona.tile) {
      await page.getByRole("link", { name: new RegExp(persona.tile === "portion" ? "Portion food" : persona.tile, "i") }).first().click();
      await page.waitForURL(/\/post/);
    } else {
      await page.getByRole("link", { name: "Post a job" }).first().click();
      await page.waitForURL(/\/post/);
    }
    await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
  }
  t.mark("arrive and reach the box");
  await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible();
  await shot(page, id, "02-form-empty");
  note(`FORM ${id} (arrived by ${via}${persona.tile ? ", tile" : ""}): ${flat(await bodyText(page), 1500)}`);
  await layout(page, id, "form-empty");

  /* the box */
  if (!(via === "link" && persona.link) && !persona.tile) {
    await page.locator("#start-task").fill(words);
  }
  const box = await page.locator("#start-task").inputValue();
  expect(box.trim().length).toBeGreaterThan(10);
  t.mark("the box");

  /* "Tell companies more": the four questions for the kind */
  const details = page.locator("fieldset.dj-details");
  await expect(details).toBeVisible();
  const kindLine = flat(await page.locator("#start-details-kind").innerText());
  note(`KINDLINE ${id}: ${kindLine}`);
  check(`${id}:kind-read`, kindLine.includes(label), `expected "Questions for: ${label}", the page says "${kindLine}"`);
  const expectedLabels = jobDetailLabels(persona.kind);
  const shownLabels = await details.locator("label.bare-label").allInnerTexts();
  check(`${id}:four-labels`, JSON.stringify(shownLabels.map(s => s.trim())) === JSON.stringify([...expectedLabels]), { shownLabels, expectedLabels });
  const hints = await details.locator("textarea").evaluateAll(els => els.map(el => (el as HTMLTextAreaElement).placeholder));
  note(`HINTS ${id}: ${JSON.stringify(hints)}`);
  await shot(page, id, "03-details-open");
  await layout(page, id, "details");

  const fieldKeys = ["handles", "where", "often", "unusual"];
  for (let i = 0; i < 4; i++) await page.locator(`#start-detail-${fieldKeys[i]}`).fill(persona.details[i]);
  // "Change": a different kind brings different labels and keeps the four answers in their places.
  await page.locator("#start-details-kind").getByRole("button", { name: "Change" }).click();
  const select = page.locator("#start-details-kind-select");
  await expect(select).toBeVisible();
  const options = await select.locator("option").allInnerTexts();
  note(`KINDS OFFERED ${id}: ${options.join(" | ")}`);
  await select.selectOption(persona.detour);
  await expect(page.locator("#start-details-kind")).toContainText(jobKindLabel(persona.detour));
  const detourLabels = await details.locator("label.bare-label").allInnerTexts();
  const values = await Promise.all(fieldKeys.map(k => page.locator(`#start-detail-${k}`).inputValue()));
  check(`${id}:detour-labels`, JSON.stringify(detourLabels.map(s => s.trim())) === JSON.stringify([...jobDetailLabels(persona.detour)]), { detourLabels });
  check(`${id}:answers-survive-change`, JSON.stringify(values) === JSON.stringify(persona.details), { values });
  await shot(page, id, "04-after-change");
  await page.locator("#start-details-kind").getByRole("button", { name: "Change" }).click();
  await page.locator("#start-details-kind-select").selectOption(persona.kind);
  await expect(page.locator("#start-details-kind")).toContainText(label);
  const valuesBack = await Promise.all(fieldKeys.map(k => page.locator(`#start-detail-${k}`).inputValue()));
  check(`${id}:answers-survive-change-back`, JSON.stringify(valuesBack) === JSON.stringify(persona.details), { valuesBack });
  t.mark("the four questions, Change, and back");

  /* address, email, post */
  await pickSitePlace(page, persona.place.label, { country: "US", city: persona.place.city, state: persona.place.state });
  await page.locator("#start-email").fill(email);
  const button = page.getByRole("button", { name: "Post my job", exact: true });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await shot(page, id, "05-form-filled");
  note(`FORM FILLED ${id}: ${flat(await bodyText(page), 2200)}`);
  t.mark("address and email");
  const posted = page.waitForRequest(r => r.method() === "POST" && /\/api\/inbound-request$/.test(new URL(r.url()).pathname));
  const answered = page.waitForResponse(r => r.request().method() === "POST" && /\/api\/inbound-request$/.test(new URL(r.url()).pathname));
  await button.click();
  const body = (await posted).postDataJSON();
  const response = await answered;
  expect(response.status()).toBeLessThan(300);
  const sentWords: string = body.description ?? body.task ?? body.taskDescription ?? JSON.stringify(body);
  const composed = composeJobDescription(box, Object.fromEntries(fieldKeys.map((k, i) => [k, persona.details[i]])), persona.kind);
  note(`POSTED BODY KEYS ${id}: ${Object.keys(body).join(",")}`);
  check(`${id}:composed-description-sent`, sentWords.includes(`${expectedLabels[0]}: `) && sentWords.includes(persona.details[3].replace(/\.$/, "")), { sentWords: sentWords.slice(0, 600), composed: composed.slice(0, 400) });
  if (persona.link?.ref && via === "link") check(`${id}:ref-sent`, JSON.stringify(body).includes(persona.link.ref), "the link's ref is not in the posted body");
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000, waitUntil: "commit" });
  t.mark("Post my job to the first screen after it");
  const token = new URL(page.url()).pathname.split("/").pop()!;
  const requestId = requestIdOfToken(token);
  return { id, t, page, context, ip, email, token, requestId, box, composed, label };
}


const local = (url: string) => { const u = new URL(url); return `${ORIGIN}${u.pathname}${u.search}`; };
async function safely(id: string, label: string, run: () => Promise<void>) {
  const started = Date.now();
  try { await run(); note(`OK ${id} ${label} (${Date.now() - started} ms)`); }
  catch (error) { check(`${id}:${label}:blocked`, false, flat(String(error), 700)); }
}
const mailText = (row: { subject: string; body: string }) => `${row.subject}\n${row.body}`;

/** The whole walk for one person at one width. */
async function fullWalk({ persona, size, browser, request }: Walk, index: number, via: "link" | "home", options: { video?: boolean } = {}) {
  const watch = newWatch();
  const site = await postSite({ persona, size, browser, request }, via, watch);
  const { id, t, page, requestId, token, email } = site;
  const jobUrl = `/capture-upload/${token}`;
  const secrets = [persona.street.split(",")[0], persona.street.split(",")[0].split(" ").slice(1, 3).join(" "), email, `site-k-${persona.id}`];
  const kindWords = [...persona.details, site.box];

  /* A few taps */
  const asked: string[] = [];
  await safely(id, "taps", async () => {
    const heading = page.locator("#dj-taps-question");
    const posted = page.locator(".dj-posted h1");
    const loading = page.getByText("Checking where your job stands", { exact: false });
    for (let step = 0; step < 10; step++) {
      await expect.poll(async () => {
        if (await posted.isVisible().catch(() => false)) return "posted";
        if (await loading.isVisible().catch(() => false)) return "loading";
        const q = (await heading.innerText({ timeout: 500 }).catch(() => ""))?.trim();
        if (q && !/^Choosing questions/.test(q)) return "question";
        if (await page.getByRole("heading", { level: 1, name: "Your job", exact: true }).isVisible().catch(() => false)) return "job";
        return "wait";
      }, { timeout: 40_000, intervals: [100, 200, 300] }).toMatch(/^(posted|question|job)$/);
      if (!(await heading.isVisible().catch(() => false))) break;
      const q = (await heading.innerText({ timeout: 1000 }).catch(() => ""))?.trim();
      if (!q || /^Choosing questions/.test(q)) { await page.waitForTimeout(300); continue; }
      asked.push(`${flat(await page.locator(".dj-taps-count").innerText().catch(() => ""), 20)} ${q}`);
      if (asked.length === 1) { await shot(page, id, "06-taps-first"); note(`TAPS FIRST ${id}: ${flat(await bodyText(page), 1200)}`); await layout(page, id, "taps"); }
      const numeric = await page.locator(".dj-taps-number").count();
      if (numeric) { await page.locator(".dj-taps-number input[name=value]").fill("30"); await page.locator(".dj-taps-number button[type=submit]").click(); }
      else await page.locator(".dj-chips button:not(.dj-chip-quiet)").first().click();
      await expect(heading.filter({ hasText: q })).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
    }
  });
  note(`TAPS ASKED ${id}: ${JSON.stringify(asked)}`);
  t.mark("the quick questions");
  await safely(id, "posted-state", async () => {
    await expect(page.locator(".dj-posted h1")).toBeVisible({ timeout: 30_000 });
    await shot(page, id, "07-posted");
    note(`POSTED STATE ${id}: ${flat(await bodyText(page), 1200)}`);
    await layout(page, id, "posted");
    await page.getByRole("button", { name: "See my job", exact: true }).click();
  });
  await expect(page.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible();
  await expect(page.getByText("Checking where your job stands")).toHaveCount(0, { timeout: 30_000 });
  t.mark("See my job");
  await shot(page, id, "08-job-page");
  const jobText = await bodyText(page);
  note(`JOB PAGE ${id}: ${flat(jobText, 4500)}`);
  await layout(page, id, "job-page");
  check(`${id}:job-page-words`, banned(jobText, kindWords).length === 0, banned(jobText, kindWords));
  const listedAtPost = (await jobRecord(request, requestId)).access;
  note(`LISTED right after posting ${id}: ${JSON.stringify(listedAtPost)}`);

  /* the first email, and its private link opened on another device */
  let code = "";
  let emailLink = "";
  await safely(id, "first-email", async () => {
    const rows = await untilRows(request, requestId, r => r.some(x => x.kind === "task_received"));
    const first = rows.find(x => x.kind === "task_received");
    expect(first, `the first email (kinds: ${rows.map(r => r.kind).join(",")})`).toBeTruthy();
    note(`FIRST EMAIL ${id} to=*@${first!.to.split("@")[1]} subject="${first!.subject}" body: ${flat(first!.body, 1800)}`);
    const match = /code:\s*(\d{3}) ?(\d{3})/.exec(first!.body);
    code = match ? `${match[1]}${match[2]}` : "";
    emailLink = /https?:\/\/\S+\/capture-upload\/\S+/.exec(first!.body)?.[0]?.replace(/[.,)]+$/, "") ?? "";
    check(`${id}:first-email-link`, Boolean(emailLink), "no private link in the first email");
    check(`${id}:first-email-code`, Boolean(code), "no 6-digit code in the first email");
    check(`${id}:first-email-words`, banned(mailText(first!), kindWords).length === 0, banned(mailText(first!), kindWords));
    for (const name of [companies.alder.name, companies.alder.email]) check(`${id}:first-email-no-company`, !mailText(first!).includes(name), name);
  });
  t.mark("the first email");
  await safely(id, "another-device", async () => {
    expect(emailLink).toBeTruthy();
    const other = await siteContext(browser, size, watch);
    const tab = await other.context.newPage();
    watchPage(tab, watch);
    const status = tab.waitForResponse(r => r.url().includes("/status") && r.request().method() === "GET", { timeout: 30_000 });
    await tab.goto(local(emailLink), { waitUntil: "domcontentloaded" });
    expect((await status).status()).toBe(200);
    await expect(tab.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(tab.getByText(/Checking (where your job stands|your link)/)).toHaveCount(0, { timeout: 30_000 });
    await shot(tab, id, "09-other-device");
    const other_text = await bodyText(tab);
    note(`OTHER DEVICE ${id}: ${flat(other_text, 2500)}`);
    await layout(tab, id, "other-device");
    check(`${id}:other-device-shows-job`, kindWords.slice(0, 1).every(w => other_text.includes(w.replace(/\.$/, "").slice(0, 25))), "the private link's page does not show the site's own words");
    check(`${id}:other-device-no-wrong-address`, !/Wrong address\? Change it/.test(other_text), "an unproven-only line shows on a proven job");
    await other.context.close();
  });
  t.mark("the private link on another device");
  const record = await untilListed(request, requestId);
  check(`${id}:listed-after-proof`, record.access.listed, record.access);

  /* what an approved company sees of this job */
  await safely(id, "company-view", async () => {
    const view = await companyJob(request, companies.alder, requestId);
    expect(view.status).toBe(200);
    const item = JSON.stringify(view.body);
    fs.writeFileSync(`${OUT}/${id}-company-item.json`, JSON.stringify(view.body, null, 2));
    note(`COMPANY ITEM ${id}: keys=${Object.keys(view.body ?? {}).join(",")} :: ${flat(item, 3000)}`);
    for (const detail of persona.details) check(`${id}:company-sees-detail`, item.includes(detail.replace(/\.$/, "")), `missing: ${detail}`);
    check(`${id}:company-sees-words`, item.includes(site.box.replace(/\.$/, "").slice(0, 40)), "the site's own words are missing");
    check(`${id}:company-sees-labels`, item.includes(jobDetailLabels(persona.kind)[0]), "the composed labels are missing");
    for (const secret of secrets) check(`${id}:company-no-private`, !item.toLowerCase().includes(secret.toLowerCase()), `company item holds "${secret}"`);
    check(`${id}:company-city-state`, item.includes(persona.place.city), "the city is not shown");
    check(`${id}:company-words`, banned(flat(item, 60_000), kindWords).length === 0, banned(flat(item, 60_000), kindWords));
    const co = await companyBrowser(browser, companies.alder as never, watch.missing, requestId, { viewport: size === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 900 }, acceptTerms: false });
    const cp = co.page;
    await expect(cp.getByText(persona.details[0].replace(/\.$/, "").slice(0, 30)).first()).toBeVisible({ timeout: 30_000 });
    await shot(cp, id, "10-company-page");
    const companyText = await bodyText(cp);
    note(`COMPANY PAGE ${id}: ${flat(companyText, 3500)}`);
    await layout(cp, id, "company-page");
    for (const secret of secrets) check(`${id}:company-page-no-private`, !companyText.toLowerCase().includes(secret.toLowerCase()), `company page shows "${secret}"`);
    await co.context.close();
  });
  t.mark("what a company sees");

  /* a video, later */
  if (options.video) await safely(id, "add-video", async () => {
    await page.goto(jobUrl, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("add-video-card")).toBeVisible({ timeout: 30_000 });
    note(`ADD VIDEO CARD ${id}: ${flat(await page.getByTestId("add-video-card").innerText(), 600)}`);
    await shot(page, id, "11-add-video-card");
    await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
    await shot(page, id, "12-video-agree");
    note(`VIDEO AGREE ${id}: ${flat(await bodyText(page), 1500)}`);
    await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
    const uploaded = page.waitForResponse(r => r.request().method() === "POST" && /\/api\/self-capture\/uploads\/[^/]+(?:\/parts\/complete)?$/.test(new URL(r.url()).pathname), { timeout: 60_000 });
    await page.locator('input[type="file"]').first().setInputFiles("e2e/fixtures/synthetic-transport.mp4");
    expect((await uploaded).status()).toBeLessThan(300);
    await expect(page.getByText("Video received.", { exact: true }).first().or(page.getByText("We're watching your video.", { exact: true }).first())).toBeVisible({ timeout: 60_000 });
    await shot(page, id, "13-video-received");
    note(`VIDEO RECEIVED ${id}: ${flat(await bodyText(page), 1800)}`);
    await layout(page, id, "video-received");
  });
  t.mark("a video added later");

  /* a site that asks first: "Ask to meet" on the offer that fits, then the company confirms (odd walks); the others accept an application */
  const mode = index % 2 === 1 ? "ask" : "accept";
  let introduced = false;
  if (mode === "ask") await safely(id, "ask-to-meet", async () => {
    const tab = await page.context().newPage();
    await tab.goto(local(emailLink), { waitUntil: "domcontentloaded" });
    await expect(tab.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(tab.getByText(/Checking (where your job stands|your link)/)).toHaveCount(0, { timeout: 30_000 });
    await tab.close();
    await page.goto(jobUrl, { waitUntil: "domcontentloaded" });
    const ask = page.getByRole("button", { name: "Ask to meet", exact: true }).first();
    await expect(ask).toBeVisible({ timeout: 30_000 });
    await ask.scrollIntoViewIfNeeded();
    await shot(page, id, "15-before-ask");
    t.mark("ready to press Ask to meet");
    await ask.click();
    await expect(page.getByText(/each other's contact details|asked|waiting for/i).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, id, "16-asked");
    note(`ASKED ${id}: ${flat(await bodyText(page), 2000)}`);
    const confirmed = await companyPilotPress(request, companies.alder, requestId, "confirm");
    note(`CONFIRM ${id}: ${confirmed.status} ${flat(JSON.stringify(confirmed.body), 300)}`);
    check(`${id}:company-confirm`, confirmed.status === 200, confirmed);
    introduced = confirmed.status === 200;
  });

  /* companies answer */
  const answers = {
    alder: { state: "interested", inputs: `We fold with a two-arm robot and can start with a visit next week. ${persona.kind} is work we do now.` },
    birch: { state: "declined", inputs: "Our robots handle heavy cartons only, so this is not a fit for us." },
    cedar: { state: "needs_something", inputs: "How wide is the table, and is there a door the robot passes through?" },
  } as const;
  await safely(id, "company-answers", async () => {
    for (const word of ["alder", "birch", "cedar"] as const) {
      if (word === "alder" && mode === "ask") continue;
      const out = await companyAnswer(request, companies[word], requestId, answers[word].state, answers[word].inputs);
      note(`ANSWER ${id} ${word} ${answers[word].state}: ${out.status} ${flat(JSON.stringify(out.body), 300)}`);
      check(`${id}:answer-${word}-accepted`, out.status === 200, out);
    }
  });
  t.mark("three companies answer");
  let siteTab = page;
  await safely(id, "site-sees-answers", async () => {
    await page.goto(jobUrl, { waitUntil: "domcontentloaded" });
        await expect(page.getByText(companies.alder.name).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, id, "14-answers");
    const text = await bodyText(page);
    note(`ANSWERS PAGE ${id}: ${flat(text, 5000)}`);
    await layout(page, id, "answers");
    for (const word of ["alder", "birch", "cedar"] as const) if (!(word === "alder" && mode === "ask")) check(`${id}:site-sees-${word}`, text.includes(companies[word].name), `${companies[word].name} is not on the page`);
    check(`${id}:site-sees-why-declined`, /heavy cartons only/.test(text), "the declining company's reason is not shown");
    check(`${id}:site-sees-question`, /How wide is the table/.test(text), "the company's question is not shown");
    for (const word of ["alder", "birch", "cedar"] as const)
      check(`${id}:no-company-contact-before-intro`, !text.includes(companies[word].email) && !text.includes(companies[word].contact), `${word} contact shown before an introduction`);
    check(`${id}:answers-words`, banned(text, kindWords).length === 0, banned(text, kindWords));
  });
  t.mark("the site reads the answers");

  /* the introduction */
  if (mode === "accept") await safely(id, "introduction", async () => {
    const entry = page.locator("li").filter({ has: page.getByRole("heading", { name: companies.alder.name }) }).first();
    const accept = entry.getByRole("button", { name: /^Accept( this offer)?$/ });
    await expect(accept).toBeVisible({ timeout: 20_000 });
    note(`ACCEPT ENTRY ${id}: ${flat(await entry.innerText(), 900)}`);
    await accept.scrollIntoViewIfNeeded();
    await shot(page, id, "15-before-accept");
    if (false as boolean) {
      // The site taps the emailed link on this same phone first: it marks this browser, then it presses.
      const tab = await page.context().newPage();
      await tab.goto(local(emailLink), { waitUntil: "domcontentloaded" });
      await expect(tab.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible({ timeout: 30_000 });
      await tab.close();
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(accept).toBeVisible({ timeout: 20_000 });
    }
    t.mark("ready to press Accept");
    await accept.click();
    {
      // The press from a browser the emailed link never opened: the page asks for the code beside the press.
      const field = page.getByLabel("Enter the 6-digit code from the email");
      await expect(field).toBeVisible({ timeout: 20_000 });
      await shot(page, id, "16-asks-code");
      note(`CODE ASK ${id}: ${flat(await entry.innerText(), 900)}`);
      await field.fill(code);
      await page.getByRole("button", { name: "Use code", exact: true }).click();
      await expect(page.getByText("Code accepted. Press the button again.")).toBeVisible({ timeout: 20_000 });
      await accept.click();
    }
    await expect(page.getByText(`We are emailing you and ${companies.alder.name}`, { exact: false }).or(page.getByText("each other's contact details", { exact: false })).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, id, "17-accepted");
    note(`ACCEPTED ${id}: ${flat(await entry.innerText(), 900)}`);
    introduced = true;
  });
  t.mark("the introduction press");

  /* both introduction emails */
  await safely(id, "introduction-emails", async () => {
    expect(introduced).toBe(true);
    const rows = await untilRows(request, requestId, r => r.some(x => x.kind === "introduction_made_site") && r.some(x => x.kind === "introduction_made_company"));
    const toSite = rows.find(x => x.kind === "introduction_made_site");
    const toCompany = rows.find(x => x.kind === "introduction_made_company");
    expect(toSite && toCompany, `introduction rows: ${rows.map(r => r.kind).join(",")}`).toBeTruthy();
    note(`INTRO EMAIL TO SITE ${id}: "${toSite!.subject}" ${flat(toSite!.body, 1500)}`);
    note(`INTRO EMAIL TO COMPANY ${id}: "${toCompany!.subject}" ${flat(toCompany!.body, 1500)}`);
    check(`${id}:intro-site-has-company-contact`, toSite!.body.includes(companies.alder.email) && toSite!.body.includes(companies.alder.name), "the site's email lacks the company's name or address");
    check(`${id}:intro-company-has-site-contact`, toCompany!.body.includes(email), "the company's email lacks the site's address");
    check(`${id}:intro-company-has-place`, /Quillfeather|Marrowbone|Tallowmere|Brindlewick|Ostrander|Larkspur/.test(toCompany!.body), "the company's email lacks the place the site gave");
    check(`${id}:intro-words`, banned(`${mailText(toSite!)}\n${mailText(toCompany!)}`, kindWords).length === 0, banned(`${mailText(toSite!)}\n${mailText(toCompany!)}`, kindWords));
    const sent = await deliverOutbox(request);
    note(`DELIVERED ${id}: ${JSON.stringify(sent.map(m => ({ to: m.to.map(a => a.replace(/^[^@]+/, "*")), subject: m.subject })))}`);
    const toSiteAddr = sent.filter(m => m.to.includes(email.toLowerCase()));
    check(`${id}:site-got-mail-after-intro`, toSiteAddr.length >= 1, sent.map(m => m.subject));
    const events = (await jobRecord(request, requestId)).billable.filter(row => row.companyId === companyIdOf(companies.alder.email));
    check(`${id}:one-recorded-introduction`, events.filter(row => row.status !== "void").length === 1, events);
  });
  t.mark("both introduction emails");
  await safely(id, "site-after-intro", async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(companies.alder.name).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, id, "18-after-intro");
    const text = await bodyText(page);
    note(`PAGE AFTER INTRO ${id}: ${flat(text, 3500)}`);
    check(`${id}:page-shows-company-contact-after`, text.includes(companies.alder.email) || /@/.test(text), "the introduced company's contact details are not on the page");
    await layout(page, id, "after-intro");
  });

  /* the follow-up questions, later */
  await safely(id, "follow-up", async () => {
    const at = Date.now() + 15 * 86_400_000;
    for (let pass = 0; pass < 2; pass++) await request.post(`${ORIGIN}/api/reliability/outcomes?atMs=${at}`);
    const rows = await untilRows(request, requestId, r => r.some(x => x.kind === "job_outcome_question" && x.to === email.toLowerCase()), 40);
    const mine = rows.filter(x => x.kind === "job_outcome_question");
    note(`FOLLOW-UP ROWS ${id}: ${mine.map(r => `${r.status} to=${r.to ? "*@" + r.to.split("@")[1] : "-"} "${r.subject}"`).join(" | ")}`);
    const forSite = mine.find(x => x.to === email.toLowerCase());
    expect(forSite, "the site's follow-up email").toBeTruthy();
    note(`FOLLOW-UP EMAIL ${id}: "${forSite!.subject}" ${flat(forSite!.body, 1500)}`);
    check(`${id}:follow-up-words`, banned(mailText(forSite!), kindWords).length === 0, banned(mailText(forSite!), kindWords));
    const links = [...forSite!.body.matchAll(/https?:\/\/\S+/g)].map(m => m[0].replace(/[.,)]+$/, "")).filter(u => /job-outcomes/.test(u));
    expect(links.length, "answer links in the follow-up email").toBeGreaterThan(0);
    const other = await siteContext(browser, size, watch);
    const tab = await other.context.newPage();
    await tab.goto(local(links[0]), { waitUntil: "domcontentloaded" });
    await shot(tab, id, "19-follow-up-link");
    note(`FOLLOW-UP PAGE ${id}: ${flat(await bodyText(tab), 900)}`);
    await layout(tab, id, "follow-up");
    const press = tab.getByRole("button", { name: "Record this answer" });
    if (await press.count()) { await press.click(); await tab.waitForLoadState("domcontentloaded"); }
    await shot(tab, id, "20-follow-up-thanks");
    note(`FOLLOW-UP THANKS ${id}: ${flat(await bodyText(tab), 600)}`);
    await other.context.close();
  });
  t.mark("the follow-up questions");

  check(`${id}:watch`, watch.pageErrors.length === 0 && watch.serverErrors.length === 0 && watch.failedRequests.length === 0, watch);
  note(`WATCH ${id}: consoleErrors=${JSON.stringify(watch.consoleErrors)} missing=${JSON.stringify(watch.missing.slice(0, 5))}`);
  fs.writeFileSync(`${OUT}/${id}-state.json`, JSON.stringify({ requestId, email, asked, steps: t.steps }, null, 2));
  await page.context().close();
}

personas.forEach((persona, index) => {
  test(`${persona.id} (${persona.who}), phone: ${persona.link ? "outreach link" : "home page"}, start to follow-up`, async ({ browser, request }) => {
    await fullWalk({ persona, size: "phone", browser, request }, index, persona.link ? "link" : "home", { video: persona.id === "hotel-laundry" });
  });
});

// Once at 1280, and a link person who arrives on the plain home page instead.
test("office-cleaning (an office building's cleaning manager), 1280: home page, start to follow-up", async ({ browser, request }) => {
  const persona = PERSONAS.find(p => p.id === "office-cleaning")!;
  if (only && !only.split(",").includes(persona.id)) test.skip();
  await fullWalk({ persona: { ...persona, id: "office-cleaning-1280" }, size: "desktop", browser, request }, 0, "home");
});
test("hospital-supplies, phone: the same person arrives on the plain home page and types the job", async ({ browser, request }) => {
  const persona = PERSONAS.find(p => p.id === "hospital-supplies")!;
  if (only && !only.split(",").includes(persona.id)) test.skip();
  await fullWalk({ persona: { ...persona, id: "hospital-supplies-home" }, size: "phone", browser, request }, 1, "home");
});
