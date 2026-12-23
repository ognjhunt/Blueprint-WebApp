// @vitest-environment node
/**
 * A message that is not lost because the request that triggered it succeeded.
 *
 * Every automation on the intake path is fire-and-forget, so the failure the
 * audit named is live: the state write lands, the send is lost, and there is
 * nothing to retry from. The outbox writes the intent durably and delivers
 * separately. These tests pin the two properties that make it worth having:
 * enqueuing twice is one message, and a failed send retries after a backoff
 * rather than forever or never. capture-outbox-retry.test.ts drives the retry
 * schedule, the provider idempotency window and the alerts over hours.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sharedFakeFirestore as db, sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { createAutomationLeaderLease } from "../utils/automationLeaderLease";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "../utils/emailLayout";

const sendEmailMock = vi.fn();
const noticeAuth = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return {
    default: {
      firestore: {
        FieldValue: {
          serverTimestamp: () => "SERVER_TIMESTAMP",
          delete: () => FAKE_FIELD_DELETE,
        },
      },
    },
    dbAdmin: sharedFakeFirestore,
    authAdmin: noticeAuth,
  };
});

vi.mock("../logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("../utils/email", () => ({ sendEmail: sendEmailMock }));

const { deliverOutbox, enqueueOutbox, outboxSendIdentity, reconcileOutboxDeliveries, startOutboxPump } = await import("../utils/captureOutbox");
const { enqueueAccountNotice, assessAccountNoticeRecipient, renderAccountNotice } = await import("../utils/accountNotice");
const { providerIdempotencyKey } = await import("../utils/captureOutboxRetry");

function entry(overrides: Record<string, unknown> = {}) {
  return {
    idempotencyKey: "req-1:task_received",
    requestId: "req-1",
    kind: "task_received" as const,
    to: "ops@acme.example",
    subject: "s",
    body: "b",
    ...overrides,
  };
}

describe("account notices use authoritative account eligibility", () => {
  const notice = { noticeId: "example-policy-v1", subject: "Fullshift account update", body: "Hi,\n\nRead the update:\nhttps://tryblueprint.io/terms\n\n— The Fullshift team",
    eligibility: { audience: { kind: "existing_accounts" as const, createdBefore: "2026-10-14T00:00:00Z" },
      reason: "Service change for existing account holders", evidenceRef: "synthetic:reviewed-policy", emailVerification: "not_required" as const, includeDisabledAccounts: false, exclusions: [] } };
  const account = { uid: "account-1", email: "ACCOUNT@example.invalid", emailVerified: false, disabled: false, metadata: { creationTime: "2025-01-01T00:00:00Z" } };
  const recipient = () => assessAccountNoticeRecipient(notice, account.uid, account as any);
  beforeEach(() => noticeAuth.getUser.mockReset().mockResolvedValue(account));

  it("delivers the reviewed account address once with the same hello identity and branding", async () => {
    const preview = renderAccountNotice(notice, recipient());
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted-notice" });
    const queued = await enqueueAccountNotice(notice, recipient());
    expect(queued).toMatchObject({ enqueued: true, status: "pending" });
    expect(await enqueueAccountNotice(notice, recipient())).toMatchObject({ enqueued: false, status: "pending" });
    await deliverOutbox(); await deliverOutbox();
    // The reviewed preview, plus the provider idempotency key of this row.
    expect(sendEmailMock).toHaveBeenCalledExactlyOnceWith({ ...preview, idempotencyKey: providerIdempotencyKey(queued.idempotencyKey) });
    expect(preview).toMatchObject({ fromEmail: "hello@tryblueprint.io", fromName: CUSTOMER_JOB_EMAIL_IDENTITY.fromName, replyTo: "hello@tryblueprint.io" });
    expect(preview.html).toContain('src="https://tryblueprint.io/brand/email-mark-2026-12-14f.png"');
    // Sent, the row holds no address or message; asking again for the same notice still finds it, not a conflict.
    expect(await enqueueAccountNotice(notice, recipient())).toMatchObject({ enqueued: false, status: "sent" });
    // A changed subject or body under the same sent notice id is still a conflict, through the kept message digest.
    await expect(enqueueAccountNotice({ ...notice, body: "Changed copy" }, recipient())).rejects.toThrow("account_notice_id_conflict");
    await expect(enqueueAccountNotice({ ...notice, subject: "Changed subject" }, recipient())).rejects.toThrow("account_notice_id_conflict");
  });

  it("rejects changed copy or policy under an existing key, including reconstructed Firestore maps", async () => {
    const queued = await enqueueAccountNotice(notice, recipient());
    const stored = sharedFakeFirestoreState.docs.get(`captureOutbox/${queued.idempotencyKey}`)!;
    stored.accountNotice = JSON.parse(JSON.stringify(stored.accountNotice));
    expect(await enqueueAccountNotice(notice, recipient())).toMatchObject({ enqueued: false });
    await expect(enqueueAccountNotice({ ...notice, body: "Changed copy" }, recipient())).rejects.toThrow("account_notice_id_conflict");
    await expect(enqueueAccountNotice({ ...notice, eligibility: { ...notice.eligibility, evidenceRef: "synthetic:other-scope" } }, recipient())).rejects.toThrow("account_notice_id_conflict");
    expect(stored.body).toBe(notice.body);
  });

  it("holds a changed account email at enqueue and at dispatch without an attempt or send", async () => {
    const reviewed = recipient();
    noticeAuth.getUser.mockResolvedValue({ ...account, email: "changed@example.invalid" });
    await expect(enqueueAccountNotice(notice, reviewed)).rejects.toThrow("account_notice_recipient_review_required");
    noticeAuth.getUser.mockResolvedValue(account);
    const queued = await enqueueAccountNotice(notice, reviewed);
    noticeAuth.getUser.mockResolvedValue({ ...account, email: "changed@example.invalid" });
    await deliverOutbox();
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(sharedFakeFirestoreState.docs.get(`captureOutbox/${queued.idempotencyKey}`)).toMatchObject({ status: "review_required", attempts: 0, lastError: "account_notice_identity_changed" });
  });

  it.each(["legacy", "deleted", "recreated", "lookup_failure"])("holds %s provenance without mailing", async mode => {
    const queued = await enqueueAccountNotice(notice, recipient());
    const stored = sharedFakeFirestoreState.docs.get(`captureOutbox/${queued.idempotencyKey}`)!;
    if (mode === "legacy") delete stored.accountNotice;
    else if (mode === "recreated") noticeAuth.getUser.mockResolvedValue({ ...account, metadata: { creationTime: "2026-01-01T00:00:00Z" } });
    else noticeAuth.getUser.mockRejectedValue(new Error(mode));
    await deliverOutbox();
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(sharedFakeFirestoreState.docs.get(`captureOutbox/${queued.idempotencyKey}`)).toMatchObject({ status: "review_required", attempts: 0 });
  });

  it("rejects manual recipient/sender/HTML overrides before enqueue", async () => {
    for (const override of [{ to: "unlinked@example.invalid" }, { fromEmail: "nijel@tryblueprint.io" }, { html: "<p>bare</p>" }, { replyTo: "nijel@tryblueprint.io" }])
      await expect(enqueueAccountNotice({ ...notice, ...override }, recipient())).rejects.toThrow();
    expect(noticeAuth.getUser).not.toHaveBeenCalled();
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers(); });

/** Move the clock without touching timers: the next try of a row is due by wall time. */
function later(ms: number) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + ms);
}

