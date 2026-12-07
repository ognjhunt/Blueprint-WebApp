/**
 * Lane E, stress test of 2026-11-29: the two-press introduction on jobs posted with no video, and its billable event.
 * "Ask to meet" then Confirm; "Send my offer" then "Accept this offer"; "Agree to meet as soon as a site asks"
 * and an offer changed after it; a decline with a reason; Not a fit after Confirm; concurrent presses; a stale press after
 * the offer changed; a withdrawn job; an unlisted job; the booking link; and the "On Blueprint" counts.
 *
 * Every introduction is checked for exactly one billable event with no price or amount, both sides emailed once with
 * the other's details (the booking link only to the site), the deployment sheet on both pages, and no "a company
 * applied" email to a site being introduced (`GET /api/reliability/job`, the outbox, one real delivery pass).
 *
 * Harness: real handlers on the Firebase emulators (`scripts/qa/answer-journey-local-app.ts`); no video anywhere.
 */
import { test, expect, type APIRequestContext, type Browser } from "@playwright/test";
import { ORIGIN, companyIdOf, csrf, deliverOutbox, firestoreDoc, jobRecord, outbox, PRICE_PATTERN, type SentMail } from "../helpers/journey";
import { approvedCompany, gap, gapHolds, gaps, companyAnswer, companyJob, companyPilotPress, dumpOutbox, EVIDENCE, log, offerFor, postDescribed, proveByEmail,
  offerBody, qaCompany, readOffer, saveOffer, siteOffers, sitePress, siteStatus, until, type QaCompany, type Site } from "./qa-e-helpers";
import { PILOT_REQUEST_REFUSAL_SENTENCES } from "../../client/src/lib/pilotOffers";

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

const stamp = String(Date.now() + 7);
const missing: string[] = [];
const companies: Record<string, QaCompany> = {};
const sites: Record<string, Site> = {};
let siteNumber = 300;
const PICK = "Move cartons from the conveyor onto the cart.";
const delivered: SentMail[] = [];
const findings: Array<Record<string, unknown>> = [];

async function job(browser: Browser, request: APIRequestContext, name: string, options: { unproven?: boolean; task?: string; place?: string } = {}) {
  const posted = await postDescribed(browser, missing, { n: ++siteNumber, stamp, place: options.place ?? "Austin, TX", task: options.task ?? PICK });
  sites[name] = posted;
  if (!options.unproven) await proveByEmail(request, posted);
  return posted;
}
/** Accept under Applicants, as the site's row presses it (`/introductions`), under the sentence its page shows. */
async function accept(site: Site, company: QaCompany, request: APIRequestContext) {
  const alias = await aliasOf(request, site, company);
  const statementVersion = (await siteOffers(site))?.introductionStatementVersion;
  const response = await site.context.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/introductions`, {
    headers: await csrf(site.context.request), data: { alias, statementVersion } });
  return { status: response.status(), body: await response.json().catch(() => null) as Record<string, any> | null };
}
const deliver = async (request: APIRequestContext) => { const sent = await deliverOutbox(request); delivered.push(...sent); return sent; };
const live = (rows: Array<Record<string, any>>) => rows.filter(row => row.status !== "void");
const aliasOf = async (request: APIRequestContext, site: Site, company: QaCompany) =>
  ((await firestoreDoc(request, `inboundRequests/${site.requestId}`))?.company_aliases as Record<string, string> | undefined)?.[companyIdOf(company.email)];

/**
 * The company's introduction subject says how it was made (stress test 2026-11-29, J-17): the site asked first (by hand
 * or at once), the company sent first, or the site accepted its application under Applicants.
 */
const companySubjectFor = (label: string) => ["send-accept", "concurrent accepts"].includes(label) ? "A site accepted your deployment offer"
  // A site's press on a company that had applied is recorded as Accept records it (E-9, lead's review 2026-11-30).
  : ["asked, applied by form, accepted under Applicants", "re-applied after not a fit", "not a fit, then applied, then asked"].includes(label)
    ? "A site accepted your application"
  : "You agreed to meet a site that asked for your offer";
/** What every introduction must hold, once its emails went: one event, one each side, the booking link only to the site. */
async function introductionHolds(request: APIRequestContext, site: Site, company: QaCompany, label: string, sentNow: SentMail[]) {
  const record = await jobRecord(request, site.requestId);
  const events = record.billable.filter(row => row.companyId === companyIdOf(company.email));
  const rows = await outbox(request, site.requestId);
  // A sent row's address and words are cleared (`captureOutbox.ts`): rows are told apart by their keys.
  const id = companyIdOf(company.email);
  const alias = await aliasOf(request, site, company);
  const companyRows = rows.filter(row => row.kind === "introduction_made_company" && row.idempotencyKey.includes(id));
  const siteRows = rows.filter(row => row.kind === "introduction_made_site" && row.idempotencyKey.includes(id));
  // "A company applied": the company's application emails (Apply or Tested it: can do), not its "not a fit" or question.
  const applied = rows.filter(row => row.kind === "company_answered" && alias
    && new RegExp(`:company_answered:${alias}-(?:interested|tested_can_do)$`).test(row.idempotencyKey));
  const toSite = sentNow.filter(mail => mail.to.includes(site.email.toLowerCase()));
  const toCompany = sentNow.filter(mail => mail.to.includes(company.email.toLowerCase()));
  const allToSite = delivered.filter(mail => mail.to.includes(site.email.toLowerCase()));
  const result = { label, requestId: site.requestId, events, introductions: record.introductions.length,
    companyRows: companyRows.map(row => row.status), siteRows: siteRows.map(row => row.status),
    applied: applied.map(row => ({ key: row.idempotencyKey, status: row.status })), toSite: toSite.map(mail => mail.subject),
    toCompany: toCompany.map(mail => mail.subject), allToSite: allToSite.map(mail => mail.subject) };
  await log("introductions", result);
  expect(live(events), `${label}: one standing billable event`).toHaveLength(1);
  const [event] = live(events);
  expect(event.priceUsd, label).toBeNull();
  expect(event.status, label).toBe("recorded_no_price");
  expect(Object.keys(event).filter(key => /amount|price|fee|charge|usd|cents/i.test(key) && key !== "priceUsd"), label).toEqual([]);
  expect(typeof event.madeAtIso, `${label}: made once the company's email was sent`).toBe("string");
  expect(companyRows.filter(row => row.status === "sent"), `${label}: the company's introduction email`).toHaveLength(1);
  expect(siteRows.filter(row => row.status === "sent"), `${label}: the site's introduction email`).toHaveLength(1);
  expect(allToSite.filter(mail => mail.subject === `Meet ${company.name}`), `${label}: one "Meet" email`).toHaveLength(1);
  expect(delivered.filter(mail => mail.to.includes(company.email.toLowerCase()) && mail.subject === companySubjectFor(label)
    && toCompany.includes(mail)).length, `${label}: the company's email in this pass`).toBe(1);
  // No "a company applied" email went to a site being introduced to that company.
  await gap("applied-email-to-introduced-site", applied.every(row => row.status !== "sent"), { label, applied: applied.map(row => row.status) });
  return { event, rows };
}

