/**
 * Stress test 2026-12-03, matrix part 2: the company side (brief 3b-3c, invariants 2-6 of 3i).
 *
 * - Fan-out at 0, 1, 5 and 50 approved companies: each gets the job once, on Find jobs and by one email, idempotent.
 * - Answers: Apply, Not a fit with a reason, Need more details with a question that plants names and a phone; Send my
 *   offer; Ask to meet and Confirm. Nothing of either side reaches the other before the site's second press.
 * - Meetings: Accept, "Accept this offer", Ask to meet + Confirm: one introduction, one billable event, one email to each
 *   side each; a second press changes nothing. An unproven poster's press is refused (invariant 6).
 * - Time: the 3-day application reminder, the 14-day wait on an unanswered Ask to meet, outcome questions at 14/45/90.
 *
 * Run alone under the emulators (a fresh database, so "0 companies" is zero):
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-matrix.config.ts e2e/qa-stress/qa-matrix-2-companies.spec.ts --trace off"
 */
import { expect, test, type APIRequestContext } from "@playwright/test";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT, autoSend, companyIdOf, csrf, deliverOutbox, firestoreDoc, outbox, type OutboxRow } from "../helpers/journey";
import { answer, approvedCompany, companyCall, harnessPost, introduce, offerBody, postJob, proveFromEmail,
  publishOffer, requestOffer, siteStatus, type Approved } from "./qa-g-lib";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { RUN, bannedWords, finding, leasedIp, save } from "./qa-matrix-lib";

test.describe.configure({ mode: "default", timeout: 600_000 });

const DAY = 86_400_000;
const letters = (value: string) => value.replace(/\d/g, d => "abcdefghij"[Number(d)]);
/** A company of this run, on its own address and IP (`companyG` runs out of IP octets past 55). */
function company(word: string, n: number) {
  const tag = `${letters(RUN)}${letters(String(n))}`;
  return { email: `ops-${tag}@${word}-robotics.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${tag}`,
    website: `https://${word}-robotics.example.test`, contact: `Riley ${word[0].toUpperCase()}${word.slice(1)}son`,
    password: "matrix-company-pass", ip: leasedIp(44) };
}
const siteEmail = (name: string) => `site-mx2-${name}-${RUN}@example.test`;

async function collection(request: APIRequestContext, path: string) {
  const out: Array<{ id: string; fields: Record<string, any> }> = [];
  let pageToken = "";
  do {
    const response = await request.get(`http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents/${path}?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`,
      { headers: { Authorization: "Bearer owner" } });
    const body = await response.json().catch(() => ({})) as { documents?: Array<{ name: string; fields: Record<string, any> }>; nextPageToken?: string };
    for (const doc of body.documents ?? []) out.push({ id: doc.name.split("/").pop()!, fields: doc.fields ?? {} });
    pageToken = body.nextPageToken ?? "";
  } while (pageToken);
  return out;
}
const str = (field: any) => field?.stringValue ?? null;
async function billable(request: APIRequestContext, requestId: string) {
  return (await collection(request, "billableEvents")).filter(doc => str(doc.fields.requestId) === requestId)
    .map(doc => ({ id: doc.id, companyId: str(doc.fields.companyId), kind: str(doc.fields.kind), status: str(doc.fields.status),
      price: doc.fields.priceUsd?.nullValue === undefined ? JSON.stringify(doc.fields.priceUsd) : null }));
}
/** The job's outbox rows as the harness reads them (decrypted), each address lower-cased. */
async function jobOutbox(request: APIRequestContext, requestId: string): Promise<OutboxRow[]> {
  return (await outbox(request, requestId)).map(row => ({ ...row, to: String(row.to ?? "").toLowerCase() }));
}
const entriesOf = (status: any): any[] => status?.companyStatus?.companies?.entries ?? [];

/* ------------------------------------------------------------------ fan-out */

