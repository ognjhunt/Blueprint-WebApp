// @vitest-environment node
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND } from "../../client/src/data/brand";
import { COMPANY } from "../../client/src/data/company";
import { csrfCookieHandler, csrfProtection } from "../middleware/csrf";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { verificationEmailRouter } from "../routes/verification-email";
import { createSiteClaimToken } from "../utils/request-review-auth";
import { verificationEmail } from "../utils/verificationEmail";

const admin = vi.hoisted(() => ({
  getUser: vi.fn(), verifyIdToken: vi.fn(), generateEmailVerificationLink: vi.fn(),
}));
const mail = vi.hoisted(() => ({ sendEmail: vi.fn(), privateEmailAvailable: vi.fn() }));
const warn = vi.hoisted(() => vi.fn());
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ authAdmin: admin }));
vi.mock("../utils/email", () => mail);
vi.mock("../logger", () => ({ logger: { warn } }));
vi.mock("../utils/rate-limit-redis", () => ({ createRateLimitRedisStore: () => undefined }));

const claimMatches = vi.fn();
const account = { uid: "site-1", email: "owner@example.com", disabled: false, emailVerified: false };
const action = "https://test-id.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=fixture-only&lang=en";
let server: Server, url: string, cookie: string, csrf: string;
beforeEach(async () => {
  vi.resetAllMocks();
  vi.stubEnv("FIREBASE_PROJECT_ID", "test-id");
  admin.verifyIdToken.mockResolvedValue({ uid: account.uid, email: account.email });
  admin.getUser.mockResolvedValue(account);
  admin.generateEmailVerificationLink.mockImplementation(async (_email, settings) =>
    action + (settings ? "&continueUrl=" + encodeURIComponent(settings.url) : ""));
  mail.privateEmailAvailable.mockReturnValue(true);
  claimMatches.mockResolvedValue(true);
  mail.sendEmail.mockImplementation(async options => ({ sent: await options.privateRecipient() }));
  const app = express();
  app.use(express.json());
  app.get("/api/csrf", csrfCookieHandler);
  app.use("/api/workspace/verification-email", csrfProtection, verifyFirebaseToken, verificationEmailRouter(claimMatches));
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  url = base + "/api/workspace/verification-email";
  const response = await fetch(base + "/api/csrf");
  cookie = response.headers.get("set-cookie")!.split(";")[0];
  csrf = (await response.json()).csrfToken;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});
