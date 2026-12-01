// @vitest-environment node
/**
 * The summary line's check by a second small model (owner, 2026-12-01: "some of the icons on the cards seem 'off'
 * (itself until 5am — like whats going on here) — we should be using AI/agents wherever possible / for checking as well
 * as doing work"; `server/utils/jobSummaryReview.ts`). After plain code keeps the picker's chips, a reviewer reads the same
 * screened text and those chips; plain code drops each chip it rejects, and the summary when it rejects the action or the
 * item; whenever the reviewer cannot be had, the chips plain code kept stand. OFFLINE: the real routes and modules
 * against the fake Firestore; the name check, the picker and the reviewer are scripted; no model is called.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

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
const { resetSummaryLineForTests, summaryLinePassesSettledForTests, useSummaryLinePicker, summaryLineKey } = await import("../utils/jobSummaryLine");
const { useSummaryLineReviewer, reviewSummaryChips, summaryReviewVerdictsOf, applySummaryReview, SUMMARY_REVIEW_REASON_WITHHELD,
  SUMMARY_REVIEW_REASON_MAX, jobSummaryReviewOn } = await import("../utils/jobSummaryReview");
const { scriptedSummaryReview } = await import("../../scripts/qa/scriptedSummaryReviewer");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { posterEmailKey } = await import("../utils/sitePoster");
const { laneRunMaximumUsd } = await import("../utils/jobLaneSpend");
const { jobSummaryReviewTask, jobSummaryReviewOutputSchema, JOB_SUMMARY_REVIEW_INSTRUCTION } = await import("../agents/tasks/job-summary-review");
const { LANE_DATA_CLASSES, PRIVACY_POLICY_PROVIDER_ROWS, PROVIDER_DESTINATIONS, privacyDecision } = await import("../agents/provider-privacy");
const { getOpenAiReasoningEffort, getAnthropicEffort, getTaskModelByProvider, getStructuredProviderOrder, describeStructuredAutomationProvider } =
  await import("../agents/provider-config");
const { currentTermsAcceptance } = await import("./helpers/sharedJob");

const ID = "req-summary-review";
const AT = "2026-12-01T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Austin", email: "owner@site-plant.example", first: "Wilhelmina", last: "Zebraplant" };
// A business named in lower case: only the name check takes it out.
const LOWER_CASE_NAME = "harbor fresh";
const SENTENCE = "Pick up boxes from harbor fresh off the inbound conveyor and stack them on the pallet. Boxes weigh up to 11 lb. They arrive about every 30 seconds.";
const SCREENED = "Pick up boxes from [removed] off the inbound conveyor and stack them on the pallet. Boxes weigh up to 11 lb. They arrive about every 30 seconds.";
const GOOD = { action: "Pick up", item: "boxes", from: "inbound conveyor", to: "pallet" };

function describedJob(extra: Record<string, unknown> = {}) {
  return {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}`, firstName: `encrypted:${SITE.first}`, lastName: `encrypted:${SITE.last}`, company: `encrypted:${SITE.name}` },
    contactEmail: SITE.email,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: `encrypted:${SITE.address}`,
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { formattedAddress: `encrypted:${SITE.address}`, country: "encrypted:US",
        state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Pick up boxes and stack them on the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE.email),
    poster_email_proof: { key: posterEmailKey(SITE.email), proven_at_iso: AT },
    job_facts: { weight: "5_15kg", updatedAtIso: AT },
    ...extra,
  };
}
const NORTH = { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-north", name: "Person North",
  email: "contact@north.example", company: "North Robotics", website: "https://north.example", status: "approved", newJobAlertsOptIn: true,
  appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" };

const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const patchJob = (patch: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...patch });
const setSentence = (summary: string) => state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary, confirmedAtIso: AT });
const rows = () => [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/jobSummaryLines/`)
  && !key.endsWith("/budget")).map(([key, value]) => ({ key: key.split("/").pop()!, ...(value as Record<string, any>) }));
const lanes = (lane: string) => [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/modelLaneReservations/`))
  .map(([, value]) => value as Record<string, any>).filter(row => row.lane === lane);

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const signIn = () => { seams.tokens.set("token-north", { uid: "uid-north", email: NORTH.email }); return { Authorization: "Bearer token-north" }; };
async function page() {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: signIn() });
  return ((await response.json()) as Record<string, any>).item as Record<string, any>;
}
async function list() {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signIn() });
  return (await response.json() as Record<string, any>).items as Array<Record<string, any>>;
}
/** Wait for the background passes a read started (a turn for the read to start them, then each to end). */
async function settled() {
  await new Promise(resolve => setTimeout(resolve, 20));
  await summaryLinePassesSettledForTests();
}

