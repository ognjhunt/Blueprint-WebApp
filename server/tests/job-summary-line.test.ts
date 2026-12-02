// @vitest-environment node
/**
 * The job's summary line (owner, 2026-11-29; spec 14): four phrases a small model picks out of the site's sentence as
 * companies already read it, kept only when plain code finds every word in that text, shown labelled beside the site's
 * words and removable by the site with one press. OFFLINE: the real routes and modules against the fake Firestore; the
 * name check and the summary pass are scripted; no model is called.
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
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true, provider: "resend", messageId: "accepted" })) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none", upload: { captureReceived: false, uploadState: "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { resetSummaryLineForTests, summaryLinePassesSettledForTests, useSummaryLinePicker, requestSummaryLine, summaryLineKey, summaryLineSiteSentenceKey, SUMMARY_LINE_PASSES_PER_JOB, jobSummaryLineOn } =
  await import("../utils/jobSummaryLine");
const { checkJobSummaryFields, jobSummaryPlainText, SUMMARY_LINE_LABEL } = await import("../../client/src/lib/jobSummaryLine");
const { companyJobSummaryBlocks } = await import("../utils/companyJobSummary");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { posterEmailKey } = await import("../utils/sitePoster");
const { laneRunMaximumUsd } = await import("../utils/jobLaneSpend");
const { jobSummaryLineTask } = await import("../agents/tasks/job-summary-line");
const { LANE_DATA_CLASSES } = await import("../agents/provider-privacy");
const { getOpenAiReasoningEffort, getTaskModelByProvider } = await import("../agents/provider-config");

/* ------------------------------------------------------------------------------------------------- the code check */

