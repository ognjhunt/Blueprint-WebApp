/**
 * The core journey, end to end, in a real browser against the real server handlers. It is the safety net for every
 * deletion: if this fails, the product's one path is broken.
 *
 * A site starts a job with an email and a video (no share step) → its job page shows where the job stands and the
 * first look → the job is shared automatically with an approved deployment company, which sees it under no site
 * name, address or contact, opens it and answers → the site sees the answer under an alias and presses "Introduce us"
 * → exactly then each side is emailed the other's details and one billable event is recorded, with no price → the
 * 14-day follow-up asks both sides → the site withdraws, and the job leaves the company's view at once.
 *
 * How to run (nothing leaves the machine; see scripts/qa/answer-journey-local-app.ts):
 *
 *   npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.answer-journey.config.ts --trace off"
 *
 * Real: the intake, upload, task-brief, job-workflow, workspace, site-worlds, company-media, robot-team-access,
 * admin robot-team-access and job-outcomes routers with their production middleware (CSRF, Firebase token
 * verification, the admin role check), the coverage review, the automatic send, the introduction transaction, the
 * outcome-question sweep, Firestore, Storage and Auth (emulators), the normal Vite app. Synthetic: the video model's
 * reply (a scripted reading of one carton), the Pipeline clip reference, the unsigned storage read URL and the empty location suggestions for a
 * manually chosen country. The local Auth emulator answers Firebase Auth requests. The test reads the email outbox.
 */
import { test, expect, devices, type BrowserContext, type Page, type APIRequestContext } from "@playwright/test";
import { postThenAddVideo } from "./helpers/describedStart";
import { openEmailedLink } from "./site-answer-journey-helpers";
import path from "node:path";

const ORIGIN = `http://127.0.0.1:${process.env.ANSWER_JOURNEY_APP_PORT ?? "4183"}`;
const AUTH_EMULATOR = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099"}`;
const FIRESTORE_EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const PROJECT = "demo-blueprint-reliability";
const VIDEO = path.resolve("e2e/fixtures/synthetic-transport.mp4");
const DAY_MS = 86_400_000;

/** The private link's token names the job; its payload is signed, not secret, to its holder. */
function jobOf(href: string) {
  const token = new URL(href, ORIGIN).pathname.split("/").pop()!;
  return { token, requestId: JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string };
}

/**
 * Nothing but the local app: any other host is refused in the browser, except Firebase Auth's two hosts, which are
 * answered by the local Auth emulator. Every call to an unmounted /api route is collected: each API a page calls must be mounted.
 */
async function localOnly(context: BrowserContext, missing: string[]) {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/)|localhost(?::|\/))/, route => route.abort("blockedbyclient"));
  // These jobs use typed locations and an explicitly chosen country. An empty geocoder response
  // lets the form exercise that path without contacting a geocoding provider.
  await context.route(url => url.origin === ORIGIN && url.pathname === "/api/location-autocomplete",
    route => route.fulfill({ json: { suggestions: [] } }));
  await context.route(/^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//, async route => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${AUTH_EMULATOR}/${url.host}${url.pathname}${url.search}` });
    await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": ORIGIN } });
  });
  // An unmounted route gets the harness's own 404; a product 404 (a job no longer shared) is an answer, not a gap.
  context.on("response", async response => {
    const url = new URL(response.url());
    if (url.origin !== ORIGIN || !url.pathname.startsWith("/api/") || response.status() !== 404) return;
    if ((await response.text().catch(() => "")).includes("Route outside scoped reliability harness")) missing.push(`${response.request().method()} ${url.pathname}`);
  });
}

/** A verified account in the Auth emulator, with optional custom claims; returns its ID token. */
async function account(request: APIRequestContext, email: string, password: string, claims?: Record<string, unknown>) {
  const created = await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, {
    headers: { Authorization: "Bearer owner" },
    data: { email, password },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const updated = await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    headers: { Authorization: "Bearer owner" },
    data: { localId: (await created.json()).localId, emailVerified: true, ...(claims ? { customAttributes: JSON.stringify(claims) } : {}) },
  });
  expect(updated.ok(), await updated.text()).toBe(true);
  return signIn(request, email, password);
}