test("companies publish their offers", async ({ request }) => {
  test.setTimeout(300_000);
  for (const word of ["elm", "fir", "poplar", "quince", "rowan", "spruce", "tamarack", "willow", "yew", "zelkova", "hemlock"]) {
    companies[word] = qaCompany(word, stamp);
    await approvedCompany(request, companies[word]);
  }
  const { elm, fir, poplar, quince, rowan, spruce, tamarack, willow, yew, zelkova } = companies;
  const pick = { kinds: ["pick_and_place"] };
  expect((await saveOffer(request, elm, { ...pick, bookingUrl: "https://calendly.com/elm-qa-e", robots: { kinds: ["arm"], models: ["UR10e"] } })).status).toBe(200);
  expect((await saveOffer(request, fir, { ...pick, sitePays: { kind: "monthly", low: 1500, high: 2500 }, bookingUrl: `${fir.website}/book` })).status).toBe(200);
  expect((await saveOffer(request, poplar, { ...pick, autoIntroduce: true, bookingUrl: "https://calendly.com/poplar-qa-e" })).status).toBe(200);
  expect((await saveOffer(request, quince, { ...pick, autoIntroduce: true })).status).toBe(200);
  for (const company of [rowan, spruce, tamarack, willow, yew, companies.hemlock]) expect((await saveOffer(request, company, pick)).status).toBe(200);
  // Zelkova publishes after the jobs below are posted (the notice and the stale press use it).
  void zelkova;
});