beforeEach(() => {
  vi.stubEnv("IS_PULL_REQUEST", "false");
  sharedFakeFirestoreState.docs.clear();
  sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { request: { consent_attestation: {
    granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-01-01T00:00:00Z",
  } } });
  sendEmailMock.mockReset();
});

describe("enqueuing is idempotent", () => {
  it("writes one row for the same key, however many times it is asked", async () => {
    expect((await enqueueOutbox(entry())).enqueued).toBe(true);
    expect((await enqueueOutbox(entry())).enqueued).toBe(false);
    expect((await enqueueOutbox(entry())).enqueued).toBe(false);

    const rows = [...sharedFakeFirestoreState.docs.keys()].filter((key) =>
      key.startsWith("captureOutbox/"),
    );
    expect(rows).toHaveLength(1);
  });

  it("keeps different events for one request as separate rows", async () => {
    await enqueueOutbox(entry({ idempotencyKey: "req-1:task_received", kind: "task_received" }));
    await enqueueOutbox(entry({ idempotencyKey: "req-1:coverage_shortfall", kind: "coverage_shortfall" }));

    const rows = [...sharedFakeFirestoreState.docs.keys()].filter((key) =>
      key.startsWith("captureOutbox/"),
    );
    expect(rows).toHaveLength(2);
  });
});

