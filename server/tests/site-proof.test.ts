// @vitest-environment node
/**
 * The site's press needs the browser that opened the emailed link (owner, 2026-11-30; finding I-2), OFFLINE: the real
 * site routes (the status read, Accept, "Ask to meet", "Accept this offer") and the real company routes (the
 * answer, the offer, Send my offer), against the fake Firestore; no email is delivered.
 *
 * The case it closes: a stranger posts a job typing a real site's address; the real site opens an emailed link to the job,
 * which proves the poster on the job; the stranger then presses with the link its own browser got at posting, and the
 * company is emailed the real site's address and the place. Now:
 * - the status read of an owner link minted `via: "email"` sets a cookie for that job and its current contact email
 *   (HttpOnly, SameSite=Lax, Path /api/site-task-brief), and only that read: never a link handed to the browser or a
 *   film link;
 * - Accept, "Ask to meet" and "Accept this offer" refuse a browser without it, with nothing recorded (no
 *   introduction, no request, no billable event, no outbox row), in one sentence;
 * - the same press from the browser that holds it works, from the original link;
 * - a cookie for another job, or from before the job's contact email changed, does not hold;
 * - a job proven by its signed-in account, and an internal test job, press as before with no cookie.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION, SITE_PROOF_REQUIRED, SITE_PROOF_REQUIRED_CODE } from "../../client/src/lib/siteIntroductions";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { PROOF_CODE_TOO_MANY, PROOF_CODE_WRONG } from "../../client/src/lib/jobLinkEmail";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
const logged = vi.hoisted(() => ({ lines: [] as unknown[] }));
vi.mock("../logger", () => {
  const keep = (...args: unknown[]) => { logged.lines.push(args); };
  return { logger: { info: vi.fn(keep), warn: vi.fn(keep), error: vi.fn(keep), debug: vi.fn(keep) } };
});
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
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true,
      allowed: companyMaySeeJobs(record), staff: false }, viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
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
  savedWalkthrough: vi.fn(async () => ({ upload: { captureReceived: true, uploadState: "processing_ready" }, received: true,
    uploadState: "processing_ready" })) }));

const { default: briefRouter } = await import("../routes/site-task-brief");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");

const ID = "req-proof";
const OTHER = "req-proof-other";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { email: "owner@site-proof.example", address: "77 QUOKKA Lane, Austin" };

function company(tag: string) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null };
}
const NORTH = company("North");
const SOUTH = company("South");
const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_STATEMENT_VERSION,
};

let server: Server;
let base = "";
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
const CSRF_COOKIE = "csrf_token=proof-test";
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { "content-type": "application/json", cookie: CSRF_COOKIE,
    "x-csrf-token": "proof-test", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw || "null") as Record<string, any>, setCookies: response.headers.getSetCookie() };
}
/** An owner link as the start form hands it to the poster's browser: no `via`. */
const browserToken = (requestId = ID, scope: "owner" | "film" = "owner") =>
  createCaptureUploadToken({ requestId, captureId: `walkthrough-${requestId}`, sceneId: `site-${requestId}`, scope });
/** An owner link as a job email carries it: `via: "email"`. */
const emailedToken = (requestId = ID) =>
  createCaptureUploadToken({ requestId, captureId: `walkthrough-${requestId}`, sceneId: `site-${requestId}`, scope: "owner", via: "email" });
/** The status read the job page makes, with the cookies the browser sends; its Set-Cookie lines. */
async function statusRead(token: string, cookie = "") {
  const read = await call("GET", `/api/site-task-brief/${token}/status`, undefined, cookie ? { cookie } : {});
  expect(read.status, read.raw).toBe(200);
  // The proof is recorded on the job after the answer (not awaited): let it settle before the next read.
  await new Promise(resolve => setTimeout(resolve, 20));
  return read;
}
/** The site's proof cookie from a real status read of the emailed link, as `name=value`. */
async function cookieFromEmailedLink(requestId = ID): Promise<string> {
  const read = await statusRead(emailedToken(requestId));
  const line = read.setCookies.find(cookie => cookie.startsWith("bp_site_"));
  expect(line, JSON.stringify(read.setCookies)).toBeTruthy();
  return line!.split(";")[0];
}
const withProof = (proof: string) => ({ cookie: `${CSRF_COOKIE}; ${proof}` });

