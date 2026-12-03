/**
 * Lane I (abuse and access), the public intake: a request that names another job's records, the bot trap and other bot
 * shapes, and a stranger who posts with someone else's email. API-level (Playwright's request), on the journey harness.
 */
import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import { ORIGIN, autoSend, csrf, firestoreDoc, jobRecord, outbox, outboxTo } from "../helpers/journey";
import { SITE_PROOF_REQUIRED } from "../../client/src/lib/siteIntroductions";
import { approvedCompany, applyTo, companyI, describedBody, dumpOutbox, introduce, nextIp, payloadOf, postJob, posterKeyOf, proveFromEmail, record,
  tokenOf } from "./qa-i-lib";

const stamp = String(Date.now());
const siteEmail = (n: number) => `site-i-${n}-${stamp}@example.test`;


test("I-path: a request id that names another job's record is refused, and nothing is written there", async ({ request }) => {
  test.setTimeout(300_000);
  // The victim: a described job, its poster proven from the emailed link, so it is listed.
  const victim = await postJob(request, { email: siteEmail(1), task: "Pick up each tote from the rack and place it on the cart." });
  expect(victim.status, JSON.stringify(victim.body)).toBe(201);
  const victimOwner = await proveFromEmail(request, victim.requestId);
  await expect.poll(async () => (await jobRecord(request, victim.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  // An approved company that receives the job and applies to it.
  const north = await approvedCompany(request, companyI("north", stamp, 1));
  await autoSend(request);
  expect((await applyTo(request, north, victim.requestId)).status).toBe(200);
  // A company approved later, whose id anyone can compute from its email (`accessRecordId`: sha256 of the address).
  const later = companyI("later", stamp, 2);
  const laterId = crypto.createHash("sha256").update(later.email.toLowerCase()).digest("hex");

  const attempts: Record<string, unknown> = {};
  const nested = {
    introduction: `${victim.requestId}/introductions/${north.companyId}`,
    sendExisting: `${victim.requestId}/companySends/system-${north.companyId}`,
    sendMissing: `${victim.requestId}/companySends/${"0".repeat(64)}`,
    sendLater: `${victim.requestId}/companySends/system-${laterId}`,
  };
  for (const [name, requestId] of Object.entries(nested)) {
    const posted = await postJob(request, { email: `stranger-i-${name}-${stamp}@example.test`, requestId, ip: nextIp() });
    attempts[name] = { requestId, status: posted.status, body: posted.body,
      // An intake record (its `contact` and `request`) where the victim's own record of that name lives, or would.
      written: await firestoreDoc(request, `inboundRequests/${requestId}`).then(doc => doc && ("contact" in doc || "request" in doc) ? Object.keys(doc).sort() : null) };
  }
  // What the victim's own job then does: Accept for North, and the job reaching the company approved later.
  const status = await request.get(`${ORIGIN}/api/site-task-brief/${victimOwner}/status`);
  expect(status.status()).toBe(200);
  const aliases = ((await firestoreDoc(request, `inboundRequests/${victim.requestId}`))?.company_aliases ?? {}) as Record<string, string>;
  const accepted = await introduce(request, victimOwner, aliases[north.companyId] ?? "A");
  const laterCompany = await approvedCompany(request, later);
  await autoSend(request);
  const sends = (await jobRecord(request, victim.requestId)).sends.map(row => row.id);
  const laterEmailed = (await outbox(request, victim.requestId)).some(row => row.kind === "robot_team_new_task" && row.to === later.email.toLowerCase());
  record("I-path", { nested, attempts, accept: accepted, sendsAfterLaterApproved: sends, laterEmailed, laterCompanyId: laterCompany.companyId });
  await dumpOutbox(request, "I-path", [victim.requestId, ...Object.values(nested)]);

  // The rule: a job id is one path segment of letters, digits, "-" and "_" (the workspace start route's own `id`).
  for (const [name, attempt] of Object.entries(attempts) as Array<[string, { status: number; written: unknown }]>) {
    expect.soft(attempt.status, `${name}: refused`).toBe(400);
    expect.soft(attempt.written, `${name}: nothing written inside the victim's job`).toBeNull();
  }
  expect.soft(accepted, "the victim's Accept is not blocked by a stranger's record").toMatchObject({ status: 200 });
});

// Findings I-7 (the trap's answer told a bot it was caught), I-9 (a wrong-typed field was a 500), I-10 (no length limit on
// the place or company: a 220 KB place was a 500 and a 300 KB company name was saved) and I-14 (NUL and BEL reached the
// company's page), fixed (owner-approved, 2026-11-30).
test("I-bot: the bot trap saves and emails nothing; other bot shapes are refused cleanly", async ({ request }) => {
  test.setTimeout(600_000);
  const results: Record<string, unknown> = {};
  // A real post, for comparison with what a bot sees.
  const real = await postJob(request, { email: siteEmail(10) });
  results.real = { status: real.status, keys: Object.keys(real.body).sort() };
  for (const [name, honeypot] of Object.entries({ text: "https://spam.example", number: 1, boolean: true, list: [], object: {} })) {
    const email = `bot-i-${name}-${stamp}@example.test`;
    const bot = await postJob(request, { email, override: { honeypot } });
    results[`honeypot_${name}`] = { status: bot.status, body: bot.body, keys: Object.keys(bot.body).sort(),
      saved: Boolean(await firestoreDoc(request, `inboundRequests/${bot.requestId}`)), outbox: (await outbox(request, bot.requestId)).length,
      outboxToEmail: (await outboxTo(request, email)).length };
    expect.soft(results[`honeypot_${name}`], `honeypot ${name}: nothing saved or queued`).toMatchObject({ saved: false, outbox: 0, outboxToEmail: 0 });
    // I-7: the trap answers with a real post's status and shape.
    expect.soft(results[`honeypot_${name}`], `honeypot ${name}: a real post's answer`).toMatchObject({ status: real.status,
      keys: Object.keys(real.body).sort() });
  }
  // Other shapes: missing fields, wrong types, huge fields, a 1 MB body. Each with its own time limit, and the server's
  // health read after it, so one that stalls the server is seen as that.
  const shapes: Record<string, Record<string, unknown>> = {
    empty: {},
    noEmail: { email: undefined },
    noTask: { taskStatement: "", taskDescription: "" },
    emailNumber: { email: 12345 },
    emailList: { email: ["a@example.test", "b@example.test"] },
    taskObject: { taskStatement: { $gt: "" } },
    taskNumber: { taskStatement: 42 },
    requestIdNumber: { requestId: 42 },
    requestIdObject: { requestId: { a: 1 } },
    regionList: { captureRegion: ["us"] },
    authorityString: { descriptionAuthority: "yes" },
    hugeTask: { taskStatement: "Move cartons. ".repeat(80_000) },
    place2k: { siteLocation: "Austin, TX ".repeat(200), siteName: "Austin, TX ".repeat(200) },
    place20k: { siteLocation: "Austin, TX ".repeat(2_000), siteName: "Austin, TX ".repeat(2_000) },
    place200k: { siteLocation: "Austin, TX ".repeat(20_000), siteName: "Austin, TX ".repeat(20_000) },
    company300k: { company: "C".repeat(300_000) },
  };
  for (const [name, override] of Object.entries(shapes)) {
    const email = `shape-i-${name}-${stamp}@example.test`;
    const posted = await postJob(request, name === "empty" ? { email, raw: {}, timeoutMs: 20_000 } : { email, override, timeoutMs: 20_000 });
    const t0 = Date.now();
    const healthy = await request.get(`${ORIGIN}/api/reliability/health`, { timeout: 60_000 }).then(r => r.ok()).catch(() => false);
    const doc = posted.requestId && /^[A-Za-z0-9_-]+$/.test(posted.requestId) ? await firestoreDoc(request, `inboundRequests/${posted.requestId}`).catch(() => null) : null;
    results[name] = { status: posted.status, ms: posted.ms, timedOut: posted.timedOut ?? false, healthAfterMs: Date.now() - t0, healthy,
      message: posted.body.message ?? posted.body.error ?? null, code: posted.body.code ?? null, saved: Boolean(doc), docBytes: doc ? JSON.stringify(doc).length : 0 };
    record("I-bot", results);
  }
  // A body naming the prototype, as a string so the key survives.
  {
    const email = `shape-i-proto-${stamp}@example.test`;
    const raw = JSON.stringify(describedBody({ email, task: "Move each carton to the cart." })).replace(/^\{/, '{"__proto__":{"admin":true},"constructor":{"prototype":{"polluted":true}},');
    const posted = await postJob(request, { email, raw });
    const health = await (await request.get(`${ORIGIN}/api/reliability/health`)).json();
    results.protoKey = { status: posted.status, polluted: ({} as Record<string, unknown>).polluted ?? null, harnessStillUp: Boolean(health.layer) };
  }
  // Invisible and look-alike characters in the sentence: does the contact-detail hold still read a phone number or an
  // email address, and what does a company read? Each from its own site, its poster proven.
  const reader = await approvedCompany(request, companyI("reader", stamp, 4));
  const sentences: Record<string, string> = {
    plainPhone: "Pick up each carton and place it on the cart. Call 512 555 0199 for access.",
    zeroWidthPhone: "Pick up each carton and place it on the cart. Call 5\u200B1\u200B2 5\u200B5\u200B5 0\u200B1\u200B9\u200B9 for access.",
    softHyphenPhone: "Pick up each carton and place it on the cart. Call 5\u00AD1\u00AD2-5\u00AD5\u00AD5-0\u00AD1\u00AD9\u00AD9 for access.",
    fullWidthPhone: "Pick up each carton and place it on the cart. Call \uFF15\uFF11\uFF12-\uFF15\uFF15\uFF15-\uFF10\uFF11\uFF19\uFF19 for access.",
    zeroWidthEmail: "Pick up each carton and place it on the cart. Write to boss\u200B@\u200Bexample\u200B.test for access.",
    bidiOverride: "Pick up each carton \u202Etrac eht no ti ecalp dna\u202C from the conveyor.",
    nulAndBell: "Pick up each carton\u0000 and place it\u0007 on the cart.",
  };
  const words: Record<string, unknown> = {};
  let n = 40;
  for (const [name, sentence] of Object.entries(sentences)) {
    const posted = await postJob(request, { email: siteEmail(n++), task: sentence });
    if (posted.status !== 201) { words[name] = { status: posted.status, body: posted.body }; continue; }
    await proveFromEmail(request, posted.requestId);
    const access = (await jobRecord(request, posted.requestId)).access;
    await autoSend(request);
    const page = await request.get(`${ORIGIN}/api/site-worlds/jobs/${posted.requestId}`, { headers: { Authorization: `Bearer ${reader.idToken}` } });
    const text = page.ok() ? JSON.stringify(await page.json()) : "";
    const flat = JSON.parse(JSON.stringify(text)).normalize("NFKC").replace(/[\u200B-\u200D\u2060\u00AD\uFEFF]/g, "");
    words[name] = { requestId: posted.requestId, access, companyStatus: page.status(),
      companyReadsPhone: /512\D{0,3}555\D{0,3}0199/.test(flat), companyReadsEmail: /boss@example\.test/.test(flat),
      companyReadsControl: /[\u0000-\u0008\u202A-\u202E\u2066-\u2069]|\\u0000|\\u0007|\\u202e/i.test(text) };
  }
  results.controlChars = words;
  record("I-bot", results);
  await dumpOutbox(request, "I-bot", [real.requestId, ...Object.values(words).map(row => String((row as { requestId?: string }).requestId ?? ""))]);
  for (const name of Object.keys(shapes)) {
    const result = results[name] as { status: number; timedOut: boolean; saved: boolean };
    expect.soft(result.timedOut, `${name}: answered`).toBe(false);
    expect.soft(result.status, `${name}: a clean 4xx, never a 5xx`).toBeLessThan(500);
  }
  for (const [name, row] of Object.entries(words) as Array<[string, { companyReadsPhone?: boolean; companyReadsEmail?: boolean;
    companyReadsControl?: boolean }]>) {
    expect.soft(row.companyReadsPhone ?? false, `${name}: no company reads the phone number`).toBe(false);
    expect.soft(row.companyReadsEmail ?? false, `${name}: no company reads the email address`).toBe(false);
    expect.soft(row.companyReadsControl ?? false, `${name}: no company reads a control character`).toBe(false);
  }
  // I-9 and I-10: each malformed or oversized field is a 400 naming its field.
  for (const name of ["emailNumber", "emailList", "taskObject", "taskNumber", "regionList", "place2k", "place20k", "place200k", "company300k"]) {
    const result = results[name] as { status: number; saved: boolean };
    expect.soft(result, `${name}: refused, nothing saved`).toMatchObject({ status: 400, saved: false });
  }
});

// Records findings I-2 and I-4, both fixed (owner, 2026-11-30). I-2: once the address's owner opens the job from an
// emailed link, the stranger's own browser link gave that address to a company with one press; now only the browser that
// opened the emailed link presses (pinned by "I-2" below): here the victim opens its list in its own browser, and the
// stranger's press is refused. I-4: a stranger's job sent the real address several emails an hour; now at most three such
// emails an hour reach one address (also checked in "I-4/B-3").
test("I-stranger: a stranger posting with someone else's email reaches nothing of theirs", async ({ request, playwright }) => {
  test.setTimeout(300_000);
  const victimEmail = siteEmail(20);
  const victim = await postJob(request, { email: victimEmail, task: "Pick up each bin from the shelf and place it on the conveyor." });
  expect(victim.status).toBe(201);
  const victimOwner = await proveFromEmail(request, victim.requestId);
  await expect.poll(async () => (await jobRecord(request, victim.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  const beforeStranger = (await outboxTo(request, victimEmail)).length;

  // The stranger, from another network and its own browser, types the victim's address. Stress test 3 (2026-12-01): its
  // own cookie jar; this driver posted it from the victim's browser, which since the lead's review of B-1 (2026-11-30)
  // carries the victim's address mark (`siteProof.addressProofHolds`) and so passed the limits kept for one address.
  const strangerBrowser = await playwright.request.newContext();
  const stranger = await postJob(strangerBrowser, { email: victimEmail, task: "Pick up each crate from the dock and place it on the pallet." });
  expect(stranger.status).toBe(201);
  const strangerToken = stranger.token!;
  expect(payloadOf(strangerToken).via, "the browser's link is not an emailed one").toBeUndefined();
  // The stranger opens its own job: no proof, never counted with the victim's.
  await strangerBrowser.get(`${ORIGIN}/api/site-task-brief/${strangerToken}/status`);
  const strangerDoc = await firestoreDoc(request, `inboundRequests/${stranger.requestId}`);
  const strangerAccess = (await jobRecord(request, stranger.requestId)).access;
  // "Your jobs" and "fresh link" pressed again and again from the stranger's job.
  const presses: number[] = [];
  for (let press = 0; press < 6; press++) presses.push((await strangerBrowser.post(`${ORIGIN}/api/site-task-brief/${strangerToken}/your-jobs`)).status());
  for (let press = 0; press < 6; press++) presses.push((await strangerBrowser.post(`${ORIGIN}/api/site-task-brief/${strangerToken}/fresh-link`)).status());
  void beforeStranger;
  const fromStranger = (await outbox(request, stranger.requestId)).filter(row => row.to === victimEmail.toLowerCase());
  const yourJobs = fromStranger.filter(row => row.kind === "your_jobs");

  // An address with no jobs at all, pressed the same way: does the answer or its timing tell the two apart?
  const nobody = await postJob(strangerBrowser, { email: `nobody-i-${stamp}@example.test` });
  const samples = { addressWithJobs: [] as number[], addressWithout: [] as number[] };
  const answers = { addressWithJobs: new Set<string>(), addressWithout: new Set<string>() };
  for (let i = 0; i < 12; i++) for (const [label, token] of [["addressWithJobs", strangerToken], ["addressWithout", nobody.token!]] as const) {
    const t0 = Date.now(); const r = await strangerBrowser.post(`${ORIGIN}/api/site-task-brief/${token}/your-jobs`);
    samples[label].push(Date.now() - t0); answers[label].add(`${r.status()} ${await r.text()}`);
  }
  const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const enumeration = { addressWithJobs: { medianMs: median(samples.addressWithJobs), answers: [...answers.addressWithJobs] },
    addressWithout: { medianMs: median(samples.addressWithout), answers: [...answers.addressWithout] }, samples };

  // The victim's own list, from the link emailed to it: what it holds.
  const listLink = /\/your-jobs\/(yj1\.[A-Za-z0-9_-]+)/.exec(yourJobs[0]?.body ?? "")?.[1];
  const list = listLink ? await (await request.get(`${ORIGIN}/api/your-jobs/${listLink}`)).json() : null;
  // The victim presses Open on the stranger's job in its list, and opens what it is given.
  let afterVictimOpens: unknown = null;
  if (listLink && (list?.jobs ?? []).some((job: { id: string }) => job.id === stranger.requestId)) {
    // The victim's own browser, not the stranger's.
    const victimBrowser = await playwright.request.newContext();
    const opened = await victimBrowser.post(`${ORIGIN}/api/your-jobs/${listLink}/open`, { data: { jobId: stranger.requestId } });
    const url = (await opened.json()).url as string;
    await victimBrowser.get(`${ORIGIN}/api/site-task-brief/${tokenOf(url)}/status`);
    await victimBrowser.dispose();
    await expect.poll(async () => Boolean((await firestoreDoc(request, `inboundRequests/${stranger.requestId}`))?.poster_email_proof), { timeout: 20_000 })
      .toBe(true);
    // The stranger's own browser link still holds the job: may it now give the victim's address to a company?
    const east = await approvedCompany(request, companyI("east", stamp, 3));
    await autoSend(request);
    const applied = await applyTo(request, east, stranger.requestId);
    const aliases = ((await firestoreDoc(request, `inboundRequests/${stranger.requestId}`))?.company_aliases ?? {}) as Record<string, string>;
    const pressed = applied.status === 200 ? await introduce(strangerBrowser, strangerToken, aliases[east.companyId] ?? "A") : null;
    afterVictimOpens = { listedNow: (await jobRecord(request, stranger.requestId)).access, applied, strangerPressedAccept: pressed,
      introductions: (await jobRecord(request, stranger.requestId)).introductions.length };
  }
  record("I-stranger", { victim: victim.requestId, stranger: stranger.requestId, strangerAccess,
    intakeAnswer: { addressWithJobs: { status: stranger.status, keys: Object.keys(stranger.body).sort(), ms: stranger.ms },
      addressWithout: { status: nobody.status, keys: Object.keys(nobody.body).sort(), ms: nobody.ms } },
    strangerPosterKeyIsVictims: strangerDoc?.poster_email_key === posterKeyOf(victimEmail), strangerProof: strangerDoc?.poster_email_proof ?? null,
    presses, emailsToVictimFromStranger: fromStranger.map(row => ({ kind: row.kind, key: row.idempotencyKey })),
    yourJobsRows: yourJobs.map(row => ({ to: row.to, key: row.idempotencyKey })), enumeration,
    victimList: list?.jobs?.map((job: { id: string; status: unknown }) => ({ id: job.id, status: job.status })) ?? null, afterVictimOpens,
    victimOwnerPayload: payloadOf(victimOwner) });
  await dumpOutbox(request, "I-stranger", [victim.requestId, stranger.requestId, nobody.requestId]);
  await strangerBrowser.dispose();

  // Listed as it is posted (owner, 2026-12-02), read by companies as a poster not verified; it reaches nothing of the
  // victim's, and its own browser cannot press what shares contact details (I-2 below).
  expect.soft(strangerAccess.listed, "the stranger's job is listed as it is posted").toBe(true);
  expect.soft(strangerDoc?.poster_email_proof ?? null, "a typed address proves nothing").toBeNull();
  for (const row of yourJobs) expect.soft(row.to, "Your jobs goes only to the job's own address").toBe(victimEmail.toLowerCase());
  expect.soft(enumeration.addressWithJobs.answers, "the same answer whether or not the address has jobs").toEqual(enumeration.addressWithout.answers);
  expect.soft(fromStranger.filter(row => row.kind === "your_jobs" || row.kind === "fresh_link").length,
    "the stranger's presses send the real owner's address at most three emails an hour (siteLinkEmailLimit.ts)").toBeLessThanOrEqual(3);
  expect.soft(afterVictimOpens, "a link that never reached the address cannot give that address to a company")
    .toMatchObject({ strangerPressedAccept: { status: 403, body: { code: "site_proof_required" } }, introductions: 0 });
});

// Finding I-2, fixed (owner, 2026-11-30): "when the emailed link is opened, mark that browser as proven for the job, so the
// real site presses as today and only the stranger's original link is refused". Each side in its own browser (its own
// cookie jar): the stranger's (`request`) posts typing the real site's address; the real site's opens "Open your job" in
// the job-received email, which proves the poster and lists the job; a company applies.
test("I-2: once the real site opens its emailed link, the stranger's own link cannot press Accept; the real site's browser can", async ({ request, playwright }) => {
  test.setTimeout(240_000);
  const victimEmail = siteEmail(21);
  const stranger = await postJob(request, { email: victimEmail, task: "Pick up each crate from the dock and place it on the pallet." });
  expect(stranger.status).toBe(201);
  const strangerToken = stranger.token!;
  expect(payloadOf(strangerToken).via, "the posting browser's link is not an emailed one").toBeUndefined();
  const site = await playwright.request.newContext();
  try {
    const emailed = await proveFromEmail(site, stranger.requestId);
    await expect.poll(async () => (await jobRecord(request, stranger.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
    const east = await approvedCompany(request, companyI("easttwo", stamp, 4));
    await autoSend(request);
    expect((await applyTo(request, east, stranger.requestId)).status).toBe(200);
    const alias = (((await firestoreDoc(request, `inboundRequests/${stranger.requestId}`))?.company_aliases ?? {}) as Record<string, string>)[east.companyId];
    expect(alias).toBeTruthy();

    // The stranger presses Accept with the link its own browser got at posting: refused in one sentence, nothing recorded.
    const refused = await introduce(request, strangerToken, alias);
    expect(refused).toEqual({ status: 403, body: { ok: false, code: "site_proof_required", error: SITE_PROOF_REQUIRED } });
    // "Ask to meet" from the same link is refused the same way, before anything is recorded.
    const asked = await request.post(`${ORIGIN}/api/site-task-brief/${strangerToken}/pilot-requests`, { headers: await csrf(request),
      data: { offerRef: `p-${"d".repeat(32)}`, statementVersion: "introduction-request-2026-11-24" } });
    expect({ status: asked.status(), body: await asked.json() }).toEqual({ status: 403,
      body: { ok: false, code: "site_proof_required", error: SITE_PROOF_REQUIRED } });
    const before = await jobRecord(request, stranger.requestId);
    expect({ introductions: before.introductions, billable: before.billable }).toEqual({ introductions: [], billable: [] });
    expect((await outbox(request, stranger.requestId)).filter(row => row.kind.startsWith("introduction_"))).toEqual([]);

    // The real site presses from its own browser, which opened the emailed link: the introduction is made, as today.
    const made = await introduce(site, emailed, alias);
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    const after = await jobRecord(request, stranger.requestId);
    expect(after.introductions.map(row => row.id)).toEqual([east.companyId]);
    expect(after.billable).toHaveLength(1);
    expect((await outbox(request, stranger.requestId)).filter(row => row.kind.startsWith("introduction_")).map(row => [row.kind, row.to]).sort())
      .toEqual([["introduction_made_company", east.email.toLowerCase()], ["introduction_made_site", victimEmail.toLowerCase()]]);
    record("I-2", { job: stranger.requestId, strangerPress: refused, sitePress: made.status, introductions: after.introductions.length });
  } finally {
    await site.dispose();
  }
});

// Finding I-5, fixed (owner-approved, 2026-11-30): a stranger who typed a site's address three times locked that site out
// of posting, and the refusal told a later poster that the address had started jobs. An address proven on another of its
// jobs now passes the limits kept for one address (B-1), and an unproven address's refusal says what a network's says.
test("I-lockout: a stranger typing a site's address cannot stop that site posting its own job", async ({ request, playwright }) => {
  test.setTimeout(180_000);
  const email = `site-i-90-${stamp}@example.test`;
  // The site posts once and opens the link emailed to it: its address is proven.
  const site = await postJob(request, { email, task: "Pick up each tote from the rack and place it on the cart." });
  expect(site.status).toBe(201);
  await proveFromEmail(request, site.requestId);
  // Stress test 3 (2026-12-01): the stranger posts from its own browser. This driver posted it from the site's own cookie
  // jar, which since the lead's review of B-1 (2026-11-30) carries the site's address mark and passes the limits kept for
  // one address; a real stranger has no mark, so it meets the 15-minute limit for one address (three posts, the site's
  // own counted) and the daily limit on first emails to one address (two), and the site, with its mark, still posts.
  const strangerBrowser = await playwright.request.newContext();
  const stranger: number[] = [], ids: string[] = [site.requestId];
  for (let i = 0; i < 3; i++) { const posted = await postJob(strangerBrowser, { email }); stranger.push(posted.status); ids.push(posted.requestId); }
  await strangerBrowser.dispose();
  const real = await postJob(request, { email, task: "Pick up each carton from the conveyor and place it on the pallet." });
  ids.push(real.requestId);
  const firstEmailsFromStranger = (await Promise.all(ids.slice(1, 4).filter(Boolean).map(id => outbox(request, id)))).flat()
    .filter(row => row.kind === "task_received").length;
  // An address nobody has proven, typed four times in fifteen minutes: refused in the words of a network's limit.
  const unproven = `site-i-91-${stamp}@example.test`;
  const typed: Array<{ status: number; message: string | null; code: string | null }> = [];
  for (let i = 0; i < 4; i++) {
    const posted = await postJob(request, { email: unproven });
    typed.push({ status: posted.status, message: posted.body.message ?? null, code: posted.body.code ?? null });
    ids.push(posted.requestId);
  }
  record("I-lockout", { stranger, firstEmailsFromStranger, real: { status: real.status, code: real.body.code ?? null, message: real.body.message ?? null }, typed });
  await dumpOutbox(request, "I-lockout", ids);
  expect(stranger, "the stranger meets the 15-minute limit for one address (the site's own post counted)").toEqual([201, 201, 429]);
  expect(firstEmailsFromStranger, "the stranger's posts send the site at most one more first email today (two a day)").toBeLessThanOrEqual(1);
  expect(real.status, "the site with that address can still post").toBe(201);
  expect(typed.map(row => row.status)).toEqual([201, 201, 201, 429]);
  expect(typed[3].message).toBe("Too many tries in a short time. Please wait a few minutes and try again.");
  expect(typed[3].message).not.toMatch(/started|email/i);
});

// Finding B-1 (with C-3 and E-10), fixed (owner-approved, 2026-11-30): a guest's third job of a day got no first email, so
// it could never be listed through an emailed link, and its page said "Open the link we emailed you".
test("B-1: a proven address's third job of a day gets its first email; an unproven one's is listed, its page told no code went yet", async ({ request }) => {
  test.setTimeout(300_000);
  const kinds = async (id: string) => (await outbox(request, id)).map(row => row.kind);
  // Proven: two jobs, the first opened from its emailed link, then a third.
  const proven = `site-i-60-${stamp}@example.test`;
  const p1 = await postJob(request, { email: proven }), p2 = await postJob(request, { email: proven });
  await proveFromEmail(request, p1.requestId);
  const p3 = await postJob(request, { email: proven, task: "Carry each bagged order from the packing bench to the outbound shelf." });
  expect([p1.status, p2.status, p3.status]).toEqual([201, 201, 201]);
  expect(await kinds(p3.requestId)).toContain("task_received");
  expect((await firestoreDoc(request, `inboundRequests/${p3.requestId}`))?.intake_message_suppression ?? null).toBeNull();
  // Unproven: three jobs, none opened; the third's first email is held back. Listed all the same (owner, 2026-12-02); its
  // page is told, as one boolean, only that no code went yet (for the code's line at Accept, with "Email me a code").
  const unproven = `site-i-61-${stamp}@example.test`;
  const u = [await postJob(request, { email: unproven }), await postJob(request, { email: unproven }), await postJob(request, { email: unproven })];
  expect(u.map(job => job.status)).toEqual([201, 201, 201]);
  expect(await kinds(u[2].requestId)).not.toContain("task_received");
  const statusOf = async (token: string) => (await (await request.get(`${ORIGIN}/api/site-task-brief/${token}/status`)).json());
  const thirdStatus = await statusOf(u[2].token!);
  const third = thirdStatus.companyStatus?.described;
  expect(third).toMatchObject({ listed: true, unproven: true });
  expect(thirdStatus).toMatchObject({ proofCodeEntry: true, proofCodeHeld: true });
  // Nothing says why the email was held: no limit and no suppression (the page's own "outlook" carries an unrelated
  // `reason` key, null here).
  expect(JSON.stringify(thirdStatus)).not.toMatch(/limit|suppress/);
  expect(await statusOf(u[0].token!)).not.toHaveProperty("proofCodeHeld");
  // A fresh link (the expired page's "Email me a new link") still proves the poster when it is opened.
  expect((await request.post(`${ORIGIN}/api/site-task-brief/${u[2].token}/fresh-link`, { data: {} })).status()).toBe(202);
  const fresh = (await outbox(request, u[2].requestId)).find(row => row.kind === "fresh_link");
  expect(fresh, "the new link was queued").toBeTruthy();
  const freshToken = tokenOf(/https?:\/\/\S+\/capture-upload\/\S+/.exec(fresh!.body)?.[0]);
  expect(payloadOf(freshToken!).via).toBe("email");
  expect((await request.get(`${ORIGIN}/api/site-task-brief/${freshToken}/status`)).status()).toBe(200);
  await expect.poll(async () => Boolean((await firestoreDoc(request, `inboundRequests/${u[2].requestId}`))?.poster_email_proof), { timeout: 30_000 })
    .toBe(true);
  expect((await jobRecord(request, u[2].requestId)).access.listed).toBe(true);
  record("B-1", { proven: [p1, p2, p3].map(job => job.requestId), unproven: u.map(job => job.requestId), third });
  await dumpOutbox(request, "B-1", [p1, p2, p3, ...u].map(job => job.requestId));
});

// Findings B-3, I-3 and I-4, fixed (owner-approved, 2026-11-30): "Your jobs", "Email me a new link" and "Send the filming
// link" were outside every cap. Together they reach one address at most three times an hour, across jobs and kinds, and
// each answers exactly as a sent one does.
test("I-4/B-3: the fourth such email to one address within an hour is not sent, across jobs and kinds, with the same answer", async ({ request }) => {
  test.setTimeout(300_000);
  const directMail = async (on: boolean) => expect((await request.post(`${ORIGIN}/api/reliability/direct-mail?on=${on ? 1 : 0}`)).ok()).toBe(true);
  await directMail(true);
  try {
    const email = `site-i-70-${stamp}@example.test`;
    const a = await postJob(request, { email }), b = await postJob(request, { email });
    const strangerJob = await postJob(request, { email: `stranger-i-70-${stamp}@example.test` });
    expect([a.status, b.status, strangerJob.status]).toEqual([201, 201, 201]);
    const press = async (token: string, route: "your-jobs" | "fresh-link") => {
      const response = await request.post(`${ORIGIN}/api/site-task-brief/${token}/${route}`, { data: {} });
      return `${response.status()} ${await response.text()}`;
    };
    const film = async (token: string, to: string) => {
      const response = await request.post(`${ORIGIN}/api/site-task-brief/${token}/film-link/send`, { data: { channel: "email", to } });
      return `${response.status()} ${await response.text()}`;
    };
    // Filming-link emails only: with direct mail on, the outbox worker may also hand over this address's "Your Blueprint
    // job link" emails (the three this hour) while the case runs.
    const sentTo = async (to: string) => ((await (await request.get(`${ORIGIN}/api/reliability/direct-mail`)).json()).sent as Array<{ to: string[]; subject: string }>)
      .filter(row => row.to.includes(to.toLowerCase()) && /asked to film a job/i.test(row.subject)).length;
    const rows = async () => (await Promise.all([a, b].map(job => outbox(request, job.requestId)))).flat()
      .filter(row => row.kind === "your_jobs" || row.kind === "fresh_link").map(row => row.idempotencyKey).sort();
    const yourJobsSent = await press(a.token!, "your-jobs");
    const freshSent = await press(a.token!, "fresh-link");
    expect(await press(b.token!, "your-jobs")).toBe(yourJobsSent);
    expect(await rows()).toHaveLength(3);
    // The fourth this hour, from the other job and the other kind: not queued, the same answer.
    expect(await press(b.token!, "fresh-link")).toBe(freshSent);
    expect(await rows()).toHaveLength(3);
    // The filming link, from a stranger's job: sent to another address, held back for this one, the same answer.
    const filmSent = await film(strangerJob.token!, `floor-i-70-${stamp}@example.test`);
    expect(filmSent).toBe('200 {"ok":true,"channel":"email","sent":true}');
    expect(await sentTo(`floor-i-70-${stamp}@example.test`)).toBe(1);
    expect(await film(strangerJob.token!, email)).toBe(filmSent);
    expect(await sentTo(email)).toBe(0);
    // An address with no job at all gets the "Your jobs" answer a sent one gets.
    expect(await press("forged.token", "your-jobs")).toBe(yourJobsSent);
    record("I-4-B-3", { a: a.requestId, b: b.requestId, stranger: strangerJob.requestId, rows: await rows(), yourJobsSent, freshSent, filmSent });
    await dumpOutbox(request, "I-4-B-3", [a.requestId, b.requestId, strangerJob.requestId]);
  } finally { await directMail(false); }
});
