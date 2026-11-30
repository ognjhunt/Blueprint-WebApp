// @vitest-environment node
/**
 * A site that never opens its first email is told once more (stress test X-1, owner-approved 2026-11-30), OFFLINE: the
 * real intake route, the reminder sweep and the outbox's check at dispatch, against the fake Firestore; no email is sent.
 *
 * - The first email of a guest's described job says what it is for in its subject ("One step left: put your job in front
 *   of companies") and, first, that the job is not in front of companies until its link is opened.
 * - If the poster has not opened it 24 hours after posting, one reminder goes: one only, idempotent, skipped when the
 *   poster is proven, the job withdrawn or deleted, or it is an internal test job, and bounded by the limits one address
 *   has. A reminder still queued when the poster opens the link is cancelled when it would go.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { TASK_CONFIRMATION_VERSION } from "../../client/src/lib/taskConfirmationStatement";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  return {
    default: { firestore: { FieldValue: {
      serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE, arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items),
    } } },
    dbAdmin: sharedFakeFirestore, storageAdmin: null, authAdmin: null,
  };
});
vi.mock("../utils/field-encryption", () => ({
  encryptInboundRequestForStorage: vi.fn(async (record: unknown) => record),
  encryptFieldValue: vi.fn(async (value: unknown) => value),
  decryptFieldValue: vi.fn(async (value: unknown) => value),
}));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/slack", () => ({ notifySlackInboundRequest: vi.fn(async () => undefined) }));
vi.mock("../utils/rate-limit-redis", () => ({ getRateLimitRedisClient: () => null, createRateLimitRedisStore: () => null }));
vi.mock("../utils/inboundRequestStats", () => ({ incrementInboundRequestStats: vi.fn(async () => undefined) }));
vi.mock("../utils/intakeOpsNotice", () => ({
  initialIntakeOpsNotice: vi.fn(() => ({ status: "pending" })),
  deliverIntakeOpsNoticeAtIntake: vi.fn(async () => ({ channels: { slack: "skipped" } })),
}));
vi.mock("../utils/jobAutoSend", () => ({ sendJobToCompaniesIfListed: vi.fn(async () => null), anyCompanyMaySeeJobs: vi.fn(async () => true) }));

const { submitInboundRequest } = await import("../routes/inbound-request");
const { resetSiteLinkEmailLimitForTests, SITE_LINK_EMAILS_PER_HOUR, takeSiteLinkEmail } = await import("../utils/siteLinkEmailLimit");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");
const { posterEmailKey } = await import("../utils/sitePoster");

const CLEAN = "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.";
const HOUR = 60 * 60 * 1000;
let ip = 0;
function described(requestId: string, email: string) {
  return {
    requestId, retryToken: `${requestId}-retry-token-0123456789abcdef`, firstName: "", lastName: "", email, roleTitle: "Site operator",
    buyerType: "site_operator", accountSignup: false, acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION,
    requestedLanes: [], siteName: "Columbus, Ohio", siteLocation: "Columbus, Ohio", taskStatement: CLEAN, taskDescription: CLEAN,
    taskConfirmation: { granted: true, statementVersion: TASK_CONFIRMATION_VERSION }, siteTaskGates: {}, siteTaskSpec: {},
    captureMode: "self_capture", captureRegion: "us", hasExistingFootage: false, descriptionOnly: true,
    descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" }, consentAttestation: null,
    context: { sourcePageUrl: "https://tryblueprint.io/contact/site-operator" },
  };
}

let server: Server | undefined;
async function start() {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json());
  app.post("/", (req, res, next) => {
    if (req.header("x-test-verified")) res.locals.workspaceIntake = { account_owner_uid: "site-uid", poster_account_verified: true,
      workspace_task: { archived: false, paused: false } };
    void submitInboundRequest(req, res).catch(next);
  });
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server did not bind");
  return (body: unknown, verified = false) => fetch(`http://127.0.0.1:${address.port}/`, { method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${++ip}`, ...(verified ? { "x-test-verified": "1" } : {}) },
    body: JSON.stringify(body) });
}
const row = (key: string) => state.docs.get(`captureOutbox/${key}`) as Record<string, any> | undefined;
const job = (id: string) => state.docs.get(`inboundRequests/${id}`) as Record<string, any>;
const reminders = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }))
  .filter(entry => entry.kind === "job_link_reminder");
/** Post a guest's described job and return its id; the job's reminder clock is the moment it was posted. */
async function postGuest(id: string, email = `${id}@site.test`) {
  const post = await start();
  expect((await post(described(id, email))).status).toBe(201);
  return id;
}
const sweep = async (atMs: number) => (await import("../utils/jobLinkReminder")).sweepJobLinkReminders(atMs);

