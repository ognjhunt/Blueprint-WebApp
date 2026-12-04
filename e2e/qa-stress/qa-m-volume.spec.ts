/**
 * Stress test 2026-12-04, part D: the company side at volume.
 *
 * M-500: 500 approved deployment companies, by the API a company uses (apply, approval, sign-in, the Terms), with mixed
 * email choices (every job; only jobs that fit an offer; one email a day; job emails off; an address the mail provider
 * suppressed) and one to three standing offers each. Two jobs go to all of them. The harness is stopped in the middle of
 * the first job's send (SIGTERM) and killed in the middle of the second's (SIGKILL), each time restarted, and the send
 * swept again, as the worker would after a restart; then it is killed again in the middle of delivering the emails.
 * Every company must get each job once as a card, and at most one new-job email per job (counted from the fake
 * provider's file, `QA_MAIL_LOG`, which survives a restart; a repeat under the same idempotency key is one email at the
 * provider).
 *
 * M-50: 50 of those companies say they will take the first job at once; the site presses "Accept" for ten of them at
 * once. One meeting each, one billable event each, one email to each side of each meeting; and before the site's press
 * nothing of the site reaches a company, and nothing of the other 40 companies' contact details reaches the site.
 *
 * The harness is restarted by the lane itself (`node scripts/qa/answer-journey-local-app.mjs`, the config's own
 * command, with the lane's environment), and stopped when the lane ends. Synthetic only: `*.example.test`.
 * Evidence: QA_VOLUME_DIR (default output/qa-volume).
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, applyAndApprove, companyIdOf, csrf, firestoreDoc, signIn, type Company } from "../helpers/journey";
import { acceptTerms, answer, introduce, letters, offerBody, outboxAll, postJob, proveFromEmail, publishOffer, siteStatus,
  type Approved, type Row } from "./qa-g-lib";

const DIR = path.resolve(process.env.QA_VOLUME_DIR || "output/qa-volume");
fs.mkdirSync(DIR, { recursive: true });
const MAIL_LOG = process.env.QA_MAIL_LOG ? path.resolve(process.env.QA_MAIL_LOG) : null;
const stamp = String(Date.now());
const tag = letters(stamp);
const TOTAL = Number(process.env.QA_VOLUME_COMPANIES || 500);
const KINDS = ["pick_and_place", "palletizing", "machine_tending"] as const;
const CHOICES = ["every", "fits", "digest", "off", "suppressed"] as const;
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(DIR, name), JSON.stringify(data, null, 2));
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const word = (n: number) => `vol${letters(String(1_000_000 + n))}`;

function volumeCompany(n: number): Company {
  const w = word(n);
  return { email: `ops-${tag}@${w}-robotics.example.test`, name: `${w[0].toUpperCase()}${w.slice(1)} Robotics ${tag}`,
    website: `https://${w}-robotics.example.test`, contact: `Riley ${w[0].toUpperCase()}${w.slice(1)}son`, password: "lane-m-company-pass",
    ip: `10.61.${Math.floor(n / 200) + 1}.${(n % 200) + 10}` };
}

/** Up to `limit` at once. */
async function pool<T, R>(items: T[], limit: number, run: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) { const index = next++; out[index] = await run(items[index], index); }
  }));
  return out;
}

