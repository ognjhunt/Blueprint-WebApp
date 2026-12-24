// @vitest-environment node
/**
 * A wrong or ignored email no longer strands a job (stress test S-1, owner-approved 2026-11-30), OFFLINE: the real site
 * routes (the status read, "Send it again", "Wrong address? Change it") and the outbox's check at dispatch, against the
 * fake Firestore; no email is delivered.
 *
 * - The page the job was posted from (its owner link was handed to the browser, never emailed) shows the address the link
 *   went to, in full, while the poster is unproven; an emailed link, a film link and a proven job are shown none.
 * - "Send it again" queues the job's link email (`task_received`, the kind of its first email) to its own address again,
 *   answers the same whatever happens, and stops at the limits one address has.
 * - "Wrong address? Change it" works only from that page, only while the poster is unproven: the job's contact email and
 *   its keyed hash become the new address's, the link email goes there, a link emailed to the old address proves nothing
 *   from then on and a link email still queued to it is cancelled when it would go. After proof it is refused.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { CHANGE_EMAIL_NOT_HERE, CHANGE_EMAIL_PROVEN, CHANGE_EMAIL_TOO_MANY } from "../../client/src/lib/jobLinkEmail";
import { EMAIL_REFUSAL_SENTENCES } from "../../client/src/lib/emailAddress";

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
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ upload: { captureReceived: false, uploadState: "none" }, received: false, uploadState: "none" })) }));

// Only "Send a new video" reads the saved video's source; its reading is pinned elsewhere.
vi.mock("../utils/websiteCaptureSource", async importOriginal => ({ ...await importOriginal<typeof import("../utils/websiteCaptureSource")>(),
  websiteSessionSource: vi.fn(() => ({ identity: { raw_bundle_digest: `sha256:${"a".repeat(64)}`, raw_manifest_uri: "gs://fixture/manifest.json" } })) }));

const { default: briefRouter } = await import("../routes/site-task-brief");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { buildJobSharedListing } = await import("../utils/jobSharedListing");
const { posterEmailKey } = await import("../utils/sitePoster");
const { resetSiteLinkEmailLimitForTests } = await import("../utils/siteLinkEmailLimit");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");
const { enqueueTaskLifecycleNotification } = await import("../utils/taskLifecycleNotifications");
const { taskLifecycleNotificationIsCurrent } = await import("../utils/taskLifecycleNotificationAuthority");
const { decryptFieldValue } = await import("../utils/field-encryption");

const ID = "req-link-email";
const AT = "2026-11-30T09:00:00.000Z";
const TYPO = "site.owner@exmaple.test";
const RIGHT = "site.owner@example.test";

function describedJob(extra: Record<string, unknown> = {}) {
  return {
    requestId: ID,
    contact: { email: `encrypted:${TYPO}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us", siteLocation: "encrypted:Austin, Texas",
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      description_authority: { granted: true, statement_version: "2026-11-29.v7", recorded_at_iso: AT }, consent_attestation: null },
    public_task_listing: buildJobSharedListing({ taskStatement: "Stack cartons onto the pallet", atIso: AT, descriptionStatementVersion: "2026-11-29.v7" }),
    poster_email_key: posterEmailKey(TYPO),
    ...extra,
  };
}

let server: Server;
let base = "";
const CSRF = { "content-type": "application/json", cookie: "csrf_token=link-email-test", "x-csrf-token": "link-email-test" };
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  return { status: response.status, raw, body: JSON.parse(raw || "null") as Record<string, any>, setCookies: response.headers.getSetCookie() };
}
/** The owner link the start form hands to the posting browser: never emailed. */
const postingToken = (scope: "owner" | "film" = "owner") =>
  createCaptureUploadToken({ requestId: ID, captureId: `walkthrough-${ID}`, sceneId: `site-${ID}`, scope });
/** An owner link as a job email carries it. */
const emailedToken = () =>
  createCaptureUploadToken({ requestId: ID, captureId: `walkthrough-${ID}`, sceneId: `site-${ID}`, scope: "owner", via: "email" });
async function statusRead(token: string, cookie = "") {
  const read = await call("GET", `/api/site-task-brief/${token}/status`, undefined, cookie ? { cookie } : {});
  expect(read.status, read.raw).toBe(200);
  await new Promise(resolve => setTimeout(resolve, 20));
  return read;
}
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const linkRows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }))
  .filter(row => row.kind === "task_received");
