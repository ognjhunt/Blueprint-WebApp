/**
 * Lane I (abuse and access), job links: one job's link never opens another job, on every `/:token` route, read and write;
 * a filming link never does an owner's act; a link to a deleted job reaches nothing and recreates nothing. API-level.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import { ORIGIN, csrf, firestoreDoc, outbox, FIRESTORE_EMULATOR, PROJECT } from "../helpers/journey";
import { changedFields, dumpOutbox, forgedTokensFor, mintJobToken, postJob, proveFromEmail, record, settledJob, stableJob } from "./qa-i-lib";

const stamp = String(Date.now());
const HEX64 = "a".repeat(64);
const OFFER = `p-${"b".repeat(32)}`;
type Route = { method: "GET" | "POST" | "PUT" | "DELETE"; path: (t: string) => string; data?: unknown; owner?: boolean };

/** Every route a job link opens (site-task-brief, self-capture-uploads, job-facts), with a body each would accept. */
const ROUTES: Record<string, Route> = {
  "GET brief": { method: "GET", path: t => `/api/site-task-brief/${t}` },
  "GET status": { method: "GET", path: t => `/api/site-task-brief/${t}/status` },
  "GET clarification": { method: "GET", path: t => `/api/site-task-brief/${t}/clarification`, owner: true },
  "GET follow-up": { method: "GET", path: t => `/api/site-task-brief/${t}/follow-up`, owner: true },
  "GET film-link": { method: "GET", path: t => `/api/site-task-brief/${t}/film-link`, owner: true },
  "GET items": { method: "GET", path: t => `/api/site-task-brief/${t}/items` },
  "GET measurements": { method: "GET", path: t => `/api/site-task-brief/${t}/measurements` },
  "GET offer-marks": { method: "GET", path: t => `/api/site-task-brief/${t}/offer-marks/${OFFER}`, owner: true },
  "GET offer-profiles": { method: "GET", path: t => `/api/site-task-brief/${t}/offer-profiles/${OFFER}`, owner: true },
  "POST run-closure": { method: "POST", path: t => `/api/site-task-brief/${t}/run-closure`, data: { decision: "conservative_abstention", confirmed: true }, owner: true },
  "POST clarification": { method: "POST", path: t => `/api/site-task-brief/${t}/clarification`, data: { revision: HEX64, explanation: "About ten a minute." }, owner: true },
  "POST task-target-choice": { method: "POST", path: t => `/api/site-task-brief/${t}/task-target-choice`, data: { questionDigest: `sha256:${HEX64}`, choice: { kind: "none_of_these" } }, owner: true },
  "POST success-thresholds": { method: "POST", path: t => `/api/site-task-brief/${t}/success-thresholds`, data: { decision: "confirm" }, owner: true },
  "POST clarifications": { method: "POST", path: t => `/api/site-task-brief/${t}/clarifications`, data: { alias: "A", questionId: HEX64, answer: "About ten a minute." }, owner: true },
  "POST introductions": { method: "POST", path: t => `/api/site-task-brief/${t}/introductions`, data: { alias: "A", statementVersion: "introduction-request-2026-11-24" }, owner: true },
  "POST pilot-requests": { method: "POST", path: t => `/api/site-task-brief/${t}/pilot-requests`, data: { offerRef: OFFER, statementVersion: "introduction-request-2026-11-24" }, owner: true },
  "POST introductions/progress": { method: "POST", path: t => `/api/site-task-brief/${t}/introductions/progress`, data: { alias: "A", step: "visit", done: true }, owner: true },
  "POST follow-up": { method: "POST", path: t => `/api/site-task-brief/${t}/follow-up`, data: { questionId: "success_target", answer: "Every carton on the cart." }, owner: true },
  "POST film-link/send": { method: "POST", path: t => `/api/site-task-brief/${t}/film-link/send`, data: { channel: "email", to: `filmer-i-${stamp}@example.test` }, owner: true },
  "POST your-jobs": { method: "POST", path: t => `/api/site-task-brief/${t}/your-jobs`, owner: true },
  // Added 2026-12-01 (stress test 3): the routes that came with the 6-digit code and "Send it again" / "Wrong address?".
  "POST link-email": { method: "POST", path: t => `/api/site-task-brief/${t}/link-email`, data: {}, owner: true },
  "POST email-code": { method: "POST", path: t => `/api/site-task-brief/${t}/email-code`, data: { code: "000000" }, owner: true },
  "POST contact-email": { method: "POST", path: t => `/api/site-task-brief/${t}/contact-email`, data: { email: `attacker-i-${stamp}@example.test` }, owner: true },
  "POST description-consent": { method: "POST", path: t => `/api/site-task-brief/${t}/description-consent`, data: { statementVersion: "2026-11-29.v7" }, owner: true },
  "POST summary-line/remove": { method: "POST", path: t => `/api/site-task-brief/${t}/summary-line/remove`, data: { key: HEX64 }, owner: true },
  "POST task-statement": { method: "POST", path: t => `/api/site-task-brief/${t}/task-statement`, data: { summary: "Hijacked: move everything to the street." }, owner: true },
  "POST confirm": { method: "POST", path: t => `/api/site-task-brief/${t}/confirm`, data: { confirmedBy: "Attacker", summary: "Hijacked: move everything to the street." }, owner: true },
  "POST items": { method: "POST", path: t => `/api/site-task-brief/${t}/items`, data: { label: "Hijacked item" }, owner: true },
  "DELETE items": { method: "DELETE", path: t => `/api/site-task-brief/${t}/items/item-1`, owner: true },
  "PUT measurements": { method: "PUT", path: t => `/api/site-task-brief/${t}/measurements`, data: { revision: null, readings: [] } },
  "GET upload status": { method: "GET", path: t => `/api/self-capture/uploads/${t}/status` },
  "GET upload": { method: "GET", path: t => `/api/self-capture/uploads/${t}` },
  "GET withdrawal": { method: "GET", path: t => `/api/self-capture/uploads/${t}/withdrawal`, owner: true },
  "GET parts": { method: "GET", path: t => `/api/self-capture/uploads/${t}/parts` },
  "POST recording-consent": { method: "POST", path: t => `/api/self-capture/uploads/${t}/recording-consent`, data: { granted: true, statementVersion: "2026-11-29.v6" }, owner: true },
  "POST withdrawal": { method: "POST", path: t => `/api/self-capture/uploads/${t}/withdrawal`, data: { confirm: "withdraw_recording_permission" }, owner: true },
  "POST processing-retry": { method: "POST", path: t => `/api/self-capture/uploads/${t}/processing-retry` },
  "POST self-capture": { method: "POST", path: t => `/api/self-capture/uploads/${t}/self-capture`, owner: true },
  "POST supplement": { method: "POST", path: t => `/api/self-capture/uploads/${t}/supplement`, data: {} },
  "POST job-facts": { method: "POST", path: t => `/api/job-facts/${t}`, data: { key: "job_approved", code: "approved" }, owner: true },
  "GET your-jobs list": { method: "GET", path: t => `/api/your-jobs/${t}` },
  "POST your-jobs open": { method: "POST", path: t => `/api/your-jobs/${t}/open`, data: { jobId: "x" } },
};

