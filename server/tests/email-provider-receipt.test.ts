// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock("../logger", () => ({ logger }));

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env = { ...originalEnv };
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM_EMAIL;
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...originalEnv };
});

describe("email provider receipts", () => {
  it.each(["returned_error", "missing_id"])("logs a safe failure event for %s", async mode => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(mode === "returned_error"
      ? { statusCode: 422, name: "validation_error", message: "PRIVATE_PROVIDER_DETAIL recipient@example.invalid PRIVATE_BODY" }
      : {}), { status: mode === "returned_error" ? 422 : 200 })));
    const { sendEmail } = await import("../utils/email");
    const result = await sendEmail({ to: "recipient@example.invalid", subject: "PRIVATE_SUBJECT", text: "PRIVATE_BODY" });
    expect(result).toMatchObject({ sent: false, outcome: mode === "returned_error" ? "not_sent" : "unknown" });
    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ event: "email_dispatch_failed", provider: "resend" }),
      "Failed to send email via Resend");
    expect(JSON.stringify(logger.error.mock.calls)).not.toMatch(/recipient@example|PRIVATE_PROVIDER_DETAIL|PRIVATE_BODY|PRIVATE_SUBJECT/);
  });
  it.each([
    ["network rejection", "throw", "unknown"],
    ["accepted but invalid JSON", "invalid", "unknown"],
    ["accepted without ID", "missing", "unknown"],
    ["untyped rejection", "untyped", "unknown"],
    ["server failure", 500, "unknown"],
    ["timeout", 408, "unknown"],
    ["rate limit", 429, "not_sent"],
    ["validation rejection", 422, "not_sent"],
  ])("classifies %s using the installed SDK", async (_name, mode, outcome) => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    vi.stubGlobal("fetch", vi.fn(async () => {
      if (mode === "throw") throw new Error("accepted then connection lost");
      return new Response(mode === "invalid" ? "not json" : JSON.stringify(
        mode === "missing" ? {} : mode === "untyped" ? { message: "rejected" }
          : { message: "rejected", name: "application_error", statusCode: mode }),
      { status: typeof mode === "number" ? mode : mode === "untyped" ? 400 : 200 });
    }));
    const { sendEmail } = await import("../utils/email");
    expect(await sendEmail({ to: "team@example.com", subject: "s", text: "b" }))
      .toMatchObject({ sent: false, provider: "resend", messageId: null, outcome });
  });
  it.each([
    // The rows of RESEND_FAILURE_TABLE, by Resend's documented error bodies.
    [429, "rate_limit_exceeded", "Too many requests.", "transient", "not_sent"],
    [429, "daily_quota_exceeded", "You have exceeded your daily email sending quota.", "transient", "not_sent"],
    [401, "validation_error", "API key is invalid", "transient", "not_sent"],
    [400, "validation_error", "API key is invalid", "transient", "not_sent"],
    [403, "validation_error", "The example.com domain is not verified.", "transient", "not_sent"],
    [409, "resource_locked", "Another request is already updating this resource.", "transient", "not_sent"],
    [422, "validation_error", "Invalid `to` field.", "permanent", "not_sent"],
    [400, "validation_error", "An error was found with one or more fields in the request.", "permanent", "not_sent"],
    [404, "not_found", "The requested endpoint does not exist.", "permanent", "not_sent"],
    [409, "invalid_idempotent_request", "the request body was modified and doesn't match the original request.", "permanent", "not_sent"],
    [409, "concurrent_idempotent_requests", "There is another request in progress with the same idempotency key.", "unknown", "unknown"],
    [408, "application_error", "timeout", "unknown", "unknown"],
    [500, "application_error", "An unexpected error occurred.", "unknown", "unknown"],
    [503, "service_unavailable", "API is temporarily unavailable", "unknown", "unknown"],
  ])("classifies Resend %i %s (%s) as %s", async (statusCode, name, message, failure, outcome) => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ statusCode, name, message }), { status: statusCode })));
    const { sendEmail, classifyResendFailure } = await import("../utils/email");
    expect(classifyResendFailure({ statusCode, name, message })).toBe(failure);
    expect(await sendEmail({ to: "team@example.com", subject: "s", text: "b" }))
      .toMatchObject({ sent: false, provider: "resend", messageId: null, failure, outcome });
  });
  it("classifies an answer with no status, and a thrown transport error, as unknown", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    const { sendEmail, classifyResendFailure } = await import("../utils/email");
    expect(classifyResendFailure(null)).toBe("unknown");
    expect(classifyResendFailure({ message: "rejected" })).toBe("unknown");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("connection reset"); }));
    expect(await sendEmail({ to: "team@example.com", subject: "s", text: "b" })).toMatchObject({ sent: false, failure: "unknown", outcome: "unknown" });
  });
  it("sends an idempotency key as Resend's Idempotency-Key header, outside the message body, and none unless asked", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "email-123" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { sendEmail } = await import("../utils/email");
    const message = { to: "team@example.com", subject: "Result ready", text: "Open your result." };
    await sendEmail({ ...message, idempotencyKey: "capture-outbox/abc123" });
    await sendEmail({ ...message, idempotencyKey: "capture-outbox/abc123" });
    await sendEmail(message);
    const requests = fetchMock.mock.calls.map(call => (call as unknown as [string, RequestInit])[1]);
    expect(requests.map(request => new Headers(request.headers).get("Idempotency-Key")))
      .toEqual(["capture-outbox/abc123", "capture-outbox/abc123", null]);
    // Resend refuses a repeated key whose body differs, so the key must never change the body.
    expect(requests[0].body).toBe(requests[2].body);
    expect(String(requests[0].body)).not.toContain("abc123");
  });
  it("returns a Resend acceptance ID and passes sender, reply-to, and correlation tags", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "email-123" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { sendEmail } = await import("../utils/email");

    await expect(sendEmail({
      to: "team@example.com",
      subject: "Canary ready",
      text: "Open the authenticated result.",
      replyTo: "hello@tryblueprint.io",
      sendGridCategories: ["transactional"],
      sendGridCustomArgs: { bp_campaign_id: "campaign-123" },
    })).resolves.toEqual({
      sent: true,
      provider: "resend",
      messageId: "email-123",
    });
    const [url, request] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(String(request.body))).toMatchObject({
      from: "Fullshift <noreply@tryblueprint.io>",
      to: "team@example.com",
      reply_to: "hello@tryblueprint.io",
      tags: [
        { name: "category", value: "transactional" },
        { name: "bp_campaign_id", value: "campaign-123" },
      ],
    });
  });

  it("does not use legacy SMTP credentials when Resend is unavailable", async () => {
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_USER = "legacy";
    process.env.SMTP_PASS = "legacy";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { sendEmail, getEmailTransportStatus } = await import("../utils/email");

    expect(getEmailTransportStatus().configured).toBe(false);
    await expect(sendEmail({
      to: "team@example.com", subject: "Canary ready", text: "Test",
    })).resolves.toMatchObject({ sent: false, provider: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a Resend request that does not answer (audit R1, 2026-12-02)", () => {
  afterEach(() => { vi.useRealTimers(); });

  /** A connection that never answers: it ends only when its signal aborts it, as Node's fetch does. */
  function hangingFetch() {
    return vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
    }));
  }

  it("gives up after 15 seconds, closes the connection, and reports an unknown outcome under the same key", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const fetchMock = hangingFetch();
    vi.stubGlobal("fetch", fetchMock);
    const { sendEmail, RESEND_REQUEST_TIMEOUT_MS } = await import("../utils/email");
    expect(RESEND_REQUEST_TIMEOUT_MS).toBe(15_000);
    let settled = false;
    const result = sendEmail({ to: "site@example.invalid", subject: "PRIVATE_SUBJECT", text: "PRIVATE_BODY",
      idempotencyKey: "capture-outbox/abc123" }).finally(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(RESEND_REQUEST_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toMatchObject({ sent: false, provider: "resend", messageId: null, outcome: "unknown", failure: "unknown" });
    const [, request] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(request.signal?.aborted).toBe(true);
    expect(new Headers(request.headers).get("Idempotency-Key")).toBe("capture-outbox/abc123");
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ event: "email_dispatch_failed", failureReason: "provider_timeout",
      outcome: "unknown" }), "Resend did not answer in time");
    expect(JSON.stringify(logger.error.mock.calls)).not.toMatch(/site@example|PRIVATE_BODY|PRIVATE_SUBJECT/);
  });

  it("still takes an answer that comes before the limit, and leaves no timer behind", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => {
      setTimeout(() => resolve(new Response(JSON.stringify({ id: "email-slow" }), { status: 200 })), 14_000);
    })));
    const { sendEmail } = await import("../utils/email");
    const result = sendEmail({ to: "site@example.invalid", subject: "s", text: "b" });
    await vi.advanceTimersByTimeAsync(14_000);
    await expect(result).resolves.toEqual({ sent: true, provider: "resend", messageId: "email-slow" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts this process's requests at most RESEND_MAX_REQUESTS_PER_SECOND a second", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "noreply@tryblueprint.io";
    process.env.RESEND_MAX_REQUESTS_PER_SECOND = "2";
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    const startedAt: number[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => {
      startedAt.push(Date.now());
      return new Response(JSON.stringify({ id: `email-${startedAt.length}` }), { status: 200 });
    }));
    const { sendEmail, resendRequestsPerSecond } = await import("../utils/email");
    expect(resendRequestsPerSecond()).toBe(2);
    const sends = Array.from({ length: 4 }, (_, index) => sendEmail({ to: `site${index}@example.invalid`, subject: "s", text: "b" }));
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await Promise.all(sends)).every(result => result.sent)).toBe(true);
    const start = Date.parse("2026-12-02T12:00:00Z");
    expect(startedAt.map(at => at - start)).toEqual([0, 500, 1_000, 1_500]);
  });

  it("reads the pace from the environment: 2 by default in production, off when 0, capped at 100", async () => {
    const { resendRequestsPerSecond } = await import("../utils/email");
    process.env.NODE_ENV = "production";
    delete process.env.RESEND_MAX_REQUESTS_PER_SECOND;
    expect(resendRequestsPerSecond()).toBe(2);
    process.env.RESEND_MAX_REQUESTS_PER_SECOND = "0";
    expect(resendRequestsPerSecond()).toBe(0);
    process.env.RESEND_MAX_REQUESTS_PER_SECOND = "not a number";
    expect(resendRequestsPerSecond()).toBe(2);
    process.env.RESEND_MAX_REQUESTS_PER_SECOND = "5000";
    expect(resendRequestsPerSecond()).toBe(100);
  });
});

