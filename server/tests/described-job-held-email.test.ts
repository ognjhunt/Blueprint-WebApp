// @vitest-environment node
/**
 * The job link email of a described job whose sentence is held (`describedJobSentenceHold`: a phone number, an email
 * address, a link or a street address in it; stress test 2026-11-29, lane B). Such a job is not posted whatever its
 * poster does, until the sentence is reworded on its page, so the email must not say "Your job is posted" or that
 * opening the link puts it in front of companies: it says to reword it, in the job page's own words (`REWORD_LINE`).
 * OFFLINE: the real intake route against the fake Firestore.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import { TASK_CONFIRMATION_VERSION } from "../../client/src/lib/taskConfirmationStatement";
import { REWORD_LINE } from "../../client/src/components/site/DescribedJob";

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
  decryptFieldValue: vi.fn(async (value: unknown) => value),
}));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true })) }));
vi.mock("../utils/slack", () => ({ notifySlackInboundRequest: vi.fn(async () => undefined) }));
vi.mock("../utils/rate-limit-redis", () => ({ getRateLimitRedisClient: () => null }));
vi.mock("../utils/inboundRequestStats", () => ({ incrementInboundRequestStats: vi.fn(async () => undefined) }));
vi.mock("../utils/intakeOpsNotice", () => ({
  initialIntakeOpsNotice: vi.fn(() => ({ status: "pending" })),
  deliverIntakeOpsNoticeAtIntake: vi.fn(async () => ({ channels: { slack: "skipped" } })),
}));
vi.mock("../utils/jobAutoSend", () => ({ sendJobToCompaniesIfListed: vi.fn(async () => null), anyCompanyMaySeeJobs: vi.fn(async () => true) }));

const { submitInboundRequest } = await import("../routes/inbound-request");
const { enqueueTaskLifecycleNotification } = await import("../utils/taskLifecycleNotifications");

const HELD = "Move each carton from the conveyor to the cart; call 614 555 0134 to arrange a look.";
const CLEAN = "Move each sealed carton from the end of the conveyor onto the pallet by the dock door.";
let ip = 0;
function described(requestId: string, email: string, task: string) {
  return {
    requestId, retryToken: `${requestId}-retry-token-0123456789abcdef`, firstName: "", lastName: "", email, roleTitle: "Site operator",
    buyerType: "site_operator", accountSignup: false, acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION,
    requestedLanes: [], siteName: "Columbus, Ohio", siteLocation: "Columbus, Ohio", taskStatement: task, taskDescription: task,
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
    // A signed-in poster whose email is verified, as `/api/workspace/capture-start` marks it.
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
const firstEmail = (requestId: string) => sharedFakeFirestoreState.docs.get(`captureOutbox/${requestId}:task_received`) as { body: string } | undefined;

beforeEach(() => { sharedFakeFirestoreState.docs.clear(); vi.clearAllMocks(); });
afterEach(async () => {
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  server = undefined;
});

describe("the job link email of a described job whose sentence is held", () => {
  it("a guest's: says to reword the job, never that opening the link puts it in front of companies", async () => {
    const post = await start();
    expect((await post(described("held-guest", "held-guest@site.test", HELD))).status).toBe(201);
    const body = firstEmail("held-guest")?.body ?? "";
    expect(body).toContain(REWORD_LINE);
    expect(body).not.toContain("put it in front of approved deployment companies");
    expect(body).not.toContain("Your job is posted");
    expect(body).toMatch(/\/capture-upload\//);
  });

  it("a verified signed-in poster's: never 'Your job is posted' while it is held", async () => {
    const post = await start();
    expect((await post(described("held-verified", "held-verified@site.test", HELD), true)).status).toBe(201);
    const body = firstEmail("held-verified")?.body ?? "";
    expect(body).not.toContain("Your job is posted");
    expect(body).toContain(REWORD_LINE);
  });

  it("a sentence that passes keeps the words it had: posted, or the one step left", async () => {
    const post = await start();
    expect((await post(described("clean-guest", "clean-guest@site.test", CLEAN))).status).toBe(201);
    expect((await post(described("clean-verified", "clean-verified@site.test", CLEAN), true)).status).toBe(201);
    expect(firstEmail("clean-guest")?.body).toContain("Your job is not in front of deployment companies until you open the link");
    expect(firstEmail("clean-guest")?.body).not.toContain("Open your job from this link to put it in front");
    expect(firstEmail("clean-verified")?.body).toContain("Your job is posted.");
    for (const id of ["clean-guest", "clean-verified"]) expect(firstEmail(id)?.body).not.toContain(REWORD_LINE);
  });

  it("the repaired email (a retried submission) reads the job's own sentence the same way", async () => {
    const post = await start();
    expect((await post(described("held-repair", "held-repair@site.test", HELD))).status).toBe(201);
    sharedFakeFirestoreState.docs.delete("captureOutbox/held-repair:task_received");
    expect((await enqueueTaskLifecycleNotification({ requestId: "held-repair", milestone: "task_received" })).enqueued).toBe(true);
    const body = firstEmail("held-repair")?.body ?? "";
    expect(body).toContain(REWORD_LINE);
    expect(body).not.toContain("put it in front of approved deployment companies");
  });
});