test("Ask to meet, then Confirm: one billable event, one email each side, the booking link only to the site", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { elm } = companies;
  const site = await job(browser, request, "request-confirm");
  const offer = await offerFor(site, elm);
  expect(offer, "elm's offer fits").toBeTruthy();
  const before = (await siteStatus(site)).text;
  for (const secret of [elm.email, elm.contact, "calendly.com/elm-qa-e", companyIdOf(elm.email)]) expect(before, secret).not.toContain(secret);
  // The company's page for the site opened from the offer: no contact detail either.
  const profile = await site.context.request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/offer-profiles/${offer!.offerRef}`);
  const profileText = await profile.text();
  await log("introductions", { case: "offer profile", status: profile.status(), profileText });
  for (const secret of [elm.email, elm.contact, "calendly.com/elm-qa-e", companyIdOf(elm.email)]) expect(profileText, secret).not.toContain(secret);

  const pressed = await sitePress(site, offer!.offerRef);
  expect(pressed.status, JSON.stringify(pressed.body)).toBe(200);
  expect(pressed.body?.introduced).toBeUndefined();
  // The company is told by email: no figure, nothing of the site.
  const asked = (await outbox(request, site.requestId)).filter(row => row.kind === "pilot_requested_company");
  expect(asked.map(row => row.to)).toEqual([elm.email.toLowerCase()]);
  for (const secret of [site.email, "Austin", site.place]) expect(`${asked[0].subject}\n${asked[0].body}`).not.toContain(secret);
  expect(`${asked[0].subject}\n${asked[0].body}`).not.toMatch(PRICE_PATTERN);
  const companyPage = await companyJob(request, elm, site.requestId);
  expect(companyPage.body?.pilotRequest?.state).toBe("requested");
  expect(companyPage.text).not.toContain(site.email);
  // A second press changes nothing.
  const second = await sitePress(site, offer!.offerRef);
  expect(second.body?.requestedAtIso).toBe(pressed.body?.requestedAtIso);
  expect((await outbox(request, site.requestId)).filter(row => row.kind === "pilot_requested_company")).toHaveLength(1);
  expect((await jobRecord(request, site.requestId)).billable).toEqual([]);

  const confirmed = await companyPilotPress(request, elm, site.requestId, "confirm");
  expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
  expect(confirmed.body?.introduced).toBe(true);
  const rows = await outbox(request, site.requestId);
  const companyRow = rows.find(row => row.kind === "introduction_made_company")!;
  const siteRow = rows.find(row => row.kind === "introduction_made_site")!;
  // The booking link only to the site, with the company's details; the company gets the site's.
  expect(siteRow.body).toContain("https://calendly.com/elm-qa-e");
  expect(siteRow.body).toContain(elm.email);
  expect(siteRow.body).toContain(elm.contact);
  expect(companyRow.body).not.toContain("calendly.com/elm-qa-e");
  expect(companyRow.body).toContain(site.email);
  await log("introductions", { case: "request-confirm emails", companyRow: { subject: companyRow.subject, body: companyRow.body },
    siteRow: { subject: siteRow.subject, body: siteRow.body } });
  const sentNow = await deliver(request);
  await introductionHolds(request, site, elm, "request-confirm", sentNow);
  // A second Confirm and a third press record nothing more.
  expect((await companyPilotPress(request, elm, site.requestId, "confirm")).body?.introduced).toBe(true);
  await sitePress(site, offer!.offerRef);
  expect(live((await jobRecord(request, site.requestId)).billable)).toHaveLength(1);
  // The deployment sheet on both pages.
  const after = await offerFor(site, elm);
  expect(after?.request?.state).toBe("confirmed");
  expect(after?.request?.sheet?.terms).toBeTruthy();
  expect((await companyJob(request, elm, site.requestId)).body?.pilotSheet).toBeTruthy();
  // The site's page in its browser: the sheet, folded, and the booking button under Applicants.
  await site.page.goto(site.jobUrl);
  await expect(site.page.getByText("Deployment sheet").first()).toBeVisible({ timeout: 30_000 });
  await expect(site.page.getByRole("link", { name: /^Book a call with / })).toBeVisible();
  await site.page.screenshot({ path: `${EVIDENCE}/screens/intro-request-confirm-site.png`, fullPage: true });
});

test("Send my offer, then Accept this offer; the 'a company applied' email cancelled for a site being introduced", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { fir } = companies;
  const site = await job(browser, request, "send-accept");
  const page = await companyJob(request, fir, site.requestId);
  expect(page.body?.pilotOfferFit?.terms).toBeTruthy();
  const sent = await companyPilotPress(request, fir, site.requestId, "offer");
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  expect(sent.body?.offeredAtIso).toBeTruthy();
  const offer = await offerFor(site, fir);
  expect(offer?.request?.state).toBe("offered");
  expect((await jobRecord(request, site.requestId)).billable).toEqual([]);
  // The site has not accepted yet: the "a company applied" email is owed, and not sent yet.
  const appliedBefore = (await outbox(request, site.requestId)).filter(row => row.kind === "company_answered");
  await log("introductions", { case: "send-accept applied before accept", applied: appliedBefore.map(row => ({ status: row.status, subject: row.subject, body: row.body })) });
  // The site's browser: "Accept this offer", on the company's one card under Applicants (walk 2026-12-02, F3,
  // `offerOfApplicant`): a company that sent its offer applied with it, so its offer is drawn in its Applicants card and
  // left out of the offers that fit.
  await site.page.goto(site.jobUrl);
  const card = site.page.getByRole("region", { name: "Applicants" }).getByRole("listitem")
    .filter({ has: site.page.getByRole("heading", { name: fir.name }) });
  await expect(site.page.locator("section.site-pilot-offers").getByRole("heading", { name: fir.name }),
    "one card per company: not among the offers too").toHaveCount(0);
  await expect(card.getByRole("button", { name: "Accept this offer" })).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("Company's figure, not a quote");
  await site.page.screenshot({ path: `${EVIDENCE}/screens/intro-send-accept-before.png`, fullPage: true });
  const accepted = site.page.waitForResponse(response => response.url().endsWith("/pilot-requests"));
  await card.getByRole("button", { name: "Accept this offer" }).click();
  expect((await (await accepted).json()).introduced).toBe(true);
  const sentNow = await deliver(request);
  const { rows } = await introductionHolds(request, site, fir, "send-accept", sentNow);
  const siteRow = rows.find(row => row.kind === "introduction_made_site");
  void siteRow;
  // The booking link on the company's own website, in the site's email only (the row is cleared once sent: read the payload).
  await site.page.reload();
  await expect(card.getByText("Deployment sheet")).toBeVisible({ timeout: 30_000 });
  expect((await companyJob(request, fir, site.requestId)).body?.pilotSheet).toBeTruthy();
  await site.page.screenshot({ path: `${EVIDENCE}/screens/intro-send-accept-after.png`, fullPage: true });
});

test("Send my offer, the 'a company applied' email goes, then Accept: one 'Meet' email and one event", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { fir } = companies;
  const site = await job(browser, request, "send-deliver-accept");
  expect((await companyPilotPress(request, fir, site.requestId, "offer")).status).toBe(200);
  const first = await deliver(request);
  const appliedSent = first.filter(mail => mail.to.includes(site.email.toLowerCase()));
  await log("introductions", { case: "send-deliver-accept first pass to site", subjects: appliedSent.map(mail => mail.subject) });
  const offer = await offerFor(site, fir);
  const accepted = await sitePress(site, offer!.offerRef);
  expect(accepted.body?.introduced).toBe(true);
  const sentNow = await deliver(request);
  const record = await jobRecord(request, site.requestId);
  expect(live(record.billable.filter(row => row.companyId === companyIdOf(fir.email)))).toHaveLength(1);
  expect(sentNow.filter(mail => mail.to.includes(site.email.toLowerCase())).length).toBe(1);
});

test("Agree to meet as soon as a site asks: the press is the introduction; a changed offer waits for Confirm", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { poplar, quince } = companies;
  const site = await job(browser, request, "auto");
  const offer = await offerFor(site, poplar);
  expect(offer?.introducesAtOnce).toBe(true);
  const pressed = await sitePress(site, offer!.offerRef);
  expect(pressed.status, JSON.stringify(pressed.body)).toBe(200);
  expect(pressed.body?.introduced).toBe(true);
  expect((await outbox(request, site.requestId)).filter(row => row.kind === "pilot_requested_company")).toEqual([]);
  const sentNow = await deliver(request);
  await introductionHolds(request, site, poplar, "auto", sentNow);
  expect((await companyJob(request, poplar, site.requestId)).body?.pilotSheet).toBeTruthy();

  // Quince turned the switch on, then changed its offer through a save that did not carry the switch's choice (the form
  // asks "Keep agreeing to meet as soon as a site asks" beside Publish and sends it, owner 2026-12-02): the press waits for
  // its Confirm, and its form reads that the agreement on record does not act for the offer as it stands.
  const changed = await saveOffer(request, quince, { kinds: ["pick_and_place"], weeks: 6 });
  expect(changed.status).toBe(200);
  expect(changed.body?.offer?.autoIntroduce).toBe(true);
  expect(changed.body?.offer?.autoIntroduceActs).toBe(false);
  const waiting = await job(browser, request, "auto-changed");
  const quinceOffer = await offerFor(waiting, quince);
  expect(quinceOffer?.introducesAtOnce, "no 'Agrees to meet at once' tag for a changed offer").toBeUndefined();
  const asked = await sitePress(waiting, quinceOffer!.offerRef);
  expect(asked.status).toBe(200);
  expect(asked.body?.introduced).toBeUndefined();
  expect((await jobRecord(request, waiting.requestId)).billable).toEqual([]);
  expect((await outbox(request, waiting.requestId)).filter(row => row.kind === "pilot_requested_company").map(row => row.to)).toEqual([quince.email.toLowerCase()]);
  expect((await companyPilotPress(request, quince, waiting.requestId, "confirm")).body?.introduced).toBe(true);
  await introductionHolds(request, waiting, quince, "auto-changed then confirm", await deliver(request));

  // The form sends the switch with every save ("Keep agreeing" checked): saving a changed offer with the switch on agrees
  // again, for that offer.
  const again = await saveOffer(request, quince, { kinds: ["pick_and_place"], weeks: 8, autoIntroduce: true });
  expect(again.status).toBe(200);
  const third = await job(browser, request, "auto-re-agreed");
  const thirdOffer = await offerFor(third, quince);
  await log("introductions", { case: "auto re-agreed", introducesAtOnce: thirdOffer?.introducesAtOnce ?? false });
  expect(thirdOffer?.introducesAtOnce).toBe(true);
  expect((await sitePress(third, thirdOffer!.offerRef)).body?.introduced).toBe(true);
  await introductionHolds(request, third, quince, "auto re-agreed", await deliver(request));
});

test("a company declines with a reason: what the site sees is its words with its people and contact details out", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { rowan } = companies;
  const plain = await job(browser, request, "decline-plain");
  const contact = await job(browser, request, "decline-contact");
  for (const site of [plain, contact]) expect((await sitePress(site, (await offerFor(site, rowan))!.offerRef)).status).toBe(200);
  expect((await companyAnswer(request, rowan, plain.requestId, "declined", "We have no crew free in Texas until spring.")).status).toBe(200);
  const reason = `No crew free. Call ${rowan.contact} on 415 555 0101 or write to ${rowan.email}; ask for Dana Whitfield.`;
  expect((await companyAnswer(request, rowan, contact.requestId, "declined", reason)).status).toBe(200);
  const plainOffer = await offerFor(plain, rowan);
  const contactOffer = await offerFor(contact, rowan);
  await log("introductions", { case: "decline", plain: plainOffer?.request, contact: contactOffer?.request });
  expect(plainOffer?.request?.state).toBe("declined");
  expect(plainOffer?.request?.reason).toContain("no crew free");
  expect(contactOffer?.request?.state).toBe("declined");
  const statusText = (await siteStatus(contact)).text;
  for (const secret of [rowan.email, rowan.contact, "415 555 0101", "Dana", "Whitfield"]) expect(statusText, secret).not.toContain(secret);
  const emails = (await outbox(request, contact.requestId)).filter(row => row.to === contact.email.toLowerCase()).map(row => `${row.subject}\n${row.body}`).join("\n");
  for (const secret of [rowan.email, rowan.contact, "415 555 0101", "Dana", "Whitfield"]) expect(emails, secret).not.toContain(secret);
  await contact.page.goto(contact.jobUrl);
  // One card per company (walk 2026-12-02, F3, `offerOfApplicant`): the offer the site asked for stays in its company's
  // card under Applicants, whatever stands of the request, and leaves the offers that fit. The card's tag reads the
  // company's answer, "Not a fit"; none of the company's contact details or people are on it.
  const declined = contact.page.getByRole("region", { name: "Applicants" }).getByRole("listitem")
    .filter({ has: contact.page.getByRole("heading", { name: rowan.name }) });
  await expect(declined).toContainText("Not a fit", { timeout: 30_000 });
  for (const secret of [rowan.email, rowan.contact, "415 555 0101", "Dana", "Whitfield"]) await expect(declined, secret).not.toContainText(secret);
  await expect(contact.page.locator("section.site-pilot-offers").getByRole("heading", { name: rowan.name }),
    "one card per company: not among the offers too").toHaveCount(0);
  await contact.page.screenshot({ path: `${EVIDENCE}/screens/decline-contact.png`, fullPage: true });
  expect((await jobRecord(request, plain.requestId)).billable).toEqual([]);
  // The company can still confirm after its decline ("You said not a fit. You can still confirm.").
  const confirmed = await companyPilotPress(request, rowan, plain.requestId, "confirm");
  await log("introductions", { case: "confirm after decline", body: confirmed.body });
  expect(confirmed.body?.introduced).toBe(true);
  await introductionHolds(request, plain, rowan, "confirm after decline", await deliver(request));
});

test("concurrent presses: one request, one introduction, one event", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { spruce } = companies;
  const site = await job(browser, request, "concurrent-confirm");
  const ref = (await offerFor(site, spruce))!.offerRef;
  const presses = await Promise.all([0, 1, 2, 3].map(() => sitePress(site, ref)));
  await log("concurrency", { case: "site presses", statuses: presses.map(press => [press.status, press.body]) });
  expect(presses.every(press => press.status === 200)).toBe(true);
  expect((await outbox(request, site.requestId)).filter(row => row.kind === "pilot_requested_company")).toHaveLength(1);
  const confirms = await Promise.all([0, 1, 2].map(() => companyPilotPress(request, spruce, site.requestId, "confirm")));
  await log("concurrency", { case: "confirms", statuses: confirms.map(press => [press.status, press.body]) });
  await introductionHolds(request, site, spruce, "concurrent confirms", await deliver(request));

  const sent = await job(browser, request, "concurrent-accept");
  expect((await companyPilotPress(request, spruce, sent.requestId, "offer")).status).toBe(200);
  const sentRef = (await offerFor(sent, spruce))!.offerRef;
  const accepts = await Promise.all([0, 1, 2].map(() => sitePress(sent, sentRef)));
  await log("concurrency", { case: "accepts", statuses: accepts.map(press => [press.status, press.body]) });
  await introductionHolds(request, sent, spruce, "concurrent accepts", await deliver(request));

  // The site's first press and the company's first Send at the same moment: both agreements exist, so the second of the
  // two is the introduction, however they interleave. Five jobs, to give the race room.
  const races: Array<Record<string, unknown>> = [];
  for (let index = 0; index < 5; index++) {
    const raced = await job(browser, request, `race-${index}`);
    const raceRef = (await offerFor(raced, spruce))!.offerRef;
    const [site1, company1] = await Promise.all([sitePress(raced, raceRef), companyPilotPress(request, spruce, raced.requestId, "offer")]);
    const record = await jobRecord(request, raced.requestId);
    const offer = await offerFor(raced, spruce);
    const companySide = await companyJob(request, spruce, raced.requestId);
    races.push({ requestId: raced.requestId, site: site1.body, company: company1.body, events: live(record.billable).length,
      siteState: offer?.request?.state, companyState: companySide.body?.pilotRequest?.state,
      answer: (await firestoreDoc(request, `inboundRequests/${raced.requestId}/robotTeamInterest/${companyIdOf(spruce.email)}`))?.state });
  }
  await log("concurrency", { case: "site press and company send at once", races });
  await gap("site-press-and-send-race", races.every(race => race.events === 1), races);
  await deliver(request);
});

test("Not a fit after Confirm, before the email: cancelled, void, the company gets nothing; the site may ask again once it re-applies", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { willow } = companies;
  const site = await job(browser, request, "not-a-fit-after-confirm");
  const ref = (await offerFor(site, willow))!.offerRef;
  expect((await sitePress(site, ref)).status).toBe(200);
  expect((await companyPilotPress(request, willow, site.requestId, "confirm")).body?.introduced).toBe(true);
  expect((await companyAnswer(request, willow, site.requestId, "declined", "We cannot take this after all.")).status).toBe(200);
  const sentNow = await deliver(request);
  expect(sentNow.filter(mail => mail.to.includes(willow.email.toLowerCase()) && /introduc|meet/i.test(mail.subject))).toEqual([]);
  let record = await jobRecord(request, site.requestId);
  expect(record.billable.filter(row => row.companyId === companyIdOf(willow.email))).toEqual([expect.objectContaining({ status: "void" })]);
  const card = await offerFor(site, willow);
  await log("introductions", { case: "not a fit after confirm", card: card?.request, events: record.billable });
  expect(card?.request?.state).toBe("refused");
  // The site presses again while the company still says Not a fit: nothing.
  const again = await sitePress(site, ref);
  await log("introductions", { case: "press again while declined", body: again.body });
  record = await jobRecord(request, site.requestId);
  expect(live(record.billable.filter(row => row.companyId === companyIdOf(willow.email)))).toEqual([]);
  // The company applies again through its form. Both agreements then exist, so the card's press is the introduction, a
  // new attempt with its own event (finding E-9, owner 2026-11-30: it used to wait for the company's Confirm, and the site
  // met the company by Accept under Applicants), and Accept under Applicants then finds it made.
  expect((await companyAnswer(request, willow, site.requestId, "interested", "")).status).toBe(200);
  const third = await sitePress(site, ref);
  await log("introductions", { case: "card press after re-apply", body: third.body });
  expect(third.body).toMatchObject({ ok: true, introduced: true });
  const accepted = await accept(site, willow, request);
  await log("introductions", { case: "Applicants Accept after re-apply", status: accepted.status, body: accepted.body });
  expect(accepted).toMatchObject({ status: 409, body: { reason: "already_introduced" } });
  const events = (await jobRecord(request, site.requestId)).billable.filter(row => row.companyId === companyIdOf(willow.email));
  await log("introductions", { case: "events after re-apply", events });
  expect(live(events)).toHaveLength(1);
  expect(events).toHaveLength(2);
  await introductionHolds(request, site, willow, "re-applied after not a fit", await deliver(request));
  const cardAfter = (await offerFor(site, willow))?.request;
  const companySide = (await companyJob(request, willow, site.requestId)).body?.pilotRequest;
  await gap("offer-card-stale-after-applicants-accept", cardAfter?.state === "confirmed" && companySide?.state === "confirmed",
    { case: "refused request, then Accept under Applicants", card: cardAfter, companySide });
});

test("a site that asked, a company that applied through its form, then Accept under Applicants: the card reads introduced", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { hemlock } = companies;
  const site = await job(browser, request, "asked-then-applicants");
  const ref = (await offerFor(site, hemlock))!.offerRef;
  expect((await sitePress(site, ref)).status).toBe(200);
  expect((await companyAnswer(request, hemlock, site.requestId, "interested", "")).status).toBe(200);
  const accepted = await accept(site, hemlock, request);
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  await introductionHolds(request, site, hemlock, "asked, applied by form, accepted under Applicants", await deliver(request));
  const card = (await offerFor(site, hemlock))?.request;
  const companySide = (await companyJob(request, hemlock, site.requestId)).body?.pilotRequest;
  await site.page.goto(site.jobUrl);
  const section = site.page.locator("section.site-pilot-offers");
  await expect(section).toBeVisible({ timeout: 30_000 });
  await site.page.screenshot({ path: `${EVIDENCE}/screens/asked-then-applicants-accept.png`, fullPage: true });
  await gap("offer-card-stale-after-applicants-accept", card?.state === "confirmed" && companySide?.state === "confirmed",
    { case: "requested, then Accept under Applicants", card, companySide, cardText: (await section.innerText()).slice(0, 1500) });
  // A Confirm pressed now records nothing more.
  const late = await companyPilotPress(request, hemlock, site.requestId, "confirm");
  await log("introductions", { case: "late confirm after Applicants Accept", body: late.body,
    card: (await offerFor(site, hemlock))?.request });
  expect(live((await jobRecord(request, site.requestId)).billable)).toHaveLength(1);
});

test("a company that applied through its form first, then the site asks for its offer: what the press does", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { rowan } = companies;
  const site = await job(browser, request, "applied-then-asked");
  expect((await companyAnswer(request, rowan, site.requestId, "interested", "")).status).toBe(200);
  const pressed = await sitePress(site, (await offerFor(site, rowan))!.offerRef);
  const record = await jobRecord(request, site.requestId);
  const asked = (await outbox(request, site.requestId)).filter(row => row.kind === "pilot_requested_company");
  await log("introductions", { case: "applied by form, then the site asked", pressed: pressed.body, events: live(record.billable).length,
    askedEmails: asked.length, card: (await offerFor(site, rowan))?.request });
  // Both agreements exist (the Apply under the response line, the site's press): the press is the introduction, made as
  // Accept makes it, recorded as Accept records it (finding E-9, fixed: it waited for the company's Confirm).
  await gap("request-after-form-apply-waits", pressed.body?.introduced === true, { pressed: pressed.body, events: live(record.billable).length });
  expect(pressed.body).toMatchObject({ ok: true, introduced: true });
  expect(live(record.billable)).toHaveLength(1);
  expect(asked).toEqual([]);
  await deliver(request);
});

test("a withdrawn job and an unlisted job cannot ask for an offer or be confirmed", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { yew } = companies;
  const site = await job(browser, request, "withdrawn");
  const ref = (await offerFor(site, yew))!.offerRef;
  expect((await sitePress(site, ref)).status).toBe(200);
  // The page as the site read it before withdrawing: its sentence and the offer's terms (a stale page sends them).
  const pageBefore = (await siteOffers(site))!;
  const shownBefore = pageBefore.offers.find(offer => offer.offerRef === ref)!;
  const withdrew = await site.context.request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(site.token)}/withdrawal`, {
    headers: await csrf(site.context.request), data: { confirm: "withdraw_recording_permission" } });
  expect(withdrew.status(), await withdrew.text()).toBe(202);
  const confirm = await companyPilotPress(request, yew, site.requestId, "confirm");
  const press = await sitePress(site, ref, pageBefore.introductionStatementVersion, shownBefore.revision);
  const send = await companyPilotPress(request, yew, site.requestId, "offer");
  const sentNow = await deliver(request);
  const record = await jobRecord(request, site.requestId);
  const rows = await outbox(request, site.requestId);
  await log("withdrawn", { confirm, press, send, record, rows: rows.map(row => ({ kind: row.kind, status: row.status, to: row.to })) });
  expect(confirm.body?.introduced).not.toBe(true);
  expect(record.billable).toEqual([]);
  expect(record.introductions).toEqual([]);
  expect(press.status).toBe(409);
  // Said for good, about the job, with its reason (finding E-7, fixed: the job link's guard said "your video" on a job with
  // none, and the card fell back to "Try again shortly").
  expect(press.body).toMatchObject({ ok: false, reason: "withdrawn", error: "You withdrew this job, so you cannot ask to meet a company." });
  await log("withdrawn", { case: "site press after withdrawal", body: press.body });
  expect(sentNow.filter(mail => mail.to.includes(yew.email.toLowerCase()) && /^A site asked for your (deployment )?offer\b/.test(mail.subject))).toEqual([]);

  // A job whose poster has not opened the emailed link is listed as it is posted (owner, 2026-12-02): companies see it and
  // may send their offer, but its own browser cannot press until it is proven (finding I-2, owner 2026-11-30).
  const unproven = await job(browser, request, "unproven", { unproven: true });
  const offers = await siteOffers(unproven);
  expect(offers?.waitingForListing).not.toBe(true);
  const unprovenRef = offers!.offers.find(offer => offer.company.name === yew.name)!.offerRef;
  const unprovenPress = await sitePress(unproven, unprovenRef);
  expect(unprovenPress).toEqual({ status: 403, body: { ok: false, code: "site_proof_required",
    error: "Open the link we emailed to you to meet this company." } });
  expect((await companyJob(request, yew, unproven.requestId)).status).toBe(200);
  // A sentence with a contact detail holds the job: offers shown, no request possible.
  const held = await job(browser, request, "held", { unproven: true, task: "Move cartons from the conveyor onto the cart, call 415 555 0177 first." });
  await proveByEmail(request, held).catch(error => log("withdrawn", { case: "held listing", error: String(error).slice(0, 300) }));
  const heldOffers = await siteOffers(held);
  await log("withdrawn", { case: "held", access: (await jobRecord(request, held.requestId)).access, heldOffers: heldOffers?.offers.length, waiting: heldOffers?.waitingForListing });
  if (heldOffers?.offers.length) {
    const heldPress = await sitePress(held, heldOffers.offers[0].offerRef);
    expect(heldPress.status).toBe(409);
  }
});

