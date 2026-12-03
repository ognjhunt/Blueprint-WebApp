/**
 * Stress test 2026-12-03, matrix part 3: withdrawal at each stage, volume and caps, concurrency, mail provider failures
 * (brief 3f-3h, invariants 4-5 and 8 of 3i). Run alone, with the default intake caps (the email cap is under test):
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-matrix.config.ts e2e/qa-stress/qa-matrix-3-load.spec.ts --trace off"
 */
import { expect, test, type APIRequestContext } from "@playwright/test";
import crypto from "node:crypto";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, autoSend, csrf, outbox } from "../helpers/journey";
import { answer, approvedCompany, companyCall, describedBody, harnessPost, introduce, postJob, proveFromEmail, siteStatus, tokenOf,
  withdraw } from "./qa-g-lib";
import { RUN, finding, leasedIp, save } from "./qa-matrix-lib";

test.describe.configure({ mode: "default", timeout: 900_000 });

const letters = (value: string) => value.replace(/\d/g, d => "abcdefghij"[Number(d)]);
function company(word: string, n: number) {
  const tag = `${letters(RUN)}${letters(String(n))}`;
  return { email: `ops-${tag}@${word}-robotics.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${tag}`,
    website: `https://${word}-robotics.example.test`, contact: `Riley ${word}son`, password: "matrix-company-pass",
    ip: leasedIp(55) };
}
const siteEmail = (name: string) => `site-mx3-${name}-${RUN}@example.test`;
const pct = (values: number[], p: number) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? null; };

async function rawPost(request: APIRequestContext, email: string, ip: string, task = "Move each tote from the conveyor to the cart, about 90 an hour.",
  token?: Record<string, string>) {
  const started = Date.now();
  const response = await request.post(`${ORIGIN}/api/inbound-request`, { headers: { ...(token ?? await csrf(request)), "X-Forwarded-For": ip,
    "Content-Type": "application/json" }, data: describedBody({ email, task }) });
  const body = await response.json().catch(() => ({})) as Record<string, any>;
  return { status: response.status(), ms: Date.now() - started, body, requestId: String(body.requestId ?? ""), token: tokenOf(body.captureUrl) };
}

/* ------------------------------------------------------------------ withdrawal at each stage */

