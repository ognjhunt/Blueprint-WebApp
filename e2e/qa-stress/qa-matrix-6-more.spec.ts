/**
 * The job matrix, part 6 (stress test 2026-12-04, section B): 123 rows part 1 does not have (`qa-matrix-6-data.ts`): new
 * kinds, jobs that should perhaps not be served as asked, more shapes, personal data hidden in the words, more places
 * and more email addresses, each posted through the real start form at its width, with its quick questions answered as
 * its row says (all, skip, not sure, or wrong and then changed on the job page), then read through every surface a
 * company and the site read, with part 1's checks (`checkRow`). Run it at a person's pace (`QA_PACE=person`,
 * `e2e/helpers/personPace.ts`): the press, then the page's reads and 2 to 3 s, then the next step.
 *
 * For each row `result.json` records: posted or refused (and the words the site saw), the kind and title read, listed or
 * held and why, every company surface, the quick questions asked, the timings, page errors, axe and overflow.
 *
 * Run (serialized with the other emulator suites; its evidence in a folder of its own):
 *   QA_PACE=person QA_MATRIX_DIR=output/qa-2026-12-04/matrix6 flock /tmp/blueprint-audit-emulators.lock \
 *     npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth --project demo-blueprint-reliability \
 *     --config firebase.json "npx playwright test --config playwright.qa-matrix.config.ts e2e/qa-stress/qa-matrix-6-more.spec.ts --trace off"
 */
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, companyIdOf, jobRecord, localOnly, signIn } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { approvedCompany, companyG, offerBody, payloadOf, publishOffer, tokenOf, type Approved } from "./qa-g-lib";
import { matrix6Rows, type Row6 } from "./qa-matrix-6-data";
import { MATRIX_DIR, RUN, checkRow, finding, leasedIp, newWatch, nextIp, rowDir, save, siteEmailFor, tapsEnd, walkTaps, watchPage,
  type Posted, type Watch } from "./qa-matrix-lib";

test.describe.configure({ mode: "default", timeout: 300_000 });

const ROWS = matrix6Rows(RUN);
let reader: Approved;
let offerer: Approved;
const summary: Array<Record<string, unknown>> = [];

test.beforeAll(async ({ request }) => {
  expect((await request.post(`${ORIGIN}/api/reliability/job-brief?on=1`)).ok()).toBe(true);
  const stamp = RUN.replace(/\d/g, d => "abcdefghij"[Number(d)]);
  const made = path.join(MATRIX_DIR, "_summary", `companies6-${RUN}.json`);
  if (fs.existsSync(made)) {
    for (const [n, word] of [[1, "mxsixreader"], [2, "mxsixoffer"]] as const) {
      const company = { ...companyG(word, stamp, n), ip: leasedIp(35) };
      const approved = { ...company, idToken: await signIn(request, company.email, company.password), companyId: companyIdOf(company.email) };
      if (word === "mxsixreader") reader = approved; else offerer = approved;
    }
    return;
  }
  reader = await approvedCompany(request, { ...companyG("mxsixreader", stamp, 1), ip: leasedIp(35) });
  offerer = await approvedCompany(request, { ...companyG("mxsixoffer", stamp, 2), ip: leasedIp(35) });
  const offer = await publishOffer(request, offerer, { ...offerBody(), kinds: ["pick_and_place", "palletizing"] } as never);
  expect(offer.status, JSON.stringify(offer.body)).toBe(200);
  save("_summary", `companies6-${RUN}.json`, { reader: reader.companyId, offerer: offerer.companyId });
});