test("fan-out at 0, 1, 5 and 50 companies: each company gets the job once, by card and one email", async ({ request }) => {
  const approved: Approved[] = [];
  const scales: Array<Record<string, unknown>> = [];
  for (const scale of [0, 1, 5, 50]) {
    const startApprove = Date.now();
    while (approved.length < scale) approved.push(await approvedCompany(request, company("fan", approved.length + 1) as never));
    const approveMs = Date.now() - startApprove;
    const site = await postJob(request, { email: siteEmail(`fan${scale}`) });
    await proveFromEmail(request, site);
    const sendStarted = Date.now();
    await autoSend(request);
    const sendMs = Date.now() - sendStarted;
    const rows = (await jobOutbox(request, site.requestId)).filter(row => row.kind === "robot_team_new_task");
    const to = rows.map(row => row.to.toLowerCase());
    const keys = rows.map(row => row.idempotencyKey);
    const sends = await collection(request, `inboundRequests/${site.requestId}/companySends`);
    const status = await siteStatus(request, site.token);
    const statusText = JSON.stringify(status.body);
    const sample = approved.length ? approved[approved.length - 1] : null;
    let findMs: number | null = null, onCard = null as boolean | null;
    if (sample) {
      const started = Date.now();
      const list = await companyCall(request, sample, "GET", "/api/site-worlds/tasks");
      findMs = Date.now() - started;
      onCard = (list.body?.items ?? []).some((item: { id: string }) => item.id === site.requestId);
    }
    // A second pass sends nothing more.
    await autoSend(request);
    const again = (await jobOutbox(request, site.requestId)).filter(row => row.kind === "robot_team_new_task").length;
    const row = { scale, approveMs, sendMs, findMs, onCard, emails: rows.length, distinctTo: new Set(to).size, distinctKeys: new Set(keys).size,
      sends: sends.length, afterSecondPass: again, noCompanyLine: /no company/i.test(statusText) };
    scales.push(row);
    finding(`fan-${scale}`, "5-one-email-per-company", rows.length === scale && new Set(to).size === scale && new Set(keys).size === scale, row);
    finding(`fan-${scale}`, "5-second-pass-sends-nothing", again === rows.length, row);
    finding(`fan-${scale}`, "3b-every-company-has-a-row", sends.length >= scale, row);
    if (sample) finding(`fan-${scale}`, "7-find-jobs-under-2s", (findMs ?? 0) < 2000 && onCard === true, row);
    for (const email of approved.map(item => item.email.toLowerCase()))
      if (!to.includes(email)) { finding(`fan-${scale}`, "5-company-not-emailed", false, { scale }); break; }
  }
  save("_summary", `matrix2-fanout-${RUN}.json`, scales);
});

/* ------------------------------------------------------------------ answers and meetings */

const PLANTED = { question: "Ask Maria at Harbor Fresh Foods, 512-555-0134, whether the cartons are taped before the line.",
  decline: "Not a fit: Dana Whitfield at Costco said the pallets are too tall.", reply: "Joe says yes, call dave@harborfresh.example.test." };

