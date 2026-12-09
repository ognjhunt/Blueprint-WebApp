// @vitest-environment node
/**
 * A job posted by describing it (owner, 2026-11-29; spec 12): the listing rule, what a company reads, "Ask for a video"
 * and its emails, the endings and reminder that no longer apply, and introductions with the billable event, on a job
 * with no video. OFFLINE: the real routes and modules against the fake Firestore; sign-in and email are fakes. The model
 * pass over free text is scripted to fail: a described job must never need it.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
// The fixture's site holds a person's name, so its page shows the sentence of 2026-11-12, true for it.
import { INTRODUCTION_REQUEST_STATEMENT_2026_11_12_VERSION as INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { crossRuntimeArtifactDigest } from "../utils/crossRuntimeCanonical";
import { JOB_PAGE_HEADINGS } from "../../client/src/lib/companyJobPage";
import { SUCCESS_RULE_CANT_BE_SHOWN } from "../../client/src/lib/companiesRead";
import { pdfText } from "./helpers/pdfText";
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
const seams = vi.hoisted(() => ({
  tokens: new Map<string, { uid: string; email: string }>(),
  received: false,
  redactorCalls: 0,
}));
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
  savedWalkthrough: vi.fn(async () => ({ received: seams.received, uploadState: seams.received ? "processing_ready" : "none" })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { default: briefRouter } = await import("../routes/site-task-brief");
const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
const { loadCompanyJobAccess, teamJobAccess } = await import("../utils/teamJobAccess");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { requestIntroduction } = await import("../utils/jobIntroductions");
const { notifyVideoAskersIfVideoIn, videoAskNoticeIsCurrent } = await import("../utils/videoAsks");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { posterEmailKey } = await import("../utils/sitePoster");
const { descriptionOnlyJobComplete, recordedWebsiteJobNoGrantEnding, sealWebsiteJobNoGrantEnding } = await import("../utils/websiteJobWindowEnding");
const { buildTaskLifecycleNotification } = await import("../utils/taskLifecycleNotifications");
const { describedJobSentenceHold, postedAsDescribedJob, posterProven } = await import("../utils/describedJob");
const { companyMediaRefusal } = await import("../utils/companyJobPage");

const ID = "req-described";
const CAPTURE = `walkthrough-${ID}`;
const AT = "2026-11-29T10:00:00.000Z";
const V7 = "2026-11-29.v7";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

const SITE = { name: "ZEBRAPLANT Foods", address: "77 QUOKKA Lane, Austin", email: "owner@site-plant.example", phone: "+1 415 555 0134",
  first: "Wilhelmina", last: "Zebraplant" };
const SITE_PLANTED = [SITE.name, "ZEBRAPLANT", "QUOKKA", SITE.email, "site-plant", "415 555", SITE.first, "Wilhelmina", "77 "];
const SENTENCE = "Ask Wilhelmina at ZEBRAPLANT Foods: stack 12 kg cartons onto the pallet at the end of the line.";

function describedJob(extra: Record<string, unknown> = {}, request: Record<string, unknown> = {}) {
  return {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}`, firstName: `encrypted:${SITE.first}`, lastName: `encrypted:${SITE.last}`,
      company: `encrypted:${SITE.name}`, phone: SITE.phone },
    contactEmail: SITE.email,
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteName: `encrypted:${SITE.address}`,
      siteLocation: `encrypted:${SITE.address}`, siteLocationMetadata: { formattedAddress: `encrypted:${SITE.address}`, country: "encrypted:US",
        state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null, ...request },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
    poster_email_key: posterEmailKey(SITE.email),
    job_facts: { weight: "5_15kg", funding: "approved", updatedAtIso: AT },
    ...extra,
  };
}
const proven = () => ({ poster_email_proof: { key: posterEmailKey(SITE.email), proven_at_iso: AT } });
/**
 * A detailed description of exactly `length` characters, in paragraphs, as a site writes one when the start form invites
 * detail (owner, 2026-11-30), ending with `last`. Nothing in it names the fixture's site.
 */
function longDescription(length: number, last: string): string {
  const paragraphs = [
    "Stack 12 kg cartons onto the pallet at the end of the line, five layers high, with the labels facing out.",
    "Each carton is about 16 by 12 by 10 inches, closed with tape, and arrives on the roller conveyor every 20 seconds or so.",
    "The pallet sits on the floor beside the conveyor; a full one is wrapped and taken away by a forklift twice a shift.",
    "We run two 8 hour shifts, five days a week, and the line stops for half an hour in the middle of each shift.",
  ];
  let body = "";
  for (let index = 0; ; index += 1) {
    const next = `${body ? "\n\n" : ""}${paragraphs[index % paragraphs.length]}`;
    if (body.length + next.length + last.length + 2 > length) break;
    body += next;
  }
  const room = length - body.length - last.length;
  return `${body}${room > 0 ? ` ${"and so on ".repeat(room).slice(0, room - 2).replace(/ $/, "n")}.` : ""}${last}`;
}
const PHONE_PARAGRAPH = "\n\nQuestions about the line: call 614 555 0134 before you visit.";
const CLEAN_PARAGRAPH = "\n\nQuestions about the line can wait until we are introduced.";
/** The video's own recording agreement, as the job page records it when the site adds a video. */
const VIDEO_GRANT = { granted: true, statement_version: "2026-11-23.v6", recorded_at_iso: AT };
/** A ready sound-free company clip for the job's capture. */
function companyClip() {
  const clip: Record<string, unknown> = { schema_version: "website_company_clip.v1", capture_id: CAPTURE, clip_revision: `sha256:${"3".repeat(64)}`,
    state: "ready", format: "mp4_h264_faststart_video_only", content_type: "video/mp4", digest: `sha256:${"4".repeat(64)}`, size_bytes: 10,
    width: 1280, height: 720, fps: 30, duration_seconds: 4, has_audio: false, permission_basis: "site_sharing_statement",
    statement_version: "2026-11-23.v6", updated_at_epoch: 1_794_000_000 };
  return { ...clip, clip_digest: crossRuntimeArtifactDigest(clip, "clip_digest") };
}
/** The site adds a video on its page: its own recording agreement, the video saved, then the company clip. */
function addVideo() {
  patchJob({ request: { ...jobDoc().request, consent_attestation: VIDEO_GRANT } });
  seams.received = true;
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: companyClip() });
}