const docsUnder = (prefix: string) => [...state.docs.entries()].filter(([key]) => key.startsWith(prefix))
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));
const jobDoc = (requestId = ID) => state.docs.get(`inboundRequests/${requestId}`) as Record<string, any>;
/** Everything a press records: introductions, requests, billable events and outbox rows for the job. */
const recorded = () => ({
  introductions: docsUnder(`inboundRequests/${ID}/introductions/`).length,
  requests: docsUnder(`inboundRequests/${ID}/pilotRequests/`).filter(row => row.origin !== "company").length,
  billable: docsUnder("billableEvents/").length,
  introductionEmails: docsUnder("captureOutbox/").filter(row => String(row.kind).startsWith("introduction_made")).length,
  requestEmails: docsUnder("captureOutbox/").filter(row => row.kind === "pilot_requested_company").length,
});
const NOTHING = { introductions: 0, requests: 0, billable: 0, introductionEmails: 0, requestEmails: 0 };

function job(requestId: string, extra: Record<string, unknown> = {}) {
  return {
    requestId,
    contact: { email: `encrypted:${SITE.email}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteLocation: `encrypted:${SITE.address}`,
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      consent_attestation: { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" } },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(requestId),
    job_facts: { weight: "5_15kg", hours: "two_shifts", updatedAtIso: "2026-11-28T00:00:00.000Z" },
    ...extra,
  };
}

async function northApplies(requestId = ID) {
  const answered = await call("POST", `/api/site-worlds/tasks/${requestId}/interest`, { state: "interested", inputs: "We do this daily.",
    statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(NORTH));
  expect(answered.status, answered.raw).toBe(200);
}
/** Accept beside North's application, as the job page sends it, from the browser link. */
async function accept(headers: Record<string, string> = {}, token = browserToken()) {
  const read = await statusRead(token, headers.cookie);
  const entry = read.body.companyStatus.companies.entries.find((row: Record<string, unknown>) => row.kind === "answered");
  return call("POST", `/api/site-task-brief/${token}/introductions`, { alias: entry.alias,
    statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, answerAtIso: entry.atIso }, headers);
}
async function southOffer(send = false) {
  expect((await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(SOUTH))).status).toBe(200);
  if (send) expect((await call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`,
    { decision: "offer", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION }, signIn(SOUTH))).status).toBe(200);
}
/** "Ask to meet" (or "Accept this offer" on a sent offer), as the card sends it, from the browser link. */
async function requestOffer(headers: Record<string, string> = {}) {
  const read = await statusRead(browserToken(), headers.cookie);
  const offer = read.body.companyStatus.pilotOffers.offers.find((row: Record<string, any>) => row.company.name === SOUTH.company);
  expect(offer).toBeTruthy();
  return call("POST", `/api/site-task-brief/${browserToken()}/pilot-requests`, { offerRef: offer.offerRef,
    statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: offer.revision }, headers);
}
function expectRefused(result: Awaited<ReturnType<typeof call>>) {
  expect(result.status, result.raw).toBe(403);
  expect(result.body).toEqual({ ok: false, code: SITE_PROOF_REQUIRED_CODE, error: SITE_PROOF_REQUIRED });
  expect(SITE_PROOF_REQUIRED).toBe("Open the link we emailed to you to meet this company.");
}