describe("the code check: the model only picks words", () => {
  const TEXT = "Stack the sealed Cartons from conveyor 3 onto a pallet, 40 an hour.";

  it("keeps picked words: any case, a plural either way, joining words inside a phrase", () => {
    expect(checkJobSummaryFields({ action: "stack", item: "sealed carton", from: "Conveyor 3", to: "pallets" }, TEXT))
      .toEqual({ action: "stack", item: "sealed carton", from: "Conveyor 3", to: "pallets" });
    expect(checkJobSummaryFields({ action: "stack", item: "the sealed Cartons from conveyor", from: null, to: null }, TEXT)).toBeNull();
    expect(checkJobSummaryFields({ action: "stack", item: "sealed Cartons from conveyor 3", from: null, to: null }, TEXT))
      .toEqual({ action: "stack", item: "sealed Cartons from conveyor 3", from: null, to: null });
    // 2026-12-01: a place starting with a small word ("onto a pallet") is no label: dropped, the rest kept.
    expect(checkJobSummaryFields({ action: "stack", item: "sealed carton", from: "Conveyor 3", to: "onto a pallets" }, TEXT))
      .toEqual({ action: "stack", item: "sealed carton", from: "Conveyor 3", to: null });
    expect(checkJobSummaryFields({ action: "Stack", item: "CARTONS", from: null, to: null }, TEXT))
      .toEqual({ action: "Stack", item: "CARTONS", from: null, to: null });
    // Punctuation around a phrase and empty places are tidied, not refused.
    expect(checkJobSummaryFields({ action: " Stack. ", item: "cartons,", from: "", to: undefined }, TEXT))
      .toEqual({ action: "Stack", item: "cartons", from: null, to: null });
    expect(checkJobSummaryFields({ action: "Pick", item: "boxes" }, "Pick each box up.")).toEqual({ action: "Pick", item: "boxes", from: null, to: null });
  });

  it.each([
    ["a word the text does not hold", { action: "Palletize", item: "cartons", from: null, to: null }],
    ["a reworded place", { action: "Stack", item: "cartons", from: "belt", to: "pallet" }],
    ["a name not in the text", { action: "Stack", item: "cartons", from: "harbor fresh", to: null }],
    ["\"[removed]\"", { action: "Stack", item: "cartons", from: "[removed]", to: null }],
    ["a number not in the text", { action: "Stack", item: "12 cartons", from: null, to: null }],
    ["a number written differently", { action: "Stack", item: "cartons", from: "conveyor three", to: null }],
    ["no action", { action: null, item: "cartons", from: null, to: null }],
    ["no item", { action: "Stack", item: "", from: null, to: null }],
    ["joining words only", { action: "Stack", item: "the a", from: null, to: null }],
    ["an action over three words", { action: "Stack the sealed cartons", item: "cartons", from: null, to: null }],
    ["an item over six words", { action: "Stack", item: "the sealed cartons from conveyor 3 onto", from: null, to: null }],
    ["an item over five words (2026-12-01)", { action: "Stack", item: "sealed Cartons from conveyor 3 onto", from: null, to: null }],
    ["a phrase that is not a string", { action: "Stack", item: ["cartons"], from: null, to: null }],
    ["not an object", ["Stack", "cartons"]],
  ])("refuses %s", (_name, raw) => {
    expect(checkJobSummaryFields(raw, TEXT)).toBeNull();
  });

  // 2026-12-01: a place that is no short label is dropped and the rest kept (`client/tests/lib/jobSummaryLineRules.test.ts`).
  it("drops a place over four words, and keeps the rest", () => {
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: "sealed cartons from conveyor 3 onto", to: null }, TEXT))
      .toEqual({ action: "Stack", item: "cartons", from: null, to: null });
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: "sealed Cartons from conveyor 3", to: "pallet" }, TEXT))
      .toEqual({ action: "Stack", item: "cartons", from: null, to: "pallet" });
  });

  // Finding F-04 (owner, 2026-11-29): each phrase is a continuous run of the sentence's words, in its order (a phrase built
  // from words in different places can say something the site never said), and a sentence holding a negation gets no
  // summary at all ("Do not stack cartons on the pallet" must never read "Stack cartons, to pallet").
  it.each([
    ["words from different places", { action: "Stack", item: "sealed pallet", from: null, to: null }],
    ["the sentence's words in another order", { action: "Stack", item: "cartons sealed", from: null, to: null }],
    ["a joining word the sentence does not have there", { action: "Stack", item: "cartons", from: null, to: "onto the pallet" }],
    ["a run across a removed detail", { action: "Stack", item: "cartons", from: "conveyor pallet", to: null }],
  ])("refuses a phrase that is not a continuous run of the sentence: %s", (_name, raw) => {
    expect(checkJobSummaryFields(raw, TEXT)).toBeNull();
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: "conveyor", to: "pallet" },
      "Stack cartons from conveyor [removed] pallet.")).toEqual({ action: "Stack", item: "cartons", from: "conveyor", to: "pallet" });
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: "conveyor pallet", to: null },
      "Stack cartons from conveyor [removed] pallet.")).toBeNull();
  });

  it.each(["Do not stack cartons on the pallet; move them to the cart.", "Don't stack cartons on the pallet.",
    "Never stack cartons on the pallet.", "Stack no cartons on the pallet.", "We can’t stack cartons on the pallet."])(
    "gives no summary for a sentence holding a negation: %s", text => {
      expect(checkJobSummaryFields({ action: "stack", item: "cartons", from: null, to: "pallet" }, text)).toBeNull();
    });

  it("refuses a contact detail or a detail the deterministic pass would take out, even when the text holds it", () => {
    const text = "Stack cartons by dock 4 then email ops@example.com or call 512 555 0199.";
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: null, to: "ops@example.com" }, text)).toBeNull();
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: null, to: "512 555 0199" }, text)).toBeNull();
    // The site's own identity, when known, is refused too.
    const known = { names: ["Quokka Foods"], organisations: ["Quokka Foods"], addresses: [], contacts: [] };
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: "Quokka", to: null }, "Stack cartons from Quokka bay.", known)).toBeNull();
    expect(checkJobSummaryFields({ action: "Stack", item: "cartons", from: "dock 4", to: null }, text)).toEqual(
      { action: "Stack", item: "cartons", from: "dock 4", to: null });
  });

  it("says it in one plain sentence", () => {
    expect(jobSummaryPlainText({ action: "stack", item: "sealed cartons", from: "conveyor", to: "pallet" }))
      .toBe("Stack sealed cartons, from conveyor, to pallet.");
    expect(jobSummaryPlainText({ action: "Mop", item: "floors", from: null, to: "dock" })).toBe("Mop floors, to dock.");
  });
});

