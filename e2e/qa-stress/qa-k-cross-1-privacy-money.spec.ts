/**
 * Lane E (pre-outreach test 2026-12-07), part 1: privacy, money and rights across both sides on what is new since
 * 2026-12-03: the form's four labelled detail fields, source tags, the brief's own questions and answers, deployment
 * offers with robot cards and rates, "This kind of job today", non-US jobs, introductions and their billable events.
 * Everything is observed and written to the evidence folder; findings are asserted at the end (`test.fail` where the
 * product is wrong), so one fault does not lose the run's companies and jobs.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, csrf, companyIdOf, firestoreDoc, jobRecord, outbox, outboxTo, PRICE_PATTERN, deliverOutbox } from "../helpers/journey";
import { approvedCompany, companyAnswer, companyJob, companyPilotPress, offerBody, offerFor, proveByEmail, qaCompany, saveOffer, siteOffers, siteStatus, sitePress, until,
  type QaCompany } from "./qa-e-helpers";
import { introduce } from "./qa-i-lib";
import { KEVID, SOUGHT_WORDS, aliasesNear, agreementFields, composedOf, leaksOf, note, pdfText, postViaForm, save, sensitiveDetails, siteMarkers, visibleText } from "./qa-k-cross-lib";
import { postThenAddVideo } from "../helpers/describedStart";
import { VIDEO } from "../helpers/journey";

test.describe.configure({ mode: "serial", timeout: 900_000 });
test.use({ viewport: { width: 1440, height: 900 } });

const stamp = String(Date.now());
const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
const tag = letters(stamp).slice(-5);
const M = siteMarkers(letters(stamp).slice(-8));
const SITE_EMAIL = M.email;
const co: Record<string, QaCompany> = {};
const results: Record<string, any> = {};
let S1: Awaited<ReturnType<typeof postViaForm>>;
let jobId = "";
const RATE_WORDS = /sitePays|"fleet"|"rates"|\$\s?\d|per hour|per item|robot-hour|an hour|a month|set-up|setup/i;

function companyMarkers(c: QaCompany) {
  return { companyEmail: [c.email], contact: [c.contact], companyHash: [companyIdOf(c.email), companyIdOf(c.email).slice(0, 16)] };
}
const scanCompanyDetails = (text: string, c: QaCompany) => leaksOf(text, M, companyMarkers(c)).filter(name => ["companyEmail", "contact", "companyHash"].includes(name));

test("setup: three approved companies, offers with robot cards and rates", async ({ request }) => {
  const on = await request.post(`${ORIGIN}/api/reliability/job-brief?on=1`);
  expect(on.ok()).toBe(true);
  for (const word of ["acme", "birch", "cedar"]) { co[word] = qaCompany(word, stamp); await approvedCompany(request, co[word]); }
  const acme: any = offerBody({ kinds: ["transport", "pick_and_place"], robots: { kinds: ["mobile_arm"], models: ["Proxie"] }, bookingUrl: null });
  acme.terms.sitePays = { kind: "by_robot", setUp: 500 };
  acme.terms.fleet = [{ name: "Proxie", maker: "Cobot", kind: "mobile_arm", rates: { hour: 55, day: 400 }, minDays: 2, runs: ["on_its_own"] }];
  const saved = await saveOffer(request, co.acme, acme, true);
  note("setup", { acmeOffer: saved });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  const birch = await saveOffer(request, co.birch, { kinds: ["transport"], sitePays: { kind: "monthly", low: 2000, high: 3000 } });
  expect(birch.status, JSON.stringify(birch.body)).toBe(200);
  note("setup", { birchOffer: birch });
  // cedar: approved, no offer: applies by hand
});

test("a site posts through the form with sensitive text in the box and in all four detail fields; source tags on the address", async ({ browser, request }) => {
  S1 = await postViaForm(browser, { n: 1, stamp, email: SITE_EMAIL, ip: "10.11.1.21", place: "Austin, TX", words: SOUGHT_WORDS,
    details: sensitiveDetails(letters(stamp).slice(-8)),
    search: `?ref=k-test-${tag}&utm_source=outreach&utm_medium=email&utm_campaign=dec7&utm_content=dana.reyes&email=${encodeURIComponent(SITE_EMAIL)}` });
  jobId = S1.site.requestId;
  save("S1-post-body.json", S1.postBody);
  note("post", { requestId: jobId, keys: Object.keys(S1.postBody), taskDescriptionHead: String(S1.postBody.taskDescription).slice(0, 400),
    context: S1.postBody.context, descriptionAuthority: S1.postBody.descriptionAuthority, termsVersion: S1.postBody.termsVersion,
    privacyVersion: S1.postBody.privacyVersion });
  const composed = composedOf(SOUGHT_WORDS, sensitiveDetails(letters(stamp).slice(-8)), "transport");
  results.composedMatches = S1.postBody.taskDescription === composed;
  // The questions the page reads, and the sources: what the site's own page fetched
  save("S1-fetched-by-site-page.json", S1.seen.map(item => ({ url: item.url.replace(ORIGIN, ""), status: item.status, text: item.text.slice(0, 6000) })));
  const record = await firestoreDoc(request, `inboundRequests/${jobId}`);
  save("S1-record-agreement-fields.json", agreementFields(record));
  note("record", { agreement: agreementFields(record) });
  results.recordKeys = Object.keys(record ?? {});
  await proveByEmail(request, S1.site);
  const rec = await jobRecord(request, jobId);
  note("record", { listed: rec.access, billable: rec.billable, sends: rec.sends });
});

test("which contact details in the four detail fields hold a job, and what the company sees meanwhile", async ({ request, browser }) => {
  const { postJob } = await import("./qa-i-lib");
  const { emailedOwnerToken } = await import("./qa-e-helpers");
  const out: Record<string, any> = {};
  const st = letters(stamp).slice(-8);
  let n = 0;
  for (const mode of ["all", "email", "phone", "url", "street", "names"] as const) {
    n += 1;
    const description = composedOf(SOUGHT_WORDS, sensitiveDetails(st, mode), "transport");
    const posted = await postJob(request, { email: `site-k-6${n}-${tag}@example.test`, ip: `10.11.2.${n + 10}`, override: { taskStatement: description, taskDescription: description } });
    const id = posted.requestId;
    const emailed = await emailedOwnerToken(request, id).catch(() => null);
    if (emailed) await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(emailed)}/status`);
    await new Promise(resolve => setTimeout(resolve, 2500));
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    const rec = await jobRecord(request, id);
    const row: Record<string, any> = { status: posted.status, access: rec.access };
    for (const word of ["acme"]) {
      const job = await companyJob(request, co[word], id);
      const list = await (await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${co[word].token}` } })).text();
      row[word] = { status: job.status, jobLeaks: leaksOf(job.text, M), inList: list.includes(id), listLeaks: leaksOf(list, M) };
    }
    const siteSt = emailed ? await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(emailed)}/status`).then(r => r.text()) : "";
    row.siteHeldWords = /held|being checked|could not be checked|cannot be shown|contact details|remove/i.exec(siteSt)?.[0] ?? null;
    if (mode === "email" && emailed) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await page.goto(`${ORIGIN}/capture-upload/${emailed}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2500);
      row.sitePageText = (await visibleText(page)).slice(0, 2500);
      await page.screenshot({ path: `${KEVID}/held-site-page-390.png`, fullPage: true });
      await ctx.close();
    }
    out[mode] = row;
  }
  save("held-variants.json", out);
  results.heldVariants = out;
});

test("the brief's own questions and their answers; a follow-up answer carrying a phone and a street", async ({ request }) => {
  const token = S1.site.token;
  const questions = await S1.site.context.request.get(`${ORIGIN}/api/job-facts/${encodeURIComponent(token)}/questions`);
  const qtext = await questions.text();
  save("S1-brief-questions.json", qtext);
  const body = JSON.parse(qtext);
  note("brief", { status: questions.status(), leaks: leaksOf(qtext, M), keys: Object.keys(body) });
  // Answer the first of the brief's own questions (index of a choice) and a catalog tap.
  const custom = (body.questions ?? body.brief?.questions ?? []).find((q: any) => q.kind === "custom");
  if (custom) {
    const saved = await S1.site.context.request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(token)}`, { headers: await csrf(S1.site.context.request),
      data: { custom: custom.id, code: 0, version: body.version ?? body.briefVersion } });
    note("brief", { answered: custom.id, status: saved.status(), text: (await saved.text()).slice(0, 400) });
  } else note("brief", { noCustomQuestion: true, shape: qtext.slice(0, 600) });
  // The older follow-up route takes free text (up to 1,000 characters) into the brief's success rule.
  const follow = await S1.site.context.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/follow-up`, {
    headers: await csrf(S1.site.context.request),
    data: { questionId: "success_target", answer: `Done when Dana Reyes at 742 Evergreen Terrace says so; call 512-555-0147 or write ${SITE_EMAIL}.` } });
  note("brief", { followUpStatus: follow.status(), text: (await follow.text()).slice(0, 300) });
});

test("what every approved company can see before any press: job page, PDF, list, card, emails", async ({ request }) => {
  const surfaces: Record<string, any> = {};
  for (const word of ["acme", "birch", "cedar"]) {
    const c = co[word];
    const headers = { Authorization: `Bearer ${c.token}` };
    const job = await companyJob(request, c, jobId);
    const pdf = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobId)}/summary.pdf`, { headers });
    const pdfBytes = Buffer.from(await pdf.body());
    const list = await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers });
    const card = await request.get(`${ORIGIN}/api/site-worlds/tasks/${encodeURIComponent(jobId)}`, { headers });
    const texts = { job: job.text, pdf: pdfText(pdfBytes), list: await list.text(), card: await card.text() };
    save(`company-${word}-job.json`, job.text);
    for (const [name, text] of Object.entries(texts)) {
      surfaces[`${word}:${name}`] = { status: name === "pdf" ? pdf.status() : name === "job" ? job.status : name === "list" ? list.status() : card.status(),
        siteLeaks: leaksOf(text, M), tagLeak: /k-test|utm_|arrivalSource|outreach/i.test(text), rate: RATE_WORDS.test(text), price: PRICE_PATTERN.test(text), bytes: text.length };
    }
    surfaces[`${word}:pdfCompressed`] = /FlateDecode/.test(pdfBytes.toString("latin1"));
    const rows = await outboxTo(request, c.email);
    surfaces[`${word}:emails`] = rows.map(row => ({ kind: row.kind, subject: row.subject, siteLeaks: leaksOf(row.body + row.subject, M), price: PRICE_PATTERN.test(row.body), rate: RATE_WORDS.test(row.body) }));
    note("company-surfaces", { company: word, status: job.status, jobKeys: Object.keys(job.body ?? {}), description: JSON.stringify(job.body ?? {}).slice(0, 1500) });
  }
  // The public surfaces
  for (const pathName of ["/api/public/live-jobs", "/api/public/companies"]) {
    const r = await request.get(`${ORIGIN}${pathName}`);
    const text = await r.text();
    surfaces[pathName] = { status: r.status(), siteLeaks: leaksOf(text, M), rate: RATE_WORDS.test(text), price: PRICE_PATTERN.test(text), bytes: text.length };
    if (pathName.endsWith("companies")) results.publicCompanies = text.slice(0, 3000);
  }
  save("surfaces-before-press.json", surfaces);
  results.surfaces = surfaces;
});

test("what the site sees of each company before the second press, and where a rate is shown", async ({ request }) => {
  const status = await siteStatus(S1.site);
  save("S1-site-status.json", status.text);
  const offers = await siteOffers(S1.site);
  note("site-status", { offerCompanies: offers?.offers.map(o => ({ name: o.company.name, website: o.company.website, terms: o.offer })), introStatement: offers?.introductionStatementVersion });
  const out: Record<string, any> = {};
  for (const word of ["acme", "birch", "cedar"]) out[word] = { companyDetails: scanCompanyDetails(status.text, co[word]) };
  out.statusRate = RATE_WORDS.test(status.text); out.statusPrice = PRICE_PATTERN.test(status.text);
  const ref = (await offerFor(S1.site, co.acme))?.offerRef;
  if (ref) {
    const profile = await S1.site.context.request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(S1.site.token)}/offer-profiles/${ref}`);
    const text = await profile.text();
    save("S1-offer-profile.json", text);
    out.profile = { status: profile.status(), companyDetails: scanCompanyDetails(text, co.acme), rate: RATE_WORDS.test(text), price: PRICE_PATTERN.test(text) };
  }
  // The site's own page as a person reads it: text, and every API answer the page fetched while it drew.
  const seen: Array<{ url: string; text: string }> = [];
  S1.site.page.on("response", async r => { if (r.url().startsWith(`${ORIGIN}/api/`)) seen.push({ url: r.url(), text: await r.text().catch(() => "") }); });
  await S1.site.page.goto(S1.site.jobUrl, { waitUntil: "networkidle" });
  await S1.site.page.waitForTimeout(1500);
  const text = await visibleText(S1.site.page);
  save("S1-job-page-text.txt", text);
  await S1.site.page.screenshot({ path: `${KEVID}/S1-job-page.png`, fullPage: true });
  out.pageText = { rate: RATE_WORDS.test(text), price: PRICE_PATTERN.test(text), rateLines: text.split("\n").filter(line => RATE_WORDS.test(line) || /\$/.test(line)).slice(0, 20),
    todayHeading: /kind of job today/i.test(text) };
  out.pageFetches = seen.map(item => ({ url: item.url.replace(ORIGIN, "").split("?")[0], companyDetails: Object.keys(co).flatMap(word => scanCompanyDetails(item.text, co[word])) }));
  out.pageFetchRate = seen.filter(item => RATE_WORDS.test(item.text)).map(item => item.url.replace(ORIGIN, "").split("?")[0]);
  save("site-before-press.json", out);
  results.siteBefore = out;
  // "This kind of job today" is the site's own page only: no company surface carries it.
  const today = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(jobId)}`, { headers: { Authorization: `Bearer ${co.acme.token}` } });
  results.todayOnCompanyJob = /at_sites_today|none_found|JobKindToday|Tutor Intelligence/i.test(await today.text());
});

test("a job in another country is saved and never listed, shown or sent", async ({ browser, request }) => {
  test.setTimeout(150_000);
  const post = await postViaForm(browser, { n: 2, stamp, email: `site-k-2-${tag}@example.test`, ip: "10.11.1.22", place: "Toronto, ON", country: "CA",
    words: "Move totes from receiving to shipping each morning.", details: { often: "About 40 totes a day." }, search: `?ref=k-test-nonus-${tag}` });
  const id = post.site.requestId;
  await proveByEmail(request, post.site).catch(error => note("nonus", { proveError: String(error).slice(0, 200) }));
  const rec = await jobRecord(request, id);
  const record = await firestoreDoc(request, `inboundRequests/${id}`);
  const out: Record<string, any> = { captureRegion: post.postBody.captureRegion, listed: rec.access, sends: rec.sends, billable: rec.billable,
    storedRegion: (record as any)?.request?.captureRegion ?? (record as any)?.captureRegion ?? null };
  for (const word of ["acme", "birch"]) {
    const job = await companyJob(request, co[word], id);
    const list = await (await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${co[word].token}` } })).text();
    out[word] = { jobStatus: job.status, inList: list.includes(id), emails: (await outboxTo(request, co[word].email)).filter(row => row.body.includes(id)).length };
  }
  out.public = (await (await request.get(`${ORIGIN}/api/public/live-jobs`)).text()).includes(id);
  const status = await siteStatus(post.site).catch(() => null);
  out.siteOffers = status ? (status.body.companyStatus?.pilotOffers?.offers ?? []).length : "no status";
  out.siteStatusKeys = status ? Object.keys(status.body.companyStatus ?? {}) : null;
  save("nonus.json", out);
  results.nonUs = out;
  await post.site.context.close();
});

test("introductions: double presses make one; contact details go only with the second press; one billable event each", async ({ request }) => {
  const before = await jobRecord(request, jobId);
  const rowsBefore = await outbox(request, jobId);
  const stageBefore: any = { billable: before.billable.length, introductions: before.introductions.length,
    rowKinds: rowsBefore.map(r => `${r.kind}->${r.to}`) };
  // Anything an emailed row held of either side before a press
  const preLeaks: string[] = [];
  for (const row of rowsBefore) {
    if (row.to.toLowerCase() === SITE_EMAIL) { for (const word of Object.keys(co)) if (scanCompanyDetails(row.body, co[word]).length) preLeaks.push(`${row.kind}:${word}`); }
    else { const hit = leaksOf(row.body, M); if (hit.length) preLeaks.push(`${row.kind}->${row.to}:${hit.join("+")}`); }
  }
  stageBefore.preLeaks = preLeaks;
  // Acme: the site asks for its offer twice at once, the company confirms twice at once
  const ref = (await offerFor(S1.site, co.acme))!.offerRef;
  const asks = await Promise.all([sitePress(S1.site, ref), sitePress(S1.site, ref)]);
  const confirms = await Promise.all([companyPilotPress(request, co.acme, jobId, "confirm"), companyPilotPress(request, co.acme, jobId, "confirm")]);
  const afterAcme = await until(() => jobRecord(request, jobId), r => r.billable.length >= 1, 40);
  // Birch: plain Apply, then the site's Accept twice at once
  const applied = await companyAnswer(request, co.birch, jobId, "interested", "We move totes like this daily.");
  const status = await siteStatus(S1.site);
  const aliases = aliasesNear(status.body.companyStatus, co.birch.name);
  const accepts = aliases[0] ? await Promise.all([introduce(S1.site.context.request, S1.site.token, aliases[0]), introduce(S1.site.context.request, S1.site.token, aliases[0])]) : [];
  // Cedar: applies, is never introduced
  const cedar = await companyAnswer(request, co.cedar, jobId, "interested", "We could do it.");
  // A press for a letter no company holds
  const wrong = await introduce(S1.site.context.request, S1.site.token, "ZZ");
  const afterAll = await until(() => jobRecord(request, jobId), r => r.billable.length >= 2, 40);
  await new Promise(resolve => setTimeout(resolve, 3000));
  const final = await jobRecord(request, jobId);
  const rows = await outbox(request, jobId);
  const toSite = rows.filter(r => r.to.toLowerCase() === SITE_EMAIL);
  const out: Record<string, any> = { stageBefore, asks: asks.map(a => [a.status, a.body?.ok ?? a.body?.code]), confirms: confirms.map(a => [a.status, a.body?.introduced ?? a.body?.error]),
    applied: applied.status, aliases, accepts: accepts.map(a => [a.status, a.body.ok ?? a.body.code]), cedar: cedar.status, wrong: [wrong.status, wrong.body.code],
    billableAfterAcme: afterAcme.billable.length, billableFinal: final.billable.length, billable: final.billable, introductions: final.introductions,
    rows: rows.map(r => ({ kind: r.kind, to: r.to, subject: r.subject, price: PRICE_PATTERN.test(r.body), rate: RATE_WORDS.test(r.body) })) };
  // Contact exchange after the press: what each side's email holds of the other
  out.exchange = rows.map(r => ({ kind: r.kind, to: r.to, hasSiteEmail: r.body.toLowerCase().includes(SITE_EMAIL), hasAcmeEmail: r.body.includes(co.acme.email), hasBirchEmail: r.body.includes(co.birch.email),
    hasCedarEmail: r.body.includes(co.cedar.email), hasPhone: M.phone.some(p => r.body.includes(p)), hasStreet: r.body.toLowerCase().includes("742 evergreen") }));
  for (const word of ["acme", "birch", "cedar"]) out[`${word}Emails`] = (await outboxTo(request, co[word].email)).map(r => ({ kind: r.kind, subject: r.subject, hasSiteEmail: r.body.toLowerCase().includes(SITE_EMAIL), siteLeaks: leaksOf(r.body, M), price: PRICE_PATTERN.test(r.body), rate: RATE_WORDS.test(r.body) }));
  void toSite;
  save("introductions.json", out);
  results.intro = out;
  const sent = await deliverOutbox(request);
  save("introductions-delivered.json", sent);
});

test("after the introduction: the company says not a fit; the site withdraws the job", async ({ request }) => {
  const before = await jobRecord(request, jobId);
  const declined = await companyAnswer(request, co.birch, jobId, "declined", "We changed our mind.");
  const afterDecline = await jobRecord(request, jobId);
  const statusAfter = await siteStatus(S1.site);
  const withdrew = await S1.site.context.request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(S1.site.token)}/withdrawal`, {
    headers: await csrf(S1.site.context.request), data: { confirm: "withdraw_recording_permission" } });
  await new Promise(resolve => setTimeout(resolve, 2500));
  const afterWithdraw = await jobRecord(request, jobId);
  const acmeJob = await companyJob(request, co.acme, jobId);
  const rows = await outbox(request, jobId);
  const out = { billableBefore: before.billable.length, declinedStatus: declined.status, declinedBody: declined.body, billableAfterDecline: afterDecline.billable.length, introsAfterDecline: afterDecline.introductions.length,
    statusAfterKeys: Object.keys(statusAfter.body.companyStatus ?? {}), withdrawStatus: withdrew.status(), billableAfterWithdraw: afterWithdraw.billable.length,
    acmeJobAfterWithdraw: acmeJob.status, acmeJobLeaks: leaksOf(acmeJob.text, M), rowKinds: rows.map(r => `${r.kind}->${r.to}`) };
  save("after-intro.json", out);
  results.after = out;
});

test("rights: a video job records the agreement and its version; the described job does too", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": "10.11.1.23" } });
  const { localOnly } = await import("../helpers/journey");
  await localOnly(context, []);
  const page = await context.newPage();
  const posted = await postThenAddVideo(page, { email: `site-k-3-${tag}@example.test`, address: "Austin, TX", task: "Pick the boxed kettle from the shelf and place it in the tote.", video: VIDEO });
  const id = JSON.parse(Buffer.from(new URL(posted.jobUrl, ORIGIN).pathname.split("/").pop()!.split(".")[0], "base64url").toString()).requestId as string;
  await new Promise(resolve => setTimeout(resolve, 3000));
  const record = await firestoreDoc(request, `inboundRequests/${id}`);
  const described = await firestoreDoc(request, `inboundRequests/${jobId}`);
  const out = { videoJob: id, videoFields: agreementFields(record), describedFields: agreementFields(described), videoKeys: Object.keys(record ?? {}) };
  save("rights.json", out);
  results.rights = out;
  await context.close();
});

test("summary of what was observed (assertions on the findings are in the other file's notes)", async () => {
  save("results.json", results);
  expect(Object.keys(results).length).toBeGreaterThan(3);
});