beforeEach(async () => {
  state.docs.clear();
  seams.tokens.clear();
  logged.lines = [];
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  for (const requestId of [ID, OTHER]) {
    state.docs.set(`captureUploadSessions/walkthrough-${requestId}`, { company_clip: sharedCompanyClip(`walkthrough-${requestId}`) });
    state.docs.set(`siteTaskBriefs/${requestId}`, { requestId, summary: "Stack cartons onto the pallet", confirmedAtIso: null });
    state.docs.set(`inboundRequests/${requestId}`, job(requestId));
  }
  for (const record of [NORTH, SOUTH]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
  app.use("/api/site-worlds", worldsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

describe("the status read marks the browser that opened the emailed link", () => {
  it("sets the cookie for an owner link with via email only: HttpOnly, SameSite=Lax, the API path, a year; never the address", async () => {
    const read = await statusRead(emailedToken());
    const lines = read.setCookies.filter(cookie => cookie.startsWith("bp_site_"));
    expect(lines).toHaveLength(1);
    const [line] = lines;
    const [pair, ...attributes] = line.split(";").map(part => part.trim());
    const [name, value] = pair.split("=");
    // The job id is not in the name, the address is not anywhere.
    expect(name).toMatch(/^bp_site_[a-f0-9]{24}$/);
    expect(value).toMatch(/^[a-f0-9]{32}$/);
    expect(line).not.toContain(ID);
    expect(line.toLowerCase()).not.toContain(SITE.email);
    expect(line).not.toContain(encodeURIComponent(SITE.email));
    expect(attributes).toEqual(expect.arrayContaining(["Path=/api/site-task-brief", "HttpOnly", "SameSite=Lax", `Max-Age=${365 * 24 * 60 * 60}`]));
    // Not Secure outside production, as the CSRF cookie.
    expect(attributes).not.toContain("Secure");
    // The proof is recorded on the job as before.
    expect(jobDoc().poster_email_proof).toMatchObject({ key: expect.stringMatching(/^e1-[a-f0-9]{64}$/) });
    // Nothing of the cookie is logged.
    expect(JSON.stringify(logged.lines)).not.toContain(value);
  });

  // Lead's review of B-1 (2026-11-30): the same read marks the address for this browser, so only the address's owner's
  // browser passes the limits kept for one address at posting. Path /api/inbound-request only; never the address.
  it("also sets the address mark, on the posting route's path only, and none for a link handed to the browser", async () => {
    const read = await statusRead(emailedToken());
    const lines = read.setCookies.filter(cookie => cookie.startsWith("bp_addr_"));
    expect(lines).toHaveLength(1);
    const [pair, ...attributes] = lines[0].split(";").map(part => part.trim());
    expect(pair).toMatch(/^bp_addr_[a-f0-9]{24}=[a-f0-9]{32}$/);
    expect(lines[0].toLowerCase()).not.toContain(SITE.email);
    expect(attributes).toEqual(expect.arrayContaining(["Path=/api/inbound-request", "HttpOnly", "SameSite=Lax"]));
    expect((await statusRead(browserToken())).setCookies.filter(cookie => cookie.startsWith("bp_addr_"))).toEqual([]);
  });

  it("is Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "proof-test-secret");
    vi.stubEnv("BLUEPRINT_POSTER_KEY_SECRET", "proof-test-poster-secret");
    const read = await call("GET", `/api/site-task-brief/${emailedToken()}/status`);
    const line = read.setCookies.find(cookie => cookie.startsWith("bp_site_"));
    expect(line, read.raw).toBeTruthy();
    expect(line!.split(";").map(part => part.trim())).toContain("Secure");
  });

  it("sets nothing for a link handed to the browser, a film link, an internal test job or a withdrawn job", async () => {
    expect((await statusRead(browserToken())).setCookies.filter(cookie => cookie.startsWith("bp_site_"))).toEqual([]);
    const film = await call("GET", `/api/site-task-brief/${browserToken(ID, "film")}/status`);
    expect(film.setCookies.filter(cookie => cookie.startsWith("bp_site_"))).toEqual([]);
    // A film link minted with via email (none is today) still marks nothing: only the owner scope does.
    const filmEmailed = createCaptureUploadToken({ requestId: ID, captureId: `walkthrough-${ID}`, sceneId: `site-${ID}`, scope: "film", via: "email" });
    expect((await call("GET", `/api/site-task-brief/${filmEmailed}/status`)).setCookies.filter(cookie => cookie.startsWith("bp_site_"))).toEqual([]);
    expect(jobDoc().poster_email_proof).toBeUndefined();
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), internal_test: { label: "test", footage_id: "f", created_by: "pipeline", created_at_iso: "2026-11-28T00:00:00.000Z" } });
    expect((await call("GET", `/api/site-task-brief/${emailedToken()}/status`)).setCookies.filter(cookie => cookie.startsWith("bp_site_"))).toEqual([]);
    state.docs.set(`inboundRequests/${ID}`, job(ID, { capture_withdrawal: { atIso: "2026-11-28T00:00:00.000Z" },
      request: { ...job(ID).request, consent_attestation: { ...job(ID).request.consent_attestation, revoked_at_iso: "2026-11-28T00:00:00.000Z" } } }));
    expect((await call("GET", `/api/site-task-brief/${emailedToken()}/status`)).setCookies.filter(cookie => cookie.startsWith("bp_site_"))).toEqual([]);
  });
});

