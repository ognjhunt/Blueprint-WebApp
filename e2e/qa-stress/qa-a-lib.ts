/**
 * Lane A of the 2026-11-29 stress test (posting matrix): one site job posted through the real start form on the journey
 * harness, its quick taps, and what is saved. Shared by the `qa-a-*.spec.ts` drivers; nothing here is a test by itself.
 *
 * Synthetic only: every email ends in `@example.test`, every place is a picked or typed US city (or a non-US city), every
 * client address is `10.1.x.y`. Suggestions and the reverse lookup are stubbed in the browser (`stubPlaces`); nothing
 * leaves the machine (`localOnly`).
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { collectPageErrors } from "../helpers/pageErrors";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AUTH_EMULATOR, FIRESTORE_EMULATOR, ORIGIN, PRICE_PATTERN, PROJECT, firestoreDoc, jobOf, jobRecord, localOnly, outbox,
  signIn } from "../helpers/journey";
import { anonymizedOpportunityDraft } from "../../client/src/types/taskBrowse";
import { JOB_DESCRIPTION_MAX_LENGTH, jobDescriptionTooLong } from "../../client/src/lib/jobDescriptionLimit";
import { SITE_PLACE_REQUIRED } from "../../client/src/lib/intakeFieldLimits";
import { JOB_FACT_CHOICES, JOB_FACT_NUMBERS, JOB_FACT_QUESTIONS, NOT_SURE_LABEL, type JobFactKey } from "../../client/src/lib/jobFacts";
import { postingTapKeys } from "../../client/src/lib/adaptiveTaps";
import { pickSitePlace } from "../helpers/sitePlace";

/** Lane A's evidence folder; another lane re-running these drivers points QA_EVIDENCE_DIR at its own. */
export const EVIDENCE = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/qa-2026-11-29/a";

/** The harness's fixture key (`scripts/qa/reliability-local-app.mjs`: 32 bytes of 1), never a production one. */
const HARNESS_MASTER_KEY = Buffer.alloc(32, 1);
/** A stored encrypted field, read with the harness's own fixture key (`server/utils/field-encryption.ts`, local key). */
export function decryptField(field: unknown): string | null {
  if (typeof field === "string") return field;
  const value = field as Record<string, string> | null;
  if (!value || typeof value !== "object" || typeof value.ciphertext !== "string") return null;
  const unwrap = crypto.createDecipheriv("aes-256-gcm", HARNESS_MASTER_KEY, Buffer.from(value.dekIv, "base64"));
  unwrap.setAuthTag(Buffer.from(value.dekAuthTag, "base64"));
  const key = Buffer.concat([unwrap.update(Buffer.from(value.dek, "base64")), unwrap.final()]);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(value.iv, "base64"));
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(value.ciphertext, "base64")), decipher.final()]).toString("utf8");
}

/** SYNTHETIC suggestions for the place field (`/api/location-autocomplete`, stubbed in the browser). */
export const SYNTHETIC_PLACES = [
  { label: "Austin, TX, USA", placeId: "synthetic-austin", city: "Austin", state: "Texas", countryCode: "US" },
  { label: "Columbus, OH, USA", placeId: "synthetic-columbus", city: "Columbus", state: "Ohio", countryCode: "US" },
  { label: "Reno, NV, USA", placeId: "synthetic-reno", city: "Reno", state: "Nevada", countryCode: "US" },
  { label: "Toronto, ON, Canada", placeId: "synthetic-toronto", city: "Toronto", state: "Ontario", countryCode: "CA" },
  { label: "Lyon, France", placeId: "synthetic-lyon", city: "Lyon", state: "Auvergne-Rhône-Alpes", countryCode: "FR" },
] as const;

/** SYNTHETIC reverse lookups for "Use my location" (Photon's reverse endpoint, stubbed in the browser), by rounded position. */
export const SYNTHETIC_POSITIONS = [
  { latitude: 39.96, longitude: -83.0, city: "Columbus", state: "Ohio", country: "United States", countrycode: "us" },
  { latitude: 43.65, longitude: -79.38, city: "Toronto", state: "Ontario", country: "Canada", countrycode: "ca" },
] as const;