test("a company whose approval ends after Confirm, before its email: cancelled, void, delisted, no details given", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { zelkova } = companies;
  expect((await saveOffer(request, zelkova, { kinds: ["pick_and_place"] })).status).toBe(200);
  const site = await job(browser, request, "approval-ended");
  const ref = (await offerFor(site, zelkova))!.offerRef;
  expect((await sitePress(site, ref)).status).toBe(200);
  expect((await companyPilotPress(request, zelkova, site.requestId, "confirm")).body?.introduced).toBe(true);
  const listedBefore = (await (await request.get(`${ORIGIN}/api/public/companies`)).json()).companies.map((card: { name: string }) => card.name);
  const { decide } = await import("../helpers/journey");
  await decide(request, zelkova.email, "declined");
  const sentNow = await deliver(request);
  const record = await jobRecord(request, site.requestId);
  const rows = await outbox(request, site.requestId);
  const card = await offerFor(site, zelkova);
  // The list is read at most once a minute: a save empties it (any company's).
  await saveOffer(request, companies.elm, { kinds: ["pick_and_place"], bookingUrl: "https://calendly.com/elm-qa-e", robots: { kinds: ["arm"], models: ["UR10e"] } });
  const listedAfter = (await (await request.get(`${ORIGIN}/api/public/companies`)).json()).companies.map((card: { name: string }) => card.name);
  const slug = (await firestoreDoc(request, `pilotOffers/${companyIdOf(zelkova.email)}`))?.publicSlug;
  const page = await request.get(`${ORIGIN}/api/public/companies/${slug}`);
  await log("approval-ended", { events: record.billable, card: card?.request ?? null, rows: rows.map(row => ({ kind: row.kind, status: row.status })),
    listedBefore: listedBefore.includes(zelkova.name), listedAfter: listedAfter.includes(zelkova.name), page: page.status() });
  expect(record.billable.filter(row => row.companyId === companyIdOf(zelkova.email))).toEqual([expect.objectContaining({ status: "void" })]);
  // No introduction email of any path reaches the company (J-17: its subject says how it was made).
  expect(sentNow.filter(mail => mail.to.includes(zelkova.email.toLowerCase()) && /^(A site accepted your |You agreed to meet a site)/.test(mail.subject))).toEqual([]);
  expect(sentNow.filter(mail => mail.to.includes(site.email.toLowerCase()) && mail.subject.includes(zelkova.name))).toEqual([]);
  expect(listedBefore).toContain(zelkova.name);
  expect(listedAfter).not.toContain(zelkova.name);
  expect(page.status()).toBe(404);
});

