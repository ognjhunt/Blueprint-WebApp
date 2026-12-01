// @vitest-environment node
/**
 * One title per job wherever a deployment company reads one (owner-approved 2026-11-30, round 2 friction audit C2-2 and
 * X2-6): the new-job email named a job by its summary line, the first Find jobs view (read before the brief's words were
 * screened) by its category title, and later views and the job's page by the brief's short title, so a card's title
 * changed between two visits and the email named the job differently from the page it opened. The title is now settled
 * when the job is sent (the brief's title once its words are cleared by the name check, else the summary line, else the
 * category title), stored, and read by the email, the digest, the Find jobs card, the job page and its PDF; it changes
 * only when the job's description changes, or when the site removes the summary it came from.
 * OFFLINE: the real routes and modules against the fake Firestore; the name check, the summary pass and the brief are
 * scripted; no model is called and no email is sent.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>() }));
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true, allowed: companyMaySeeJobs(record), staff: false },
      viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { resetSummaryLineForTests, summaryLinePassesSettledForTests, useSummaryLinePicker, summaryLineKey } = await import("../utils/jobSummaryLine");
const { resetJobBriefForTests, useJobBriefWriter, ensureJobBrief } = await import("../utils/jobBrief");
const { sendJobToApprovedCompanies, sendJobToCompaniesIfListed } = await import("../utils/jobAutoSend");
const { companyJobSummaryBlocks } = await import("../utils/companyJobSummary");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { posterEmailKey } = await import("../utils/sitePoster");

const ID = "req-one-title";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-30T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Austin", email: "owner@site-plant.example", first: "Wilhelmina", last: "Zebraplant" };
// A business named in lower case: only the name check takes it out.
const LOWER_CASE_NAME = "harbor fresh";
const SENTENCE = "Stack sealed cartons from harbor fresh off the packing line onto the pallet.";
const SCREENED = "Stack sealed cartons from [removed] off the packing line onto the pallet.";
const SUMMARY = { action: "Stack", item: "sealed cartons", from: "packing line", to: "pallet" };
const SUMMARY_TITLE = "Stack sealed cartons";
const BRIEF_TITLE = "Stack cartons from the packing line on pallets";
const BRIEF = {
  rows: [
    { id: "heaviest_carton", label: "Heaviest carton", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
    { id: "packing_line", label: "From the packing line", evidence: "site_sentence", quote: "off the packing line" },
    { id: "hours_a_day", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
  ],
  kind: "palletizing", object: "cartons", title: BRIEF_TITLE,
};

function describedJob(extra: Record<string, unknown> = {}) {
  return {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}`, firstName: `encrypted:${SITE.first}`, lastName: `encrypted:${SITE.last}`, company: `encrypted:${SITE.name}` },
    contactEmail: SITE.email,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: `encrypted:${SITE.address}`,
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { formattedAddress: `encrypted:${SITE.address}`, country: "encrypted:US",
        state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE.email),
    poster_email_proof: { key: posterEmailKey(SITE.email), proven_at_iso: AT },
    job_facts: { weight: "5_15kg", updatedAtIso: AT },
    ...extra,
  };
}
const NORTH = { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-north", name: "Person North",
  email: "contact@north.example", company: "North Robotics", website: "https://north.example", status: "approved", newJobAlertsOptIn: true,
  appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" };
// A company that chose one email a day: the job is held for its digest with the same title.
const DIGEST = { ...NORTH, name: "Person Digest", email: "contact@digest.example", company: "Digest Robotics", website: "https://digest.example",
  updatePreferences: { newsletter: false, newJobAlerts: true, jobEmailDigest: true, source: "settings", updatedAtIso: "2026-11-20T00:00:00.000Z",
    version: "optional-updates-v3" } };

const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const patchJob = (patch: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...patch });
const setSentence = (summary: string) => state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary, confirmedAtIso: AT });
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }));
const newJobSubjects = () => outbox().filter(row => row.kind === "robot_team_new_task").map(row => String(row.subject));

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const csrf = { "content-type": "application/json", cookie: "csrf_token=title-test", "x-csrf-token": "title-test" };
const signIn = () => { seams.tokens.set("token-north", { uid: "uid-north", email: NORTH.email }); return { Authorization: "Bearer token-north" }; };
async function page() {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: signIn() });
  const raw = await response.text();
  return (JSON.parse(raw) as Record<string, any>).item as Record<string, any>;
}
async function card() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signIn() });
  return ((await response.json() as Record<string, any>).items as Array<Record<string, any>>).find(item => item.id === ID)!;
}
const token = () => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });
/** Every title a company reads of the job: its card on Find jobs, its page's heading and its PDF summary's title. */
async function titlesRead() {
  const listed = await card();
  const item = await page();
  const pdfTitle = companyJobSummaryBlocks(item as never, "https://example.test/jobs/x").find(block => block.kind === "title");
  return { card: listed.headline, page: item.headline, pdf: pdfTitle && "text" in pdfTitle ? pdfTitle.text : null };
}
async function settled() {
  await new Promise(resolve => setTimeout(resolve, 20));
  await summaryLinePassesSettledForTests();
}

