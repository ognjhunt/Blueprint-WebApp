// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const userDocs = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const sendSlackMessage = vi.hoisted(() => vi.fn(async () => ({ sent: true })));
const logger = vi.hoisted(() => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn(), fatal: vi.fn() }));

vi.mock("../logger", () => ({ logger }));
vi.mock("../utils/slack", () => ({ sendSlackMessage }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({
  default: {},
  authAdmin: null,
  dbAdmin: {
    collection: () => ({
      doc: (id: string) => ({
        get: async () => ({ exists: userDocs.has(id), data: () => userDocs.get(id) }),
      }),
    }),
  },
}));
vi.mock("../utils/taskEvaluationLaunchStore", () => ({ withTaskEvaluationLaunchStoreTimeout: (p: Promise<unknown>) => p }));

import { corsAllowedHeaders, resolveAllowedOrigins } from "../utils/corsOrigins";
import { BRAND } from "../../client/src/data/brand";
import { resolveAccessContext } from "../utils/access-control";
import { isResendQuotaError } from "../utils/email";

afterEach(() => {
  vi.unstubAllEnvs();
  userDocs.clear();
  logger.warn.mockReset();
  sendSlackMessage.mockClear();
  vi.resetModules();
});

describe("CORS request headers", () => {
  const browser = "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Trace-ID, X-CSRF-Token";
  it.each(["/", "/questions", "/sitemap.xml", "/jobs.json", "/api/job-check", "/api/workspace/verification-email",
    "/api/internalized", "/jobs/api/internal/pipeline"])("only lists browser headers on %s", path => {
    expect(corsAllowedHeaders(path)).toBe(browser);
  });
  it.each(["/api/internal", "/api/internal/pipeline/jobs", "/api/internal/job-evidence", "/API/INTERNAL/pipeline/"])(
    "preserves the exact callback headers on %s", path => {
      expect(corsAllowedHeaders(path)).toBe(browser + ", X-Blueprint-Pipeline-Timestamp, X-Blueprint-Pipeline-Nonce, X-Blueprint-Pipeline-Signature");
    });
});

describe("CORS default allowlist", () => {
  it("defaults to the public hostnames only in production: exactly the hosts the site answers on", () => {
    // A host is listed only once the owner holds its domain (docs/runbooks/move-the-site-address.md, step 1).
    const everyHost = ["https://tryblueprint.io", "https://www.tryblueprint.io", "https://fullshift.us", "https://www.fullshift.us"];
    expect(resolveAllowedOrigins(undefined, "production")).toEqual(everyHost);
    expect(resolveAllowedOrigins(undefined, "production")).toEqual(BRAND.hosts.map((host) => `https://${host}`));
    expect(resolveAllowedOrigins(undefined, "development")).toEqual(expect.arrayContaining(BRAND.hosts.map((host) => `https://${host}`)));
    expect(resolveAllowedOrigins("", "production").some((origin) => origin.includes("localhost"))).toBe(false);
  });
  it("allows a second address once it is listed, beside the first, and nothing else", () => {
    const listed = ["tryblueprint.io", "www.tryblueprint.io", "next-address.example", "www.next-address.example"];
    expect(resolveAllowedOrigins(undefined, "production", listed)).toEqual(listed.map((host) => `https://${host}`));
    expect(resolveAllowedOrigins(undefined, "development", listed)).toEqual(expect.arrayContaining(["http://localhost:5000",
      "https://next-address.example", "https://www.next-address.example"]));
    expect(resolveAllowedOrigins(undefined, "production")).not.toContain("https://next-address.example");
    expect(resolveAllowedOrigins(" https://a.example ", "production", listed)).toEqual(["https://a.example"]);
  });
  it("keeps localhost as a development default and honours an explicit list", () => {
    expect(resolveAllowedOrigins(undefined, "development")).toContain("http://localhost:5000");
    expect(resolveAllowedOrigins(" https://a.example , https://b.example ", "production")).toEqual(["https://a.example", "https://b.example"]);
  });
});

describe("admin role sources", () => {
  const res = (user: Record<string, unknown>) => ({ locals: { firebaseUser: user } }) as never;

  it("grants roles from custom claims and the verified-email allowlist", async () => {
    expect((await resolveAccessContext(res({ uid: "c", admin: true }))).isAdmin).toBe(true);
    vi.stubEnv("BLUEPRINT_ADMIN_EMAIL_ALLOWLIST", "Founder@Example.com");
    expect((await resolveAccessContext(res({ uid: "f", email: "founder@example.com", email_verified: true }))).isAdmin).toBe(true);
    expect((await resolveAccessContext(res({ uid: "f", email: "founder@example.com", email_verified: false }))).isAdmin).toBe(false);
  });

  it("keeps legacy users-doc roles working but logs them, and can turn them off", async () => {
    userDocs.set("legacy", { admin: true });
    expect((await resolveAccessContext(res({ uid: "legacy" }))).isAdmin).toBe(true);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ event: "admin_role_from_user_doc", uid: "legacy" }), expect.any(String));
    vi.stubEnv("BLUEPRINT_ADMIN_ROLE_DOC_FALLBACK", "0");
    expect((await resolveAccessContext(res({ uid: "legacy" }))).isAdmin).toBe(false);
  });

  it("does not log a doc role that a claim already grants", async () => {
    userDocs.set("both", { admin: true });
    await resolveAccessContext(res({ uid: "both", admin: true }));
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe("launch readiness alerting", () => {
  it("alerts when the first readiness snapshot after boot is not ready", async () => {
    const { maybeAlertOnLaunchReadinessTransition } = await import("../utils/ops-alerts");
    await maybeAlertOnLaunchReadinessTransition({ status: "not_ready", blockers: ["redis: REDIS_URL is not set"], warnings: [], checks: {} });
    expect(sendSlackMessage).toHaveBeenCalledWith(expect.stringContaining("NOT ready after boot"));
    expect(sendSlackMessage).toHaveBeenCalledWith(expect.stringContaining("REDIS_URL"));
    // The same state on the next check does not repeat.
    await maybeAlertOnLaunchReadinessTransition({ status: "not_ready", blockers: [], warnings: [], checks: {} });
    expect(sendSlackMessage).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when the first snapshot is ready", async () => {
    const { maybeAlertOnLaunchReadinessTransition } = await import("../utils/ops-alerts");
    await maybeAlertOnLaunchReadinessTransition({ status: "ready", blockers: [], warnings: [], checks: {} });
    expect(sendSlackMessage).not.toHaveBeenCalled();
  });
});

describe("Resend quota detection", () => {
  it("recognises quota rejections and not ordinary failures", () => {
    expect(isResendQuotaError({ name: "daily_quota_exceeded", statusCode: 429 })).toBe(true);
    expect(isResendQuotaError({ name: "monthly_quota_exceeded", statusCode: 429 })).toBe(true);
    expect(isResendQuotaError({ statusCode: 429, message: "You have reached your daily email sending quota" })).toBe(true);
    expect(isResendQuotaError({ name: "rate_limit_exceeded", statusCode: 429, message: "Too many requests" })).toBe(false);
    expect(isResendQuotaError({ name: "validation_error", statusCode: 422 })).toBe(false);
    expect(isResendQuotaError(null)).toBe(false);
  });
});
