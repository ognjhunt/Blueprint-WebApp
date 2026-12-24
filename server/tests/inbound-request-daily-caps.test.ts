// @vitest-environment node
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  return {
    default: { firestore: { FieldValue: {
      serverTimestamp: () => "SERVER_TIMESTAMP",
      delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items),
    } } },
    dbAdmin: sharedFakeFirestore,
    storageAdmin: null,
    authAdmin: null,
  };
});
vi.mock("../utils/field-encryption", () => ({
  encryptInboundRequestForStorage: vi.fn(async (record: unknown) => record),
  decryptFieldValue: vi.fn(async (value: unknown) => value),
}));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true })) }));
vi.mock("../utils/slack", () => ({ notifySlackInboundRequest: vi.fn(async () => undefined) }));
vi.mock("../utils/rate-limit-redis", () => ({ getRateLimitRedisClient: () => null }));
vi.mock("../utils/siteTaskBrief", () => ({
  TASK_BRIEFS_COLLECTION: "siteTaskBriefs",
  // Confirm-at-upload has its own journey; these submissions keep the draft path.
  briefConfirmedAtSubmission: vi.fn(() => null),
  draftBrief: vi.fn((value: unknown) => value),
  saveBrief: vi.fn(async () => undefined),
}));
vi.mock("../utils/inboundRequestStats", () => ({ incrementInboundRequestStats: vi.fn(async () => undefined) }));
vi.mock("../utils/intakeOpsNotice", () => ({
  initialIntakeOpsNotice: vi.fn(() => ({ status: "pending" })),
  deliverIntakeOpsNoticeAtIntake: vi.fn(async () => ({ channels: { slack: "skipped" } })),
}));
vi.mock("../utils/filmLinkHandoff", async () => ({
  ...await vi.importActual<typeof import("../utils/filmLinkHandoff")>("../utils/filmLinkHandoff"),
  sendFilmLinkHandoff: vi.fn(async () => ({ sent: true, filmUrl: "https://example.test/film" })),
}));

const { submitInboundRequest } = await import("../routes/inbound-request");
const { sendEmail } = await import("../utils/email");
const { deliverIntakeOpsNoticeAtIntake } = await import("../utils/intakeOpsNotice");
const { sendFilmLinkHandoff } = await import("../utils/filmLinkHandoff");
const { posterEmailKey } = await import("../utils/sitePoster");

let ip = 0;
const nextIp = () => `198.51.100.${++ip}`;

function site(requestId: string, email: string, extra: Record<string, unknown> = {}) {
  return {
    requestId, email, firstName: "Site", lastName: "Owner", company: "Owner Co", buyerType: "site_operator",
    accountSignup: false, siteName: "Austin site", siteLocation: "Austin, TX", taskStatement: "Move cartons onto a pallet",
    captureMode: "self_capture", captureRegion: "us",
    consentAttestation: { granted: true, statementVersion: "2026-09-18.v1" },
    context: { sourcePageUrl: "https://tryblueprint.io/sites" }, ...extra,
  };
}

function robotTeam(requestId: string, email: string) {
  return {
    requestId, email, firstName: "Robot", lastName: "Lead", company: "Arm Co", roleTitle: "CTO", buyerType: "robot_team",
    accountSignup: false, targetSiteType: "Warehouse", proofPathPreference: "exact_site_required",
    taskStatement: "Evaluate a picking policy", context: { sourcePageUrl: "https://tryblueprint.io/for-robot-teams" },
  };
}

async function start(): Promise<{ server: Server; post: (body: unknown, from?: string, cookie?: string) => Promise<Response> }> {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.post("/", (req, res, next) => {
    if (req.header("x-test-evaluation")) res.locals.workspaceIntake = { account_owner_uid: "team-uid", workspace_evaluation: { opportunityId: "o" } };
    // A signed-in site whose account email is verified (what `workspace.ts` sets for the start route).
    if (req.header("x-test-verified")) res.locals.workspaceIntake = { account_owner_uid: "uid-verified-site", poster_account_verified: true };
    void submitInboundRequest(req, res).catch(next);
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server did not bind");
  const base = `http://127.0.0.1:${address.port}/`;
  return {
    server,
    post: (body, from = nextIp(), cookie) => fetch(base, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": from,
      ...(cookie ? { cookie } : {}),
      ...((body as { evaluation?: boolean }).evaluation ? { "x-test-evaluation": "1" } : {}),
      ...((body as { verified?: boolean }).verified ? { "x-test-verified": "1" } : {}) }, body: JSON.stringify(body) }),
  };
}