it("keeps private updates out of redirects and logs and rechecks permission at handoff", async () => {
  process.env.RESEND_API_KEY = "re_synthetic";
  process.env.RESEND_FROM_EMAIL = "fixture@example.test";
  const transport = vi.fn(async () => new Response(JSON.stringify({ id: "mock" }), { status: 200 }));
  vi.stubGlobal("fetch", transport);
  const { sendEmail } = await import("../utils/email");
  const opts = { to: "private@fixture.invalid", subject: "Verify", text: "fixture-code", privateRecipient: async () => true };
  process.env.BLUEPRINT_EMAIL_TEST_REDIRECT = "tester@example.test";
  // Neither is the provider refusing the address, so neither may be recorded as a failed address.
  expect(await sendEmail(opts)).toMatchObject({ sent: false, failure: "transient" });
  delete process.env.BLUEPRINT_EMAIL_TEST_REDIRECT;
  expect(await sendEmail({ ...opts, privateRecipient: async () => false })).toMatchObject({ sent: false, failure: "transient", withheld: true });
  expect(transport).not.toHaveBeenCalled();
  expect((await sendEmail(opts)).sent).toBe(true);
  expect(transport).toHaveBeenCalledOnce();
  expect(JSON.stringify(logger.info.mock.calls)).not.toMatch(/fixture.invalid|fixture-code/);
});