describe("the lane as declared", () => {
  it("is the small tier at low effort with a small output ceiling, one request, on the site's job text only", () => {
    expect(getTaskModelByProvider("job_summary_line")).toEqual(getTaskModelByProvider("free_text_redaction"));
    expect(getOpenAiReasoningEffort("job_summary_line")).toBe("low");
    expect(jobSummaryLineTask.max_output_tokens_ceiling).toBe(800);
    expect(jobSummaryLineTask.max_output_corrections).toBe(0);
    expect(LANE_DATA_CLASSES.job_summary_line.classes).toEqual(["site_job_text"]);
  });
});

/* ------------------------------------------------------------------------------------------------- on the pages */

const ID = "req-summary";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-29T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Austin", email: "owner@site-plant.example", first: "Wilhelmina", last: "Zebraplant" };
// A business named in lower case: only the name check takes it out.
const LOWER_CASE_NAME = "harbor fresh";
const SENTENCE = "Stack sealed cartons from harbor fresh off the conveyor onto the pallet.";
const SCREENED = "Stack sealed cartons from [removed] off the conveyor onto the pallet.";
const GOOD = { action: "Stack", item: "sealed cartons", from: "conveyor", to: "pallet" };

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
    job_facts: { weight: "5_15kg", updatedAtIso: AT },
    ...extra,
  };
}
const proven = () => ({ poster_email_proof: { key: posterEmailKey(SITE.email), proven_at_iso: AT } });
const NORTH = { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-north", name: "Person North",
  email: "contact@north.example", company: "North Robotics", website: "https://north.example", status: "approved", newJobAlertsOptIn: true,
  appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" };

const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const patchJob = (patch: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...patch });
const setSentence = (summary: string) => state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary, confirmedAtIso: AT });
const rows = () => [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/jobSummaryLines/`)
  && !key.endsWith("/budget")).map(([key, value]) => ({ key: key.split("/").pop()!, ...(value as Record<string, any>) }));
const lanes = () => [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/modelLaneReservations/`))
  .map(([, value]) => value as Record<string, any>).filter(row => row.lane === "job_summary_line");

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const csrf = { "content-type": "application/json", cookie: "csrf_token=sl-test", "x-csrf-token": "sl-test" };
const signIn = () => { seams.tokens.set("token-north", { uid: "uid-north", email: NORTH.email }); return { Authorization: "Bearer token-north" }; };
async function page() {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: signIn() });
  const raw = await response.text();
  return { status: response.status, raw, item: (JSON.parse(raw) as Record<string, any>).item as Record<string, any> };
}
async function list() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signIn() });
  return (await response.json() as Record<string, any>).items as Array<Record<string, any>>;
}
const token = (scope: "owner" | "film" = "owner") => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope });
async function siteRead() {
  const response = await realFetch(`${base}/api/site-task-brief/${token()}/status`);
  return ((await response.json()) as Record<string, any>).companyStatus?.companiesRead as Record<string, any> | undefined;
}
async function removePress(key: string, scope: "owner" | "film" = "owner") {
  const response = await realFetch(`${base}/api/site-task-brief/${token(scope)}/summary-line/remove`, { method: "POST", headers: csrf,
    body: JSON.stringify({ key }) });
  return response.status;
}
/** Wait for the background passes a read started (a turn for the read to start them, then each to end). */
async function settled() {
  await new Promise(resolve => setTimeout(resolve, 20));
  await summaryLinePassesSettledForTests();
}