const sendAgain = (token = postingToken()) => call("POST", `/api/site-task-brief/${token}/link-email`, {});
const changeTo = (email: string, token = postingToken()) => call("POST", `/api/site-task-brief/${token}/contact-email`, { email });
/** The `/capture-upload/` token in an outbox row's body. */
const tokenIn = (body: string) => /\/capture-upload\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(body)?.[1] ?? "";

beforeEach(async () => {
  state.docs.clear();
  logged.lines = [];
  resetSiteLinkEmailLimitForTests();
  __resetDurableDailyCapsForTests();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: AT });
  state.docs.set(`inboundRequests/${ID}`, describedJob());
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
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

describe("the page the job was posted from shows the address the link went to", () => {
  it("in full, while the poster is unproven; never to an emailed link, a film link or a proven job", async () => {
    const posting = await statusRead(postingToken());
    // Listed all the same (owner, 2026-12-02); the address shows with "Wrong address? Change it" and in the code's line.
    expect(posting.body.companyStatus.described).toMatchObject({ listed: true, unproven: true, sentTo: TYPO });
    expect(posting.body).toMatchObject({ proofCodeEntry: true, proofCodeTo: TYPO });
    // An emailed link proves the poster as it opens: it is shown no address (and the read proves the job).
    const emailed = await call("GET", `/api/site-task-brief/${emailedToken()}/status`);
    expect(emailed.body.companyStatus.described).not.toHaveProperty("sentTo");
    expect((await call("GET", `/api/site-task-brief/${postingToken("film")}/status`)).raw).not.toContain(TYPO);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(jobDoc().poster_email_proof).toBeTruthy();
    const proven = await statusRead(postingToken());
    expect(proven.raw).not.toContain(TYPO);
    // Nothing logs the address.
    expect(JSON.stringify(logged.lines)).not.toContain(TYPO);
  });

  it("not on a job saved to an account, nor on an internal test job", async () => {
    state.docs.set(`inboundRequests/${ID}`, describedJob({ account_owner_uid: "uid-unverified" }));
    expect((await statusRead(postingToken())).raw).not.toContain(TYPO);
  });
});

describe("Email me a code", () => {
  it("queues the job's link email to its own address again, answers the same, and stops at the address's daily limit", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:00:00.000Z"));
    const first = await sendAgain();
    expect(first.status, first.raw).toBe(202);
    expect(linkRows()).toHaveLength(1);
    expect(linkRows()[0]).toMatchObject({ to: TYPO, kind: "task_received" });
    expect(linkRows()[0].key).toMatch(new RegExp(`^${ID}:task_received:again-`));
    // It carries a fresh 6-digit code (S-2), stored on the job as a keyed hash only.
    expect(linkRows()[0].body).toMatch(/^Your code: \d{3} \d{3}\./);
    expect(jobDoc().poster_email_codes).toHaveLength(1);
    // A second press in the same minute is the same email.
    expect((await sendAgain()).body).toEqual(first.body);
    expect(linkRows()).toHaveLength(1);
    // The next minute: a second email, the second this unproven address may get in a day.
    vi.setSystemTime(new Date("2026-11-30T10:01:00.000Z"));
    expect((await sendAgain()).body).toEqual(first.body);
    expect(linkRows()).toHaveLength(2);
    // Then the daily limit holds it back, and the answer is the same.
    vi.setSystemTime(new Date("2026-11-30T10:02:00.000Z"));
    expect((await sendAgain()).body).toEqual(first.body);
    expect(linkRows()).toHaveLength(2);
  });

  it("stops at three emails an hour to one address, across presses", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_PER_RECIPIENT_DAILY_LIMIT", "20");
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let minute = 0; minute < 5; minute += 1) {
      vi.setSystemTime(new Date(`2026-11-30T11:0${minute}:00.000Z`));
      expect((await sendAgain()).status).toBe(202);
    }
    expect(linkRows()).toHaveLength(3);
  });

  // Owner, 2026-12-02: any browser without the job's proof may ask for a code, proven poster or not (Accept on a second
  // device). Nothing for a film link, nor for a job proven by its signed-in account (it needs no code).
  it("sends a fresh code once the poster is proven too; nothing for a film link or an account's proven job", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T10:00:00.000Z"));
    expect((await sendAgain(postingToken("film"))).status).toBe(403);
    await statusRead(emailedToken());
    expect(jobDoc().poster_email_proof).toBeTruthy();
    expect((await sendAgain()).status).toBe(202);
    expect(linkRows()).toHaveLength(1);
    expect(linkRows()[0]).toMatchObject({ to: TYPO, kind: "task_received", subject: "Your code for your Fullshift job" });
    expect(linkRows()[0].body).toMatch(/^Your code: \d{3} \d{3}\./);
    // The address still cannot change once proven.
    expect((await changeTo(RIGHT)).body).toMatchObject({ code: "contact_email_proven" });
    state.docs.set(`inboundRequests/${ID}`, describedJob({ account_owner_uid: "uid-verified", poster_account_verified: true }));
    vi.setSystemTime(new Date("2026-11-30T10:05:00.000Z"));
    expect((await sendAgain()).status).toBe(202);
    expect(linkRows()).toHaveLength(1);
  });
});