test("a stale press after the offer changed records the terms the site saw, or is refused", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { tamarack } = companies;
  const site = await job(browser, request, "stale-terms");
  const seen = (await offerFor(site, tamarack))!;
  expect(seen.offer.terms.sitePays).toEqual({ kind: "nothing" });
  // The company raises its terms while the site's page is open.
  expect((await saveOffer(request, tamarack, { kinds: ["pick_and_place"], sitePays: { kind: "monthly", low: 4000, high: 6000 } })).status).toBe(200);
  // The press from the page as the site read it: the revision of the terms it showed (finding E-6).
  const pressed = await sitePress(site, seen.offerRef, undefined, seen.revision);
  const stored = await firestoreDoc(request, `inboundRequests/${site.requestId}/pilotRequests/${companyIdOf(tamarack.email)}`);
  await log("stale", { case: "terms changed under the site's page", pressed, storedTerms: (stored?.offerSnapshot as any)?.terms });
  const recorded = (stored?.offerSnapshot as any)?.terms?.sitePays;
  findings.push({ id: "stale-terms", pressed: pressed.status, recorded });
  await gap("stale-press-records-new-terms", pressed.status === 409 || JSON.stringify(recorded) === JSON.stringify({ kind: "nothing" }),
    { pressed: pressed.status, recorded });

  // With "Agree to meet as soon as a site asks": a stale press is an introduction at terms the site never saw.
  expect((await saveOffer(request, tamarack, { kinds: ["pick_and_place"], autoIntroduce: true })).status).toBe(200);
  const auto = await job(browser, request, "stale-terms-auto");
  const autoSeen = (await offerFor(auto, tamarack))!;
  expect(autoSeen.offer.terms.sitePays).toEqual({ kind: "nothing" });
  expect((await saveOffer(request, tamarack, { kinds: ["pick_and_place"], autoIntroduce: true, sitePays: { kind: "monthly", low: 4000, high: 6000 } })).status).toBe(200);
  const autoPressed = await sitePress(auto, autoSeen.offerRef, undefined, autoSeen.revision);
  const sheet = (await offerFor(auto, tamarack))?.request;
  await log("stale", { case: "auto, terms changed under the site's page", autoPressed, request: sheet });
  findings.push({ id: "stale-terms-auto", pressed: autoPressed.body, recordedSheet: sheet?.sheet?.terms?.sitePays ?? null });
  await gap("stale-press-auto-introduces-new-terms", autoPressed.status === 409 || autoPressed.body?.introduced !== true,
    { pressed: autoPressed.body, sheet: sheet?.sheet?.terms?.sitePays ?? null });
  // Finding E-6, fixed (owner, 2026-11-30): both stale presses are refused in one sentence, with nothing recorded.
  for (const refused of [pressed, autoPressed]) expect(refused).toEqual({ status: 409, body: { ok: false, code: "pilot_request_refused",
    reason: "offer_changed", error: "This offer changed. Reload the page to see its terms." } });
  expect(stored).toBeNull();
  expect(sheet).toBeUndefined();
  expect((await jobRecord(request, auto.requestId)).billable).toEqual([]);
  await deliver(request);
  // A press with an offer reference that names no offer on this job.
  const foreign = await sitePress(site, `p-${"0".repeat(32)}`);
  expect(foreign.status).toBe(409);
  expect(foreign.body?.reason).toBe("offer_unavailable");
  // Another job's reference for the same company.
  const other = await sitePress(site, autoSeen.offerRef);
  expect(other.status).toBe(409);
});