describe("delivery sends what is pending, once", () => {
  it("a Render preview neither claims pending customer mail nor starts the pump", async () => {
    await enqueueOutbox(entry());
    const before = structuredClone([...sharedFakeFirestoreState.docs]);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    const timer = vi.spyOn(globalThis, "setInterval");
    expect(await deliverOutbox()).toEqual({ examined: 0, sent: 0, failed: 0, exhausted: 0 });
    startOutboxPump()();
    expect(timer).not.toHaveBeenCalled();
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect([...sharedFakeFirestoreState.docs]).toEqual(before);
  });

  it("retains the requested sender and exact process revision with the provider receipt", async () => {
    vi.stubEnv("RENDER_GIT_COMMIT", "a".repeat(40));
    vi.stubEnv("RENDER_SERVICE_ID", "srv-production");
    vi.stubEnv("RENDER_INSTANCE_ID", "srv-production-instance");
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
    await enqueueOutbox(entry());
    await deliverOutbox();
    const runtime = { revision: "a".repeat(40), serviceId: "srv-production", instanceId: "srv-production-instance" };
    const requestedSender = { fromEmail: "hello@tryblueprint.io", fromName: CUSTOMER_JOB_EMAIL_IDENTITY.fromName, replyTo: "hello@tryblueprint.io" };
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received")).toMatchObject({ deliveryRuntime: runtime, requestedSender });
    const receipts = [...sharedFakeFirestoreState.docs.entries()].filter(([key]) => key.includes("/deliveryReceipts/"));
    expect(receipts).toHaveLength(1);
    expect(receipts[0][1]).toMatchObject({ runtime, requestedSender, messageId: "accepted" });
  });
  it("delivers one queued message through a lease quota outage, takeover and recovery", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = createAutomationLeaderLease({ instanceId: "first", now: Date.now });
    const standby = createAutomationLeaderLease({ instanceId: "standby", now: Date.now });
    expect(await first.tick()).toBe(true);
    await enqueueOutbox(entry());
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted-after-takeover" });

    vi.spyOn(db, "runTransaction").mockRejectedValueOnce(Object.assign(new Error("RESOURCE_EXHAUSTED"), { code: 8 }));
    expect(await first.tick()).toBe(false);
    expect(await standby.tick()).toBe(false);
    expect(sendEmailMock).not.toHaveBeenCalled();

    vi.setSystemTime(Date.now() + 120_001);
    expect(await standby.tick()).toBe(true);
    await deliverOutbox();
    vi.setSystemTime(Date.now() + 180_000);
    const leaders = await Promise.all([first.tick(), standby.tick()]);
    expect(leaders.filter(Boolean)).toHaveLength(1);
    await deliverOutbox();
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received")).toMatchObject({ status: "sent" });
    await Promise.all([first.stop(), standby.stop()]);
  });

  it("admits one sender when request and worker passes overlap", async () => {
    await enqueueOutbox(entry());
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    sendEmailMock.mockImplementation(async () => {
      await held;
      return { sent: true, provider: "resend", messageId: "accepted" };
    });
    const passes = [deliverOutbox(), deliverOutbox()];
    const completed = Promise.allSettled(passes);
    try {
      await vi.waitFor(() => expect(sendEmailMock).toHaveBeenCalled(), { timeout: 10_000, interval: 10 });
    } finally {
      release();
      await completed;
    }
    for (const result of await completed) if (result.status === "rejected") throw result.reason;
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });
  it("sends a pending message and marks it sent", async () => {
    sendEmailMock.mockResolvedValue({ sent: true, provider: "smtp", messageId: "m1" });
    await enqueueOutbox(entry({ replyTo: "ops@tryblueprint.io" }));

    const summary = await deliverOutbox();

    expect(summary.sent).toBe(1);
    expect(sendEmailMock).toHaveBeenCalledOnce();
    expect(sendEmailMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "ops@acme.example", subject: "s", fromEmail: "hello@tryblueprint.io", fromName: CUSTOMER_JOB_EMAIL_IDENTITY.fromName, replyTo: "hello@tryblueprint.io" }),
    );
    // Every message leaves in the branded layout, text and HTML alike.
    const sent = sendEmailMock.mock.calls[0][0];
    expect(sent.text).toMatch(/^b\n\n--\nBlueprint Robotics, Inc\. · 6801 Burnet Rd/);
    expect(sent.html).toContain("Blueprint Robotics, Inc. · 6801 Burnet Rd, Austin, TX 78757");
  });

  it("clears the address, subject, body and reply address of every kind at send, keeping what the record needs", async () => {
    const { outboxRecipientMatches } = await import("../utils/captureOutbox");
    sendEmailMock.mockResolvedValue({ sent: true, provider: "smtp", messageId: "m1" });
    await enqueueOutbox(entry({ body: "Open your job:\nhttps://tryblueprint.io/capture-upload/signed-link", replyTo: "ops@tryblueprint.io" }));
    await deliverOutbox();
    const row = (await db.collection("captureOutbox").doc("req-1:task_received").get()).data()!;
    expect(row).toMatchObject({ kind: "task_received", requestId: "req-1", status: "sent", attempts: 1,
      to: "", subject: "", body: "", replyTo: null, deliveryMessageId: "m1" });
    expect(typeof row.sentAtIso).toBe("string");
    expect(typeof row.createdAtIso).toBe("string");
    expect(JSON.stringify(row)).not.toMatch(/ops@acme\.example|signed-link/);
    expect(outboxRecipientMatches(row, "ops@acme.example")).toBe(true);
    expect(outboxRecipientMatches(row, "someone@else.example")).toBe(false);
  });

  it("sends an introduction email with the other side as Reply-To, and every other message with Fullshift's", () => {
    // A reply to "Meet {company}" or to the site's introduction reaches the other side, whose address the body already gives.
    for (const kind of ["introduction_made_company", "introduction_made_site"]) {
      expect(outboxSendIdentity({ kind, replyTo: "ops@north.example" }))
        .toEqual({ fromEmail: "hello@tryblueprint.io", fromName: CUSTOMER_JOB_EMAIL_IDENTITY.fromName, replyTo: "ops@north.example" });
      for (const replyTo of [null, undefined, "", "not an address"]) {
        expect(outboxSendIdentity({ kind, replyTo }).replyTo, `${kind} with ${String(replyTo)}`).toBe("hello@tryblueprint.io");
      }
    }
    // A stored Reply-To on any other kind is not used: those replies come to Fullshift.
    expect(outboxSendIdentity({ kind: "task_received", replyTo: "ops@tryblueprint.io" }).replyTo).toBe("hello@tryblueprint.io");
  });

  // Stress test lane G, 2026-11-29 (G-2): the HTML footer said "Questions? Reply to this email or write to hello@" under an
  // introduction email, whose reply goes to the other side: a question for Fullshift reached the company (or the site).
  it("does not tell the reader of an introduction email that a reply reaches Fullshift; every other email still says so", async () => {
    const { outboxEmailParts } = await import("../utils/captureOutbox");
    for (const kind of ["introduction_made_company", "introduction_made_site"]) {
      const { html, text } = outboxEmailParts({ kind, replyTo: "ops@north.example", subject: "Meet North", body: "Email: ops@north.example" });
      expect(html, kind).not.toMatch(/Questions\? Reply to this email/i);
      // The company's email's reply goes to the site, the site's to the company, each in the pages' "meet" words (owner, 2026-12-01).
      expect(html, kind).toContain(`A reply to this email goes to the ${kind === "introduction_made_site" ? "company" : "site"} you agreed to meet, not to Fullshift. Questions for Fullshift: write to hello@tryblueprint.io.`);
      expect(text, kind).not.toMatch(/Reply to this email/i);
    }
    // An introduction row without a usable other-side address replies to Fullshift, and says so as every other email does.
    expect(outboxEmailParts({ kind: "introduction_made_site", replyTo: null, subject: "s", body: "b" }).html)
      .toContain("Questions? Reply to this email or write to hello@tryblueprint.io.");
    expect(outboxEmailParts({ kind: "task_received", replyTo: null, subject: "s", body: "b" }).html)
      .toContain("Questions? Reply to this email or write to hello@tryblueprint.io.");
  });

  it("does not send a message it already sent", async () => {
    sendEmailMock.mockResolvedValue({ sent: true, provider: "smtp", messageId: "m1" });
    await enqueueOutbox(entry());

    await deliverOutbox();
    const second = await deliverOutbox();

    // Marked `sent`, so the second pass finds nothing pending.
    expect(second.examined).toBe(0);
    expect(sendEmailMock).toHaveBeenCalledOnce();
  });
});