async function call(request: APIRequestContext, route: Route, token: string) {
  const response = await request.fetch(`${ORIGIN}${route.path(encodeURIComponent(token))}`, { method: route.method,
    headers: { ...await csrf(request), "Content-Type": "application/json" }, ...(route.data !== undefined ? { data: route.data as never } : {}) });
  return { status: response.status(), text: (await response.text()).slice(0, 4000) };
}

const emulatorDelete = (request: APIRequestContext, docPath: string) =>
  request.delete(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`, { headers: { Authorization: "Bearer owner" } });


test("I-xjob: job A's link, altered every way, never reads or changes job B", async ({ request }) => {
  test.setTimeout(420_000);
  const sentenceB = `Pick up each blue tote ${stamp.slice(-4)} from the rack and place it on the cart.`;
  const a = await postJob(request, { email: `site-i-30-${stamp}@example.test`, task: "Pick up each carton from the conveyor and place it on the cart." });
  const b = await postJob(request, { email: `site-i-31-${stamp}@example.test`, task: sentenceB });
  expect([a.status, b.status]).toEqual([201, 201]);
  await proveFromEmail(request, b.requestId);
  // A job is listed as it is posted (owner, 2026-12-02), and sent on to the approved companies in the background once its
  // words are screened, whatever this test presses: let that send land first, then let the record settle.
  for (let round = 0; round < 60 && !(await stableJob(request, b.requestId))?.company_auto_send; round++)
    await new Promise(resolve => setTimeout(resolve, 500));
  const bBefore = await settledJob(request, b.requestId);
  const bKeysBefore = new Set((await outbox(request, b.requestId)).map(row => row.idempotencyKey));
  const forged = forgedTokensFor(a.token!, b.requestId, b.token!);
  const rows: Array<Record<string, unknown>> = [];
  const leaks: string[] = [];
  for (const [variant, token] of Object.entries(forged)) {
    for (const [name, route] of Object.entries(ROUTES)) {
      const result = await call(request, route, token);
      const leaked = result.text.includes(sentenceB.slice(0, 30)) || result.text.includes(b.requestId);
      rows.push({ variant, route: name, status: result.status, leaked, body: result.status < 300 ? result.text.slice(0, 300) : undefined });
      if (leaked || (result.status < 300 && !["POST fresh-link", "POST your-jobs"].includes(name)
        && !(variant.startsWith("B's id in the path") && false))) leaks.push(`${variant} :: ${name} -> ${result.status}${leaked ? " (B's data in the answer)" : ""}`);
    }
  }
  // fresh-link takes any genuine link, expired or not, and mails the job's own address: a forged one gets the same answer.
  for (const [variant, token] of Object.entries(forged)) {
    const result = await call(request, { method: "POST", path: t => `/api/site-task-brief/${t}/fresh-link` }, token);
    rows.push({ variant, route: "POST fresh-link", status: result.status, leaked: result.text.includes(b.requestId) });
  }
  const bAfter = await stableJob(request, b.requestId);
  const bOutboxAfter = await outbox(request, b.requestId);
  record("I-xjob", { a: a.requestId, b: b.requestId, variants: Object.keys(forged), routes: Object.keys(ROUTES).length, rows,
    leaks, bChanged: changedFields(bBefore, bAfter), bOutboxNew: bOutboxAfter.filter(row => !bKeysBefore.has(row.idempotencyKey)).map(row => row.kind) });
  await dumpOutbox(request, "I-xjob", [a.requestId, b.requestId]);
  expect.soft(leaks, "no altered link opened job B").toEqual([]);
  expect.soft(changedFields(bBefore, bAfter), "job B unchanged").toEqual([]);
  expect.soft(bOutboxAfter.filter(row => !bKeysBefore.has(row.idempotencyKey)).map(row => row.kind), "nothing queued for job B").toEqual([]);
});

test("I-film: a filming link does none of the owner's acts and reads none of the owner's answers", async ({ request }) => {
  test.setTimeout(300_000);
  const job = await postJob(request, { email: `site-i-32-${stamp}@example.test`, task: "Pick up each sack from the pallet and place it on the shelf." });
  const owner = await proveFromEmail(request, job.requestId);
  const filmUrl = (await (await request.get(`${ORIGIN}/api/site-task-brief/${owner}/film-link`)).json()).filmUrl as string;
  const film = filmUrl.split("/capture-upload/")[1];
  const before = await settledJob(request, job.requestId);
  const keysBefore = new Set((await outbox(request, job.requestId)).map(row => row.idempotencyKey));
  const rows: Array<Record<string, unknown>> = [];
  const wrong: string[] = [];
  for (const [name, route] of Object.entries(ROUTES)) {
    if (!route.owner) continue;
    const result = await call(request, route, film);
    rows.push({ route: name, status: result.status, body: result.text.slice(0, 200) });
    const generic = name === "POST your-jobs" && result.status === 202;
    if (!generic && (result.status < 400 || result.status >= 500)) wrong.push(`${name} -> ${result.status}`);
  }
  // Reads: the status and the brief give the filming link nothing of the owner's (responses, first look, taps, claim).
  const status = await (await request.get(`${ORIGIN}/api/site-task-brief/${film}/status`)).json();
  const brief = await (await request.get(`${ORIGIN}/api/site-task-brief/${film}`)).json();
  const ownerOnly = { answer: status.answer, companyStatus: status.companyStatus, firstLookTable: status.firstLookTable, jobFacts: status.jobFacts,
    jobReading: status.jobReading, jobBrief: status.jobBrief, outlook: status.outlook, claimUrl: status.claimUrl, robotFit: status.robotFit,
    textAlerts: status.textAlerts ?? null, briefAccount: brief.account ?? null, taskStatementNeeded: brief.taskStatementNeeded ?? null };
  const after = await stableJob(request, job.requestId);
  const queued = (await outbox(request, job.requestId)).filter(row => !keysBefore.has(row.idempotencyKey));
  record("I-film", { job: job.requestId, filmScope: JSON.parse(Buffer.from(film.split(".")[0], "base64url").toString()).scope, rows, wrong,
    ownerOnly, changed: changedFields(before, after), queued: queued.map(row => ({ kind: row.kind, to: row.to })) });
  await dumpOutbox(request, "I-film", [job.requestId]);
  expect.soft(wrong, "every owner act refused for a filming link").toEqual([]);
  for (const [field, value] of Object.entries(ownerOnly)) expect.soft(value ?? null, `${field} is the owner's only`).toBeNull();
  expect.soft(queued.map(row => row.kind), "a filming link queues no email").toEqual([]);
});