function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-${tag}`, name: `Person ${tag}`,
    email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: true, appliedAtIso: "2026-11-01T00:00:00.000Z", decidedAtIso: "2026-11-02T00:00:00.000Z", ...extra };
}
const NORTH = company("North");
const SOUTH = company("South");

const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const patchJob = (patch: Record<string, unknown>) => state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), ...patch });
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }));

let server: Server;
let base = "";
const realFetch = globalThis.fetch;
const csrf = { "content-type": "application/json", cookie: "csrf_token=dj-test", "x-csrf-token": "dj-test" };
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
async function page(record = NORTH) {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}`, { headers: signIn(record) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw) as Record<string, any> };
}
async function list(record = NORTH) {
  const response = await realFetch(`${base}/api/site-worlds/tasks`, { headers: signIn(record) });
  const raw = await response.text();
  return { raw, body: JSON.parse(raw) as Record<string, any> };
}
async function askVideo(record: { email: string }) {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}/video-ask`, { method: "POST", body: "{}", headers: { ...signIn(record), ...csrf } });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
async function answer(record: { email: string }, body: Record<string, unknown> = {}) {
  const response = await realFetch(`${base}/api/site-worlds/tasks/${ID}/interest`, { method: "POST",
    body: JSON.stringify({ state: "interested", inputs: "We do this every day.", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, ...body }),
    headers: { ...signIn(record), ...csrf } });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
const ownerToken = () => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope: "owner" });

beforeEach(async () => {
  // Any model pass at all is a spend a described job must never make: count each call, and find nothing.
  resetFreeTextScreeningForTests();
  seams.redactorCalls = 0;
  useFreeTextRedactor(async () => { seams.redactorCalls += 1; return []; });
  state.docs.clear();
  seams.tokens.clear();
  seams.received = false;
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  // The name check is on unless set to exactly "off" (owner, 2026-11-29). The tests above the name-check section prove
  // the "off" position (rule-based screening alone, nothing spent); the name-check section proves the default.
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: SENTENCE, confirmedAtIso: AT });
  state.docs.set(`inboundRequests/${ID}`, describedJob());
  for (const record of [NORTH, SOUTH]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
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

describe("the listing rule for a described job", () => {
  // Owner, 2026-12-02 ("post and done"): a described job is listed as it is posted, before its poster opens any email.
  // Companies are told the poster's email is not verified yet, and it flips once the emailed link or code proves it.
  it("is listed as soon as it is posted, before its poster is proven, sent to companies once, and says whether the email is verified", async () => {
    expect(posterProven(jobDoc())).toBe(false);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true, reason: "no_video_yet" });
    const opened = await page();
    expect(opened.status).toBe(200);
    expect(opened.body.item.validated).toMatchObject({ emailVerified: false });
    expect((await list()).body.items).toHaveLength(1);
    expect((await list()).body.items[0].validated).toMatchObject({ emailVerified: false });
    const sent = await sendJobToApprovedCompanies(ID);
    expect(sent).toMatchObject({ sent: true, count: 2, emailed: 2 });
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "already_sent" });
    const emails = outbox().filter(row => row.kind === "robot_team_new_task");
    expect(emails).toHaveLength(2);
    for (const email of emails) expect(email.body).toContain("Poster's email not verified yet");
    expect(seams.redactorCalls).toBe(0);
    // The emailed link (or its code) proves the poster: the same job now says so to companies.
    patchJob(proven());
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true, reason: "no_video_yet" });
    expect((await page()).body.item.validated).toMatchObject({ emailVerified: true });
    expect((await list()).body.items[0].validated).toMatchObject({ emailVerified: true });
  });

  // Owner, 2026-11-30 (finding D-5) and 2026-12-02: a job posted from its description that adds a video is listed by its
  // video like any other, whether or not its poster is proven; only its sentence's hold (D-12) still keeps it back.
  it("adding a video lists it by its video before its poster is proven", async () => {
    addVideo();
    const access = (await loadCompanyJobAccess(ID)).access;
    expect(access).toMatchObject({ listed: true, reason: "simulation_not_ready" });
    expect("described" in access && access.described).toBeFalsy();
    expect((await page()).status).toBe(200);
    const { body } = await siteStatus({ received: true });
    expect(body.companyStatus.described).toMatchObject({ posted: true, unproven: true, videoReceived: true });
    expect(body.companyStatus.described).not.toHaveProperty("waiting");
  });

  // Owner, 2026-11-30 (finding D-12): a sentence held for a contact detail stays held, and asks for a reword, after the job
  // adds a video, as the proof does (D-5).
  it("a sentence held for a contact detail stays held after a video is added, and the page still asks for a reword", async () => {
    patchJob(proven());
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet. Call 512-555-0199.", confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    addVideo();
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    expect((await page()).status).toBe(404);
    expect((await list()).body.items).toEqual([]);
    const { body } = await siteStatus({ received: true });
    expect(body.companyStatus.described).toMatchObject({ posted: true, listed: false, waiting: "words", videoReceived: true });
    // Reworded: listed by its video.
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet.", confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "simulation_not_ready" });
  });

  it("a video job posted before descriptions (not posted as a described job) is listed by its video as before, with no proof", async () => {
    const { description_authority: _authority, ...request } = jobDoc().request;
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { ...request, consent_attestation: VIDEO_GRANT },
      public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, recordingStatementVersion: "2026-11-23.v6" }) });
    seams.received = true;
    state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: companyClip() });
    expect(postedAsDescribedJob(jobDoc())).toBe(false);
    expect(posterProven(jobDoc())).toBe(false);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "simulation_not_ready" });
  });

  it("is listed when its poster is signed in with a verified email, at posting or at the claim", async () => {
    patchJob({ account_owner_uid: "uid-site-owner", poster_account_verified: true });
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
    patchJob({ poster_account_verified: false, claimed_at_iso: AT });
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
  });

  it("an account that has not verified its email proves nothing: listed all the same, its poster reads as not verified", async () => {
    patchJob({ account_owner_uid: "uid-site-owner" });
    expect(posterProven(jobDoc())).toBe(false);
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
    expect((await page()).body.item.validated).toMatchObject({ emailVerified: false });
  });

  it("a typed address alone proves nothing: a proof for another address does not count", async () => {
    patchJob({ poster_email_proof: { key: posterEmailKey("someone-else@example.com"), proven_at_iso: AT } });
    expect(posterProven(jobDoc())).toBe(false);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true });
    expect((await page()).body.item.validated).toMatchObject({ emailVerified: false });
  });

  it.each([
    ["a phone number", "Stack cartons onto the pallet. Call 512-555-0199."],
    ["an email address", "Stack cartons onto the pallet, questions to ops@example.com"],
    ["a link", "Stack cartons onto the pallet, see www.example.com/jobs"],
    ["a street address", "Stack cartons onto the pallet at 1200 Main Street"],
    // Stress test lane F (2026-11-29): written with Cyrillic letters drawn like Latin ones, each was listed.
    ["a web address in look-alike letters", "Stack cartons onto the pallet, see һаrbоrfrеsh.соm"],
    ["a handle in look-alike letters", "Stack cartons onto the pallet, we are on іnstagram as harborfreshfoods"],
    ["a spelled email in look-alike letters", "Stack cartons onto the pallet, write to ops at harborfresh dоt com"],
    ["a street in look-alike letters", "Stack cartons onto the pallet at 12 Testfield Rоad"],
  ])("holds a sentence with %s (not listed; the site rewords it)", async (_name, sentence) => {
    expect(describedJobSentenceHold(sentence)).toBe("contact_detail");
    patchJob(proven());
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: sentence, confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    expect((await page()).status).toBe(404);
  });

  // Owner decision 3 (2026-11-29; stress test lanes A and B): a precise place (coordinates, degrees, a plus code), a street
  // address in lower case and a phone extension on its own hold the sentence too. Only the hold reads them: the shared
  // redaction other surfaces show is unchanged.
  it.each([
    ["coordinates with a comma", "Stack cartons at the dock at 39.7817, -89.6501"],
    ["coordinates with a space", "Stack cartons at the dock at 39.7817 -89.6501"],
    ["coordinates in degrees", "Stack cartons at 39°46'54\"N 89°39'00\"W"],
    ["coordinates in decimal degrees", "Stack cartons at 39.7817° N, 89.6501° W"],
    ["a full plus code", "Stack cartons at the yard, 86HJQ8HV+2X"],
    ["a short plus code", "Stack cartons at Q8HV+2X near the gate"],
    ["a street address in lower case", "Unload trucks at 15 mill road every morning"],
    ["a street address in lower case with a direction", "Pick totes at 1200 n main st and load the van"],
    ["a phone extension", "Stack cartons onto the pallet, ring the desk on ext 4471"],
    ["a phone extension written x", "Stack cartons onto the pallet; questions x4471"],
    ["a phone extension in full", "Stack cartons onto the pallet. Extension 4471 has the details"],
  ])("holds a sentence with %s (not listed, nothing sent)", async (_name, sentence) => {
    expect(describedJobSentenceHold(sentence)).toBe("contact_detail");
    patchJob(proven());
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: sentence, confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    expect((await page()).status).toBe(404);
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "not_listed" });
  });

  it.each([
    "Pick up full totes from the returns cart and put them into rack bay 4, about 300 a day",
    "Stack 12 kg cartons 2 m high, 1,200/hr",
    "Move totes along Line 4 to the dock",
    "Take 2 pallets down the main road to dock 4",
    "Move 3 cartons the same way each time",
    "Rotate each part 90° and place it on the tray",
    "Heat the trays to 180°C, then stack them",
    "Cut sheets to 1200 x 800 mm and stack them",
    "Load the X400 press with 2 blanks at a time",
    "Move 3 carts down the road to the loading dock",
    "Pick from lane 12 and put 2 boxes in place",
    "Place spacers of 1.250, 2.500 mm between the layers",
    "Fill 4 bins on the main road side of the hall",
    "Plug the press into the extension cord 3 m away",
    "Set the gripper over the bin at (0.277, -0.182, 0.539) m",
  ])("keeps listing a clean sentence: %s", async sentence => {
    expect(describedJobSentenceHold(sentence)).toBeNull();
    patchJob(proven());
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: sentence, confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "no_video_yet" });
  });

  // Owner, 2026-11-30: "the site should be able to be as descriptive as possible". A description up to the one limit
  // (5,000 characters) is held for a contact detail anywhere in it, its last paragraph included, before anyone reads it;
  // reworded, a company reads all of it.
  it("holds a 5,000-character description for a phone number in its last paragraph; reworded, a company reads every character", async () => {
    const held = longDescription(5000, PHONE_PARAGRAPH);
    expect(held).toHaveLength(5000);
    expect(held.indexOf("614 555 0134")).toBeGreaterThan(4900);
    expect(describedJobSentenceHold(held)).toBe("contact_detail");
    patchJob(proven());
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: held, confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    expect((await page()).status).toBe(404);
    expect(await sendJobToApprovedCompanies(ID)).toEqual({ sent: false, reason: "not_listed" });
    const reworded = longDescription(5000, CLEAN_PARAGRAPH);
    expect(reworded).toHaveLength(5000);
    expect(describedJobSentenceHold(reworded)).toBeNull();
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: reworded, confirmedAtIso: AT });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, reason: "no_video_yet" });
    // Every word, in its order; the screening reads a blank line between paragraphs as one space (a single line break stays).
    const asRead = reworded.replace(/\n\n/g, " ");
    const opened = await page();
    expect(opened.body.item.sentence).toBe(asRead);
    expect((await list()).body.items[0].sentence).toBe(asRead);
    expect((await summaryPdf()).text).toContain(CLEAN_PARAGRAPH.trim());
    expect((await siteStatus()).body.companyStatus.companiesRead.sentence).toEqual({ text: asRead });
  });

  it("is never listed for a site outside the United States", async () => {
    state.docs.set(`inboundRequests/${ID}`, describedJob(proven(), { capture_region: "non_us" }));
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "older_statement" });
  });

  // Stress test 2026-11-29 (J-10): its page said "Send a video to post your job." under Applicants, which no video can do.
  it("tells a site outside the United States its job is not shown for its region, never to send a video to post it", async () => {
    state.docs.set(`inboundRequests/${ID}`, describedJob(proven(), { capture_region: "non_us" }));
    const { body } = await siteStatus();
    expect(body.companyStatus.sharing).toMatchObject({ state: "not_shared", outsideRegion: true });
    expect(body.companyStatus.sharing).not.toHaveProperty("videoReceived");
  });

  it("is never listed as an internal test job", async () => {
    patchJob({ ...proven(), internal_test: { label: "fixture", footage_id: "f-1" } });
    expect(teamJobAccess(jobDoc()).listed).toBe(false);
  });

  it("an older no-video job (v3) is not listed until its site agrees to v7 on its page, with the sentence beside the button", async () => {
    state.docs.set(`inboundRequests/${ID}`, { ...describedJob(proven(), { description_authority: { granted: true,
      statement_version: "2026-11-11.v3", recorded_at_iso: AT } }), public_task_listing: undefined });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "older_statement" });
    const refused = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/description-consent`, { method: "POST", headers: csrf,
      body: JSON.stringify({ statementVersion: "2026-11-12.v5" }) });
    expect(refused.status).toBe(400);
    const agreed = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/description-consent`, { method: "POST", headers: csrf,
      body: JSON.stringify({ statementVersion: V7 }) });
    expect(agreed.status).toBe(200);
    const stored = jobDoc();
    expect(stored.request.description_authority).toMatchObject({ granted: true, statement_version: V7 });
    expect(stored.request.description_authority_earlier).toEqual([expect.objectContaining({ statement_version: "2026-11-11.v3" })]);
    expect(stored.public_task_listing).toMatchObject({ approvedBy: "description_statement", descriptionStatementVersion: V7 });
    expect(stored.terms_acceptance).toBeTruthy();
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
    // Once under v7 the press is not offered again.
    expect((await realFetch(`${base}/api/site-task-brief/${ownerToken()}/description-consent`, { method: "POST", headers: csrf,
      body: JSON.stringify({ statementVersion: V7 }) })).status).toBe(409);
  });

  it("an older job whose poster is not proven: the press lists it, and emails the job's own address a link that proves it", async () => {
    // Started before 2026-11-29: every link it was sent proves nothing (no `via`), so the press must send one that does.
    state.docs.set(`inboundRequests/${ID}`, { ...describedJob({}, { description_authority: { granted: true,
      statement_version: "2026-11-11.v3", recorded_at_iso: AT } }), public_task_listing: undefined });
    const { sendEmail } = await import("../utils/email");
    vi.mocked(sendEmail).mockClear();
    const agreed = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/description-consent`, { method: "POST", headers: csrf,
      body: JSON.stringify({ statementVersion: V7 }) });
    expect(agreed.status).toBe(200);
    // Listed at once (owner, 2026-12-02): the link only proves the browser for the presses that share contact details.
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true });
    expect(posterProven(jobDoc())).toBe(false);
    const sent = await vi.waitFor(() => {
      const calls = vi.mocked(sendEmail).mock.calls.map(([message]) => message as unknown as { to: string | string[]; text?: string });
      const link = calls.filter(message => [message.to].flat().includes(SITE.email))
        .map(message => String(message.text ?? "").match(/\/capture-upload\/([A-Za-z0-9_.-]+)/)?.[1]).find(Boolean);
      if (!link) throw new Error("no link emailed yet");
      return link;
    }, { timeout: 3_000 });
    // That link proves the poster (its page read as `siteStatus` reads it, no video).
    const { savedWalkthrough } = await import("../utils/siteWalkthrough");
    vi.mocked(savedWalkthrough).mockImplementation(async () => ({ received: false, uploadState: "none",
      upload: { captureReceived: false, uploadState: "none" } }) as never);
    expect((await realFetch(`${base}/api/site-task-brief/${sent}/status`)).status).toBe(200);
    vi.mocked(savedWalkthrough).mockImplementation(async () => ({ received: seams.received,
      uploadState: seams.received ? "processing_ready" : "none" }) as never);
    await vi.waitFor(() => expect(posterProven(jobDoc())).toBe(true), { timeout: 3_000 });
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
  });

  it("an older job whose poster is proven already: the press lists it and emails nothing", async () => {
    state.docs.set(`inboundRequests/${ID}`, { ...describedJob(proven(), { description_authority: { granted: true,
      statement_version: "2026-11-11.v3", recorded_at_iso: AT } }), public_task_listing: undefined });
    const agreed = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/description-consent`, { method: "POST", headers: csrf,
      body: JSON.stringify({ statementVersion: V7 }) });
    expect(agreed.status).toBe(200);
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
    expect(outbox().filter(row => row.kind === "fresh_link")).toEqual([]);
  });

  // Task 30 review, Important 2: the press records the Terms and Privacy versions its page showed (as the start form does),
  // never the current ones it was not shown; a page from before the press sent them showed 2026-12-09.1 at the latest.
  describe("records the Terms and Privacy versions its page showed", () => {
    const EARLIER = { accepted_terms: true, terms_version: "2026-11-23.4", privacy_version: "2026-11-23.2", terms_url: "/terms",
      privacy_url: "/privacy", accepted_at: AT, accepted_from_ip_hash: "posted-ip-hash" };
    const olderJob = () => state.docs.set(`inboundRequests/${ID}`, { ...describedJob(proven(), { description_authority: { granted: true,
      statement_version: "2026-11-11.v3", recorded_at_iso: AT } }), public_task_listing: undefined, terms_acceptance: EARLIER });
    const press = (versions: Record<string, unknown>) => realFetch(`${base}/api/site-task-brief/${ownerToken()}/description-consent`,
      { method: "POST", headers: csrf, body: JSON.stringify({ statementVersion: V7, ...versions }) });
    afterEach(() => vi.restoreAllMocks());

    it("records 2026-12-10.1 when its page showed it, after it took effect, and keeps the earlier acceptance", async () => {
      const legal = await import("../../client/src/lib/legalAcceptance");
      vi.spyOn(Date, "now").mockReturnValue(legal.legalEffectiveAtMs(legal.SITE_RECORD_VERSION) + 3_600_000);
      olderJob();
      expect((await press({ termsVersion: legal.SITE_RECORD_VERSION, privacyVersion: legal.SITE_RECORD_VERSION })).status).toBe(200);
      expect(jobDoc().terms_acceptance).toMatchObject({ terms_version: legal.SITE_RECORD_VERSION, privacy_version: legal.SITE_RECORD_VERSION });
      expect(legal.termsCoverSiteRecord(jobDoc().terms_acceptance.terms_version)).toBe(true);
      expect(jobDoc().terms_acceptance_earlier).toEqual([EARLIER]);
    });

    it("records 2026-12-09.1 when its page showed it while 2026-12-10.1 is only announced", async () => {
      const legal = await import("../../client/src/lib/legalAcceptance");
      vi.spyOn(Date, "now").mockReturnValue(legal.legalEffectiveAtMs(legal.SITE_RECORD_VERSION) - 3_600_000);
      olderJob();
      expect((await press({ termsVersion: legal.DEPLOYMENT_RECORD_VERSION, privacyVersion: legal.DEPLOYMENT_RECORD_VERSION })).status).toBe(200);
      expect(jobDoc().terms_acceptance).toMatchObject({ terms_version: legal.DEPLOYMENT_RECORD_VERSION,
        privacy_version: legal.DEPLOYMENT_RECORD_VERSION });
      expect(jobDoc().terms_acceptance_earlier).toEqual([EARLIER]);
    });

    it("records 2026-12-09.1 for a page that sends no versions, never 2026-12-10.1", async () => {
      const legal = await import("../../client/src/lib/legalAcceptance");
      olderJob();
      expect((await press({})).status).toBe(200);
      expect(jobDoc().terms_acceptance).toMatchObject({ terms_version: legal.DEPLOYMENT_RECORD_VERSION,
        privacy_version: legal.DEPLOYMENT_RECORD_VERSION });
      expect(legal.termsCoverSiteRecord(jobDoc().terms_acceptance.terms_version)).toBe(false);
      expect(jobDoc().terms_acceptance_earlier).toEqual([EARLIER]);
    });

    it("refuses versions that no longer count, with the start form's message, and leaves the job as it was", async () => {
      olderJob();
      const before = structuredClone(jobDoc());
      for (const versions of [{ termsVersion: "2026-11-12.1", privacyVersion: "2026-11-12.1" },
        { termsVersion: "2026-11-12.2", privacyVersion: "2026-11-17.1" }]) {
        const refused = await press(versions);
        expect(refused.status).toBe(400);
        expect((await refused.json()).error)
          .toBe("The Terms or Privacy Policy changed while this page was open. Reload the page to see the current versions.");
        expect(jobDoc()).toEqual(before);
      }
    });
  });
});

// Stress test B-1 (owner-approved, 2026-11-30): its page said "Open the link we emailed you" though the daily email limits
// had held the first email back. Owner, 2026-12-02: a held first email never holds the listing; the status read tells
// the page, as one boolean, only that no code went yet (for the code's line at Accept): never the reason or the limit.
describe("a described job whose first email was held back", () => {
  const held = { intake_message_suppression: { schema_version: "intake_message_suppression.v1", kind: "task_received",
    reason: "recipient_daily_limit", day: "2026-11-29", recorded_at_iso: AT } };
  const rawStatus = async () => JSON.stringify((await siteStatus()).body);

  it("is listed all the same, and said to its page as one boolean beside the code it takes at Accept", async () => {
    // The page the job was posted from shows the job's address while its poster is unproven (S-1, owner-approved 2026-11-30).
    const before = (await siteStatus()).body;
    expect(before.companyStatus.described).toEqual({ posted: true, listed: true, unproven: true, askers: 0,
      videoReceived: false, sentTo: SITE.email });
    expect(before).toMatchObject({ proofCodeEntry: true, proofCodeTo: SITE.email });
    expect(before).not.toHaveProperty("proofCodeHeld");
    patchJob(held);
    const raw = await rawStatus();
    expect(JSON.parse(raw).companyStatus.described).toEqual({ posted: true, listed: true, unproven: true, askers: 0,
      videoReceived: false, sentTo: SITE.email });
    expect(JSON.parse(raw)).toMatchObject({ proofCodeEntry: true, proofCodeHeld: true, proofCodeTo: SITE.email });
    expect((await loadCompanyJobAccess(ID)).access.listed).toBe(true);
    for (const secret of ["recipient_daily_limit", "global_daily_limit", "intake_message_suppression", "suppression"]) expect(raw).not.toContain(secret);
    patchJob(proven());
    const after = (await siteStatus()).body;
    expect(after.companyStatus.described).not.toHaveProperty("unproven");
    expect(after.companyStatus.described).not.toHaveProperty("sentTo");
  });
});

describe("what a company reads of a described job", () => {
  it("the sentence screened, the answers, the kind and the city and state: nothing else of the site, and nothing spent", async () => {
    patchJob(proven());
    const opened = await page();
    expect(opened.status).toBe(200);
    const item = opened.body.item;
    expect(item).toMatchObject({ described: true, video: { state: "none" }, videoAsk: { askedAtIso: null }, country: "Austin, Texas, United States",
      simulationStatus: null, simulation: { state: "not_finished" } });
    expect(item.sentence).toContain("stack 12 kg cartons onto the pallet");
    expect(item.jobFacts.join(" ")).toContain("5 to 15 kg");
    expect(item.taskFamily).toBeTruthy();
    expect(item.simulationRequest).toBeUndefined();
    expect(item.successRule).toBeUndefined();
    for (const planted of SITE_PLANTED) expect(opened.raw.toLowerCase(), planted).not.toContain(planted.toLowerCase());
    const card = (await list()).body.items[0];
    expect(card).toMatchObject({ described: true, hasVideo: false, simulationStage: "no_video" });
    for (const planted of SITE_PLANTED) expect(JSON.stringify(card).toLowerCase(), planted).not.toContain(planted.toLowerCase());
    expect(seams.redactorCalls).toBe(0);
  });

  it("offers no simulation: asking for one is refused until a video exists", async () => {
    patchJob(proven());
    const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}/simulation-request`, { method: "POST", body: "{}",
      headers: { ...signIn(NORTH), ...csrf } });
    expect(response.status).toBe(409);
    expect(jobDoc().simulation_request).toBeUndefined();
  });
});