test("'On Blueprint' counts read from billable events: numbers only", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const { elm, willow } = companies;
  const slugOf = async (company: QaCompany) => (await readOffer(request, company)).body?.offer?.publicSlug as string;
  const site = sites["request-confirm"];
  const alias = await aliasOf(request, site, elm);
  expect(alias).toMatch(/^[A-Z]{1,3}$/);
  for (const step of ["visit", "pilot"]) {
    const marked = await site.context.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/introductions/progress`, {
      headers: await csrf(site.context.request), data: { alias, step, done: true } });
    expect(marked.status(), await marked.text()).toBe(200);
  }
  const elmProfile = await (await request.get(`${ORIGIN}/api/public/companies/${await slugOf(elm)}`)).json();
  const willowProfile = await (await request.get(`${ORIGIN}/api/public/companies/${await slugOf(willow)}`)).json();
  await log("on-blueprint", { elm: elmProfile.profile?.onBlueprint, willow: willowProfile.profile?.onBlueprint });
  expect(elmProfile.profile.onBlueprint).toEqual({ introductions: 1, visits: 1, deployments: 1 });
  // A void attempt and its retry count once.
  expect(willowProfile.profile.onBlueprint).toEqual({ introductions: 1, visits: 0, deployments: 0 });
  const text = JSON.stringify(elmProfile);
  for (const secret of [site.requestId, "Austin", site.email, new Date().toISOString().slice(0, 10)]) expect(text, secret).not.toContain(secret);
  // A marked visit on a job that is not introduced to that company: refused.
  const notIntroduced = sites["decline-contact"];
  const notAlias = await aliasOf(request, notIntroduced, companies.rowan);
  const refused = await notIntroduced.context.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(notIntroduced.token)}/introductions/progress`, {
    headers: await csrf(notIntroduced.context.request), data: { alias: notAlias, step: "pilot", done: true } });
  expect(refused.status()).toBe(409);
  // The list card after the cache is reset by a save: its count.
  expect((await saveOffer(request, elm, { kinds: ["pick_and_place"], bookingUrl: "https://calendly.com/elm-qa-e", robots: { kinds: ["arm"], models: ["UR10e"] } })).status).toBe(200);
  const list = await (await request.get(`${ORIGIN}/api/public/companies`)).json();
  const card = list.companies.find((item: { name: string }) => item.name === elm.name);
  await log("on-blueprint", { card });
  expect(card?.introductions).toBe(1);
  void browser;
});