/**
 * The mark a browser gets when it opens a link emailed to this address (`siteProof.addressProofCookieFor`, set by the
 * status read): only a post from such a browser passes the limits kept for one address (lead's review of B-1, 2026-11-30).
 */
async function addressCookie(email: string): Promise<string> {
  const { addressProofCookieFor } = await import("../utils/siteProof");
  const proof = addressProofCookieFor(email)!;
  return `${proof.name}=${proof.value}`;
}

/** An earlier job of this address whose poster opened the link emailed to it: the address is proven (`sitePoster.ts`). */
const proveAddress = (email: string) => sharedFakeFirestoreState.docs.set(`inboundRequests/earlier-${email}`, {
  requestId: `earlier-${email}`, request: { buyerType: "site_operator" }, poster_email_key: posterEmailKey(email),
  poster_email_proof: { key: posterEmailKey(email), proven_at_iso: "2026-11-29T10:00:00.000Z" } });

const counter = (prefix: string) => [...sharedFakeFirestoreState.docs.entries()]
  .filter(([key]) => key.startsWith(`durableDailyCaps/${prefix}__`)).map(([, value]) => value.used as number);
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

let server: Server | undefined;
beforeEach(() => { sharedFakeFirestoreState.docs.clear(); vi.clearAllMocks(); });
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = undefined;
});