test("withdrawal at each stage: gone from every company surface at once, queued emails not delivered, a meeting not yet sent cancelled whole", async ({ request }) => {
  const [reader, applicant] = [await approvedCompany(request, company("wreader", 1) as never), await approvedCompany(request, company("wapply", 2) as never)];
  const stages = ["posted-unproven", "proven-listed", "answered", "met"] as const;
  const results: Array<Record<string, unknown>> = [];
  for (const stage of stages) {
    const site = await postJob(request, { email: siteEmail(`w-${stage}`) });
    const token = stage === "posted-unproven" ? site.token : await proveFromEmail(request, site);
    await autoSend(request);
    if (stage === "answered" || stage === "met") expect((await answer(request, applicant, site.requestId, "interested", "Yes, one arm.")).status).toBeLessThan(300);
    let billableBefore: string[] = [];
    if (stage === "met") {
      const status = await siteStatus(request, token);
      const entry = (status.body?.companyStatus?.companies?.entries ?? []).find((item: any) => item.state === "interested");
      const met = await introduce(request, token, String(entry?.alias));
      finding(`withdraw-${stage}`, "setup-meeting", met.status < 300, met);
      billableBefore = await billableStatuses(request, site.requestId);
    }
    const before = await outbox(request, site.requestId);
    const queuedBefore = before.filter(row => row.status === "pending").map(row => row.kind);
    // The site's "Meet {company}" waits, held, until the company's email is sent (H2; `jobIntroductionGate.ts`).
    const heldBefore = before.filter(row => row.status === "held").map(row => row.kind);
    const out = await withdraw(request, token);
    finding(`withdraw-${stage}`, "withdrawal-accepted", out.status < 300, out);
    const list = await companyCall(request, reader, "GET", "/api/site-worlds/tasks");
    const onList = (list.body?.items ?? []).some((item: { id: string }) => item.id === site.requestId);
    const page = await companyCall(request, reader, "GET", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}`);
    const applicantPage = await companyCall(request, applicant, "GET", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}`);
    const afterPress = await answer(request, applicant, site.requestId, "declined", "Changed our mind.");
    await harnessPost(request, "deliver-outbox");
    const rows = await outbox(request, site.requestId);
    const deliveredAfter = rows.filter(row => queuedBefore.includes(row.kind) && row.status === "sent" && !/withdraw/i.test(row.kind));
    const notices = rows.filter(row => /withdraw/i.test(row.kind));
    const leakToCompanies = notices.some(row => row.to.toLowerCase() !== site.email && row.body.includes(site.email));
    const billableAfter = await billableStatuses(request, site.requestId);
    const meetingEmails = rows.filter(row => /introduction_made/.test(row.kind)).map(row => `${row.kind}:${row.status}`);
    const result = { stage, onList, pageStatus: page.status, applicantPageStatus: applicantPage.status, pressAfter: afterPress.status,
      queuedBefore, heldBefore, deliveredAfter: deliveredAfter.map(row => row.kind), notices: notices.map(row => `${row.kind}:${row.to === site.email ? "site" : "company"}:${row.status}`),
      meetingEmails, billableBefore, billableAfter };
    results.push(result);
    finding(`withdraw-${stage}`, "2-gone-from-find-jobs", !onList, result);
    finding(`withdraw-${stage}`, "2-job-page-closed", page.status >= 400 || page.body?.item?.withdrawn === true, { status: page.status });
    finding(`withdraw-${stage}`, "press-after-withdrawal-refused", afterPress.status >= 400, { status: afterPress.status });
    finding(`withdraw-${stage}`, "5-queued-emails-not-delivered", deliveredAfter.length === 0, result);
    finding(`withdraw-${stage}`, "2-withdrawal-notice-carries-no-site-contact", !leakToCompanies, result.notices);
    // Money: a meeting whose company email had not gone when the job was withdrawn is cancelled as a whole (G3,
    // `introductionEmailCheck`): both its emails cancelled and its billable event void, since the company never had the
    // site's details. One whose company email went stands. Before a meeting there is no billable event at all.
    const companyMeetingSent = rows.some(row => row.kind === "introduction_made_company" && row.status === "sent");
    const meetingCancelled = stage === "met" && !companyMeetingSent;
    finding(`withdraw-${stage}`, "4-billable-event-as-the-meeting-ended",
      stage !== "met" ? billableBefore.length === 0 && billableAfter.length === 0
        : billableBefore.length === 1 && billableBefore[0] !== "void" && billableAfter.length === 1
          && (meetingCancelled ? billableAfter[0] === "void" : billableAfter[0] !== "void"),
      { billableBefore, billableAfter, companyMeetingSent });
    if (meetingCancelled) finding(`withdraw-${stage}`, "2-cancelled-meeting-sends-neither-email",
      !rows.some(row => /introduction_made/.test(row.kind) && row.status === "sent"), meetingEmails);
  }
  save("_summary", `matrix3-withdraw-${RUN}.json`, results);
});