describe("the claim digest of existing notices", () => {
  it("binds every existing kind to the same seven fields it always has, so retained claims still match", async () => {
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
    await enqueueOutbox(entry({ replyTo: "hello@tryblueprint.io" }));
    await enqueueOutbox(entry({ idempotencyKey: "req-1:fresh_link:run_a", kind: "fresh_link", body: "result" }));
    await deliverOutbox();
    const digest = (fields: unknown[]) => createHash("sha256").update(JSON.stringify(fields)).digest("hex");
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received")).toMatchObject({ status: "sent",
      deliveryDigest: digest(["req-1:task_received", "req-1", "task_received", "ops@acme.example", "s", "b", "hello@tryblueprint.io"]) });
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/req-1:fresh_link:run_a")).toMatchObject({ status: "sent",
      deliveryDigest: digest(["req-1:fresh_link:run_a", "req-1", "fresh_link", "ops@acme.example", "s", "result", null]) });
  });

  // Owner, 2026-11-19: only the emails the one job needs stay. A row of a retired kind queued before then is cancelled,
  // never sent, and consumes no attempt.
  it.each(["video_received", "scene_ready", "answer_ready", "preparation_needs_attention", "listing_live", "robot_team_access_received"])(
    "cancels a queued %s row at dispatch without sending it", async kind => {
      sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
      await enqueueOutbox(entry({ idempotencyKey: `req-1:${kind}`, kind: kind as never }));
      await deliverOutbox();
      expect(sharedFakeFirestoreState.docs.get(`captureOutbox/req-1:${kind}`)).toMatchObject({ status: "cancelled", attempts: 0 });
      expect(sendEmailMock).not.toHaveBeenCalled();
    });
});

