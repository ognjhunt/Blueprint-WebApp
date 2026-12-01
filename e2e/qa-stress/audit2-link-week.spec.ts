/**
 * Friction audit round 2 (2026-11-30, evening), the hand-offs auditor (`link`, X2-): every email either side gets in a
 * busy first week, each followed on a fresh device. Measures; asserts almost nothing about product behaviour (soft notes).
 *
 * One site with three jobs (posted from a "laptop", email read on a "phone", the 6-digit code typed on the laptop, one job
 * never opened until its 24-hour reminder), seven more sites with one job each (so each company has ten fitting jobs), and
 * five approved companies: alder (every job email), birch (only jobs that fit its offer, daily digest), cedar (only jobs
 * that fit, no offer), dogwood (every job email, unsubscribes from the first), elm (every job email; never answers the
 * site's request). Timers are driven with the harness's sweeps at a given time (audit-only route `audit-sweep` added in
 * this worktree), never by waiting.
 *
 * Synthetic only: sites `site-link2-<n>-<stamp>@example.test`, companies `ops-<tag>@<word>-robotics.example.test`,
 * client addresses 10.23.x.y. Evidence: /home/user/Blueprint-WebApp/qa-2026-11-30-audit2/link/ (runs/, outbox/, screens/).
 * Run with QA_EVIDENCE_DIR pointing at that folder (qa-g-lib makes its subfolders there).
 */
import { test, expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, csrf, expiredOwnerToken, firestoreDoc, jobRecord, localOnly, outbox, type Company } from "../helpers/journey";
import { answer, approvedCompany, audit, companyCall, describedBody, findAll, introduce, linksOf, local, offerBody, outboxAll, publishOffer,
  requestOffer, siteStatus, tokenOf, withdraw, type Approved, type Row } from "./qa-g-lib";

const EV = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/link";
for (const dir of ["runs", "outbox", "screens"]) fs.mkdirSync(path.join(EV, dir), { recursive: true });
const stamp = String(Date.now());
const tag = stamp.slice(-6).replace(/\d/g, d => "abcdefghij"[Number(d)]);
const DAY = 86_400_000;
const T0 = Date.now();
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(EV, "runs", name), JSON.stringify(data, null, 2));
const dump = (name: string, rows: unknown) => fs.writeFileSync(path.join(EV, "outbox", `${name}.json`), JSON.stringify(rows, null, 2));
const missing: string[] = [];
const notes: Record<string, unknown> = {};
const errors: Array<Record<string, unknown>> = [];
const note = (key: string, value: unknown) => { notes[key] = value; save("notes.json", { notes, errors, missing }); };

let ipN = 0;
const nextIp = () => { ipN += 1; return `10.23.${Math.floor(ipN / 200) + 1}.${(ipN % 200) + 10}`; };
function company(word: string, index: number): Company {
  const Word = word[0].toUpperCase() + word.slice(1);
  return { email: `ops-${tag}@${word}-robotics.example.test`, name: `${Word} Robotics ${tag}`, website: `https://${word}-robotics.example.test`,
    contact: `Riley ${Word}son`, password: "audit2-link-company-pass", ip: `10.23.200.${index + 10}` };
}

type Site = { label: string; email: string; ip: string; requestId: string; token: string; emailed?: string; code?: string };
async function post(request: APIRequestContext, label: string, email: string, task: string, ip = nextIp()): Promise<Site> {
  const response = await request.post(`${ORIGIN}/api/inbound-request`, { headers: { ...await csrf(request), "X-Forwarded-For": ip,
    "Content-Type": "application/json" }, data: describedBody({ email, task }) });
  const text = await response.text();
  expect(response.status(), text).toBeLessThan(300);
  const body = JSON.parse(text);
  return { label, email, ip, requestId: String(body.requestId), token: tokenOf(body.captureUrl)! };
}
// Stress test 3 (2026-12-01): the first email now opens "Your code: 123 456." (S2-2, X2-9); the reminder keeps "enter this code".
const codeOf = (body: string) => { const first = /Your code: (\d{3}) (\d{3})\./.exec(body); return first ? `${first[1]}${first[2]}` : /enter this code: (\d{6})/.exec(body)?.[1] ?? null; };
const ownerLinkOf = (body: string) => linksOf(body).find(url => url.includes("/capture-upload/")) ?? null;