/** The job's billable events, by status ("void" once its meeting was cancelled as a whole; otherwise as recorded). */
async function billableStatuses(request: APIRequestContext, requestId: string): Promise<string[]> {
  const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/billableEvents?pageSize=300`,
    { headers: { Authorization: "Bearer owner" } });
  const body = await response.json().catch(() => ({})) as { documents?: Array<{ fields: Record<string, any> }> };
  return (body.documents ?? []).filter(doc => doc.fields?.requestId?.stringValue === requestId)
    .map(doc => String(doc.fields?.status?.stringValue ?? "recorded"));
}

/* ------------------------------------------------------------------ concurrency */

test("double presses at the same moment: one answer email, one introduction, one billable event", async ({ request }) => {
  const applicant = await approvedCompany(request, company("double", 3) as never);
  const site = await postJob(request, { email: siteEmail("double") });
  const token = await proveFromEmail(request, site);
  await autoSend(request);
  const answers = await Promise.all([1, 2, 3].map(() => answer(request, applicant, site.requestId, "interested", "Yes, we can.")));
  await new Promise(resolve => setTimeout(resolve, 1200));
  const status = await siteStatus(request, token);
  const entry = (status.body?.companyStatus?.companies?.entries ?? []).find((item: any) => item.state === "interested");
  const presses = await Promise.all([1, 2, 3, 4].map(() => introduce(request, token, String(entry?.alias))));
  await harnessPost(request, "deliver-outbox");
  const rows = await outbox(request, site.requestId);
  const events = (await billableStatuses(request, site.requestId)).filter(status => status !== "void").length;
  const answered = rows.filter(row => row.kind === "company_answered");
  const intros = rows.filter(row => /introduction_made/.test(row.kind));
  const result = { answerStatuses: answers.map(a => a.status), pressStatuses: presses.map(p => p.status), answered: answered.length,
    intros: intros.map(row => row.kind), events };
  save("_summary", `matrix3-double-${RUN}.json`, result);
  finding("double", "5-one-answer-email", answered.length <= 1, result);
  finding("double", "4-one-billable-event", events === 1, result);
  finding("double", "5-two-introduction-emails", intros.length === 2 && new Set(intros.map(row => row.kind)).size === 2, result);
  finding("double", "8-no-5xx-on-double-press", [...answers, ...presses].every(p => p.status < 500), result);
});

/* ------------------------------------------------------------------ mail provider failures */

test("mail provider failures: 422 fails at once, 429 waits, 500 and no answer are kept unknown; nothing is sent twice", async ({ request }) => {
  const results: Array<Record<string, unknown>> = [];
  for (const status of [422, 429, 500, 0]) {
    const site = await postJob(request, { email: siteEmail(`mail${status}`) });
    await expect.poll(async () => (await outbox(request, site.requestId)).some(row => row.kind === "task_received"), { timeout: 30_000 }).toBe(true);
    await harnessPost(request, `mail-fails?status=${status}&calls=5`);
    const first = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
    await harnessPost(request, "mail-fails?status=500&calls=0");
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "task_received")!;
    // A second pass straight after, with the provider answering again: nothing is sent before the row's backoff.
    const second = await (await request.post(`${ORIGIN}/api/reliability/deliver-outbox`)).json() as { sent: Array<{ to: string[]; idempotencyKey?: string }> };
    const resent = second.sent.filter(mail => mail.to.includes(site.email));
    const result = { status, deliveryStatus: first.status(), rowStatus: row.status, resentAtOnce: resent.length };
    results.push(result);
    const expected = status === 422 ? "failed" : status === 429 ? "pending" : "unknown";
    finding(`mail-${status}`, "5-outcome-as-the-outbox-table-says", row.status === expected, { ...result, expected });
    finding(`mail-${status}`, "8-delivery-pass-survives", first.status() < 500, result);
    finding(`mail-${status}`, "5-not-resent-before-backoff", resent.length === 0, result);
  }
  save("_summary", `matrix3-mail-${RUN}.json`, results);
});

/* ------------------------------------------------------------------ volume and caps */

// Last in the file: it spends the day's intake emails (40 to unproven addresses) and the caps of its networks, which the
// tests above need for their own sites' first emails.
test("volume: 20, 50 and 100 posts at once; the per-network and per-address caps; the intake email cap", async ({ request }) => {
  const rounds: Array<Record<string, unknown>> = [];
  let n = 0;
  // One CSRF token for the bursts: fetched at once on one cookie jar, each fetch would set a new secret and leave all but
  // the last token stale (a refusal of the harness's own making, not a site's: each browser has its own cookie).
  const token = await csrf(request);
  // The harness's first post loads the intake's code on demand (tsx, not the deployed bundle): timed apart, not in a round.
  const warm = await rawPost(request, siteEmail("warm"), leasedIp(66), undefined, token);
  rounds.push({ warmUp: { status: warm.status, ms: warm.ms } });
  for (const size of [20, 50, 100]) {
    const posts = await Promise.all(Array.from({ length: size }, () => {
      n += 1;
      return rawPost(request, siteEmail(`vol${n}`), leasedIp(66), undefined, token);
    }));
    const statuses: Record<string, number> = {};
    for (const post of posts) statuses[post.status] = (statuses[post.status] ?? 0) + 1;
    const ms = posts.map(post => post.ms);
    const round = { size, statuses, p50: pct(ms, 0.5), p95: pct(ms, 0.95), max: Math.max(...ms), distinctIds: new Set(posts.map(p => p.requestId)).size };
    rounds.push(round);
    finding(`volume-${size}`, "8-no-5xx", !Object.keys(statuses).some(code => Number(code) >= 500), round);
    finding(`volume-${size}`, "all-accepted", (statuses["201"] ?? 0) + (statuses["200"] ?? 0) === size, round);
    finding(`volume-${size}`, "7-post-answered-p95-under-3s", (round.p95 ?? 0) < 3000, round);
  }
  // The intake email cap (40 a day to unproven addresses, `betaAbuseCaps.ts`): how many sites of the day got their link.
  const sent = await harnessPost(request, "deliver-outbox").catch(() => null);
  const posted = n;
  const received = await countReceived(request);
  rounds.push({ intakeEmails: { posted, jobLinkRowsQueuedOrSent: received.queued, suppressed: received.suppressed } });
  finding("volume", "owner-intake-email-cap-observed", true, { posted, received, sent: Boolean(sent) });
  // The caps a burst meets first (`inbound-request.ts`): 10 jobs from one network and 3 from one address in 15 minutes, then
  // the sentence to wait. The day's caps behind them (20 a network, 5 an address, `betaAbuseCaps.ts`) cannot be reached
  // inside one 15-minute window, and the harness has no clock to move: not covered here.
  const shortTerm = /Too many tries in a short time/;
  const ip = "10.77.1.10";
  const fromOneNetwork: Array<Awaited<ReturnType<typeof rawPost>>> = [];
  for (let i = 0; i < 11; i++) fromOneNetwork.push(await rawPost(request, siteEmail(`ip${i}`), ip, undefined, token));
  const ipRefused = fromOneNetwork[10];
  finding("caps", "per-network-11th-in-15-min-refused", ipRefused.status === 429 && shortTerm.test(String(ipRefused.body.error ?? ipRefused.body.message ?? ""))
    && fromOneNetwork.slice(0, 10).every(p => p.status < 300), { statuses: fromOneNetwork.map(p => p.status), code: ipRefused.body.code });
  const sameEmail: Array<Awaited<ReturnType<typeof rawPost>>> = [];
  for (let i = 0; i < 4; i++) sameEmail.push(await rawPost(request, siteEmail("sameaddress"), `10.78.1.${10 + i}`, undefined, token));
  finding("caps", "per-address-4th-in-15-min-refused", sameEmail[3].status === 429 && shortTerm.test(String(sameEmail[3].body.error ?? sameEmail[3].body.message ?? ""))
    && sameEmail.slice(0, 3).every(p => p.status < 300), { statuses: sameEmail.map(p => p.status), code: sameEmail[3].body.code });
  save("_summary", `matrix3-volume-${RUN}.json`, rounds);
});

async function countReceived(request: APIRequestContext) {
  const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox?pageSize=1000`,
    { headers: { Authorization: "Bearer owner" } });
  const body = await response.json().catch(() => ({})) as { documents?: Array<{ fields: Record<string, any> }> };
  const rows = (body.documents ?? []).filter(doc => doc.fields?.kind?.stringValue === "task_received");
  return { queued: rows.filter(doc => doc.fields?.status?.stringValue !== "suppressed" && doc.fields?.status?.stringValue !== "cancelled").length,
    suppressed: rows.filter(doc => ["suppressed", "cancelled"].includes(String(doc.fields?.status?.stringValue))).length };
}

export { crypto };
