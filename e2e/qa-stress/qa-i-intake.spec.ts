/**
 * Lane I (abuse and access), the public intake: a request that names another job's records, the bot trap and other bot
 * shapes, and a stranger who posts with someone else's email. API-level (Playwright's request), on the journey harness.
 */
import { test, expect } from "@playwright/test";
import crypto from "node:crypto";
import { ORIGIN, autoSend, firestoreDoc, jobRecord, outbox, outboxTo } from "../helpers/journey";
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

// Records findings I-9 (a wrong-typed field is a 500) and I-10 (no length limit on the place or company: a 220 KB place is a
// 500 and a 300 KB company name is saved); the trap itself and the invisible characters pass.
test("I-bot: the bot trap saves and emails nothing; other bot shapes are refused cleanly", async ({ request }) => {
  test.fail();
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
  for (const [name, row] of Object.entries(words) as Array<[string, { companyReadsPhone?: boolean; companyReadsEmail?: boolean }]>) {
    expect.soft(row.companyReadsPhone ?? false, `${name}: no company reads the phone number`).toBe(false);
    expect.soft(row.companyReadsEmail ?? false, `${name}: no company reads the email address`).toBe(false);
  }
});

// Records findings I-2 (after the address's owner opens the job from an emailed link, the stranger's own browser link
// gives that address to a company with one press) and I-4 (a stranger's job sends the real address several emails).
test("I-stranger: a stranger posting with someone else's email reaches nothing of theirs", async ({ request }) => {
  test.fail();
  test.setTimeout(300_000);
  const victimEmail = siteEmail(20);
  const victim = await postJob(request, { email: victimEmail, task: "Pick up each bin from the shelf and place it on the conveyor." });
  expect(victim.status).toBe(201);
  const victimOwner = await proveFromEmail(request, victim.requestId);
  await expect.poll(async () => (await jobRecord(request, victim.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
  const beforeStranger = (await outboxTo(request, victimEmail)).length;

  // The stranger, from another network, types the victim's address.
  const stranger = await postJob(request, { email: victimEmail, task: "Pick up each crate from the dock and place it on the pallet." });
  expect(stranger.status).toBe(201);
  const strangerToken = stranger.token!;
  expect(payloadOf(strangerToken).via, "the browser's link is not an emailed one").toBeUndefined();
  // The stranger opens its own job: no proof, never listed, never counted with the victim's.
  await request.get(`${ORIGIN}/api/site-task-brief/${strangerToken}/status`);
  const strangerDoc = await firestoreDoc(request, `inboundRequests/${stranger.requestId}`);
  const strangerAccess = (await jobRecord(request, stranger.requestId)).access;
  // "Your jobs" and "fresh link" pressed again and again from the stranger's job.
  const presses: number[] = [];
  for (let press = 0; press < 6; press++) presses.push((await request.post(`${ORIGIN}/api/site-task-brief/${strangerToken}/your-jobs`)).status());
  for (let press = 0; press < 6; press++) presses.push((await request.post(`${ORIGIN}/api/site-task-brief/${strangerToken}/fresh-link`)).status());
  void beforeStranger;
  const fromStranger = (await outbox(request, stranger.requestId)).filter(row => row.to === victimEmail.toLowerCase());
  const yourJobs = fromStranger.filter(row => row.kind === "your_jobs");

  // An address with no jobs at all, pressed the same way: does the answer or its timing tell the two apart?
  const nobody = await postJob(request, { email: `nobody-i-${stamp}@example.test` });
  const samples = { addressWithJobs: [] as number[], addressWithout: [] as number[] };
  const answers = { addressWithJobs: new Set<string>(), addressWithout: new Set<string>() };
  for (let i = 0; i < 12; i++) for (const [label, token] of [["addressWithJobs", strangerToken], ["addressWithout", nobody.token!]] as const) {
    const t0 = Date.now(); const r = await request.post(`${ORIGIN}/api/site-task-brief/${token}/your-jobs`);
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
    const opened = await request.post(`${ORIGIN}/api/your-jobs/${listLink}/open`, { data: { jobId: stranger.requestId } });
    const url = (await opened.json()).url as string;
    await request.get(`${ORIGIN}/api/site-task-brief/${tokenOf(url)}/status`);
    await expect.poll(async () => Boolean((await firestoreDoc(request, `inboundRequests/${stranger.requestId}`))?.poster_email_proof), { timeout: 20_000 })
      .toBe(true);
    // The stranger's own browser link still holds the job: may it now give the victim's address to a company?
    const east = await approvedCompany(request, companyI("east", stamp, 3));
    await autoSend(request);
    const applied = await applyTo(request, east, stranger.requestId);
    const aliases = ((await firestoreDoc(request, `inboundRequests/${stranger.requestId}`))?.company_aliases ?? {}) as Record<string, string>;
    const pressed = applied.status === 200 ? await introduce(request, strangerToken, aliases[east.companyId] ?? "A") : null;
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

  expect.soft(strangerAccess.listed, "the stranger's job is never listed").toBe(false);
  expect.soft(strangerDoc?.poster_email_proof ?? null, "a typed address proves nothing").toBeNull();
  for (const row of yourJobs) expect.soft(row.to, "Your jobs goes only to the job's own address").toBe(victimEmail.toLowerCase());
  expect.soft(enumeration.addressWithJobs.answers, "the same answer whether or not the address has jobs").toEqual(enumeration.addressWithout.answers);
  expect.soft(fromStranger.filter(row => row.kind !== "company_answered" && !row.kind.startsWith("introduction")).length,
    "the real owner's address gets at most one email from a stranger's job").toBeLessThanOrEqual(1);
  expect.soft(afterVictimOpens, "a link that never reached the address cannot give that address to a company")
    .not.toMatchObject({ strangerPressedAccept: { status: 200 } });
});

// Records finding I-5: the intake's per-address caps count a typed address, so a stranger who types a site's address
// three times locks that site out of posting, and the refusal tells a later poster that the address started jobs.
test("I-lockout: a stranger typing a site's address cannot stop that site posting its own job", async ({ request }) => {
  test.fail();
  test.setTimeout(180_000);
  const email = `site-i-90-${stamp}@example.test`;
  const stranger: number[] = [], ids: string[] = [];
  for (let i = 0; i < 3; i++) { const posted = await postJob(request, { email }); stranger.push(posted.status); ids.push(posted.requestId); }
  const real = await postJob(request, { email, task: "Pick up each carton from the conveyor and place it on the pallet." });
  record("I-lockout", { stranger, real: { status: real.status, code: real.body.code ?? null, message: real.body.message ?? null } });
  await dumpOutbox(request, "I-lockout", [...ids, real.requestId]);
  expect(stranger).toEqual([201, 201, 201]);
  expect.soft(real.status, "the site with that address can still post").toBe(201);
});