type ReviewerInput = { text: string; chips: Record<string, unknown>; requestId: string };
const script = vi.hoisted(() => ({
  pick: null as unknown, picks: [] as string[], onPick: null as null | (() => void),
  reviewer: null as null | ((input: ReviewerInput) => Promise<unknown>), reviews: [] as ReviewerInput[],
}));
const sensible = (reason = "Reads as a label.") => ({ sensible: true, reason });
const notSensible = (reason: string) => ({ sensible: false, reason });
const allSensible = { action: sensible(), item: sensible(), from: sensible(), to: sensible() };

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  resetSummaryLineForTests();
  script.pick = GOOD; script.picks = []; script.onPick = null; script.reviews = [];
  script.reviewer = async () => ({ verdicts: allSensible, costUsd: 0.0003 });
  useFreeTextRedactor(async ({ text }) => [LOWER_CASE_NAME].filter(piece => text.toLowerCase().includes(piece)));
  useSummaryLinePicker(async ({ text }) => {
    script.picks.push(text); script.onPick?.();
    return { fields: script.pick as Record<string, unknown> | null, costUsd: 0.0004 };
  });
  useSummaryLineReviewer(async input => { script.reviews.push(input as ReviewerInput); return await script.reviewer!(input as ReviewerInput) as never; });
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  delete process.env.BLUEPRINT_DESCRIBED_JOB_NAME_CHECK;
  delete process.env.BLUEPRINT_JOB_SUMMARY_LINE;
  delete process.env.BLUEPRINT_JOB_SUMMARY_REVIEW;
  setSentence(SENTENCE);
  state.docs.set(`inboundRequests/${ID}`, describedJob());
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
  const app = express();
  app.use(express.json());
  app.use("/api/site-worlds", worldsRouter);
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

/** One pick and its review, as a company's first read starts them; the page as the next read shows it. */
async function pickedAndReviewed() {
  await page(); await settled();
  return page();
}

describe("the lane as declared", () => {
  it("is the picker's small tier at low effort, one request with a small ceiling, on the site's job text only", () => {
    expect(getTaskModelByProvider("job_summary_review")).toEqual(getTaskModelByProvider("job_summary_line"));
    expect(getOpenAiReasoningEffort("job_summary_review")).toBe("low");
    expect(getAnthropicEffort("job_summary_review")).toBe("low");
    expect(jobSummaryReviewTask.max_output_tokens_ceiling).toBe(800);
    expect(jobSummaryReviewTask.max_output_corrections).toBe(0);
    expect(jobSummaryReviewTask.persist_content).toBe("redacted");
    expect(LANE_DATA_CLASSES.job_summary_review.classes).toEqual(LANE_DATA_CLASSES.job_summary_line.classes);
    // The same rows permit it as the summary line, under every Privacy Policy version: nothing new goes anywhere.
    for (const version of [undefined, ...Object.keys(PRIVACY_POLICY_PROVIDER_ROWS)]) for (const provider of Object.keys(PROVIDER_DESTINATIONS))
      expect(privacyDecision(provider, "job_summary_review", version).permitted, `${provider} ${version}`)
        .toBe(privacyDecision(provider, "job_summary_line", version).permitted);
  });

  it("its schema takes the answer's shape loosely, so a long reason or a missing place does not void the answer", () => {
    const answer = { action: { sensible: true, reason: "A verb.".repeat(100) }, item: { sensible: false, reason: "A time." }, from: null };
    expect(jobSummaryReviewOutputSchema.parse(answer)).toEqual(answer);
    expect(summaryReviewVerdictsOf(jobSummaryReviewOutputSchema.parse(answer), { ...GOOD, from: null, to: null }))
      .toEqual({ action: { sensible: true, reason: `${"A verb.".repeat(100).slice(0, SUMMARY_REVIEW_REASON_MAX - 1)}…` },
        item: { sensible: false, reason: "A time." } });
  });

  it("its prompt is the instruction and, as data, only the text and the chips", () => {
    const prompt = jobSummaryReviewTask.build_prompt({ text: SCREENED, chips: GOOD });
    expect(prompt).toBe(`${JOB_SUMMARY_REVIEW_INSTRUCTION}\n\n${JSON.stringify({ text: SCREENED, chips: GOOD })}`);
    // Extra fields a caller might hold never reach it.
    const widened = { ...GOOD, siteName: SITE.name } as typeof GOOD;
    expect(jobSummaryReviewTask.build_prompt({ text: SCREENED, chips: widened })).toBe(prompt);
  });
});