it("never addresses a private message to a test inbox, even when a test window is stale", async () => {
  process.env.NODE_ENV = "production";
  process.env.RESEND_API_KEY = "re_synthetic";
  process.env.RESEND_FROM_EMAIL = "fixture@example.test";
  process.env.RESEND_MAX_REQUESTS_PER_SECOND = "0";
  process.env.BLUEPRINT_EMAIL_TEST_REDIRECT = "tester@example.test";
  const transport = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    new Response(JSON.stringify({ id: "mock" }), { status: 200 }));
  vi.stubGlobal("fetch", transport);
  const { sendEmail } = await import("../utils/email");
  const opts = { to: "private@fixture.invalid", subject: "Verify", text: "fixture-code", privateRecipient: async () => true };
  process.env.BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL = new Date(Date.now() + 60000).toISOString();
  expect((await sendEmail(opts)).sent).toBe(false);
  expect(transport).not.toHaveBeenCalled();
  for (const until of ["", new Date(Date.now() - 10000).toISOString()]) {
    process.env.BLUEPRINT_EMAIL_TEST_REDIRECT_UNTIL = until;
    expect((await sendEmail(opts)).sent).toBe(true);
  }
  expect(transport).toHaveBeenCalledTimes(2);
  for (const [, init] of transport.mock.calls) {
    const sent = JSON.parse(String(init?.body));
    expect([sent.to].flat()).toEqual([opts.to]);
    expect(sent.subject).toBe(opts.subject);
    expect(JSON.stringify(sent)).not.toContain("tester@example.test");
  }
  expect(JSON.stringify(logger.info.mock.calls)).not.toMatch(/fixture.invalid|fixture-code/);
});
