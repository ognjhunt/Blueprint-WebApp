/**
 * Lane I (abuse and access), CSRF and rate limits on the newer routes. Requests are made with Node's own fetch so the
 * cookie each one carries is exactly the one the case names (Playwright's request context keeps a cookie jar).
 *
 * The harness mounts the routers as `server/routes.ts` does but not `server/index.ts`'s global `/api` limiter
 * (300 per 15 minutes per address), so a route's own limit is what a hammer here can show; the global one is read
 * from the code and said in the findings.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, autoSend, firestoreDoc, jobRecord, outbox } from "../helpers/journey";
import { approvedCompany, applyTo, companyI, dumpOutbox, postJob, proveFromEmail, record } from "./qa-i-lib";
import { PILOT_OFFER_CURRENT_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS } from "../../client/src/lib/companyResponses";

const stamp = String(Date.now());

/** A fresh CSRF pair from its own session: the token and the cookie that carries it. */
async function session() {
  const response = await fetch(`${ORIGIN}/api/csrf`);
  const token = (await response.json()).csrfToken as string;
  return { token, cookie: `csrf_token=${token}` };
}

type Send = { method: string; path: string; body?: unknown; auth?: string };
async function send(route: Send, csrf: { cookie?: string; header?: string; origin?: string }) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (csrf.cookie) headers.Cookie = csrf.cookie;
  if (csrf.header) headers["X-CSRF-Token"] = csrf.header;
  if (csrf.origin) { headers.Origin = csrf.origin; headers.Referer = `${csrf.origin}/attack.html`; }
  if (route.auth) headers.Authorization = `Bearer ${route.auth}`;
  const response = await fetch(`${ORIGIN}${route.path}`, { method: route.method, headers, body: route.body === undefined ? undefined : JSON.stringify(route.body) });
  return { status: response.status, text: (await response.text()).slice(0, 240) };
}