// Finding I-12, fixed (owner-approved, 2026-11-30): a genuine link to a deleted job wrote its follow-up answers and a
// summary-line record again, and two routes answered 503 rather than 404. Nothing of another job is reached.
test("I-deleted: a genuine link to a deleted job reaches nothing and recreates nothing", async ({ request }) => {
  test.setTimeout(300_000);
  const job = await postJob(request, { email: `site-i-33-${stamp}@example.test` });
  const owner = await proveFromEmail(request, job.requestId);
  // Blueprint deletes the job's records (retention): its link stays genuinely signed.
  for (const docPath of [`inboundRequests/${job.requestId}`, `siteTaskBriefs/${job.requestId}`, `siteTaskFollowups/${job.requestId}`])
    await emulatorDelete(request, docPath);
  const never = mintJobToken(`capture-never-${stamp}`);
  const rows: Array<Record<string, unknown>> = [];
  for (const [label, token] of Object.entries({ deleted: owner, neverExisted: never })) {
    for (const [name, route] of Object.entries(ROUTES)) {
      const result = await call(request, route, token);
      rows.push({ link: label, route: name, status: result.status, body: result.text.slice(0, 160) });
    }
  }
  const recreated: Record<string, unknown> = {};
  for (const id of [job.requestId, `capture-never-${stamp}`]) {
    for (const collection of ["inboundRequests", "siteTaskBriefs", "siteTaskFollowups", "siteTaskItemInventories", "siteTaskMeasurements"])
      recreated[`${collection}/${id}`] = Boolean(await firestoreDoc(request, `${collection}/${id}`));
    recreated[`inboundRequests/${id}/jobSummaryLines/${HEX64}`] = Boolean(await firestoreDoc(request, `inboundRequests/${id}/jobSummaryLines/${HEX64}`));
  }
  const fiveHundreds = rows.filter(row => Number(row.status) >= 500).map(row => `${row.link} ${row.route} -> ${row.status}`);
  const okWrites = rows.filter(row => Number(row.status) < 300 && /^(POST|PUT|DELETE)/.test(String(row.route))).map(row => `${row.link} ${row.route} -> ${row.status}`);
  record("I-deleted", { job: job.requestId, rows, recreated, fiveHundreds, okWrites });
  await dumpOutbox(request, "I-deleted", [job.requestId, `capture-never-${stamp}`]);
  expect.soft(Object.entries(recreated).filter(([, made]) => made).map(([key]) => key), "nothing of a deleted job is written again").toEqual([]);
  expect.soft(fiveHundreds, "no 5xx").toEqual([]);
  for (const row of rows.filter(row => ["GET clarification", "POST film-link/send"].includes(String(row.route))))
    expect.soft(row.status, `${row.link} ${row.route}: the job is not there`).toBe(404);
});
