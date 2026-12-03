/**
 * Lane I (abuse and access), stress test 3 (2026-12-01): the surfaces that came after 2026-11-29 and that no lane I driver
 * reached yet.
 * - I-code: the 6-digit code in the job's link email (`posterEmailCode.ts`, owner 2026-11-30): bound to its job and its
 *   address, single use, five wrong tries per job an hour (then even the right code waits), a changed address makes the
 *   earlier codes fail, the browser that typed it may press and another browser holding the same posting link may not,
 *   "Wrong address? Change it" only from the posting page and only while unproven.
 * - I-signin-box: "Email me a link", the sign-in page's one box (`/api/robot-team-access/email-link`, owner-approved
 *   2026-11-30): the same answer for an approved company's address, an address with jobs and any other; each gets only
 *   its own email; the old `/api/your-jobs/by-email` is gone; the client limit holds.
 * API-level, on the journey harness. Synthetic data only: sites `site-i-<n>@example.test`, client addresses 10.9.x.y.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import { ORIGIN, csrf, firestoreDoc, jobRecord, outbox } from "../helpers/journey";
import { approvedCompany, companyI, dumpOutbox, nextIp, postJob, record, tokenOf } from "./qa-i-lib";
import { outboxAll } from "./qa-g-lib";
import { PROOF_CODE_TOO_MANY, PROOF_CODE_WRONG } from "../../client/src/lib/jobLinkEmail";
import { EMAIL_ME_A_LINK_ANSWER } from "../../client/src/lib/emailMeALink";

const stamp = String(Date.now());
const codeIn = (body: string) => { const found = /Your code: (\d{3}) (\d{3})\./.exec(body); return found ? `${found[1]}${found[2]}` : null; };

async function linkEmail(request: APIRequestContext, requestId: string, nth = 0) {
  let rows: Awaited<ReturnType<typeof outbox>> = [];
  await expect.poll(async () => (rows = (await outbox(request, requestId)).filter(row => /\/capture-upload\//.test(row.body))).length,
    { timeout: 20_000 }).toBeGreaterThan(nth);
  const row = rows[nth];
  return { row, code: codeIn(row.body), emailed: tokenOf(/https?:\/\/\S+\/capture-upload\/\S+/.exec(row.body)?.[0]) };
}
async function typeCode(request: APIRequestContext, token: string, code: string) {
  const response = await request.post(`${ORIGIN}/api/site-task-brief/${token}/email-code`, { headers: await csrf(request), data: { code } });
  return { status: response.status(), body: await response.json().catch(() => null) };
}
async function pressAccept(request: APIRequestContext, token: string) {
  const response = await request.post(`${ORIGIN}/api/site-task-brief/${token}/introductions`, { headers: await csrf(request),
    data: { alias: "Z", statementVersion: "introduction-request-2026-11-24" } });
  return { status: response.status(), code: (await response.json().catch(() => ({}))).code ?? null };
}
const proven = async (request: APIRequestContext, requestId: string) => Boolean((await firestoreDoc(request, `inboundRequests/${requestId}`))?.poster_email_proof);

test("I-code: the 6-digit code is bound to its job and address, used once, and tried at most five times an hour", async ({ request, playwright }) => {
  test.setTimeout(300_000);
  const email = `site-i-40-${stamp}@example.test`;
  const a = await postJob(request, { email, task: "Pick up each carton from the conveyor and place it on the cart." });
  const b = await postJob(request, { email, task: "Pick up each tote from the rack and place it on the shelf." });
  expect([a.status, b.status]).toEqual([201, 201]);
  const [mailA, mailB] = [await linkEmail(request, a.requestId), await linkEmail(request, b.requestId)];
  expect(mailA.code && mailB.code, "each first email carries a code").toBeTruthy();
  expect(mailA.row.body.split("\n")[0], "the job link email opens with its code").toMatch(/^Your code: \d{3} \d{3}\./);

  // A's code typed on B's page (same address): wrong. B's code typed on A's page: wrong.
  const crossed = { aCodeOnB: await typeCode(request, b.token!, mailA.code!), bCodeOnA: await typeCode(request, a.token!, mailB.code!) };
  // An emailed link cannot change the address; the film scope is covered by I-film.
  const fromEmailedLink = await request.post(`${ORIGIN}/api/site-task-brief/${mailA.emailed}/contact-email`, { headers: await csrf(request),
    data: { email: `attacker-i-40-${stamp}@example.test` } });
  const changeFromEmailed = { status: fromEmailedLink.status(), code: (await fromEmailedLink.json().catch(() => ({}))).code ?? null };

  // B: wrong codes until the hour's limit (one wrong try is already counted above), then B's right code waits too.
  const wrongOnB: number[] = [];
  for (let i = 0; i < 4; i++) wrongOnB.push((await typeCode(request, b.token!, String((Number(mailB.code) + 1 + i) % 1_000_000).padStart(6, "0"))).status);
  const rightOnLockedB = await typeCode(request, b.token!, mailB.code!);
  const bProvenAfterLock = await proven(request, b.requestId);

  // A: the right code, typed in the posting browser X. Then again: used once. A second browser Y holding the same posting
  // link (the job's link copied elsewhere) is not marked: it may not press.
  const x = await playwright.request.newContext({ extraHTTPHeaders: { "X-Forwarded-For": a.ip } });
  const y = await playwright.request.newContext({ extraHTTPHeaders: { "X-Forwarded-For": nextIp() } });
  let rightOnA, again, presses;
  try {
    rightOnA = await typeCode(x, a.token!, mailA.code!);
    await expect.poll(() => proven(request, a.requestId), { timeout: 10_000 }).toBe(true);
    again = await typeCode(x, a.token!, mailA.code!);
    presses = { browserThatTypedIt: await pressAccept(x, a.token!), otherBrowserSameLink: await pressAccept(y, a.token!) };
  } finally { await x.dispose(); await y.dispose(); }

  // C (another address, unproven): its posting page changes the address; C's first code then fails; the new address's
  // code proves it; a proven job's address cannot change.
  const c = await postJob(request, { email: `site-i-41-${stamp}@example.test`, task: "Pick up each sack from the pallet and place it on the shelf." });
  const mailC = await linkEmail(request, c.requestId);
  const newAddress = `site-i-42-${stamp}@example.test`;
  const changed = await request.post(`${ORIGIN}/api/site-task-brief/${c.token}/contact-email`, { headers: await csrf(request), data: { email: newAddress } });
  const changedStatus = changed.status();
  const oldCodeAfterChange = await typeCode(request, c.token!, mailC.code!);
  const mailC2 = await linkEmail(request, c.requestId, 1);
  const oldLinkAfterChange = mailC.emailed ? (await request.get(`${ORIGIN}/api/site-task-brief/${mailC.emailed}/status`)).status() : null;
  const cProvenByOldLink = await proven(request, c.requestId);
  const newCode = await typeCode(request, c.token!, mailC2.code!);
  const changeAfterProof = await request.post(`${ORIGIN}/api/site-task-brief/${c.token}/contact-email`, { headers: await csrf(request),
    data: { email: `site-i-43-${stamp}@example.test` } });
  const out = { a: a.requestId, b: b.requestId, c: c.requestId, crossed, changeFromEmailed, wrongOnB, rightOnLockedB, bProvenAfterLock, rightOnA,
    again, presses, changedStatus, secondMailTo: mailC2.row.to === newAddress ? "new address" : "other", oldCodeAfterChange, oldLinkAfterChange,
    cProvenByOldLink, newCode, changeAfterProof: { status: changeAfterProof.status(), code: (await changeAfterProof.json().catch(() => ({}))).code ?? null },
    listed: { a: (await jobRecord(request, a.requestId)).access.listed, b: (await jobRecord(request, b.requestId)).access.listed } };
  record("I-code", out);
  await dumpOutbox(request, "I-code", [a.requestId, b.requestId, c.requestId]);

  expect.soft(crossed.aCodeOnB, "one job's code does not prove another job of the same address").toEqual({ status: 400,
    body: { ok: false, code: "poster_code_wrong", error: PROOF_CODE_WRONG } });
  expect.soft(crossed.bCodeOnA.status).toBe(400);
  expect.soft(changeFromEmailed, "an emailed link cannot change the address").toEqual({ status: 403, code: "contact_email_not_here" });
  expect.soft(wrongOnB, "the fifth wrong try this hour locks the job's codes").toEqual([400, 400, 400, 429]);
  expect.soft(rightOnLockedB, "even the right code waits out the hour").toEqual({ status: 429,
    body: { ok: false, code: "poster_code_too_many", error: PROOF_CODE_TOO_MANY } });
  expect.soft(bProvenAfterLock).toBe(false);
  expect.soft(rightOnA).toEqual({ status: 200, body: { ok: true } });
  expect.soft(again?.status, "a code works once").toBe(400);
  expect.soft(presses, "only the browser that typed the code passes the proof (Accept on an unknown alias is then refused for that)").toEqual({
    browserThatTypedIt: { status: 409, code: "introduction_refused" }, otherBrowserSameLink: { status: 403, code: "site_proof_required" } });
  expect.soft(changedStatus).toBe(200);
  expect.soft(out.secondMailTo).toBe("new address");
  expect.soft(oldCodeAfterChange.status, "a changed address makes the earlier code fail").toBe(400);
  expect.soft(cProvenByOldLink, "a link to the old address proves nothing").toBe(false);
  expect.soft(newCode.status, "the new address's code proves the job").toBe(200);
  expect.soft(out.changeAfterProof, "a proven job's address cannot change").toEqual({ status: 409, code: "contact_email_proven" });
});

test("I-signin-box: the sign-in page's one box answers every address the same and emails each only its own", async ({ request }) => {
  test.setTimeout(240_000);
  const co = await approvedCompany(request, companyI("signbox", stamp, 40));
  const siteEmail = `site-i-44-${stamp}@example.test`;
  const job = await postJob(request, { email: siteEmail });
  expect(job.status).toBe(201);
  const nobody = `nobody-i-44-${stamp}@example.test`;
  const rowsTo = async (to: string) => (await outboxAll(request)).filter(row => row.to.toLowerCase() === to.toLowerCase()).map(row => row.kind);
  const before = { company: await rowsTo(co.email), site: await rowsTo(siteEmail), nobody: await rowsTo(nobody) };
  const ask = async (email: string, ip: string) => {
    const t0 = Date.now();
    const response = await request.post(`${ORIGIN}/api/robot-team-access/email-link`, { headers: { ...await csrf(request), "X-Forwarded-For": ip }, data: { email } });
    return { ms: Date.now() - t0, status: response.status(), text: await response.text() };
  };
  const answers: Record<string, { ms: number[]; answers: string[] }> = { company: { ms: [], answers: [] }, site: { ms: [], answers: [] }, nobody: { ms: [], answers: [] } };
  for (let round = 0; round < 3; round++) for (const [label, email] of [["company", co.email], ["site", siteEmail], ["nobody", nobody]] as const) {
    const result = await ask(email, nextIp());
    answers[label].ms.push(result.ms);
    if (!answers[label].answers.includes(`${result.status} ${result.text}`)) answers[label].answers.push(`${result.status} ${result.text}`);
  }
  await new Promise(resolve => setTimeout(resolve, 3_000));
  const after = { company: await rowsTo(co.email), site: await rowsTo(siteEmail), nobody: await rowsTo(nobody) };
  const fresh = (label: keyof typeof after) => after[label].slice(before[label].length);
  // The old box's route is gone.
  const oldRoute = (await request.post(`${ORIGIN}/api/your-jobs/by-email`, { headers: await csrf(request), data: { email: siteEmail } })).status();
  // One client, six asks within a minute: the sixth meets the client limit (`applyLimiter`, five a minute).
  const ip = nextIp();
  const burst: number[] = [];
  for (let i = 0; i < 6; i++) burst.push((await ask(`burst-${i}-i-${stamp}@example.test`, ip)).status);
  const median = (values: number[]) => [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)];
  const out = { answers, medianMs: Object.fromEntries(Object.entries(answers).map(([label, row]) => [label, median(row.ms)])),
    fresh: { company: fresh("company"), site: fresh("site"), nobody: fresh("nobody") }, oldRoute, burst };
  record("I-signin-box", out);
  await dumpOutbox(request, "I-signin-box", [job.requestId]);
  const expected = `202 ${JSON.stringify({ ok: true, message: EMAIL_ME_A_LINK_ANSWER })}`;
  for (const label of ["company", "site", "nobody"]) expect.soft(answers[label].answers, `${label}: the one answer`).toEqual([expected]);
  expect.soft(out.fresh.company.filter(kind => kind === "robot_team_sign_in_link"), "the company gets its sign-in link, once in five minutes").toHaveLength(1);
  expect.soft(out.fresh.company.filter(kind => kind === "your_jobs"), "a company address with no jobs gets no job list").toEqual([]);
  expect.soft(out.fresh.site, "the site's address gets its own list, once in twenty minutes, and no sign-in link").toEqual(["your_jobs"]);
  expect.soft(out.fresh.nobody, "any other address gets nothing").toEqual([]);
  expect.soft(oldRoute, "the old by-email route is gone").toBe(404);
  expect.soft(burst.slice(0, 5)).toEqual([202, 202, 202, 202, 202]);
  expect.soft(burst[5], "the client limit holds").toBe(429);
});

// X2-2 (owner-approved 2026-11-30): a first email the daily limit held goes once the address is proven on another of its
// jobs, by link or code, within the limits one address has; each job is still proven on its own. The held job here is a
// stranger's, typed with the site's address from its own browser (the third post for the address in fifteen minutes, the
// most one address may have): its held email goes only to the job's own address, and the site's proof proves and lists
// nothing but the site's own job. (The site's own held job released by its code: the round 2 week spec, job 3.)
test("I-release: a held first email goes once the address is proven elsewhere, to that address only, proving nothing", async ({ request, playwright }) => {
  test.setTimeout(240_000);
  const email = `site-i-45-${stamp}@example.test`;
  const [u1, u2] = [await postJob(request, { email }), await postJob(request, { email, task: "Pick up each tote from the rack and place it on the shelf." })];
  const strangerBrowser = await playwright.request.newContext();
  const stranger = await postJob(strangerBrowser, { email, task: "Pick up each crate from the dock and place it on the pallet." });
  await strangerBrowser.dispose();
  expect([u1.status, u2.status, stranger.status]).toEqual([201, 201, 201]);
  const first = async (id: string) => (await outbox(request, id)).filter(row => row.kind === "task_received");
  const heldBefore = { stranger: (await first(stranger.requestId)).length,
    strangerHeld: Boolean((await firestoreDoc(request, `inboundRequests/${stranger.requestId}`))?.intake_message_suppression) };
  const mail1 = await linkEmail(request, u1.requestId);
  expect((await request.get(`${ORIGIN}/api/site-task-brief/${mail1.emailed}/status`)).status()).toBe(200);
  await expect.poll(() => proven(request, u1.requestId), { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await first(stranger.requestId)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await new Promise(resolve => setTimeout(resolve, 2_000));
  const released = await first(stranger.requestId);
  const strangerDoc = await firestoreDoc(request, `inboundRequests/${stranger.requestId}`);
  const out = { heldBefore, releasedTo: released.map(row => row.to === email ? "own address" : "other"),
    releasedWithCode: released.map(row => /^Your code: \d{3} \d{3}\./.test(row.body)), strangerStillHeld: Boolean(strangerDoc?.intake_message_suppression),
    proven: { u2: await proven(request, u2.requestId), stranger: await proven(request, stranger.requestId) },
    listed: { u1: (await jobRecord(request, u1.requestId)).access.listed, u2: (await jobRecord(request, u2.requestId)).access.listed,
      stranger: (await jobRecord(request, stranger.requestId)).access.listed } };
  record("I-release", out);
  await dumpOutbox(request, "I-release", [u1.requestId, u2.requestId, stranger.requestId]);
  expect.soft(heldBefore, "the third first email to one address in a day was held at posting").toEqual({ stranger: 0, strangerHeld: true });
  expect.soft(out.releasedTo, "the held email goes once, to the job's own address").toEqual(["own address"]);
  expect.soft(out.releasedWithCode, "it carries its code").toEqual([true]);
  expect.soft(out.strangerStillHeld, "the released job no longer reads as held").toBe(false);
  expect.soft(out.proven, "the address's proof proves no other job").toEqual({ u2: false, stranger: false });
  // Every job is listed as it is posted (owner, 2026-12-02), proven or not; the proof stays the job's own (above), and
  // only a proven browser may press what shares contact details.
  expect.soft(out.listed, "every job is listed as it is posted").toEqual({ u1: true, u2: true, stranger: true });
});
