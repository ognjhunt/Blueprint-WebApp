// @vitest-environment node
/**
 * The stranded older jobs (owner, 2026-12-02), OFFLINE against the fake Firestore with synthetic records for each
 * statement era:
 * - an older job whose own agreement covered its anonymized job card (the card clause of Terms 2026-11-02.1 or 2026-11-25.1
 *   with its card authorized and not hidden, or description statement v5) is listed as that card only: its name-screened
 *   description, its kind and the country; no video, simulation, answers, "Ask for a video" or media;
 * - every other older job, and every older job with a video, is emailed once asking its site to agree to the current
 *   statement on its page, only once a company can see jobs, never a withdrawn, closed, held or internal test job.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { JOB_CARD_ONLY_LINE } from "../../client/src/lib/olderJobCard";
import { withoutLinkTokens } from "./helpers/readableText";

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
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>(), received: false }));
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
  savedWalkthrough: vi.fn(async () => ({ received: seams.received, uploadState: seams.received ? "processing_ready" : "none",
    upload: { captureReceived: seams.received, uploadState: seams.received ? "processing_ready" : "none" } })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { loadCompanyJobAccess, teamJobAccess } = await import("../utils/teamJobAccess");
const { buildJobSharedListing, isOlderJobCardListing, recordingConsentWrite } = await import("../utils/jobSharedListing");
const { OLDER_JOB_CARD_FIELD, olderJobCardBasis, olderJobCardListingWrite, sweepOlderJobCards, TERMS_VERSIONS_WITH_JOB_CARD } =
  await import("../utils/olderJobCard");
const { OLDER_JOB_AGREEMENT_FIELD, olderJobAgreementCopy, olderJobAgreementIsCurrent, olderJobAgreementKey, olderJobAgreementOwed,
  sweepOlderJobAgreementEmails } = await import("../utils/olderJobAgreementEmail");
const { companyMediaRefusal, companyStateOf } = await import("../utils/companyJobPage");
const { pilotFitJobOf } = await import("../utils/pilotOffers");
const { listPublicLiveJobs } = await import("../utils/taskBrowse");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { resetAnyCompanyMaySeeJobsCache } = await import("../utils/jobAutoSend");
const { resetSiteLinkEmailLimitForTests } = await import("../utils/siteLinkEmailLimit");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");

const ID = "req-older-card";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-05T10:00:00.000Z";
const SITE = { email: "owner@older-plant.example", address: "41 QUOKKA Lane, Austin" };
const SENTENCE = "Stack 12 kg cartons onto the pallet at the end of the line.";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

/** The Terms acceptance the job holds, by version. */
const terms = (version: string) => ({ accepted_terms: true, terms_version: version, privacy_version: version, terms_url: "/terms",
  privacy_url: "/privacy", accepted_at: AT, accepted_from_ip_hash: null });
/** The old card record a job started with under Terms 2026-11-02.1 (`public-task-card-v1`). */
const oldCard = (extra: Record<string, unknown> = {}) => ({ enabled: true, consentVersion: "public-task-card-v1", approvedAtIso: AT,
  details: { title: "Stack cartons", taskFamily: "Material handling" }, ...extra });
const grant = (version: string) => ({ granted: true, statement_version: version, recorded_at_iso: AT });
const authority = (version: string) => ({ granted: true, statement_version: version, recorded_at_iso: AT });