async function signIn(request: APIRequestContext, email: string, password: string) {
  const signedIn = await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=local-fixture-key`,
    { data: { email, password, returnSecureToken: true } });
  expect(signedIn.ok(), await signedIn.text()).toBe(true);
  return (await signedIn.json()).idToken as string;
}

/** The CSRF pair the production middleware checks: the cookie (kept by the context) and the same value in a header. */
async function csrf(request: APIRequestContext) {
  const response = await request.get(`${ORIGIN}/api/csrf`);
  expect(response.ok()).toBe(true);
  return { "X-CSRF-Token": (await response.json()).csrfToken as string };
}

/**
 * The start form (owner, 2026-11-29): the job described (as detailed as the site likes, 2026-11-30), the site's address picked
 * from the suggestions (its country comes only from that pick; owner, 2026-12-01), an email, and "Post
 * my job"; the video is added on the job page under its own agreement (`postThenAddVideo`). No share step.
 */
async function startWithVideo(page: Page, email: string, address: string) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  // Sharing is the service: nothing on the start form asks to share.
  await expect(page.getByRole("button", { name: /share my job/i })).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(/May we share/i);
  const { link, body, jobUrl } = await postThenAddVideo(page, { email, address, video: VIDEO,
    task: "Pick up the sealed carton from the end of the conveyor and place it on the cart." });
  await expect(page.getByRole("button", { name: /share my job/i })).toHaveCount(0);
  // The address is picked (owner, 2026-12-01: the country comes only from a pick): its own structured parts only, here its
  // country alone (`pickSitePlace`), never anything read from the typed text.
  expect(body.siteLocationMetadata).toEqual({ source: "google_places", country: "US" });
  expect(body).toMatchObject({ siteLocation: address, captureRegion: "us" });
  return { link, ...jobOf(jobUrl) };
}

async function tick(request: APIRequestContext, requestId: string) {
  const response = await request.post(`${ORIGIN}/api/reliability/tick?requestId=${encodeURIComponent(requestId)}`);
  expect(response.ok()).toBe(true);
  return response.json() as Promise<{ finished: boolean; passes: number; videoModelCalls: number }>;
}

async function publishCompanyClip(request: APIRequestContext, requestId: string) {
  const response = await request.post(`${ORIGIN}/api/reliability/publish-company-clip?requestId=${encodeURIComponent(requestId)}`);
  expect(response.ok(), await response.text()).toBe(true);
  expect(await response.json()).toMatchObject({ accepted: true });
}

type OutboxRow = { kind: string; status: string; subject: string; body: string; to: string; idempotencyKey: string };
type SentMail = { to: string[]; replyTo: string | null; subject: string };
/** Real outbox delivery passes against the harness's mail provider, until nothing more goes out. */
async function deliverOutbox(request: APIRequestContext): Promise<SentMail[]> {
  const sent: SentMail[] = [];
  for (let pass = 0; pass < 5; pass++) {
    const response = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
    expect(response.ok(), await response.text()).toBe(true);
    const body = (await response.json()) as { sent: SentMail[] };
    if (!body.sent.length && pass > 0) break;
    sent.push(...body.sent);
  }
  return sent;
}

async function outbox(request: APIRequestContext, requestId: string): Promise<OutboxRow[]> {
  const response = await request.get(`${ORIGIN}/api/reliability/outbox?requestId=${encodeURIComponent(requestId)}`);
  expect(response.ok()).toBe(true);
  return (await response.json()).rows;
}

type JobRecord = { billable: Array<Record<string, unknown>>; sends: Array<Record<string, unknown>>;
  introductions: Array<{ id: string }>; access: { listed: boolean; reason: string | null } };
async function jobRecord(request: APIRequestContext, requestId: string): Promise<JobRecord> {
  const response = await request.get(`${ORIGIN}/api/reliability/job?requestId=${encodeURIComponent(requestId)}`);
  expect(response.ok()).toBe(true);
  return response.json();
}

// Exactly "Your job": the offers section inside it is a region too, and its name ends in the same words.
const answer = (page: Page) => page.getByRole("region", { name: "Your job", exact: true }).last();
const companies = (page: Page) => page.getByRole("region", { name: "Applicants", exact: true });

/** The site's job page: where the job stands and the first look, with no answer that was not given. */
async function expectFirstLook(page: Page) {
  const firstLook = page.getByRole("region", { name: "First look" });
  await expect(firstLook.getByText(/^On paper, the robot most likely to fit: .+\.$/)).toBeVisible({ timeout: 45_000 });
  // The first look is its one sentence; what it rests on is folded behind "Why" (owner, 2026-11-28).
  const source = firstLook.getByText("From published specifications and where it has been used.", { exact: true });
  await expect(source).toBeHidden();
  await firstLook.getByText("Why", { exact: true }).first().click();
  await expect(source).toBeVisible();
  await expect(firstLook).toContainText(/How sure are we\?/);
  // Posted only once an approved company may see jobs (L1-N1); an earlier test in this run may have approved one. A posted
  // job shows the tracker, in Bench's side column, "Job progress" (2026-12-11): "Posted for approved deployment companies"
  // went with Fullshift's counts (owner, 2026-12-01).
  await expect(page.getByRole("complementary", { name: "Job progress" }).getByRole("list", { name: "Where your job stands" })).toBeVisible();
  await expect(companies(page)).not.toContainText("Posted for approved deployment companies");
  await expect(answer(page)).not.toContainText(/answered on|\bAccept\b|early trial|Simulation test/i);
  await expect(page.getByRole("button", { name: /share my job/i })).toHaveCount(0);
}

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("email and video in, shared automatically, a company answers, the site asks for an introduction, follow-ups, withdrawal", async ({ page, request, browser }) => {
    const stamp = Date.now();
    const site = { email: `core-journey-site-${stamp}@example.invalid`, address: `Quillfeather Harbour ${stamp}, Dockside` };
    // The stamp in letters: a company name with a run of digits reads as a phone number and is refused (stress test round 2).
    const company = { email: `core-journey-company-${stamp}@example.invalid`, name: `Quillfeather Robotics ${String(stamp).replace(/\d/g, digit => "abcdefghij"[Number(digit)])}`,
      contact: "Ada Corewright", password: "core-journey-company-pass" };
    const missing: string[] = [];
    await localOnly(page.context(), missing);

    // 1. The site starts a job: email, its address and video in, the current statements accepted, no share step.
    const { link, requestId, token } = await startWithVideo(page, site.email, site.address);
    const jobUrl = new URL((await link.getAttribute("href"))!, ORIGIN).href;
    await link.click();
    await expect(page.getByRole("heading", { level: 1, name: "Your job", exact: true })).toBeVisible();
    await expect(answer(page).getByText("We're watching your video.", { exact: true })).toBeVisible();

    // 2. The video is read (scripted model): the page shows where the job stands and the first look, and no answer.
    const ticked = await tick(request, requestId);
    expect(ticked).toMatchObject({ finished: true, videoModelCalls: 1 });
    // Posted under v7 (owner, 2026-11-29) and opened from the browser, not the emailed link: listed all the same (owner,
    // 2026-12-02: "post and done"), before and after its company clip; only the presses below need the poster's proof.
    expect((await jobRecord(request, requestId)).access).toMatchObject({ listed: true });
    await publishCompanyClip(request, requestId);
    expect((await jobRecord(request, requestId)).access).toMatchObject({ listed: true });
    // The site opens the link we emailed for the job, in this browser: its poster is proven, and this browser presses as
    // the site (owner, 2026-11-30). The presses below come from the original tab, with the link the start form gave it.
    await openEmailedLink(page.context(), request, requestId);
    await page.reload();
    await expectFirstLook(page);
    // No company has applied yet in this run, so the job is not called posted (L1-N1).
    await expect(companies(page)).toContainText("Your job is ready for deployment companies, but no approved company can see it yet.");
    expect((await jobRecord(request, requestId)).access).toMatchObject({ listed: true });
    // No counts of views or responses (owner, 2026-12-01): one short line while nobody has answered.
    await expect(companies(page)).toContainText("No responses yet.");
    await expect(companies(page)).not.toContainText(/Viewed by|0 responses/);
    // The facts offer matching reads come first (owner, 2026-12-02: weight, rate, hours), then the kind's others; each is
    // optional. The five business questions follow (owner, 2026-12-07).
    const facts = page.getByRole("region", { name: "A few quick questions help companies answer" });
    await expect(facts.getByText("How heavy is the heaviest loaded item?")).toBeVisible();
    await facts.getByRole("spinbutton", { name: "Weight" }).fill("20");
    await facts.getByRole("button", { name: "Save", exact: true }).click();
    await expect(facts.getByText("How many items arrive per minute at the busiest time?")).toBeVisible();
    await facts.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(facts.getByText("How many hours a day does this job run?")).toBeVisible();
    await facts.getByRole("button", { name: "Skip", exact: true }).click();
    // The business questions come next on the job page, one at a time (owner, 2026-12-07), with hours a week among them
    // and where else the job is done after them (first-yes design, 2026-12-14); skip them here.
    for (const question of ["When would you want this?", "Is this job approved to go ahead?", "What is your part in the decision?", "How many people do this job on a shift?",
    "About how many hours a week is someone doing this job?", "Rough budget to get started", "Where else is this same job done?"]) {
      await expect(facts.getByText(question)).toBeVisible();
      await facts.getByRole("button", { name: "Skip", exact: true }).click();
    }
    await expect(facts.getByText("Where does the robot pick up the load?")).toBeVisible();
    await facts.getByRole("button", { name: "Moving conveyor" }).click();

    // 3. A deployment company applies, staff approve it, and it accepts the current Terms (signed in, in the browser).
    const applicationContext = await browser.newContext();
    await localOnly(applicationContext, missing);
    const applicationPage = await applicationContext.newPage();
    await applicationPage.goto(`/partners?next=${encodeURIComponent(`/jobs/${requestId}`)}#partner-application`);
    const application = applicationPage.getByRole("form", { name: "Deployment company access request" });
    await application.getByLabel("Your name").fill(company.contact);
    await application.getByLabel("Work email").fill(company.email);
    await application.locator('input[name="company"]').fill(company.name);
    await application.getByLabel("Company website").fill("https://quillfeather.example");
    // No box for job emails: an approved company gets them unless it turns them off (owner, 2026-11-20).
    const applied = applicationPage.waitForResponse(response => response.url().endsWith("/api/robot-team-access/apply")
      && response.request().method() === "POST");
    await application.getByRole("button", { name: "Request access", exact: true }).click();
    const applicationResponse = await applied;
    expect(applicationResponse.status(), await applicationResponse.text()).toBe(202);
    expect(applicationResponse.request().postDataJSON().returnToJob).toBe(`/jobs/${requestId}`);
    await expect(applicationPage.getByRole("heading", { name: "Your request is saved." })).toBeVisible();
    await applicationContext.close();
    const applyHeaders = await csrf(request);
    const companyId = (await import("node:crypto")).createHash("sha256").update(company.email).digest("hex");
    const staffToken = await account(request, `core-journey-staff-${stamp}@example.invalid`, "core-journey-staff-pass", { admin: true });
    const decided = await request.post(`${ORIGIN}/api/admin/robot-team-access/${companyId}/decision`, {
      headers: { ...applyHeaders, Authorization: `Bearer ${staffToken}` }, data: { status: "approved" } });
    expect(decided.status(), await decided.text()).toBe(200);
    await account(request, company.email, company.password);

    // Nothing has been shared yet: no send, no introduction, no billable event.
    expect(await jobRecord(request, requestId)).toMatchObject({ sends: [], introductions: [], billable: [] });

    // The company's own browser. Everything it receives is collected and checked for the site's identity.
    const companyContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const companySaw: string[] = [];
    await localOnly(companyContext, missing);
    // The Firebase browser SDK uses this default for its own profile reads and writes during sign-in.
    await companyContext.addInitScript(firestore => {
      Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } });
    }, FIRESTORE_EMULATOR);
    companyContext.on("response", async response => {
      if (new URL(response.url()).origin !== ORIGIN || !new URL(response.url()).pathname.startsWith("/api/")) return;
      if (/^(video|image)\//.test(response.headers()["content-type"] ?? "")) return;
      companySaw.push(await response.text().catch(() => ""));
    });
    const companyPage = await companyContext.newPage();
    const companyJobPath = `/jobs/${requestId}`;
    const companyJobLink = new URL(companyJobPath, ORIGIN).href;
    await companyPage.goto(companyJobPath);
    await expect(companyPage.getByRole("heading", { level: 1, name: "Sign in to see this job" })).toBeVisible();
    await expect(companyPage.locator("body")).not.toContainText("Pick up the sealed carton");
    const signInLink = companyPage.getByRole("main").getByRole("link", { name: "Sign in", exact: true });
    const signInPath = `/sign-in?next=${encodeURIComponent(companyJobPath)}`;
    await expect(signInLink).toHaveAttribute("href", signInPath);
    await expect(companyPage.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", signInPath);
    await signInLink.click();
    await expect(companyPage).toHaveURL(new URL(signInPath, ORIGIN).href);
    await companyPage.locator("#email").fill(company.email);
    await companyPage.getByText("Use a password", { exact: true }).click();
    await companyPage.locator("#password").fill(company.password);
    const signedIn = companyPage.waitForResponse(response => response.url().includes("accounts:signInWithPassword"));
    await companyPage.getByRole("button", { name: "Sign in", exact: true }).click();
    expect((await signedIn).status()).toBe(200);

    // Sign-in returns to the original job, where the current Terms still have to be accepted.
    await expect(companyPage).toHaveURL(companyJobLink, { timeout: 30_000 });
    await expect(companyPage.getByText("Before you see jobs, read and agree to our Terms and Privacy Policy.")).toBeVisible();
    await expect(companyPage.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
    await expect(companyPage.locator("body")).not.toContainText("Pick up the sealed carton");
    // The acceptance must be recorded before the sweep below: the automatic send goes only to a company that has accepted.
    const accepted = companyPage.waitForResponse(response =>
      response.url().endsWith("/api/robot-team-access/accept-terms") && response.request().method() === "POST");
    await companyPage.getByRole("button", { name: "I agree to the Terms and Privacy Policy" }).click();
    expect((await accepted).status()).toBe(200);

    // The automatic send (the worker's sweep): one system send to the approved company, its new-job email, the site's notice.
    const swept = await request.post(`${ORIGIN}/api/reliability/auto-send`);
    expect(swept.ok()).toBe(true);
    const shared = await jobRecord(request, requestId);
    expect(shared.sends.map(row => [row.id, row.sentBy])).toEqual([[`system-${companyId}`, "system"]]);
    const afterSend = await outbox(request, requestId);
    const newJob = afterSend.filter(row => row.kind === "robot_team_new_task");
    expect(newJob.map(row => row.to)).toEqual([company.email]);
    expect(newJob[0].body).toContain(companyJobLink);

    // The company sees the job in its library and on the job's page, under no site name, address or contact.
    await companyPage.goto("/contact/robot-team");
    const row = companyPage.locator(`li#job-${requestId}`);
    await expect(row).toBeVisible({ timeout: 30_000 });
    const searchTerm = (await row.getByRole("heading").innerText()).trim().split(/\s+/)[0];
    await companyPage.getByRole("searchbox", { name: "Search jobs" }).fill(searchTerm);
    await row.getByRole("link", { name: "View job" }).click();
    await expect(companyPage).toHaveURL(new RegExp(`/jobs/${requestId}\\?from=`));
    await companyPage.getByRole("link", { name: "Back to jobs" }).click();
    await expect(companyPage.getByRole("searchbox", { name: "Search jobs" })).toHaveValue(searchTerm);
    await row.getByRole("link", { name: "View job" }).click();
    await expect(companyPage.getByText("Pick up the sealed carton from the end of the conveyor and place it on the cart.")).toBeVisible({ timeout: 30_000 });
    // The site's answers as fields at a glance (owner, 2026-11-23), each beside its label.
    const glance = companyPage.getByLabel("The site's answers");
    await expect(glance.locator("div").filter({ hasText: /^Pickup/ }).getByRole("definition")).toHaveText("Moving conveyor");
    // 20 typed in pounds (the box's default unit) reads as typed, with a rounded conversion (stress test, 2026-11-24).
    await expect(glance.locator("div").filter({ hasText: /^Heaviest loaded item/ }).getByRole("definition")).toHaveText("20 lb (about 9.1 kg)");
    // The approved browser receives a ticket for the published clip. A request without a ticket is refused.
    await expect(companyPage.getByLabel("The site's video, without sound")).toHaveAttribute("src",
      new RegExp(`/api/company-media/jobs/${requestId}/video\\.mp4\\?`));
    expect((await companyPage.request.get(`${ORIGIN}/api/company-media/jobs/${requestId}/video.mp4`)).status()).toBeGreaterThanOrEqual(400);

    // The company answers Interested on the job's page.
    const form = companyPage.getByRole("form", { name: "Your response" });
    await form.getByLabel("Apply").check();
    await form.getByRole("textbox", { name: "How would you handle this job?" }).fill("We move cartons like these today.");
    await form.getByText("Add details", { exact: true }).click();
    await form.getByLabel("Question for the site").fill("How many cartons arrive per minute?");
    await form.getByLabel("Earliest start").selectOption("within_month");
    const sent = companyPage.waitForResponse(response => response.url().endsWith(`/api/site-worlds/tasks/${requestId}/interest`));
    await form.getByRole("button", { name: "Send" }).click();
    expect((await sent).status()).toBe(200);
    await expect(form.getByRole("status")).toHaveText("Saved. The site decides. We remind it after three days and email you if it accepts.");

    // Privacy hard stop: nothing the company was sent or shown names the site, its address or its contact.
    const companyPageText = await companyPage.locator("body").innerText();
    for (const secret of [site.address, "Quillfeather Harbour", site.email]) {
      expect(companyPageText, "company page").not.toContain(secret);
      for (const text of companySaw) expect(text, "company-facing response").not.toContain(secret);
      for (const email of afterSend.filter(item => item.to === company.email)) expect(email.body + email.subject).not.toContain(secret);
    }

    // 4. The site sees the applicant by its company's name and website (owner, 2026-11-23), never its contact details,
    // and nothing is introduced yet.
    await page.reload();
    const entries = companies(page);
    await expect(entries.getByRole("heading", { name: company.name, exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(entries).not.toContainText(/Posted for approved deployment companies|Viewed by|\d+ responses?\b/);
    const companyReply = entries.getByRole("listitem").filter({ has: page.getByRole("heading", { name: company.name, exact: true }) });
    await expect(companyReply.getByRole("link", { name: "https://quillfeather.example" })).toBeVisible();
    await expect(companyReply.getByText("Applied", { exact: true })).toBeVisible();
    await expect(companyReply.getByText("Within a month", { exact: true })).toBeVisible();
    await expect(companyReply.getByText("How many cartons arrive per minute?", { exact: true })).toBeVisible();
    await companyReply.getByText("Reply", { exact: true }).click();
    await companyReply.getByLabel("Your reply").fill("12 cartons per minute.");
    // Wait for the save itself: the typed words alone match the text box, so the company's page could be read before the reply is stored.
    const replySaved = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/clarifications"));
    await companyReply.getByRole("button", { name: "Send reply" }).click();
    expect((await replySaved).status()).toBe(200);
    await expect(companyReply.getByText("12 cartons per minute.", { exact: true })).toBeVisible();
    await companyPage.reload();
    await expect(companyPage.getByRole("region", { name: "Answer from the site" })).toContainText("12 cartons per minute.");
    await expect(page.locator("body")).not.toContainText(company.email);
    await expect(page.locator("body")).not.toContainText(company.contact);
    await expect(entries).toContainText(`We give ${company.name} your email address and the place you gave us, and give you theirs.`);
    const beforePress = await outbox(request, requestId);
    expect(beforePress.filter(item => item.kind.startsWith("introduction_"))).toEqual([]);
    for (const item of beforePress) {
      if (item.to === company.email) for (const secret of [site.address, site.email]) expect(item.body).not.toContain(secret);
      // The site's emails may name the company once its poster is proven (owner, 2026-12-02); never its email or its person.
      if (item.to === site.email) for (const secret of [company.email, company.contact]) expect(item.body).not.toContain(secret);
    }
    expect(await jobRecord(request, requestId)).toMatchObject({ introductions: [], billable: [] });

    // The press: exactly then, each side is emailed the other's name and contact details, and one billable event
    // is recorded with no price.
    const introduced = page.waitForResponse(response => response.url().endsWith(`/api/site-task-brief/${encodeURIComponent(token)}/introductions`)
      && response.request().method() === "POST");
    await entries.getByRole("button", { name: "Accept" }).click();
    const reply = await introduced;
    expect(reply.status(), await reply.text()).toBe(200);
    // With the time of the answer shown beside the button, so the estimate recorded is the one the site read.
    expect(reply.request().postDataJSON()).toEqual({ alias: "A", statementVersion: "introduction-request-2026-11-24",
      answerAtIso: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/) });
    // Nothing has been sent yet: the company's email waits for the outbox, and the introduction is made only once it
    // is sent (H2). The site's page must not say it was introduced before then.
    await page.reload();
    await expect(entries.getByRole("button", { name: "Accept" })).toHaveCount(0);
    await expect(entries).not.toContainText("You accepted");

    const introEmails = (await outbox(request, requestId)).filter(item => item.kind.startsWith("introduction_"));
    expect(introEmails.map(item => [item.kind, item.to]).sort()).toEqual([
      ["introduction_made_company", company.email], ["introduction_made_site", site.email]]);
    const toCompany = introEmails.find(item => item.kind === "introduction_made_company")!;
    const toSite = introEmails.find(item => item.kind === "introduction_made_site")!;
    expect(toCompany.body).toContain(site.email);
    expect(toCompany.body).toContain(site.address);
    expect(toSite.body).toContain(company.name);
    expect(toSite.body).toContain(company.email);
    // Both emails are actually sent, each with the other side as Reply-To, not only queued.
    const delivered = await deliverOutbox(request);
    await page.reload();
    await expect(entries).toContainText(new RegExp(`You accepted ${company.name} on .+\\.`), { timeout: 30_000 });
    await expect(entries.getByRole("link", { name: company.email })).toBeVisible();
    await expect(entries.getByRole("link", { name: company.email })).toBeVisible();
    const sentTo = (email: string) => delivered.filter(mail => mail.to.includes(email.toLowerCase()));
    expect(sentTo(company.email).map(mail => mail.replyTo)).toContain(site.email.toLowerCase());
    expect(sentTo(site.email).map(mail => mail.replyTo)).toContain(company.email.toLowerCase());
    expect((await outbox(request, requestId)).filter(item => item.kind.startsWith("introduction_")).map(item => item.status))
      .toEqual(["sent", "sent"]);
    const recorded = await jobRecord(request, requestId);
    expect(recorded.introductions.map(item => item.id)).toEqual([companyId]);
    expect(recorded.billable).toEqual([{ id: `introduction-${requestId}-${companyId}`, kind: "introduction", requestId, companyId,
      // Made once the company's email was sent (delivered above).
      atIso: expect.any(String), madeAtIso: expect.any(String), priceUsd: null, status: "recorded_no_price" }]);

    // A second press records nothing new.
    const again = await page.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/introductions`, {
      headers: await csrf(page.request), data: { alias: "A", statementVersion: "introduction-request-2026-11-24" } });
    expect(again.status()).toBe(409);
    expect((await jobRecord(request, requestId)).billable).toHaveLength(1);
    expect((await outbox(request, requestId)).filter(item => item.kind.startsWith("introduction_"))).toHaveLength(2);

    // 5. Fourteen days later the follow-up sweep asks both sides what happened, once.
    const introducedAt = Date.parse(String(recorded.billable[0].atIso));
    const outcomes = async (atMs: number) => {
      const response = await request.post(`${ORIGIN}/api/reliability/outcomes?atMs=${atMs}`);
      expect(response.ok()).toBe(true);
      return (await response.json()) as { examined: number; queued: number };
    };
    expect((await outcomes(introducedAt + 13 * DAY_MS)).queued).toBe(0);
    expect((await outcomes(introducedAt + 14 * DAY_MS + 60_000)).queued).toBe(2);
    expect((await outcomes(introducedAt + 14 * DAY_MS + 120_000)).queued).toBe(0);
    const questions = (await outbox(request, requestId)).filter(item => item.kind === "job_outcome_question");
    expect(questions.map(item => item.to).sort()).toEqual([company.email, site.email].sort());
    // The follow-up questions are sent too, with Fullshift as Reply-To: the answer comes through the link.
    const followUps = await deliverOutbox(request);
    for (const email of [company.email, site.email]) {
      expect(followUps.filter(mail => mail.to.includes(email.toLowerCase())).map(mail => mail.replyTo)).toEqual(["hello@tryblueprint.io"]);
    }
    expect((await outbox(request, requestId)).filter(item => item.kind === "job_outcome_question").map(item => item.status))
      .toEqual(["sent", "sent"]);
    // The site answers from its email's link: a confirm page, then the thank-you page.
    const siteQuestion = questions.find(item => item.to === site.email)!;
    const outcomeLink = siteQuestion.body.match(/(http:\/\/127\.0\.0\.1:\d+\/api\/job-outcomes\/\S+)/)![1];
    await page.goto(outcomeLink);
    await expect(page.getByRole("heading", { name: "Record your answer" })).toBeVisible();
    await page.getByRole("button", { name: "Record this answer" }).click();
    await expect(page).toHaveURL(/\/job-outcome\/thanks/);
    await expect(page.getByRole("heading", { name: /^Thanks\. We've recorded: / })).toBeVisible();

    // 6. The site withdraws its recording permission: the job leaves the company's view at once.
    await page.goto(jobUrl);
    // Two taps: open the row on the job page, then confirm once (ledger AL43). The row sits under the job's answer, so
    // the answer is read first.
    await expect(answer(page).getByRole("button", { name: "Job settings ›" })).toBeVisible();
    await page.locator("section.job-more").getByText("Stop using my video", { exact: true }).click();
    await page.getByRole("button", { name: "Yes, stop using my video" }).click();
    await expect(page.getByText("Video withdrawn.", { exact: true })).toBeVisible();
    expect((await jobRecord(request, requestId)).access).toEqual({ listed: false, reason: "consent_withdrawn" });
    await companyPage.goto(`/jobs/${requestId}`);
    await expect(companyPage.getByRole("heading", { name: "This job is no longer available" })).toBeVisible({ timeout: 30_000 });
    await companyPage.goto("/contact/robot-team");
    await expect(companyPage.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(companyPage.locator(`li#job-${requestId}`)).toHaveCount(0);
    const companyToken = await signIn(request, company.email, company.password);
    const list = await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${companyToken}` } });
    expect(list.ok()).toBe(true);
    expect(((await list.json()).items as Array<{ id: string }>).map(item => item.id)).not.toContain(requestId);
    const page404 = await request.get(`${ORIGIN}/api/site-worlds/jobs/${requestId}`, { headers: { Authorization: `Bearer ${companyToken}` } });
    expect(page404.status()).toBe(404);

    await companyContext.close();
    expect(missing, "every API the pages call is mounted in the harness").toEqual([]);
  });
});

test.describe("phone", () => {
  const { defaultBrowserType: _browser, ...iPhone } = devices["iPhone 14"];
  test.use({ ...iPhone });
  test("iPhone 14: start, then the first look on the job page with no sideways scroll", async ({ page, request }) => {
    const missing: string[] = [];
    await localOnly(page.context(), missing);
    const stamp = Date.now();
    const { link, requestId } = await startWithVideo(page, `core-journey-phone-${stamp}@example.invalid`, `12 Phone Street ${stamp}`);
    await link.click();
    expect((await tick(request, requestId)).finished).toBe(true);
    await publishCompanyClip(request, requestId);
    await openEmailedLink(page.context(), request, requestId);
    await page.reload();
    await expectFirstLook(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(missing).toEqual([]);
  });
  test("the video model refuses for lack of credit, then answers: the reading waits without using its attempts and the first look comes", async ({ page, request }) => {
    const missing: string[] = [];
    await localOnly(page.context(), missing);
    // The provider refuses the first three calls, as an account with no credit left does (HTTP 429).
    const refuse = await request.post(`${ORIGIN}/api/reliability/video-model-refuses?calls=3`);
    expect(refuse.ok()).toBe(true);
    const stamp = Date.now();
    const { link, requestId } = await startWithVideo(page, `core-journey-outage-${stamp}@example.invalid`, `14 Outage Street ${stamp}`);
    await link.click();
    // While the provider refuses, the reading stays pending: the site reads that its video is being watched.
    expect((await tick(request, requestId)).finished).toBe(false);
    await page.reload();
    await expect(answer(page).getByText("We're watching your video.", { exact: true })).toBeVisible();
    // Each back-off passes; three refusals later the provider answers. No refusal used one of the three attempts.
    let finished = false;
    for (let wait = 0; wait < 5 && !finished; wait++) {
      const elapsed = await request.post(`${ORIGIN}/api/reliability/provider-wait-elapsed?requestId=${encodeURIComponent(requestId)}`);
      expect(elapsed.ok()).toBe(true);
      const { attempts } = await elapsed.json() as { attempts: number[] };
      expect(attempts.every(count => count === 0)).toBe(true);
      finished = (await tick(request, requestId)).finished;
    }
    expect(finished).toBe(true);
    await publishCompanyClip(request, requestId);
    await openEmailedLink(page.context(), request, requestId);
    await page.reload();
    await expectFirstLook(page);
    expect(missing).toEqual([]);
  });
});