/** Every row's words, kept before a delivery pass clears them. */
const words = new Map<string, Row>();
async function snapshot(request: APIRequestContext) {
  const rows = await outboxAll(request);
  for (const row of rows) if (row.body && !words.has(row.id)) words.set(row.id, row);
  return rows;
}
/** What was handed to the (scripted) provider, by address, in order. */
const delivered: Array<{ to: string; subject: string; key: string | null; at: number; simDay: number }> = [];
let simDay = 0;
async function deliver(request: APIRequestContext, passes = 4) {
  await snapshot(request);
  const out: Array<{ to: string[]; subject: string; idempotencyKey?: string | null }> = [];
  for (let pass = 0; pass < passes; pass++) {
    const response = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
    const body = await response.json() as { sent?: Array<{ to: string[]; subject: string; idempotencyKey?: string | null }> };
    out.push(...(body.sent ?? []));
    if (!body.sent?.length) break;
  }
  for (const mail of out) for (const to of mail.to) delivered.push({ to: to.toLowerCase(), subject: mail.subject, key: mail.idempotencyKey ?? null, at: Date.now(), simDay });
  return out;
}
const sweep = async (request: APIRequestContext, name: string, atMs: number) => {
  const response = await request.post(`${ORIGIN}/api/reliability/audit-sweep?name=${name}&atMs=${atMs}`);
  return { status: response.status(), body: await response.json().catch(() => null) };
};
const harness = async (request: APIRequestContext, route: string) => {
  const response = await request.post(`${ORIGIN}/api/reliability/${route}`);
  return { status: response.status(), body: await response.json().catch(() => null) };
};
/** Move one outbox row's due time to now (the emulator's REST API), as the 15-minute window ending would. */
async function dueNow(request: APIRequestContext, id: string) {
  const url = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/captureOutbox/${encodeURIComponent(id)}?updateMask.fieldPaths=nextAttemptAtMs`;
  const response = await request.patch(url, { headers: { Authorization: "Bearer owner" }, data: { fields: { nextAttemptAtMs: { integerValue: String(Date.now() - 1000) } } } });
  return response.status();
}
const brief = (row: Row) => ({ kind: row.kind, status: row.status, to: row.to.replace(/^[^@]+/, "*"), subject: row.subject,
  body: row.body.replace(/https?:\/\/\S+/g, url => { try { const u = new URL(url); return `<${u.pathname.replace(/\/capture-upload\/[^/?#]+/, "/capture-upload/<t>").replace(/\/your-jobs\/[^/?#]+/, "/your-jobs/<t>")}${u.search ? "?<q>" : ""}${u.hash}>`; } catch { return "<url>"; } })
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g, "<email>"), id: row.id.replace(/[a-f0-9]{64}/g, "<co>") });

async function device(browser: Browser, ip: string, width: 390 | 1280): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: 1,
    extraHTTPHeaders: { "X-Forwarded-For": ip } });
  await localOnly(context, missing);
  await context.addInitScript(firestore => { Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } }); }, FIRESTORE_EMULATOR);
  return { context, page: await context.newPage() };
}
const settle = async (page: Page, ms = 1_500) => { await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined); await page.waitForTimeout(ms); };
const shot = (page: Page, name: string, full = false) => page.screenshot({ path: path.join(EV, "screens", name), fullPage: full }).catch(() => undefined);
const textOf = async (page: Page) => (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").trim();
const where = (page: Page) => { const u = new URL(page.url()); return u.pathname.replace(/\/capture-upload\/[^/?#]+/, "/capture-upload/<t>").replace(/\/your-jobs\/[^/?#]+/, "/your-jobs/<t>") + (u.search ? "?<q>" : "") + u.hash; };
/** Where something sits on the page (px from the top of the document) and whether it is in the first screen. */
async function position(page: Page, locator: ReturnType<Page["locator"]>) {
  const box = await locator.first().boundingBox().catch(() => null);
  if (!box) return null;
  const scrollY = await page.evaluate(() => window.scrollY);
  const vh = page.viewportSize()?.height ?? 0;
  return { topOnPage: Math.round(box.y + scrollY), inFirstScreenAfterLanding: box.y >= 0 && box.y < vh, scrollY: Math.round(scrollY) };
}
/** Open a link from an email on a fresh device, screenshot, and say where it landed. */
async function openFresh(browser: Browser, label: string, url: string, ip: string, width: 390 | 1280, then?: (page: Page) => Promise<Record<string, unknown>>) {
  const { context, page } = await device(browser, ip, width);
  const out: Record<string, unknown> = {};
  try {
    const response = await page.goto(local(url)).catch(() => null);
    await settle(page);
    out.status = response?.status() ?? null;
    out.landed = where(page);
    out.h1 = await page.locator("h1").first().innerText().catch(() => null);
    out.first = (await textOf(page)).slice(0, 400);
    await shot(page, `${label}-${width}.png`);
    if (then) Object.assign(out, await then(page));
  } catch (error) { out.error = String(error).slice(0, 400); }
  await context.close();
  return out;
}

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000, navigationTimeout: 45_000 });

test("hand-offs round 2: a busy first week for a site with three jobs and companies with ten fitting jobs", async ({ request, browser }) => {
  test.setTimeout(1_500_000);
  const step = async (name: string, run: () => Promise<unknown>) => {
    const t = Date.now();
    try { note(name, { ms: 0, ...(await run() as object ?? {}), tookMs: Date.now() - t }); }
    catch (error) { errors.push({ name, error: String(error).slice(0, 800) }); note(name, { error: String(error).slice(0, 400) }); }
  };

  // ------------------------------------------------------------------ companies
  const cos: Record<string, Approved> = {};
  for (const [index, word] of ["alder", "birch", "cedar", "dogwood", "elm"].entries()) cos[word] = await approvedCompany(request, company(word, index));
  const { alder: A, birch: B, cedar: C, dogwood: D, elm: E } = cos;
  for (const co of [A, B, D, E]) expect((await publishOffer(request, co)).status).toBe(200);
  // Settings' PATCH answers 403 workspace_setup_required for an account made in the Auth emulator (no workspace profile), so
  // the choice Settings would save is written where the send reads it (`companyJobEmailChoice`: the access record's own
  // `updatePreferences` when no account is linked), with source "settings", as Settings saves it.
  const prefs = async (co: Approved, body: Record<string, unknown>) => {
    const v = (value: unknown): Record<string, unknown> => typeof value === "boolean" ? { booleanValue: value } : { stringValue: String(value) };
    const fields = { ...body, source: "settings", updatedAtIso: new Date().toISOString(), version: "optional-updates-v3" };
    const url = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/robotTeamAccess/${co.companyId}?updateMask.fieldPaths=updatePreferences`;
    const response = await request.patch(url, { headers: { Authorization: "Bearer owner" }, data: { fields: { updatePreferences: { mapValue: {
      fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, v(value)])) } } } } });
    return { status: response.status(), body: (await response.text()).slice(0, 120) };
  };
  note("company settings", { birch: await prefs(B, { newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_offer", jobEmailDigest: true }),
    cedar: await prefs(C, { newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_offer", jobEmailDigest: false }) });
  await deliver(request);
  const companyAddr = new Map(Object.entries(cos).map(([word, co]) => [co.email.toLowerCase(), word]));

  // ------------------------------------------------------------------ the site: three jobs from a laptop
  const siteEmail = `site-link2-1-${stamp}@example.test`;
  const laptopIp = nextIp();
  const tasks = ["Pick up each sealed carton from the end of the conveyor and place it on the cart.",
    "Pick up each tote from the shelf and place it on the conveyor.",
    "Pick up each bag from the bin and place it in the box."];
  const s1 = await post(request, "job1", siteEmail, tasks[0], laptopIp);
  const s2 = await post(request, "job2", siteEmail, tasks[1], laptopIp);
  const s3 = await post(request, "job3", siteEmail, tasks[2], laptopIp);
  const mine = [s1, s2, s3];
  await snapshot(request);
  for (const site of mine) {
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "task_received");
    site.emailed = tokenOf(ownerLinkOf(row?.body ?? "")) ?? undefined;
    site.code = codeOf(row?.body ?? "") ?? undefined;
    note(`email: ${site.label} task_received`, row ? brief({ ...row, id: row.idempotencyKey, requestId: site.requestId, replyTo: null, lastError: null, attempts: 0 }) : null);
  }
  dump("site-job-link-emails", mine.map(site => ({ label: site.label, hasCode: Boolean(site.code), hasLink: Boolean(site.emailed) })));

  // The laptop's page right after posting (the posting tab), both widths.
  await step("laptop: posting tab of job 1 (before any proof)", async () => {
    const out: Record<string, unknown> = {};
    for (const width of [1280, 390] as const) {
      const { context, page } = await device(browser, laptopIp, width);
      await page.goto(`${ORIGIN}/capture-upload/${s1.token}`);
      await settle(page, 2_500);
      await shot(page, `x01-laptop-posted-job1-${width}.png`);
      await shot(page, `x01-laptop-posted-job1-full-${width}.png`, true);
      const codeField = page.getByLabel(/6-digit code/i);
      out[`w${width}`] = { codeField: await position(page, codeField), sendAgain: await position(page, page.getByRole("button", { name: /Send it again/i })),
        text: (await textOf(page)).slice(0, 700) };
      await context.close();
    }
    return out;
  });

  // The laptop types the code from the email it read on its phone (UI), then presses nothing else yet.
  let laptop!: { context: BrowserContext; page: Page };
  await step("laptop: types the 6-digit code from the email (job 1)", async () => {
    laptop = await device(browser, laptopIp, 1280);
    await laptop.page.goto(`${ORIGIN}/capture-upload/${s1.token}`);
    await settle(laptop.page, 2_000);
    const t = Date.now();
    await laptop.page.getByLabel(/6-digit code/i).first().fill(s1.code ?? "000000");
    await laptop.page.getByRole("button", { name: "Use code" }).first().click();
    await laptop.page.waitForTimeout(2_500);
    await shot(laptop.page, "x02-laptop-code-accepted-1280.png");
    let sentAfterMs: number | null = null;
    for (let i = 0; i < 40; i++) { if ((await jobRecord(request, s1.requestId)).sends.length) { sentAfterMs = Date.now() - t; break; } await new Promise(r => setTimeout(r, 250)); }
    const record = await jobRecord(request, s1.requestId);
    return { listed: record.access, sends: record.sends.length, sentAfterMs, text: (await textOf(laptop.page)).slice(0, 600) };
  });

  // The phone opens the emailed link of job 1 (the request context is the phone for later presses).
  await step("phone: opens job 1's emailed link", async () => {
    const shotOut = await openFresh(browser, "x03-phone-emailed-link-job1", `${ORIGIN}/capture-upload/${s1.emailed}`, laptopIp, 390);
    expect((await request.get(`${ORIGIN}/api/site-task-brief/${s1.emailed}/status`, { headers: { "X-Forwarded-For": laptopIp } })).status()).toBe(200);
    return shotOut;
  });
  // Job 2 by the same, now proven, address: listed without opening its own link?
  await step("job 2 (same address, already proven on job 1): listed before its own link is opened?", async () => {
    await harness(request, "auto-send");
    const record = await jobRecord(request, s2.requestId);
    return { listed: record.access, sends: record.sends.length, emailSubject: words.get(`${s2.requestId}:task_received`)?.subject ?? null };
  });
  await step("job 2: opened from its emailed link on the phone", async () => {
    expect((await request.get(`${ORIGIN}/api/site-task-brief/${s2.emailed}/status`, { headers: { "X-Forwarded-For": laptopIp } })).status()).toBe(200);
    await harness(request, "auto-send");
    return { listed: (await jobRecord(request, s2.requestId)).access };
  });
  // Job 3: "Send it again" pressed from its posting tab, then never opened until the 24-hour reminder.
  await step("job 3: Send it again (posting tab)", async () => {
    const tab: Record<string, unknown> = {};
    for (const width of [390, 1280] as const) {
      const { context, page } = await device(browser, laptopIp, width);
      await page.goto(`${ORIGIN}/capture-upload/${s3.token}`); await settle(page, 2_500);
      await shot(page, `x03b-laptop-posted-job3-no-email-${width}.png`);
      tab[`w${width}`] = (await textOf(page)).slice(0, 500);
      await context.close();
    }
    const doc = await firestoreDoc(request, `inboundRequests/${s3.requestId}`);
    tab.reminderDueInH = doc ? Math.round((Number(doc.job_link_reminder_due_at_ms) - Date.now()) / 3600_000) : null;
    tab.firstEmailRows = (await outbox(request, s3.requestId)).map(row => ({ kind: row.kind, status: row.status }));
    note("job 3: posting tab while its first email was held", tab);
    const response = await request.post(`${ORIGIN}/api/site-task-brief/${s3.token}/link-email`, { headers: { ...await csrf(request), "X-Forwarded-For": laptopIp } });
    await new Promise(r => setTimeout(r, 1500));
    const rows = await outbox(request, s3.requestId);
    return { status: response.status(), rows: rows.map(row => ({ kind: row.kind, status: row.status, subject: row.subject, key: row.idempotencyKey.replace(s3.requestId, "<job3>") })) };
  });
  await deliver(request);

  // ------------------------------------------------------------------ seven more sites (jobs 4..10)
  const others: Site[] = [];
  const otherTasks = ["Pick up each part from the tray and place it on the rack.", "Pick up each box from the pallet and place it on the conveyor.",
    "Pick up each case from the conveyor and place it on the pallet.", "Pick up each tray from the cart and place it on the shelf.",
    "Pick up each carton from the table and place it in the bin.", "Pick up each pouch from the bin and place it on the belt.",
    "Pick up each kit from the shelf and place it on the cart."];
  for (const [index, task] of otherTasks.entries()) {
    const site = await post(request, `job${index + 4}`, `site-link2-${index + 2}-${stamp}@example.test`, task);
    const row = (await outbox(request, site.requestId)).find(item => item.kind === "task_received");
    site.emailed = tokenOf(ownerLinkOf(row?.body ?? "")) ?? undefined;
    expect((await request.get(`${ORIGIN}/api/site-task-brief/${site.emailed}/status`, { headers: { "X-Forwarded-For": site.ip } })).status()).toBe(200);
    others.push(site);
  }
  await harness(request, "auto-send");
  await snapshot(request);
  // The 24-hour reminder for job 3 (its first email and the Send-it-again never opened).
  await step("job 3: link reminder sweep at +23 h, +24 h 1 min, +49 h", async () => {
    const posted = T0;
    const out = { at23h: await sweep(request, "link-reminders", posted + 23 * 3600_000), at24h: await sweep(request, "link-reminders", posted + DAY + 60_000),
      at49h: await sweep(request, "link-reminders", posted + 49 * 3600_000) };
    await snapshot(request);
    const rows = (await outbox(request, s3.requestId)).map(row => ({ kind: row.kind, status: row.status, subject: row.subject }));
    const reminder = [...words.values()].find(row => row.requestId === s3.requestId && row.kind === "job_link_reminder");
    return { ...out, rows, reminder: reminder ? brief(reminder) : null };
  });
  simDay = 1;
  await step("job 3: the reminder's link opened on the phone", async () => {
    const reminder = [...words.values()].find(row => row.requestId === s3.requestId && row.kind === "job_link_reminder");
    if (!reminder) return { reminder: null };
    const link = ownerLinkOf(reminder.body)!;
    const out = await openFresh(browser, "x04-phone-reminder-link-job3", link, laptopIp, 390);
    expect((await request.get(`${ORIGIN}/api/site-task-brief/${tokenOf(link)}/status`, { headers: { "X-Forwarded-For": laptopIp } })).status()).toBe(200);
    s3.emailed = tokenOf(link)!;
    await harness(request, "auto-send");
    return { ...out, listed: (await jobRecord(request, s3.requestId)).access, sends: (await jobRecord(request, s3.requestId)).sends.length };
  });
  await snapshot(request);
  const jobs = [s1, s2, s3, ...others];
  note("jobs listed", await Promise.all(jobs.map(async site => ({ label: site.label, ...(await jobRecord(request, site.requestId)).access }))));

  // ------------------------------------------------------------------ new-job emails, by company choice
  const newJobRows = [...words.values()].filter(row => row.kind === "robot_team_new_task");
  note("new-job rows per company (before digest sweep)", Object.fromEntries(Object.entries(cos).map(([word, co]) => [word,
    newJobRows.filter(row => row.to.toLowerCase() === co.email.toLowerCase()).map(row => row.subject)])));
  const alderFirst = newJobRows.find(row => row.to.toLowerCase() === A.email.toLowerCase() && row.requestId === s1.requestId);
  const cedarAny = newJobRows.find(row => row.to.toLowerCase() === C.email.toLowerCase());
  note("email: new job (alder, job 1)", alderFirst ? brief(alderFirst) : null);
  note("email: new job (cedar, fits only, no offer)", cedarAny ? brief(cedarAny) : null);
  await deliver(request);

  // dogwood unsubscribes from its first new-job email (browser, confirm page).
  await step("dogwood: unsubscribe from the first new-job email", async () => {
    const first = newJobRows.find(row => row.to.toLowerCase() === D.email.toLowerCase());
    const unsub = first ? linksOf(first.body).find(url => url.includes("unsubscribe")) : undefined;
    if (!unsub) return { unsub: null };
    const { context, page } = await device(browser, D.ip, 390);
    await page.goto(local(unsub)); await settle(page);
    await shot(page, "x05-unsubscribe-before-390.png");
    const before = (await textOf(page)).slice(0, 300);
    await page.getByRole("button", { name: /unsubscribe/i }).first().click().catch(error => errors.push({ name: "unsubscribe", error: String(error) }));
    await settle(page);
    await shot(page, "x05-unsubscribe-after-390.png");
    const after = (await textOf(page)).slice(0, 300);
    await context.close();
    return { before, after };
  });

  // birch's digest: the day is over (sweep "tomorrow").
  let digestRow: Row | undefined;
  await step("birch: daily digest sweep (today, then tomorrow)", async () => {
    const today = await sweep(request, "job-digests", Date.now());
    const tomorrow = await sweep(request, "job-digests", Date.parse(new Date().toISOString().slice(0, 10) + "T00:05:00Z") + DAY);
    await snapshot(request);
    // Stress test 3 (2026-12-01): the digest by its own id (`jobDigestKey`). Run after another spec in the same emulator
    // day, birch's first row is the open-jobs email ("Jobs on Blueprint you can open now"), of the same kind.
    digestRow = [...words.values()].find(row => row.id.startsWith("robot_team_job_digest:") && row.to.toLowerCase() === B.email.toLowerCase());
    const held = await firestoreDoc(request, `companyJobDigests/${B.companyId}:${new Date().toISOString().slice(0, 10)}`);
    return { today, tomorrow, digest: digestRow ? { ...brief(digestRow), links: linksOf(digestRow.body).length, bodyChars: digestRow.body.length } : null,
      held: held ? { status: held.status, jobs: Array.isArray(held.jobs) ? held.jobs.length : null, more: held.more } : null,
      digestDueUtc: new Date(Date.parse(new Date().toISOString().slice(0, 10) + "T00:00:00Z") + DAY).toISOString() };
  });
  if (digestRow) dump("digest-birch", brief(digestRow));
  // One job of the ten is withdrawn after the digest was queued and before it goes.
  await step("job 10 withdrawn between the digest's queueing and its delivery", async () => {
    const last = others[others.length - 1];
    const out = await withdraw(request, last.emailed!);
    const sent = await deliver(request);
    const digest = digestRow ? (await outboxAll(request)).find(row => row.id === digestRow!.id) : null;
    return { withdraw: out.status, digestAfter: digest ? { status: digest.status, lastError: digest.lastError } : null,
      birchGot: sent.filter(mail => mail.to.some(to => to.toLowerCase() === B.email.toLowerCase())).map(mail => mail.subject),
      withdrawalRows: [...words.values()].filter(row => row.kind === "job_withdrawn_company" && row.requestId === last.requestId)
        .map(row => companyAddr.get(row.to.toLowerCase()) ?? "other") };
  });
  await step("birch: a digest link, opened on a phone (job 1) and a second one (job 2)", async () => {
    if (!digestRow) return { digest: null };
    const jobLinks = linksOf(digestRow.body).filter(url => url.includes("/jobs/"));
    const press = async (page: Page) => {
      const button = page.getByRole("button", { name: "Sign in", exact: true });
      const visible = await button.isVisible().catch(() => false);
      if (visible) { await button.click(); await settle(page, 2_500); }
      await shot(page, `x06-digest-link-after-press-${page.viewportSize()?.width}.png`);
      return { pressed: visible, after: where(page), h1After: await page.locator("h1").first().innerText().catch(() => null),
        responseForm: await position(page, page.getByRole("form", { name: "Your response" })) };
    };
    return { links: jobLinks.length, first: await openFresh(browser, "x06-digest-link", jobLinks[0], B.ip, 390, press),
      second: await openFresh(browser, "x06b-digest-link-2", jobLinks[1], B.ip, 1280, press) };
  });

  // ------------------------------------------------------------------ company job links: used, renewed, forwarded
  await step("alder: job 1 link on the phone, then the same email on the laptop (used), renewed", async () => {
    if (!alderFirst) return { alder: null };
    const link = linksOf(alderFirst.body).find(url => url.includes("/jobs/"))!;
    const phone = await openFresh(browser, "x07-alder-newjob-phone", link, A.ip, 390, async page => {
      const button = page.getByRole("button", { name: "Sign in", exact: true });
      const before = { h1: await page.locator("h1").first().innerText().catch(() => null), button: await position(page, button) };
      await button.click(); await settle(page, 2_500);
      await shot(page, "x07-alder-newjob-phone-after-390.png");
      return { before, after: where(page), responseForm: await position(page, page.getByRole("form", { name: "Your response" })) };
    });
    const t = Date.now();
    const laptopOut = await openFresh(browser, "x08-alder-newjob-laptop-used", link, A.ip, 1280, async page => {
      await page.getByRole("button", { name: "Sign in", exact: true }).click().catch(() => undefined);
      await settle(page, 2_500);
      await shot(page, "x08-alder-newjob-laptop-used-after-1280.png");
      const used = { h1: await page.locator("h1").first().innerText().catch(() => null), text: (await textOf(page)).slice(0, 400) };
      await page.getByRole("button", { name: "Email me a new sign-in link" }).click().catch(error => errors.push({ name: "renew", error: String(error) }));
      await page.waitForTimeout(2_000);
      await shot(page, "x08-alder-renew-asked-1280.png");
      return { used, status: await page.getByRole("status").first().innerText().catch(() => null) };
    });
    await snapshot(request);
    const renewal = [...words.values()].filter(row => row.kind === "robot_team_sign_in_link" && row.to.toLowerCase() === A.email.toLowerCase()).pop();
    const renewedLink = renewal ? linksOf(renewal.body).find(url => url.includes("link=")) : undefined;
    const renewed = renewedLink ? await openFresh(browser, "x09-alder-renewed-link", renewedLink, A.ip, 1280, async page => {
      const button = page.getByRole("button", { name: "Sign in with this link" });
      const before = await position(page, button);
      await button.click().catch(() => undefined);
      await settle(page, 3_000);
      await shot(page, "x09-alder-renewed-after-1280.png");
      return { before, after: where(page), responseForm: await position(page, page.getByRole("form", { name: "Your response" })) };
    }) : null;
    return { phone, laptop: laptopOut, renewalEmail: renewal ? brief(renewal) : null, renewalQueuedMs: Date.now() - t, renewed };
  });
  await step("elm: job 2 link forwarded to a colleague who opens it first", async () => {
    const elmRow = newJobRows.find(row => row.to.toLowerCase() === E.email.toLowerCase() && row.requestId === s2.requestId);
    if (!elmRow) return { elm: null };
    const link = linksOf(elmRow.body).find(url => url.includes("/jobs/"))!;
    const colleague = await openFresh(browser, "x10-forwarded-colleague", link, "10.23.250.77", 390, async page => {
      await page.getByRole("button", { name: "Sign in", exact: true }).click().catch(() => undefined);
      await settle(page, 2_500);
      await shot(page, "x10-forwarded-colleague-after-390.png");
      const after = where(page);
      // Signed in as elm: its own offer's "Send my offer" shows on the job page.
      return { after, responseForm: await position(page, page.getByRole("form", { name: "Your response" })),
        actsAsElm: await page.getByRole("button", { name: "Send my offer" }).first().isVisible().catch(() => false) };
    });
    const owner = await openFresh(browser, "x10-forwarded-owner-second", link, E.ip, 390, async page => {
      await page.getByRole("button", { name: "Sign in", exact: true }).click().catch(() => undefined);
      await settle(page, 2_500);
      return { h1: await page.locator("h1").first().innerText().catch(() => null) };
    });
    return { colleague, owner };
  });

  // ------------------------------------------------------------------ hand-off timing on job 1
  const aliases = async (site: Site) => ((await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases ?? {}) as Record<string, string>;
  const pollSite = async (site: Site, test: (body: any) => boolean) => {
    const t = Date.now();
    for (let i = 0; i < 60; i++) { if (test((await siteStatus(request, site.emailed!)).body)) return Date.now() - t; await new Promise(r => setTimeout(r, 250)); }
    return null;
  };
  let tAnswer = 0;
  await step("alder applies on job 1: site page and email", async () => {
    const before = new Set((await outboxAll(request)).map(row => row.id));
    tAnswer = Date.now();
    const status = (await answer(request, A, s1.requestId, "interested", "We move sealed cartons from conveyors to carts at several sites.")).status;
    const pressMs = Date.now() - tAnswer;
    const seenMs = await pollSite(s1, body => findAll(body, "canIntroduce").some(item => item.canIntroduce === true));
    const rows = (await outboxAll(request)).filter(row => !before.has(row.id));
    return { status, pressMs, siteSeesItAfterMs: seenMs, queued: rows.map(brief) };
  });
  await step("cedar asks a question, dogwood says not a fit, within the window", async () => {
    const before = new Set((await outboxAll(request)).map(row => row.id));
    const q = (await answer(request, C, s1.requestId, "needs_something", "How heavy is the heaviest carton, and how many per hour?")).status;
    const t = Date.now();
    const seenMs = await pollSite(s1, body => JSON.stringify(body).includes("How heavy is the heaviest carton"));
    const d = (await answer(request, D, s1.requestId, "declined", "We do not work with conveyors of this height.")).status;
    const rows = await outboxAll(request);
    const fresh = rows.filter(row => !before.has(row.id));
    const digest = rows.find(row => row.requestId === s1.requestId && /:company_answered:digest-/.test(row.id));
    const doc = digest ? await firestoreDoc(request, `captureOutbox/${encodeURIComponent(digest.id)}`) : null;
    return { q, d, questionOnSitePageAfterMs: seenMs, queued: fresh.map(brief),
      digest: digest ? { ...brief(digest), dueInMin: doc ? Math.round((Number(doc.nextAttemptAtMs) - Date.now()) / 60_000) : null } : null, sinceFirstMs: Date.now() - tAnswer + 0 * t };
  });
  await step("delivery now: what the site gets at once, and what waits", async () => {
    const sent = await deliver(request);
    return { toSite: sent.filter(mail => mail.to.some(to => to.toLowerCase() === siteEmail)).map(mail => mail.subject) };
  });
  await step("15 minutes later: the answers digest", async () => {
    const digest = (await outboxAll(request)).find(row => row.requestId === s1.requestId && /:company_answered:digest-/.test(row.id));
    if (!digest) return { digest: null };
    const patched = await dueNow(request, digest.id);
    await snapshot(request);
    const sent = await deliver(request);
    return { patched, words: words.get(digest.id) ? brief(words.get(digest.id)!) : null, toSite: sent.filter(mail => mail.to.some(to => to.toLowerCase() === siteEmail)).map(mail => mail.subject) };
  });
  // Every site email so far, opened on the phone: where it lands and where the thing it asks for sits.
  await step("site emails about answers: landing on the phone", async () => {
    const siteRows = [...words.values()].filter(row => row.requestId === s1.requestId && row.to.toLowerCase() === siteEmail && row.kind === "company_answered");
    const out: Record<string, unknown> = {};
    for (const [index, row] of siteRows.entries()) {
      const link = ownerLinkOf(row.body);
      if (!link) continue;
      out[row.subject] = { link: brief(row).body.split("\n").pop(), w390: await openFresh(browser, `x11-site-answer-${index}`, link, laptopIp, 390, async page => ({
        accept: await position(page, page.getByRole("button", { name: /^Accept/ })), reply: await position(page, page.getByText(/^Reply/).first()) })) };
    }
    return out;
  });

  // The site asks elm for its offer; elm never answers.
  let tRequest = 0;
  await step("site presses Request this deployment (elm) on job 1", async () => {
    const before = new Set((await outboxAll(request)).map(row => row.id));
    tRequest = Date.now();
    const pressed = await requestOffer(request, s1.emailed!, E.name);
    let seenMs: number | null = null;
    for (let i = 0; i < 40; i++) {
      const view = (await companyCall(request, E, "GET", `/api/site-worlds/jobs/${s1.requestId}`)).body;
      if (JSON.stringify(view?.item?.pilotRequest ?? view).includes("requested")) { seenMs = Date.now() - tRequest; break; }
      await new Promise(r => setTimeout(r, 250));
    }
    const rows = (await outboxAll(request)).filter(row => !before.has(row.id));
    return { status: pressed.status, companySeesItAfterMs: seenMs, queued: rows.map(brief) };
  });
  await step("site answers cedar's question; site presses Accept beside alder", async () => {
    const before = new Set((await outboxAll(request)).map(row => row.id));
    const reply = await firestoreDoc(request, `inboundRequests/${s1.requestId}/robotTeamInterest/${C.companyId}`);
    const answered = await request.post(`${ORIGIN}/api/site-task-brief/${s1.emailed}/clarifications`, { headers: await csrf(request),
      data: { alias: (await aliases(s1))[C.companyId], questionId: reply?.questionId, answer: "About nine kilos at most, about two hundred an hour." } });
    const t = Date.now();
    let cedarSeesMs: number | null = null;
    for (let i = 0; i < 40; i++) {
      const view = (await companyCall(request, C, "GET", `/api/site-worlds/jobs/${s1.requestId}`)).body;
      if (JSON.stringify(view).includes("About nine kilos")) { cedarSeesMs = Date.now() - t; break; }
      await new Promise(r => setTimeout(r, 250));
    }
    const accepted = await introduce(request, s1.emailed!, (await aliases(s1))[A.companyId]);
    const rows = (await outboxAll(request)).filter(row => !before.has(row.id));
    await snapshot(request);
    return { answered: answered.status(), cedarSeesAnswerAfterMs: cedarSeesMs, accept: accepted.status, queued: rows.map(brief) };
  });
  await deliver(request);
  await step("introduction emails: links followed on fresh devices", async () => {
    const intro = [...words.values()].filter(row => row.requestId === s1.requestId && /introduction_made/.test(row.kind));
    const out: Record<string, unknown> = {};
    for (const row of intro) {
      const toCo = companyAddr.has(row.to.toLowerCase());
      const link = linksOf(row.body).find(url => /\/jobs\/|capture-upload|sign-in/.test(url));
      out[`${row.kind}:${row.subject.replace(/Robotics \w+/, "Robotics <tag>")}`] = { email: brief(row), open: link ? await openFresh(browser, `x12-${row.kind}`, link, toCo ? A.ip : laptopIp, 390,
        async page => {
          const button = page.getByRole("button", { name: "Sign in", exact: true });
          const visible = await button.isVisible().catch(() => false);
          if (visible) { await button.click(); await settle(page, 2_500); await shot(page, `x12-${row.kind}-after-390.png`); }
          return { pressed: visible, after: where(page), h1After: await page.locator("h1").first().innerText().catch(() => null) };
        }) : null };
    }
    return out;
  });

  // ------------------------------------------------------------------ waits: request reminder and end; application reminders
  simDay = 3;
  await step("elm's unanswered request: sweeps at +3 d and +14 d", async () => {
    const at3 = await sweep(request, "pilot-waits", tRequest + 3 * DAY + 60_000);
    await snapshot(request);
    const reminder = [...words.values()].find(row => row.kind === "pilot_request_reminder" && row.to.toLowerCase() === E.email.toLowerCase());
    const opened = reminder ? await openFresh(browser, "x13-elm-request-reminder", linksOf(reminder.body).find(url => url.includes("/jobs/"))!, E.ip, 390, async page => {
      await page.getByRole("button", { name: "Sign in", exact: true }).click().catch(() => undefined);
      await settle(page, 2_500);
      await shot(page, "x13-elm-request-reminder-after-390.png");
      return { after: where(page), confirm: await position(page, page.getByRole("button", { name: /^Confirm/ })) };
    }) : null;
    await deliver(request);
    simDay = 14;
    const before = new Set((await outboxAll(request)).map(row => row.id));
    const at14 = await sweep(request, "pilot-waits", tRequest + 14 * DAY + 60_000);
    const card = (await siteStatus(request, s1.emailed!)).body?.companyStatus?.pilotOffers?.offers?.find((offer: any) => offer.company?.name === E.name);
    const fresh = (await outboxAll(request)).filter(row => !before.has(row.id));
    const elmView = (await companyCall(request, E, "GET", `/api/site-worlds/jobs/${s1.requestId}`)).body?.item?.pilotRequest ?? null;
    return { at3, reminder: reminder ? brief(reminder) : null, opened, at14, siteCard: card?.request ?? null, emailsQueuedAtEnd: fresh.map(brief), elmView };
  });
  simDay = 3;
  const s4 = others[0], s5 = others[1];
  await step("application reminders: job 4 (alder applies, site silent); job 5 (alder applies, site answers cedar's question)", async () => {
    const t = Date.now();
    await answer(request, A, s4.requestId, "interested", "We pick parts from trays today.");
    await answer(request, A, s5.requestId, "interested", "We move boxes from pallets today.");
    await answer(request, C, s5.requestId, "needs_something", "How many boxes are on one pallet?");
    await new Promise(r => setTimeout(r, 2000));
    const reply = await firestoreDoc(request, `inboundRequests/${s5.requestId}/robotTeamInterest/${C.companyId}`);
    const answered = await request.post(`${ORIGIN}/api/site-task-brief/${s5.emailed}/clarifications`, { headers: await csrf(request),
      data: { alias: (await aliases(s5))[C.companyId], questionId: reply?.questionId, answer: "About forty boxes on one pallet." } });
    await deliver(request);
    const before = new Set((await outboxAll(request)).map(row => row.id));
    const at2 = await sweep(request, "application-reminders", t + 2 * DAY);
    const at3 = await sweep(request, "application-reminders", t + 3 * DAY + 60_000);
    const at10 = await sweep(request, "application-reminders", t + 10 * DAY);
    await snapshot(request);
    const fresh = (await outboxAll(request)).filter(row => !before.has(row.id));
    const reminder = [...words.values()].find(row => row.kind === "site_application_reminder" && row.requestId === s4.requestId);
    const landing = reminder ? await openFresh(browser, "x14-site-application-reminder", ownerLinkOf(reminder.body)!, s4.ip, 390, async page => ({
      accept: await position(page, page.getByRole("button", { name: /^Accept/ })) })) : null;
    const landing1280 = reminder ? await openFresh(browser, "x14-site-application-reminder", ownerLinkOf(reminder.body)!, s4.ip, 1280, async page => ({
      accept: await position(page, page.getByRole("button", { name: /^Accept/ })) })) : null;
    return { answeredJob5: answered.status(), at2, at3, at10, queued: fresh.map(brief), job5Reminder: fresh.some(row => row.requestId === s5.requestId),
      reminder: reminder ? brief(reminder) : null, landing, landing1280 };
  });
  await deliver(request);

  // ------------------------------------------------------------------ lost link: "Email me links to my jobs"; an expired link
  simDay = 4;
  await step("lost link: /sign-in, the one box (Email me a link), on a fresh phone", async () => {
    const { context, page } = await device(browser, laptopIp, 390);
    await page.goto(`${ORIGIN}/sign-in`); await settle(page);
    await shot(page, "x15-sign-in-lost-link-390.png");
    const box = page.getByLabel(/email/i).last();
    // Stress test 3 (2026-12-01): the sign-in page's one box, "Your email" and "Email me a link" (owner-approved
    // 2026-11-30, emailMeALink.ts), replaced the "Email me links to my jobs" form further down.
    const form = page.getByRole("form", { name: "Email me a link" });
    const formPos = await position(page, form);
    await form.getByLabel("Your email").fill(siteEmail).catch(async () => box.fill(siteEmail));
    const t = Date.now();
    await form.getByRole("button", { name: "Email me a link" }).click();
    await page.waitForTimeout(2_500);
    await shot(page, "x15-sign-in-lost-link-asked-390.png");
    const status = await page.getByRole("status").first().innerText().catch(() => null);
    await context.close();
    let row: Row | undefined;
    for (let i = 0; i < 20 && !row; i++) { await snapshot(request); row = [...words.values()].find(item => item.kind === "your_jobs" && item.to.toLowerCase() === siteEmail); if (!row) await new Promise(r => setTimeout(r, 500)); }
    const link = row ? linksOf(row.body).find(url => url.includes("/your-jobs/")) : undefined;
    const list = link ? await openFresh(browser, "x16-your-jobs-list", link, laptopIp, 390, async page => {
      await shot(page, "x16-your-jobs-list-full-390.png", true);
      const open = page.getByRole("button", { name: /^Open/ }).or(page.getByRole("link", { name: /^Open/ }));
      const count = await open.count();
      const text = (await textOf(page)).slice(0, 900);
      await open.nth(1).click().catch(() => undefined);
      await settle(page, 2_500);
      await shot(page, "x16-your-jobs-open-second-390.png");
      return { openButtons: count, listText: text, afterOpen: where(page), h1After: await page.locator("h1").first().innerText().catch(() => null) };
    }) : null;
    const list1280 = link ? await openFresh(browser, "x16-your-jobs-list", link, laptopIp, 1280) : null;
    return { formPos, status, queuedAfterMs: row ? Date.now() - t : null, email: row ? brief(row) : null, list, list1280 };
  });
  await step("expired site owner link (job 4): Email me a new link", async () => {
    const expired = expiredOwnerToken(s4.requestId, 3600);
    const out = await openFresh(browser, "x17-expired-site-link", `${ORIGIN}/capture-upload/${expired}`, s4.ip, 390, async page => {
      const button = page.getByRole("button", { name: "Email me a new link" });
      const pos = await position(page, button);
      await button.click().catch(error => errors.push({ name: "fresh-link", error: String(error) }));
      await page.waitForTimeout(2_000);
      await shot(page, "x17-expired-site-link-asked-390.png");
      return { button: pos, after: (await textOf(page)).slice(0, 400) };
    });
    await snapshot(request);
    const fresh = [...words.values()].filter(row => row.requestId === s4.requestId && row.to.toLowerCase() === s4.email.toLowerCase()).map(row => ({ kind: row.kind, subject: row.subject, id: row.id.replace(s4.requestId, "<job4>") }));
    return { ...out, rowsForJob4Site: fresh };
  });
  await deliver(request);

  // ------------------------------------------------------------------ outcome questions (+15 d after the introduction)
  simDay = 15;
  await step("outcome questions at +15 d", async () => {
    const before = new Set((await outboxAll(request)).map(row => row.id));
    const sweepOut = await harness(request, `outcomes?atMs=${Date.now() + 15 * DAY}`);
    await snapshot(request);
    const fresh = [...words.values()].filter(row => !before.has(row.id));
    const siteQ = fresh.find(row => row.kind === "job_outcome_question" && row.to.toLowerCase() === siteEmail);
    const link = siteQ ? linksOf(siteQ.body)[0] : undefined;
    return { sweep: sweepOut.body, queued: fresh.map(brief), page: link ? await openFresh(browser, "x18-outcome-site", link, laptopIp, 390) : null };
  });
  await deliver(request);

  // ------------------------------------------------------------------ the week's count, per address
  const label = (to: string) => to === siteEmail ? "site (3 jobs)" : companyAddr.get(to) ?? (to.startsWith("site-link2-") ? "other site" : "other");
  const perAddress: Record<string, Array<{ day: number; subject: string }>> = {};
  for (const mail of delivered) (perAddress[label(mail.to) === "other site" ? `other site ${mail.to.split("-")[2]}` : label(mail.to)] ??= []).push({ day: mail.simDay, subject: mail.subject.replace(/Robotics \w+/, "Robotics <tag>") });
  save("emails-by-recipient.json", perAddress);
  const final = await outboxAll(request);
  save("final-rows.json", final.map(row => ({ kind: row.kind, status: row.status, id: row.id.replace(/[a-f0-9]{64}/g, "<co>"), lastError: row.lastError })));
  dump("all-rows-with-words", [...words.values()].map(brief));
  laptop?.context.close().catch(() => undefined);
  note("missing routes", missing);
  // Stress test 3 (2026-12-01): every row of the week read against lane G's checks (no "pilot", no price, no phone, own
  // origin, nothing of a site to a company before its introduction, no company named to a site where none is named). A
  // company may hold a site's details once introduced: its introduction email and its outcome questions carry them.
  const issues = audit([...words.values()].filter(row => !(row.kind === "job_outcome_question" && row.id.includes(":company:"))), {
    siteSecrets: Object.fromEntries(jobs.map(site => [site.requestId, [site.email]])),
    companySecrets: Object.values(cos).flatMap(co => [co.name, co.email, co.website.replace(/^https:\/\//, "")]),
    companyEmails: Object.values(cos).map(co => co.email), allowedHosts: Object.values(cos).map(co => co.website) });
  save("audit-issues.json", issues);
  expect.soft(issues, JSON.stringify(issues, null, 1)).toEqual([]);
  expect.soft(errors, JSON.stringify(errors, null, 1)).toEqual([]);
});