const picker = vi.hoisted(() => ({ answer: null as unknown, texts: [] as string[], costUsd: 0.0004 }));
const redactor = vi.hoisted(() => ({ answering: true }));

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  resetSummaryLineForTests();
  picker.answer = GOOD; picker.texts = []; picker.costUsd = 0.0004; redactor.answering = true;
  useFreeTextRedactor(async ({ text }) => redactor.answering ? [LOWER_CASE_NAME].filter(piece => text.toLowerCase().includes(piece)) : null);
  useSummaryLinePicker(async ({ text }) => { picker.texts.push(text); return { fields: picker.answer as Record<string, unknown> | null, costUsd: picker.costUsd }; });
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  delete process.env.BLUEPRINT_DESCRIBED_JOB_NAME_CHECK; // the name check on: the default
  delete process.env.BLUEPRINT_JOB_SUMMARY_LINE; // the summary line on: the default
  setSentence(SENTENCE);
  state.docs.set(`inboundRequests/${ID}`, describedJob(proven()));
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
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
  await summaryLinePassesSettledForTests();
  vi.unstubAllEnvs();
  resetSummaryLineForTests();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("privacy: the pass reads only what a company already reads", () => {
  it("is given the screened sentence, never the raw one, and the summary shows beside the words on every page", async () => {
    const first = await page();
    expect(first.item.sentence).toBe(SCREENED);
    expect(first.item.summaryLine).toBeUndefined();
    await settled();
    expect(picker.texts).toEqual([SCREENED]);
    expect(picker.texts.join(" ").toLowerCase()).not.toContain(LOWER_CASE_NAME);
    const opened = await page();
    expect(opened.item.summaryLine).toEqual(GOOD);
    expect(opened.item.sentence).toBe(SCREENED);
    const card = (await list())[0];
    expect(card.summaryLine).toEqual(GOOD);
    expect(card.sentence).toBe(SCREENED);
    const read = await siteRead();
    expect(read?.sentence).toEqual({ text: SCREENED });
    expect(read?.summary).toEqual({ ...GOOD, key: summaryLineKey(SCREENED) });
    const blocks = companyJobSummaryBlocks(opened.item as never, "https://example.test/jobs/x");
    const line = blocks.findIndex(block => "text" in block && block.text === `${SUMMARY_LINE_LABEL}: ${jobSummaryPlainText(GOOD)}`);
    const words = blocks.findIndex(block => "text" in block && block.text === SCREENED);
    expect(line).toBeGreaterThan(0);
    expect(words).toBeGreaterThan(line);
    // One successful pass for the text: reading again starts none.
    await page(); await list(); await siteRead(); await settled();
    expect(picker.texts).toHaveLength(1);
  });

  it("a name the name check removed cannot appear: a pick holding it is refused, and nothing is shown anywhere", async () => {
    picker.answer = { action: "Stack", item: "sealed cartons", from: "harbor fresh", to: "pallet" };
    await page(); await settled();
    expect(rows()).toEqual([expect.objectContaining({ status: "refused" })]);
    expect(rows()[0].fields).toBeUndefined();
    const opened = await page();
    expect(opened.item.summaryLine).toBeUndefined();
    expect(opened.item.sentence).toBe(SCREENED);
    expect(opened.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    expect((await list())[0].summaryLine).toBeUndefined();
    expect((await siteRead())?.summary).toBeUndefined();
    // Refused is final for that text: no new pass.
    await settled();
    expect(picker.texts).toHaveLength(1);
  });

  it("no pass while the name check has not succeeded", async () => {
    redactor.answering = false;
    const opened = await page();
    expect(opened.item.sentence).toBe("");
    await list(); await siteRead(); await settled();
    expect(picker.texts).toEqual([]);
    expect(rows()).toEqual([]);
  });

  it("no pass for a job no company can see, even when asked for it directly", async () => {
    // Held by Blueprint (a poster's proof no longer holds a listing: owner, 2026-12-02).
    state.docs.set(`inboundRequests/${ID}`, describedJob({ ...proven(), operator_listing_hold: { held: true, atIso: AT, by: "uid-ops", reason: "check" } }));
    expect((await page()).status).toBe(404);
    expect(await requestSummaryLine(ID, SCREENED)).toBeNull();
    expect(picker.texts).toEqual([]);
    // Nor for a text that is not what a company reads now (the raw sentence).
    state.docs.set(`inboundRequests/${ID}`, describedJob(proven()));
    expect(await requestSummaryLine(ID, SENTENCE)).toBeNull();
    expect(picker.texts).toEqual([]);
  });

  // C-2 (owner, 2026-11-29): a described job's success rule now reaches companies, after the name check; the four chips
  // stay picked from the sentence alone.
  it("reads the sentence only, never the success rule companies also read", async () => {
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: SENTENCE, confirmedAtIso: AT,
      successCriteria: { successDefinition: "Lift every carton up from harbor fresh into the bin.", successRate: null, cycleTimeSeconds: null, unknown: false } });
    await page(); await settled();
    const opened = await page();
    expect(opened.item.successRule).toBe("Lift every carton up from [removed] into the bin.");
    expect(opened.item.summaryLine).toEqual(GOOD);
    expect(picker.texts).toEqual([SCREENED]);
    expect((await siteRead())?.summary).toEqual({ ...GOOD, key: summaryLineKey(SCREENED) });
  });

  it("with the name check off, the pass reads the deterministic reading companies read", async () => {
    vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
    setSentence("Stack sealed cartons off the conveyor onto the pallet.");
    const first = await page();
    await settled();
    expect(picker.texts).toEqual([first.item.sentence]);
    expect((await page()).item.summaryLine).toEqual(GOOD);
  });
});