describe("durable daily intake caps", () => {
  // Owner, 2026-12-02: there is no platform-wide daily cap on new jobs. A job posted from its description spends cents,
  // already held under the job's $75 cap, the brief's daily limit for unproven posters and the account's monthly limit.
  // A BLUEPRINT_INTAKE_DAILY_LIMIT still set (production may hold the old 5) caps nothing.
  it("has no platform-wide daily cap: a positive BLUEPRINT_INTAKE_DAILY_LIMIT caps nothing", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "2");
    for (const email of ["a@site.test", "b@site.test", "c@site.test"]) proveAddress(email);
    const started = await start(); server = started.server;
    for (const id of ["a", "b", "c"]) {
      const email = `${id}@site.test`;
      expect((await started.post(site(`cap-${id}`, email), undefined, await addressCookie(email))).status, `proven ${id}`).toBe(201);
    }
    expect((await started.post({ ...site("cap-verified", "verified@site.test"), verified: true })).status).toBe(201);
    for (let index = 1; index <= 4; index += 1)
      expect((await started.post(site(`cap-guest-${index}`, `guest-${index}@site.test`))).status, `guest ${index}`).toBe(201);
    expect(counter("intake_global")).toEqual([]);
  });

  it("refuses everything with 429 and Retry-After while intake is closed (0), creating nothing and calling nothing", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "0");
    proveAddress("closed-proven@site.test");
    const started = await start(); server = started.server;
    for (const [id, cookie] of [["closed-guest", undefined], ["closed-proven", await addressCookie("closed-proven@site.test")]] as const) {
      const refused = await started.post(site(id, `${id}@site.test`), undefined, cookie);
      expect(refused.status).toBe(429);
      expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
      expect(await refused.json()).toMatchObject({ ok: false, code: "intake_global_daily_limit",
        message: "We are not taking new jobs just now. Please try again later, or email hello@tryblueprint.io." });
      expect(sharedFakeFirestoreState.docs.has(`inboundRequests/${id}`)).toBe(false);
      expect(sharedFakeFirestoreState.docs.has(`captureOutbox/${id}:task_received`)).toBe(false);
    }
    await settle();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(deliverIntakeOpsNoticeAtIntake).not.toHaveBeenCalled();
    expect(counter("intake_global")).toEqual([]);
    expect(counter("intake_ip")).toEqual([]);
  });

  it("caps one network and one mailbox per day, without storing either in the clear", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT", "1");
    vi.stubEnv("BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT", "1");
    const started = await start(); server = started.server;
    expect((await started.post(site("ip-a", "ip-a@site.test"), "203.0.113.50")).status).toBe(201);
    const sameNetwork = await started.post(site("ip-b", "ip-b@site.test"), "203.0.113.50");
    expect(sameNetwork.status).toBe(429);
    expect((await sameNetwork.json()).code).toBe("intake_ip_daily_limit");
    const sameMailbox = await started.post(site("ip-c", "IP-A+second@site.test"));
    expect(sameMailbox.status).toBe(429);
    const mailboxRefusal = await sameMailbox.json();
    expect(mailboxRefusal.code).toBe("intake_email_daily_limit");
    // Stress test I-5 (owner-approved, 2026-11-30): the same words as the general daily limit, never "this email address
    // has started several jobs", so a refused post tells a stranger nothing about the address.
    expect(mailboxRefusal.message).toBe("We have reached today's limit for new jobs. Please try again tomorrow, or email hello@tryblueprint.io.");
    const counters = JSON.stringify([...sharedFakeFirestoreState.docs.entries()].filter(([key]) => key.startsWith("durableDailyCap")));
    expect(counters).not.toContain("203.0.113.50");
    expect(counters).not.toContain("ip-a@site.test");
  });

  it("counts one IPv6 allocation as one network, whichever of its addresses is used", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT", "1");
    const started = await start(); server = started.server;
    expect((await started.post(site("six-a", "six-a@site.test"), "2001:4860:1234:5600::1")).status).toBe(201);
    const again = await started.post(site("six-b", "six-b@site.test"), "2001:4860:1234:5600:9:9:9:9");
    expect(again.status).toBe(429);
    expect((await again.json()).code).toBe("intake_ip_daily_limit");
  });

  // Stress test I-5 (owner-approved, 2026-11-30): the 15-minute limit on one address answered "You have started several
  // jobs in the last few minutes", which tells a stranger the address just started jobs. It now says what the
  // 15-minute limit on one network says.
  it("answers the 15-minute limit on one address in the words of the limit on one network", async () => {
    const started = await start(); server = started.server;
    for (const id of ["burst-a", "burst-b", "burst-c"]) expect((await started.post(site(id, "burst@site.test"))).status).toBe(201);
    const refused = await started.post(site("burst-d", "burst@site.test"));
    expect(refused.status).toBe(429);
    const body = await refused.json();
    expect(body.message).toBe("Too many tries in a short time. Please wait a few minutes and try again.");
    expect(body.message).not.toMatch(/started|email/i);
  });

  // Stress test I-6 (owner-approved, 2026-11-30): with the default of 5 a day, five posts by one stranger closed the
  // start form for every site. There is no platform-wide cap now (owner, 2026-12-02): a guest, a proven poster and a
  // verified account are each held only by their own network's and mailbox's caps.
  it("holds every poster only by its own network's and mailbox's caps, so nobody can close the form for others", async () => {
    const started = await start(); server = started.server;
    for (let index = 1; index <= 6; index += 1)
      expect((await started.post(site(`guest-${index}`, `guest-${index}@site.test`))).status, `guest ${index}`).toBe(201);
    proveAddress("proven-site@site.test");
    const provenBrowser = await addressCookie("proven-site@site.test");
    for (const id of ["proven-site-1", "proven-site-2", "proven-site-3"])
      expect((await started.post(site(id, "proven-site@site.test"), undefined, provenBrowser)).status, id).toBe(201);
    expect((await started.post({ ...site("verified-site-1", "verified@site.test"), verified: true })).status).toBe(201);
    expect(counter("intake_global")).toEqual([]);
    vi.stubEnv("BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT", "1");
    expect((await started.post(site("guest-8", "guest-8@site.test"), "203.0.113.77")).status).toBe(201);
    expect((await (await started.post(site("guest-9", "guest-9@site.test"), "203.0.113.77")).json()).code).toBe("intake_ip_daily_limit");
  });

  // Stress test B-6 (owner-approved, 2026-11-30): three identical copies of one job sent at the same moment each counted
  // against the address's 15-minute limit, so the address's next, different job was refused.
  it("counts identical copies of one job, sent at the same moment, once against the address's 15-minute limit", async () => {
    const started = await start(); server = started.server;
    const body = site("race-one", "race@site.test", { retryToken: "q".repeat(64) });
    const racing = await Promise.all([started.post(body, "198.51.100.240"), started.post(body, "198.51.100.240"),
      started.post(body, "198.51.100.240")]);
    expect(racing.map(response => response.status).sort()).toEqual([200, 200, 201]);
    expect((await started.post(site("race-two", "race@site.test"))).status).toBe(201);
    expect((await started.post(site("race-three", "race@site.test"))).status).toBe(201);
    expect((await started.post(site("race-four", "race@site.test"))).status).toBe(429);
  });

  it("closes intake entirely when BLUEPRINT_INTAKE_DAILY_LIMIT is 0, for a verified account too", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "0");
    const started = await start(); server = started.server;
    expect((await started.post(site("closed", "closed@site.test"))).status).toBe(429);
    expect((await started.post({ ...site("closed-verified", "closed-verified@site.test"), verified: true })).status).toBe(429);
    expect(sharedFakeFirestoreState.docs.has("inboundRequests/closed")).toBe(false);
    expect(sharedFakeFirestoreState.docs.has("inboundRequests/closed-verified")).toBe(false);
  });

  it("charges a retried or racing submission once and still recovers it after the cap is spent", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT", "1");
    const network = "203.0.113.61";
    const started = await start(); server = started.server;
    const body = site("retry-one", "retry@site.test", { retryToken: "r".repeat(64) });
    const racing = await Promise.all([started.post(body, network), started.post(body, network)]);
    expect(racing.map((response) => response.status).sort()).toEqual([200, 201]);
    expect(counter("intake_ip")).toEqual([1]);
    const retry = await started.post(body, network);
    expect(retry.status).toBe(200);
    expect((await retry.json()).captureUrl).toContain("/capture-upload/");
    expect(counter("intake_ip")).toEqual([1]);
    expect((await started.post(site("retry-two", "other@site.test"), network)).status).toBe(429);
  });

  it("does not count an invited robot team's evaluation request", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "0");
    const started = await start(); server = started.server;
    const response = await started.post({ ...robotTeam("evaluation-one", "team@robots.test"), evaluation: true });
    expect(response.status).toBe(201);
    expect(counter("intake_global")).toEqual([]);
  });

  it("fails closed in production with 503 when the cap counter cannot be written", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "unit-test-secret");
    const started = await start(); server = started.server;
    vi.spyOn(sharedFakeFirestore, "runTransaction").mockRejectedValueOnce(new Error("firestore unavailable"));
    const response = await started.post(site("prod-store-down", "down@site.test"));
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("60");
    expect((await response.json()).code).toBe("intake_capacity_unavailable");
    expect(sharedFakeFirestoreState.docs.has("inboundRequests/prod-store-down")).toBe(false);
  });
});