const writer = vi.hoisted(() => ({ on: true, calls: 0 }));
const redactor = vi.hoisted(() => ({ answering: true }));

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  resetSummaryLineForTests();
  resetJobBriefForTests();
  writer.on = true; writer.calls = 0; redactor.answering = true;
  useFreeTextRedactor(async ({ text }) => redactor.answering ? [LOWER_CASE_NAME].filter(piece => text.toLowerCase().includes(piece)) : null);
  // The summary pass picks the action and item of whatever sentence it is given ("Move the totes …" → "Move totes").
  useSummaryLinePicker(async ({ text }) => ({ fields: /totes/.test(text) ? { action: "Move", item: "totes", from: null, to: null } : SUMMARY,
    costUsd: 0.0004 }));
  useJobBriefWriter(async () => { writer.calls += 1; return writer.on ? { ...BRIEF, costUsd: 0.0004 } : null; });
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_JOB_BRIEF_AT_POSTING", "");
  delete process.env.BLUEPRINT_DESCRIBED_JOB_NAME_CHECK; // the name check on: the default
  delete process.env.BLUEPRINT_JOB_SUMMARY_LINE; // the summary line on: the default
  (await import("../utils/durableDailyCaps")).__resetDurableDailyCapsForTests();
  setSentence(SENTENCE);
  state.docs.set(`inboundRequests/${ID}`, describedJob());
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
  state.docs.set(`robotTeamAccess/${sha(DIGEST.email)}`, DIGEST);
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
  app.use("/api/site-task-brief", briefRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  await settled();
  vi.unstubAllEnvs();
  resetSummaryLineForTests();
  resetJobBriefForTests();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("one title for a job, wherever a company reads it (C2-2, X2-6)", () => {
  it("the new-job email, the digest, the card, the page and the PDF all name the job by the brief's title once it is cleared", async () => {
    // The brief was written at posting; its words have not been screened yet when the job is sent (the audit's case).
    expect((await ensureJobBrief(ID))?.title).toBe(BRIEF_TITLE);
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true });
    expect(newJobSubjects()).toEqual([`New job on Blueprint: ${BRIEF_TITLE}`]);
    expect(outbox().find(row => row.to === NORTH.email)?.body).toContain(`Job: ${BRIEF_TITLE}\n`);
    const digest = [...state.docs.entries()].find(([key]) => key.startsWith(`companyJobDigests/${sha(DIGEST.email)}:`))?.[1] as Record<string, any>;
    expect(digest?.jobs?.map((job: Record<string, unknown>) => job.title)).toEqual([BRIEF_TITLE]);
    // The first Find jobs view and every later one, the page and its PDF: the same title.
    expect(await titlesRead()).toEqual({ card: BRIEF_TITLE, page: BRIEF_TITLE, pdf: BRIEF_TITLE });
    await settled();
    expect(await titlesRead()).toEqual({ card: BRIEF_TITLE, page: BRIEF_TITLE, pdf: BRIEF_TITLE });
    // Never the site's sentence, its name or its place.
    expect(JSON.stringify(outbox()).toLowerCase()).not.toMatch(/harbor fresh|zebraplant|quokka|wilhelmina/);
  });

  // A review of PR #1491 (its core journey): a brief later than the send's wait left the fallback as the job's title for
  // good. A settled fallback now gives way once to the brief's title when that is cleared, the same rule in every reader.
  it("a card's title is the same between visits, and a brief that lands after the send replaces a fallback title once, everywhere", async () => {
    // No brief when the job is sent: the summary line names it, the same on every visit.
    writer.on = false;
    await sendJobToApprovedCompanies(ID);
    expect(newJobSubjects()).toEqual([`New job on Blueprint: ${SUMMARY_TITLE}`]);
    expect(await titlesRead()).toEqual({ card: SUMMARY_TITLE, page: SUMMARY_TITLE, pdf: SUMMARY_TITLE });
    expect(await titlesRead()).toEqual({ card: SUMMARY_TITLE, page: SUMMARY_TITLE, pdf: SUMMARY_TITLE });
    const { companyJobTitleFor } = await import("../utils/companyJobTitle");
    expect(await companyJobTitleFor(ID)).toBe(SUMMARY_TITLE);
    // The brief lands later and its words are screened: every reader takes its title, the emails about the job too.
    writer.on = true;
    patchJob({ job_brief_run: null });
    expect((await ensureJobBrief(ID))?.title).toBe(BRIEF_TITLE);
    await titlesRead(); await settled();
    expect(await titlesRead()).toEqual({ card: BRIEF_TITLE, page: BRIEF_TITLE, pdf: BRIEF_TITLE });
    expect(await companyJobTitleFor(ID)).toBe(BRIEF_TITLE);
  });

  it("a changed description gets its own title, and the old one is not read again", async () => {
    writer.on = false;
    await sendJobToApprovedCompanies(ID);
    expect((await titlesRead()).page).toBe(SUMMARY_TITLE);
    // The site rewords its job ("Change my job description"); the confirm route then calls the send, as it does.
    setSentence("Move the totes off the packing line onto the cart.");
    await sendJobToCompaniesIfListed(ID);
    await settled();
    expect(await titlesRead()).toEqual({ card: "Move totes", page: "Move totes", pdf: "Move totes" });
  });

  it("the site's \"Remove it\" on the summary line takes its words out of the title too", async () => {
    writer.on = false;
    await sendJobToApprovedCompanies(ID);
    const before = await titlesRead();
    expect(before.page).toBe(SUMMARY_TITLE);
    const response = await realFetch(`${base}/api/site-task-brief/${token()}/summary-line/remove`, { method: "POST", headers: csrf,
      body: JSON.stringify({ key: summaryLineKey(SCREENED) }) });
    expect(response.status).toBe(200);
    await settled();
    const after = await titlesRead();
    expect(after.page).not.toBe(SUMMARY_TITLE);
    expect(after).toEqual({ card: after.page, page: after.page, pdf: after.page });
  });

  // Owner, 2026-12-01 (chips such as "warehouse floors every night after the" on the cards): a summary stored before the
  // stricter check, whose item is no label, is gone at once on every read, and the title settled from it goes with it.
  it("a title settled from a stored summary the stricter check no longer keeps goes with it, in every reader", async () => {
    writer.on = false;
    await sendJobToApprovedCompanies(ID);
    expect(jobDoc().company_job_title).toMatchObject({ source: "summary", title: SUMMARY_TITLE });
    // As stored before 2026-12-01: an item ending in a small word, and the title settled from it.
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/${summaryLineKey(SCREENED)}`, { status: "done",
      fields: { action: "Stack", item: "sealed cartons from", from: null, to: null } });
    patchJob({ company_job_title: { ...jobDoc().company_job_title, title: "Stack sealed cartons from" } });
    const after = await titlesRead();
    expect(after.page).not.toBe("Stack sealed cartons from");
    expect(after).toEqual({ card: after.page, page: after.page, pdf: after.page });
    const { companyJobTitleFor } = await import("../utils/companyJobTitle");
    expect(await companyJobTitleFor(ID)).toBe(after.page);
    expect((await page()).summaryLine).toBeUndefined();
    // A summary that still stands keeps the title settled from it.
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/${summaryLineKey(SCREENED)}`, { status: "done", fields: SUMMARY });
    patchJob({ company_job_title: { ...jobDoc().company_job_title, title: SUMMARY_TITLE } });
    expect(await titlesRead()).toEqual({ card: SUMMARY_TITLE, page: SUMMARY_TITLE, pdf: SUMMARY_TITLE });
    expect(await companyJobTitleFor(ID)).toBe(SUMMARY_TITLE);
  });

  it("the company's introduction email names the job by the same title (C-17)", async () => {
    await ensureJobBrief(ID);
    await sendJobToApprovedCompanies(ID);
    const { COMPANY_RESPONSE_STATEMENT_VERSION } = await import("../../client/src/lib/companyResponses");
    const applied = await realFetch(`${base}/api/site-worlds/tasks/${ID}/interest`, { method: "POST", headers: { ...signIn(), ...csrf },
      body: JSON.stringify({ state: "interested", inputs: "We do this every day.", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }) });
    expect(applied.status).toBe(200);
    const { requestIntroduction, introductionStatementVersionOf } = await import("../utils/jobIntroductions");
    expect(await requestIntroduction({ requestId: ID, alias: "A", actor: "site", statementVersion: await introductionStatementVersionOf(jobDoc()) },
      { siteEmail: () => ({ subject: "s", body: "b" }) })).toMatchObject({ ok: true });
    const email = outbox().find(row => row.kind === "introduction_made_company");
    expect(email?.body).toContain(`\n\nJob: ${BRIEF_TITLE}\n`);
    expect((await titlesRead()).page).toBe(BRIEF_TITLE);
  });

  it("never shows a settled title the site's identity now takes out: the job is read as if none were settled", async () => {
    await ensureJobBrief(ID);
    await sendJobToApprovedCompanies(ID);
    const settledTitle = jobDoc().company_job_title;
    expect(settledTitle).toMatchObject({ title: BRIEF_TITLE, source: "brief" });
    patchJob({ company_job_title: { ...settledTitle, title: "Stack ZEBRAPLANT Foods cartons" } });
    const read = await titlesRead();
    expect(JSON.stringify(read)).not.toMatch(/zebraplant/i);
    expect(read).toEqual({ card: BRIEF_TITLE, page: BRIEF_TITLE, pdf: BRIEF_TITLE });
  });
});

