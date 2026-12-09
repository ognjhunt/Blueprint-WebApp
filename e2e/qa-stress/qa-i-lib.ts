/**
 * Lane I of the stress test of 2026-11-29 ("abuse and access"): helpers for API-level probes of the describe-first
 * workflow's links, accounts and requests. A site posts with the start form's own request body (`SiteCaptureStart`),
 * from its own client address (10.9.x.y); links are taken apart and forged with the harness's own fixture secret
 * (`scripts/qa/reliability-local-app.mjs`, never a production one), as an attacker who holds one job's link would.
 *
 * Synthetic data only: sites `site-i-<n>@example.test`, companies at `<word>-robotics.example.test`.
 */
import { expect, type APIRequestContext } from "@playwright/test";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, csrf, firestoreDoc, jobRecord, outbox } from "../helpers/journey";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { TASK_CONFIRMATION_VERSION } from "../../client/src/lib/taskConfirmationStatement";

/** Lane I's evidence folder; another lane re-running these drivers points QA_EVIDENCE_DIR at its own. */
export const EVIDENCE = process.env.QA_EVIDENCE_DIR || path.join(process.cwd(), "test-results", "qa-i");
fs.mkdirSync(path.join(EVIDENCE, "outbox"), { recursive: true });
fs.mkdirSync(path.join(EVIDENCE, "probes"), { recursive: true });

/** The harness's fixture secret (scripts/qa/reliability-local-app.mjs): BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET. */
export const HARNESS_SECRET = "owned-local-reliability-fixture-secret-never-production";

let ipCounter = 0;
/** A fresh client address per simulated site, in lane I's block. */
export const nextIp = () => { ipCounter += 1; return `10.9.${Math.floor(ipCounter / 200) + 1}.${(ipCounter % 200) + 10}`; };

export type Posted = { status: number; body: Record<string, any>; requestId: string; token: string | null; email: string; ip: string };

/** The start form's request body for a described job in the United States (`SiteCaptureStart.tsx`). */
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