describe("intake messages to unverified addresses", () => {
  it("withholds the task-received email past the per-mailbox cap but still returns the private link", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_PER_RECIPIENT_DAILY_LIMIT", "1");
    const started = await start(); server = started.server;
    const first = await started.post(site("mail-a", "victim@site.test"));
    expect(first.status).toBe(201);
    expect(sharedFakeFirestoreState.docs.has("captureOutbox/mail-a:task_received")).toBe(true);
    // Found in review: the email's own link is marked as emailed, so opening it proves the address; the link handed
    // to the browser, which anyone who typed the address holds, is not.
    const { verifyCaptureUploadToken } = await import("../utils/captureUploadToken");
    const tokenOf = (text: string) => /\/capture-upload\/([^\s"'<>?#]+)/.exec(text)?.[1] ?? "";
    const emailed = sharedFakeFirestoreState.docs.get("captureOutbox/mail-a:task_received") as { body: string };
    expect(verifyCaptureUploadToken(tokenOf(emailed.body))).toMatchObject({ requestId: "mail-a", scope: "owner", via: "email" });
    expect(verifyCaptureUploadToken(tokenOf(String((await first.json()).captureUrl)))).not.toHaveProperty("via");
    const body = site("mail-b", "Victim+b@site.test", { retryToken: "m".repeat(64) });
    const second = await started.post(body);
    expect(second.status).toBe(201);
    expect((await second.json()).captureUrl).toContain("/capture-upload/");
    expect(sharedFakeFirestoreState.docs.has("captureOutbox/mail-b:task_received")).toBe(false);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/mail-b")?.intake_message_suppression).toMatchObject({
      schema_version: "intake_message_suppression.v1", kind: "task_received", reason: "recipient_daily_limit" });
    // A retry is not a way around the cap.
    expect((await started.post(body)).status).toBe(200);
    expect(sharedFakeFirestoreState.docs.has("captureOutbox/mail-b:task_received")).toBe(false);
    await settle();
    expect(deliverIntakeOpsNoticeAtIntake).toHaveBeenCalledTimes(2);
  });

  it("withholds a robot team's confirmation past the global cap and records why", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT", "1");
    const started = await start(); server = started.server;
    expect((await started.post(robotTeam("team-a", "a@robots.test"))).status).toBe(201);
    expect((await started.post(robotTeam("team-b", "b@robots.test"))).status).toBe(201);
    await settle();
    expect(vi.mocked(sendEmail).mock.calls.map(([message]) => (message as { to: string }).to)).toEqual(["a@robots.test"]);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/team-b")?.intake_message_suppression)
      .toMatchObject({ kind: "confirmation", reason: "global_daily_limit" });
  });

  it("applies the same caps to the film-link handoff sent to a named filmer", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_PER_RECIPIENT_DAILY_LIMIT", "1");
    const started = await start(); server = started.server;
    expect((await started.post(site("film-a", "owner-a@site.test", { filmerContact: "floor@site.test" }))).status).toBe(201);
    expect((await started.post(site("film-b", "owner-b@site.test", { filmerContact: "floor@site.test" }))).status).toBe(201);
    await settle();
    expect(sendFilmLinkHandoff).toHaveBeenCalledTimes(1);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/film-b")?.filmer_handoff_suppression)
      .toMatchObject({ kind: "filmer_handoff", reason: "recipient_daily_limit" });
  });
});