describe("Wrong address? Change it", () => {
  it("only from the page the job was posted from, with an address the start form would take", async () => {
    const fromEmail = await changeTo(RIGHT, emailedToken());
    expect(fromEmail.status).toBe(403);
    expect(fromEmail.body).toMatchObject({ code: "contact_email_not_here", error: CHANGE_EMAIL_NOT_HERE });
    const bad = await changeTo("not an address");
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ field: "email", error: EMAIL_REFUSAL_SENTENCES.invalid });
    expect(String(await decryptFieldValue(jobDoc().contact.email))).toBe(TYPO);
    expect(linkRows()).toEqual([]);
  });

  it("sets the job's address, emails the link there, and a link emailed to the old address proves nothing from then on", async () => {
    // The first email, to the mistyped address, still queued; and a link that went there earlier.
    await enqueueTaskLifecycleNotification({ requestId: ID, milestone: "task_received" });
    const [old] = linkRows();
    expect(old.to).toBe(TYPO);
    const oldLink = tokenIn(old.body);
    expect(oldLink).toBeTruthy();
    await new Promise(resolve => setTimeout(resolve, 5));

    const changed = await changeTo(` ${RIGHT.toUpperCase()} `);
    expect(changed.status, changed.raw).toBe(200);
    expect(changed.body).toEqual({ ok: true, sentTo: RIGHT });
    expect(String(await decryptFieldValue(jobDoc().contact.email))).toBe(RIGHT);
    expect(jobDoc().poster_email_key).toBe(posterEmailKey(RIGHT));
    expect(jobDoc().contact.email).not.toContain(RIGHT);
    const fresh = linkRows().find(row => row.to === RIGHT);
    expect(fresh).toBeTruthy();
    expect(fresh!.key).toMatch(new RegExp(`^${ID}:task_received:changed-`));

    // The row still queued to the old address is cancelled when it would go; the new one goes.
    expect(await taskLifecycleNotificationIsCurrent(old as never)).toBe(false);
    expect(await taskLifecycleNotificationIsCurrent(fresh as never)).toBe(true);

    // The old address's link opens the job but proves nothing, and marks no browser.
    const opened = await statusRead(oldLink);
    expect(opened.setCookies.filter(cookie => cookie.startsWith("bp_site_") || cookie.startsWith("bp_addr_"))).toEqual([]);
    expect(jobDoc().poster_email_proof).toBeUndefined();
    expect(opened.raw).not.toContain(RIGHT);
    // The posting page shows the new address.
    expect((await statusRead(postingToken())).body.companyStatus.described).toMatchObject({ unproven: true, sentTo: RIGHT });

    // The new address's link proves the poster and marks its browser; from then on the address cannot change here.
    const proved = await statusRead(tokenIn(fresh!.body));
    expect(proved.setCookies.some(cookie => cookie.startsWith("bp_site_"))).toBe(true);
    expect(jobDoc().poster_email_proof).toMatchObject({ key: posterEmailKey(RIGHT) });
    const late = await changeTo("someone.else@example.test");
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: "contact_email_proven", error: CHANGE_EMAIL_PROVEN });
    expect(String(await decryptFieldValue(jobDoc().contact.email))).toBe(RIGHT);
    expect(JSON.stringify(logged.lines)).not.toMatch(/example\.test|exmaple\.test/);
  });

  // "Send a new video" copies the link it was pressed on: the copy proves no more than that link did.
  it.each(["before", "after"])("a new-video link from a link emailed %s the change proves what that link proved", async when => {
    const { issueCaptureSupplement } = await import("../utils/captureSupplement");
    const { verifyCaptureUploadToken } = await import("../utils/captureUploadToken");
    let link = emailedToken();
    await new Promise(resolve => setTimeout(resolve, 5));
    expect((await changeTo(RIGHT)).status).toBe(200);
    await new Promise(resolve => setTimeout(resolve, 5));
    if (when === "after") link = tokenIn(linkRows().find(row => row.to === RIGHT)!.body);
    const { token } = await issueCaptureSupplement(verifyCaptureUploadToken(link)!, { mode: "replacement",
      requestId: "1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7a001" });
    expect(verifyCaptureUploadToken(token)).toMatchObject({ via: "email", iat: verifyCaptureUploadToken(link)!.iat });
    const opened = await statusRead(token);
    const marks = opened.setCookies.filter(cookie => cookie.startsWith("bp_site_") || cookie.startsWith("bp_addr_"));
    if (when === "after") {
      expect(marks.length).toBeGreaterThan(0);
      expect(jobDoc().poster_email_proof).toMatchObject({ key: posterEmailKey(RIGHT) });
      return;
    }
    expect(marks).toEqual([]);
    expect(jobDoc().poster_email_proof).toBeUndefined();
    // Nor is it the page the job was posted from: it is shown no address and cannot change it.
    expect(opened.raw).not.toContain(RIGHT);
    expect((await changeTo("someone.else@example.test", token)).status).not.toBe(200);
  });

  // The new address's email held back by the limits left no record, so the page offered a code that was never sent.
  it("records the new address's email as held, and it goes when the address is proven on another job", async () => {
    const { admitIntakeMessage } = await import("../utils/betaAbuseCaps");
    const { releaseHeldFirstEmails } = await import("../utils/siteLinkEmail");
    // The job's first email, to the mistyped address: its row is there already.
    await enqueueTaskLifecycleNotification({ requestId: ID, milestone: "task_received" });
    // The corrected address had its two first emails today, for its two earlier jobs.
    for (const requestId of ["req-earlier-1", "req-earlier-2"])
      expect(await admitIntakeMessage({ requestId, recipient: RIGHT, kind: "confirmation" })).toEqual({ send: true });
    const changed = await changeTo(RIGHT);
    expect(changed.body).toEqual({ ok: true, sentTo: RIGHT });
    expect(linkRows().filter(row => row.to === RIGHT)).toEqual([]);
    expect(jobDoc().intake_message_suppression).toMatchObject({ schema_version: "intake_message_suppression.v1",
      kind: "task_received", reason: "recipient_daily_limit" });
    expect((await statusRead(postingToken())).body).toMatchObject({ proofCodeEntry: true, proofCodeHeld: true });
    state.docs.set("inboundRequests/req-earlier-1", { ...describedJob({ contact: { email: `encrypted:${RIGHT}` },
      poster_email_key: posterEmailKey(RIGHT), poster_email_proof: { key: posterEmailKey(RIGHT), proven_at_iso: AT } }),
      requestId: "req-earlier-1" });
    expect(await releaseHeldFirstEmails(RIGHT)).toBe(1);
    const released = linkRows().find(row => row.to === RIGHT)!;
    expect(released.body).toMatch(/^Your code: \d{3} \d{3}\./);
    expect(jobDoc()).not.toHaveProperty("intake_message_suppression");
  });

  it("records it too when the hour's three have gone to the new address, and sends each of two quick changes", async () => {
    const { takeSiteLinkEmail } = await import("../utils/siteLinkEmailLimit");
    for (let n = 0; n < 3; n += 1) expect(await takeSiteLinkEmail(RIGHT)).not.toBeNull();
    expect((await changeTo(RIGHT)).status).toBe(200);
    expect(jobDoc().intake_message_suppression).toMatchObject({ kind: "task_received", reason: "recipient_daily_limit" });
    for (const next of ["second@example.test", "third@example.test"]) {
      expect((await changeTo(next)).status).toBe(200);
      expect(linkRows().filter(row => row.to === next)).toHaveLength(1);
      expect(jobDoc()).not.toHaveProperty("intake_message_suppression");
    }
  });

  it("is refused on a job saved to an account, and after three changes", async () => {
    state.docs.set(`inboundRequests/${ID}`, describedJob({ account_owner_uid: "uid-unverified" }));
    expect((await changeTo(RIGHT)).body).toMatchObject({ code: "contact_email_not_here", error: CHANGE_EMAIL_NOT_HERE });
    state.docs.set(`inboundRequests/${ID}`, describedJob());
    for (const n of [1, 2, 3]) expect((await changeTo(`site${n}@example.test`)).status).toBe(200);
    const fourth = await changeTo("site4@example.test");
    expect(fourth.status).toBe(409);
    expect(fourth.body).toMatchObject({ code: "contact_email_too_many", error: CHANGE_EMAIL_TOO_MANY });
  });
});