describe("fails closed and silently", () => {
  it("a pass that does not answer shows nothing, and the site's words show as before", async () => {
    picker.answer = null;
    await page(); await settled();
    expect(rows()).toEqual([expect.objectContaining({ status: "failed" })]);
    const opened = await page();
    expect(opened.item.summaryLine).toBeUndefined();
    expect(opened.item.sentence).toBe(SCREENED);
    expect((await siteRead())).toEqual({ sentence: { text: SCREENED } });
  });

  it("a stored summary the code check no longer keeps is not shown", async () => {
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/${summaryLineKey(SCREENED)}`, { status: "done",
      fields: { action: "Stack", item: "boxes of produce", from: null, to: null } });
    expect((await page()).item.summaryLine).toBeUndefined();
  });
});

describe("money: held against the job's one cap, and limited", () => {
  it("each pass is held before it starts and settled after, on the job's ledger", async () => {
    await page(); await settled();
    const held = lanes();
    expect(held).toHaveLength(1);
    const most = await laneRunMaximumUsd("job_summary_line", Buffer.byteLength(jobSummaryLineTask.build_prompt({ text: SCREENED }), "utf8"),
      { scripted: true });
    expect(held[0]).toMatchObject({ request_id: ID, admission: { maximum_cost_usd: most }, settlement: { actual_cost_usd: 0.0004, status: "settled" } });
    expect(most).toBeLessThan(0.05);
  });

  it("refused when the cap leaves no room: no pass starts", async () => {
    patchJob({ website_preparation_reservations: { a: { admission: { maximum_cost_usd: 39.999 } } } });
    // The name check's own pass is held first; the stored result lets the page read the words.
    const { screeningKey } = await import("../utils/freeTextScreening");
    state.docs.set(`inboundRequests/${ID}/freeTextScreenings/${screeningKey("site", SENTENCE)}`, { status: "done", text: SCREENED });
    expect((await page()).item.sentence).toBe(SCREENED);
    await settled();
    expect(picker.texts).toEqual([]);
    expect(lanes()).toEqual([]);
    expect(rows()).toEqual([expect.objectContaining({ status: "limit", limit: "job_spending_cap" })]);
  });

  it("the per-job limit of passes holds", async () => {
    expect(SUMMARY_LINE_PASSES_PER_JOB).toBe(20);
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/budget`, { passes: SUMMARY_LINE_PASSES_PER_JOB });
    await page(); await settled();
    expect(picker.texts).toEqual([]);
    expect(rows().find(row => row.key !== "budget")).toMatchObject({ status: "limit", limit: "job_passes" });
  });

  it("the switch off means no pass and nothing shown, even a stored summary", async () => {
    vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", "off");
    expect(jobSummaryLineOn()).toBe(false);
    await page(); await list(); await siteRead(); await settled();
    expect(picker.texts).toEqual([]);
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/${summaryLineKey(SCREENED)}`, { status: "done", fields: GOOD });
    expect((await page()).item.summaryLine).toBeUndefined();
    expect((await list())[0].summaryLine).toBeUndefined();
    expect((await siteRead())?.summary).toBeUndefined();
    for (const value of ["", "OFF", "false", "on"]) {
      vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", value);
      expect(jobSummaryLineOn(), value).toBe(true);
    }
  });
});

describe("the site's remove press", () => {
  // Stress test I-11 (owner-approved, 2026-11-30): the press wrote a removal record for any 64-hex key it was sent (60
  // presses, 60 records). It now removes only the job's own current summary: any other key is refused, and nothing is written.
  it("writes a removal only for the job's own current summary key", async () => {
    await page(); await settled();
    const rows = () => [...state.docs.keys()].filter(key => key.startsWith(`inboundRequests/${ID}/jobSummaryLines/`)).sort();
    const before = rows();
    for (const other of ["a".repeat(64), "0".repeat(64), summaryLineKey("Some other sentence entirely.")]) {
      const response = await realFetch(`${base}/api/site-task-brief/${token()}/summary-line/remove`, { method: "POST", headers: csrf,
        body: JSON.stringify({ key: other }) });
      expect(response.status, other).toBe(409);
      expect(await response.json()).toMatchObject({ code: "summary_line_unknown" });
    }
    expect(rows()).toEqual(before);
    expect((await page()).item.summaryLine).toEqual(GOOD);
    expect(await removePress(summaryLineKey(SCREENED))).toBe(200);
    // The job's own summary: its row is updated, and the removal is also stored against the site's own sentence (F-6).
    expect(rows()).toEqual([...before, `inboundRequests/${ID}/jobSummaryLines/${summaryLineSiteSentenceKey(SENTENCE)}`].sort());
    expect((await page()).item.summaryLine).toBeUndefined();
  });

  it("is the owner link's only; it removes the summary everywhere at once, for good; a changed sentence gets a new one", async () => {
    await page(); await settled();
    const key = summaryLineKey(SCREENED);
    expect((await page()).item.summaryLine).toEqual(GOOD);
    expect(await removePress(key, "film")).toBe(403);
    expect((await page()).item.summaryLine).toEqual(GOOD);
    expect(await removePress("not-a-key")).toBe(400);
    expect(await removePress(key)).toBe(200);
    const opened = await page();
    expect(opened.item.summaryLine).toBeUndefined();
    expect(opened.item.sentence).toBe(SCREENED);
    expect((await list())[0].summaryLine).toBeUndefined();
    expect((await siteRead())).toEqual({ sentence: { text: SCREENED } });
    const blocks = companyJobSummaryBlocks(opened.item as never, "https://example.test/jobs/x");
    expect(blocks.some(block => "text" in block && block.text.startsWith(SUMMARY_LINE_LABEL))).toBe(false);
    // Removed is final for that text: no new pass. Nothing else about the job changed.
    await settled();
    expect(picker.texts).toHaveLength(1);
    expect(jobDoc().public_task_listing).toBeTruthy();
    // A changed sentence is a new text, and gets a new summary.
    setSentence("Stack sealed cartons from harbor fresh off the conveyor onto the cart.");
    picker.answer = { action: "Stack", item: "sealed cartons", from: "conveyor", to: "cart" };
    await page(); await settled();
    expect(picker.texts).toHaveLength(2);
    expect((await page()).item.summaryLine).toEqual({ action: "Stack", item: "sealed cartons", from: "conveyor", to: "cart" });
  });
});

// X-10 (owner-approved 2026-11-30): every new-job email read "New job on Blueprint: Move materials" whatever the job. Its
// subject names the job by its own summary line, the name-checked words a company already reads, never the sentence.
// Owner, 2026-12-02 (remove friction): its body carries the summary's chips and the description's first lines, exactly as a
// company reads them on the job's page after the name check, never the sentence as typed.
describe("the new-job email's subject (X-10)", () => {
  const newJobRows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/robot_team_new_task:"))
    .map(([, value]) => value as Record<string, any>);

  it("names the job by its summary line's action and item, read from the screened sentence, never the sentence itself", async () => {
    const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true, emailed: 1 });
    expect(picker.texts).toEqual([SCREENED]);
    const [row] = newJobRows();
    expect(row.subject).toBe("New job on Blueprint: Stack sealed cartons");
    expect(row.body).toContain("\nJob: Stack sealed cartons\n");
    // The chips and the screened words, as the job's page shows them; never the sentence as typed, nothing else of the site.
    expect(row.body).toContain("\nSummary by Blueprint, from the site's words: Action: Stack · Item: sealed cartons · From: conveyor · To: pallet\n");
    expect(row.body).toContain(`\nThe job, in the site's words: ${SCREENED}\n`);
    expect(row.subject).not.toContain(SCREENED);
    for (const words of [SENTENCE, LOWER_CASE_NAME, SITE.name, "QUOKKA", SITE.email])
      expect(`${row.subject}\n${row.body}`.toLowerCase()).not.toContain(words.toLowerCase());
  });

  it("leaves the site's words and the chips out while the name check over them has not passed", async () => {
    redactor.answering = false;
    const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true, emailed: 1 });
    const [row] = newJobRows();
    expect(row.body).not.toContain("The job, in the site's words");
    expect(row.body).not.toContain("Summary by Blueprint");
    for (const words of [SENTENCE, SCREENED, "conveyor", LOWER_CASE_NAME]) expect(row.body.toLowerCase()).not.toContain(words.toLowerCase());
  });

  it("keeps the job's title when there is no summary line: the feature off, or the pick refused", async () => {
    const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
    vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", "off");
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true });
    expect(newJobRows()[0].subject).toBe("New job on Blueprint: Palletize cartons");
    expect(picker.texts).toEqual([]);
    state.docs.clear();
    setSentence(SENTENCE);
    state.docs.set(`inboundRequests/${ID}`, describedJob(proven()));
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    vi.stubEnv("BLUEPRINT_JOB_SUMMARY_LINE", "");
    picker.answer = { action: "Stack", item: "sealed cartons", from: "harbor fresh", to: "pallet" };
    expect(await sendJobToApprovedCompanies(ID)).toMatchObject({ sent: true });
    expect(newJobRows()[0].subject).toBe("New job on Blueprint: Palletize cartons");
  });
});