describe("privacy: the reviewer reads only what the picker read and the chips plain code kept", () => {
  it("is given the screened text, never the raw one, and the checked chips, and nothing else of the site", async () => {
    script.pick = { ...GOOD, to: "11 lb They arrive about" };
    const opened = await pickedAndReviewed();
    expect(script.picks).toEqual([SCREENED]);
    // The plain-code check dropped the place that ran into the next sentence before the reviewer read anything.
    expect(script.reviews).toEqual([{ text: SCREENED, chips: { ...GOOD, to: null }, requestId: ID }]);
    const seen = JSON.stringify(script.reviews).toLowerCase();
    for (const word of [LOWER_CASE_NAME, SITE.name, "quokka", SITE.email, SITE.first, SITE.last, "austin", "texas"])
      expect(seen, word).not.toContain(word.toLowerCase());
    expect(opened.summaryLine).toEqual({ ...GOOD, to: null });
  });

  it("no review when the job changed before the call: the text a company reads is not the one picked from", async () => {
    // The site rewords its sentence while the pick runs: the review is not made, and the pick stands for its own text only.
    script.onPick = () => setSentence("Pick up boxes off the inbound conveyor and stack them on the cart.");
    await page(); await settled();
    expect(script.reviews).toEqual([]);
    expect(rows().find(row => row.key === summaryLineKey(SCREENED))).toMatchObject({ status: "done", review: { status: "not_current" } });
  });
});