const offer = (published = true) => ({ published, kinds: ["pick_and_place"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  statementVersion: PILOT_OFFER_CURRENT_STATEMENT_VERSION, robots: { kinds: ["arm"], models: [] } });

test("I-csrf: the newer write routes refuse a missing, wrong or borrowed CSRF token; and what a hammer meets", async ({ request }) => {
  test.setTimeout(600_000);
  const job = await postJob(request, { email: `site-i-60-${stamp}@example.test`, task: "Pick up each carton from the conveyor and place it on the cart." });
  const owner = await proveFromEmail(request, job.requestId);
  const company = await approvedCompany(request, companyI("csrf", stamp, 5));
  await autoSend(request);
  expect((await applyTo(request, company, job.requestId)).status).toBe(200);

  const site = (suffix: string, body?: unknown): Send => ({ method: "POST", path: `/api/site-task-brief/${owner}/${suffix}`, body });
  const routes: Record<string, Send & { protectedByCsrf: boolean }> = {
    "description-consent": { ...site("description-consent", { statementVersion: "2026-11-29.v7" }), protectedByCsrf: true },
    "summary-line/remove": { ...site("summary-line/remove", { key: "c".repeat(64) }), protectedByCsrf: true },
    "introductions": { ...site("introductions", { alias: "Z", statementVersion: "introduction-request-2026-11-24" }), protectedByCsrf: true },
    "pilot-requests": { ...site("pilot-requests", { offerRef: `p-${"d".repeat(32)}`, statementVersion: "introduction-request-2026-11-24" }), protectedByCsrf: true },
    "introductions/progress": { ...site("introductions/progress", { alias: "Z", step: "visit", done: true }), protectedByCsrf: true },
    "job-facts": { method: "POST", path: `/api/job-facts/${owner}`, body: { key: "nope", code: "nope" }, protectedByCsrf: true },
    "video-ask": { method: "POST", path: `/api/site-worlds/jobs/${job.requestId}/video-ask`, body: {}, auth: company.idToken, protectedByCsrf: true },
    "pilot-offer PUT": { method: "PUT", path: "/api/site-worlds/pilot-offer", body: offer(), auth: company.idToken, protectedByCsrf: true },
    "pilot-request": { method: "POST", path: `/api/site-worlds/jobs/${job.requestId}/pilot-request`,
      body: { decision: "offer", statementVersion: COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS[0] }, auth: company.idToken, protectedByCsrf: true },
    // Added 2026-12-01 (stress test 3): the routes of the 6-digit code, "Send it again" and "Wrong address? Change it".
    "link-email": { ...site("link-email", {}), protectedByCsrf: true },
    "email-code": { ...site("email-code", { code: "000000" }), protectedByCsrf: true },
    "contact-email": { ...site("contact-email", { email: `site-i-62-${stamp}@example.test` }), protectedByCsrf: true },
    "email-link (sign-in box)": { method: "POST", path: "/api/robot-team-access/email-link", body: { email: `site-i-63-${stamp}@example.test` }, protectedByCsrf: true },
    // For comparison: owner-link writes that send email or write, with no CSRF check (the link in the address is the credential).
    "your-jobs": { ...site("your-jobs"), protectedByCsrf: false },
    "fresh-link": { ...site("fresh-link"), protectedByCsrf: false },
    "task-statement": { ...site("task-statement", { summary: "x" }), protectedByCsrf: false },
    "film-link/send": { ...site("film-link/send", { channel: "email", to: "not-an-address" }), protectedByCsrf: false },
  };
  const one = await session(), two = await session();
  const cases = {
    none: {},
    headerOnly: { header: one.token },
    cookieOnly: { cookie: one.cookie },
    wrongToken: { cookie: one.cookie, header: "0".repeat(64) },
    otherSession: { cookie: one.cookie, header: two.token },
    crossSiteOriginWithOwnPair: { cookie: one.cookie, header: one.token, origin: "https://attacker.example" },
    sameOriginPair: { cookie: one.cookie, header: one.token },
  } as const;
  const csrfRows: Record<string, Record<string, number>> = {};
  const refusedWrongly: string[] = [];
  for (const [name, route] of Object.entries(routes)) {
    csrfRows[name] = {};
    for (const [label, csrf] of Object.entries(cases)) {
      const result = await send(route, csrf);
      csrfRows[name][label] = result.status;
      const csrfRefusal = result.status === 403 && result.text.includes("This page needs a refresh");
      const shouldRefuse = route.protectedByCsrf && !["crossSiteOriginWithOwnPair", "sameOriginPair"].includes(label);
      if (shouldRefuse && !csrfRefusal) refusedWrongly.push(`${name} ${label} -> ${result.status} ${result.text.slice(0, 80)}`);
    }
  }

  // The hammer: 60 presses each, a valid pair, from one address. A 429 is a limit; any other answer is what each press did.
  const hammer: Record<string, Record<string, number>> = {};
  const pair = await session();
  const pressRoutes: Record<string, Send> = {
    "description-consent": routes["description-consent"],
    "summary-line/remove (a new key each press)": { method: "POST", path: `/api/site-task-brief/${owner}/summary-line/remove` },
    "introductions": routes["introductions"],
    "video-ask": routes["video-ask"],
    "pilot-offer PUT": routes["pilot-offer PUT"],
    "your-jobs": routes["your-jobs"],
    "fresh-link": routes["fresh-link"],
    "public company list": { method: "GET", path: "/api/public/companies" },
  };
  for (const [name, route] of Object.entries(pressRoutes)) {
    hammer[name] = {};
    for (let press = 0; press < 60; press++) {
      const body = name.startsWith("summary-line") ? { key: press.toString(16).padStart(64, "e") } : route.body;
      const result = await send({ ...route, body }, { cookie: pair.cookie, header: pair.token });
      hammer[name][result.status] = (hammer[name][result.status] ?? 0) + 1;
    }
  }
  // What the presses wrote and queued.
  const rows = await outbox(request, job.requestId);
  const written = { summaryLineDocs: 0, yourJobsRows: rows.filter(row => row.kind === "your_jobs").length,
    freshLinkRows: rows.filter(row => row.kind === "fresh_link").length, videoAskedRows: rows.filter(row => /video/.test(row.kind)).length };
  for (let press = 0; press < 60; press++)
    if (await firestoreDoc(request, `inboundRequests/${job.requestId}/jobSummaryLines/${press.toString(16).padStart(64, "e")}`)) written.summaryLineDocs++;
  const offerDoc = await firestoreDoc(request, `pilotOffers/${company.companyId}`);
  record("I-csrf", { job: job.requestId, csrf: csrfRows, refusedWrongly, hammer, written,
    offerRevisionAfterHammer: offerDoc?.revision ?? null, listed: (await jobRecord(request, job.requestId)).access });
  await dumpOutbox(request, "I-csrf", [job.requestId]);
  expect.soft(refusedWrongly, "every CSRF-protected route refuses a missing, wrong or borrowed token").toEqual([]);
  // I-11 (fixed, owner-approved 2026-11-30): a key that is not the job's own current summary writes nothing.
  expect.soft(written.summaryLineDocs, "no removal record for a key that is not the job's summary").toBe(0);
});