test.afterAll(async ({ request }) => {
  await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`).catch(() => undefined);
  await request.post(`${ORIGIN}/api/reliability/planted-names`).catch(() => undefined);
  save("_summary", `summary-6-more-${RUN}-${process.pid}.json`, summary);
});

/* ------------------------------------------------------------------ posting a row of part 6 */

type Posted6 = Posted & { refused?: { field: string; words: string[] }; sent: number; savedNonUs?: boolean; placeSeen?: string[] };

/** The words the form says under each field and in its alerts, right now. */
async function formWords(page: Page) {
  return (await page.locator(".bare-field-error, [role=alert]").allInnerTexts().catch(() => [] as string[]))
    .map(text => text.trim()).filter(Boolean);
}

async function postRow6(browser: Browser, row: Row6, watch: Watch): Promise<Posted6> {
  const geo = row.placeMode === "geo-allowed" || row.placeMode === "geo-denied";
  const size = row.viewport === "390" ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const ip = nextIp();
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip },
    ...(row.placeMode === "geo-allowed" ? { geolocation: { latitude: 30.2672, longitude: -97.7431 }, permissions: ["geolocation"] } : {}) });
  context.setDefaultTimeout(30_000);
  await localOnly(context, watch.missing);
  const page = await context.newPage();
  watchPage(page, watch);
  const typed = row.typedEmail ?? siteEmailFor(row.id);
  const email = typed.trim().toLowerCase();
  const posted: Posted6 = { row, email, ip, context, page, timings: {}, taps: { asked: [], counts: [], backwards: false }, sent: 0 };
  page.on("request", request => { if (request.method() === "POST" && new URL(request.url()).pathname === "/api/inbound-request") posted.sent++; });
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1, name: "Start a job" })).toBeVisible();
  await page.locator("#start-task").fill(row.text);

  // The place, as the row says.
  const field = page.locator("#start-location");
  if (row.placeMode === "pick" || !row.placeMode) {
    await pickSitePlace(page, row.place.label, { country: row.place.country ?? "US", city: row.place.city, state: row.place.state });
  } else if (row.placeMode === "typed") {
    await field.fill(row.place.label);
  } else if (row.placeMode === "choose") {
    // The provider answers the text with several places; the site does not pick before pressing.
    await page.route(url => url.pathname === "/api/location-autocomplete", route => route.fulfill({ json: { suggestions:
      row.choices!.map((choice, index) => ({ label: choice.label, placeId: `synthetic-choice-${index}`, mainText: choice.label, secondaryText: "" })) } }));
    await page.route(url => url.pathname === "/api/location-autocomplete/country", route => {
      const index = Number(/synthetic-choice-(\d+)/.exec(route.request().url())?.[1] ?? 0);
      const choice = row.choices![index] ?? row.choices![0];
      return route.fulfill({ json: { countryCode: choice.country, city: choice.city ?? null, state: choice.state ?? null } });
    });
    await field.fill(row.place.label);
    await page.locator("#start-task").click();
  } else if (geo) {
    // The reverse lookup's keyless provider answered in the browser with one synthetic address (the harness blocks the
    // real host); Google's needs a browser key the harness has none of.
    await page.route(/photon\.komoot\.io\/reverse/, route => route.fulfill({ json: { features: [{ properties: { housenumber: "1",
      street: "Synthetic Way", city: "Austin", state: "Texas", postcode: "78701", country: "United States", countrycode: "US", type: "house" } }] } }));
    await page.getByRole("button", { name: "Use my location" }).click();
    if (row.placeMode === "geo-allowed") {
      await expect(field).not.toHaveValue("", { timeout: 15_000 });
    } else {
      await expect(page.getByText("Location permission is off. You can still type your address.")).toBeVisible({ timeout: 15_000 });
      await pickSitePlace(page, row.place.label, { country: "US", city: row.place.city, state: row.place.state });
    }
  }
  posted.placeSeen = [await field.inputValue().catch(() => "")];
  await page.locator("#start-email").fill(typed);
  const button = page.getByRole("button", { name: /^(Post|Save) my job$/ });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await page.screenshot({ path: path.join(rowDir(row.id), `form-${row.viewport}.png`), fullPage: true }).catch(() => undefined);

  const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request",
    { timeout: 20_000 }).then(response => ({ response, at: Date.now() })).catch(() => null);
  let started = Date.now();
  await button.click();
  if (row.placeMode === "choose" && posted.sent === 0) {
    // Asked to choose: the list is open; the site chooses the first and presses again.
    posted.refused = { field: "place", words: await formWords(page) };
    const options = page.getByRole("listbox", { name: "Location suggestions" }).getByRole("option");
    await expect(options.first()).toBeVisible({ timeout: 10_000 });
    posted.placeSeen.push(...(await options.allInnerTexts()));
    await options.first().click();
    // The post is timed from the press that sends it, not from the first press the form answered by asking to choose.
    started = Date.now();
    await button.click();
  }
  let got = await answered;
  if (!got && posted.sent === 0) {
    // Nothing was sent: the form refused the press. What it said, under which field.
    const words = await formWords(page);
    const field = await page.locator("[aria-invalid=true]").first().getAttribute("id").catch(() => null);
    posted.refused = { field: field ?? "?", words };
    await page.screenshot({ path: path.join(rowDir(row.id), `refused-${row.viewport}.png`), fullPage: true }).catch(() => undefined);
    return posted;
  }
  if (!got) got = { response: await page.waitForResponse(r => new URL(r.url()).pathname === "/api/inbound-request"), at: Date.now() };
  posted.timings.postAnsweredMs = got.at - started;
  const body = await got.response.json().catch(() => ({})) as { captureUrl?: string; requestId?: string; error?: string; field?: string };
  if (got.response.status() >= 300) {
    posted.refused = { field: `server:${body.field ?? "?"}`, words: [String(body.error ?? got.response.status()), ...(await formWords(page))] };
    return posted;
  }
  const saved = page.getByRole("heading", { name: "Your job is saved." });
  const taps = page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000, waitUntil: "commit" }).then(() => "taps").catch(() => null);
  const outcome = await Promise.race([taps, saved.waitFor({ timeout: 30_000 }).then(() => "saved").catch(() => null)]);
  if (outcome === "saved" || (await saved.isVisible().catch(() => false))) {
    posted.savedNonUs = true;
    posted.token = tokenOf(body.captureUrl) ?? undefined;
    posted.requestId = posted.token ? String(payloadOf(posted.token).requestId) : body.requestId;
    return posted;
  }
  posted.token = new URL(page.url()).pathname.split("/").pop()!;
  posted.requestId = String(payloadOf(posted.token).requestId);
  return posted;
}

/* ------------------------------------------------------------------ the quick questions, wrong and then changed */

/** Every question answered wrong: a number far off (999), else the last choice. */
async function walkWrong(posted: Posted) {
  const { page } = posted;
  const heading = page.locator("#dj-taps-question");
  const end = tapsEnd(page);
  for (let step = 0; step < 14; step++) {
    await expect(heading.or(end).first()).toBeVisible({ timeout: 30_000 });
    if (await end.isVisible().catch(() => false)) break;
    const question = (await heading.innerText({ timeout: 1_000 }).catch(() => null))?.trim();
    if (!question) continue;
    if (/^Choosing questions/.test(question)) { await page.waitForTimeout(300); continue; }
    if (!posted.taps.asked.includes(question)) posted.taps.asked.push(question);
    if (await page.locator(".dj-taps-number").count()) {
      await page.locator(".dj-taps-number input[name=value]").fill("999");
      await page.locator(".dj-taps-number button[type=submit]").click();
    } else {
      await page.locator(".dj-chips button:not(.dj-chip-quiet)").last().click();
    }
    await expect(heading.filter({ hasText: question })).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
  }
  await expect(end).toBeVisible({ timeout: 30_000 });
}

/** On the job page: "Change" walks the answers again; each changed to 12, or the first choice. What the page offered. */
async function changeAnswers(posted: Posted, out: Record<string, unknown>) {
  const { page } = posted;
  // The page's own questions left (the brief's, asked only here) come first: "Change" walks the answers again once each
  // is answered or skipped (`JobFacts`). "Change <field>" beside a value read from the description is another control.
  const region = page.getByRole("region", { name: "A few quick questions help companies answer" });
  const skipped: string[] = [];
  for (let step = 0; step < 8; step++) {
    const skip = region.getByRole("button", { name: "Skip", exact: true });
    if (!(await skip.count())) break;
    skipped.push((await region.locator("[role=group] p").first().innerText().catch(() => "?")).slice(0, 80));
    await skip.first().click();
    await page.waitForTimeout(300);
  }
  out.skippedOnJobPage = skipped;
  const change = region.getByRole("button", { name: /^(Change|Answer them)$/ });
  await change.first().waitFor({ timeout: 5_000 }).catch(() => undefined);
  out.changeOffered = await change.count();
  if (!out.changeOffered) return;
  await change.first().click();
  const changed: string[] = [];
  const question = region.locator("[role=group] .site-job-fact-question");
  const asked = async () => (await question.first().innerText({ timeout: 1_000 }).catch(() => "")).trim();
  // Each answer is saved before the next question is drawn, and the choices are `aria-disabled` while it is: the next
  // press waits for this one to land (the question moves on, or the block's closing line; or the page says it was not
  // saved). Pressed at once, the walk's press on the last question waited on a button the save then took away, and every
  // wrong-then-changed row failed at the click (stress test 2026-12-04, run m6d).
  const landed = async (before: string) => {
    await expect.poll(async () => (await region.getByRole("alert").count()) > 0 || await asked() !== before,
      { timeout: 15_000 }).toBe(true).catch(() => undefined);
    const alert = await region.getByRole("alert").first().innerText().catch(() => "");
    if (alert) out.changeNotSaved = [...(out.changeNotSaved as string[] ?? []), alert.slice(0, 200)];
    return !alert && await asked() !== before;
  };
  for (let step = 0; step < 10; step++) {
    const before = await asked();
    if (!before) break;
    const numeric = region.locator("[role=group] input[name=value]").first();
    if (await numeric.count()) {
      await numeric.fill("12");
      await region.locator("[role=group]").getByRole("button", { name: "Save", exact: true }).first().click();
      changed.push("12");
      if (!(await landed(before))) break;
      continue;
    }
    const first = region.locator("[role=group] .site-job-fact-choice").first();
    const label = (await first.innerText().catch(() => "")).trim();
    if (!label) break;
    await first.click();
    changed.push(label);
    if (!(await landed(before))) break;
  }
  out.changedTo = changed;
}

/* ------------------------------------------------------------------ the rows */

for (const row of ROWS) {
  test(`row ${row.id} (${row.viewport} px, ${row.taps6}, ${row.placeMode ?? "pick"}, expect ${row.expect6})`, async ({ browser, request }) => {
    const watch = newWatch();
    await request.post(`${ORIGIN}/api/reliability/planted-names?names=${encodeURIComponent((row.planted ?? []).join(","))}`);
    // The company-domain row: an address on the approved offering company's own domain.
    const live: Row6 = row.id === "e6-company-domain" ? { ...row, typedEmail: `site-on-company-domain-${RUN}@${offerer.email.split("@")[1]}` } : row;
    const posted = await postRow6(browser, live, watch);
    const out: Record<string, unknown> = { id: row.id, group: row.group, viewport: row.viewport, taps: row.taps6, place: row.placeMode,
      expect6: row.expect6, why: row.why, sent: posted.sent, refused: posted.refused, placeSeen: posted.placeSeen,
      typedEmail: live.typedEmail ? live.typedEmail.replace(/^[^@]+/, "*") : undefined };
    try {
      if (row.expect6.startsWith("refused-")) {
        finding(row.id, "B-refused-on-form-sends-nothing", posted.sent === 0, { sent: posted.sent, refused: posted.refused });
        finding(row.id, `B-${row.expect6}-says-why`, Boolean(posted.refused?.words.length), posted.refused);
        return;
      }
      // Refused, on the form or by the route: a fault, unless the row only records the product's answer ("observe"), whose
      // answer a refusal that says why is. The form's own refusals were read as faults for those rows too (stress test
      // 2026-12-04, run m6d: pl6-military-apo, "APO AE 09012" typed, asked for its ZIP code or a choice from the list).
      if (posted.refused && (posted.sent === 0 || !posted.requestId)) {
        if (row.expect6 === "observe") out.observed = `refused at ${posted.refused.field}`;
        finding(row.id, "B-posted", row.expect6 === "observe" && posted.refused.words.length > 0, { refused: posted.refused });
        return;
      }
      // The answer the product gave, for a row whose answer is recorded, not decided here.
      let expectNow = row.expect;
      if (posted.savedNonUs) expectNow = "saved-non-us";
      else if (row.expect6 === "observe" && posted.requestId) {
        const access = (await jobRecord(request, posted.requestId)).access;
        out.observedAccess = access;
        expectNow = access.listed ? "listed" : access.reason === "described_words_held" ? "held-words" : "listed";
      }
      if (row.expect6 === "saved-non-us") finding(row.id, "B-non-us-saved", Boolean(posted.savedNonUs), { saved: posted.savedNonUs });
      const checked: Row6 = { ...live, expect: expectNow };
      posted.row = checked;
      const result = await checkRow(checked, posted, request, reader, row.taps6 === "wrong-then-changed"
        ? { walk: walkWrong, afterWalk: async p => changeAnswers(p, out) } : {});
      Object.assign(out, result, { id: row.id, expect: expectNow });
      if (row.taps6 === "wrong-then-changed" && posted.requestId) {
        const page = JSON.stringify(result.titles ?? {}) + fs.readFileSync(path.join(rowDir(row.id), "company-page.json"), "utf8");
        out.companyReadsWrong999 = /\b999\b/.test(page);
        finding(row.id, "B-wrong-answer-can-be-changed", Number(out.changeOffered ?? 0) > 0, { changeOffered: out.changeOffered, asked: posted.taps.asked });
      }
      if (row.expect6 === "observe") out.observed = expectNow;
    } finally {
      out.watch = watch;
      finding(row.id, "8-no-page-error", watch.pageErrors.length === 0, watch.pageErrors);
      finding(row.id, "8-no-5xx", watch.serverErrors.length === 0, watch.serverErrors);
      finding(row.id, "8-no-failed-request", watch.failedRequests.length === 0, watch.failedRequests);
      finding(row.id, "8-no-console-error", watch.consoleErrors.length === 0, watch.consoleErrors);
      save(row.id, "result.json", out);
      summary.push(out);
      await posted.context.close();
    }
  });
}

/** The addresses the harness may not post to: read by the same rule the form and its route use, nothing sent. */
test("emails outside example.test, by the shared rule only (nothing posted)", async () => {
  const cases = { "typo-domain": "dana.whitfield@gmial.com", "disposable": "site@mailinator.com", "idn-public": "site@bücher.de",
    "role": "info@example.com", "upper": "SITE@EXAMPLE.COM", "short-gmail": "abc@gmail.com" };
  const read = Object.fromEntries(Object.entries(cases).map(([id, address]) => [id, checkEmail(address)]));
  save("_summary", `emails-by-rule-${RUN}.json`, read);
  expect(read.disposable).toMatchObject({ ok: false, reason: "temporary_address" });
  // Recorded, not decided: a typo domain is well formed, so it is accepted (owner, 2026-11-11: refuse only what we know is wrong).
  expect(read["typo-domain"].ok).toBe(true);
});

void walkTaps;