/** Stub the place providers in this context (registered after `localOnly`, so these answer first). */
export async function stubPlaces(context: BrowserContext, calls: string[]) {
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete", async route => {
    const input = (new URL(route.request().url()).searchParams.get("input") ?? "").toLowerCase();
    calls.push(`autocomplete:${input}`);
    const suggestions = SYNTHETIC_PLACES.filter(place => place.label.toLowerCase().startsWith(input.slice(0, 3)))
      .map(place => ({ label: place.label, placeId: place.placeId, mainText: place.city, secondaryText: place.label.split(", ").slice(1).join(", ") }));
    await route.fulfill({ json: { suggestions } });
  });
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete/country", async route => {
    const placeId = new URL(route.request().url()).searchParams.get("placeId");
    calls.push(`country:${placeId}`);
    const place = SYNTHETIC_PLACES.find(item => item.placeId === placeId);
    await route.fulfill(place ? { json: { countryCode: place.countryCode, city: place.city, state: place.state } } : { status: 404, json: {} });
  });
  await context.route(/^https:\/\/photon\.komoot\.io\/reverse/, async route => {
    const url = new URL(route.request().url());
    const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
    calls.push(`reverse:${lat.toFixed(2)},${lon.toFixed(2)}`);
    const found = SYNTHETIC_POSITIONS.find(item => Math.abs(item.latitude - lat) < 0.05 && Math.abs(item.longitude - lon) < 0.05);
    await route.fulfill({ json: { features: found ? [{ properties: { name: found.city, type: "city", city: found.city, state: found.state,
      country: found.country, countrycode: found.countrycode, street: "Synthetic Street", housenumber: "1" } }] : [] } });
  });
}

export type Place =
  | { kind: "typed"; text: string; country: "us" | "non_us" }
  | { kind: "picked"; query: string; label: string }
  | { kind: "geo"; position: (typeof SYNTHETIC_POSITIONS)[number] }
  | { kind: "empty"; country: "us" | "non_us" };
export type Taps = "skip" | "first" | "not-sure" | "mixed" | "reload";
export type Poster = { kind: "guest"; email: string } | { kind: "account"; email: string; password: string; verified: boolean };
export type JobCase = { id: string; task: string; place: Place; poster: Poster; taps: Taps; ip: string;
  /** The keyword job type this sentence should get, by reading it (the code's answer is recorded beside it). */
  expectFamily?: string; note?: string;
  /** Answer the job page's first typed-number question with this (after the taps), e.g. "50 lb". */
  numberAnswer?: { value: string; unit?: "lb" | "kg" };
  /** The form refuses the sentence and says this under the box, sending nothing (A-13: a sentence with no letter in it). */
  refusedWith?: string };

