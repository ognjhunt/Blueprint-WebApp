/**
 * Friction audit round 2 (2026-11-30), hand-offs auditor (X2-): does one company's question whose name check is failing
 * hold back another company's application in the same 15-minute answers email? Measures only.
 *
 * dogwood says Not a fit (the job's first answer email, at once, opens the window); elm applies (joins the window's
 * email); then the scripted name check fails (`/api/reliability/redactor-fails`) and cedar asks a question (joins the
 * window's email, not readable by the site yet). The window's end is brought forward (the row's due time) and delivery
 * runs: what reaches the site, and what waits.
 *
 * Synthetic only: `site-link2w-<stamp>@example.test`, `<word>-robotics.example.test`, client addresses 10.23.x.y.
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, csrf, outbox, type Company } from "../helpers/journey";
import { answer, approvedCompany, describedBody, findAll, outboxAll, siteStatus, tokenOf } from "./qa-g-lib";

const EV = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/link";
fs.mkdirSync(path.join(EV, "runs"), { recursive: true });
const stamp = String(Date.now());
const tag = stamp.slice(-6).replace(/\d/g, d => "abcdefghij"[Number(d)]);
const company = (word: string, index: number): Company => ({ email: `ops-${tag}@${word}-robotics.example.test`,
  name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${tag}`, website: `https://${word}-robotics.example.test`,
  contact: `Riley ${word[0].toUpperCase()}${word.slice(1)}son`, password: "audit2-link-company-pass", ip: `10.23.210.${index + 10}` });

test("an application waits behind a question whose name check is failing, in the same answers email", async ({ request }) => {
  test.setTimeout(300_000);
  const out: Record<string, unknown> = {};
  const [C, D, E] = [await approvedCompany(request, company("cedar", 1)), await approvedCompany(request, company("dogwood", 2)),
    await approvedCompany(request, company("elm", 3))];
  const ip = "10.23.211.10";
  const posted = await request.post(`${ORIGIN}/api/inbound-request`, { headers: { ...await csrf(request), "X-Forwarded-For": ip,
    "Content-Type": "application/json" }, data: describedBody({ email: `site-link2w-${stamp}@example.test`,
      task: "Pick up each sealed carton from the end of the conveyor and place it on the cart." }) });
  expect(posted.status()).toBeLessThan(300);
  const job = JSON.parse(await posted.text());
  const requestId = String(job.requestId);
  const row = (await outbox(request, requestId)).find(item => item.kind === "task_received")!;
  const emailed = tokenOf(row.body.match(/https?:\/\/\S+\/capture-upload\/\S+/)?.[0])!;
  expect((await request.get(`${ORIGIN}/api/site-task-brief/${emailed}/status`, { headers: { "X-Forwarded-For": ip } })).status()).toBe(200);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);

  out.notAFit = (await answer(request, D, requestId, "declined", "We do not work with conveyors of this height.")).status;
  out.apply = (await answer(request, E, requestId, "interested", "We move sealed cartons from conveyors to carts today.")).status;
  out.failPasses = (await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=50`)).status();
  out.question = (await answer(request, C, requestId, "needs_something", "How heavy is the heaviest carton, and how many per hour?")).status;
  const first = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`).then(r => r.json());
  out.firstDelivery = (first.sent ?? []).map((mail: { subject: string }) => mail.subject);
  const rows = await outboxAll(request);
  const digest = rows.find(item => item.requestId === requestId && /:company_answered:digest-/.test(item.id));
  out.digestQueued = digest ? { status: digest.status, subject: digest.subject } : null;
  out.sitePageShowsApplication = findAll((await siteStatus(request, emailed)).body, "canIntroduce").some(item => item.canIntroduce === true);
  if (digest) {
    const url = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox/${encodeURIComponent(digest.id)}?updateMask.fieldPaths=nextAttemptAtMs`;
    out.windowEndedNow = (await request.patch(url, { headers: { Authorization: "Bearer owner" },
      data: { fields: { nextAttemptAtMs: { integerValue: String(Date.now() - 1000) } } } })).status();
    const second = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`).then(r => r.json());
    out.atWindowEnd = (second.sent ?? []).map((mail: { subject: string }) => mail.subject);
    const after = (await outboxAll(request)).find(item => item.id === digest.id);
    out.digestAfterWindowEnd = after ? { status: after.status, lastError: after.lastError } : null;
    const docUrl = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox/${encodeURIComponent(digest.id)}`;
    const doc = await (await request.get(docUrl, { headers: { Authorization: "Bearer owner" } })).json();
    out.nextTryInS = Math.round((Number(doc.fields?.nextAttemptAtMs?.integerValue ?? 0) - Date.now()) / 1000);
  }
  await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=0`);
  fs.writeFileSync(path.join(EV, "runs", "digest-wait.json"), JSON.stringify(out, null, 2));
  // Stress test 3 (2026-12-01): X2-4 is settled (owner-approved 2026-11-30): the answers email goes at the window's end with
  // the answers ready then; the question whose name check is failing leaves it and goes on its own once readable.
  expect.soft(out.digestQueued, "the application joined the window's email").toBeTruthy();
  expect.soft(out.atWindowEnd, "the window's email goes at its end, without the waiting question").toHaveLength(1);
  expect.soft((out.digestAfterWindowEnd as { status?: string } | null)?.status).toBe("sent");
});

test("a site that lost its link types its email in the top box of the sign-in page", async ({ request }) => {
  const ip = "10.23.212.10";
  const email = `site-link2s-${stamp}@example.test`;
  const posted = await request.post(`${ORIGIN}/api/inbound-request`, { headers: { ...await csrf(request), "X-Forwarded-For": ip,
    "Content-Type": "application/json" }, data: describedBody({ email, task: "Pick up each tote from the shelf and place it on the conveyor." }) });
  expect(posted.status()).toBeLessThan(300);
  const requestId = String(JSON.parse(await posted.text()).requestId);
  const before = (await outboxAll(request)).filter(row => row.to.toLowerCase() === email).map(row => row.kind);
  // Stress test 3 (2026-12-01): the sign-in page's one box is now "Email me a link" (`/api/robot-team-access/email-link`,
  // owner-approved 2026-11-30); it replaced both the company-only top box (`/sign-in-link`) and `/api/your-jobs/by-email`.
  const top = await request.post(`${ORIGIN}/api/robot-team-access/email-link`, { headers: { ...await csrf(request), "X-Forwarded-For": ip },
    data: { email } });
  const topBody = await top.json().catch(() => null);
  await new Promise(resolve => setTimeout(resolve, 3000));
  const after = (await outboxAll(request)).filter(row => row.to.toLowerCase() === email).map(row => row.kind);
  const lost = await request.post(`${ORIGIN}/api/your-jobs/by-email`, { headers: { ...await csrf(request), "X-Forwarded-For": ip }, data: { email } });
  await new Promise(resolve => setTimeout(resolve, 3000));
  const afterLost = (await outboxAll(request)).filter(row => row.to.toLowerCase() === email).map(row => row.kind);
  fs.writeFileSync(path.join(EV, "runs", "site-top-sign-in-box.json"), JSON.stringify({ requestId: requestId.slice(0, 12),
    rowsBefore: before, topBox: { status: top.status(), body: topBody }, rowsAfterTopBox: after,
    oldLostLinkRoute: { status: lost.status() }, rowsAfterOldRoute: afterLost }, null, 2));
  expect.soft(after.filter(kind => kind === "your_jobs"), "the one box sends a site's address its Your jobs email").toHaveLength(1);
  expect.soft(lost.status(), "the old lost-link route is gone").toBe(404);
});