describe("plain code drops what the reviewer rejects", () => {
  it("a rejected place is dropped and the rest shown everywhere; the verdicts are stored for staff", async () => {
    script.reviewer = async () => ({ verdicts: { ...allSensible, to: notSensible("The pallet is where they are stacked, not where they go.") } });
    const opened = await pickedAndReviewed();
    expect(opened.summaryLine).toEqual({ ...GOOD, to: null });
    expect((await list())[0].summaryLine).toEqual({ ...GOOD, to: null });
    const [row] = rows();
    expect(row).toMatchObject({ status: "done", fields: { ...GOOD, to: null }, check: { refusal: null, dropped: [] },
      review: { schemaVersion: "job-summary-review.v1", status: "reviewed", candidates: GOOD, rejected: ["to"],
        verdicts: { action: sensible(), item: sensible(), from: sensible(),
          to: notSensible("The pallet is where they are stacked, not where they go.") } } });
  });

  it.each(["action", "item"] as const)("a rejected %s leaves no summary: refused for that text, with the verdicts", async slot => {
    script.reviewer = async () => ({ verdicts: { ...allSensible, [slot]: notSensible("Not a label.") } });
    const opened = await pickedAndReviewed();
    expect(opened.summaryLine).toBeUndefined();
    expect(opened.sentence).toBe(SCREENED);
    expect((await list())[0].summaryLine).toBeUndefined();
    const [row] = rows();
    expect(row).toMatchObject({ status: "refused", refusedBy: "review", review: { status: "reviewed", rejected: [slot], candidates: GOOD } });
    expect(row.fields).toBeUndefined();
    // Final for that text: no new pick, no new review.
    await page(); await list(); await settled();
    expect(script.picks).toHaveLength(1);
    expect(script.reviews).toHaveLength(1);
  });

  it("the plain-code check's drops are stored too, with the rule each broke", async () => {
    script.pick = { ...GOOD, to: "11 lb They arrive about" };
    await pickedAndReviewed();
    expect(rows()[0].check).toEqual({ refusal: null, dropped: [{ slot: "to", rule: "crosses_a_sentence", phrase: "11 lb They arrive about" }] });
  });

  it("a pick the plain-code check refuses is never reviewed, and only the rule is kept", async () => {
    script.pick = { ...GOOD, item: "11 lb They" };
    await pickedAndReviewed();
    expect(script.reviews).toEqual([]);
    expect(rows()[0]).toMatchObject({ status: "refused", refusedBy: "check", check: { refusal: { slot: "item", rule: "crosses_a_sentence" } } });
    // A pick refused because its words are not the site's own keeps none of them.
    resetSummaryLineForTests(); state.docs.clear();
    setSentence(SENTENCE); state.docs.set(`inboundRequests/${ID}`, describedJob()); state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    useSummaryLinePicker(async () => ({ fields: { ...GOOD, from: LOWER_CASE_NAME }, costUsd: 0.0004 }));
    await pickedAndReviewed();
    expect(rows()[0]).toMatchObject({ status: "refused", refusedBy: "check", check: { refusal: { slot: "from", rule: "not_a_run_of_the_text" } } });
    expect(JSON.stringify(rows()[0]).toLowerCase()).not.toContain(LOWER_CASE_NAME);
  });

  it("a reason is kept on one line and cut short, and withheld when it holds a contact detail", () => {
    const verdicts = summaryReviewVerdictsOf({ action: { sensible: true, reason: "Fine.\nReads   as a verb." },
      item: { sensible: false, reason: "Call 512 555 0199 about it." }, from: { sensible: true, reason: "x".repeat(400) }, to: null },
    { ...GOOD, to: null });
    expect(verdicts).toEqual({ action: { sensible: true, reason: "Fine. Reads as a verb." },
      item: { sensible: false, reason: SUMMARY_REVIEW_REASON_WITHHELD },
      from: { sensible: true, reason: `${"x".repeat(SUMMARY_REVIEW_REASON_MAX - 1)}…` } });
    // The site's own identity, when known, is withheld too.
    expect(summaryReviewVerdictsOf({ action: { sensible: true, reason: "Like ZEBRAPLANT Foods does." }, item: { sensible: true } },
      { ...GOOD, from: null, to: null }, { names: [SITE.name], organisations: [SITE.name], addresses: [], contacts: [] })?.action?.reason)
      .toBe(SUMMARY_REVIEW_REASON_WITHHELD);
  });

  it("applying verdicts: only an explicit false drops a chip", () => {
    expect(applySummaryReview(GOOD, { action: sensible(), item: sensible(), from: notSensible("no"), to: sensible() }))
      .toEqual({ fields: { ...GOOD, from: null }, rejected: ["from"] });
    expect(applySummaryReview(GOOD, { action: sensible(), item: notSensible("no"), from: notSensible("no"), to: sensible() }))
      .toEqual({ fields: null, rejected: ["item", "from"] });
    expect(applySummaryReview(GOOD, null)).toEqual({ fields: GOOD, rejected: [] });
  });
});