/** Copy on any screen the site sees that the guides rule out (`AGENTS.md`, `client/src/AGENTS.md`). */
export const BANNED_COPY: ReadonlyArray<[string, RegExp]> = [
  ["video required", /video (?:is )?required|requires? a video|need(?:s)? a video to|must (?:add|send|upload) a video|a video is needed/i],
  ["pilot", /\bpilots?\b/i],
  ["price", PRICE_PATTERN],
  ["promise of a response", /\bwill (?:respond|reply|answer|contact you|get back|be in touch)|you(?:'|’)ll hear|\bguarantee(?:s|d)?\b/i],
  ["simulation promised", /simulation (?:of your site )?(?:is|will be) (?:built|ready|made)/i],
];
/**
 * The disclaimer AGENTS.md asks for beside every company's own figure ("Blueprint does not check or guarantee it") says
 * that nothing is guaranteed: its own words are taken out before the rules read the text, as the words guard does
 * (`client/tests/publicClaims.guard.test.ts`). Any other "guarantee" is still a promise.
 */
const withoutDisclaimer = (text: string) => text.replace(/\b(?:does|do)\s+not\s+(?:check\s+or\s+)?guarantee\b/gi, "")
  .replace(/\bnever\s+guarantees?\b/gi, "");
export function bannedCopy(text: string): string[] {
  const read = withoutDisclaimer(text);
  return BANNED_COPY.filter(([, pattern]) => pattern.test(read)).map(([name]) => name);
}

/**
 * The quick taps after posting for a keyword type, as the code chooses them (`postingTapKeys`, owner 2026-12-02): the
 * facts offer matching reads that the kind asks, a typed-number question included (J-25), at most three. (The stress
 * harness runs with the job brief off, so nothing is read from the description.)
 */
export function expectedTaps(family: string): JobFactKey[] {
  return postingTapKeys({ taskFamily: family, answers: {} });
}
const KEY_OF_QUESTION = new Map(Object.entries(JOB_FACT_QUESTIONS).map(([key, question]) => [question, key as JobFactKey]));

/** An account in the Auth emulator: verified or not, with a profile that has no workspace type yet. */
export async function siteAccount(request: APIRequestContext, email: string, password: string, verified: boolean) {
  const created = await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, {
    headers: { Authorization: "Bearer owner" }, data: { email, password } });
  expect(created.ok(), await created.text()).toBe(true);
  const uid = (await created.json()).localId as string;
  if (verified) {
    const updated = await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
      headers: { Authorization: "Bearer owner" }, data: { localId: uid, emailVerified: true } });
    expect(updated.ok(), await updated.text()).toBe(true);
  }
  // A plain profile (no workspace type), as ordinary sign-up leaves one: the sign-in page reads it.
  const profile = await request.post(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/users?documentId=${uid}`, {
    headers: { Authorization: "Bearer owner" }, data: { fields: { uid: { stringValue: uid }, email: { stringValue: email },
      name: { stringValue: email.split("@")[0] } } } });
  expect(profile.ok(), await profile.text()).toBe(true);
  return uid;
}

async function newSiteContext(browser: Browser, job: JobCase, missing: string[], placeCalls: string[]) {
  const geo = job.place.kind === "geo" ? job.place.position : null;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": job.ip },
    ...(geo ? { geolocation: { latitude: geo.latitude, longitude: geo.longitude }, permissions: ["geolocation"] } : {}) });
  await localOnly(context, missing);
  await stubPlaces(context, placeCalls);
  await context.addInitScript(firestore => {
    Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } });
  }, FIRESTORE_EMULATOR);
  return context;
}

async function screenText(page: Page) {
  return page.evaluate(() => document.body.innerText).catch(() => "");
}

export type JobResult = {
  id: string; task: string; note?: string; poster: string; place: Place; taps: Taps; posted: boolean; refusedOnForm?: string | null;
  requestId?: string; token?: string; httpStatus?: number; body?: Record<string, unknown>;
  expectFamily?: string; family?: string; statusFamily?: string | null; familyOk?: boolean;
  tapsExpected?: string[]; tapsAsked?: string[]; tapsOk?: boolean; answered?: Record<string, string>;
  stored?: { taskStatement: string | null; briefSummary: string | null; statementVersion: string | null; region: string | null;
    jobFacts: Record<string, unknown> | null; listingRecord: boolean; posterAccountVerified: unknown; accountOwner: boolean;
    posterEmailProof: boolean; siteLocation: string | null; siteLocationMetadata: unknown; termsVersion: unknown };
  sentenceStoredAsTyped?: boolean; answersStoredAsChosen?: boolean;
  access?: { listed: boolean; reason: string | null }; described?: unknown; noCompanyCanSee?: boolean;
  postedTitle?: string; postedLine?: string; pageStatus?: string; noCompanyLineShown?: boolean; consentLine?: string; buttonLabel?: string;
  copyProblems: Array<{ screen: string; problems: string[] }>;
  outboxKinds?: string[]; emailLink?: string | null; pageErrors: string[]; screenshots: string[];
};

/**
 * Post one job through the start form, walk its quick taps as `job.taps` says, and read back what was saved. Returns the
 * result (also written to `<evidence>/cases/<run>/<id>.json`) and the context, left open for the caller to close.
 */
export async function postJob(browser: Browser, request: APIRequestContext, job: JobCase, run: string, missing: string[]):
  Promise<{ result: JobResult; context: BrowserContext; page: Page }> {
  const placeCalls: string[] = [];
  const context = await newSiteContext(browser, job, missing, placeCalls);
  const page = await context.newPage();
  const result: JobResult = { id: job.id, task: job.task, note: job.note, poster: job.poster.kind === "guest" ? "guest"
    : job.poster.verified ? "account-verified" : "account-unverified", place: job.place, taps: job.taps, posted: false,
    expectFamily: job.expectFamily, copyProblems: [], pageErrors: [], screenshots: [] };
  // Without WebKit's console line for a read the page itself cancelled (`collectPageErrors`).
  collectPageErrors(page, result.pageErrors);
  const shotDir = path.join(EVIDENCE, "screens", run);
  await fs.mkdir(shotDir, { recursive: true });
  const shot = async (name: string) => {
    const file = path.join(shotDir, `${job.id}-${name}.png`);
    await page.screenshot({ path: file, fullPage: true }).catch(() => undefined);
    result.screenshots.push(file);
  };
  const scan = async (screen: string) => {
    const problems = bannedCopy(await screenText(page));
    if (problems.length) result.copyProblems.push({ screen, problems });
  };

  if (job.poster.kind === "account") {
    await page.goto("/sign-in");
    await page.locator("#email").fill(job.poster.email);
    await page.locator("#password").fill(job.poster.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 });
  }
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1, name: "Post a job" })).toBeVisible({ timeout: 30_000 });
  if (job.poster.kind === "account") await expect(page.getByText(/This job will be saved to your account\.|This account isn't set up for sites/))
    .toBeVisible({ timeout: 30_000 });
  await scan("start-form");
  await page.locator("#start-task").fill(job.task);

  // The place.
  const place = job.place;
  if (place.kind === "typed") {
    // The country comes only from a picked address (owner, 2026-12-01): the typed text, picked as it reads.
    await pickSitePlace(page, place.text, { country: place.country === "us" ? "US" : "CA" });
  } else if (place.kind === "picked") {
    await page.locator("#start-location").click();
    await page.locator("#start-location").pressSequentially(place.query, { delay: 40 });
    await page.getByRole("option", { name: new RegExp(`^${place.label.split(",")[0]}`) }).first().click({ timeout: 15_000 });
    await expect(page.locator("#start-location")).toHaveValue(place.label);
    await expect(page.locator("#start-region")).toHaveCount(0);
  } else if (place.kind === "geo") {
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.locator("#start-location")).toHaveValue(new RegExp(place.position.city), { timeout: 15_000 });
    await expect(page.locator("#start-region")).toHaveCount(0);
  }
  if (job.poster.kind === "guest") await page.locator("#start-email").fill(job.poster.email);
  if (place.kind === "empty") {
    // No place. Until 2026-11-30 the press asked for the country and then posted; the place is required since (owner,
    // 2026-11-30, S-7: "a description, the place and an email"): the press asks for it under its field, focus goes there,
    // and nothing is sent, the country chosen or not (stress3 site, 2026-12-01).
    let sent = 0;
    page.on("request", req => { if (req.method() === "POST" && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(req.url()).pathname)) sent++; });
    const press = page.getByRole("button", { name: /^(Post my job|Save my job)$/ });
    await press.click();
    await expect(page.getByText(SITE_PLACE_REQUIRED, { exact: true })).toBeVisible();
    await expect(page.locator("#start-location")).toBeFocused();
    await expect(page.locator("#start-region")).toHaveCount(0);
    await press.click();
    await expect(page.getByText(SITE_PLACE_REQUIRED, { exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    expect(sent).toBe(0);
    result.refusedOnForm = (await page.locator(".bare-field-error").allInnerTexts().catch(() => [])).join(" | ");
    await scan("place-asked");
    await shot("refused");
    await writeResult(run, result);
    return { result, context, page };
  }
  result.consentLine = await page.locator("[data-consent-line]").first().innerText().catch(() => "");
  const nonUs = (place.kind === "typed" || place.kind === "empty") ? place.country === "non_us"
    : place.kind === "picked" ? !/USA$/.test(place.label) : place.position.countrycode !== "us";
  const button = page.getByRole("button", { name: nonUs ? "Save my job" : "Post my job", exact: true });
  result.buttonLabel = nonUs ? "Save my job" : "Post my job";
  await expect(button).toBeVisible();
  await shot("form");

  // Over the one limit: the form says so under the box and sends nothing.
  if (job.task.trim().length > JOB_DESCRIPTION_MAX_LENGTH) {
    let sent = 0;
    page.on("request", req => { if (req.method() === "POST" && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(req.url()).pathname)) sent++; });
    await button.click();
    const error = page.locator("#start-task-error, .bare-field-error").first();
    await expect(page.getByText(jobDescriptionTooLong(job.task.trim().length), { exact: true })).toBeVisible();
    result.refusedOnForm = await error.innerText().catch(() => null);
    await page.waitForTimeout(500);
    expect(sent).toBe(0);
    await shot("refused");
    await writeResult(run, result);
    return { result, context, page };
  }

  // A sentence the form asks for again (A-13): it says so under the box and sends nothing.
  if (job.refusedWith) {
    let sent = 0;
    page.on("request", req => { if (req.method() === "POST" && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(req.url()).pathname)) sent++; });
    await button.click();
    await expect(page.locator("#start-task-error")).toHaveText(job.refusedWith);
    await expect(page.locator("#start-task")).toHaveAttribute("aria-invalid", "true");
    result.refusedOnForm = await page.locator("#start-task-error").innerText().catch(() => null);
    await page.waitForTimeout(500);
    expect(sent).toBe(0);
    await shot("refused");
    await writeResult(run, result);
    return { result, context, page };
  }

  const posted = page.waitForRequest(req => req.method() === "POST" && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(req.url()).pathname),
    { timeout: 30_000 });
  const answered = page.waitForResponse(res => res.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(res.url()).pathname), { timeout: 30_000 });
  answered.catch(() => undefined);
  await button.click();
  let sentRequest;
  try { sentRequest = await posted; } catch {
    // Nothing was sent: what the form said instead is the result.
    result.refusedOnForm = (await page.locator('[role="alert"], .bare-field-error').allInnerTexts().catch(() => [])).join(" | ")
      || (await screenText(page)).slice(0, 600);
    await shot("not-sent");
    await writeResult(run, result);
    throw new Error(`${job.id}: the form sent nothing; it said: ${result.refusedOnForm}`);
  }
  const body = sentRequest.postDataJSON() as Record<string, unknown>;
  const response = await answered;
  result.httpStatus = response.status();
  result.body = { ...body, retryToken: "(omitted)", requestId: body.requestId, email: "(synthetic)" };
  const json = await response.json().catch(() => ({})) as { captureUrl?: string; requestId?: string };
  expect(response.status(), JSON.stringify(json)).toBeLessThan(300);
  result.posted = true;
  result.requestId = String(body.requestId);
  expect(body.consentAttestation ?? null).toBeNull();
  expect(String(body.taskStatement)).toBe(job.task.trim());
  // A US job's page opens at once, which can take the response body with it: its address is the link then.
  if (!json.captureUrl && !nonUs) {
    await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
    json.captureUrl = new URL(page.url()).pathname;
  }
  if (!json.captureUrl) throw new Error(`no captureUrl for ${job.id}: ${response.status()} ${JSON.stringify(json).slice(0, 500)}`);
  const { token, requestId } = jobOf(json.captureUrl);
  result.token = token;
  expect(requestId).toBe(result.requestId);

  if (nonUs) {
    // A site outside the United States: saved, told so, not asked for a video, and the page does not open the taps.
    await expect(page.getByRole("heading", { name: "Your job is saved." })).toBeVisible({ timeout: 30_000 });
    await scan("saved-non-us");
    await shot("saved");
    result.pageStatus = (await screenText(page)).slice(0, 600);
  } else {
    await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
    const asked: JobFactKey[] = [];
    const chose: Record<string, string> = {};
    let reloaded = false;
    const heading = page.locator("#dj-taps-question");
    const end = page.locator(".dj-posted h1");
    for (let step = 0; step < 12; step++) {
      await expect(heading.or(end)).toBeVisible({ timeout: 30_000 });
      if (await end.isVisible()) break;
      if (step === 0) { await scan("taps"); await shot("taps"); }
      const question = (await heading.innerText()).trim();
      const key = KEY_OF_QUESTION.get(question);
      if (!key) throw new Error(`unknown question "${question}"`);
      if (!asked.includes(key)) asked.push(key);
      if (job.taps === "skip") { await page.getByRole("button", { name: "Skip for now", exact: true }).click(); break; }
      if (job.taps === "reload" && step === 2 && !reloaded) {
        // A reload mid-taps: the address keeps `?step=taps`; the answered ones are not asked again.
        reloaded = true;
        await page.reload({ waitUntil: "networkidle" });
        continue;
      }
      const choices = JOB_FACT_CHOICES[key] as ReadonlyArray<{ code: string; label: string }>;
      const saved = page.waitForResponse(res => res.request().method() === "POST" && new URL(res.url()).pathname === `/api/job-facts/${token}`);
      const unsure = job.taps === "not-sure" || (job.taps === "mixed" && step % 2 === 1);
      if (JOB_FACT_NUMBERS[key] && !unsure && key === "maxLoadedWeightKg" && job.numberAnswer) {
        // A typed number is asked in the taps with its own box (J-25): the case's number, as typed.
        const box = page.locator(".dj-taps-number");
        await box.locator('input[name="value"]').fill(job.numberAnswer.value);
        if (job.numberAnswer.unit) await box.locator('select[name="unit"]').selectOption(job.numberAnswer.unit);
        await box.getByRole("button", { name: "Save", exact: true }).click();
        expect((await saved).status()).toBe(200);
        chose[key] = job.numberAnswer.unit === "lb" ? `${job.numberAnswer.value}lb` : job.numberAnswer.value;
      } else {
        // A typed-number question with no number for the case is answered "Not sure", its one choice.
        const pick = unsure || JOB_FACT_NUMBERS[key] ? choices.find(choice => choice.label === NOT_SURE_LABEL)!
          : choices.find(choice => choice.label !== NOT_SURE_LABEL)!;
        await page.locator(".dj-chips").getByRole("button", { name: pick.label, exact: true }).click();
        expect((await saved).status()).toBe(200);
        chose[key] = pick.code;
      }
      await expect(heading.filter({ hasText: question })).toHaveCount(0, { timeout: 15_000 }).catch(() => undefined);
    }
    result.tapsAsked = asked;
    result.answered = chose;
    await expect(end).toBeVisible({ timeout: 30_000 });
    result.postedTitle = (await end.innerText()).trim();
    // Every line under the heading: since 882ed0b (2026-12-06, AGENTS.md "what the site next hears") an unproven poster
    // with no company approved gets a second line, "We email you when a company answers.", so the locator matches two.
    result.postedLine = (await page.locator(".dj-posted-line").allInnerTexts().catch(() => [] as string[])).join(" ").trim();
    await scan("posted");
    await shot("posted");
    await page.getByRole("button", { name: "See my job", exact: true }).click();
    await expect(page.getByTestId("described-job")).toBeVisible({ timeout: 30_000 });
    result.pageStatus = (await page.getByTestId("described-status").innerText().catch(() => "")).trim();
    // Where the page says no approved company can see the job yet (`NO_COMPANY_CAN_SEE_LINE`, under Applicants).
    result.noCompanyLineShown = await page.getByText("no approved company can see it yet", { exact: false }).first().isVisible().catch(() => false);
    // The number, when the taps did not already take it (the case skipped them, or its kind asks no weight there).
    if (job.numberAnswer && chose.maxLoadedWeightKg === undefined) {
      const facts = page.getByTestId("job-facts");
      await expect(facts).toBeVisible();
      await facts.locator('input[name="value"]').fill(job.numberAnswer.value);
      if (job.numberAnswer.unit) await facts.locator('select[name="unit"]').selectOption(job.numberAnswer.unit);
      const saved = page.waitForResponse(res => res.request().method() === "POST" && new URL(res.url()).pathname === `/api/job-facts/${token}`);
      await facts.getByRole("button", { name: "Save", exact: true }).click();
      expect((await saved).status()).toBe(200);
    }
    await scan("job-page");
    await shot("job-page");
  }

  // What the site's own status read says.
  const status = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  const statusJson = status.ok() ? await status.json() as { companyStatus?: { taskFamily?: string; described?: unknown;
    sharing?: { noCompanyCanSee?: boolean } } } : {};
  result.statusFamily = statusJson.companyStatus?.taskFamily ?? null;
  result.described = statusJson.companyStatus?.described ?? null;
  result.noCompanyCanSee = statusJson.companyStatus?.sharing?.noCompanyCanSee === true;

  // What is saved.
  const record = await firestoreDoc(request, `inboundRequests/${requestId}`) as Record<string, any>;
  const brief = await firestoreDoc(request, `siteTaskBriefs/${requestId}`) as Record<string, any> | null;
  const req = record?.request ?? {};
  result.stored = {
    taskStatement: decryptField(req.taskStatement), briefSummary: typeof brief?.summary === "string" ? brief.summary : null,
    statementVersion: req.description_authority?.statement_version ?? null, region: req.capture_region ?? null,
    jobFacts: record?.job_facts ?? null, listingRecord: Boolean(record?.public_task_listing),
    posterAccountVerified: record?.poster_account_verified ?? null, accountOwner: typeof record?.account_owner_uid === "string",
    posterEmailProof: Boolean(record?.poster_email_proof), siteLocation: decryptField(req.siteLocation),
    siteLocationMetadata: req.siteLocationMetadata ? { encrypted: typeof req.siteLocationMetadata === "object" } : null,
    termsVersion: record?.terms_acceptance?.terms_version ?? null,
  };
  result.sentenceStoredAsTyped = result.stored.taskStatement === job.task.trim() && result.stored.briefSummary === job.task.trim();
  if (result.answered) {
    const facts = result.stored.jobFacts ?? {};
    result.answersStoredAsChosen = Object.entries(result.answered).every(([key, code]) => facts[key] === code);
  }
  result.family = anonymizedOpportunityDraft(job.task).taskFamily;
  result.familyOk = job.expectFamily === undefined ? undefined : result.family === job.expectFamily;
  if (!nonUs) {
    result.tapsExpected = expectedTaps(result.family);
    result.tapsOk = job.taps === "skip" ? result.tapsAsked?.[0] === result.tapsExpected[0]
      : JSON.stringify([...(result.tapsAsked ?? [])].sort()) === JSON.stringify([...result.tapsExpected].sort());
  }
  result.access = (await jobRecord(request, requestId)).access;
  const rows = await outbox(request, requestId);
  result.outboxKinds = rows.map(row => row.kind);
  result.emailLink = rows.find(row => row.kind === "task_received")?.body.match(/https?:\/\/\S+\/capture-upload\/[A-Za-z0-9_.-]+(?:\?\S*)?/)?.[0] ?? null;
  await fs.mkdir(path.join(EVIDENCE, "outbox"), { recursive: true });
  await fs.writeFile(path.join(EVIDENCE, "outbox", `${run}-${job.id}.json`), JSON.stringify({ case: job.id, requestId, rows }, null, 2));
  void placeCalls;
  await writeResult(run, result);
  return { result, context, page };
}

export async function writeResult(run: string, result: JobResult) {
  const dir = path.join(EVIDENCE, "cases", run);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${result.id}.json`), JSON.stringify(result, null, 2));
}