// Launch walk F4, 2026-12-02: a described job's page showed no first look. The status read already composes one by the
// same fixed rules as a video job's (`composeSiteAnswer`), from the site's own answers; the page now shows it.
describe("the first look of a described job", () => {
  it("is composed for its site from its own weight answer against published specifications: no video, no model pass, and no company reads it", async () => {
    patchJob(proven());
    const answer = (await siteStatus()).body.answer;
    expect(answer).toMatchObject({ state: "ready", facts: [{ label: "Object weight", display: "5 to 15 kg", basis: "site_stated" }] });
    const pick = answer.pick as { name: string; manufacturer: string; checks: Array<Record<string, unknown>>; specs: Array<{ sourceUrl: string }> };
    // The weight is the site's; the distance between the spots is not known without a video or a measurement, and is said so.
    expect(pick.checks.find(check => check.key === "payload")).toMatchObject({ basis: "site_stated" });
    expect(pick.checks.find(check => check.key === "reach")).toMatchObject({ outcome: "unknown", basis: null });
    // Every published figure shown carries its source.
    for (const spec of pick.specs) expect(spec.sourceUrl).toMatch(/^https:\/\//);
    // What the page shows of it never speaks of a video the job does not have (the kind-of-job line is said in the page's
    // own plain words, `KIND_UNKNOWN_LINE`).
    for (const sentence of [answer.headline, ...pick.checks.map(check => String(check.text)), ...answer.confidence.reasons])
      expect(sentence).not.toMatch(/video/i);
    // The first look stays with the site: the company's job page and its Find jobs card carry none of it.
    const opened = await page();
    const card = await list();
    for (const raw of [opened.raw, card.raw]) {
      expect(raw).not.toContain(answer.headline);
      expect(raw).not.toContain(`${pick.manufacturer} ${pick.name}`);
    }
    expect(seams.redactorCalls).toBe(0);
  });

  it("is none before the job gives a number to check, so the page says it comes when there is enough detail", async () => {
    patchJob({ ...proven(), job_facts: { funding: "approved", updatedAtIso: AT } });
    expect((await siteStatus()).body.answer).toBeNull();
  });
});

// "This kind of job today" (owner, 2026-12-06): the site's page shows it by the kind its offers are matched by. The status
// carries that kind for the site; the company's job page, its Find jobs card and the PDF summary carry none of it.
describe("the kind of job a described job's own page shows 'This kind of job today' by", () => {
  it("is the kind its offers are matched by, the description's own kind first, and no company reads it", async () => {
    patchJob(proven());
    const status = (await siteStatus()).body.companyStatus;
    const { pilotJobTypeOf } = await import("../../client/src/lib/pilotOfferFit");
    expect(status.jobKind).toBe(pilotJobTypeOf(null, status.taskFamily));
    expect(status.jobKind).toBe("palletizing");
    // The kind the job's brief read from the description wins where the video names none (`pilotJobTypeOf`).
    patchJob({ job_brief: { schemaVersion: "job_brief.v1", rows: [], generatedAtIso: AT, inputDigest: "a".repeat(64),
      descriptionKind: "food_portioning" } });
    expect((await siteStatus()).body.companyStatus.jobKind).toBe("food_portioning");
    const { JOB_KIND_TODAY } = await import("../../client/src/data/jobKindToday");
    const named = Object.values(JOB_KIND_TODAY).flatMap(entry => entry.examples.map(example => example.company));
    const opened = await page();
    const card = await list();
    const pdf = await summaryPdf();
    expect(opened.status).toBe(200);
    expect(pdf.status).toBe(200);
    for (const raw of [opened.raw, card.raw, pdf.text]) {
      expect(raw).not.toContain("jobKind");
      expect(raw).not.toContain("This kind of job today");
      for (const company of named) expect(raw, company).not.toContain(company);
    }
  });
});

// Stress test lane D (2026-11-29; finding D-8, owner 2026-11-30): while a replacement video is prepared ("Send a new video"),
// companies keep the earlier sound-free clip, never "No video yet", and the job stays listed by its video.
describe("a new video while the earlier one is shown", () => {
  const NEW_CAPTURE = `supplement-${"a".repeat(40)}`;
  const NORTH_COMPANY = sha(NORTH.email);
  function sendNewVideo() {
    patchJob({ active_capture_id: NEW_CAPTURE });
    state.docs.set(`captureSupplements/${NEW_CAPTURE}`, { requestId: ID, sceneId: `site-${ID}`, captureId: NEW_CAPTURE,
      supplement: { parent_capture_id: CAPTURE, parent_bundle_digest: `sha256:${"5".repeat(64)}`, parent_manifest_uri: "gs://fixture/manifest.json",
        coverage_digest: "c".repeat(64) }, state: "awaiting_upload" });
    state.docs.set(`captureUploadSessions/${NEW_CAPTURE}`, {});
  }
  const expectEarlierClipShown = async () => {
    const access = (await loadCompanyJobAccess(ID)).access;
    expect(access).toMatchObject({ listed: true });
    expect("described" in access && access.described).toBeFalsy();
    const item = (await page()).body.item;
    expect(item.video).toMatchObject({ state: "ready" });
    expect(item.video.url).toContain(`capture=${CAPTURE}`);
    expect(item).not.toHaveProperty("videoAsk");
    expect(await companyMediaRefusal(ID, CAPTURE, NORTH_COMPANY, undefined, "clip")).toBeNull();
    // The earlier capture's clip only: not its other media.
    expect(await companyMediaRefusal(ID, CAPTURE, NORTH_COMPANY)).toBe("unavailable");
  };

  it("on a job posted from its description: the earlier clip, listed by its video, until the new clip is ready", async () => {
    patchJob(proven());
    addVideo();
    sendNewVideo();
    await expectEarlierClipShown();
    // The new clip is ready: it is the one shown, and the earlier one is no longer served.
    const clip: Record<string, unknown> = { ...companyClip(), capture_id: NEW_CAPTURE };
    delete clip.clip_digest;
    state.docs.set(`captureUploadSessions/${NEW_CAPTURE}`, { company_clip: { ...clip, clip_digest: crossRuntimeArtifactDigest(clip, "clip_digest") } });
    expect((await page()).body.item.video.url).toContain(`capture=${NEW_CAPTURE}`);
    expect(await companyMediaRefusal(ID, CAPTURE, NORTH_COMPANY, undefined, "clip")).toBe("unavailable");
    expect(await companyMediaRefusal(ID, NEW_CAPTURE, NORTH_COMPANY, undefined, "clip")).toBeNull();
  });

  it("on a video job posted before descriptions: it stays listed with the earlier clip, never closed for want of a video", async () => {
    const { description_authority: _authority, ...request } = jobDoc().request;
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { ...request, consent_attestation: VIDEO_GRANT },
      public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, recordingStatementVersion: "2026-11-23.v6" }) });
    seams.received = true;
    state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: companyClip() });
    sendNewVideo();
    await expectEarlierClipShown();
  });

  it("a supplement that names another job's capture as its parent shows no clip", async () => {
    patchJob(proven());
    addVideo();
    sendNewVideo();
    state.docs.set(`captureSupplements/${NEW_CAPTURE}`, { ...(state.docs.get(`captureSupplements/${NEW_CAPTURE}`) as object), requestId: "other-job" });
    const item = (await page()).body.item;
    expect(item.video.state).not.toBe("ready");
  });
});