describe("fail-safe: whenever the reviewer cannot be had, the chips plain code kept stand", () => {
  it("the reviewer throws", async () => {
    script.reviewer = async () => { throw new Error("provider down"); };
    expect((await pickedAndReviewed()).summaryLine).toEqual(GOOD);
    expect(rows()[0]).toMatchObject({ status: "done", fields: GOOD, review: { status: "error", verdicts: null, rejected: [] } });
    // Its cost cannot be told: the hold stays counted whole.
    const [held] = lanes("job_summary_review");
    expect(held.settlement).toMatchObject({ actual_cost_usd: held.admission.maximum_cost_usd, basis: "unknown_counts_in_full" });
  });

  it("the reviewer answers past its deadline", async () => {
    useSummaryLineReviewer(async input => { script.reviews.push(input as ReviewerInput); return new Promise(() => undefined); }, { deadlineMs: 30 });
    expect((await pickedAndReviewed()).summaryLine).toEqual(GOOD);
    expect(rows()[0]).toMatchObject({ status: "done", fields: GOOD, review: { status: "timeout" } });
    expect(script.reviews).toHaveLength(1);
    const [held] = lanes("job_summary_review");
    expect(held.settlement).toMatchObject({ actual_cost_usd: held.admission.maximum_cost_usd, basis: "unknown_counts_in_full" });
  });

  it("the job's cap leaves no room for the review: no call, nothing held for it", async () => {
    // Other spending lands on the job while the pick runs.
    script.onPick = () => patchJob({ website_preparation_reservations: { a: { admission: { maximum_cost_usd: 39.9999 } } } });
    expect((await pickedAndReviewed()).summaryLine).toEqual(GOOD);
    expect(script.reviews).toEqual([]);
    expect(lanes("job_summary_review")).toEqual([]);
    expect(rows()[0]).toMatchObject({ status: "done", fields: GOOD, review: { status: "limit" } });
  });

  it("the reviewer does not answer, or answers in a shape plain code cannot read", async () => {
    script.reviewer = async () => null;
    expect((await pickedAndReviewed()).summaryLine).toEqual(GOOD);
    expect(rows()[0].review).toMatchObject({ status: "no_answer" });
    for (const answer of [{ action: { sensible: "no" }, item: sensible(), from: sensible(), to: sensible() },
      { action: sensible(), item: sensible(), from: sensible() }, ["no"], "false"]) {
      resetSummaryLineForTests(); state.docs.clear();
      setSentence(SENTENCE); state.docs.set(`inboundRequests/${ID}`, describedJob()); state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
      useSummaryLinePicker(async () => ({ fields: GOOD, costUsd: 0.0004 }));
      useSummaryLineReviewer(async () => ({ verdicts: answer as never }));
      expect((await pickedAndReviewed()).summaryLine, JSON.stringify(answer)).toEqual(GOOD);
      expect(rows()[0].review, JSON.stringify(answer)).toMatchObject({ status: "unusable", rejected: [] });
    }
  });

  it("no model is configured: no call, nothing held, the chips stand", async () => {
    for (const key of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ACP_HARNESS_URL", "OPENCLAW_BASE_URL", "BLUEPRINT_STRUCTURED_AUTOMATION_PROVIDER",
      "BLUEPRINT_STRUCTURED_AUTOMATION_FALLBACK_PROVIDER", "BLUEPRINT_JOB_SUMMARY_REVIEW_PROVIDER"]) vi.stubEnv(key, "");
    vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
    expect(getStructuredProviderOrder("job_summary_review")).toEqual([]);
    expect(describeStructuredAutomationProvider("job_summary_review").fails_closed).toBeTruthy();
    useSummaryLineReviewer(null);
    const stillCurrent = vi.fn(async () => true);
    const reviewed = await reviewSummaryChips({ jobId: ID, text: SCREENED, chips: GOOD, known: null, scriptedPick: false, stillCurrent });
    expect(reviewed).toMatchObject({ fields: GOOD, review: { status: "not_configured", verdicts: null, rejected: [] } });
    expect(stillCurrent).not.toHaveBeenCalled();
    expect(lanes("job_summary_review")).toEqual([]);
  });

  it("a scripted pick is never reviewed by a real model, even with a key configured", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test-not-a-real-key");
    useSummaryLineReviewer(null);
    expect((await pickedAndReviewed()).summaryLine).toEqual(GOOD);
    expect(rows()[0].review).toMatchObject({ status: "not_configured" });
    expect(lanes("job_summary_review")).toEqual([]);
  });

  it("the switch off: no review, the chips stand", async () => {
    vi.stubEnv("BLUEPRINT_JOB_SUMMARY_REVIEW", "off");
    expect(jobSummaryReviewOn()).toBe(false);
    expect((await pickedAndReviewed()).summaryLine).toEqual(GOOD);
    expect(script.reviews).toEqual([]);
    expect(rows()[0].review).toMatchObject({ status: "off" });
    for (const value of ["", "OFF", "false", "on"]) { vi.stubEnv("BLUEPRINT_JOB_SUMMARY_REVIEW", value); expect(jobSummaryReviewOn(), value).toBe(true); }
  });
});