// Stress test B-1, C-3, E-10 and I-5 (owner-approved, 2026-11-30): an address already proven on another of its jobs (that
// job's poster opened a link that went only to the address, or the job is saved to a verified account) passes the limits
// kept for one address: the 15-minute and daily posting limits and the daily first-email limit. The day's global limits
// still apply to everyone. Found by the keyed hash on the job (`poster_email_key`), never by the address.
describe("an address proven on another of its jobs", () => {
  // One address per case: the 15-minute limit on one address is held in the process across cases.
  let ADDRESS = "";
  let addresses = 0;
  beforeEach(() => { ADDRESS = `proven-${++addresses}@site.test`; });
  const seedJob = (id: string, extra: Record<string, unknown>) => sharedFakeFirestoreState.docs.set(`inboundRequests/${id}`, {
    requestId: id, request: { buyerType: "site_operator" }, poster_email_key: posterEmailKey(ADDRESS), ...extra });
  const emailProof = () => ({ poster_email_proof: { key: posterEmailKey(ADDRESS), proven_at_iso: "2026-11-29T10:00:00.000Z" } });
  const firstEmail = (id: string) => sharedFakeFirestoreState.docs.has(`captureOutbox/${id}:task_received`);

  it("its third job of a day gets its first email, and the per-email posting cap does not refuse it", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT", "2");
    seedJob("proven-earlier", emailProof());
    const started = await start(); server = started.server;
    const browser = await addressCookie(ADDRESS);
    for (const id of ["proven-1", "proven-2", "proven-3"]) {
      const response = await started.post(site(id, ADDRESS), undefined, browser);
      expect(response.status, id).toBe(201);
      expect(firstEmail(id), id).toBe(true);
      expect(sharedFakeFirestoreState.docs.get(`inboundRequests/${id}`)?.intake_message_suppression, id).toBeUndefined();
    }
  });

  it("a verified account's job proves its address too", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT", "2");
    seedJob("account-earlier", { account_owner_uid: "uid-site", poster_account_verified: true });
    const started = await start(); server = started.server;
    const browser = await addressCookie(ADDRESS);
    for (const id of ["account-1", "account-2", "account-3"]) {
      expect((await started.post(site(id, ADDRESS), undefined, browser)).status, id).toBe(201);
      expect(firstEmail(id), id).toBe(true);
    }
  });

  it("passes the 15-minute limit on one address", async () => {
    seedJob("burst-proven-earlier", emailProof());
    const started = await start(); server = started.server;
    const browser = await addressCookie(ADDRESS);
    for (const id of ["burst-proven-1", "burst-proven-2", "burst-proven-3", "burst-proven-4"])
      expect((await started.post(site(id, ADDRESS), undefined, browser)).status, id).toBe(201);
  });

  it("an unproven address is still held: a typed address, an unverified account, or a proof for another address", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT", "2");
    seedJob("typed-earlier", {});
    seedJob("unverified-earlier", { account_owner_uid: "uid-unverified" });
    seedJob("other-proof-earlier", { poster_email_proof: { key: posterEmailKey("other@site.test"), proven_at_iso: "2026-11-29T10:00:00.000Z" } });
    const started = await start(); server = started.server;
    expect((await started.post(site("unproven-1", ADDRESS))).status).toBe(201);
    expect((await started.post(site("unproven-2", ADDRESS))).status).toBe(201);
    expect(firstEmail("unproven-1")).toBe(true);
    expect(firstEmail("unproven-2")).toBe(true);
    const third = await started.post(site("unproven-3", ADDRESS));
    expect(third.status).toBe(429);
    expect((await third.json()).code).toBe("intake_email_daily_limit");
  });

  // Lead's review of B-1 (2026-11-30): the pass is for the address's owner, not for anyone who types it. A stranger typing
  // a proven address from a browser that never opened a link emailed to it is held by the per-address limits as before,
  // so it cannot send the site a job email after a job email; a mark made for another address does not count either.
  it("a stranger typing a proven address, from a browser that never opened its email, is held like any address", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT", "2");
    seedJob("stranger-earlier", emailProof());
    const started = await start(); server = started.server;
    const otherMark = await addressCookie("someone-else@site.test");
    expect((await started.post(site("stranger-1", ADDRESS))).status).toBe(201);
    expect((await started.post(site("stranger-2", ADDRESS), undefined, otherMark)).status).toBe(201);
    expect(firstEmail("stranger-1")).toBe(true);
    expect(firstEmail("stranger-2")).toBe(true);
    const third = await started.post(site("stranger-3", ADDRESS));
    expect(third.status).toBe(429);
    expect(counter("intake_global")).toEqual([]);
  });

  it("an unproven address's third job of a day still gets no first email", async () => {
    seedJob("typed-only", {});
    const started = await start(); server = started.server;
    for (const id of ["typed-1", "typed-2", "typed-3"]) expect((await started.post(site(id, ADDRESS))).status, id).toBe(201);
    expect(firstEmail("typed-3")).toBe(false);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/typed-3")?.intake_message_suppression)
      .toMatchObject({ kind: "task_received", reason: "recipient_daily_limit" });
  });

  it("the day's global email limit and the intake's kill switch still apply to a proven address", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT", "1");
    seedJob("global-earlier", emailProof());
    const started = await start(); server = started.server;
    const browser = await addressCookie(ADDRESS);
    expect((await started.post(site("global-1", ADDRESS), undefined, browser)).status).toBe(201);
    expect((await started.post(site("global-2", ADDRESS), undefined, browser)).status).toBe(201);
    expect(firstEmail("global-1")).toBe(true);
    expect(firstEmail("global-2")).toBe(false);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/global-2")?.intake_message_suppression)
      .toMatchObject({ reason: "global_daily_limit" });
    // A positive value caps nothing (owner, 2026-12-02); 0 closes intake for this address too.
    vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "2");
    expect((await started.post(site("global-3", ADDRESS), undefined, browser)).status).toBe(201);
    vi.stubEnv("BLUEPRINT_INTAKE_DAILY_LIMIT", "0");
    const refused = await started.post(site("global-4", ADDRESS), undefined, browser);
    expect(refused.status).toBe(429);
    expect((await refused.json()).code).toBe("intake_global_daily_limit");
  });
});