describe("the one order", () => {
  it("the brief's title once cleared, else the summary line's action and item, else the category title, for a job of any kind", async () => {
    const { companyJobTitleOf } = await import("../utils/companyJobTitle");
    expect(companyJobTitleOf({ briefTitle: BRIEF_TITLE, summaryLine: SUMMARY, categoryTitle: "Palletize cartons" }))
      .toEqual({ title: BRIEF_TITLE, source: "brief" });
    expect(companyJobTitleOf({ briefTitle: null, summaryLine: SUMMARY, categoryTitle: "Palletize cartons" }))
      .toEqual({ title: SUMMARY_TITLE, source: "summary" });
    expect(companyJobTitleOf({ briefTitle: null, summaryLine: null, categoryTitle: "Palletize cartons" }))
      .toEqual({ title: "Palletize cartons", source: "category" });
  });

  it("a title cleared by the rules alone is not read once the name check is on", async () => {
    const { settledCompanyJobTitle, jobDescriptionKey } = await import("../utils/companyJobTitle");
    const known = { names: [SITE.name], organisations: [SITE.name], addresses: [], contacts: [] };
    const brief = { summary: SENTENCE };
    const record = { company_job_title: { schemaVersion: 1, title: SUMMARY_TITLE, source: "summary", descriptionKey: jobDescriptionKey(brief),
      nameCheck: false, settledAtIso: AT } };
    expect(settledCompanyJobTitle(record, brief, known, false)).toBe(SUMMARY_TITLE);
    expect(settledCompanyJobTitle(record, brief, known, true)).toBeNull();
    // Nor without the site's identity, nor for another description.
    expect(settledCompanyJobTitle(record, brief, null, false)).toBeNull();
    expect(settledCompanyJobTitle(record, { summary: "Move the totes." }, known, false)).toBeNull();
  });
});

