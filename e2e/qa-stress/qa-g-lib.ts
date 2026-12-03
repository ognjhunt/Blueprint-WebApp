/**
 * Lane G of the stress test of 2026-11-29 ("email audit"): helpers for driving every email of the describe-first
 * workflow on the journey harness, reading every outbox row (with its Reply-To), and checking each one: true, sent once, a
 * working link to the right step on the app's own origin, nothing leaked.
 *
 * Synthetic data only: sites `site-g-<n>@example.test`, companies at made-up `<word>-robotics.example.test` domains,
 * client addresses 10.7.x.y. Evidence goes to the lane's own folder.
 */
import { expect, type APIRequestContext } from "@playwright/test";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, PRICE_PATTERN, applyAndApprove, companyIdOf, csrf, firestoreDoc, outbox, signIn,
  type Company, type SentMail } from "../helpers/journey";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { TASK_CONFIRMATION_VERSION } from "../../client/src/lib/taskConfirmationStatement";
import { COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS } from "../../client/src/lib/companyResponses";
import { AUTO_INTRODUCE_CURRENT_VERSION, PILOT_OFFER_CURRENT_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";

/** Lane G's evidence folder; another lane re-running these drivers points QA_EVIDENCE_DIR at its own. */
export const EVIDENCE = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/qa-2026-11-29/g";
for (const dir of ["outbox", "screens", "runs"]) fs.mkdirSync(path.join(EVIDENCE, dir), { recursive: true });

/** A run stamp in letters (digits in a company name read as a phone number and are refused). */
export const letters = (stamp: string) => stamp.slice(-6).replace(/\d/g, digit => "abcdefghij"[Number(digit)]);

let ipCounter = 0;
/** A fresh client address per simulated site, in lane G's block (10.7.x.y). */
export const nextIp = () => { ipCounter += 1; return `10.7.${Math.floor(ipCounter / 200) + 1}.${(ipCounter % 200) + 10}`; };

export function companyG(word: string, stamp: string, index: number): Company {
  const tag = letters(stamp);
  return { email: `ops-${tag}@${word}-robotics.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${tag}`,
    website: `https://${word}-robotics.example.test`, contact: `Riley ${word[0].toUpperCase()}${word.slice(1)}son`,
    password: "lane-g-company-pass", ip: `10.7.${200 + index}.${(Number(stamp.slice(-2)) % 200) + 1}` };
}

export type Approved = Company & { idToken: string; companyId: string };

/** Apply, approve, make the account and (unless `terms: false`) accept the current Terms by API. */
export async function approvedCompany(request: APIRequestContext, company: Company, options: { terms?: boolean } = {}): Promise<Approved> {
  await applyAndApprove(request, company, true);
  const idToken = await signIn(request, company.email, company.password);
  if (options.terms !== false) await acceptTerms(request, { ...company, idToken });
  return { ...company, idToken, companyId: companyIdOf(company.email) };
}

export async function acceptTerms(request: APIRequestContext, company: { idToken: string; ip: string }) {
  const accepted = await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, { headers: { ...await csrf(request),
    Authorization: `Bearer ${company.idToken}`, "X-Forwarded-For": company.ip },
    data: { acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
  expect(accepted.status(), await accepted.text()).toBe(200);
}

/** A company that applies and is left waiting (no decision). */
export async function applyOnly(request: APIRequestContext, company: Company) {
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": company.ip },
    data: { name: company.contact, email: company.email, company: company.name, website: company.website } });
  expect(applied.status(), await applied.text()).toBe(202);
}

/** A deployment offer for carton pick-and-place anywhere in the US, under the current offer statement. */
export const offerBody = (input: { published?: boolean; autoIntroduce?: boolean } = {}) => ({ published: input.published ?? true,
  kinds: ["pick_and_place"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  statementVersion: PILOT_OFFER_CURRENT_STATEMENT_VERSION, robots: { kinds: ["arm"], models: [] },
  ...(input.autoIntroduce ? { autoIntroduce: true, autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION } : {}) });

export async function publishOffer(request: APIRequestContext, company: Approved, body = offerBody()) {
  const saved = await request.put(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { ...await csrf(request),
    Authorization: `Bearer ${company.idToken}`, "X-Forwarded-For": company.ip }, data: body as never });
  return { status: saved.status(), body: await saved.json().catch(() => ({})) };
}

/** The start form's request body for a described job in the United States (`SiteCaptureStart.tsx`), as lane I sends it. */
export function describedBody(input: { email: string; task: string; place?: string; requestId?: string }) {
  const place = input.place ?? "Austin, TX";
  return {
    requestId: input.requestId ?? `capture-${crypto.randomUUID()}`, retryToken: crypto.randomUUID(),
    firstName: "", lastName: "", email: input.email.toLowerCase(), roleTitle: "Site operator", buyerType: "site_operator",
    accountSignup: false, acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, requestedLanes: [],
    siteName: place, siteLocation: place, taskStatement: input.task, taskDescription: input.task,
    taskConfirmation: { granted: true, statementVersion: TASK_CONFIRMATION_VERSION }, siteTaskGates: {}, siteTaskSpec: {},
    captureMode: "self_capture", captureRegion: "us", hasExistingFootage: false, descriptionOnly: true,
    descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" }, consentAttestation: null,
    context: { sourcePageUrl: `${ORIGIN}/contact/site-operator` },
  };
}

export const tokenOf = (url: unknown) => typeof url === "string" ? url.split("/capture-upload/")[1]?.split(/[?#\s]/)[0] ?? null : null;
export const payloadOf = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Record<string, any>;

export type Site = { email: string; place: string; task: string; ip: string; requestId: string; token: string; emailedToken?: string };

/** Post a described job through the public intake, as the start form does. */
export async function postJob(request: APIRequestContext, input: { email: string; task?: string; place?: string;
  override?: Record<string, unknown> }): Promise<Site> {
  const ip = nextIp();
  const task = input.task ?? "Pick up each sealed carton from the end of the conveyor and place it on the cart.";
  const data = { ...describedBody({ email: input.email, task, place: input.place }), ...(input.override ?? {}) };
  const response = await request.post(`${ORIGIN}/api/inbound-request`, { headers: { ...await csrf(request), "X-Forwarded-For": ip,
    "Content-Type": "application/json" }, data });
  const text = await response.text();
  expect(response.status(), text).toBeLessThan(300);
  const body = JSON.parse(text);
  return { email: input.email, place: input.place ?? "Austin, TX", task, ip, requestId: String(body.requestId), token: tokenOf(body.captureUrl)! };
}

/** Open the link in the job's `task_received` email (its owner token marked as emailed): the poster is proven. */
export async function proveFromEmail(request: APIRequestContext, site: Site) {
  await expect.poll(async () => (await outbox(request, site.requestId)).some(row => row.kind === "task_received"), { timeout: 30_000 }).toBe(true);
  const received = (await outbox(request, site.requestId)).find(row => row.kind === "task_received")!;
  const emailed = tokenOf(/https?:\/\/\S+\/capture-upload\/\S+/.exec(received.body)?.[0]);
  expect(emailed).toBeTruthy();
  expect(payloadOf(emailed!).via).toBe("email");
  expect((await request.get(`${ORIGIN}/api/site-task-brief/${emailed}/status`)).status()).toBe(200);
  await expect.poll(async () => (await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.poster_email_proof ?? null,
    { timeout: 20_000 }).not.toBeNull();
  site.emailedToken = emailed!;
  return emailed!;
}

export async function companyCall(request: APIRequestContext, company: Approved, method: "GET" | "POST", pathname: string, body?: unknown) {
  const headers = { Authorization: `Bearer ${company.idToken}`, "X-Forwarded-For": company.ip };
  const response = method === "GET" ? await request.get(`${ORIGIN}${pathname}`, { headers })
    : await request.post(`${ORIGIN}${pathname}`, { headers: { ...headers, ...await csrf(request) }, data: (body ?? {}) as never });
  return { status: response.status(), body: await response.json().catch(() => null) as any };
}

/** A company's answer on a job, by API (the form's own body). */
export async function answer(request: APIRequestContext, company: Approved, jobId: string, state: "interested" | "declined" | "needs_something",
  inputs: string, details?: Record<string, unknown>) {
  return companyCall(request, company, "POST", `/api/site-worlds/tasks/${encodeURIComponent(jobId)}/interest`,
    { state, inputs, statementVersion: COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS[0], ...(details ? { details } : {}) });
}

/** The site presses Accept beside one company, with the sentence its page shows (retried with the one the server names). */
export async function introduce(request: APIRequestContext, token: string, alias: string, statementVersion = "introduction-request-2026-11-24"):
  Promise<{ status: number; body: any }> {
  const pressed = await request.post(`${ORIGIN}/api/site-task-brief/${token}/introductions`, { headers: await csrf(request),
    data: { alias, statementVersion } });
  const body = await pressed.json().catch(() => ({}));
  if (pressed.status() === 409 && body.code === "introduction_statement_changed" && body.statementVersion && body.statementVersion !== statementVersion)
    return introduce(request, token, alias, body.statementVersion);
  return { status: pressed.status(), body };
}

/** The site's job status read, as its page reads it. */
export async function siteStatus(request: APIRequestContext, token: string) {
  const response = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`);
  return { status: response.status(), body: await response.json().catch(() => null) as any };
}

/** Every object under `value` that has the given key. */
export function findAll(value: unknown, key: string, out: any[] = []): any[] {
  if (Array.isArray(value)) value.forEach(item => findAll(item, key, out));
  else if (value && typeof value === "object") {
    if (key in (value as object)) out.push(value);
    Object.values(value as object).forEach(item => findAll(item, key, out));
  }
  return out;
}

/** The site's "Ask to meet" press on one company's offer, found on its page by the company's name. */
export async function requestOffer(request: APIRequestContext, token: string, companyName: string) {
  const status = await siteStatus(request, token);
  const offer = findAll(status.body, "offerRef").find(item => JSON.stringify(item).includes(companyName));
  expect(offer, `an offer of ${companyName} on the site's page`).toBeTruthy();
  // The card's own revision (finding E-6): an applicant row that links to the offer carries the reference, not the terms.
  const card = (status.body?.companyStatus?.pilotOffers?.offers ?? []).find((item: { offerRef?: string }) => item.offerRef === offer.offerRef);
  const press = async (statementVersion: string): Promise<{ status: number; body: any }> => {
    const pressed = await request.post(`${ORIGIN}/api/site-task-brief/${token}/pilot-requests`, { headers: await csrf(request),
      // With the revision of the terms the page shows (finding E-6).
      data: { offerRef: offer.offerRef, statementVersion, ...(card?.revision ? { offerRevision: card.revision } : {}) } });
    const body = await pressed.json().catch(() => ({}));
    if (pressed.status() === 409 && body.statementVersion && body.statementVersion !== statementVersion) return press(body.statementVersion);
    return { status: pressed.status(), body };
  };
  return press("introduction-request-2026-11-24");
}

export async function withdraw(request: APIRequestContext, token: string) {
  const out = await request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(token)}/withdrawal`,
    { headers: await csrf(request), data: { confirm: "withdraw_recording_permission" } });
  return { status: out.status(), body: await out.json().catch(() => null) };
}

/* ------------------------------------------------------------------ the whole outbox */

export type Row = { id: string; kind: string; status: string; subject: string; body: string; to: string; idempotencyKey: string;
  requestId: string; replyTo: string | null; lastError: string | null; attempts: number };

/** Every outbox row, read straight from the Firestore emulator (Reply-To and lastError included). */
export async function outboxAll(request: APIRequestContext): Promise<Row[]> {
  const rows: Row[] = [];
  let pageToken = "";
  for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
    const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      { headers: { Authorization: "Bearer owner" } });
    expect(response.ok(), await response.text()).toBe(true);
    const body = await response.json() as { documents?: Array<{ name: string; fields: Record<string, any> }>; nextPageToken?: string };
    for (const doc of body.documents ?? []) {
      const field = (name: string) => doc.fields[name]?.stringValue ?? (doc.fields[name]?.nullValue !== undefined ? null : "");
      rows.push({ id: decodeURIComponent(doc.name.split("/").pop()!), kind: String(field("kind")), status: String(field("status")),
        subject: String(field("subject") ?? ""), body: String(field("body") ?? ""), to: String(field("to") ?? ""),
        idempotencyKey: String(field("idempotencyKey")), requestId: String(field("requestId")), replyTo: field("replyTo") as string | null,
        lastError: field("lastError") as string | null, attempts: Number(doc.fields.attempts?.integerValue ?? 0) });
    }
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return rows;
}

/** One real delivery pass at a time until a pass sends nothing; every payload handed to the (scripted) provider. */
export type Mail = SentMail & { seq?: number; idempotencyKey?: string | null; pass?: number };
export async function deliverAll(request: APIRequestContext, passes = 4): Promise<Mail[]> {
  const sent: Mail[] = [];
  for (let pass = 0; pass < passes; pass++) {
    const response = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
    expect(response.ok(), await response.text()).toBe(true);
    const body = await response.json() as { sent: Mail[] };
    sent.push(...(body.sent ?? []).map(mail => ({ ...mail, pass })));
  }
  return sent;
}

/** Payloads from passes that may have overlapped, each once (by the harness's sequence number). */
export const uniqueMail = (mails: Mail[]) => [...new Map(mails.map((mail, index) => [mail.seq ?? `i${index}`, mail])).values()];

export async function harnessPost(request: APIRequestContext, route: string) {
  const response = await request.post(`${ORIGIN}/api/reliability/${route}`);
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

/* ------------------------------------------------------------------ the checks */

export type Issue = { id: string; kind: string; check: string; detail: string };
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;
const URLS = /https?:\/\/[^\s<>"]+/g;

/**
 * The checks every row is read against (a sent or cancelled row has given up its words, so read before delivery):
 * - no "pilot", no price, no phone number;
 * - every link to Blueprint on the app's own origin (a company's own website, given in an introduction, aside);
 * - to a company before an introduction: none of the site's secrets (its email, its street, its sentence);
 * - to a site, where the product names no company: none of a company's secrets (name, email, website).
 */
export function audit(rows: Row[], context: { siteSecrets: Record<string, string[]>; companySecrets: string[];
  /** Company names a proven site's answer emails may carry (owner, 2026-12-02: the company agreed the site sees its name). */
  companyNamesForProvenSite?: string[];
  companyEmails: string[]; allowedHosts?: string[] }): Issue[] {
  const issues: Issue[] = [];
  const origin = new URL(ORIGIN).origin;
  const companyEmails = new Set(context.companyEmails.map(email => email.toLowerCase()));
  for (const row of rows) {
    if (!row.body && !row.subject) continue;
    const words = `${row.subject}\n${row.body}`;
    const add = (check: string, detail: string) => issues.push({ id: row.id, kind: row.kind, check, detail });
    if (/\bpilots?\b/i.test(words)) add("no_pilot", words.match(/.{0,40}\bpilots?\b.{0,40}/i)?.[0] ?? "");
    if (PRICE_PATTERN.test(words)) add("no_price", words.match(PRICE_PATTERN)?.[0] ?? "");
    if (PHONE.test(words)) add("no_phone", words.match(PHONE)?.[0] ?? "");
    for (const url of linksOf(words)) {
      const host = new URL(url).origin;
      if (host === origin) continue;
      if ((context.allowedHosts ?? []).some(allowed => url.startsWith(allowed)) && row.kind === "introduction_made_site") continue;
      add("own_origin", url);
    }
    const toCompany = companyEmails.has(row.to.toLowerCase());
    if (toCompany && row.kind !== "introduction_made_company") {
      for (const [requestId, secrets] of Object.entries(context.siteSecrets))
        for (const secret of secrets) if (secret && words.toLowerCase().includes(secret.toLowerCase()))
          add("site_secret_to_company", `${requestId}: ${secret}`);
    }
    // Stress test 3 (2026-12-01): the site emails that came since, which name no company either, but for the answers a
    // proven site is emailed (above).
    if (!toCompany && ["site_video_asked", "site_offers_fit", "company_answered", "site_reply_reminder", "task_received",
      // `job_link_reminder` was retired by the owner on 2026-12-02; kept here so a row queued before is still read.
      "site_application_reminder", "pilot_request_ended_site", "job_link_reminder", "your_jobs", "fresh_link"].includes(row.kind)) {
      // Since 2026-12-02 (owner) a proven site's emails about a company's answer, and the reminder that one waits, name the
      // company: the name it agreed the site sees. Never its email or website, and no other site email names one.
      const named = ["company_answered", "site_application_reminder"].includes(row.kind) ? new Set(context.companyNamesForProvenSite ?? []) : new Set<string>();
      for (const secret of context.companySecrets) if (secret && !named.has(secret) && words.toLowerCase().includes(secret.toLowerCase()))
        add("company_secret_to_site", secret);
    }
  }
  return issues;
}

/** The URLs in a body, in order. */
export const linksOf = (body: string) => (body.match(URLS) ?? []).map(url => url.replace(/[.,;:)]+$/, ""));
/** The same path and query on the harness's origin (links are already on it; this keeps a page visit local). */
export const local = (url: string) => { const parsed = new URL(url); return `${ORIGIN}${parsed.pathname}${parsed.search}`; };

export function save(name: string, data: unknown) {
  fs.writeFileSync(path.join(EVIDENCE, name.includes("/") ? name : path.join("runs", name)), JSON.stringify(data, null, 2));
}
export function dumpRows(name: string, rows: Row[]) {
  fs.writeFileSync(path.join(EVIDENCE, "outbox", `${name}.json`), JSON.stringify({ case: name, at: new Date().toISOString(), rows }, null, 2));
}
