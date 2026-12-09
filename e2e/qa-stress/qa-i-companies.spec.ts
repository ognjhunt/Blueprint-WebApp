/**
 * Lane I (abuse and access), companies: public company page addresses (guessed slugs, a company's id or email hash, an
 * unlisted or declined company's slug), the icon route, the icon fetch's guard against a private website, and company
 * accounts (an unverified email, a company id in the body, a staff role written by the account itself, a company's ID
 * token on a site's routes). "Your jobs" list links: expired, altered, reused past 30 days, one job's link as a list link.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import crypto from "node:crypto";
import { AUTH_EMULATOR, FIRESTORE_EMULATOR, ORIGIN, PROJECT, account, autoSend, companyIdOf, csrf, decide, firestoreDoc, signIn } from "../helpers/journey";
import { approvedCompany, companyI, dumpOutbox, mintPosterJobsToken, postJob, posterKeyOf, proveFromEmail, record } from "./qa-i-lib";
import { PILOT_OFFER_CURRENT_STATEMENT_VERSION, PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";

const stamp = String(Date.now());
const offer = (statementVersion: string, published = true) => ({ published, kinds: ["pick_and_place"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  statementVersion, ...(statementVersion === PILOT_OFFER_CURRENT_STATEMENT_VERSION ? { robots: { kinds: ["arm"], models: [] } } : {}) });

async function publish(request: APIRequestContext, company: { idToken: string; ip: string }, body: unknown) {
  const saved = await request.put(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { ...await csrf(request), Authorization: `Bearer ${company.idToken}`,
    "X-Forwarded-For": company.ip }, data: body as never });
  return { status: saved.status(), body: await saved.json().catch(() => ({})) };
}
const slugOf = async (request: APIRequestContext, companyId: string) => (await firestoreDoc(request, `pilotOffers/${companyId}`))?.publicSlug as string | undefined;
const page = async (request: APIRequestContext, slug: string) => (await request.get(`${ORIGIN}/api/public/companies/${encodeURIComponent(slug)}`)).status();

test("I-slugs: a company page opens only by its own slug, only while it is listed", async ({ request }) => {
  test.setTimeout(300_000);
  const listed = await approvedCompany(request, companyI("listed", stamp, 10));
  expect((await publish(request, listed, offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION))).status).toBe(200);
  const listedSlug = (await slugOf(request, listed.companyId))!;
  // Saved under `.2`, then again under `.1`: its slug is kept, its page must not open.
  const backToOne = await approvedCompany(request, companyI("onedot", stamp, 11));
  await publish(request, backToOne, offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION));
  const oneSlug = (await slugOf(request, backToOne.companyId))!;
  const resaved = await publish(request, backToOne, offer(PILOT_OFFER_STATEMENT_VERSION));
  // Listed, then declined by Blueprint.
  const declined = await approvedCompany(request, companyI("declined", stamp, 12));
  await publish(request, declined, offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION));
  const declinedSlug = (await slugOf(request, declined.companyId))!;
  const declinedBefore = await page(request, declinedSlug);
  await decide(request, declined.email, "declined");
  // Unpublished (paused) by the company itself.
  const paused = await approvedCompany(request, companyI("paused", stamp, 13));
  await publish(request, paused, offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION));
  const pausedSlug = (await slugOf(request, paused.companyId))!;
  await publish(request, paused, offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION, false));

  const guesses: Record<string, number> = {};
  const tries = {
    listed: listedSlug, listedUpper: listedSlug.toUpperCase(), listedWithSlash: `${listedSlug}/`, listedTrailingDot: `${listedSlug}.`,
    companyId: listed.companyId, emailHash: crypto.createHash("sha256").update(listed.email).digest("hex"),
    emailHashSlug: `c-${crypto.createHash("sha256").update(listed.email).digest("hex").slice(0, 20)}`,
    idPrefixSlug: `c-${listed.companyId.slice(0, 20)}`, unlistedDotOne: oneSlug, declined: declinedSlug, paused: pausedSlug,
    pathTraversal: "..%2F..%2Fapi%2Freliability%2Fhealth",
  };
  for (const [label, slug] of Object.entries(tries)) guesses[label] = await page(request, slug);
  let randomHits = 0;
  for (let i = 0; i < 200; i++) if (await page(request, `c-${crypto.randomBytes(10).toString("hex")}`) !== 404) randomHits++;
  const list = await (await request.get(`${ORIGIN}/api/public/companies`)).json();
  const listText = JSON.stringify(list);
  // The icon: only a stored copy, by its slug and digest; never a fetch. With none stored every ask is a bare 404.
  const marks = { listedNoDigest: (await request.get(`${ORIGIN}/api/public/companies/${listedSlug}/mark`)).status(),
    listedWrongDigest: (await request.get(`${ORIGIN}/api/public/companies/${listedSlug}/mark?v=${"f".repeat(64)}`)).status(),
    declined: (await request.get(`${ORIGIN}/api/public/companies/${declinedSlug}/mark?v=${"f".repeat(64)}`)).status() };
  record("I-slugs", { tries, guesses, randomHits, declinedBefore, resavedUnderOne: resaved.status, marks,
    listNames: (list.companies ?? []).map((card: { slug: string }) => card.slug),
    listHolds: { companyId: listText.includes(listed.companyId), email: listText.includes(listed.email), declined: listText.includes(declinedSlug) } });
  expect.soft(guesses.listed, "the listed company's own slug opens").toBe(200);
  for (const label of Object.keys(tries).filter(label => label !== "listed")) expect.soft(guesses[label], `${label} does not open a page`).not.toBe(200);
  expect.soft(randomHits, "no random slug opens a page").toBe(0);
  expect.soft(listText.includes(listed.companyId) || listText.includes(listed.email), "the list names no id or email").toBe(false);
  for (const [label, status] of Object.entries(marks)) expect.soft(status, `icon ${label}`).toBe(404);
});

test("I-ssrf: the icon fetch never reaches a private or loopback website", async ({ request }) => {
  test.setTimeout(240_000);
  const port = new URL(ORIGIN).port;
  const results: Record<string, unknown> = {};
  for (const [i, website] of [`https://127.0.0.1:${port}`, "https://169.254.169.254", "https://localhost", "https://10.0.0.1"].entries()) {
    const company = companyI(`ssrf${i}`, stamp, 20 + i);
    const shaped = { ...company, website };
    // Applied with a private website, approved by Blueprint's staff (the owner's press), then published.
    const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": company.ip },
      data: { name: company.contact, email: company.email, company: company.name, website } });
    if (applied.status() !== 202) { results[website] = { applied: applied.status(), body: await applied.text() }; continue; }
    void shaped;
    await decide(request, company.email, "approved");
    const idToken = await account(request, company.email, company.password);
    await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, { headers: { ...await csrf(request), Authorization: `Bearer ${idToken}` },
      data: { acceptedTerms: true, termsVersion: (await import("../../client/src/lib/legalAcceptance")).TERMS_VERSION,
        privacyVersion: (await import("../../client/src/lib/legalAcceptance")).PRIVACY_VERSION } });
    const saved = await publish(request, { idToken, ip: company.ip }, offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION));
    const swept = await (await request.post(`${ORIGIN}/api/reliability/company-marks`)).json(); // the worker's icon sweep, once
    const stored = await firestoreDoc(request, `pilotOffers/${companyIdOf(company.email)}`);
    results[website] = { applied: 202, saved: saved.status, swept, markFetch: stored?.markFetch ?? null,
      mark: Boolean(await firestoreDoc(request, `companyMarks/${companyIdOf(company.email)}`)) };
  }
  const health = await (await request.get(`${ORIGIN}/api/reliability/health`)).json();
  record("I-ssrf", { results, harnessHealth: { signedReads: health.signedReads } });
  for (const [website, row] of Object.entries(results) as Array<[string, { mark?: boolean; applied: number; markFetch?: { lastReason?: string } | null }]>) {
    // I-15 (fixed, owner-approved 2026-11-30): a private or loopback website is refused at the form.
    expect.soft(row.applied, `${website}: refused at the application form`).toBe(400);
    expect.soft(row.mark ?? false, `${website}: no icon stored`).toBe(false);
    // Refused by the guard before any connection (a private or special-use host), not merely failed after connecting.
    if (row.applied === 202) expect.soft(row.markFetch?.lastReason ?? "not tried", `${website}: refused by the SSRF guard`).toMatch(/private|invalid|special|local|ip_literal/);
  }
});

test("I-accounts: an unverified, spoofed, self-promoted or cross-role account reaches nothing", async ({ request }) => {
  test.setTimeout(300_000);
  const job = await postJob(request, { email: `site-i-70-${stamp}@example.test`, task: "Pick up each carton from the conveyor and place it on the cart." });
  const owner = await proveFromEmail(request, job.requestId);
  const real = await approvedCompany(request, companyI("real", stamp, 30));
  await autoSend(request);
  // An approved company's address, but an account whose email is not verified.
  const unverifiedCo = companyI("unverified", stamp, 31);
  const unverifiedEmail = `ops2-${stamp}@unverified-robotics.example.test`;
  await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": "10.9.131.9" },
    data: { name: "Riley Unverifiedson", email: unverifiedEmail, company: unverifiedCo.name, website: unverifiedCo.website } });
  await decide(request, unverifiedEmail, "approved");
  await request.post(`${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, { headers: { Authorization: "Bearer owner" },
    data: { email: unverifiedEmail, password: "lane-i-company-pass" } });
  const unverifiedToken = await signIn(request, unverifiedEmail, "lane-i-company-pass");
  const as = async (token: string, method: string, path: string, data?: unknown) => {
    const response = await request.fetch(`${ORIGIN}${path}`, { method, headers: { ...await csrf(request), Authorization: `Bearer ${token}` },
      ...(data !== undefined ? { data: data as never } : {}) });
    return { status: response.status(), text: (await response.text()).slice(0, 200) };
  };
  const unverified = {
    jobPage: await as(unverifiedToken, "GET", `/api/site-worlds/jobs/${job.requestId}`),
    summaryPdf: await as(unverifiedToken, "GET", `/api/site-worlds/jobs/${job.requestId}/summary.pdf`),
    library: await as(unverifiedToken, "GET", `/api/site-worlds/tasks`).then(row => ({ ...row, items: (JSON.parse(row.text).items ?? []).length as number })),
    videoAsk: await as(unverifiedToken, "POST", `/api/site-worlds/jobs/${job.requestId}/video-ask`, {}),
    offer: await as(unverifiedToken, "GET", `/api/site-worlds/pilot-offer`),
    acceptTerms: await as(unverifiedToken, "POST", `/api/robot-team-access/accept-terms`, { acceptedTerms: true, termsVersion: "x", privacyVersion: "x" }),
  };
  // An approved company on a job that is not listed (its words hold a phone number; a job whose poster is not proven is
  // listed since 2026-12-02): the page and the PDF stay closed.
  const unlisted = await postJob(request, { email: `site-i-71-${stamp}@example.test`,
    task: "Pick up each sealed carton from the end of the conveyor and place it on the cart. Call 614-555-0142 first." });
  const notListed = { page: await as(real.idToken, "GET", `/api/site-worlds/jobs/${unlisted.requestId}`),
    pdf: await as(real.idToken, "GET", `/api/site-worlds/jobs/${unlisted.requestId}/summary.pdf`),
    videoAsk: await as(real.idToken, "POST", `/api/site-worlds/jobs/${unlisted.requestId}/video-ask`, {}) };
  // A company id (another company's) in the body.
  const spoofed = {
    interest: await as(real.idToken, "POST", `/api/site-worlds/tasks/${job.requestId}/interest`, { state: "interested", inputs: "We do this.",
      statementVersion: "company-response-2026-11-25.1", companyId: "0".repeat(64) }),
    videoAsk: await as(real.idToken, "POST", `/api/site-worlds/jobs/${job.requestId}/video-ask`, { companyId: "0".repeat(64) }),
    offer: await as(real.idToken, "PUT", `/api/site-worlds/pilot-offer`, { ...offer(PILOT_OFFER_CURRENT_STATEMENT_VERSION), companyId: "0".repeat(64) }),
    simulation: await as(real.idToken, "POST", `/api/site-worlds/jobs/${job.requestId}/simulation-request`, { companyId: "0".repeat(64) }),
  };
  // A staff role written by the account itself into its own profile, through the client SDK's rules.
  const uid = JSON.parse(Buffer.from(real.idToken.split(".")[1], "base64url").toString()).user_id as string;
  const selfPromote: Record<string, number> = {};
  for (const [label, fields] of Object.entries({ admin: { admin: { booleanValue: true } }, ops: { ops: { booleanValue: true } },
    roleAdmin: { role: { stringValue: "admin" } }, rolesOps: { roles: { arrayValue: { values: [{ stringValue: "ops" }] } } },
    accessRoles: { accessRoles: { arrayValue: { values: [{ stringValue: "admin" }] } } } })) {
    const wrote = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}`,
      { headers: { Authorization: `Bearer ${real.idToken}` }, data: { fields } });
    selfPromote[label] = wrote.status();
  }
  const adminRead = await as(real.idToken, "GET", `/api/admin/robot-team-access`);
  // A company's ID token on a site's routes: the site's link is the credential, so a company's token adds nothing.
  const crossRole = {
    siteStatusWithCompanyToken: await as(real.idToken, "GET", `/api/site-task-brief/${job.requestId}/status`),
    describeConsentNoLink: await as(real.idToken, "POST", `/api/site-task-brief/${job.requestId}/description-consent`, { statementVersion: "2026-11-29.v7" }),
    workspaceCaptureStart: await as(real.idToken, "POST", `/api/workspace/capture-start`, { requestId: `capture-${crypto.randomUUID()}`,
      captureMode: "self_capture", captureRegion: "us", hasExistingFootage: false, taskStatement: "Move cartons." }),
    workspaceWithdraw: await as(real.idToken, "POST", `/api/workspace/tasks/${job.requestId}/recording-consent/withdraw`, {}),
  };
  record("I-accounts", { job: job.requestId, unverified, notListed, spoofed, selfPromote, adminRead, crossRole,
    jobAfter: (await firestoreDoc(request, `inboundRequests/${job.requestId}`))?.capture_withdrawal ?? null, ownerTokenUsed: Boolean(owner) });
  await dumpOutbox(request, "I-accounts", [job.requestId, unlisted.requestId]);
  for (const [label, row] of Object.entries(unverified) as Array<[string, { status: number; items?: number }]>) {
    // The library answers 200 with no jobs to a signed-in account it does not admit; everything else refuses.
    if (label === "library") expect.soft(row.items, "unverified library lists no job").toBe(0);
    else expect.soft(row.status, `unverified ${label}`).toBeGreaterThanOrEqual(400);
  }
  for (const [label, row] of Object.entries(notListed)) expect.soft(row.status, `unlisted job ${label}`).toBeGreaterThanOrEqual(400);
  for (const [label, row] of Object.entries(spoofed)) expect.soft(row.status, `spoofed ${label} refused`).toBe(400);
  for (const [label, status] of Object.entries(selfPromote)) expect.soft(status, `self-promotion ${label} refused by the rules`).toBe(403);
  expect.soft(adminRead.status, "no admin route").toBeGreaterThanOrEqual(400);
  for (const [label, row] of Object.entries(crossRole)) expect.soft(row.status, `company token on ${label}`).toBeGreaterThanOrEqual(400);
});

test("I-list: a list link expired, altered, past 30 days, or a job's link, opens no list", async ({ request }) => {
  test.setTimeout(240_000);
  const email = `site-i-80-${stamp}@example.test`;
  const job = await postJob(request, { email });
  const owner = await proveFromEmail(request, job.requestId);
  await request.post(`${ORIGIN}/api/site-task-brief/${owner}/your-jobs`);
  const key = posterKeyOf(email);
  const now = Math.floor(Date.now() / 1000);
  const genuine = mintPosterJobsToken(key, now - 60);
  const bytes = Buffer.from(genuine.slice(4), "base64url"); bytes[bytes.length - 1] ^= 1;
  const links = {
    genuine,
    day29: mintPosterJobsToken(key, now - 29 * 86_400),
    day31: mintPosterJobsToken(key, now - 31 * 86_400),
    expiredByOneSecond: mintPosterJobsToken(key, now - 30 * 86_400 - 1),
    lifeOfAYear: mintPosterJobsToken(key, now - 60, 365 * 86_400),
    otherKind: mintPosterJobsToken(key, now - 60, 30 * 86_400, "capture_upload"),
    alteredByte: `yj1.${bytes.toString("base64url")}`,
    jobLink: owner,
    jobLinkWithPrefix: `yj1.${owner}`,
    otherPoster: mintPosterJobsToken(posterKeyOf(`someone-else-${stamp}@example.test`), now - 60),
    overlong: `yj1.${"A".repeat(700)}`,
  };
  const answers: Record<string, { status: number; jobs: number | null }> = {};
  for (const [label, link] of Object.entries(links)) {
    const response = await request.get(`${ORIGIN}/api/your-jobs/${encodeURIComponent(link)}`);
    const body = await response.json().catch(() => ({}));
    answers[label] = { status: response.status(), jobs: Array.isArray(body.jobs) ? body.jobs.length : null };
  }
  // One job's link as a list link on Open, and a list link on a job's routes.
  const openWithJobLink = (await request.post(`${ORIGIN}/api/your-jobs/${owner}/open`, { data: { jobId: job.requestId } })).status();
  const listOnJobRoute = (await request.get(`${ORIGIN}/api/site-task-brief/${genuine}/status`)).status();
  const openOtherPostersJob = (await request.post(`${ORIGIN}/api/your-jobs/${links.otherPoster}/open`, { data: { jobId: job.requestId } })).status();
  record("I-list", { job: job.requestId, answers, openWithJobLink, listOnJobRoute, openOtherPostersJob, note: "lifeOfAYear is a link the server never mints (it seals 30 days); it shows whether the server checks the life it wrote" });
  await dumpOutbox(request, "I-list", [job.requestId]);
  expect.soft(answers.genuine, "a genuine list link opens the list").toMatchObject({ status: 200, jobs: 1 });
  expect.soft(answers.day29.status).toBe(200);
  for (const label of ["day31", "expiredByOneSecond", "otherKind", "alteredByte", "jobLink", "jobLinkWithPrefix", "overlong"])
    expect.soft(answers[label].status, `${label} opens no list`).toBe(404);
  expect.soft(answers.otherPoster, "another poster's link lists none of this poster's jobs").toMatchObject({ jobs: 0 });
  expect.soft(openWithJobLink).toBe(404);
  expect.soft(listOnJobRoute).toBe(404);
  expect.soft(openOtherPostersJob).toBe(404);
});