// C2-8 (owner-approved 2026-11-30): every request arrived as "A site asked for your deployment offer" and its reminder as
// "A site is waiting to hear from you", with no job and no offer, so a company with several requests and up to three
// offers could not tell them apart from its inbox. Each now names the job by its one title, and its first line says
// which job and which of the company's offers; still nothing of the site, no city or state, and no company's name.
describe("the request and its reminder say which job and which offer (C2-8)", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const offerBody = (kinds: string[]) => ({ kinds, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
    terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" } });
  const published = { published: true, statementVersion: "deployment-offer-2026-11-28.2" };

  async function siteAsks() {
    const [{ requestPilot, pilotOfferRef, pilotOfferRevision }, { sanitizePilotOfferBody }, { introductionStatementVersionOf },
      { offerChosenForJob }, { pilotFitJobOf }] = await Promise.all([import("../utils/pilotOffers"), import("../../client/src/lib/pilotOffers"),
      import("../utils/jobIntroductions"), import("../utils/companyOffers"), import("../utils/pilotOffers")]);
    const stored = state.docs.get(`pilotOffers/${sha(NORTH.email)}`) as Record<string, any>;
    const chosen = offerChosenForJob(stored, await pilotFitJobOf(jobDoc(), "Palletizing"));
    expect(chosen).not.toBeNull();
    const pressed = await requestPilot({ requestId: ID, offerRef: pilotOfferRef(ID, sha(NORTH.email)),
      statementVersion: await introductionStatementVersionOf(jobDoc()), offerRevision: pilotOfferRevision(sanitizePilotOfferBody(chosen!.offer.data)!),
      siteProofHeld: true });
    expect(pressed).toMatchObject({ ok: true });
    return pressed as { requestedAtIso: string };
  }
  const rowOf = (kind: string) => outbox().find(row => row.kind === kind)!;
  const SITE_DETAILS = /austin|texas|quokka|zebraplant|wilhelmina|harbor fresh|owner@|north robotics|person north/i;

  it("the request names the job by its title, and its first line the job and the offer", async () => {
    await ensureJobBrief(ID);
    await sendJobToApprovedCompanies(ID);
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, { ...offerBody(["palletizing", "pick_and_place"]), ...published });
    const pressed = await siteAsks();
    const request = rowOf("pilot_requested_company");
    expect(request.subject).toBe(`A site asked for your offer: ${BRIEF_TITLE}`);
    expect(request.body.split("\n")[0]).toBe(`Job: ${BRIEF_TITLE}. Your offer: Palletizing, Pick and place.`);
    expect(`${request.subject}\n${request.body}`).not.toMatch(SITE_DETAILS);
    // The same title the job's page and card lead with.
    expect((await titlesRead()).page).toBe(BRIEF_TITLE);
    // Its one reminder, 3 days after the request, the same way; the end date is still said.
    const { sweepPilotRequestWaits } = await import("../utils/pilotRequestWaits");
    expect(await sweepPilotRequestWaits(Date.parse(pressed.requestedAtIso) + 3 * DAY_MS)).toEqual({ reminded: 1, ended: 0 });
    const reminder = rowOf("pilot_request_reminder");
    expect(reminder.subject).toBe(`A site is waiting to hear from you: ${BRIEF_TITLE}`);
    expect(reminder.body.split("\n")[0]).toBe(`Job: ${BRIEF_TITLE}. Your offer: Palletizing, Pick and place.`);
    expect(reminder.body).toMatch(/If you do not answer by \w+ \d+, the request ends\./);
    expect(`${reminder.subject}\n${reminder.body}`).not.toMatch(SITE_DETAILS);
  });

  it("with several offers, names the one that fits this job", async () => {
    writer.on = false;
    await sendJobToApprovedCompanies(ID);
    // Offer 1 takes moving things only; offer 2 takes palletizing, the job's kind.
    state.docs.set(`pilotOffers/${sha(NORTH.email)}`, { ...offerBody(["transport"]), ...published, morePublished: true,
      moreOffers: [{ ...offerBody(["palletizing"]), ...published }] });
    await siteAsks();
    const request = rowOf("pilot_requested_company");
    expect(request.subject).toBe(`A site asked for your offer: ${SUMMARY_TITLE}`);
    expect(request.body.split("\n")[0]).toBe(`Job: ${SUMMARY_TITLE}. Your offer: Palletizing.`);
  });
});