export const tokenOf = (captureUrl: unknown) => typeof captureUrl === "string" ? captureUrl.split("/capture-upload/")[1]?.split(/[?#]/)[0] ?? null : null;

/** Post a job through the public intake, as the start form does (CSRF pair, its own client address). */
export async function postJob(request: APIRequestContext, input: { email: string; task?: string; place?: string; ip?: string;
  requestId?: string; override?: Record<string, unknown>; raw?: unknown; timeoutMs?: number }): Promise<Posted & { ms: number; timedOut?: boolean }> {
  const ip = input.ip ?? nextIp();
  const headers = { ...await csrf(request), "X-Forwarded-For": ip, "Content-Type": "application/json" };
  const data = input.raw ?? { ...describedBody({ email: input.email, task: input.task ?? "Pick up each sealed carton from the end of the conveyor and place it on the cart.",
    place: input.place, requestId: input.requestId }), ...(input.override ?? {}) };
  const started = Date.now();
  let response;
  try {
    response = await request.post(`${ORIGIN}/api/inbound-request`, { headers, data: data as never, timeout: input.timeoutMs ?? 60_000 });
  } catch (error) {
    return { status: 0, body: { error: String(error).slice(0, 300) }, requestId: String((data as any)?.requestId ?? ""), token: null,
      email: input.email, ip, ms: Date.now() - started, timedOut: true };
  }
  const ms = Date.now() - started;
  const text = await response.text();
  let body: Record<string, any> = {};
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
  return { status: response.status(), body, requestId: String(body.requestId ?? (data as any)?.requestId ?? ""), token: tokenOf(body.captureUrl),
    email: input.email, ip, ms };
}

/* ------------------------------------------------------------------ links */

const b64 = (value: string) => Buffer.from(value, "utf8").toString("base64url");
const sign = (serialized: string) => crypto.createHmac("sha256", HARNESS_SECRET).update(serialized).digest("base64url");
export const payloadOf = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Record<string, any>;

/** A job link signed with the harness secret (stands for a genuine link Blueprint minted). */
export function mintJobToken(requestId: string, extra: Record<string, unknown> = {}) {
  const serialized = JSON.stringify({ kind: "capture_upload", requestId, captureId: `walkthrough-${requestId}`, sceneId: `site-${requestId}`,
    scope: "owner", exp: Math.floor(Date.now() / 1000) + 3600, ...extra });
  return `${b64(serialized)}.${sign(serialized)}`;
}

/** The ways an attacker holding job A's link (and knowing job B's id) can try to reach job B. */
export function forgedTokensFor(aToken: string, bRequestId: string, bToken: string) {
  const [aPayload, aSig] = aToken.split(".");
  const [bPayload, bSig] = bToken.split(".");
  const a = payloadOf(aToken);
  const swapped = JSON.stringify({ ...a, requestId: bRequestId, captureId: `walkthrough-${bRequestId}`, sceneId: `site-${bRequestId}` });
  const swappedIdOnly = JSON.stringify({ ...a, requestId: bRequestId });
  const film = JSON.stringify({ ...payloadOf(bToken), scope: "film" });
  const longer = JSON.stringify({ ...payloadOf(bToken), exp: payloadOf(bToken).exp + 86_400 * 365 });
  return {
    "A's payload with B's id, A's signature": `${b64(swapped)}.${aSig}`,
    "A's payload with only requestId swapped, A's signature": `${b64(swappedIdOnly)}.${aSig}`,
    "B's payload, A's signature (spliced)": `${bPayload}.${aSig}`,
    "A's payload, B's signature (spliced)": `${aPayload}.${bSig}`,
    "B's payload re-encoded with padding, A's signature": `${bPayload}==.${aSig}`,
    "B's payload, no signature": `${bPayload}.`,
    "B's payload, signature truncated": `${bPayload}.${bSig.slice(0, -2)}`,
    "B as film scope, B's signature unchanged": `${b64(film)}.${bSig}`,
    "B with exp a year later, B's signature unchanged": `${b64(longer)}.${bSig}`,
    "B's id in the path instead of a token": bRequestId,
    "kind request_review for B, validly signed": (() => { const s = JSON.stringify({ ...payloadOf(bToken), kind: "request_review" }); return `${b64(s)}.${sign(s)}`; })(),
  };
}

/* ------------------------------------------------------------------ "Your jobs" list links */

/** The poster key the server derives for an email (`sitePoster.posterEmailKey`), with the harness secret. */
export function posterKeyOf(email: string) {
  return `e1-${crypto.createHmac("sha256", HARNESS_SECRET).update(`blueprint-poster-email.v1\n${email.trim().toLowerCase()}`).digest("hex")}`;
}

/** A sealed list link (`posterJobsToken.createPosterJobsToken`), with any issue time and life, as the server would seal it. */
export function mintPosterJobsToken(posterKey: string, iatSeconds: number, lifeSeconds = 60 * 60 * 24 * 30, kind = "poster_jobs") {
  const key = crypto.createHash("sha256").update(`blueprint-poster-jobs-token.v1\n${HARNESS_SECRET}`).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const sealed = Buffer.concat([cipher.update(JSON.stringify({ k: kind, p: posterKey, iat: iatSeconds, exp: iatSeconds + lifeSeconds }), "utf8"), cipher.final()]);
  return `yj1.${Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url")}`;
}

/* ------------------------------------------------------------------ evidence */

/** Every outbox row of these jobs, for lane G. */
export async function dumpOutbox(request: APIRequestContext, caseName: string, requestIds: string[]) {
  const rows: Record<string, unknown> = {};
  for (const id of [...new Set(requestIds.filter(Boolean))]) rows[id] = await outbox(request, id).catch(error => ({ error: String(error) }));
  fs.writeFileSync(path.join(EVIDENCE, "outbox", `${caseName}.json`), JSON.stringify({ case: caseName, at: new Date().toISOString(), jobs: rows }, null, 2));
  return rows as Record<string, Awaited<ReturnType<typeof outbox>>>;
}

/** A probe's raw observations, one file per case. */
export function record(caseName: string, data: unknown) {
  fs.writeFileSync(path.join(EVIDENCE, "probes", `${caseName}.json`), JSON.stringify(data, null, 2));
}

/** The job's record with the fields that change on every read taken out, to compare before and after a probe. */
export async function stableJob(request: APIRequestContext, requestId: string) {
  const doc = await firestoreDoc(request, `inboundRequests/${requestId}`);
  if (!doc) return null;
  const { updatedAt, updated_at, lastStatusReadAtIso, ...rest } = doc as Record<string, unknown>;
  void updatedAt; void updated_at; void lastStatusReadAtIso;
  return rest;
}

/** Wait until the job's record and outbox stop changing (the background work a press starts has landed). */
export async function settledJob(request: APIRequestContext, requestId: string) {
  let last = "";
  for (let round = 0; round < 20; round++) {
    const now = JSON.stringify([await stableJob(request, requestId), (await outbox(request, requestId)).length]);
    if (now === last) return JSON.parse(now)[0] as Record<string, unknown> | null;
    last = now;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  return JSON.parse(last)[0] as Record<string, unknown> | null;
}

/** The top-level fields that differ between two reads of a record. */
export const changedFields = (before: Record<string, unknown> | null, after: Record<string, unknown> | null) =>
  [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    .filter(key => JSON.stringify((before ?? {})[key]) !== JSON.stringify((after ?? {})[key])).sort();

/** Open the job link in the job's `task_received` email: proves the poster (`sitePoster.recordPosterEmailProof`). */
export async function proveFromEmail(request: APIRequestContext, requestId: string) {
  const rows = await outbox(request, requestId);
  const received = rows.find(row => row.kind === "task_received");
  expect(received, `task_received for ${requestId}: ${JSON.stringify(rows.map(row => row.kind))}`).toBeTruthy();
  const emailed = tokenOf(/https?:\/\/\S+\/capture-upload\/\S+/.exec(received!.body)?.[0]);
  expect(emailed).toBeTruthy();
  expect(payloadOf(emailed!).via).toBe("email");
  const status = await request.get(`${ORIGIN}/api/site-task-brief/${emailed}/status`);
  expect(status.status()).toBe(200);
  await expect.poll(async () => (await firestoreDoc(request, `inboundRequests/${requestId}`))?.poster_email_proof ?? null, { timeout: 20_000 })
    .not.toBeNull();
  return emailed!;
}

export { jobRecord };

/* ------------------------------------------------------------------ companies */

import { applyAndApprove, signIn, companyIdOf, type Company } from "../helpers/journey";
import { COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS } from "../../client/src/lib/companyResponses";

/** A made-up deployment company at its own made-up domain, from lane I's address block. */
export function companyI(word: string, stamp: string, index: number): Company {
  const letters = stamp.slice(-6).replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
  return { email: `ops-${letters}@${word}-robotics.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${letters}`,
    website: `https://${word}-robotics.example.test`, contact: `Riley ${word[0].toUpperCase()}${word.slice(1)}son`,
    password: "lane-i-company-pass", ip: `10.9.${200 + index}.${(Number(stamp.slice(-2)) % 200) + 1}` };
}

/** Apply, approve, make the account and accept the current Terms by API; the company's ID token and id. */
export async function approvedCompany(request: APIRequestContext, company: Company, approve = true) {
  await applyAndApprove(request, company, approve);
  const idToken = await signIn(request, company.email, company.password);
  if (approve) {
    const accepted = await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, { headers: { ...await csrf(request),
      Authorization: `Bearer ${idToken}`, "X-Forwarded-For": company.ip }, data: { acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
    expect(accepted.status(), await accepted.text()).toBe(200);
  }
  return { ...company, idToken, companyId: companyIdOf(company.email) };
}

/** The company presses Apply on a job, by API. */
export async function applyTo(request: APIRequestContext, company: { idToken: string; ip: string }, jobId: string) {
  const answered = await request.post(`${ORIGIN}/api/site-worlds/tasks/${encodeURIComponent(jobId)}/interest`, {
    headers: { ...await csrf(request), Authorization: `Bearer ${company.idToken}`, "X-Forwarded-For": company.ip },
    data: { state: "interested", inputs: "We move cartons like this every day.", statementVersion: COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS[0] } });
  return { status: answered.status(), body: await answered.json().catch(() => ({})) };
}

/** The site presses Accept beside one company (by its letter on the job), with the sentence the page shows. */
export async function introduce(request: APIRequestContext, token: string, alias: string, statementVersion = "introduction-request-2026-11-24") {
  const pressed = await request.post(`${ORIGIN}/api/site-task-brief/${token}/introductions`, { headers: await csrf(request),
    data: { alias, statementVersion } });
  const body = await pressed.json().catch(() => ({}));
  if (pressed.status() === 409 && body.code === "introduction_statement_changed" && body.statementVersion && body.statementVersion !== statementVersion)
    return introduce(request, token, alias, body.statementVersion);
  return { status: pressed.status(), body };
}