test("answers and the three ways to meet: nothing crosses before the second press; one introduction, one billable event, two emails each", async ({ request }) => {
  const [apply, decline, ask, offerer, asked, late] = [
    await approvedCompany(request, company("apply", 101) as never), await approvedCompany(request, company("decline", 102) as never),
    await approvedCompany(request, company("ask", 103) as never), await approvedCompany(request, company("offer", 104) as never),
    await approvedCompany(request, company("asked", 105) as never), await approvedCompany(request, company("late", 106) as never)];
  for (const who of [offerer, asked]) {
    const published = await publishOffer(request, who, offerBody());
    expect(published.status, JSON.stringify(published.body)).toBe(200);
  }
  const site = await postJob(request, { email: siteEmail("meet"), place: "1450 Quarry Lane, Austin, TX",
    task: "Pick up each sealed carton from the end of the conveyor and place it on the cart, about 120 an hour." });
  const token = await proveFromEmail(request, site);
  await autoSend(request);
  // The answers.
  expect((await answer(request, apply, site.requestId, "interested", "We can do this with one arm.")).status).toBeLessThan(300);
  expect((await answer(request, decline, site.requestId, "declined", PLANTED.decline)).status).toBeLessThan(300);
  expect((await answer(request, ask, site.requestId, "needs_something", PLANTED.question)).status).toBeLessThan(300);
  const sent = await companyCall(request, offerer, "POST", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}/pilot-request`,
    { decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
  finding("meet", "3c-send-my-offer-accepted", sent.status < 300, sent);
  await new Promise(resolve => setTimeout(resolve, 1500));

  // Before any second press: the site reads no company contact; companies read no site contact.
  const before = await siteStatus(request, token);
  const beforeText = JSON.stringify(before.body);
  const companyContacts = [apply, decline, ask, offerer, asked].flatMap(c => [c.email, c.contact]);
  finding("meet", "2-no-company-contact-on-site-page-before-meeting", !companyContacts.some(v => beforeText.toLowerCase().includes(v.toLowerCase())),
    companyContacts.filter(v => beforeText.toLowerCase().includes(v.toLowerCase())));
  for (const planted of ["Maria", "Harbor Fresh", "555-0134", "Dana Whitfield", "Costco"])
    finding("meet", `2-company-words-name-checked:${planted}`, !beforeText.includes(planted), planted);
  for (const who of [apply, offerer]) {
    const page = await companyCall(request, who, "GET", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}`);
    const text = JSON.stringify(page.body);
    finding("meet", `2-no-site-contact-on-company-page:${who.name}`, !text.includes(site.email) && !/1450 Quarry/i.test(text), { status: page.status });
  }
  save("meet", "site-status-before.json", before.body);

  // Accept on the plain application.
  const entries = entriesOf(before.body);
  const applyEntry = entries.find(entry => JSON.stringify(entry).includes(apply.name)) ?? entries.find(entry => entry.state === "interested");
  const pressAt = Date.now();
  const accepted = await introduce(request, token, String(applyEntry?.alias));
  finding("meet", "3c-accept-applies", accepted.status < 300, accepted);
  const again = await introduce(request, token, String(applyEntry?.alias));
  // "Accept this offer" on the offer the company sent; "Ask to meet" on the other offer, then the company confirms.
  const offerAccepted = await requestOffer(request, token, offerer.name);
  finding("meet", "3c-accept-this-offer", offerAccepted.status < 300, offerAccepted);
  const askedToMeet = await requestOffer(request, token, asked.name);
  finding("meet", "3c-ask-to-meet", askedToMeet.status < 300, askedToMeet);
  const confirmed = await companyCall(request, asked, "POST", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}/pilot-request`,
    { decision: "confirm", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION });
  finding("meet", "3c-company-confirms", confirmed.status < 300, confirmed);
  // The emails as queued, read before they go: a sent row gives up its address, subject and body (`captureOutbox.ts`), so
  // what an email says is read here and how often it went is read after delivery, by its kind and key.
  const queued = await jobOutbox(request, site.requestId);
  await deliverOutbox(request);

  // Invariants: one introduction and one billable event per company met; an email to each side each, once.
  const events = await billable(request, site.requestId);
  for (const who of [apply, offerer, asked]) {
    const mine = events.filter(event => event.companyId === who.companyId);
    finding("meet", `4-6-one-billable-event:${who.name}`, mine.length === 1 && mine.every(event => event.price === null), mine);
    const intro = await firestoreDoc(request, `inboundRequests/${site.requestId}/introductions/${who.companyId}`);
    finding("meet", `3c-one-introduction:${who.name}`, Boolean(intro), Boolean(intro));
  }
  finding("meet", "4-no-billable-event-for-companies-not-met", events.every(event => [apply, offerer, asked].some(c => c.companyId === event.companyId)), events);
  finding("meet", "5-second-press-changes-nothing", (again.status < 300 || again.status === 409) && events.length === 3, { again, events: events.length });
  const rows = await jobOutbox(request, site.requestId);
  const siteAddress = site.email.toLowerCase();
  save("meet", "outbox.json", queued.map(row => ({ kind: row.kind, to: !row.to ? "(sent)" : row.to === siteAddress ? "site" : "company",
    status: row.status, subject: row.subject })));
  for (const who of [apply, offerer, asked]) {
    const id = who.companyId;
    const mine = (list: OutboxRow[], kind: string) => list.filter(row => row.kind === kind && row.idempotencyKey.includes(id));
    // One email each side, each sent once.
    const toCompany = mine(rows, "introduction_made_company"), toSite = mine(rows, "introduction_made_site");
    finding("meet", `5-company-meeting-email-once:${who.name}`, toCompany.length === 1 && toCompany[0].status === "sent", toCompany.map(row => row.status));
    finding("meet", `5-site-meeting-email-once:${who.name}`, toSite.length === 1 && toSite[0].status === "sent", toSite.map(row => row.status));
    // What each says, as queued: each side gets the other's address, each at its own.
    const [companyQueued] = mine(queued, "introduction_made_company"), [siteQueued] = mine(queued, "introduction_made_site");
    finding("meet", `2-site-contact-reaches-company-after-meeting:${who.name}`, Boolean(companyQueued?.body.includes(site.email))
      && companyQueued?.to === who.email.toLowerCase(), { status: companyQueued?.status ?? null });
    finding("meet", `2-company-contact-reaches-site-after-meeting:${who.name}`, Boolean(siteQueued?.body.includes(who.email))
      && siteQueued?.to === siteAddress, { status: siteQueued?.status ?? null });
  }
  // Nothing queued for the companies not met carries the site's address.
  for (const who of [decline, ask, late])
    finding("meet", `2-no-site-contact-to-company-not-met:${who.name}`, !queued.some(row => row.to === who.email.toLowerCase() && row.body.includes(site.email)), null);
  // Words in every email of the job, as queued.
  for (const row of queued) {
    const words = bannedWords(`${row.subject}\n${row.body}`, [site.task]);
    finding("meet", `3-email-words:${row.kind}`, words.length === 0, words);
  }
  save("meet", "summary.json", { pressMs: Date.now() - pressAt, events, introductions: 3 });

  // The site answers the question: its reply is name-checked before the company reads it.
  const status = await siteStatus(request, token);
  const askEntry = entriesOf(status.body).find(entry => entry.state === "needs_something");
  // The company's question as the site's page carries it: `question.id` on its entry (`jobCompanies.ts`).
  const questionId = askEntry?.question?.id;
  if (askEntry?.alias && questionId) {
    const reply = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/clarifications`,
      { headers: await csrf(request), data: { alias: askEntry.alias, questionId, answer: PLANTED.reply } });
    const replied = reply.status();
    await new Promise(resolve => setTimeout(resolve, 1500));
    const page = await companyCall(request, ask, "GET", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}`);
    const text = JSON.stringify(page.body);
    finding("meet", "2-site-reply-name-checked", !/\bJoe\b|dave@|harborfresh/i.test(text), { replied, pageStatus: page.status });
  } else finding("meet", "3c-question-shown-to-site", false, { states: entriesOf(status.body).map(entry => entry.state), questionId: Boolean(questionId) });

  // A late application waits; the 3-day reminder names it once.
  expect((await answer(request, late, site.requestId, "interested", "We can start next month.")).status).toBeLessThan(300);
  const remindAt = Date.now() + 3 * DAY + 60_000;
  await harnessPost(request, `audit-sweep?name=application-reminders&atMs=${remindAt}`);
  await harnessPost(request, `audit-sweep?name=application-reminders&atMs=${remindAt + 60_000}`);
  const reminders = (await jobOutbox(request, site.requestId)).filter(row => row.kind === "site_application_reminder");
  finding("meet", "3c-3-day-reminder-once", reminders.length === 1, reminders.map(row => row.subject));

  // Outcome questions at 14, 45 and 90 days: one per side per date, never twice.
  const counts: Record<string, number> = {};
  for (const day of [14, 45, 90]) {
    await harnessPost(request, `outcomes?atMs=${pressAt + day * DAY + 3_600_000}`);
    await harnessPost(request, `outcomes?atMs=${pressAt + day * DAY + 7_200_000}`);
    counts[day] = (await jobOutbox(request, site.requestId)).filter(row => /outcome/i.test(row.kind)).length;
  }
  save("meet", "outcomes.json", counts);
  finding("meet", "3c-outcome-questions-each-date-once", counts[14] > 0 && counts[45] > counts[14] && counts[90] > counts[45]
    && counts[90] <= 3 * 2 * 3, counts);
});

test("an Ask to meet the company never answers ends at 14 days; the site is told once", async ({ request }) => {
  const asked = await approvedCompany(request, company("silent", 201) as never);
  expect((await publishOffer(request, asked, offerBody())).status).toBe(200);
  const site = await postJob(request, { email: siteEmail("wait") });
  const token = await proveFromEmail(request, site);
  await autoSend(request);
  const pressed = await requestOffer(request, token, asked.name);
  expect(pressed.status, JSON.stringify(pressed.body)).toBeLessThan(300);
  const at = Date.now();
  await harnessPost(request, `audit-sweep?name=pilot-waits&atMs=${at + 13 * DAY}`);
  const early = (await jobOutbox(request, site.requestId)).filter(row => row.kind === "pilot_request_ended_site").length;
  await harnessPost(request, `audit-sweep?name=pilot-waits&atMs=${at + 14 * DAY + 3_600_000}`);
  await harnessPost(request, `audit-sweep?name=pilot-waits&atMs=${at + 15 * DAY}`);
  const rows = await jobOutbox(request, site.requestId);
  const ended = rows.filter(row => row.kind === "pilot_request_ended_site");
  finding("wait", "3c-14-day-wait-ends-once", early === 0 && ended.length === 1, { early, ended: ended.length });
  finding("wait", "4-no-billable-event-without-meeting", (await billable(request, site.requestId)).length === 0, null);
  const reminders = rows.filter(row => row.kind === "pilot_request_reminder" || /reminder/i.test(row.kind));
  save("wait", "outbox.json", rows.map(row => ({ kind: row.kind, to: row.to === site.email ? "site" : "company", status: row.status })));
  finding("wait", "5-company-reminded-at-most-once", reminders.filter(row => row.to.toLowerCase() === asked.email.toLowerCase()).length <= 1, reminders.length);
});

test("an unproven poster's Accept is refused: no introduction, no billable event, no contact (invariant 6)", async ({ request }) => {
  const applicant = await approvedCompany(request, company("unproven", 301) as never);
  const site = await postJob(request, { email: siteEmail("unproven") });
  await autoSend(request);
  expect((await answer(request, applicant, site.requestId, "interested", "Yes.")).status).toBeLessThan(300);
  const status = await siteStatus(request, site.token);
  const entry = entriesOf(status.body).find(item => item.state === "interested");
  const pressed = await introduce(request, site.token, String(entry?.alias));
  const events = await billable(request, site.requestId);
  const rows = await jobOutbox(request, site.requestId);
  finding("unproven", "6-press-needs-proof", pressed.status >= 400 && events.length === 0
    && !rows.some(row => row.to.toLowerCase() === applicant.email.toLowerCase() && row.body.includes(site.email)), { pressed, events: events.length });
  finding("unproven", "2-company-not-named-to-unproven-poster", !JSON.stringify(status.body).includes(applicant.name), null);
});

export { companyIdOf };