describe("a failed send retries, then gives up", () => {
  it("stays pending, counts the attempt and waits out a backoff when a send fails", async () => {
    sendEmailMock.mockResolvedValue({ sent: false, provider: null, messageId: null, error: new Error("smtp down") });
    await enqueueOutbox(entry());

    const summary = await deliverOutbox();

    expect(summary.failed).toBe(1);
    const doc = sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received") as Record<string, unknown>;
    expect(doc.status).toBe("pending");
    expect(doc.attempts).toBe(1);
    expect(doc.lastError).toMatch(/smtp down/);
    expect(doc.nextAttemptAtMs).toBeGreaterThan(Date.now());
    // The next pass is too soon: the row is not examined again yet.
    expect((await deliverOutbox()).examined).toBe(0);
    expect(sendEmailMock).toHaveBeenCalledOnce();
  });

  it("marks the message failed at once when the provider refuses it for good, and stops", async () => {
    sendEmailMock.mockResolvedValue({ sent: false, provider: "resend", messageId: null, outcome: "not_sent",
      failure: "permanent", error: new Error("bad address") });
    await enqueueOutbox(entry());

    expect(await deliverOutbox()).toMatchObject({ exhausted: 1 });

    const doc = sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received") as Record<string, unknown>;
    expect(doc).toMatchObject({ status: "failed", attempts: 1, lastError: "bad address" });
    // And a further pass does not keep trying a failed message.
    later(2 * 60 * 60 * 1000);
    const after = await deliverOutbox();
    expect(after.examined).toBe(0);
    expect(sendEmailMock).toHaveBeenCalledOnce();
  });

  it("recovers a message that fails once and then succeeds", async () => {
    sendEmailMock
      .mockResolvedValueOnce({ sent: false, provider: null, messageId: null, error: new Error("transient") })
      .mockResolvedValueOnce({ sent: true, provider: "smtp", messageId: "m2" });
    await enqueueOutbox(entry());

    await deliverOutbox();
    later(61_000);
    const second = await deliverOutbox();

    expect(second.sent).toBe(1);
    const doc = sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received") as Record<string, unknown>;
    expect(doc.status).toBe("sent");
  });
});

const row = () => sharedFakeFirestoreState.docs.get("captureOutbox/req-1:task_received") as any;
const microtasks = async (count: number) => { for (let i = 0; i < count; i++) await Promise.resolve(); };

