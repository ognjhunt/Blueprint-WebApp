/**
 * Stress test 2026-12-04, part C: over days.
 *
 * Seven jobs, each with its own history on day 0 (one withdrawn on day 2), then every timer the production schedulers
 * run, once on each of days 0, 1, 2, 3, 4, 7, 8, 14, 15, 30, 31, 45, 46, 60, 61, 90 and 91, each followed by delivery
 * passes at that moment. The harness's clock for one request (`X-QA-At-Ms`, `answer-journey-local-app.ts`) runs the
 * worker's passes (`/api/reliability/worker-pass`) and the outbox delivery as on that day. Every email handed to the
 * (scripted) provider is recorded with its day, its kind and its words (read from its row before the pass clears them).
 *
 * Then, per email: sent once; to the job's own site address or a company the job went to; nothing about a job after it
 * was withdrawn; every job link in it opens on the day it went. And per job: its day-0 link opened on each day (when it
 * stops working), and an expired one asking for a fresh link.
 *
 * The jobs: J1 quiet (posted and proven, nothing else); J2 applied (a company will take it, the site never presses);
 * J3 met (the site asks to meet that company on day 0); J4 asked (the site asks for a company's standing offer, which
 * that company never answers; another company's offer fits); J5 withdrawn (a company will take it; withdrawn on day 2);
 * J6 question (a company asks a question, never answered); J7 later offer (a palletizing job no offer fits on day 0; a
 * company publishes one before day 7).
 *
 * Companies: alder (every job email; answers), birch (an offer for pick-and-place; never answers a request), cedar (an
 * offer; jobs that fit its offer, one email a day), dogwood (job emails off), fir (no offer until day 7, then one for
 * palletizing). A company's own requests carry no clock (its sign-in token is checked against the moved clock), so the
 * offer fir publishes "before day 7" is recorded at the real time; the sweep that notices it runs on day 7.
 *
 * Synthetic only: sites `site-days-<n>-<stamp>@example.test`, companies `ops-<tag>@<word>-robotics.example.test`.
 * Evidence: QA_DAYS_DIR (default output/qa-days). Run in its own emulator session (`scripts/qa/run-qa-stress-lanes.sh`).
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, csrf, firestoreDoc, jobRecord } from "../helpers/journey";
import { answer, approvedCompany, companyG, introduce, linksOf, offerBody, outboxAll, postJob, proveFromEmail, publishOffer,
  requestOffer, tokenOf, withdraw, type Approved, type Row, type Site } from "./qa-g-lib";

const DIR = path.resolve(process.env.QA_DAYS_DIR || "output/qa-days");
fs.mkdirSync(DIR, { recursive: true });
const stamp = String(Date.now());
const DAY = 86_400_000;
// Day 380: more than 12 months after the last activity on most of the jobs (their last email by day 15), after which the
// Privacy Policy says a job closes ("12 months passing with no activity on the job from the site, a deployment company or
// Blueprint").
const DAYS = [0, 1, 2, 3, 4, 7, 8, 14, 15, 30, 31, 45, 46, 60, 61, 90, 91, 380] as const;
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(DIR, name), JSON.stringify(data, null, 2));

/** Words with links and addresses masked, for the evidence. */
const masked = (text: string) => text.replace(/https?:\/\/\S+/g, url => {
  try { const u = new URL(url); return `<${u.pathname.replace(/\/capture-upload\/[^/?#]+/, "/capture-upload/<t>").replace(/\/(your-jobs|unsubscribe|outcome|o)\/[^/?#]+/, "/$1/<t>")}${u.search ? "?<q>" : ""}${u.hash}>`; }
  catch { return "<url>"; }
}).replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/g, "<email>");

test.describe.configure({ mode: "serial" });

