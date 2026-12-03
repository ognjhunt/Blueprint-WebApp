// @vitest-environment node
/**
 * A hung Resend connection no longer holds every customer email (audit R1, 2026-12-02).
 *
 * The real `sendEmail` runs here against a Resend that keeps idempotency keys as it documents: a repeat of a key it
 * already took answers with the first answer and sends nothing. The first request reaches Resend and is delivered, but
 * its answer never comes back. `resend.delivered` is every email that really left; there must be one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sharedFakeFirestoreState as store } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return {
    default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore,
    authAdmin: null,
  };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { deliverOutbox, enqueueOutbox } = await import("../utils/captureOutbox");
const { providerIdempotencyKey } = await import("../utils/captureOutboxRetry");
const { RESEND_REQUEST_TIMEOUT_MS } = await import("../utils/email");

const KEY = "req-1:task_received";
const row = () => store.docs.get(`captureOutbox/${KEY}`) as Record<string, any>;

/** Resend, by its documented idempotency: one delivery per key; `answer` says whether this request gets its answer. */
function fakeResend(answer: (call: number) => boolean) {
  const resend = { delivered: [] as string[], calls: [] as Array<{ key: string | null; body: string; signal?: AbortSignal | null }> };
  const ids = new Map<string, string>();
  const fetchMock = vi.fn((_url: string, init: RequestInit) => {
    const key = new Headers(init.headers).get("Idempotency-Key");
    resend.calls.push({ key, body: String(init.body), signal: init.signal });
    let id = key ? ids.get(key) : undefined;
    if (!id) {
      id = `email-${resend.delivered.length + 1}`;
      resend.delivered.push(id);
      if (key) ids.set(key, id);
    }
    if (!answer(resend.calls.length)) {
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
      });
    }
    return Promise.resolve(new Response(JSON.stringify({ id }), { status: 200 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return resend;
}

beforeEach(() => {
  vi.stubEnv("IS_PULL_REQUEST", "false");
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("RESEND_FROM_EMAIL", "hello@tryblueprint.io");
  vi.stubEnv("BLUEPRINT_EMAIL_TEST_REDIRECT", "");
  store.docs.clear();
  store.docs.set("inboundRequests/req-1", { request: { consent_attestation: {
    granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-01-01T00:00:00Z",
  } } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("a send that hangs", () => {
  it("times out, keeps the row unknown, and is sent again exactly once under the same key", async () => {
    const resend = fakeResend(call => call !== 1);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    await enqueueOutbox({ idempotencyKey: KEY, requestId: "req-1", kind: "task_received", to: "site@example.invalid",
      subject: "Your job", body: "Open your job." });

    const first = deliverOutbox();
    await vi.waitFor(() => expect(resend.calls).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(RESEND_REQUEST_TIMEOUT_MS);
    // The pass ends instead of waiting on the connection: the row may have reached the site, so it is unknown.
    await expect(first).resolves.toMatchObject({ examined: 1, sent: 0, failed: 1 });
    expect(resend.calls[0].signal?.aborted).toBe(true);
    expect(row()).toMatchObject({ status: "unknown", attempts: 1, lastError: "delivery_outcome_unknown" });
    expect(row().nextAttemptAtMs).toBeGreaterThan(Date.now());

    // Not before its backoff.
    await expect(deliverOutbox()).resolves.toMatchObject({ examined: 0 });
    expect(resend.calls).toHaveLength(1);

    vi.setSystemTime(Date.now() + 61_000);
    await expect(deliverOutbox()).resolves.toMatchObject({ examined: 1, sent: 1 });
    expect(row()).toMatchObject({ status: "sent", attempts: 2, deliveryMessageId: "email-1" });

    // Never again, however many passes follow.
    vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
    await deliverOutbox();
    expect(resend.calls.map(call => call.key)).toEqual(Array(2).fill(providerIdempotencyKey(KEY)));
    // The repeat is the same request, so Resend matches it to the first rather than refusing a changed body.
    expect(resend.calls[1].body).toBe(resend.calls[0].body);
    expect(resend.delivered).toEqual(["email-1"]);
  });

  it("holds only its own lane: the other rows of the pass are sent meanwhile", async () => {
    const resend = fakeResend(call => call !== 1);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    for (const id of ["a", "b", "c"]) {
      await enqueueOutbox({ idempotencyKey: `req-1:fresh_link:${id}`, requestId: "req-1", kind: "fresh_link",
        to: `site-${id}@example.invalid`, subject: "Your link", body: `Open ${id}.` });
    }
    const pass = deliverOutbox({ concurrency: 4 });
    await vi.waitFor(() => expect(resend.calls).toHaveLength(3));
    // Before the hung one's limit, the other two are already sent.
    await vi.waitFor(() => expect([..."abc"].filter(id => store.docs.get(`captureOutbox/req-1:fresh_link:${id}`)?.status === "sent"))
      .toHaveLength(2));
    await vi.advanceTimersByTimeAsync(RESEND_REQUEST_TIMEOUT_MS);
    await expect(pass).resolves.toMatchObject({ examined: 3, sent: 2, failed: 1 });
    expect(resend.delivered).toHaveLength(3);
  });
});