beforeEach(() => {
  state.docs.clear();
  vi.clearAllMocks();
  resetSiteLinkEmailLimitForTests();
  __resetDurableDailyCapsForTests();
});
afterEach(async () => {
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  server = undefined;
});

describe("the first email of a guest's described job", () => {
  it("says in its subject what it is for, and first that the job is not in front of companies until the link is opened", async () => {
    await postGuest("first-guest");
    const first = row("first-guest:task_received")!;
    expect(first.subject).toBe("One step left: put your job in front of companies");
    // It opens with its 6-digit code (S-2) and the link (owner, 2026-11-30; S2-2, X2-9), then says the job is not in front
    // of companies until the link is opened; the job holds only the code's keyed hash.
    const [codeLine, , link, , waitingLine] = String(first.body).split("\n");
    expect(codeLine).toMatch(/^Your code: \d{3} \d{3}\. Enter it where you posted your job, or open your job from this link:$/);
    expect(link).toMatch(/\/capture-upload\//);
    expect(waitingLine).toBe("Your job is not in front of deployment companies until you open the link above.");
    const code = (/^Your code: (\d{3}) (\d{3})\./.exec(first.body) ?? []).slice(1).join("");
    expect(code).toMatch(/^\d{6}$/);
    expect(job("first-guest").poster_email_codes).toEqual([{ h: expect.stringMatching(/^[a-f0-9]{64}$/), exp_ms: expect.any(Number) }]);
    expect(JSON.stringify(job("first-guest"))).not.toContain(code);
    // The job carries its reminder's clock: 24 hours after posting.
    const due = job("first-guest").job_link_reminder_due_at_ms;
    expect(typeof due).toBe("number");
    expect(Math.abs(due - (Date.now() + 24 * HOUR))).toBeLessThan(60_000);
  });

  it("a verified signed-in poster's job is posted already: its email keeps its subject, and no reminder is owed", async () => {
    const post = await start();
    expect((await post(described("first-verified", "first-verified@site.test"), true)).status).toBe(201);
    expect(row("first-verified:task_received")!.subject).toBe("Your Blueprint job link");
    // A job proven by its verified account needs no code.
    expect(row("first-verified:task_received")!.body).not.toMatch(/enter this code|Your code/);
    expect(job("first-verified")).not.toHaveProperty("poster_email_codes");
    expect(job("first-verified")).not.toHaveProperty("job_link_reminder_due_at_ms");
  });
});

describe("one reminder, 24 hours after posting, while the poster has not opened the link", () => {
  it("goes once, to the job's address, with the job's emailed link; not before 24 hours and never twice", async () => {
    const id = await postGuest("remind-once");
    const due = job(id).job_link_reminder_due_at_ms as number;
    expect((await sweep(due - 60_000)).queued).toBe(0);
    expect(reminders()).toEqual([]);
    expect((await sweep(due + 1)).queued).toBe(1);
    const [reminder] = reminders();
    expect(reminder).toMatchObject({ key: `${id}:job_link_reminder`, to: `${id}@site.test`, kind: "job_link_reminder",
      subject: "Your job is not in front of companies yet" });
    expect(reminder.body).toContain("Open your job from the link below to put it in front of approved deployment companies. Nothing is shared until you do.");
    // With its own 6-digit code (S-2); the first email's ended 24 hours after posting, so only the new one is kept.
    expect(reminder.body).toMatch(/enter this code: \d{6}\./);
    expect(job(id).poster_email_codes).toEqual([{ h: expect.stringMatching(/^[a-f0-9]{64}$/), exp_ms: due + 1 + 24 * HOUR }]);
    const token = /\/capture-upload\/([A-Za-z0-9_-]+)\./.exec(reminder.body)?.[1] ?? "";
    expect(JSON.parse(Buffer.from(token, "base64url").toString("utf8"))).toMatchObject({ requestId: id, scope: "owner", via: "email" });
    expect(job(id)).not.toHaveProperty("job_link_reminder_due_at_ms");
    expect(job(id).job_link_reminder).toMatchObject({ queued_at_iso: expect.any(String) });
    // Idempotent: a later pass, or the same job seen again, queues nothing more.
    expect((await sweep(due + 2 * HOUR)).queued).toBe(0);
    state.docs.set(`inboundRequests/${id}`, { ...job(id), job_link_reminder_due_at_ms: due });
    expect((await sweep(due + 3 * HOUR)).queued).toBe(0);
    expect(reminders()).toHaveLength(1);
  });

  it("is skipped for a proven poster, a withdrawn job, a deleted job and an internal test job", async () => {
    const ids = ["skip-proven", "skip-withdrawn", "skip-deleted", "skip-test"];
    for (const id of ids) await postGuest(id);
    const due = job(ids[0]).job_link_reminder_due_at_ms as number;
    state.docs.set("inboundRequests/skip-proven", { ...job("skip-proven"),
      poster_email_proof: { key: posterEmailKey("skip-proven@site.test"), proven_at_iso: new Date().toISOString() } });
    state.docs.set("inboundRequests/skip-withdrawn", { ...job("skip-withdrawn"), capture_withdrawal: { withdrawn_at_iso: new Date().toISOString() } });
    state.docs.delete("inboundRequests/skip-deleted");
    state.docs.set("inboundRequests/skip-test", { ...job("skip-test"), internal_test: { label: "test", created_at_iso: new Date().toISOString() } });
    expect((await sweep(due + 2 * HOUR)).queued).toBe(0);
    expect(reminders()).toEqual([]);
    for (const id of ["skip-proven", "skip-withdrawn", "skip-test"]) expect(job(id)).not.toHaveProperty("job_link_reminder_due_at_ms");
  });

  it("is bounded by the limits one address has: held back, it waits, and goes once the address may get an email", async () => {
    const id = await postGuest("remind-held");
    const due = job(id).job_link_reminder_due_at_ms as number;
    for (let n = 0; n < SITE_LINK_EMAILS_PER_HOUR; n += 1) expect(await takeSiteLinkEmail(`${id}@site.test`)).not.toBeNull();
    expect((await sweep(due + 1)).queued).toBe(0);
    expect(reminders()).toEqual([]);
    expect(job(id).job_link_reminder_due_at_ms).toBeGreaterThan(due);
    resetSiteLinkEmailLimitForTests();
    expect((await sweep(job(id).job_link_reminder_due_at_ms + 1)).queued).toBe(1);
  });

  // X2-2 (owner-approved 2026-11-30): the tab of a job whose first email was held offers no 6-digit code, since none was
  // sent; the reminder carries one, so once it is queued the job no longer reads as held.
  it("a third job of the day, whose first email was held, no longer reads as held once its reminder is queued", async () => {
    const email = "three-jobs@site.test";
    for (const id of ["day-one", "day-two", "day-three"]) await postGuest(id, email);
    expect(row("day-three:task_received")).toBeUndefined();
    expect(job("day-three").intake_message_suppression).toMatchObject({ kind: "task_received", reason: "recipient_daily_limit" });
    expect(job("day-three")).not.toHaveProperty("poster_email_codes");
    // The next day the address may get an email again.
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_PER_RECIPIENT_DAILY_LIMIT", "20");
    await sweep((job("day-three").job_link_reminder_due_at_ms as number) + 1);
    expect(reminders().map(entry => entry.key)).toContain("day-three:job_link_reminder");
    expect(job("day-three")).not.toHaveProperty("intake_message_suppression");
    expect(job("day-three").poster_email_codes).toHaveLength(1);
    vi.unstubAllEnvs();
  });

  it("a reminder still queued when the poster opens the link is cancelled when it would go", async () => {
    const id = await postGuest("remind-cancel");
    await sweep((job(id).job_link_reminder_due_at_ms as number) + 1);
    const [reminder] = reminders();
    const { taskLifecycleNotificationIsCurrent } = await import("../utils/taskLifecycleNotificationAuthority");
    expect(await taskLifecycleNotificationIsCurrent(reminder as never)).toBe(true);
    state.docs.set(`inboundRequests/${id}`, { ...job(id), poster_email_proof: { key: posterEmailKey(`${id}@site.test`),
      proven_at_iso: new Date().toISOString() } });
    expect(await taskLifecycleNotificationIsCurrent(reminder as never)).toBe(false);
  });
});