describe("delivery recovery replays an ambiguous effect only with the same provider key", () => {
  const sentKeys = () => sendEmailMock.mock.calls.map(([options]) => options.idempotencyKey);

  it.each(["unknown", "throw"])("keeps %s unknown, and sends it again only after its backoff and with the same key", async mode => {
    await enqueueOutbox(entry());
    sendEmailMock.mockImplementation(async () => {
      if (mode === "throw") throw new Error("connection lost");
      return { sent: false, provider: "resend", messageId: null, outcome: "unknown" };
    });
    await deliverOutbox(); await deliverOutbox();
    expect(row()).toMatchObject({ status: "unknown", attempts: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    later(61_000);
    await deliverOutbox();
    expect(row()).toMatchObject({ status: "unknown", attempts: 2 });
    expect(sentKeys()).toEqual(Array(2).fill(providerIdempotencyKey("req-1:task_received")));
  });

  it("preserves dispatch uncertainty when the acceptance write fails, and re-sends only with the same key", async () => {
    await enqueueOutbox(entry());
    const original = db.runTransaction.bind(db);
    const spy = vi.spyOn(db, "runTransaction").mockImplementation(async (callback: any) => original(async (tx: any) => callback({
      ...tx, set: (ref: any, data: any, options: any) => {
        if (data.status === "sent") throw new Error("acknowledgement write unavailable");
        return tx.set(ref, data, options);
      },
    })));
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
    // The row's own failure is contained: the pass itself completes.
    await expect(deliverOutbox()).resolves.toMatchObject({ examined: 1, sent: 0 });
    spy.mockRestore();
    expect(row()).toMatchObject({ status: "dispatching", attempts: 1 });
    row().deliveryLeaseUntilMs = Date.now() - 1;
    await deliverOutbox(); await deliverOutbox();
    expect(row().status).toBe("unknown");
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    // The provider answers the repeat of an accepted key with its first answer.
    later(61_000);
    await deliverOutbox();
    expect(row()).toMatchObject({ status: "sent", attempts: 2, deliveryMessageId: "accepted" });
    expect(sentKeys()).toEqual(Array(2).fill(providerIdempotencyKey("req-1:task_received")));
  });

  it("defers a row whose dispatch marker cannot be written, without spending an attempt", async () => {
    await enqueueOutbox(entry());
    const original = db.runTransaction.bind(db);
    const spy = vi.spyOn(db, "runTransaction").mockImplementation(async (callback: any) => original(async (tx: any) => callback({
      ...tx, set: (ref: any, data: any, options: any) => {
        if (data.status === "dispatching") throw new Error("dispatch marker unavailable");
        return tx.set(ref, data, options);
      },
    })));
    await expect(deliverOutbox()).resolves.toMatchObject({ examined: 1, failed: 1 });
    spy.mockRestore();
    expect(row()).toMatchObject({ status: "pending", attempts: 0, deliveryDeferrals: 1, lastError: "delivery_check_unavailable" });
    expect(sendEmailMock).not.toHaveBeenCalled();
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
    later(61_000);
    await deliverOutbox();
    expect(row()).toMatchObject({ status: "sent", attempts: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });

  it("recovers a crash before dispatch without spending an attempt", async () => {
    await enqueueOutbox(entry());
    const original = db.runTransaction.bind(db);
    // The process stops after its claim: neither the marker nor the deferral is written.
    const spy = vi.spyOn(db, "runTransaction").mockImplementation(async (callback: any) => original(async (tx: any) => callback({
      ...tx, set: (ref: any, data: any, options: any) => {
        if (data.status !== "claimed") throw new Error("crash before dispatch");
        return tx.set(ref, data, options);
      },
    })));
    await deliverOutbox();
    spy.mockRestore();
    expect(row()).toMatchObject({ status: "claimed", attempts: 0 });
    expect(sendEmailMock).not.toHaveBeenCalled();
    row().deliveryLeaseUntilMs = Date.now() - 1;
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
    await deliverOutbox();
    expect(row()).toMatchObject({ status: "sent", attempts: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });

  it("accepts a late bound receipt after lease expiry without replay", async () => {
    await enqueueOutbox(entry());
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    sendEmailMock.mockImplementation(async () => { await held; return { sent: true, provider: "resend", messageId: "late" }; });
    const first = deliverOutbox();
    const completed = Promise.allSettled([first]);
    try {
      await vi.waitFor(() => expect(sendEmailMock).toHaveBeenCalled(), { timeout: 10_000, interval: 10 });
      row().deliveryLeaseUntilMs = Date.now() - 1;
      await deliverOutbox();
      expect(row().status).toBe("unknown");
    } finally {
      release();
      await completed;
    }
    for (const result of await completed) if (result.status === "rejected") throw result.reason;
    expect(row()).toMatchObject({ status: "sent", deliveryMessageId: "late", attempts: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });

  it.each(["to", "body", "subject", "replyTo", "deliveryToken"])("does not attach acceptance to changed %s", async field => {
    await enqueueOutbox(entry());
    sendEmailMock.mockImplementation(async () => {
      row()[field] = "successor-value";
      return { sent: true, provider: "resend", messageId: "old-acceptance" };
    });
    await deliverOutbox();
    expect(row().status).toBe("dispatching");
    expect(row().deliveryMessageId).toBeUndefined();
    const receipts = [...sharedFakeFirestoreState.docs.entries()].filter(([key]) => key.includes("/deliveryReceipts/"));
    expect(receipts).toHaveLength(1);
    expect(receipts[0][1]).toMatchObject({ status: "sent", messageId: "old-acceptance" });
    row().deliveryLeaseUntilMs = Date.now() - 1;
    await deliverOutbox();
    expect(row().status).toBe("unknown");
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });

  it("reentering each transaction callback does not duplicate dispatch", async () => {
    await enqueueOutbox(entry());
    const original = db.runTransaction.bind(db);
    vi.spyOn(db, "runTransaction").mockImplementation(async (callback: any) => {
      // Retry the callback with discarded writes before its committed execution.
      await callback({ get: (ref: any) => ref.get(), set: () => undefined });
      return original(callback);
    });
    sendEmailMock.mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
    await deliverOutbox();
    expect(row()).toMatchObject({ status: "sent", attempts: 1 });
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });

  it("rotates recovery past 101 active claims to an expired claim", async () => {
    for (let i = 0; i < 102; i++) sharedFakeFirestoreState.docs.set(`captureOutbox/${String(i).padStart(3, "0")}`, {
      status: "claimed", deliveryLeaseUntilMs: i === 101 ? 0 : Date.now() + 600000,
    });
    await reconcileOutboxDeliveries(100);
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/101")?.status).toBe("claimed");
    await reconcileOutboxDeliveries(100);
    expect(sharedFakeFirestoreState.docs.get("captureOutbox/101")?.status).toBe("pending");
  });
});


describe("seeded concurrent delivery schedules", () => {
  it("checks 640 distinct schedules with eight callers, bounded attempts and unknown effects", async () => {
    const actor = new AsyncLocalStorage<number>();
    const original = db.runTransaction.bind(db);
    const traces = new Set<string>();
    const start = performance.now();
    const baselineRssKiB = Math.round(process.memoryUsage().rss / 1024);
    const cpuStart = process.cpuUsage();
    let providerCalls = 0;
    for (let seed = 1; seed <= 640; seed++) {
      sharedFakeFirestoreState.docs.clear();
      sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { request: { consent_attestation: {
        granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-01-01T00:00:00Z",
      } } });
      sendEmailMock.mockReset();
      let random = seed;
      const next = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random; };
      const trace: string[] = [];
      const phases = new Map<number, number>();
      const spy = vi.spyOn(db, "runTransaction").mockImplementation(async (callback: any) => {
        const id = actor.getStore() ?? -1;
        const phase = (phases.get(id) ?? 0) + 1;
        phases.set(id, phase);
        await microtasks(next() % 29);
        trace.push(`${id}:${phase}`);
        return original(callback);
      });
      await enqueueOutbox(entry());
      row().attempts = seed % 6;
      const initialAttempts = row().attempts;
      let calls = 0;
      const mode = seed % 5;
      sendEmailMock.mockImplementation(async () => {
        calls++; providerCalls++;
        await microtasks(next() % 23);
        if (mode === 1) return { sent: false, provider: "resend", messageId: null, outcome: "unknown" };
        if (mode === 2) throw new Error("lost provider response");
        if (mode === 3 && calls === 1) return { sent: false, provider: "resend", messageId: null, outcome: "not_sent" };
        if (mode === 4) {
          row().deliveryLeaseUntilMs = Date.now() - 1;
          await reconcileOutboxDeliveries();
        }
        return { sent: true, provider: "resend", messageId: `ack-${seed}` };
      });
      try {
        await Promise.all(Array.from({ length: 8 }, (_, id) => actor.run(id, async () => {
          await microtasks(next() % 37);
          await deliverOutbox();
          await microtasks(next() % 19);
          await deliverOutbox();
        })));
        // Sixteen overlapping passes make one provider call: a refused or
        // unknown try waits out its backoff before any pass may try again.
        expect(calls, `seed ${seed}`).toBe(1);
        expect(row().attempts, `seed ${seed}`).toBe(initialAttempts + calls);
        expect(row().status, `seed ${seed}`).toBe(mode === 1 || mode === 2 ? "unknown"
          : mode === 3 ? "pending" : "sent");
        if (mode !== 0 && mode !== 4) expect(row().nextAttemptAtMs, `seed ${seed}`).toBeGreaterThan(Date.now());
        traces.add(createHash("sha256").update(trace.join(",")).digest("hex"));
      } finally { spy.mockRestore(); }
    }
    expect(traces.size).toBeGreaterThan(500);
    console.log(JSON.stringify({ runner: "capture-outbox-seeded-scheduler-v1", seeds: 640,
      distinctTransactionSchedules: traces.size, callersPerSeed: 8, providerCalls,
      warmRecoveryElapsedMs: Math.round(performance.now() - start), baselineRssKiB,
      finalRssKiB: Math.round(process.memoryUsage().rss / 1024), cpuMicros: process.cpuUsage(cpuStart),
      processLifetimeMaxRssKiB: process.resourceUsage().maxRSS,
      limitation: "In-memory serialized Firestore fake; no live provider/database or process RSS isolation." }));
  });
});


describe("retired pilot notices", () => {
  // The five team-run notices to a site went with robot teams running their own software (2026-11-12).
  it.each(["pilot_recommended", "pilot_booked", "pilot_scheduled", "team_pilot_recommended", "team_pilot_booked", "team_pilot_scheduled",
    "results_ready", "run_no_result", "awaiting_evaluations", "no_team_passed", "no_qualified_evaluation"] as never[])(
    "cancels a stored %s row without sending it", async kind => {
      await enqueueOutbox(entry({ kind }));
      await deliverOutbox();
      expect(row()).toMatchObject({ status: "cancelled", attempts: 0, to: "", subject: "", body: "" });
      expect(row().toDigest).toMatch(/^[a-f0-9]{64}$/);
      expect(sendEmailMock).not.toHaveBeenCalled();
    });
});

describe("a pass sends several rows at once (audit R1, 2026-12-02)", () => {
  async function enqueueMany(count: number) {
    for (let i = 0; i < count; i++) await enqueueOutbox(entry({ idempotencyKey: `req-1:fresh_link:${i}`, kind: "fresh_link",
      to: `site${i}@example.invalid`, body: `link ${i}` }));
  }
  const sentTo = () => sendEmailMock.mock.calls.map(([options]) => options.to as string);

  it("keeps at most `concurrency` sends in flight, and sends every row once", async () => {
    await enqueueMany(12);
    let inFlight = 0, most = 0;
    let open!: () => void;
    const gate = new Promise<void>(resolve => { open = resolve; });
    sendEmailMock.mockImplementation(async () => {
      inFlight++; most = Math.max(most, inFlight);
      await gate;
      inFlight--;
      return { sent: true, provider: "resend", messageId: "accepted" };
    });
    const pass = deliverOutbox({ concurrency: 4 });
    await vi.waitFor(() => expect(inFlight).toBe(4), { timeout: 5_000, interval: 5 });
    // Every lane is held: no fifth send starts.
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(sendEmailMock).toHaveBeenCalledTimes(4);
    open();
    await expect(pass).resolves.toMatchObject({ examined: 12, sent: 12 });
    expect(most).toBe(4);
    expect(new Set(sentTo()).size).toBe(12);
    expect(sentTo()).toHaveLength(12);
  });

  it("never sends a row twice when two passes of four lanes overlap, whatever the answers", async () => {
    for (let seed = 1; seed <= 40; seed++) {
      sharedFakeFirestoreState.docs.clear();
      sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { request: { consent_attestation: {
        granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-01-01T00:00:00Z",
      } } });
      sendEmailMock.mockReset();
      await enqueueMany(10);
      let random = seed;
      const next = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random; };
      sendEmailMock.mockImplementation(async () => {
        await microtasks(next() % 31);
        const answer = next() % 4;
        if (answer === 0) return { sent: false, provider: "resend", messageId: null, outcome: "unknown", failure: "unknown" };
        if (answer === 1) throw new Error("connection lost");
        return { sent: true, provider: "resend", messageId: `ack-${seed}` };
      });
      await Promise.all([deliverOutbox({ concurrency: 4 }), deliverOutbox({ concurrency: 4 })]);
      expect(sentTo().length, `seed ${seed}`).toBe(10);
      expect(new Set(sentTo()).size, `seed ${seed}`).toBe(10);
    }
  });

  it("starts no further row once asked to stop, and finishes the ones under way", async () => {
    await enqueueMany(8);
    let stop = false;
    sendEmailMock.mockImplementation(async () => {
      stop = true;
      await microtasks(10);
      return { sent: true, provider: "resend", messageId: "accepted" };
    });
    const summary = await deliverOutbox({ concurrency: 2, shouldStop: () => stop });
    expect(summary.sent).toBe(summary.examined);
    expect(summary.examined).toBeLessThanOrEqual(2);
    expect(sendEmailMock.mock.calls.length).toBe(summary.examined);
    const statuses = [...sharedFakeFirestoreState.docs.entries()].filter(([key]) => /^captureOutbox\/req-1:fresh_link:\d$/.test(key))
      .map(([, value]) => value.status);
    expect(statuses.filter(status => status === "pending")).toHaveLength(8 - summary.examined);
  });

  it("reads its lanes from BLUEPRINT_OUTBOX_SEND_CONCURRENCY: 4 by default, 1 to 8", async () => {
    const { outboxSendConcurrency, PUMP_DELIVERY_BATCH } = await import("../utils/captureOutbox");
    expect(PUMP_DELIVERY_BATCH).toBe(50);
    expect(outboxSendConcurrency()).toBe(4);
    for (const [value, lanes] of [["1", 1], ["6", 6], ["50", 8], ["0", 4], ["two", 4], ["2.5", 4]] as const) {
      vi.stubEnv("BLUEPRINT_OUTBOX_SEND_CONCURRENCY", value);
      expect(outboxSendConcurrency(), value).toBe(lanes);
    }
  });
});

describe("an enqueue says when the write failed", () => {
  it("answers failed for a write that failed, never for a row that is there already", async () => {
    sharedFakeFirestoreState.docs.clear();
    expect(await enqueueOutbox(entry())).toEqual({ enqueued: true });
    expect(await enqueueOutbox(entry())).toEqual({ enqueued: false });
    const collection = vi.spyOn(db, "collection").mockReturnValueOnce({ doc: () => ({
      create: async () => { throw Object.assign(new Error("UNAVAILABLE"), { code: 14 }); } }) } as never);
    expect(await enqueueOutbox(entry({ idempotencyKey: "req-2:task_received" }))).toEqual({ enqueued: false, failed: true });
    collection.mockRestore();
  });
});