describe("money and the digest: one pick and one review per text, each held against the job's one cap", () => {
  it("the review is held before the call and settled after, on the job's ledger", async () => {
    await pickedAndReviewed();
    const [held] = lanes("job_summary_review");
    const most = await laneRunMaximumUsd("job_summary_review",
      Buffer.byteLength(jobSummaryReviewTask.build_prompt({ text: SCREENED, chips: GOOD }), "utf8"), { scripted: true });
    expect(held).toMatchObject({ request_id: ID, admission: { maximum_cost_usd: most }, settlement: { actual_cost_usd: 0.0003, status: "settled" } });
    expect(most).toBeLessThan(0.05);
    expect(lanes("job_summary_line")).toHaveLength(1);
  });

  it("the same text does not pay again; a changed text gets a new pick and a new review", async () => {
    await pickedAndReviewed();
    await page(); await list(); await page(); await settled();
    expect(script.picks).toEqual([SCREENED]);
    expect(script.reviews).toHaveLength(1);
    expect(lanes("job_summary_review")).toHaveLength(1);
    const changed = "Pick up boxes off the inbound conveyor and stack them on the cart.";
    setSentence(changed);
    script.pick = { ...GOOD, to: "cart" };
    const opened = await pickedAndReviewed();
    expect(opened.summaryLine).toEqual({ ...GOOD, to: "cart" });
    expect(script.picks).toEqual([SCREENED, changed]);
    expect(script.reviews.map(review => review.text)).toEqual([SCREENED, changed]);
    expect(lanes("job_summary_review")).toHaveLength(2);
    await page(); await list(); await settled();
    expect(script.reviews).toHaveLength(2);
  });

  it("a summary stored before the review is checked again by the rules on every read, and never sent to the reviewer", async () => {
    // As stored before 2026-12-01: no review, a place that ran into the next sentence.
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/${summaryLineKey(SCREENED)}`, { status: "done",
      fields: { ...GOOD, to: "11 lb They arrive about" } });
    expect((await page()).summaryLine).toEqual({ ...GOOD, to: null });
    expect((await list())[0].summaryLine).toEqual({ ...GOOD, to: null });
    // One whose item is no label: no summary at once.
    state.docs.set(`inboundRequests/${ID}/jobSummaryLines/${summaryLineKey(SCREENED)}`, { status: "done",
      fields: { action: "Pick up", item: "boxes weigh up to", from: null, to: null } });
    expect((await page()).summaryLine).toBeUndefined();
    await settled();
    expect(script.picks).toEqual([]);
    expect(script.reviews).toEqual([]);
    expect(lanes("job_summary_review")).toEqual([]);
  });
});

describe("the harness's scripted reviewer (synthetic)", () => {
  it("rejects the chips of the test run that the rules alone might not, and passes good ones", () => {
    const of = (chips: { action: string; item: string; from: string | null; to: string | null }) =>
      Object.fromEntries(Object.entries(scriptedSummaryReview(chips).verdicts).map(([slot, verdict]) => [slot, verdict?.sensible ?? null]));
    expect(of({ action: "Clean", item: "warehouse floors every night", from: null, to: null })).toEqual({ action: true, item: false, from: null, to: null });
    expect(of({ action: "Pick up", item: "boxes", from: "inbound conveyor", to: "11 lb They arrive about" }))
      .toEqual({ action: true, item: true, from: true, to: false });
    expect(of({ action: "Move", item: "totes", from: "receiving", to: "shipping The shipping area is" })).toMatchObject({ to: false });
    expect(of({ action: "Run", item: "floor scrubber", from: "charging dock", to: "itself until 5 am" })).toMatchObject({ to: false });
    expect(of({ action: "Stack", item: "cartons", from: "cartons", to: "pallet" })).toMatchObject({ from: false, to: true });
    expect(of({ action: "Take", item: "carton off the incoming pallet", from: null, to: null })).toMatchObject({ item: false });
    expect(of({ action: "Stack", item: "sealed cartons", from: "end of the line", to: "dock 4" })).toEqual({ action: true, item: true, from: true, to: true });
    for (const verdict of Object.values(scriptedSummaryReview(GOOD).verdicts)) expect(verdict?.reason).toMatch(/^[^\n]{5,80}$/);
  });
});