describe("Accept", () => {
  beforeEach(async () => { await northApplies(); });

  it("from the stranger's browser link, without the cookie, is refused and records nothing, even once the real site proved the job", async () => {
    // The real site opens an emailed link in its own browser: the poster is proven on the job.
    await cookieFromEmailedLink();
    expect(jobDoc().poster_email_proof).toBeTruthy();
    expectRefused(await accept());
    expect(recorded()).toEqual(NOTHING);
    // Nothing was queued for anyone, and the job's own record is unchanged by the press.
    expect(docsUnder("captureOutbox/").filter(row => String(row.kind).startsWith("introduction"))).toEqual([]);
  });

  it("from the same browser link, with the cookie the emailed link's status read set, is made once", async () => {
    const proof = await cookieFromEmailedLink();
    const result = await accept(withProof(proof));
    expect(result.body, result.raw).toMatchObject({ ok: true, introducedAtIso: expect.any(String) });
    expect(recorded()).toMatchObject({ introductions: 1, billable: 1, introductionEmails: 2 });
  });

  it("refuses a cookie for another job, the other job's value under this job's name, and one from before the email changed", async () => {
    const other = await cookieFromEmailedLink(OTHER);
    expectRefused(await accept(withProof(other)));
    const [, otherValue] = other.split("=");
    const own = await cookieFromEmailedLink();
    const [ownName] = own.split("=");
    expectRefused(await accept(withProof(`${ownName}=${otherValue}`)));
    expect(recorded()).toEqual(NOTHING);
    // The job's contact email changes: the proof made for the old address does not hold.
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), contact: { email: "encrypted:new-owner@site-proof.example" } });
    expectRefused(await accept(withProof(own)));
    expect(recorded()).toEqual(NOTHING);
    // The new address's own emailed link proves the browser again.
    const renewed = await cookieFromEmailedLink();
    expect(renewed).not.toBe(own);
    expect((await accept(withProof(renewed))).status).toBe(200);
  });

  it("refuses a value of the wrong length or shape without failing", async () => {
    const [ownName] = (await cookieFromEmailedLink()).split("=");
    for (const value of ["", "x", "0".repeat(32), "0".repeat(64), "%zz"]) expectRefused(await accept(withProof(`${ownName}=${value}`)));
    expect(recorded()).toEqual(NOTHING);
  });

  it("presses as before, with no cookie, on a job proven by its signed-in account (verified at posting, or claimed)", async () => {
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "uid-site", poster_account_verified: true });
    expect((await accept()).status).toBe(200);
    expect(recorded()).toMatchObject({ introductions: 1, billable: 1 });
  });

  it("presses as before, with no cookie, on a claimed job", async () => {
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "uid-site", claimed_at_iso: "2026-11-28T00:00:00.000Z" });
    expect((await accept()).status).toBe(200);
  });

  it("still needs the cookie on a job saved to an account that never verified its email", async () => {
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "uid-site" });
    expectRefused(await accept());
    expect(recorded()).toEqual(NOTHING);
  });

  it("keeps today's answers for a film link and a job with no record", async () => {
    expect((await call("POST", `/api/site-task-brief/${browserToken(ID, "film")}/introductions`, { alias: "A",
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION })).body.code).toBe("introduction_owner_required");
    const none = await call("POST", `/api/site-task-brief/${browserToken("req-proof-none")}/introductions`, { alias: "A",
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION });
    expect(none.status, none.raw).toBe(409);
    expect(none.body).toMatchObject({ code: "introduction_refused", reason: "not_listed" });
  });
});