function request(body: unknown, authorization = "Bearer test-session", csrfToken = csrf) {
  return fetch(url, { method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", authorization, cookie, "X-CSRF-Token": csrfToken } });
}
describe("account verification email", () => {
  it.each([undefined, "/jobs/line-2", "/contact/robot-team?claim=my-team#job-2", "/app/results/task-2"])(
    "keeps the original action and safe return path %s for the signed-in address", async returnTo => {
      const response = await request({ returnTo });
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ ok: true });
      expect(admin.verifyIdToken).toHaveBeenCalledWith("test-session", true);
      const destination = returnTo && BRAND.origin + returnTo;
      expect(admin.generateEmailVerificationLink).toHaveBeenCalledWith(account.email,
        destination ? { url: destination, handleCodeInApp: false } : undefined);
      const message = mail.sendEmail.mock.calls[0][0];
      expect(message).toMatchObject({ to: account.email, fromName: BRAND.name,
        fromEmail: COMPANY.contacts.hello, replyTo: COMPANY.contacts.support });
      const expected = BRAND.origin + "/__/auth/action?mode=verifyEmail&oobCode=fixture-only&lang=en"
        + (destination ? "&continueUrl=" + encodeURIComponent(destination) : "");
      expect(message.text).toContain(expected);
      expect(message.html).toContain('href="' + expected.replaceAll("&", "&amp;") + '"');
      expect(message.html).toContain(">Verify email address</a>");
      expect(message.html + message.text).not.toMatch(/firebaseapp\.com|blueprint/i);
      expect(admin.getUser).toHaveBeenCalledTimes(2);
    });
  it("checks the claim with the account both before generation and before delivery", async () => {
    const token = createSiteClaimToken("job1");
    const returnTo = "/claim/" + token + "?auto=1";
    const response = await request({ returnTo });
    expect(response.status).toBe(200);
    expect(claimMatches).toHaveBeenCalledWith("job1", account.uid, account.email);
    expect(claimMatches).toHaveBeenCalledTimes(2);
    expect(mail.sendEmail.mock.calls[0][0].text).toContain(encodeURIComponent(BRAND.origin + returnTo));
    claimMatches.mockResolvedValue(false);
    expect((await request({ returnTo })).status).toBe(403);
    expect((await request({ returnTo: "/claim/" + createSiteClaimToken("job1", -2) + "?auto=1" })).status).toBe(403);
    expect(mail.sendEmail).toHaveBeenCalledOnce();
  });
  it("refuses a missing token, a missing CSRF proof and a revoked session", async () => {
    expect((await request({}, "")).status).toBe(401);
    expect((await request({}, "Bearer test-session", "")).status).toBe(403);
    admin.verifyIdToken.mockRejectedValueOnce({ code: "auth/id-token-revoked" });
    expect((await request({})).status).toBe(401);
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });
  it.each([{ email: "someone@example.com" }, { to: "other@example.com" }, { returnTo: "https://outside.example/jobs" },
    { returnTo: "//external.example" }, { returnTo: "/jobs/job?url=bad" }, { returnTo: "/contact/robot-team\n" },
    { returnTo: "/claim/unsigned?auto=1" }, { returnTo: "/admin" }])("rejects a caller-supplied destination %j", async body => {
    expect((await request(body)).status).toBe(400);
    expect(admin.generateEmailVerificationLink).not.toHaveBeenCalled();
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });
  it.each([{ email: "new@example.com" }, { disabled: true }, { emailVerified: true }])(
    "does not send for a changed account %j", async change => {
      admin.getUser.mockResolvedValue({ ...account, ...change });
      expect((await request({})).status).toBe(403);
      expect(mail.sendEmail).not.toHaveBeenCalled();
    });
  it("withholds delivery if the address changes in the queue, or test forwarding is active", async () => {
    admin.getUser.mockResolvedValueOnce(account).mockResolvedValueOnce({ ...account, email: "other@example.com" });
    expect((await request({})).status).toBe(503);
    mail.privateEmailAvailable.mockReturnValue(false);
    expect((await request({})).status).toBe(503);
    expect(admin.generateEmailVerificationLink).toHaveBeenCalledOnce();
  });
  it("never logs or returns the link, email or provider response", async () => {
    mail.sendEmail.mockRejectedValueOnce(new Error(action + account.email));
    const response = await request({});
    expect(response.status).toBe(503);
    expect(JSON.stringify(warn.mock.calls) + await response.text()).not.toMatch(/fixture-only|owner@example/);
    expect(mail.sendEmail).toHaveBeenCalledOnce();
  });
  it("limits a mailbox including its plus aliases", async () => {
    for (let i = 0; i < 3; i++) expect((await request({})).status).toBe(200);
    admin.verifyIdToken.mockResolvedValueOnce({ uid: "other", email: "owner+tag@example.com" });
    expect((await request({})).status).toBe(429);
    expect(mail.sendEmail).toHaveBeenCalledTimes(3);
  });
  it.each([action.replace("test-id", "another"), action.replace("https:", "http:"), action.replace("action?", "other?"),
    action.replace("verifyEmail", "resetPassword"), action.replace("fixture-only", ""), action + "&oobCode=extra",
    action + "&continueUrl=https://evil.example", action + "#extra"])("rejects unexpected provider output", raw => {
    expect(() => verificationEmail(raw)).toThrow();
  });
});