/*
 * Stress test of 2026-12-01 (today's company side): an offer whose company said Not a fit cannot be requested, and a changed
 * answer brings the button back (S2-5, owner 2026-11-30); a company's up to three offers, one card per job, the one that
 * fits; the request email names the job and the offer, never the place (C2-8).
 */
test("Not a fit: the offer cannot be requested, nothing is written, and a changed answer brings it back", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const magnolia = companies.magnolia = qaCompany("magnolia", stamp);
  await approvedCompany(request, magnolia);
  expect((await saveOffer(request, magnolia, { kinds: ["pick_and_place"] })).status).toBe(200);
  const site = await job(browser, request, "not-a-fit-unasked");
  const offer = (await offerFor(site, magnolia))!;
  expect(offer, "magnolia's offer fits").toBeTruthy();
  expect((offer as Record<string, unknown>).notAFit).toBeUndefined();
  expect((await companyAnswer(request, magnolia, site.requestId, "declined", "Our arms cannot reach the cart.")).status).toBe(200);
  const card = await offerFor(site, magnolia) as (Record<string, any> | undefined);
  await log("not-a-fit", { case: "card after Not a fit", card: { notAFit: card?.notAFit, request: card?.request, introducesAtOnce: card?.introducesAtOnce } });
  expect(card?.notAFit, "the card says the company said not a fit").toBeTruthy();
  expect(card?.request).toBeUndefined();
  // A press from a page read before the answer: refused, with nothing recorded and no email to the company.
  const pressed = await sitePress(site, offer.offerRef, undefined, offer.revision);
  await log("not-a-fit", { case: "press on a Not a fit offer", pressed });
  expect(pressed.status).toBe(409);
  expect(pressed.body).toMatchObject({ ok: false, reason: "not_a_fit", error: PILOT_REQUEST_REFUSAL_SENTENCES.not_a_fit });
  expect(await firestoreDoc(request, `inboundRequests/${site.requestId}/pilotRequests/${companyIdOf(magnolia.email)}`)).toBeNull();
  expect((await outbox(request, site.requestId)).filter(row => row.kind === "pilot_requested_company")).toEqual([]);
  expect((await jobRecord(request, site.requestId)).billable).toEqual([]);
  // The site's page: no "Ask to meet" on that card, "Said not a fit" in its place.
  await site.page.goto(site.jobUrl);
  const section = site.page.locator("section.site-pilot-offers");
  const shown = section.getByRole("listitem").filter({ has: site.page.getByRole("heading", { name: magnolia.name }) });
  await expect(shown).toContainText("Said not a fit", { timeout: 30_000 });
  await expect(shown.getByRole("button", { name: "Ask to meet" })).toHaveCount(0);
  await site.page.screenshot({ path: `${EVIDENCE}/screens/not-a-fit-unasked.png`, fullPage: true });
  // The company changes its answer to Apply: the button is back, and the press is the introduction (E-9).
  expect((await companyAnswer(request, magnolia, site.requestId, "interested", "")).status).toBe(200);
  const back = await offerFor(site, magnolia) as (Record<string, any> | undefined);
  expect(back?.notAFit).toBeUndefined();
  const again = await sitePress(site, back!.offerRef);
  await log("not-a-fit", { case: "press after the answer changed", again });
  expect(again.body).toMatchObject({ ok: true, introduced: true });
  await introductionHolds(request, site, magnolia, "not a fit, then applied, then asked", await deliver(request));
});