test("over days: every timed email, once, at its time, to the right address, with words still true", async ({ request }) => {
  test.setTimeout(1_800_000);
  const T0 = Date.now();
  /** A moment on a day: an hour past the day's start, so a day boundary the timers count from has passed. */
  const at = (day: number) => T0 + day * DAY + (day === 0 ? 0 : 3_600_000);
  /** Day 0 is now (no header); a later day is the harness's clock for that request. */
  const clock = (day: number): Record<string, string> => day === 0 ? {} : { "X-QA-At-Ms": String(at(day)) };

  // ------------------------------------------------------------------ companies
  const words = ["alder", "birch", "cedar", "dogwood", "fir"];
  const cos: Record<string, Approved> = {};
  for (const [index, word] of words.entries()) cos[word] = await approvedCompany(request, companyG(`${word}days`, stamp, index + 40));
  const { alder: A, birch: B, cedar: C, dogwood: D, fir: F } = { alder: cos.alder, birch: cos.birch, cedar: cos.cedar, dogwood: cos.dogwood, fir: cos.fir };
  for (const co of [B, C]) expect((await publishOffer(request, co)).status).toBe(200);
  // As Settings saves a choice (see audit2-link-week: the access record's own `updatePreferences`, source "settings").
  const prefs = async (co: Approved, body: Record<string, unknown>) => {
    const v = (value: unknown): Record<string, unknown> => typeof value === "boolean" ? { booleanValue: value } : { stringValue: String(value) };
    const fields = { ...body, source: "settings", updatedAtIso: new Date().toISOString(), version: "optional-updates-v3" };
    const url = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/robotTeamAccess/${co.companyId}?updateMask.fieldPaths=updatePreferences`;
    const response = await request.patch(url, { headers: { Authorization: "Bearer owner" }, data: { fields: { updatePreferences: { mapValue: {
      fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, v(value)])) } } } } });
    expect(response.status(), await response.text()).toBe(200);
  };
  await prefs(C, { newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_offer", jobEmailDigest: true });
  await prefs(D, { newsletter: false, newJobAlerts: false });
  const companyOf = new Map(Object.entries(cos).map(([word, co]) => [co.email.toLowerCase(), word]));

  // ------------------------------------------------------------------ the record of every email
  type Sent = { day: number; key: string; kind: string; to: string; who: string; job: string | null; subject: string; body: string };
  const sent: Sent[] = [];
  const rowsByKey = new Map<string, Row>();
  const rowsByProviderKey = new Map<string, Row>();
  const keep = (row: Row) => {
    if (!row.body || rowsByKey.has(row.id)) return;
    rowsByKey.set(row.id, row);
    rowsByProviderKey.set(`capture-outbox/${createHash("sha256").update(row.id).digest("hex")}`, row);
  };
  const jobs: Record<string, Site> = {};
  const jobOf = (requestId: string) => Object.entries(jobs).find(([, site]) => site.requestId === requestId)?.[0] ?? null;
  const whoIs = (to: string, job: string | null) => {
    const lower = to.toLowerCase();
    if (companyOf.has(lower)) return `company:${companyOf.get(lower)}`;
    if (lower === "ops@tryblueprint.io") return "blueprint-ops";
    const site = Object.entries(jobs).find(([, s]) => s.email.toLowerCase() === lower);
    return site ? `site:${site[0]}${job && site[0] !== job ? "(other job's address!)" : ""}` : `other:${lower}`;
  };
  /** One delivery run on `day`, `laterMs` after the day's moment (a worker passes every few minutes). */
  const deliver = async (day: number, laterMs = 0) => {
    for (const row of await outboxAll(request)) keep(row);
    const headers = laterMs ? { "X-QA-At-Ms": String(at(day) + laterMs) } : clock(day);
    for (let pass = 0; pass < 8; pass++) {
      const response = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`, { headers });
      expect(response.ok(), await response.text()).toBe(true);
      const body = await response.json() as { sent: Array<{ to: string[]; subject: string; idempotencyKey: string | null }> };
      for (const mail of body.sent ?? []) for (const to of mail.to) {
        // The provider is handed `capture-outbox/<sha256 of the row's id>` (`providerIdempotencyKey`), not the row's own key.
        const row = mail.idempotencyKey ? rowsByProviderKey.get(mail.idempotencyKey) : undefined;
        const job = row ? jobOf(row.requestId) : null;
        sent.push({ day, key: mail.idempotencyKey ?? "", kind: row?.kind ?? "?", to: to.toLowerCase(), who: whoIs(to, job), job,
          subject: mail.subject, body: row?.body ?? "" });
      }
      if (!body.sent?.length) break;
      for (const row of await outboxAll(request)) keep(row);
    }
  };
  const passes: Record<string, unknown> = {};
  const workerPass = async (day: number) => {
    const response = await request.post(`${ORIGIN}/api/reliability/worker-pass`, { headers: clock(day) });
    expect(response.ok(), await response.text()).toBe(true);
    passes[`day${day}`] = await response.json();
  };

  // ------------------------------------------------------------------ day 0: seven jobs and their histories
  const tasks: Record<string, string> = {
    J1: "Pick up each sealed carton from the end of the conveyor and place it on the cart.",
    J2: "Pick up each tote from the shelf and place it on the conveyor.",
    J3: "Pick up each bag from the bin and place it in the box.",
    // Pick and place (a pallet in the words reads as palletizing, which no day-0 offer fits).
    J4: "Pick up each sealed carton from the table and place it on the cart by the door.",
    J5: "Pick up each tray from the cart and place it on the shelf.",
    J6: "Pick up each kit from the shelf and place it on the cart.",
    J7: "Stack the full cases from the end of the line on a pallet in layers.",
  };
  for (const [index, [label, task]] of Object.entries(tasks).entries()) {
    jobs[label] = await postJob(request, { email: `site-days-${index + 1}-${stamp}@example.test`, task });
    await proveFromEmail(request, jobs[label]);
  }
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  const listed: Record<string, unknown> = {};
  for (const [label, site] of Object.entries(jobs)) listed[label] = (await jobRecord(request, site.requestId)).access;
  const actions: Record<string, unknown> = { listed };
  actions.J2 = (await answer(request, A, jobs.J2.requestId, "interested", "We can start with one arm at the conveyor.")).status;
  actions.J3 = (await answer(request, A, jobs.J3.requestId, "interested", "We can start with one arm at the bin.")).status;
  actions.J5 = (await answer(request, A, jobs.J5.requestId, "interested", "We can start with one arm at the cart.")).status;
  actions.J6 = (await answer(request, C, jobs.J6.requestId, "needs_something", "How heavy is the heaviest kit, and how many an hour?")).status;
  // The site's press names the company by its alias on the job (`company_aliases`), as the page sends it.
  const aliasOf = async (site: Site, co: Approved) => ((await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases as Record<string, string> | undefined)?.[co.companyId] ?? "";
  actions.J3meet = (await introduce(request, jobs.J3.emailedToken!, await aliasOf(jobs.J3, A))).status;
  actions.J4ask = (await requestOffer(request, jobs.J4.emailedToken!, B.name)).status;
  await workerPass(0);
  await deliver(0);

  // ------------------------------------------------------------------ the days
  const linkOn: Record<string, Record<string, number>> = {};
  const listedOn: Record<string, Record<string, string>> = {};
  const linkStatus = async (token: string, day: number) =>
    (await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/status`, { headers: clock(day) })).status();
  let fresh: { token: string | null; queued: number; rowAfterTry: unknown; openedOnDay8: number | null; openedOnDay16: number | null } | null = null;
  for (const day of DAYS.slice(1)) {
    if (day === 2) actions.J5withdraw = (await (async () => {
      const out = await request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(jobs.J5.emailedToken!)}/withdrawal`,
        { headers: { ...await csrf(request), ...clock(2) }, data: { confirm: "withdraw_recording_permission" } });
      return out.status();
    })());
    // fir publishes its palletizing offer before day 7 (its own request carries no clock, see the header).
    if (day === 7) actions.firOffer = (await publishOffer(request, F, { ...offerBody(), kinds: ["palletizing"] } as never)).status;
    await workerPass(day);
    await deliver(day);
    linkOn[`day${day}`] = {};
    listedOn[`day${day}`] = {};
    for (const [label, site] of Object.entries(jobs)) {
      linkOn[`day${day}`][label] = await linkStatus(site.emailedToken!, day);
      const record = await request.get(`${ORIGIN}/api/reliability/job?requestId=${encodeURIComponent(site.requestId)}`, { headers: clock(day) });
      const access = (await record.json()).access as { listed?: boolean; reason?: string };
      listedOn[`day${day}`][label] = access.listed ? "listed" : `held:${access.reason ?? "?"}`;
    }
    // J1's day-0 link has expired by day 8: its page offers a fresh one, sent to the job's address.
    if (day === 8) {
      const before = sent.length;
      const asked = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(jobs.J1.emailedToken!)}/fresh-link`,
        { headers: { ...await csrf(request), ...clock(8) } });
      // The route tries to send at once (`void deliverOutbox`); the harness configures the mail transport only inside its
      // delivery pass, so that try finds none and the row waits for a retry (at most a minute). The row as it stands,
      // then a worker's pass five minutes later (in production the transport is set and the first try sends).
      await new Promise(resolve => setTimeout(resolve, 2_000));
      const freshId = (await outboxAll(request)).find(row => row.requestId === jobs.J1.requestId && row.kind === "fresh_link")?.id;
      const freshRow = freshId ? await firestoreDoc(request, `captureOutbox/${encodeURIComponent(freshId)}`) : null;
      const rowAfterTry = freshRow ? { status: freshRow.status, attempts: freshRow.attempts, lastError: freshRow.lastError,
        dueAfterMs: typeof freshRow.nextAttemptAtMs === "number" ? freshRow.nextAttemptAtMs - at(8) : freshRow.nextAttemptAtMs ?? null } : null;
      await deliver(8);
      await deliver(8, 5 * 60_000);
      const mail = sent.slice(before).find(item => item.kind === "fresh_link");
      const token = tokenOf(linksOf(mail?.body ?? "").find(url => url.includes("/capture-upload/")));
      fresh = { token, queued: asked.status(), rowAfterTry, openedOnDay8: token ? await linkStatus(token, 8) : null, openedOnDay16: token ? await linkStatus(token, 16) : null };
    }
  }

  // ------------------------------------------------------------------ what went, and the checks
  const findings: Array<{ check: string; detail: string }> = [];
  const flag = (check: string, detail: string) => findings.push({ check, detail });
  const once = new Map<string, number>();
  for (const mail of sent) once.set(`${mail.key}|${mail.to}`, (once.get(`${mail.key}|${mail.to}`) ?? 0) + 1);
  for (const [key, count] of once) if (count > 1) flag("sent once", `${key} went ${count} times`);
  for (const mail of sent) {
    if (mail.who.startsWith("other:") || mail.who.includes("other job's address")) flag("right address", `${mail.kind} (${mail.job}) to ${mail.who}`);
    if (mail.job === "J5" && mail.day >= 2 && mail.kind !== "job_withdrawn_company") flag("nothing after withdrawal", `${mail.kind} to ${mail.who} on day ${mail.day}`);
    if (/\bpilot\b/i.test(mail.subject + mail.body)) flag("words", `${mail.kind} on day ${mail.day} says "pilot"`);
    if (/\$\s?\d|\bprice\b|\bper month\b/i.test(mail.subject + mail.body)) flag("words", `${mail.kind} on day ${mail.day} names a price`);
  }
  // Every job link in an email opens on the day the email went.
  for (const mail of sent) for (const url of linksOf(mail.body).filter(link => link.includes("/capture-upload/"))) {
    const token = tokenOf(url);
    if (!token) continue;
    const status = await linkStatus(token, mail.day);
    if (status !== 200) flag("link opens the day it went", `${mail.kind} (${mail.job}) on day ${mail.day}: ${status}`);
  }
  // A job with no activity for more than 12 months closes (Privacy Policy, "When a job closes"): its last activity read as
  // the last email about it (an email is Blueprint's activity; each press here sent one) or the fresh link asked on day 8.
  const lastDay = new Map<string, number>([["J1", 8]]);
  for (const mail of sent) if (mail.job) lastDay.set(mail.job, Math.max(lastDay.get(mail.job) ?? 0, mail.day));
  const lastSweep = DAYS[DAYS.length - 1];
  for (const [label, state] of Object.entries(listedOn[`day${lastSweep}`] ?? {}))
    if (state === "listed" && lastSweep - (lastDay.get(label) ?? 0) > 365)
      flag("a job closes after 12 months with no activity", `${label} still listed on day ${lastSweep}, its last activity on day ${lastDay.get(label) ?? 0}`);
  const timeline = sent.map(mail => ({ day: mail.day, kind: mail.kind, job: mail.job, who: mail.who, subject: mail.subject,
    body: masked(mail.body).slice(0, 900) }));
  const byDay: Record<string, string[]> = {};
  for (const mail of sent) (byDay[`day${mail.day}`] ??= []).push(`${mail.job ?? "-"} ${mail.kind} -> ${mail.who}`);
  save(`days-${stamp}.json`, { T0: new Date(T0).toISOString(), days: DAYS, actions, byDay, linkOn, listedOn, fresh, findings, passes, timeline });
  console.log(JSON.stringify({ actions, byDay, linkOn, listedOn, fresh, findings }, null, 1));
  expect.soft(findings, "the over-days checks").toEqual([]);
});