describe("Ask to meet and Accept this offer", () => {
  it("refuses the request from a browser without the cookie, writing no request and no email; with it, the request is made", async () => {
    await southOffer();
    const proof = await cookieFromEmailedLink();
    expectRefused(await requestOffer());
    expect(recorded()).toEqual(NOTHING);
    const made = await requestOffer(withProof(proof));
    expect(made.status, made.raw).toBe(200);
    expect(recorded()).toMatchObject({ requests: 1, requestEmails: 1, introductions: 0 });
  });

  it("refuses Accept this offer on a sent offer without the cookie, making no introduction; with it, one introduction", async () => {
    await southOffer(true);
    const proof = await cookieFromEmailedLink();
    expectRefused(await requestOffer());
    expect(recorded()).toEqual(NOTHING);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`).map(row => row.state)).toEqual(["offered"]);
    const accepted = await requestOffer(withProof(proof));
    expect(accepted.body, accepted.raw).toMatchObject({ ok: true, introduced: true });
    expect(recorded()).toMatchObject({ introductions: 1, billable: 1 });
  });

  it("refuses a cookie for another job, and presses as before on a job proven by its account", async () => {
    await southOffer();
    expectRefused(await requestOffer(withProof(await cookieFromEmailedLink(OTHER))));
    expect(recorded()).toEqual(NOTHING);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "uid-site", poster_account_verified: true });
    expect((await requestOffer()).status).toBe(200);
  });
});

/* ---------------------------------------------- the 6-digit code from the email (stress test S-2, owner-approved 2026-11-30) */

const typeCode = (code: string, headers: Record<string, string> = {}, token = browserToken()) =>
  call("POST", `/api/site-task-brief/${token}/email-code`, { code }, headers);
/** A code as the job's link email carries it: made now, its hash stored on the job. */
async function emailedCode(email = SITE.email): Promise<string> {
  const { issuePosterEmailCode } = await import("../utils/posterEmailCode");
  const code = await issuePosterEmailCode(ID, email);
  expect(code).toMatch(/^\d{6}$/);
  return code!;
}
const cookiesOf = (result: { setCookies: string[] }) => result.setCookies.filter(line => line.startsWith("bp_site_") || line.startsWith("bp_addr_"))
  .map(line => line.split(";")[0]).join("; ");

describe("the 6-digit code from the email", () => {
  beforeEach(async () => { await northApplies(); });

  it("is offered on the page the job was posted from while this browser holds no proof, never on an emailed link", async () => {
    expect((await statusRead(browserToken())).body.proofCodeEntry).toBe(true);
    const emailed = await statusRead(emailedToken());
    expect(emailed.body).not.toHaveProperty("proofCodeEntry");
    // The browser that holds the mark is not offered it; a job proven by its account needs none.
    expect((await statusRead(browserToken(), `${CSRF_COOKIE}; ${await cookieFromEmailedLink()}`)).body).not.toHaveProperty("proofCodeEntry");
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), account_owner_uid: "uid-site", poster_account_verified: true });
    expect((await statusRead(browserToken())).body).not.toHaveProperty("proofCodeEntry");
  });

  it("proves the poster as the emailed link does: the posting tab, refused before, then presses Accept once", async () => {
    const code = await emailedCode();
    // The job holds only a keyed hash of it.
    expect(JSON.stringify(jobDoc())).not.toContain(code);
    expect(jobDoc().poster_email_codes).toEqual([{ h: expect.stringMatching(/^[a-f0-9]{64}$/), exp_ms: expect.any(Number) }]);
    expectRefused(await accept());
    const typed = await typeCode(` ${code.slice(0, 3)} ${code.slice(3)} `);
    expect(typed.status, typed.raw).toBe(200);
    expect(typed.body).toEqual({ ok: true });
    // The same marks the emailed link's status read sets, and the same proof on the job.
    const viaLink = (await statusRead(emailedToken())).setCookies.filter(line => line.startsWith("bp_site_") || line.startsWith("bp_addr_"))
      .map(line => line.split(";")[0]).join("; ");
    expect(cookiesOf(typed)).toBe(viaLink);
    expect(typed.setCookies.find(line => line.startsWith("bp_site_"))).toMatch(/Path=\/api\/site-task-brief; .*HttpOnly; SameSite=Lax/);
    expect(jobDoc().poster_email_proof).toMatchObject({ key: expect.stringMatching(/^e1-[a-f0-9]{64}$/) });
    expect(jobDoc().poster_email_codes).toEqual([]);
    const made = await accept({ cookie: `${CSRF_COOKIE}; ${cookiesOf(typed)}` });
    expect(made.body, made.raw).toMatchObject({ ok: true, introducedAtIso: expect.any(String) });
    expect(recorded()).toMatchObject({ introductions: 1, billable: 1 });
    // Nothing logs the code.
    expect(JSON.stringify(logged.lines)).not.toContain(code);
  });

  it("works once, ends after 24 hours, and does not prove a job whose address changed", async () => {
    const code = await emailedCode();
    expect((await typeCode(code)).status).toBe(200);
    const again = await typeCode(code);
    expect(again.status).toBe(400);
    expect(again.body).toEqual({ ok: false, code: "poster_code_wrong", error: PROOF_CODE_WRONG });
    expect(again.setCookies).toEqual([]);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T09:00:00.000Z"));
    const ended = await emailedCode();
    vi.setSystemTime(new Date("2026-12-01T09:00:01.000Z"));
    expect((await typeCode(ended)).body.code).toBe("poster_code_wrong");
    vi.useRealTimers();

    const old = await emailedCode();
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), contact: { email: "encrypted:new-owner@site-proof.example" } });
    expect((await typeCode(old)).body.code).toBe("poster_code_wrong");
  });

  it("allows five wrong tries per job per hour, then refuses every try, the right one too, until the hour ends", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:00:00.000Z"));
    const code = await emailedCode();
    const wrong = code === "000000" ? "000001" : "000000";
    for (let n = 1; n <= 4; n += 1) expect((await typeCode(wrong)).body.code).toBe("poster_code_wrong");
    const fifth = await typeCode(wrong);
    expect(fifth.status).toBe(429);
    expect(fifth.body).toEqual({ ok: false, code: "poster_code_too_many", error: PROOF_CODE_TOO_MANY });
    expect(PROOF_CODE_TOO_MANY).toBe("Too many tries. Use the link in the email, or try again in an hour.");
    expect((await typeCode(code)).status).toBe(429);
    expect(jobDoc().poster_email_proof).toBeUndefined();
    vi.setSystemTime(new Date("2026-11-30T11:00:01.000Z"));
    expect((await typeCode(code)).status).toBe(200);
    vi.useRealTimers();
  });

  it("refuses a film link and an internal test job, and is not a way past a withdrawal", async () => {
    const code = await emailedCode();
    expect((await typeCode(code, {}, browserToken(ID, "film"))).status).toBe(403);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), internal_test: { label: "test", footage_id: "f", created_by: "pipeline",
      created_at_iso: "2026-11-28T00:00:00.000Z" } });
    expect((await typeCode(code)).setCookies).toEqual([]);
    expect(jobDoc().poster_email_proof).toBeUndefined();
    state.docs.set(`inboundRequests/${ID}`, { ...job(ID), poster_email_codes: jobDoc().poster_email_codes,
      capture_withdrawal: { atIso: "2026-11-28T00:00:00.000Z" } });
    expect((await typeCode(code)).setCookies).toEqual([]);
    expect(jobDoc().poster_email_proof).toBeUndefined();
  });
});

/* ----------------------- a described job listed before its poster is proven (owner, 2026-12-02: "post and done") */

describe("a described job, listed as soon as it is posted, before its poster is proven", () => {
  const V7 = "2026-11-29.v7";
  const AT = "2026-11-29T12:00:00.000Z";
  beforeEach(async () => {
    const { buildJobSharedListing } = await import("../utils/jobSharedListing");
    const { posterEmailKey } = await import("../utils/sitePoster");
    state.docs.set(`inboundRequests/${ID}`, job(ID, {
      request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteLocation: `encrypted:${SITE.address}`,
        siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
        description_authority: { granted: true, statement_version: V7, recorded_at_iso: AT }, consent_attestation: null },
      public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: V7 }),
      poster_email_key: posterEmailKey(SITE.email) }));
    state.docs.delete(`captureUploadSessions/walkthrough-${ID}`);
  });
  /** The 6-digit code in the newest link email to the job's address. */
  const codeEmailed = () => {
    const row = docsUnder("captureOutbox/").filter(entry => entry.kind === "task_received" && entry.to === SITE.email).pop();
    const match = /Your code: (\d{3}) (\d{3})\./.exec(String(row?.body ?? ""));
    expect(match, JSON.stringify(row)).toBeTruthy();
    return `${match![1]}${match![2]}`;
  };

  it("is listed, and Accept, Ask to meet and Accept this offer still refuse a browser without proof, recording nothing", async () => {
    const { loadCompanyJobAccess } = await import("../utils/teamJobAccess");
    const { posterProven } = await import("../utils/describedJob");
    expect(posterProven(jobDoc())).toBe(false);
    expect((await loadCompanyJobAccess(ID)).access).toMatchObject({ listed: true, described: true });
    await northApplies();
    // The posting tab: listed, so the presses are offered, and each is refused exactly as before for want of proof.
    expect((await statusRead(browserToken())).body).toMatchObject({ proofCodeEntry: true });
    expectRefused(await accept());
    expect(recorded()).toEqual(NOTHING);
    await southOffer();
    expectRefused(await requestOffer());
    expect(recorded()).toEqual(NOTHING);
  });

  it("refuses Accept this offer on a sent offer without proof, making no introduction", async () => {
    await southOffer(true);
    expectRefused(await requestOffer());
    expect(recorded()).toEqual(NOTHING);
    expect(docsUnder(`inboundRequests/${ID}/pilotRequests/`).map(row => row.state)).toEqual(["offered"]);
  });

  // "Email me a code" (owner, 2026-12-02): how Accept works on the posting tab or any second device.
  it("Email me a code emails a fresh code to the job's own address; typed, it proves this browser, and Accept is made once", async () => {
    await northApplies();
    expectRefused(await accept());
    const asked = await call("POST", `/api/site-task-brief/${browserToken()}/link-email`, {});
    expect(asked.status, asked.raw).toBe(202);
    const typed = await typeCode(codeEmailed());
    expect(typed.status, typed.raw).toBe(200);
    expect(jobDoc().poster_email_proof).toBeTruthy();
    const made = await accept({ cookie: `${CSRF_COOKIE}; ${cookiesOf(typed)}` });
    expect(made.body, made.raw).toMatchObject({ ok: true, introducedAtIso: expect.any(String) });
    expect(recorded()).toMatchObject({ introductions: 1, billable: 1 });
  });

  it("Email me a code works on a second device after the poster is proven: its code proves that browser too", async () => {
    await northApplies();
    // The phone opened the emailed link: the poster is proven, the phone may press.
    await cookieFromEmailedLink();
    expect(jobDoc().poster_email_proof).toBeTruthy();
    // The laptop holds no proof: refused, then "Email me a code" sends a fresh code all the same.
    expectRefused(await accept());
    expect((await statusRead(browserToken())).body).toMatchObject({ proofCodeEntry: true });
    expect((await call("POST", `/api/site-task-brief/${browserToken()}/link-email`, {})).status).toBe(202);
    const typed = await typeCode(codeEmailed());
    expect(typed.status, typed.raw).toBe(200);
    const made = await accept({ cookie: `${CSRF_COOKIE}; ${cookiesOf(typed)}` });
    expect(made.body, made.raw).toMatchObject({ ok: true, introducedAtIso: expect.any(String) });
  });
});

describe("the check itself", () => {
  it("passes an internal test job and a job with no record, and refuses a job with no address", async () => {
    const { siteProofHolds } = await import("../utils/siteProof");
    const bare = { headers: {} } as express.Request;
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), internal_test: { label: "test", footage_id: "f", created_by: "pipeline",
      created_at_iso: "2026-11-28T00:00:00.000Z" } });
    expect(await siteProofHolds(bare, ID)).toBe(true);
    expect(await siteProofHolds(bare, "req-proof-none")).toBe(true);
    state.docs.set(`inboundRequests/${OTHER}`, { ...jobDoc(OTHER), contact: {} });
    expect(await siteProofHolds(bare, OTHER)).toBe(false);
  });
});