/** An older job: a recording grant `recording` (or none) and description authority `description` (or none). */
function olderJob(opts: { recording?: string | null; description?: string | null; terms?: string | null; card?: Record<string, unknown> | null;
  region?: string | null } = {}, extra: Record<string, unknown> = {}) {
  const { recording = "2026-11-02.v2", description = null, terms: termsVersion = "2026-11-02.1", card = oldCard(), region = "us" } = opts;
  return {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", ...(region ? { capture_region: region } : {}),
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      consent_attestation: recording ? grant(recording) : null, ...(description ? { description_authority: authority(description) } : {}) },
    ...(termsVersion ? { terms_acceptance: terms(termsVersion) } : {}),
    ...(card ? { public_task_listing: card } : {}),
    job_facts: { weight: "5_15kg", funding: "approved", updatedAtIso: AT },
    robot_kinds_wanted: ["arm"],
    ...extra,
  };
}
function company(tag: string) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-${tag}`, name: `Person ${tag}`,
    email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z" };
}
const NORTH = company("North");

const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const patchJob = (patch: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...patch });
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }));
/** The listing record as the card sweep writes it. */
const listAsCard = () => patchJob(olderJobCardListingWrite(jobDoc(), AT, SENTENCE)!);

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const csrf = { "content-type": "application/json", cookie: "csrf_token=oc-test", "x-csrf-token": "oc-test" };
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
async function get(path: string, record = NORTH) {
  const response = await realFetch(`${base}${path}`, { headers: signIn(record) });
  const raw = await response.text();
  return { status: response.status, raw, body: (raw ? JSON.parse(raw) : {}) as Record<string, any> };
}
const ownerToken = () => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  resetAnyCompanyMaySeeJobsCache();
  resetSiteLinkEmailLimitForTests();
  __resetDurableDailyCapsForTests();
  state.docs.clear();
  seams.tokens.clear();
  seams.received = false;
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: SENTENCE, confirmedAtIso: AT });
  state.docs.set(`inboundRequests/${ID}`, olderJob());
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
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("which older jobs may be listed as their card, by statement era", () => {
  it("reads the card clause from the archived Terms only: 2026-11-02.1 and 2026-11-25.1", () => {
    expect([...TERMS_VERSIONS_WITH_JOB_CARD]).toEqual(["2026-11-02.1", "2026-11-25.1"]);
  });

  it.each([
    ["recording v1 under Terms 2026-11-02.1 with its card", { recording: "2026-09-18.v1" }, "terms_card"],
    ["recording v2 under Terms 2026-11-02.1 with its card", { recording: "2026-11-02.v2" }, "terms_card"],
    ["recording v3 under Terms 2026-11-25.1 with its card", { recording: "2026-11-11.v3", terms: "2026-11-25.1" }, "terms_card"],
    ["description v1, no video, under Terms 2026-11-02.1 with its card", { recording: null, description: "2026-10-06.v1" }, "terms_card"],
    ["description v3, no video, under Terms 2026-11-02.1 with its card", { recording: null, description: "2026-11-11.v3" }, "terms_card"],
    ["description v5, no video, under any Terms and no card record", { recording: null, description: "2026-11-12.v5", terms: "2026-11-17.1", card: null },
      "description_statement"],
    ["recording v3 started without a card", { recording: "2026-11-11.v3", card: null }, null],
    ["recording v2 under Terms 2026-11-12.2 (no card clause)", { recording: "2026-11-02.v2", terms: "2026-11-12.2" }, null],
    ["recording v2 under an unarchived Terms version", { recording: "2026-11-02.v2", terms: "2026-11-15.4" }, null],
    ["recording v2 with no Terms on record", { recording: "2026-11-02.v2", terms: null }, null],
    ["description v3 under Terms 2026-11-12.2 (no card clause)", { recording: null, description: "2026-11-11.v3", terms: "2026-11-12.2" }, null],
    ["a card hidden (turned off)", { card: oldCard({ enabled: false }) }, null],
    ["a card awaiting the site's review of a change", { card: oldCard({ enabled: false, reviewRequired: true }) }, null],
    ["a sharing recording statement (v4): listed by its own rule", { recording: "2026-11-12.v4" }, null],
    ["a described job (v7): listed by its own rule", { recording: null, description: "2026-11-29.v7" }, null],
  ])("%s", (_name, opts, expected) => {
    expect(olderJobCardBasis(olderJob(opts as never))).toBe(expected);
  });

  it("never lists a card hidden by the site's old pause, a withdrawn job, a job kept private, or an internal test job", () => {
    expect(olderJobCardBasis(olderJob({}, { workspace_task: { paused: true } }))).toBeNull();
    expect(olderJobCardBasis(olderJob({}, { capture_withdrawal: { requestedAtIso: AT } }))).toBeNull();
    expect(olderJobCardBasis(olderJob({ recording: null, description: "2026-10-06.v1" }, { internal_test: { schema: "internal_test.v1" } })))
      .toBeNull();
    const kept = olderJob({}, { request: { ...olderJob().request, pilotOpportunity: { requested: true, visibility: "private" } } });
    expect(teamJobAccess({ ...kept, ...olderJobCardListingWrite(kept, AT, SENTENCE) })).toMatchObject({ listed: false, reason: "kept_private" });
  });

  it("takes the site's press on \"Find a deployment company for this job\" as its card's authorization when no card record exists", () => {
    expect(olderJobCardBasis(olderJob({ card: null }, { introduction_request: { statement_version: "public-task-card-with-answer-v2" } })))
      .toBe("terms_card");
  });
});

describe("an older job listed as its card", () => {
  it("is not listed until its listing record is written, then only as its card", () => {
    expect(teamJobAccess(jobDoc())).toMatchObject({ listed: false, reason: "not_listed" });
    const write = olderJobCardListingWrite(jobDoc(), AT, SENTENCE)!;
    // The old card record is kept beside the listing, never rewritten.
    expect(write[OLDER_JOB_CARD_FIELD]).toMatchObject({ basis: "terms_card", listed_at_iso: AT, card_before: oldCard() });
    expect(write.public_task_listing).toMatchObject({ consentVersion: "job-shared-2026-11-12", approvedBy: "terms_card",
      termsVersion: "2026-11-02.1", recordingStatementVersion: null, thumbnailDigest: null });
    listAsCard();
    expect(isOlderJobCardListing(jobDoc())).toBe(true);
    expect(olderJobCardBasis(jobDoc())).toBe("terms_card");
    expect(olderJobCardListingWrite(jobDoc(), AT, SENTENCE)).toBeNull();
    expect(teamJobAccess(jobDoc())).toMatchObject({ listed: true, evaluationAvailable: false, reason: "job_card_only", described: true, card: true });
  });

  it("is held, as a described job is, when its sentence holds a contact detail", async () => {
    listAsCard();
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons. Call 512-555-0199.", confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
  });

  it("is listed by the sweep, once, and sent to the approved companies with none of its answers", async () => {
    expect(await sweepOlderJobCards(Date.parse("2026-12-02T12:00:00.000Z"), { force: true })).toEqual({ examined: 1, listed: 1 });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "job_card_only", card: true });
    expect(await sweepOlderJobCards(Date.parse("2026-12-02T12:00:00.000Z"), { force: true })).toEqual({ examined: 0, listed: 0 });
    const alerts = outbox().filter(row => row.kind === "robot_team_new_task");
    expect(alerts).toHaveLength(1);
    // The new-job email names the kind and the country, and no answer of the site's ("5 to 15 kg", "approved") and no city
    // or state (Fullshift's own postal address in the footer aside).
    const [words] = String(alerts[0].body).split("\n--\n");
    expect(words).toMatch(/Country: United States/);
    // The words are read without the link: its signed token (a random id and an HMAC, in base64) spells "kG" or "TeXas"
    // by chance about one run in ten (stress test 2026-12-03, finding M-01). What the link carries is read decoded.
    const links = words.match(/https?:\/\/\S+/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    expect(words.replace(/https?:\/\/\S+/g, "<link>")).not.toMatch(/kg|approved to go ahead|Texas|Austin/i);
    for (const link of links) {
      const url = new URL(link);
      expect(url.pathname).not.toMatch(/kg|approved|Texas|Austin/i);
      const token = url.searchParams.get("link");
      if (token) expect(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).not.toMatch(/kg|approved to go ahead|Texas|Austin/i);
    }
    // The daily marker: the sweep runs at most once a day.
    expect(await sweepOlderJobCards(Date.parse("2026-12-02T12:00:00.000Z"))).toMatchObject({ listed: 0 });
  });

  it("shows a company its sentence, kind and country only, says it is a job card without a video, and offers no video or simulation", async () => {
    listAsCard();
    seams.received = true;
    const page = await get(`/api/site-worlds/jobs/${ID}`);
    expect(page.status, page.raw).toBe(200);
    const item = page.body.item as Record<string, any>;
    expect(item).toMatchObject({ described: true, card: true, sentence: SENTENCE, country: "United States", jobFacts: [], fitSummary: [],
      video: { state: "none" }, simulation: { state: "not_finished" }, simulationDownload: { state: "not_finished" } });
    expect(item).not.toHaveProperty("videoAsk");
    expect(item).not.toHaveProperty("successRule");
    expect(item).not.toHaveProperty("summaryLine");
    expect(item).not.toHaveProperty("validated");
    expect(item).not.toHaveProperty("moreFromSite");
    expect(page.raw).not.toMatch(/Texas|Austin|QUOKKA|owner@older-plant|5_15kg/);
    // "Ask for a video" and "Ask for a simulation" are refused, and no footage or reconstruction is served.
    const ask = await realFetch(`${base}/api/site-worlds/jobs/${ID}/video-ask`, { method: "POST", body: "{}", headers: { ...signIn(NORTH), ...csrf } });
    expect(ask.status).toBe(409);
    const sim = await realFetch(`${base}/api/site-worlds/jobs/${ID}/simulation-request`, { method: "POST", body: "{}",
      headers: { ...signIn(NORTH), ...csrf } });
    expect(sim.status).toBe(409);
    expect(await companyMediaRefusal(ID, CAPTURE, sha(NORTH.email), undefined, "clip")).toBe("unavailable");
    expect(JOB_CARD_ONLY_LINE).toBe("This is a job card without a video. The site shared its description, the kind of job and the country.");
  });

  // "Without spending beyond the existing name check": with the name check on (the default), a company's read of the card
  // starts the one pass over its sentence and nothing else (no job brief, no summary line, no brief words).
  it("spends nothing on a card but the name check over its sentence", async () => {
    vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "");
    const screened: string[] = [];
    useFreeTextRedactor(async input => { screened.push(input.text); return []; });
    listAsCard();
    const page = await get(`/api/site-worlds/jobs/${ID}`);
    expect(page.status, page.raw).toBe(200);
    await get("/api/site-worlds/tasks");
    expect([...new Set(screened)]).toEqual([SENTENCE]);
    const { JOB_BRIEF_RUN_FIELD } = await import("../utils/jobBrief");
    expect(jobDoc()[JOB_BRIEF_RUN_FIELD]).toBeUndefined();
    expect([...state.docs.keys()].filter(key => /summaryLine|jobSummary/i.test(key))).toEqual([]);
  });

  it("is on Find jobs as a card with no thumbnail, never on the public list, matched on its kind alone", async () => {
    listAsCard();
    patchJob({ public_task_listing: { ...jobDoc().public_task_listing, thumbnailDigest: "a".repeat(64) } });
    const list = await get("/api/site-worlds/tasks");
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ card: true, described: true, hasVideo: false, thumbnailUrl: null, sentence: SENTENCE, headlineFacts: [] });
    expect(list.raw).not.toMatch(/Texas|Austin/);
    expect(await listPublicLiveJobs()).toEqual([]);
    expect(await pilotFitJobOf(jobDoc(), "Material handling")).toEqual({ kind: null, taskFamily: "Material handling", facts: null, usState: null });
    expect(await companyStateOf(jobDoc())).toBeNull();
  });

  it("tells the site it is posted as a card, offers the current statement, and that statement replaces the card's listing", async () => {
    listAsCard();
    const response = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/status`);
    const body = await response.json() as Record<string, any>;
    expect(body.companyStatus.sharing).toMatchObject({ state: "visible", card: true, olderStatement: true });
    // Agreeing to the current recording statement (v8) on its page lists it in full by its video.
    const write = recordingConsentWrite({ record: jobDoc(), statementVersion: "2026-11-30.v8", atIso: "2026-12-02T12:00:00.000Z",
      taskStatement: SENTENCE, hasCurrentGrant: true, canGrantInitial: false, revoked: false });
    expect(write).toMatchObject({ outcome: "upgraded" });
    if (write.outcome === "held") throw new Error("held");
    expect(write.listing).toMatchObject({ public_task_listing: { approvedBy: "recording_statement", recordingStatementVersion: "2026-11-30.v8" } });
  });

  it("a v5 job with no video: listed as its card, and its page offers the described-job statement beside it", async () => {
    state.docs.set(`inboundRequests/${ID}`, olderJob({ recording: null, description: "2026-11-12.v5", card: null, terms: "2026-11-17.1" }));
    patchJob({ public_task_listing: buildJobSharedListing({ taskStatement: SENTENCE, atIso: AT, descriptionStatementVersion: "2026-11-12.v5" }) });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "job_card_only", card: true });
    const response = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/status`);
    const body = await response.json() as Record<string, any>;
    expect(body.companyStatus.described).toMatchObject({ agreementAvailable: true, card: true });
    expect(body.companyStatus.sharing).toMatchObject({ state: "visible", card: true });
    expect(body.companyStatus.sharing).not.toHaveProperty("olderStatement");
  });
});

describe("the one email to the rest of the older jobs", () => {
  const NOW = Date.parse("2026-12-02T12:00:00.000Z");

  it("is owed by a job not listable as its card, and by a card with a video; never otherwise", () => {
    const notListable = olderJob({ recording: "2026-11-11.v3", card: null });
    expect(olderJobAgreementOwed(notListable, true)).toEqual({ listedAsCard: false });
    const card = { ...olderJob(), ...olderJobCardListingWrite(olderJob(), AT, SENTENCE) };
    expect(olderJobAgreementOwed(card, true)).toEqual({ listedAsCard: true });
    expect(olderJobAgreementOwed(card, false)).toBeNull();
    // No video and no older recording grant, in the United States: "Post my job" is offered.
    expect(olderJobAgreementOwed(olderJob({ recording: null, description: "2026-11-11.v3", terms: "2026-11-12.2" }), false))
      .toEqual({ listedAsCard: false });
    // A site outside the United States saved under v9 is offered no agreement: no email.
    expect(olderJobAgreementOwed(olderJob({ recording: null, description: "2026-11-30.v9", terms: "2026-11-29.1", region: "non_us" }), false))
      .toBeNull();
    for (const extra of [{ capture_withdrawal: { requestedAtIso: AT } }, { operator_listing_hold: { held: true, atIso: AT } },
      { website_run_closures: { [CAPTURE]: { closedAtIso: AT } } }, { workspace_task: { archived: true } },
      { internal_test: { schema: "internal_test.v1" } }, { [OLDER_JOB_AGREEMENT_FIELD]: { queued_at_iso: AT } }])
      expect(olderJobAgreementOwed({ ...notListable, ...extra }, true), JSON.stringify(extra)).toBeNull();
    // Shared by a sharing statement: not older.
    expect(olderJobAgreementOwed(olderJob({ recording: "2026-11-23.v6" }), true)).toBeNull();
  });

  it("goes once, only once a company can see jobs, within the address's limits, and is cancelled once the site agrees", async () => {
    state.docs.set(`inboundRequests/${ID}`, olderJob({ recording: "2026-11-11.v3", card: null }));
    seams.received = true;
    // No company can see jobs yet: nothing is asked.
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, termsAcceptance: null });
    expect(await sweepOlderJobAgreementEmails(NOW, { force: true })).toEqual({ examined: 0, queued: 0 });
    expect(outbox()).toEqual([]);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    resetAnyCompanyMaySeeJobsCache();
    expect(await sweepOlderJobAgreementEmails(NOW, { force: true })).toEqual({ examined: 1, queued: 1 });
    const [row] = outbox();
    expect(row).toMatchObject({ key: olderJobAgreementKey(ID), kind: "older_job_agreement", to: SITE.email,
      subject: "Your job is not in front of companies yet" });
    expect(row.body).toMatch(/agree to the current statement there/);
    expect(row.body).toMatch(/decide whether to meet it/);
    expect(withoutLinkTokens(row.body)).not.toMatch(/introduc|pilot|\$|price/i);
    expect(jobDoc()[OLDER_JOB_AGREEMENT_FIELD]).toMatchObject({ listed_as_card: false });
    // Once: a later pass queues nothing more.
    expect(await sweepOlderJobAgreementEmails(NOW + 2 * 60 * 60 * 1000, { force: true })).toEqual({ examined: 0, queued: 0 });
    expect(outbox()).toHaveLength(1);
    expect(await olderJobAgreementIsCurrent(row as never)).toBe(true);
    // The site agrees to the current statement before it goes: the email is no longer true, and is not sent.
    patchJob({ request: { ...jobDoc().request, consent_attestation: grant("2026-11-30.v8") } });
    expect(await olderJobAgreementIsCurrent(row as never)).toBe(false);
  });

  it("tells a card with a video that companies see it without its video", () => {
    const copy = olderJobAgreementCopy("https://app.example/capture-upload/token", true);
    expect(copy.subject).toBe("Companies see your job without its video");
    expect(copy.body).toMatch(/^Approved deployment companies can see your job on Fullshift as a job card: your description, the kind of job and the country\. They do not see your video\./);
    expect(copy.body).toMatch(/video included/);
    expect(copy.body.endsWith("Open your job:\nhttps://app.example/capture-upload/token")).toBe(true);
  });
});

// Efficiency at scale (2026-12-24): both sweeps loaded every site job ever posted, whole records, at once, one hourly. The
// older jobs are a fixed set, so they are read by their posting date, a page at a time.
describe("what the sweeps of older jobs read", () => {
  const NOW = Date.parse("2026-12-24T12:00:00.000Z");
  const postedLater = (count: number) => {
    for (let index = 0; index < count; index += 1) state.docs.set(`inboundRequests/new-${index}`,
      { ...olderJob(), requestId: `new-${index}`, createdAt: "2027-02-01T00:00:00.000Z" });
  };
  const backfillDone = () => state.docs.set("automationCursors/older_jobs_undated_backfill", { complete_at_iso: AT });

  it("does not read jobs posted after the cut-off", async () => {
    backfillDone();
    patchJob({ createdAt: "2026-11-05T10:00:00.000Z" });
    postedLater(500);
    seams.received = true;
    state.reads = 0;
    expect(await sweepOlderJobCards(NOW, { force: true })).toEqual({ examined: 1, listed: 1 });
    expect(state.reads).toBeLessThan(40);
    state.reads = 0;
    expect((await sweepOlderJobAgreementEmails(NOW, { force: true })).examined).toBe(1);
    expect(state.reads).toBeLessThan(60);
  });

  it("still finds an older job with no posting date, or a written one, by one paged scan", async () => {
    state.docs.set("inboundRequests/dated-as-text", { ...olderJob({ recording: "2026-11-11.v3", card: null }),
      requestId: "dated-as-text", createdAt: 1_780_000_000_000 });
    expect(jobDoc()).not.toHaveProperty("createdAt");
    seams.received = true;
    expect(await sweepOlderJobCards(NOW, { force: true })).toEqual({ examined: 1, listed: 1 });
    expect((await sweepOlderJobAgreementEmails(NOW, { force: true })).queued).toBe(2);
    // Once a whole scan a day after the first has stamped them, the scan is not run again.
    await sweepOlderJobCards(NOW + 2 * 86_400_000, { force: true });
    expect(state.docs.get("automationCursors/older_jobs_undated_backfill")).toHaveProperty("complete_at_iso");
  });
});