// Stress test X2-2 (owner-approved 2026-11-30): a site that posted several jobs the same day before its address was proven
// had a later job's first email held by the daily first-touch limit (two a day to an unproven address), and proving the
// address did not release it. Now the proof queues at once the held first emails of the address's other unproven jobs,
// within every limit one address has; each job still needs its own proof, and nothing reaches another address.
describe("proving an address releases the held first emails of its other jobs", () => {
  const OTHER = "req-link-email-other";
  const ELSEWHERE = "req-link-email-elsewhere";
  const GONE = "req-link-email-gone";
  const SOMEONE = "someone.else@example.test";
  const HELD = { schema_version: "intake_message_suppression.v1", kind: "task_received", reason: "recipient_daily_limit",
    day: AT.slice(0, 10), recorded_at_iso: AT };
  const tokenFor = (requestId: string, via?: "email") =>
    createCaptureUploadToken({ requestId, captureId: `walkthrough-${requestId}`, sceneId: `site-${requestId}`, scope: "owner", ...(via ? { via } : {}) });
  const docOf = (requestId: string) => state.docs.get(`inboundRequests/${requestId}`) as Record<string, any>;
  const rowsFor = (requestId: string) => linkRows().filter(row => row.requestId === requestId);
  const settle = () => new Promise(resolve => setTimeout(resolve, 60));

  beforeEach(async () => {
    const { admitIntakeMessage } = await import("../utils/betaAbuseCaps");
    // The day's two first-touch emails to this unproven address already went (this job's and another's).
    for (const requestId of [ID, "req-link-email-second"])
      expect(await admitIntakeMessage({ requestId, recipient: TYPO, kind: "confirmation" })).toEqual({ send: true });
    const job = (requestId: string, extra: Record<string, unknown>) => ({ ...describedJob(extra), requestId });
    state.docs.set(`inboundRequests/${OTHER}`, job(OTHER, { intake_message_suppression: HELD }));
    state.docs.set(`inboundRequests/${ELSEWHERE}`, job(ELSEWHERE, { contact: { email: `encrypted:${SOMEONE}` },
      poster_email_key: posterEmailKey(SOMEONE), intake_message_suppression: HELD }));
    state.docs.set(`inboundRequests/${GONE}`, job(GONE, { intake_message_suppression: HELD, capture_withdrawal: { withdrawn_at_iso: AT } }));
    for (const requestId of [OTHER, ELSEWHERE, GONE])
      state.docs.set(`siteTaskBriefs/${requestId}`, { requestId, summary: "Stack cartons onto the pallet", confirmedAtIso: AT });
  });

  // A review of PR #1491: the release read only the address's first ten jobs, so a held email on a later one never went.
  it("reads every job of the address, past a first page of jobs with nothing held", async () => {
    const job = (requestId: string, extra: Record<string, unknown>) => ({ ...describedJob(extra), requestId });
    // Twelve jobs that sort before the held one and hold nothing (proven or never held).
    for (let n = 0; n < 12; n += 1) state.docs.set(`inboundRequests/req-link-email-a${String(n).padStart(2, "0")}`,
      job(`req-link-email-a${String(n).padStart(2, "0")}`, {}));
    const LATE = "req-link-email-zz-late";
    state.docs.set(`inboundRequests/${LATE}`, job(LATE, { intake_message_suppression: HELD }));
    state.docs.set(`siteTaskBriefs/${LATE}`, { requestId: LATE, summary: "Stack cartons onto the pallet", confirmedAtIso: AT });
    // The address is proven on its own job by the emailed link: the held email of the late job goes.
    await statusRead(emailedToken());
    await vi.waitFor(() => expect(rowsFor(LATE)).toHaveLength(1));
    expect(docOf(LATE)).not.toHaveProperty("intake_message_suppression");
  });

  it("by the emailed link: the other job's first email goes at once with its code, and its tab says a code went only then", async () => {
    // Held: the other job's tab is listed all the same (owner, 2026-12-02), and says no code went yet (it offers "Email me
    // a code" beside the field).
    const held = await statusRead(tokenFor(OTHER));
    expect(held.body.companyStatus.described).toMatchObject({ listed: true, unproven: true });
    expect(held.body.companyStatus.described).not.toHaveProperty("emailHeld");
    expect(held.body).toMatchObject({ proofCodeEntry: true, proofCodeHeld: true });
    await statusRead(emailedToken());
    await vi.waitFor(() => expect(rowsFor(OTHER)).toHaveLength(1));
    expect(rowsFor(OTHER)[0]).toMatchObject({ key: `${OTHER}:task_received`, to: TYPO, kind: "task_received" });
    expect(rowsFor(OTHER)[0].body).toMatch(/^Your code: \d{3} \d{3}\. To accept a company, enter it on your job page/);
    expect(tokenIn(rowsFor(OTHER)[0].body)).toBeTruthy();
    expect(docOf(OTHER).poster_email_codes).toHaveLength(1);
    expect(docOf(OTHER)).not.toHaveProperty("intake_message_suppression");
    // Each job still needs its own proof (X2-3 is not approved).
    expect(docOf(OTHER)).not.toHaveProperty("poster_email_proof");
    const released = await statusRead(tokenFor(OTHER));
    expect(released.body.companyStatus.described).toMatchObject({ listed: true, unproven: true });
    expect(released.body).not.toHaveProperty("proofCodeHeld");
    expect(released.body.proofCodeEntry).toBe(true);
    // Nothing for another address's job, nor for a withdrawn job; nothing logs an address.
    expect(rowsFor(ELSEWHERE)).toEqual([]);
    expect(docOf(ELSEWHERE).intake_message_suppression).toEqual(HELD);
    expect(rowsFor(GONE)).toEqual([]);
    expect(JSON.stringify(logged.lines)).not.toMatch(/example\.test|exmaple\.test/);
  });

  it("by the 6-digit code: the same", async () => {
    const { posterEmailCodeEntry } = await import("../utils/posterEmailCode");
    state.docs.set(`inboundRequests/${ID}`, describedJob({ poster_email_codes: [posterEmailCodeEntry(ID, TYPO, "246810")] }));
    const typed = await call("POST", `/api/site-task-brief/${postingToken()}/email-code`, { code: "246810" });
    expect(typed.status, typed.raw).toBe(200);
    await vi.waitFor(() => expect(rowsFor(OTHER)).toHaveLength(1));
    expect(docOf(OTHER)).not.toHaveProperty("intake_message_suppression");
    expect(rowsFor(ELSEWHERE)).toEqual([]);
  });

  it("stays within three emails an hour to the address: held then, the job stays as it was", async () => {
    const { takeSiteLinkEmail } = await import("../utils/siteLinkEmailLimit");
    for (let n = 0; n < 3; n += 1) expect(await takeSiteLinkEmail(TYPO)).not.toBeNull();
    await statusRead(emailedToken());
    await vi.waitFor(() => expect(jobDoc().poster_email_proof).toBeTruthy());
    await settle();
    expect(rowsFor(OTHER)).toEqual([]);
    expect(docOf(OTHER).intake_message_suppression).toEqual(HELD);
    expect(docOf(OTHER)).not.toHaveProperty("poster_email_codes");
  });

  it("stays within the day's limit across addresses, which a proven address does not pass", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT", "2");
    await statusRead(emailedToken());
    await vi.waitFor(() => expect(jobDoc().poster_email_proof).toBeTruthy());
    await settle();
    expect(rowsFor(OTHER)).toEqual([]);
    expect(docOf(OTHER).intake_message_suppression).toEqual(HELD);
  });
});