async function emulatorPatch(request: APIRequestContext, docPath: string, fields: Record<string, unknown>, mask: string[]) {
  const url = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}?${mask.map(field => `updateMask.fieldPaths=${field}`).join("&")}`;
  const response = await request.patch(url, { headers: { Authorization: "Bearer owner" }, data: { fields } });
  expect(response.status(), await response.text()).toBe(200);
}
const value = (v: unknown): Record<string, unknown> => typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(value) } } : { stringValue: String(v) };

/** The job's company sends, read straight from the emulator: each send's company id. */
async function sendIds(request: APIRequestContext, requestId: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  for (let page = 0; page < 50; page++) {
    const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/inboundRequests/${requestId}/companySends?pageSize=300&mask.fieldPaths=companyId${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      { headers: { Authorization: "Bearer owner" } });
    const body = await response.json() as { documents?: Array<{ name: string; fields?: { companyId?: { stringValue?: string } } }>;
      nextPageToken?: string };
    // Each send's own company id: its document is named `system-<company id>` (`jobAutoSend.ts`), which the first run compared
    // with the bare id, and read every company as missing and every send as a stranger.
    ids.push(...(body.documents ?? []).map(doc => doc.fields?.companyId?.stringValue ?? doc.name.split("/").pop()!));
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return ids;
}

/* ------------------------------------------------------------------ the harness, stopped and started by the lane */

let ownHarness: ChildProcess | null = null;
const appPid = () => {
  const out = execFileSync("pgrep", ["-f", "import tsx .*scripts/qa/answer-journey-local-app.ts"]).toString().trim().split("\n").filter(Boolean);
  expect(out.length, `one harness app process (${out.join(",")})`).toBe(1);
  return Number(out[0]);
};
async function healthy(request: APIRequestContext, timeoutMs = 120_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const ok = await request.get(`${ORIGIN}/api/reliability/health`, { timeout: 2_000 }).then(response => response.ok()).catch(() => false);
    if (ok) return true;
    await sleep(500);
  }
  return false;
}
async function stopHarness(signal: "SIGTERM" | "SIGKILL") {
  const pid = appPid();
  const at = Date.now();
  process.kill(pid, signal);
  for (let i = 0; i < 200; i++) { try { process.kill(pid, 0); await sleep(100); } catch { break; } }
  return { pid, signal, goneAfterMs: Date.now() - at };
}
async function startHarness(request: APIRequestContext, label: string) {
  const log = fs.openSync(path.join(DIR, `harness-${label}.log`), "a");
  // Its warnings kept (the harness runs silent): why a sweep after a restart sent nothing is in them (S-50).
  ownHarness = spawn(process.execPath, ["scripts/qa/answer-journey-local-app.mjs"], { cwd: process.cwd(),
    env: { ...process.env, LOG_LEVEL: "warn" }, stdio: ["ignore", log, log] });
  const at = Date.now();
  expect(await healthy(request), "the restarted harness answers").toBe(true);
  return { upAfterMs: Date.now() - at };
}

test.describe.configure({ mode: "serial" });
test.afterAll(async () => { if (ownHarness && ownHarness.exitCode === null) ownHarness.kill("SIGTERM"); });

const cos: Array<Approved & { choice: typeof CHOICES[number]; kinds: string[] }> = [];
const notes: Record<string, unknown> = {};
const problems: string[] = [];
let jobA: Awaited<ReturnType<typeof postJob>>;

test("M-500: 500 companies; the harness stopped and killed mid-send and mid-delivery; each job once by card, at most one email", async ({ request }) => {
  test.setTimeout(5_400_000);
  if (MAIL_LOG) { fs.mkdirSync(path.dirname(MAIL_LOG), { recursive: true }); fs.writeFileSync(MAIL_LOG, ""); }
  // ------------------------------------------------------------------ 500 companies
  // The lane's one cookie jar takes its CSRF cookie once, before the concurrent calls: twelve first reads at once would each
  // be given a new token, and the last cookie set would leave the others' tokens refused (a driver's race, first run).
  await csrf(request);
  let t = Date.now();
  const made = await pool(Array.from({ length: TOTAL }, (_, n) => n), 12, async n => {
    const company = volumeCompany(n);
    await applyAndApprove(request, company, true);
    const idToken = await signIn(request, company.email, company.password);
    await acceptTerms(request, { ...company, idToken });
    return { ...company, idToken, companyId: companyIdOf(company.email), choice: CHOICES[n % CHOICES.length],
      kinds: KINDS.slice(0, 1 + (n % 3)) as unknown as string[] };
  });
  cos.push(...made);
  notes.companiesMadeMs = Date.now() - t;
  // Choices, as Settings saves them (the access record's own `updatePreferences`), and the provider's suppression list.
  t = Date.now();
  await pool(cos, 16, async co => {
    if (co.choice === "fits") await emulatorPatch(request, `robotTeamAccess/${co.companyId}`, { updatePreferences: { mapValue: { fields: {
      newsletter: value(false), newJobAlerts: value(true), jobEmailJobs: value("fits_offer"), jobEmailDigest: value(false), source: value("settings"),
      updatedAtIso: value(new Date().toISOString()), version: value("optional-updates-v3") } } } }, ["updatePreferences"]);
    if (co.choice === "digest") await emulatorPatch(request, `robotTeamAccess/${co.companyId}`, { updatePreferences: { mapValue: { fields: {
      newsletter: value(false), newJobAlerts: value(true), jobEmailJobs: value("every"), jobEmailDigest: value(true), source: value("settings"),
      updatedAtIso: value(new Date().toISOString()), version: value("optional-updates-v3") } } } }, ["updatePreferences"]);
    if (co.choice === "off") await emulatorPatch(request, `robotTeamAccess/${co.companyId}`, { updatePreferences: { mapValue: { fields: {
      newsletter: value(false), newJobAlerts: value(false), source: value("settings"), updatedAtIso: value(new Date().toISOString()),
      version: value("optional-updates-v3") } } } }, ["updatePreferences"]);
    if (co.choice === "suppressed") await emulatorPatch(request, `email_suppressions/${co.email.toLowerCase()}`, { email: value(co.email.toLowerCase()),
      global_suppressed: value(true), suppressed_scopes: value(["all"]), reason: value("bounce"), source: value("resend_webhook") },
      ["email", "global_suppressed", "suppressed_scopes", "reason", "source"]);
    for (const [index, kind] of co.kinds.entries()) {
      const saved = await publishOffer(request, co, { ...offerBody(), kinds: [kind], offerIndex: index + 1 } as never);
      if (saved.status !== 200) problems.push(`offer ${index + 1} of ${co.companyId.slice(0, 8)}: ${saved.status} ${JSON.stringify(saved.body).slice(0, 120)}`);
    }
  });
  notes.choicesAndOffersMs = Date.now() - t;
  // Deliver what the 500 applications queued (approval emails and the like) before the jobs, so the counts below are the jobs'.
  for (let i = 0; i < 60; i++) {
    const out = await (await request.post(`${ORIGIN}/api/reliability/deliver-outbox`)).json() as { sent: unknown[] };
    if (!out.sent.length) break;
  }
  const mailLogStart = MAIL_LOG ? fs.readFileSync(MAIL_LOG, "utf8").split("\n").filter(Boolean).length : 0;

  // ------------------------------------------------------------------ job A: SIGTERM mid-send
  const sendWithStop = async (label: string, signal: "SIGTERM" | "SIGKILL", task: string) => {
    const site = await postJob(request, { email: `site-volume-${label}-${stamp}@example.test`, task });
    await proveFromEmail(request, site);
    const out: Record<string, unknown> = {};
    const sweep = request.post(`${ORIGIN}/api/reliability/auto-send`, { timeout: 600_000 }).then(r => r.status()).catch(error => `cut: ${String(error).slice(0, 80)}`);
    let atStop = 0;
    for (let i = 0; i < 600; i++) {
      atStop = (await sendIds(request, site.requestId)).length;
      if (atStop >= 20) break;
      await sleep(50);
    }
    out.sendsWhenStopped = atStop;
    out.stopped = await stopHarness(signal);
    out.sweepAnswer = await sweep;
    out.sendsAfterStop = (await sendIds(request, site.requestId)).length;
    out.restarted = await startHarness(request, `${label}-${signal}`);
    t = Date.now();
    // Each sweep after the restart: when it answered, and how many companies had a card then.
    // Also what the sweep answered and what the job's own marks then said: its next look's reason and count, and how
    // far its send stood (`company_auto_send_check`, `company_auto_send_fanout`).
    const sweeps: Array<{ answeredAtMs: number; tookMs: number; sends: number; answer: unknown; check: unknown; fanout: unknown }> = [];
    for (let i = 0; i < 20; i++) {
      const asked = Date.now();
      const swept = await request.post(`${ORIGIN}/api/reliability/auto-send`, { timeout: 600_000 });
      expect(swept.ok()).toBe(true);
      const answer = await swept.json().catch(() => null);
      const tookMs = Date.now() - asked;
      const before = (await sendIds(request, site.requestId)).length;
      const job = await firestoreDoc(request, `inboundRequests/${site.requestId}`) as Record<string, any> | null;
      const check = job?.company_auto_send_check ?? null, fanout = job?.company_auto_send_fanout ?? null;
      sweeps.push({ answeredAtMs: Date.now() - t, tookMs, sends: before, answer,
        check: check && { reason: check.reason, checks: check.checks, dueInMs: Number(check.nextAtMs) - Date.now() },
        fanout: fanout && { count: fanout.count, emailed: fanout.emailed } });
      await sleep(500);
      if ((await sendIds(request, site.requestId)).length === before && before >= TOTAL) break;
    }
    out.sweeps = sweeps;
    out.sweptAgainMs = Date.now() - t;
    const ids = await sendIds(request, site.requestId);
    out.sends = ids.length;
    out.distinct = new Set(ids).size;
    const companyIds = new Set(cos.map(co => co.companyId));
    out.missing = cos.filter(co => !ids.includes(co.companyId)).length;
    out.strangers = ids.filter(id => !companyIds.has(id)).length;
    if (out.missing) problems.push(`${label}: ${out.missing} companies have no card after the restart`);
    // New-job email rows: at most one per company for this job.
    const rows = (await outboxAll(request)).filter(row => row.requestId === site.requestId && row.kind === "robot_team_new_task");
    const perTo = new Map<string, number>();
    for (const row of rows) perTo.set(row.to.toLowerCase() || row.id, (perTo.get(row.to.toLowerCase() || row.id) ?? 0) + 1);
    out.newJobRows = rows.length;
    out.rowsTwiceForOneCompany = [...perTo.values()].filter(count => count > 1).length;
    if (out.rowsTwiceForOneCompany) problems.push(`${label}: ${out.rowsTwiceForOneCompany} companies have two new-job rows`);
    out.rowsByChoice = Object.fromEntries(CHOICES.map(choice => [choice, rows.filter(row => cos.find(co => co.email.toLowerCase() === row.to.toLowerCase())?.choice === choice).length]));
    notes[label] = out;
    return site;
  };
  jobA = await sendWithStop("a", "SIGTERM", "Pick up each sealed carton from the end of the conveyor and place it on the cart.");
  await sendWithStop("b", "SIGKILL", "Stack the full cases from the end of the line on a pallet in layers of six.");

  // ------------------------------------------------------------------ delivery, killed mid-way
  const deliveredBefore = MAIL_LOG ? fs.readFileSync(MAIL_LOG, "utf8").split("\n").filter(Boolean).length : 0;
  const pass = request.post(`${ORIGIN}/api/reliability/deliver-outbox`, { timeout: 600_000 }).then(r => r.status()).catch(error => `cut: ${String(error).slice(0, 80)}`);
  for (let i = 0; i < 400; i++) {
    const lines = MAIL_LOG ? fs.readFileSync(MAIL_LOG, "utf8").split("\n").filter(Boolean).length : 0;
    if (lines - deliveredBefore >= 5) break;
    await sleep(25);
  }
  notes.deliveryKill = { stopped: await stopHarness("SIGKILL"), passAnswer: await pass };
  notes.deliveryRestart = await startHarness(request, "delivery-SIGKILL");
  t = Date.now();
  for (let i = 0; i < 200; i++) {
    const out = await (await request.post(`${ORIGIN}/api/reliability/deliver-outbox`, { timeout: 600_000 })).json() as { sent: unknown[]; summary: unknown };
    if (!out.sent.length) break;
  }
  notes.deliveryRestMs = Date.now() - t;
  // Every email handed over since the jobs were posted: per company and job, how many distinct emails (keys) and hand-overs.
  if (MAIL_LOG) {
    const lines = fs.readFileSync(MAIL_LOG, "utf8").split("\n").filter(Boolean).slice(mailLogStart).map(line => JSON.parse(line) as { to: string[]; subject: string; idempotencyKey: string | null; pid: number });
    const byCompany = new Map<string, { keys: Set<string>; handovers: number; subjects: string[] }>();
    for (const line of lines) for (const to of line.to) {
      const co = cos.find(item => item.email.toLowerCase() === to);
      if (!co) continue;
      const entry = byCompany.get(co.companyId) ?? { keys: new Set(), handovers: 0, subjects: [] };
      entry.keys.add(line.idempotencyKey ?? `none-${line.subject}`); entry.handovers += 1; entry.subjects.push(line.subject);
      byCompany.set(co.companyId, entry);
    }
    const newJobKeys = (entry: { keys: Set<string>; subjects: string[] }) => entry.subjects.filter(subject => /^New job on Blueprint/.test(subject));
    const summary: Record<string, unknown> = { handovers: lines.length, processes: [...new Set(lines.map(line => line.pid))].length };
    for (const choice of CHOICES) {
      const group = cos.filter(co => co.choice === choice);
      const entries = group.map(co => byCompany.get(co.companyId));
      summary[choice] = { companies: group.length, gotAny: entries.filter(Boolean).length,
        newJobEmails: entries.reduce((sum, entry) => sum + (entry ? newJobKeys(entry).length : 0), 0),
        moreThanOnePerJob: entries.filter(entry => entry && newJobKeys(entry).length > 2).length,
        handedTwiceSameKey: entries.filter(entry => entry && entry.handovers > entry.keys.size).length };
      if ((choice === "off" || choice === "suppressed") && entries.some(entry => entry && newJobKeys(entry).length)) problems.push(`${choice}: a company got a new-job email`);
      // One email a day instead (`jobDigest.ts`): no email per job (the first runs saved this choice as jobEmailJobs "all",
      // which Settings never saves, so the product rightly read every job, and the digest was never tested).
      if (choice === "digest" && entries.some(entry => entry && newJobKeys(entry).length)) problems.push("digest: a company got an email per job");
    }
    for (const [companyId, entry] of byCompany) if (newJobKeys(entry).length > 2) problems.push(`company ${companyId.slice(0, 8)}: ${newJobKeys(entry).length} new-job emails for two jobs`);
    notes.mail = summary;
    // The day is over: the next day's pass queues each digest company's one email, naming the day's two jobs.
    const nextDayMs = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:30:00Z`) + 86_400_000;
    const nextDay = { "X-QA-At-Ms": String(nextDayMs) };
    notes.digestPass = (await request.post(`${ORIGIN}/api/reliability/worker-pass`, { headers: nextDay, timeout: 600_000 })).status();
    for (let i = 0; i < 60; i++) {
      const out = await (await request.post(`${ORIGIN}/api/reliability/deliver-outbox`, { headers: nextDay, timeout: 600_000 })).json() as { sent: unknown[] };
      if (!out.sent.length) break;
    }
    const after = fs.readFileSync(MAIL_LOG, "utf8").split("\n").filter(Boolean).slice(mailLogStart + lines.length)
      .map(line => JSON.parse(line) as { to: string[]; subject: string });
    const digests = new Map<string, string[]>();
    for (const line of after) for (const to of line.to) if (/^New jobs on Blueprint/.test(line.subject))
      digests.set(to, [...(digests.get(to) ?? []), line.subject]);
    notes.digests = Object.fromEntries(CHOICES.map(choice => {
      const group = cos.filter(co => co.choice === choice).map(co => digests.get(co.email.toLowerCase()) ?? []);
      return [choice, { companies: group.length, gotOne: group.filter(got => got.length === 1).length, gotMore: group.filter(got => got.length > 1).length,
        subjects: [...new Set(group.flat())].slice(0, 3) }];
    }));
    // An email whose send the kill cut is leased for 5 minutes (`captureOutbox.ts`), then sent again with its key: by the
    // next day's pass every company that chose emails per job has one for each job that fits its choice (volume4 counted
    // 15 s after the restart: 299 of job A's 300).
    const all = fs.readFileSync(MAIL_LOG, "utf8").split("\n").filter(Boolean).slice(mailLogStart).map(line => JSON.parse(line) as { to: string[]; subject: string });
    notes.perJobByNextDay = Object.fromEntries(CHOICES.map(choice => [choice, all.filter(line => /^New job on Blueprint/.test(line.subject)
      && line.to.some(to => cos.find(co => co.email.toLowerCase() === to)?.choice === choice)).length]));
    const digestGroup = (notes.digests as Record<string, { companies: number; gotOne: number; gotMore: number }>).digest;
    if (digestGroup.gotOne !== digestGroup.companies) problems.push(`digest: ${digestGroup.gotOne} of ${digestGroup.companies} companies got their one digest`);
    for (const choice of CHOICES.filter(choice => choice !== "digest"))
      if ((notes.digests as Record<string, { gotOne: number; gotMore: number }>)[choice].gotOne + (notes.digests as Record<string, { gotMore: number }>)[choice].gotMore)
        problems.push(`${choice}: a company got a digest`);
  }
  save(`m500-${stamp}.json`, { notes, problems });
  console.log(JSON.stringify({ notes, problems: problems.slice(0, 40) }, null, 1));
  expect.soft(problems).toEqual([]);
});