// C-6 (stress test 2026-11-29, owner-approved): every described job the keyword reading cannot place was titled "Automation
// job" on its card, its page and the PDF. It is titled by its own summary line's action and item, the words a company
// already reads beside the sentence; the category title before a summary exists, when it is removed, and for every other kind.
describe("the title of a described job the reading cannot place", () => {
  const WATER = "Water the plants along the front windows every morning.";
  const WATER_PICK = { action: "Water", item: "plants", from: null, to: "front windows" };
  it("is its summary's action and item on its page, its card and the PDF, else the category title", async () => {
    setSentence(WATER);
    patchJob({ public_task_listing: buildJobSharedListing({ taskStatement: WATER, atIso: AT, descriptionStatementVersion: V7 }) });
    picker.answer = WATER_PICK;
    const first = await page();
    expect(first.item.taskFamily).toBe("Other");
    expect(first.item.headline).toBe("Automation job");
    await settled();
    const opened = await page();
    expect(opened.item.summaryLine).toEqual(WATER_PICK);
    expect(opened.item.headline).toBe("Water plants");
    expect((await list())[0].headline).toBe("Water plants");
    const blocks = companyJobSummaryBlocks(opened.item as never, "https://example.test/jobs/x");
    expect(blocks.find(block => block.kind === "title")).toMatchObject({ text: "Water plants" });
    // Removed by the site: the category title again, everywhere.
    expect(await removePress(summaryLineKey(WATER))).toBe(200);
    expect((await page()).item.headline).toBe("Automation job");
    expect((await list())[0].headline).toBe("Automation job");
  });

  // C2-2 (owner-approved, 2026-11-30): one order for every job, whatever its kind: the brief's title once cleared, else
  // the summary line, else the category title. A job of another kind kept its category title beside a summary line,
  // while its new-job email named it by the summary line.
  it("is its summary's action and item for a job of any other kind too, as its new-job email names it", async () => {
    const first = await page();
    expect(first.item.headline).toBe("Palletize cartons");
    await settled();
    const opened = await page();
    expect(opened.item.summaryLine).toEqual(GOOD);
    expect(opened.item.headline).toBe("Stack sealed cartons");
    expect((await list())[0].headline).toBe("Stack sealed cartons");
  });
});