test("up to three offers: one card per job, the offer that fits; the request email names the job and that offer", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const larkspur = companies.larkspur = qaCompany("larkspur", stamp);
  await approvedCompany(request, larkspur);
  for (const [index, kinds, weeks] of [[1, ["palletizing"], 3], [2, ["pick_and_place"], 5], [3, ["cleaning"], 7]] as const) {
    const saved = await saveOffer(request, larkspur, { ...offerBody({ kinds: [...kinds], weeks }), offerIndex: index }, true);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body?.offer?.offerIndex).toBe(index);
  }
  const own = await readOffer(request, larkspur);
  await log("three-offers", { offers: own.body?.offers });
  const cases = [["three-offers-pick", PICK, 5, "Pick and place"], ["three-offers-mop", "Mop the floor of the warehouse aisles each night.", 7, "Cleaning"],
    ["three-offers-stack", "Stack cartons onto pallets at the end of the packing line.", 3, "Palletizing"]] as const;
  const posted: Record<string, Site> = {};
  for (const [name, task, weeks] of cases) {
    const site = posted[name] = await job(browser, request, name, { task });
    const cards = ((await siteOffers(site))?.offers ?? []).filter(item => item.company.name === larkspur.name);
    await log("three-offers", { job: name, cards: cards.map(item => ({ kinds: item.offer.kinds, weeks: item.offer.terms?.weeks })) });
    expect(cards, `${name}: one card for the company`).toHaveLength(1);
    expect(cards[0].offer.terms.weeks, `${name}: the offer that fits`).toBe(weeks);
  }
  // The request names the job by its one title and the offer the site asked for; never the city or the state.
  const site = posted["three-offers-pick"];
  const offer = (await offerFor(site, larkspur))!;
  expect((await sitePress(site, offer.offerRef)).status).toBe(200);
  const headline = (await companyJob(request, larkspur, site.requestId)).body?.headline as string;
  const [row] = (await outbox(request, site.requestId)).filter(item => item.kind === "pilot_requested_company");
  await log("three-offers", { case: "request email", headline, subject: row?.subject, firstLine: row?.body.split("\n")[0] });
  expect(row.subject).toBe(`A site asked for your offer: ${headline}`);
  expect(row.body.split("\n")[0]).toBe(`Job: ${headline.replace(/[.!?]+$/, "")}. Your offer: Pick and place.`);
  for (const secret of ["Austin", "TX", "Texas", site.email]) expect(`${row.subject}\n${row.body}`, secret).not.toContain(secret);
  // Confirm: the introduction records the terms of that offer, the one the site asked for.
  expect((await companyPilotPress(request, larkspur, site.requestId, "confirm")).body?.introduced).toBe(true);
  await introductionHolds(request, site, larkspur, "three offers, request then confirm", await deliver(request));
  const sheet = (await offerFor(site, larkspur))?.request?.sheet;
  await log("three-offers", { case: "sheet", sheet });
  expect(sheet?.terms?.weeks).toBe(5);
});

/* The findings this driver records (findings.json, lane E), each asserting the right behaviour: marked to fail until fixed. */
const KNOWN: Array<[string, string]> = [];
/*
 * Fixed, and asserted where they are recorded (owner, 2026-11-30): E-6 (a stale press is refused as offer_changed) and E-9
 * (the site's request on a company that already applied is the introduction).
 */
const OTHER_FILES = ["past-work-lowercase-name", "transport-never-fits-described"];
for (const [id, title] of KNOWN) test(title, async () => {
  test.fail(true, `finding ${title.split(":")[0]} (qa-2026-11-29/e/findings.json)`);
  expect(gapHolds(id).length, `the driver recorded ${id}`).toBeGreaterThan(0);
  expect(gapHolds(id).every(entry => entry.ok)).toBe(true);
});
test("no gap recorded beyond the known findings", async () => {
  expect(gaps.filter(entry => !entry.ok && ![...KNOWN.map(([id]) => id), ...OTHER_FILES].includes(entry.id)).map(entry => entry.id)).toEqual([]);
});

// Each site's job page is closed once the test that posted it ends, as its tab would be: later tests read an earlier site
// only through its context's requests, kept until the end. Held open, every job page the lane posted stayed live, and
// WebKit (Safari's engine) ran out of this machine's memory at the ninth test, twice (stress test 2026-12-03: the
// kernel killed the browser).
test.afterEach(async () => {
  for (const site of Object.values(sites)) if (!site.page.isClosed()) await site.page.close();
});

test.afterAll(async ({ request }) => {
  const ids = Object.values(sites).map(site => site.requestId);
  for (const [name, site] of Object.entries(sites)) await dumpOutbox(request, `intro-${name}`, [site.requestId]);
  await log("intro-run", { jobs: ids.length, companies: Object.keys(companies).length, missing, findings,
    delivered: delivered.map(mail => ({ to: mail.to.map(to => to.replace(/^[^@]+/, "…")), subject: mail.subject })) });
  for (const site of Object.values(sites)) await site.context.close().catch(() => undefined);
});