test("M-50: 50 companies answer at once; the site accepts ten at once; one meeting, one billable event, two emails each", async ({ request, playwright }) => {
  test.setTimeout(1_800_000);
  expect(cos.length, "M-500 made the companies").toBeGreaterThan(50);
  const fifty = cos.filter(co => co.choice !== "suppressed").slice(0, 50);
  const local: string[] = [];
  // Each company answers from a browser of its own, so from a cookie jar of its own: the page token is a cookie the
  // server gives a jar that has none (`csrf.ts`), and fifty first asks from one shared jar raced for it (volume5: 48 of
  // 50 refused with "This page needs a refresh").
  const jars = await Promise.all(fifty.map(() => playwright.request.newContext()));
  let t = Date.now();
  const answers = await Promise.all(fifty.map((co, i) => answer(jars[i], co, jobA.requestId, "interested", "We can start with one arm at the conveyor.")));
  notes.answersMs = Date.now() - t;
  await Promise.all(jars.map(jar => jar.dispose()));
  notes.answerStatuses = answers.reduce<Record<string, number>>((acc, out) => { acc[out.status] = (acc[out.status] ?? 0) + 1; return acc; }, {});
  // Each refusal's words, by how many said them (volume4 recorded 48 refusals with 403 and 2 with 409, and no words).
  notes.answerRefusals = answers.filter(out => out.status !== 200).reduce<Record<string, number>>((acc, out) => {
    const said = `${out.status} ${String(out.body?.code ?? "")} ${String(out.body?.error ?? JSON.stringify(out.body)).slice(0, 120)}`;
    acc[said] = (acc[said] ?? 0) + 1; return acc; }, {});
  if (answers.some(out => out.status !== 200)) local.push(`answers: ${JSON.stringify(notes.answerStatuses)}`);
  // Before any press: nothing of the site in what the 50 read.
  const status = await siteStatus(request, jobA.emailedToken!);
  const siteSees = JSON.stringify(status.body ?? {});
  notes.siteSeesCompanyEmails = fifty.filter(co => siteSees.includes(co.email)).length;
  if (notes.siteSeesCompanyEmails) local.push(`the site's page shows ${notes.siteSeesCompanyEmails} company emails before any press`);
  const companyViews = await pool(fifty, 10, async co => {
    const response = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobA.requestId)}`,
      { headers: { Authorization: `Bearer ${co.idToken}`, "X-Forwarded-For": co.ip } });
    return (await response.text()).includes(jobA.email);
  });
  if (companyViews.some(Boolean)) local.push(`${companyViews.filter(Boolean).length} companies read the site's email before a press`);
  // The site accepts ten at once, of the companies whose answer was saved (a refused answer is recorded above, S-55), from
  // its one page: the page takes its token once, as the site's browser does; ten first asks at once from a jar with no
  // token cookie raced for it (volume6: 9 of 10 presses refused with "This page needs a refresh").
  const ten = fifty.filter((_, i) => answers[i].status === 200).slice(0, 10);
  notes.pressedAnswered = ten.length;
  await csrf(request);
  t = Date.now();
  const aliases = (await firestoreDoc(request, `inboundRequests/${jobA.requestId}`))?.company_aliases as Record<string, string> | undefined ?? {};
  const presses = await Promise.all(ten.map(co => introduce(request, jobA.emailedToken!, aliases[co.companyId] ?? "")));
  notes.pressesMs = Date.now() - t;
  notes.pressStatuses = presses.map(press => press.status);
  notes.pressRefusals = [...new Set(presses.filter(press => press.status >= 400).map(press => `${press.status} ${String(press.body?.error ?? "").slice(0, 120)}`))];
  // And each pressed again at once (a double press).
  notes.secondPresses = (await Promise.all(ten.map(co => introduce(request, jobA.emailedToken!, aliases[co.companyId] ?? "")))).map(press => press.status);
  const record = await (await request.get(`${ORIGIN}/api/reliability/job?requestId=${jobA.requestId}`)).json() as {
    billable: Array<Record<string, unknown>>; introductions: Array<{ id: string }> };
  notes.introductions = record.introductions.length;
  notes.billable = record.billable.length;
  if (record.introductions.length !== ten.length) local.push(`introductions: ${record.introductions.length}, expected ${ten.length}`);
  if (record.billable.length !== ten.length) local.push(`billable events: ${record.billable.length}, expected ${ten.length}`);
  // Two emails per meeting: one to the site naming the company, one to the company naming the site.
  for (let i = 0; i < 20; i++) { const out = await (await request.post(`${ORIGIN}/api/reliability/deliver-outbox`)).json() as { sent: unknown[] }; if (!out.sent.length) break; }
  const rows: Row[] = (await outboxAll(request)).filter(row => row.requestId === jobA.requestId);
  const toSite = rows.filter(row => row.kind === "introduction_made_site");
  const toCompanies = rows.filter(row => row.kind === "introduction_made_company");
  notes.introductionRows = { site: toSite.length, companies: toCompanies.length, statuses: [...new Set([...toSite, ...toCompanies].map(row => row.status))] };
  if (toSite.length !== ten.length || toCompanies.length !== ten.length) local.push(`introduction emails: ${toSite.length} to the site, ${toCompanies.length} to companies`);
  // The other 40 read nothing of the site after the presses either.
  const others = await pool(fifty.slice(10), 10, async co => {
    const response = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobA.requestId)}`,
      { headers: { Authorization: `Bearer ${co.idToken}`, "X-Forwarded-For": co.ip } });
    return (await response.text()).includes(jobA.email);
  });
  if (others.some(Boolean)) local.push(`${others.filter(Boolean).length} companies not met read the site's email`);
  problems.push(...local);
  save(`m50-${stamp}.json`, { notes, problems: local });
  console.log(JSON.stringify({ notes, problems: local }, null, 1));
  expect.soft(local).toEqual([]);
});