// Stress test lane D (2026-11-29; finding D-9, owner 2026-11-30): once the site's first video is saved and until its clip is
// ready, a company reads that the video is being prepared, with no "Ask for a video", and the simulation press says so.
describe("a described job whose video is saved and being prepared", () => {
  const simulationPress = async () => {
    const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}/simulation-request`, { method: "POST", body: "{}",
      headers: { ...signIn(NORTH), ...csrf } });
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  it("reads 'The video is being prepared.' to companies, offers no Ask for a video, and the simulation press says the same", async () => {
    patchJob({ ...proven(), request: { ...jobDoc().request, consent_attestation: VIDEO_GRANT } });
    seams.received = true;
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true });
    const item = (await page()).body.item;
    expect(item.video).toEqual({ state: "preparing" });
    expect(item).not.toHaveProperty("videoAsk");
    const pressed = await simulationPress();
    expect(pressed).toEqual({ status: 409, body: { error: "The video is being prepared." } });
    expect(jobDoc().simulation_request).toBeUndefined();
  });

  // Owner, 2026-12-02: once the server knows the copy will not come, the company reads so, for good, with its next step.
  it.each([
    ["the job's grant window has passed", () => ({ website_scene_sponsorship: { request_id: ID, expires_at_epoch: Date.now() / 1000 - 60 } })],
    ["the site was asked for a smaller video", () => ({ website_large_video_ask: { schema_version: "website_large_video_ask.v1", request_id: ID,
      capture_id: CAPTURE, raw_video_object: `scenes/site-${ID}/captures/${CAPTURE}/raw/video.mp4`, raw_video_size_bytes: 2_000_000_000,
      ask_digest: `sha256:${"a".repeat(64)}`, recorded_at_iso: "2026-11-30T00:00:00.000Z" } })],
  ])("reads 'The site's video could not be prepared.' when %s", async (_case, facts) => {
    patchJob({ ...proven(), request: { ...jobDoc().request, consent_attestation: VIDEO_GRANT }, ...facts() });
    seams.received = true;
    const item = (await page()).body.item;
    expect(item.video).toEqual({ state: "not_prepared" });
    expect(item).not.toHaveProperty("videoAsk");
  });

  it("still reads 'No video yet' with Ask for a video, and the simulation press 'once the site adds a video', before any video", async () => {
    patchJob(proven());
    const item = (await page()).body.item;
    expect(item.video).toEqual({ state: "none" });
    expect(item.videoAsk).toEqual({ askedAtIso: null });
    expect(await simulationPress()).toEqual({ status: 409, body: { error: "A simulation can be asked for once the site adds a video." } });
  });
});

// Stress test lane D (2026-11-29; finding D-10, owner 2026-11-30): a press from a page opened before the site's video arrived
// is told the video is in (or being prepared), and its page reads the job again; never that the job is not open.
describe("Ask for a video from a page opened before the video arrived", () => {
  it("is told the site added a video once the job's video is in, writing nothing", async () => {
    patchJob(proven());
    addVideo();
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true });
    expect(await askVideo(NORTH)).toEqual({ status: 409, body: { error: "The site added a video.", code: "video_in" } });
    expect(jobDoc().video_ask).toBeUndefined();
    expect(outbox().filter(row => row.kind === "site_video_asked")).toEqual([]);
  });

  it("is told the video is being prepared while it is, writing nothing", async () => {
    patchJob({ ...proven(), request: { ...jobDoc().request, consent_attestation: VIDEO_GRANT } });
    seams.received = true;
    expect(await askVideo(NORTH)).toEqual({ status: 409, body: { error: "The video is being prepared.", code: "video_preparing" } });
    expect(jobDoc().video_ask).toBeUndefined();
  });

  it("is still told the job is not open on a job companies cannot see", async () => {
    // Blueprint stopped showing it (a poster's proof no longer holds a listing, owner 2026-12-02).
    patchJob({ operator_listing_hold: { held: true, atIso: AT, by: "uid-ops", reason: "check" } });
    expect(await askVideo(NORTH)).toEqual({ status: 409, body: { error: "This job is not open for that any more." } });
  });
});

describe("Ask for a video", () => {
  it("emails the site once across companies, counts each company once, and emails each asker once when the video is in", async () => {
    patchJob(proven());
    const first = await askVideo(NORTH);
    expect(first).toMatchObject({ status: 200, body: { ok: true, already: false } });
    // C-13: a company that has not asked has no tag on its card.
    expect(((await list(SOUTH)).body.items as Array<Record<string, any>>).find(card => card.id === ID)).not.toHaveProperty("tag");
    expect((await askVideo(NORTH)).body).toMatchObject({ ok: true, already: true });
    expect((await askVideo(SOUTH)).body).toMatchObject({ ok: true, already: false });
    expect(jobDoc().video_ask).toMatchObject({ askers: 2, video_added_notice_owed: true });
    const toSite = outbox().filter(row => row.kind === "site_video_asked");
    expect(toSite).toHaveLength(1);
    expect(toSite[0]).toMatchObject({ key: `${ID}:site_video_asked`, to: SITE.email, subject: "A company asked for a video of your job" });
    expect(toSite[0].body).toContain("?step=video");
    for (const name of [NORTH.company, SOUTH.company, "North", "South"]) expect(toSite[0].body).not.toContain(name);
    expect(await videoAskNoticeIsCurrent({ kind: "site_video_asked", requestId: ID, idempotencyKey: toSite[0].key })).toBe(true);
    expect((await page()).body.item.videoAsk.askedAtIso).toBe(first.body.askedAtIso);
    // C-13 (owner-approved, 2026-11-30): the asker's card says so.
    const cardOf = async (record: { email: string }) => ((await list(record)).body.items as Array<Record<string, any>>).find(card => card.id === ID);
    expect((await cardOf(NORTH))?.tag).toBe("asked_video");
    // No video yet: nothing to tell the askers.
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 0 });
    // The site adds a video: its own recording agreement, then the company clip.
    patchJob({ request: { ...jobDoc().request, consent_attestation: { granted: true, statement_version: "2026-11-23.v6", recorded_at_iso: AT } } });
    seams.received = true;
    const clip: Record<string, unknown> = { schema_version: "website_company_clip.v1", capture_id: CAPTURE, clip_revision: `sha256:${"3".repeat(64)}`,
      state: "ready", format: "mp4_h264_faststart_video_only", content_type: "video/mp4", digest: `sha256:${"4".repeat(64)}`, size_bytes: 10,
      width: 1280, height: 720, fps: 30, duration_seconds: 4, has_audio: false, permission_basis: "site_sharing_statement",
      statement_version: "2026-11-23.v6", updated_at_epoch: 1_794_000_000 };
    state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: { ...clip, clip_digest: crossRuntimeArtifactDigest(clip, "clip_digest") } });
    const access = (await loadCompanyJobAccess(ID)).access;
    expect(access.listed).toBe(true);
    expect("described" in access && access.described).toBeFalsy();
    expect(await videoAskNoticeIsCurrent({ kind: "site_video_asked", requestId: ID, idempotencyKey: toSite[0].key })).toBe(false);
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 2 });
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 0 });
    const added = outbox().filter(row => row.kind === "company_video_added");
    expect(added.map(row => row.to).sort()).toEqual([NORTH.email, SOUTH.email]);
    expect(added[0]).toMatchObject({ subject: "The site added a video" });
    for (const planted of SITE_PLANTED) expect(added[0].body.toLowerCase()).not.toContain(planted.toLowerCase());
  });

  // Carried from the deleted stress lane D notices spec (qa-d-notices, 2026-12-09): a company that asked and then lost its
  // approval or its Terms is not told "The site added a video"; the one still approved is, once. Both checks: when the
  // email is queued (the immediate call and the sweep) and when it is dispatched.
  const losses: Array<[string, Record<string, unknown>]> = [
    ["its approval is withdrawn", { status: "declined" }],
    ["its Terms acceptance is gone", { termsAcceptedByUid: null }],
    ["its Terms are out of date", { termsAcceptance: { ...currentTermsAcceptance(), terms_version: "2026-01-01.1" } }],
  ];
  const southKey = `robotTeamAccess/${sha(SOUTH.email)}`;
  async function bothAsk() {
    patchJob(proven());
    expect((await askVideo(NORTH)).status).toBe(200);
    expect((await askVideo(SOUTH)).status).toBe(200);
    expect(jobDoc().video_ask).toMatchObject({ askers: 2, video_added_notice_owed: true });
  }
  async function sentVideoAdded() {
    const { sendEmail } = await import("../utils/email");
    vi.mocked(sendEmail).mockClear();
    const { deliverOutbox } = await import("../utils/captureOutbox");
    await deliverOutbox({ limit: 50 });
    return vi.mocked(sendEmail).mock.calls.map(call => call[0] as { to: unknown; subject: string })
      .filter(mail => mail.subject === "The site added a video").map(mail => [mail.to].flat()[0]);
  }

  it.each(losses)("is not queued for a company that asked and then %s, by the call or the sweep", async (_how, loss) => {
    await bothAsk();
    state.docs.set(southKey, { ...SOUTH, ...loss });
    addVideo();
    const { sweepVideoAddedNotices, resetVideoAddedSweepForTests } = await import("../utils/videoAsks");
    resetVideoAddedSweepForTests();
    expect(await sweepVideoAddedNotices()).toBe(1);
    expect(await sweepVideoAddedNotices()).toBe(0);
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 0 });
    expect(outbox().filter(row => row.kind === "company_video_added").map(row => row.to)).toEqual([NORTH.email]);
    expect(jobDoc().video_ask).toMatchObject({ video_added_notice_owed: false });
    expect(await sentVideoAdded()).toEqual([NORTH.email]);
    // South comes back: the notice is no longer owed, so nothing more is queued.
    state.docs.set(southKey, SOUTH);
    resetVideoAddedSweepForTests();
    expect(await sweepVideoAddedNotices()).toBe(0);
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 0 });
    // (A sent row's address is cleared, so read the company from its key.)
    expect(outbox().filter(row => row.kind === "company_video_added").map(row => row.key.split(":").pop()))
      .toEqual([sha(NORTH.email)]);
  });

  it.each(losses)("is not sent to a company whose email was queued and which then %s", async (_how, loss) => {
    await bothAsk();
    addVideo();
    expect(await notifyVideoAskersIfVideoIn(ID)).toEqual({ queued: 2 });
    state.docs.set(southKey, { ...SOUTH, ...loss });
    const rows = outbox().filter(row => row.kind === "company_video_added");
    const rowOf = (email: string) => rows.find(row => row.to === email)!;
    const current = (row: Record<string, any>) => videoAskNoticeIsCurrent({ kind: row.kind, requestId: ID, idempotencyKey: row.key });
    expect(await current(rowOf(NORTH.email))).toBe(true);
    expect(await current(rowOf(SOUTH.email))).toBe(false);
    expect(await sentVideoAdded()).toEqual([NORTH.email]);
    expect(outbox().find(row => row.key === rowOf(SOUTH.email).key)?.status).toBe("cancelled");
  });

  it("the site's email is not sent once its video is saved, while its clip is still being made (stress test lane D, 2026-11-29)", async () => {
    patchJob(proven());
    expect((await askVideo(NORTH)).status).toBe(200);
    const toSite = outbox().filter(row => row.kind === "site_video_asked");
    expect(toSite).toHaveLength(1);
    expect(toSite[0].status).toBe("pending");
    // The site agrees and its video is saved before the email goes; no clip yet, so companies still read a described job.
    patchJob({ request: { ...jobDoc().request, consent_attestation: { granted: true, statement_version: "2026-11-23.v6", recorded_at_iso: AT } } });
    seams.received = true;
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true });
    const { sendEmail } = await import("../utils/email");
    vi.mocked(sendEmail).mockClear();
    const { deliverOutbox } = await import("../utils/captureOutbox");
    await deliverOutbox({ limit: 50 });
    expect(vi.mocked(sendEmail).mock.calls.map(call => call[0].subject)).not.toContain("A company asked for a video of your job");
    expect(outbox().find(row => row.key === toSite[0].key)?.status).toBe("cancelled");
  });

  it("the site's email still goes while no video is saved", async () => {
    patchJob(proven());
    expect((await askVideo(NORTH)).status).toBe(200);
    const { sendEmail } = await import("../utils/email");
    vi.mocked(sendEmail).mockClear();
    const { deliverOutbox } = await import("../utils/captureOutbox");
    await deliverOutbox({ limit: 50 });
    expect(vi.mocked(sendEmail).mock.calls.map(call => call[0].subject)).toContain("A company asked for a video of your job");
  });

  it("is refused before the job is listed", async () => {
    // Held for a detail in its words (a poster's proof no longer holds a listing, owner 2026-12-02).
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet. Call 512-555-0199.", confirmedAtIso: AT });
    expect((await askVideo(NORTH)).status).toBe(409);
    expect(outbox()).toEqual([]);
  });
});

describe("introductions on a described job", () => {
  it("an application, the introduction and its billable event, with no video, no price and no model pass", async () => {
    patchJob(proven());
    expect((await answer(NORTH)).status).toBe(200);
    const result = await requestIntroduction({ requestId: ID, alias: "Company A", actor: "site", statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION },
      { siteEmail: () => ({ subject: "Meet the company", body: "company details" }), now: () => new Date("2026-11-29T15:00:00.000Z") });
    expect(result).toEqual({ ok: true, introducedAtIso: "2026-11-29T15:00:00.000Z" });
    const companyId = accessRecordId(NORTH.email);
    expect(state.docs.get(`billableEvents/introduction-${ID}-${companyId}`)).toEqual({ kind: "introduction", requestId: ID, companyId,
      atIso: "2026-11-29T15:00:00.000Z", priceUsd: null, status: "recorded_no_price" });
    expect(seams.redactorCalls).toBe(0);
  });
});

describe("nothing ends or reminds a described job for lacking a video", () => {
  it("a recorded wait on the site's video does not end it, with or without a video agreed since", () => {
    const ending = sealWebsiteJobNoGrantEnding({ request_id: ID, waiting_on: "site", waiting_since_epoch: 1_794_000_000,
      ended_at_epoch: 1_794_700_000, recorded_at_iso: AT, notice: "none_emails_retired" });
    const record = describedJob({ website_job_no_grant_ending: ending });
    expect(descriptionOnlyJobComplete(record)).toBe(true);
    expect(recordedWebsiteJobNoGrantEnding(record, ID)).toBeNull();
    const withVideoAgreement = describedJob({ website_job_no_grant_ending: ending }, { consent_attestation: { granted: true,
      statement_version: "2026-11-23.v6", recorded_at_iso: AT } });
    expect(descriptionOnlyJobComplete(withVideoAgreement)).toBe(true);
    expect(recordedWebsiteJobNoGrantEnding(withVideoAgreement, ID)).toBeNull();
    // A video job's ending is unchanged.
    const videoJob = { ...withVideoAgreement, request: { ...withVideoAgreement.request, description_authority: { granted: true,
      statement_version: "2026-11-23.v6", recorded_at_iso: AT } } };
    expect(recordedWebsiteJobNoGrantEnding(videoJob, ID)).not.toBeNull();
  });

  it("the sweep keeps no clock on it, so no 'waiting for its video' reminder can go", async () => {
    const { sweepWebsiteJobNoGrant } = await import("../utils/websiteJobWindowSweep");
    expect(await sweepWebsiteJobNoGrant(ID, Date.parse(AT))).toBe("description_only");
    expect(jobDoc().website_job_no_grant_clock).toBeUndefined();
    const { currentSiteAsk } = await import("../utils/siteActionNeeded");
    // Even with a clock started before it was posted under v7, a day in.
    patchJob({ website_job_no_grant_clock: { schema_version: "website_job_no_grant_clock.v1", request_id: ID, waiting_on: "site",
      since_epoch: Math.floor(Date.parse(AT) / 1000), window_seconds: 7 * 86400, capture_id: CAPTURE } });
    expect(await currentSiteAsk(ID, jobDoc(), undefined, Date.parse(AT) + 2 * 86400_000)).toBeNull();
  });
});

describe("the job link email of a described job", () => {
  // Owner, 2026-12-02 ("post and done"): the first email is a receipt, proven poster or not: the job is posted, the site is
  // emailed when a company applies, and nothing says the job waits for this email.
  it("is a receipt: the job is posted, proven poster or not, and never that a video is required or that it waits on the link", () => {
    const proven = buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "us",
      companiesCanSee: true, described: { proven: true } });
    const unproven = buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "us",
      companiesCanSee: true, described: { proven: false } });
    for (const message of [proven, unproven]) {
      expect(message.subject).toBe("Your job is posted");
      expect(message.body.split("\n")[0]).toBe("Your job is posted. We email you when a deployment company applies. You can add a video any time. "
        + "This link opens your job without a password, so please don't forward it.");
      expect(message.body).not.toMatch(/not in front of|One step left|until you open/i);
      expect(message.body).not.toMatch(/video is required|required/i);
      expect(withoutLinkTokens(message.body)).not.toMatch(/\$|price/i);
    }
    // While no approved company can see jobs, the receipt says so (read again when it goes, `jobLinkBodyNow`).
    const noneYet = buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "us",
      companiesCanSee: false, described: { proven: false } });
    expect(noneYet.body).toContain("No approved company can see your job yet; your job page shows when one can.");
    // A sentence that holds the job is listed only once reworded, proven poster or not (stress test 2026-11-29, lane G).
    for (const proven of [true, false]) {
      const held = buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "us",
        companiesCanSee: true, described: { proven, held: true } });
      expect(held.body).toContain("Take out phone numbers, emails, links, street addresses and map coordinates. Then companies can see it.");
      // The held job is saved, not posted (this branch's held-job email, lane B): never "posted" or "one step left".
      expect(held.body).not.toMatch(/Your job is posted|put it in front of approved deployment companies/);
    }
  });
});

// Owner, 2026-11-30 (friction audits S2-2, X2-9): the code and the link were last, after about 110 words. With a code,
// the email opens with it and the link; the rest follows as before, with neither said again. The subject is unchanged.
describe("the job link email with its 6-digit code", () => {
  const URL = "https://tryblueprint.io/capture-upload/owner-token.signed";
  const FIRST = "Your code: 123 456. To accept a company, enter it on your job page, or open your job from this link:";
  const build = (posterCode: string | null, described: { proven: boolean; held?: boolean } | null = { proven: false }) =>
    buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "us", captureUrl: URL,
      companiesCanSee: true, described, posterCode });

  it("leads with the code and the link, then the rest as before, with neither said again", () => {
    const without = build(null), withCode = build("123456");
    expect(withCode.subject).toBe(without.subject);
    expect(withCode.body.startsWith(`${FIRST}\n\n${URL}\n\n`)).toBe(true);
    expect(withCode.body.split(URL)).toHaveLength(2);
    expect(withCode.body.match(/123 ?456/g)).toEqual(["123 456"]);
    expect(withCode.body).not.toMatch(/another device|enter this code|Open your job:\n/);
    // The rest, as the email without a code said it, but for its link (now above it).
    const rest = without.body.replace(`\n\nOpen your job:\n${URL}`, "");
    expect(withCode.body).toBe(`${FIRST}\n\n${URL}\n\n${rest}`);
    expect(withCode.body).toContain("Your job is posted. We email you when a deployment company applies.");
    expect(withCode.body).not.toMatch(/link below|not in front of/);
  });

  // "Email me a code" (owner, 2026-12-02): the same email again with a fresh code, under a subject that says so.
  it("is sent again by Email me a code under its own subject, with the fresh code first", () => {
    const again = buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "us",
      captureUrl: URL, companiesCanSee: true, described: { proven: true }, posterCode: "654321", eventId: "again-2026-12-02T10:00" });
    expect(again.subject).toBe("Your code for your Blueprint job");
    expect(again.body.startsWith("Your code: 654 321.")).toBe(true);
  });

  it("does the same for a job with or without a video, and leaves an email with no code as it was", () => {
    for (const described of [null, { proven: false }, { proven: false, held: true }]) {
      const body = build("123456", described).body;
      expect(body.startsWith(`${FIRST}\n\n${URL}\n\n`), JSON.stringify(described)).toBe(true);
      expect(body.split(URL), JSON.stringify(described)).toHaveLength(2);
      expect(body).not.toMatch(/link below/);
    }
    expect(build(null).body.endsWith(`\n\nOpen your job:\n${URL}`)).toBe(true);
    expect(build(null).body.split("\n")[0]).toMatch(/^Your job is posted\. We email you when a deployment company applies\./);
    // A code is never said for a site outside the approved region (its job is never listed).
    expect(buildTaskLifecycleNotification({ requestId: ID, milestone: "task_received", to: SITE.email, captureRegion: "non_us",
      captureUrl: URL, posterCode: "123456" }).body).not.toMatch(/123 ?456|Your code/);
  });
});

/* ------------------------------------------------- the name check for a described job: on by default (owner, 2026-11-29) */

const NAME_CHECK = "BLUEPRINT_DESCRIBED_JOB_NAME_CHECK";
// A business named in lower case: no deterministic pass reads it as a name, so only the model pass can take it out.
const LOWER_CASE_NAME = "harbor fresh";
const NAMED_SENTENCE = "Stack 12 kg cartons from harbor fresh onto the pallet at the end of the line.";
const COMPANY_NAMED = "acme bots";
const NORTH_ID = accessRecordId(NORTH.email);

/** The site's own page, as its owner link reads it (the walkthrough as the status route reads it: no video). */
async function siteStatus(video: { received: boolean } = { received: false }) {
  const { savedWalkthrough } = await import("../utils/siteWalkthrough");
  const uploadState = video.received ? "processing_ready" : "none";
  vi.mocked(savedWalkthrough).mockImplementation(async () => ({ received: video.received, uploadState,
    upload: { captureReceived: video.received, uploadState } }) as never);
  const response = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/status`);
  const body = await response.json() as Record<string, any>;
  vi.mocked(savedWalkthrough).mockImplementation(async () => ({ received: seams.received,
    uploadState: seams.received ? "processing_ready" : "none" }) as never);
  return { status: response.status, body };
}
/** The site's reply to North's question, through its own page's route. */
async function siteReply(text: string) {
  const row = state.docs.get(`inboundRequests/${ID}/robotTeamInterest/${NORTH_ID}`) as Record<string, any>;
  const response = await realFetch(`${base}/api/site-task-brief/${ownerToken()}/clarifications`, { method: "POST", headers: csrf,
    body: JSON.stringify({ alias: "A", questionId: row.questionId, answer: text }) });
  return { status: response.status, body: await response.json() as Record<string, any> };
}
/** The redactor, scripted: it points at the lower-case names it finds; `answering` false makes it give no answer. */
const script = vi.hoisted(() => ({ answering: true, texts: [] as Array<{ writer: string; text: string }> }));
function scriptRedactor() {
  script.answering = true;
  script.texts = [];
  useFreeTextRedactor(async ({ writer, text }) => {
    seams.redactorCalls += 1;
    script.texts.push({ writer, text });
    if (!script.answering) return null;
    return [LOWER_CASE_NAME, COMPANY_NAMED].filter(piece => text.toLowerCase().includes(piece));
  });
}
const screeningRows = () => [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/freeTextScreenings/`))
  .map(([key, value]) => ({ key: key.split("/").pop()!, ...(value as Record<string, any>) }));
/** A failed pass may be tried again at once (its back-off is a minute; the test does not wait it out). */
const forgetBackOff = () => { for (const row of screeningRows()) if (row.status === "failed")
  state.docs.set(`inboundRequests/${ID}/freeTextScreenings/${row.key}`, { ...row, key: undefined, endedAtMs: 0 }); };
/** The job summary PDF as a company downloads it, as plain text with its spacing folded. */
async function summaryPdf(record = NORTH) {
  const response = await realFetch(`${base}/api/site-worlds/jobs/${ID}/summary.pdf`, { headers: signIn(record) });
  const bytes = Buffer.from(await response.arrayBuffer());
  return { status: response.status, text: response.ok ? pdfText(bytes).replace(/\s+/g, " ") : "" };
}
/** A success rule typed under "Add details" on the start form, naming a business in lower case (the harness plants it). */
const RULE = "All cartons on the pallet by noon, checked by harbor fresh.";
const RULE_AS_READ = "All cartons on the pallet by noon, checked by [removed].";
const withRule = (successDefinition = RULE) => state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: NAMED_SENTENCE,
  confirmedAtIso: AT, successCriteria: { successDefinition, successRate: null, cycleTimeSeconds: null, unknown: false } });

describe("the name check for a described job: the switch", () => {
  it("is on by default (owner, 2026-11-29), and off only for exactly \"off\", read at each call", async () => {
    const { describedJobModelScreening } = await import("../utils/describedJob");
    delete process.env[NAME_CHECK];
    expect(describedJobModelScreening()).toBe(true);
    for (const value of ["", "false", "OFF", "0", "no", " off", "on"]) {
      vi.stubEnv(NAME_CHECK, value);
      expect(describedJobModelScreening(), value).toBe(true);
    }
    vi.stubEnv(NAME_CHECK, "off");
    expect(describedJobModelScreening()).toBe(false);
  });

  it("off: no model pass across the listing, both pages, a reply, a company's answer and the site's activity view", async () => {
    patchJob(proven());
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: NAMED_SENTENCE, confirmedAtIso: AT });
    expect((await list()).body.items).toHaveLength(1);
    // The known gap the switch exists for: off, a lower-case name reaches the company.
    expect((await page()).body.item.sentence).toBe(NAMED_SENTENCE);
    expect((await answer(NORTH, { state: "needs_something", inputs: `Which pallet size? Ask ${COMPANY_NAMED} dispatch.` })).status).toBe(200);
    const replied = await siteReply("Pallets are 120 cm, from harbor fresh.");
    expect(replied.status).toBe(200);
    expect((await page()).body.item.clarification.answer).toContain("120 cm");
    const { loadSiteCompanyActivity } = await import("../utils/jobCompanies");
    expect((await loadSiteCompanyActivity(ID)).entries.length).toBeGreaterThan(0);
    const site = await siteStatus();
    expect(site.status).toBe(200);
    expect(site.body.companyStatus.companiesRead.sentence.text).toContain("Stack 12 kg cartons");
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(seams.redactorCalls).toBe(0);
    expect(screeningRows()).toEqual([]);
  });

  it("off: a success rule reads the deterministic screening the sentence gets, on the page, in the PDF and on the site's page", async () => {
    patchJob(proven());
    const rule = "Every carton square on the pallet, as Wilhelmina and Dana Whitfield check it.";
    withRule(rule);
    const { knownSiteIdentity } = await import("../utils/siteIdentity");
    const { describedJobWordsForCompany } = await import("../utils/describedJob");
    const expected = describedJobWordsForCompany(rule, await knownSiteIdentity(jobDoc()));
    expect(expected).toContain("Every carton square on the pallet");
    expect(expected).not.toMatch(/Wilhelmina|Whitfield/);
    const opened = await page();
    expect(opened.body.item.successRule).toBe(expected);
    expect(opened.raw).not.toMatch(/Wilhelmina|Whitfield/);
    expect((await summaryPdf()).text).toContain(`${JOB_PAGE_HEADINGS.done} ${expected}`);
    expect((await siteStatus()).body.companyStatus.companiesRead.successRule).toEqual({ text: expected });
    // A job with no rule: no section on either page.
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: NAMED_SENTENCE, confirmedAtIso: AT });
    expect((await page()).body.item).not.toHaveProperty("successRule");
    expect((await summaryPdf()).text).not.toContain(JOB_PAGE_HEADINGS.done);
    expect((await siteStatus()).body.companyStatus.companiesRead).not.toHaveProperty("successRule");
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(seams.redactorCalls).toBe(0);
    expect(screeningRows()).toEqual([]);
  });
});

describe("the name check for a described job, switched on", () => {
  beforeEach(() => {
    delete process.env[NAME_CHECK]; // the default: on
    scriptRedactor();
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: NAMED_SENTENCE, confirmedAtIso: AT });
  });

  it("a company reads the sentence only once the pass succeeds, with the name it pointed at removed; the site's page too", async () => {
    patchJob(proven());
    script.answering = false;
    const site = await siteStatus();
    expect(site.body.companyStatus.companiesRead).toEqual({ sentence: { pending: true } });
    const before = await page();
    expect(before.body.item.sentence).toBe("");
    expect(before.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    expect((await list()).body.items[0].sentence).toBe("");
    expect(seams.redactorCalls).toBeGreaterThan(0);
    script.answering = true;
    forgetBackOff();
    const after = await page();
    expect(after.body.item.sentence).toBe("Stack 12 kg cartons from [removed] onto the pallet at the end of the line.");
    expect(after.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    expect((await list()).body.items[0].sentence).toBe(after.body.item.sentence);
    expect((await siteStatus()).body.companyStatus.companiesRead).toEqual({ sentence: { text: after.body.item.sentence } });
    // The site's sentence was read as the site's words, by the one lane, and held against the job's cap.
    expect(script.texts.every(item => item.writer === "site")).toBe(true);
    const lanes = [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/modelLaneReservations/`))
      .map(([, value]) => value as Record<string, any>);
    expect(lanes.length).toBeGreaterThan(0);
    expect(lanes.every(row => row.lane === "free_text_redaction")).toBe(true);
  });

  // Owner, 2026-11-30: a description up to 5,000 characters. The name check reads all of it, never a cut-down part: a name
  // in its last paragraph is pointed at and taken out, and a company reads every other character.
  it("reads a 5,000-character description whole: a name in its last paragraph is taken out, the rest reaches the company", async () => {
    patchJob(proven());
    const text = longDescription(5000, `\n\nThe cartons go out to ${LOWER_CASE_NAME} on the evening truck.`);
    expect(text).toHaveLength(5000);
    expect(text.lastIndexOf(LOWER_CASE_NAME)).toBeGreaterThan(4900);
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: text, confirmedAtIso: AT });
    // The pass reads every word, in its order (the deterministic pass reads a blank line between paragraphs as one space).
    const asRead = text.replace(/\n\n/g, " ");
    const opened = await page();
    // The company reads the site's paragraphs (the describe box's probes, 2026-11-30); the pass read them as one space.
    expect(opened.body.item.sentence).toBe(text.replace(LOWER_CASE_NAME, "[removed]"));
    expect(opened.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    expect(script.texts.some(item => item.writer === "site" && item.text === asRead)).toBe(true);
    expect((await siteStatus()).body.companyStatus.companiesRead.sentence).toEqual({ text: opened.body.item.sentence });
  });

  it("a site's reply and a company's words are screened the same way; no lesson run starts", async () => {
    patchJob(proven());
    await page();
    expect((await answer(NORTH, { state: "needs_something", inputs: `Which pallet size? Ask ${COMPANY_NAMED} dispatch.` })).status).toBe(200);
    const { loadSiteCompanyActivity } = await import("../utils/jobCompanies");
    const entry = (await loadSiteCompanyActivity(ID)).entries.find(row => row.kind === "answered") as Record<string, any>;
    expect(entry.question.text).toContain("[removed]");
    expect(JSON.stringify(entry).toLowerCase()).not.toContain(COMPANY_NAMED);
    expect(script.texts.some(item => item.writer === "company" && item.text.includes(COMPANY_NAMED))).toBe(true);
    const replied = await siteReply("Pallets are 120 cm, from harbor fresh.");
    expect(replied.body).toMatchObject({ ok: true, answer: "Pallets are 120 cm, from [removed]." });
    const shown = (await page()).body.item.clarification;
    expect(shown.answer).toBe("Pallets are 120 cm, from [removed].");
    expect(state.docs.has(`inboundRequests/${ID}/jobBriefLessonRuns/${NORTH_ID}`)).toBe(false);
    expect([...state.docs.keys()].some(key => key.includes("job_brief_lesson") || key.includes("jobBriefLessonRuns"))).toBe(false);
  });

  // Stress test lane F (F-7, 2026-11-29): the site's page said companies read its success rule while a described job's
  // company page showed none. The owner approved showing it (C-2, F-8): the site is still told exactly what companies
  // read, now that they read it.
  it("a success rule the site typed reaches an approved company only as the name check leaves it, on the page and in the PDF", async () => {
    patchJob(proven());
    withRule();
    const opened = await page();
    expect(opened.body.item.successRule).toBe(RULE_AS_READ);
    expect(opened.body.item).not.toHaveProperty("successRulePending");
    expect(opened.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    const pdf = await summaryPdf();
    expect(pdf.status).toBe(200);
    expect(pdf.text).toContain(`${JOB_PAGE_HEADINGS.done} ${RULE_AS_READ}`);
    expect(pdf.text.toLowerCase()).not.toContain(LOWER_CASE_NAME);
    // The site's "What companies read" is what the company's page shows, word for word.
    const read = (await siteStatus()).body.companyStatus.companiesRead;
    expect(read.sentence).toEqual({ text: opened.body.item.sentence });
    expect(read.successRule).toEqual({ text: opened.body.item.successRule });
    // Read as the site's words, by the one lane, once for its exact text: the PDF and the site's page start no pass.
    expect(script.texts.filter(item => item.text.includes("All cartons on the pallet by noon"))).toEqual([{ writer: "site", text: RULE }]);
  });

  it("before the name check has read the success rule, a company reads none of it, and the site is told so", async () => {
    patchJob(proven());
    withRule();
    script.answering = false;
    const before = await page();
    expect(before.body.item).not.toHaveProperty("successRule");
    expect(before.body.item.successRulePending).toBe(true);
    expect(before.raw).not.toContain("All cartons on the pallet by noon");
    const pdf = await summaryPdf();
    expect(pdf.text).toContain(`${JOB_PAGE_HEADINGS.done} ${SUCCESS_RULE_CANT_BE_SHOWN}`);
    expect(pdf.text).not.toContain("All cartons on the pallet by noon");
    expect((await siteStatus()).body.companyStatus.companiesRead.successRule).toEqual({ pending: true });
    script.answering = true;
    forgetBackOff();
    const after = await page();
    expect(after.body.item.successRule).toBe(RULE_AS_READ);
    expect(after.body.item).not.toHaveProperty("successRulePending");
  });

  // F-10 (owner, 2026-11-29): after three failed passes on the same text, the site's page says the words could not be
  // checked yet and that rewording may help, for the success rule as for the sentence; companies still read none of it.
  it("after three failed passes on the success rule, the site is told rewording may help; companies read none of it", async () => {
    patchJob(proven());
    withRule();
    script.answering = false;
    const told: unknown[] = [];
    for (let round = 0; round < 3; round += 1) {
      forgetBackOff();
      told.push((await siteStatus()).body.companyStatus.companiesRead);
    }
    expect(told).toEqual([{ sentence: { pending: true }, successRule: { pending: true } },
      { sentence: { pending: true }, successRule: { pending: true } },
      { sentence: { pending: true, checkFailed: true }, successRule: { pending: true, checkFailed: true } }]);
    const opened = await page();
    expect(opened.body.item).not.toHaveProperty("successRule");
    expect(opened.body.item.successRulePending).toBe(true);
    expect(opened.raw).not.toContain("All cartons on the pallet by noon");
    // A later pass that succeeds: the rule as companies read it, and the line is gone.
    script.answering = true;
    forgetBackOff();
    expect((await siteStatus()).body.companyStatus.companiesRead.successRule).toEqual({ text: RULE_AS_READ });
  });

  it("a job with no success rule shows no success rule section anywhere, and spends nothing on one", async () => {
    patchJob(proven());
    for (const criteria of [undefined, { successDefinition: null, successRate: null, cycleTimeSeconds: null, unknown: true },
      { successDefinition: "Every carton square on the pallet.", successRate: null, cycleTimeSeconds: null, unknown: true },
      { successDefinition: "   ", successRate: null, cycleTimeSeconds: null, unknown: false }]) {
      state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: NAMED_SENTENCE, confirmedAtIso: AT,
        ...(criteria ? { successCriteria: criteria } : {}) });
      const opened = await page();
      expect(opened.body.item, JSON.stringify(criteria)).not.toHaveProperty("successRule");
      expect(opened.body.item, JSON.stringify(criteria)).not.toHaveProperty("successRulePending");
      expect((await summaryPdf()).text, JSON.stringify(criteria)).not.toContain(JOB_PAGE_HEADINGS.done);
      expect((await siteStatus()).body.companyStatus.companiesRead, JSON.stringify(criteria)).not.toHaveProperty("successRule");
    }
    expect(script.texts.map(item => item.text)).toEqual([NAMED_SENTENCE]);
  });

  it("the success rule is one more pass on the job's one cap: counted, held, and read once", async () => {
    patchJob(proven());
    withRule();
    await page(); await summaryPdf(); await siteStatus(); await page();
    const budget = (name: string) => (state.docs.get(`inboundRequests/${ID}/freeTextScreenings/${name}`) as Record<string, any>)?.passes;
    // The sentence's pass and the rule's: two in all, each counted against the site's budget and the job's total.
    expect(budget("budget")).toBe(2);
    expect(budget("budget-site")).toBe(2);
    expect(screeningRows().filter(row => row.status === "done")).toHaveLength(2);
    const lanes = [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${ID}/modelLaneReservations/`))
      .map(([, value]) => value as Record<string, any>);
    expect(lanes).toHaveLength(2);
    expect(lanes.every(row => row.lane === "free_text_redaction")).toBe(true);
    expect(seams.redactorCalls).toBe(2);
  });

  it("at the job's spending cap the success rule is not shown either, and the limit is said", async () => {
    patchJob({ ...proven(), website_preparation_reservations: { a: { admission: { maximum_cost_usd: 40 } } } });
    withRule();
    const opened = await page();
    expect(opened.body.item).not.toHaveProperty("successRule");
    expect(opened.body.item.successRulePending).toBe(true);
    expect(opened.raw).not.toContain("All cartons on the pallet by noon");
    expect((await siteStatus()).body.companyStatus.companiesRead).toEqual({ sentence: { limit: true }, successRule: { limit: true } });
    expect(seams.redactorCalls).toBe(0);
  });

  it("the deployment sheet after an introduction says what counts as done exactly as the company's page does", async () => {
    patchJob(proven());
    withRule();
    expect((await answer(NORTH)).status).toBe(200);
    // A request the site made and the company confirmed, as the offer presses store it (`pilotOffers.ts`).
    state.docs.set(`inboundRequests/${ID}/pilotRequests/${NORTH_ID}`, { state: "confirmed", requestedAtIso: AT, offerSnapshot: {
      kinds: ["palletizing", "pick_and_place"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
      terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "per_task" } } });
    const made = await requestIntroduction({ requestId: ID, alias: "Company A", actor: "site", statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION },
      { siteEmail: () => ({ subject: "Meet the company", body: "company details" }), now: () => new Date("2026-11-29T15:00:00.000Z") });
    expect(made.ok).toBe(true);
    const sent = outbox().find(row => row.kind === "introduction_made_company")!;
    const { key, ...row } = sent;
    state.docs.set(`captureOutbox/${key}`, { ...row, status: "sent", sentAtIso: "2026-11-29T15:01:00.000Z" });
    const opened = await page();
    expect(opened.body.item.successRule).toBe(RULE_AS_READ);
    expect(opened.body.item.pilotSheet).toMatchObject({ done: RULE_AS_READ });
    expect(opened.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
  });

  it("a withdrawn job's success rule is read by nobody, and starts no pass", async () => {
    patchJob({ ...proven(), capture_withdrawal: { requested_at_iso: AT } });
    withRule();
    expect((await page()).status).toBe(404);
    expect((await summaryPdf()).status).toBe(404);
    expect((await siteStatus()).body.companyStatus?.companiesRead).toBeUndefined();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(seams.redactorCalls).toBe(0);
  });

  it("a reply not yet screened is said so on the company's page, never shown", async () => {
    patchJob(proven());
    await page();
    await answer(NORTH, { state: "needs_something", inputs: "Which pallet size do you use?" });
    script.answering = false;
    const replied = await siteReply("Pallets are 120 cm, from harbor fresh.");
    expect(replied.body).toMatchObject({ ok: true, answer: null, pending: true });
    const opened = await page();
    expect(opened.body.item.clarification).toMatchObject({ answer: null });
    expect(opened.raw.toLowerCase()).not.toContain(LOWER_CASE_NAME);
  });

  // A poster's proof no longer holds a listing (owner, 2026-12-02): a held sentence is what keeps a described job unseen.
  it("a job no company can see starts no pass: its sentence held", async () => {
    withRule();
    // A company's answer stored while the job was listed, then the sentence held for rewording.
    patchJob({ ...proven(), company_aliases: { [NORTH_ID]: "A" } });
    state.docs.set(`inboundRequests/${ID}/robotTeamInterest/${NORTH_ID}`, { state: "needs_something", recordedBy: "company",
      inputs: `Ask ${COMPANY_NAMED} dispatch about pallets.`, statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, updatedAtIso: AT,
      email: NORTH.email, company: NORTH.company });
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons. Call 512-555-0199.", confirmedAtIso: AT,
      successCriteria: { successDefinition: RULE, successRate: null, cycleTimeSeconds: null, unknown: false } });
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: false, reason: "described_words_held" });
    expect((await page()).status).toBe(404);
    const { loadSiteCompanyActivity } = await import("../utils/jobCompanies");
    const entry = (await loadSiteCompanyActivity(ID)).entries.find(row => row.kind === "answered") as Record<string, any>;
    expect(entry).toMatchObject({ wordsPending: true });
    expect(JSON.stringify(entry).toLowerCase()).not.toContain(COMPANY_NAMED);
    expect((await siteStatus()).body.companyStatus?.companiesRead).toBeUndefined();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(seams.redactorCalls).toBe(0);
  });

  it("the job's pass limit holds as for a video job: nothing shown, the limit said, no pass started", async () => {
    patchJob(proven());
    const { SCREENING_PASSES_PER_JOB } = await import("../utils/freeTextScreening");
    state.docs.set(`inboundRequests/${ID}/freeTextScreenings/budget`, { passes: SCREENING_PASSES_PER_JOB });
    expect((await page()).body.item.sentence).toBe("");
    expect((await siteStatus()).body.companyStatus.companiesRead).toEqual({ sentence: { limit: true } });
    expect(screeningRows().find(row => row.status === "limit")).toMatchObject({ limit: "job_passes" });
    expect(seams.redactorCalls).toBe(0);
  });

  it("the job's one spending cap holds as for a video job", async () => {
    patchJob({ ...proven(), website_preparation_reservations: { a: { admission: { maximum_cost_usd: 40 } } } });
    expect((await page()).body.item.sentence).toBe("");
    expect((await siteStatus()).body.companyStatus.companiesRead).toEqual({ sentence: { limit: true } });
    expect(screeningRows().find(row => row.status === "limit")).toMatchObject({ limit: "job_spending_cap" });
    expect(seams.redactorCalls).toBe(0);
  });
});