/** Open the job from the link emailed to the poster (the proof of a guest's address), in its own browser. */
export async function openEmailedLink(browser: Browser, link: string, ip: string, missing: string[]) {
  const context = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  const page = await context.newPage();
  const url = new URL(link);
  await page.goto(`${url.pathname}${url.search}`, { waitUntil: "networkidle" });
  // The owner's page has read the job once its status line or heading shows (any job, in or outside the US).
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  return { context, page };
}

/** A company's read of one job (`GET /api/site-worlds/jobs/:id`), retried while the name check has not answered yet. */
export async function companyRead(request: APIRequestContext, token: string, jobId: string) {
  let last: Record<string, any> = {};
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobId)}`, { headers: { Authorization: `Bearer ${token}` } });
    const body = await response.json().catch(() => ({})) as { item?: Record<string, any> };
    last = { status: response.status(), ...(body.item ?? body) };
    if (response.status() !== 200) return last;
    if (last.sentence && (last.summaryLine || attempt > 6)) return last;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  return last;
}

export { signIn };

/** Every case result this run wrote (a failed test restarts the worker, so results are read back from disk). */
export async function readResults(run: string): Promise<JobResult[]> {
  const dir = path.join(EVIDENCE, "cases", run);
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  return Promise.all(files.filter(file => file.endsWith(".json")).map(async file => JSON.parse(await fs.readFile(path.join(dir, file), "utf8")) as JobResult));
}

/** The job's listing, read until it is `listed` (the emailed link's proof is written just after the page reads the job). */
export async function accessAfterProof(request: APIRequestContext, requestId: string, listed: boolean) {
  let access = (await jobRecord(request, requestId)).access;
  for (let attempt = 0; attempt < 20 && access.listed !== listed; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 500));
    access = (await jobRecord(request, requestId)).access;
  }
  // A job expected unlisted is read once more after a pause, so a late proof cannot hide a listing.
  if (!listed) { await new Promise(resolve => setTimeout(resolve, 2000)); access = (await jobRecord(request, requestId)).access; }
  return access;
}
