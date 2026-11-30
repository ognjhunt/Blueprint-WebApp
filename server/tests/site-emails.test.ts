// @vitest-environment node
/**
 * The emails the one job needs, and nothing else (owner, 2026-11-19: 43 kinds down to the ones the job needs). A site
 * hears when its job is received (with its link), sent to companies, answered and introduced; everything else is on
 * its job page. A row of a retired kind queued before then is cancelled at dispatch, never sent.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", () => ({ decryptFieldValue: vi.fn(async (value: string) => value.replace(/^encrypted:/, "")) }));
const send = vi.hoisted(() => vi.fn());
vi.mock("../utils/email", () => ({ sendEmail: send }));

const { enqueueTaskLifecycleNotification, buildTaskLifecycleNotification, SHARING_AND_HOW_TO_STOP } = await import("../utils/taskLifecycleNotifications");
const { RETIRED_KINDS, deliverOutbox } = await import("../utils/captureOutbox");

beforeEach(() => {
  sharedFakeFirestoreState.docs.clear();
  sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { contact: { email: "encrypted:owner@example.com" },
    request: { buyerType: "site_operator", consent_attestation: { granted: true, statement_version: "2026-11-12.v4",
      recorded_at_iso: "2026-11-12T00:00:00Z" } } });
  send.mockReset().mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
});

describe("the site's emails", () => {
  it("puts the private job link in the first email, once", async () => {
    expect((await enqueueTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received" })).enqueued).toBe(true);
    expect((await enqueueTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received" })).enqueued).toBe(false);
    const row = sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received") as Record<string, string>;
    expect(row).toMatchObject({ to: "owner@example.com", kind: "task_received", subject: "Your Blueprint job link" });
    // A video is optional (owner, 2026-11-29): this job (a video job's statement, no video yet) is not told one is required.
    expect(row.body).toMatch(/^Your job link is ready\.\n\nUse the link to add your video or check your upload\./);
    expect(row.body).toMatch(/\/capture-upload\//);
    await deliverOutbox();
    expect(send).toHaveBeenCalledTimes(1);
  });

  // Decision 12 (launch copy, v-B-005): a site outside the US can save its job but may not send a video yet, so its
  // first email does not ask for one. A missing or unreadable region keeps the usual words.
  it("does not ask a site outside the US for a video, and says so the way its done screen does", async () => {
    (sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, any>).request.capture_region = "non_us";
    expect((await enqueueTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received" })).enqueued).toBe(true);
    const row = sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received") as Record<string, string>;
    // J-10 (stress test 2026-11-29): its job is saved and never listed, so the email says that, once, and nothing of a video.
    expect(row.body).toMatch(/^Your job is saved\.\n\nDeployment companies can't see your job: for now we list only jobs from sites in the United States\. This link opens your job without a password, so please don't forward it\.\n\nOpen your job:\nhttps:\/\/\S+\/capture-upload\//);
    expect(row.body).not.toMatch(/video/i);
    expect(row.body).not.toMatch(/A video is required/);
    for (const captureRegion of ["us", null, "encrypted:abc"]) {
      expect(buildTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received", to: "owner@example.com", captureRegion })
        .body).toMatch(/^Your job link is ready\.\n\nUse the link to add your video or check your upload\./);
    }
  });

  it("queues nothing without an owner contact, or once the site withdrew, and cancels a queued one after a withdrawal", async () => {
    sharedFakeFirestoreState.docs.set("inboundRequests/req-2", { contact: {} });
    await expect(enqueueTaskLifecycleNotification({ requestId: "req-2", milestone: "task_received" }))
      .resolves.toEqual({ enqueued: false, reason: "contact_missing" });
    await enqueueTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received" });
    (sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, unknown>).consent_revoked = true;
    await deliverOutbox();
    expect(send).not.toHaveBeenCalled();
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received")).toMatchObject({ status: "cancelled" });
    await expect(enqueueTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received" }))
      .resolves.toEqual({ enqueued: false, reason: "consent_withdrawn" });
  });

  // The job link email says what "Your job is posted" said, so that email is no longer sent (ledger AL38).
  it("says in the job link email where the job goes once the video is in, what is never shared and how to stop", () => {
    const message = buildTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received", to: "owner@example.com" });
    expect(message).toMatchObject({ kind: "task_received", subject: "Your Blueprint job link" });
    // Changed on purpose 2026-11-27 (outreach audit D6): with whether a company is approved not read, the words are true
    // either way; the enqueue path reads it and says which (task-received-video-in.test.ts, outreach-site-journey-proof).
    expect(SHARING_AND_HOW_TO_STOP).toBe("Once your video is in, your job goes to the deployment companies we have approved. "
      + "Your job page shows when one can see it. We don't share "
      + "your name, address or contact details with a deployment company unless you ask for an introduction to it. To stop, "
      + "open your job page and withdraw your job there. It then leaves every company's view at once, and each company it "
      + "was sent to is asked to delete any copy it saved.");
    expect(message.body).toContain(SHARING_AND_HOW_TO_STOP);
    // A site outside the approved region shares nothing, so its email says nothing about sharing.
    const outside = buildTaskLifecycleNotification({ requestId: "req-1", milestone: "task_received", to: "owner@example.com",
      captureRegion: "non_us" });
    expect(outside.body).not.toContain("approved deployment companies");
  });

  // X-2 (owner-approved 2026-11-30): the subject says what the answer is, still never the company.
  it("names a company's answer by what it is, never the company", () => {
    const subjectOf = (state: "interested" | "needs_something" | "declined" | "tested_can_do") => buildTaskLifecycleNotification({
      requestId: "req-1", milestone: "company_answered", to: "owner@example.com", eventId: `c1-${state}`, companyAnswerState: state }).subject;
    expect(subjectOf("interested")).toBe("A deployment company applied to your job");
    expect(subjectOf("needs_something")).toBe("A deployment company asked a question about your job");
    expect(subjectOf("declined")).toBe("A deployment company said your job is not a fit");
    expect(subjectOf("tested_can_do")).toBe('A deployment company answered "Tested it: can do" about your job');
    expect(() => buildTaskLifecycleNotification({ requestId: "req-1", milestone: "company_answered", to: "x@example.com",
      companyAnswerState: "bogus" as never })).toThrow("company_answer_state_invalid");
  });
});

describe("the retired emails", () => {
  it("never sends a row of a retired kind queued before the cut", async () => {
    for (const kind of ["video_received", "scene_ready", "answer_ready", "preparation_ended", "scene_outcome", "listing_live",
      "video_too_large", "screening_not_now", "robot_team_access_received", "robot_team_access_not_yet"]) {
      expect(RETIRED_KINDS.has(kind)).toBe(true);
      sharedFakeFirestoreState.docs.set(`captureOutbox/req-1:${kind}`, { idempotencyKey: `req-1:${kind}`, requestId: "req-1", kind,
        to: "owner@example.com", subject: "s", body: "b", replyTo: null, status: "pending", attempts: 0, createdAtIso: "2026-11-18T00:00:00Z",
        sentAtIso: null, lastError: null });
    }
    await deliverOutbox({ limit: 20 });
    expect(send).not.toHaveBeenCalled();
    for (const [path, row] of sharedFakeFirestoreState.docs) if (path.startsWith("captureOutbox/req-1:"))
      expect(row).toMatchObject({ status: "cancelled", attempts: 0 });
  });
});
