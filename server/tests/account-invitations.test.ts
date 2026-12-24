// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
const auth = vi.hoisted(() => ({ getUserByEmail: vi.fn(), createUser: vi.fn(), createCustomToken: vi.fn() }));
// A sign-in link also starts its own send as it is queued (`outbox-delivery-order.test.ts`). Here the test drives delivery.
vi.mock("../utils/captureOutbox", async importOriginal => ({ ...await importOriginal<typeof import("../utils/captureOutbox")>(),
  deliverOutboxRow: vi.fn(async () => undefined) }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({ dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore, authAdmin: auth, storageAdmin: null, default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP" } } } }));
vi.mock("../utils/field-encryption", () => ({ decryptInboundRequestForAdmin: async (record: unknown) => record }));
vi.mock("../utils/rate-limit-redis", () => ({ createRateLimitRedisStore: () => undefined }));
import { createAccountInvitationToken, createSiteClaimToken, verifyAccountInvitationToken } from "../utils/request-review-auth";
import { accountHasAdmission, redeemAccountInvitation, requestAccountInvitationAgain, resolveAccountInvitation, robotTeamAccountInvitation } from "../utils/accountInvitations";
import { accessRecordId, type RobotTeamAccessRecord } from "../utils/robotTeamEarlyAccess";
import router, { NEW_INVITATION_LINK_ANSWER } from "../routes/account-invitations";
import { csrfProtection } from "../middleware/csrf";
const email = "team@robot.example";
const approved: RobotTeamAccessRecord = { name: "Team", email, company: "Robot Co", website: null, robot: "Arm", workWanted: "Picking", region: null, status: "approved", appliedAtIso: "2026-10-01T00:00:00Z", updatedAtIso: "2026-10-09T00:00:00Z", decidedAtIso: "2026-10-09T00:00:00Z", decidedBy: "ops@example.com", decisionNote: "Reviewed" };
const robotRef = `robotTeamAccess/${accessRecordId(email)}`;
beforeEach(() => {
  state.docs.clear(); vi.clearAllMocks();
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "test-account-invitation-purpose-secret");
  auth.getUserByEmail.mockRejectedValue(Object.assign(new Error("Absent"), { code: "auth/user-not-found" }));
  auth.createUser.mockResolvedValue({}); auth.createCustomToken.mockResolvedValue("custom-session");
  state.docs.set(robotRef, structuredClone(approved));
});
afterEach(() => vi.unstubAllEnvs());
describe("approval before account creation", () => {
  it("rejects missing, tampered, expired, and wrong-purpose invitations", async () => {
    const valid = robotTeamAccountInvitation(approved);
    const expired = createAccountInvitationToken({ email, workspaceType: "robot_team", sourceId: accessRecordId(email), revision: approved.decidedAtIso! }, -1);
    for (const token of ["", `${valid}x`, `${valid}.extra`, expired, createSiteClaimToken("site-1")]) {
      expect(verifyAccountInvitationToken(token)).toBeNull();
      await expect(redeemAccountInvitation(token, "link")).rejects.toMatchObject({ status: 403 });
    }
    expect(auth.createUser).not.toHaveBeenCalled();
  });
  it("rechecks manual approval at redemption even after inspection and with the library opened", async () => {
    const token = robotTeamAccountInvitation(approved);
    await expect(resolveAccountInvitation(token)).resolves.toMatchObject({ email, workspaceType: "robot_team" });
    vi.stubEnv("BLUEPRINT_ROBOT_TEAM_EARLY_ACCESS", "0");
    state.docs.set(robotRef, { ...approved, status: "declined" });
    expect(await accountHasAdmission(email, "robot_team")).toBe(false);
    await expect(redeemAccountInvitation(token, "google")).rejects.toMatchObject({ status: 403 });
    expect(auth.createUser).not.toHaveBeenCalled();
  });
  it("uses the intended job from the approved record", async () => {
    const token = robotTeamAccountInvitation(approved);
    state.docs.set(robotRef, { ...approved, returnToJob: "/jobs/carton-job", optionalUpdates: true });
    await expect(resolveAccountInvitation(token)).resolves.toMatchObject({ returnTo: "/jobs/carton-job" });
    await expect(resolveAccountInvitation(token)).resolves.not.toHaveProperty("optionalUpdates");
    state.docs.set(robotRef, { ...approved, returnToJob: "//outside.example/jobs/carton-job" });
    await expect(resolveAccountInvitation(token)).resolves.toMatchObject({ returnTo: "/contact/robot-team" });
  });
  it("invalidates a prior decision revision and refuses role escalation", async () => {
    const token = robotTeamAccountInvitation(approved);
    state.docs.set(robotRef, { ...approved, decidedAtIso: "later-review" });
    await expect(resolveAccountInvitation(token)).rejects.toMatchObject({ status: 403 });
    const forgedRole = createAccountInvitationToken({ email, workspaceType: "site_operator", sourceId: accessRecordId(email), revision: approved.decidedAtIso! });
    await expect(resolveAccountInvitation(forgedRole)).rejects.toMatchObject({ status: 403 });
  });
  it("creates the approved account with no password and signs it in, verified by the invitation it was emailed", async () => {
    expect(await redeemAccountInvitation(robotTeamAccountInvitation(approved), "link")).toEqual({ customToken: "custom-session" });
    expect(auth.createUser).toHaveBeenCalledWith({ uid: `invited_${accessRecordId(email)}`, email, emailVerified: true, displayName: "Team" });
    expect(auth.createCustomToken).toHaveBeenCalledWith(`invited_${accessRecordId(email)}`);
  });

  it("signs in once: when the account exists, the invitation gives no session", async () => {
    const token = robotTeamAccountInvitation(approved);
    expect(await redeemAccountInvitation(token, "link")).toEqual({ customToken: "custom-session" });
    auth.getUserByEmail.mockResolvedValue({ uid: `invited_${accessRecordId(email)}` });
    await expect(redeemAccountInvitation(token, "link")).rejects.toMatchObject({ status: 409, code: "account_already_exists" });
    expect(auth.createCustomToken).toHaveBeenCalledTimes(1);
  });
  it("never replaces existing credentials or returns a session for Google preparation", async () => {
    auth.getUserByEmail.mockResolvedValue({ uid: "existing-user" });
    const token = robotTeamAccountInvitation(approved);
    await expect(redeemAccountInvitation(token, "link")).rejects.toMatchObject({ status: 409 });
    expect(await redeemAccountInvitation(token, "google")).toEqual({ ready: true });
    expect(auth.createUser).not.toHaveBeenCalled(); expect(auth.createCustomToken).not.toHaveBeenCalled();
  });
  it("leaves sites open without approval or prerequisites", async () => {
    state.docs.clear();
    expect(await accountHasAdmission("new-site@example.com", "site_operator")).toBe(true);
    expect(await accountHasAdmission("new-site@example.com", "robot_team")).toBe(false);
  });
});
describe("a lapsed or used invitation is no dead end", () => {
  const lapsed = () => createAccountInvitationToken({ email, workspaceType: "robot_team", sourceId: accessRecordId(email), revision: approved.decidedAtIso! }, -60 * 60 * 24);
  const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/")).map(([key, value]) => ({ key, ...(value as Record<string, any>) }));
  it("emails a fresh invitation to the approved address from a lapsed one, with no owner press", async () => {
    const token = lapsed();
    expect(verifyAccountInvitationToken(token)).toBeNull();
    await requestAccountInvitationAgain(token, Date.parse("2026-12-10T10:00:00Z"));
    const rows = outbox();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "robot_team_access_approved", to: email });
    expect(rows[0].body).toContain("/signup/business?invitation=");
    expect(auth.createUser).not.toHaveBeenCalled();
  });
  it("sends one a time: a second press inside five minutes adds nothing, a later one sends again", async () => {
    const token = lapsed(), at = Date.parse("2026-12-10T10:00:00Z");
    await requestAccountInvitationAgain(token, at);
    await requestAccountInvitationAgain(token, at + 60_000);
    expect(outbox()).toHaveLength(1);
    await requestAccountInvitationAgain(token, at + 6 * 60_000);
    expect(outbox()).toHaveLength(2);
  });
  it("sends a sign-in link, not another invitation, when the invitation was used and the account exists", async () => {
    auth.getUserByEmail.mockResolvedValue({ uid: `invited_${accessRecordId(email)}` });
    await requestAccountInvitationAgain(robotTeamAccountInvitation(approved), Date.parse("2026-12-10T10:00:00Z"));
    expect(outbox().map(row => row.kind)).toEqual(["robot_team_sign_in_link"]);
  });
  it("sends nothing for a forged, wrong-purpose, long-lapsed, withdrawn or re-bound invitation", async () => {
    const forged = createAccountInvitationToken({ email: "other@robot.example", workspaceType: "robot_team", sourceId: accessRecordId(email), revision: approved.decidedAtIso! });
    const longLapsed = createAccountInvitationToken({ email, workspaceType: "robot_team", sourceId: accessRecordId(email), revision: approved.decidedAtIso! }, -60 * 60 * 24 * 31);
    const site = createAccountInvitationToken({ email, workspaceType: "site_operator", sourceId: accessRecordId(email), revision: approved.decidedAtIso! });
    for (const token of ["", `${lapsed()}x`, createSiteClaimToken("site-1"), forged, longLapsed, site]) await requestAccountInvitationAgain(token);
    state.docs.set(robotRef, { ...approved, status: "declined" });
    await requestAccountInvitationAgain(lapsed());
    expect(outbox()).toHaveLength(0);
  });
  it("answers the same for every invitation, with the limit of the other link requests", async () => {
    const app = express(); app.use(express.json()); app.use(csrfProtection, router);
    const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const post = (body: Record<string, unknown>) => fetch(`${base}/renew`, { method: "POST", headers: { "Content-Type": "application/json", cookie: "csrf_token=proof", "x-csrf-token": "proof" }, body: JSON.stringify(body) });
    try {
      const known = await post({ invitation: lapsed() }), unknown = await post({ invitation: "not-an-invitation" });
      expect(known.status).toBe(202); expect(unknown.status).toBe(202);
      expect(await known.json()).toEqual(NEW_INVITATION_LINK_ANSWER); expect(await unknown.json()).toEqual(NEW_INVITATION_LINK_ANSWER);
      expect(outbox()).toHaveLength(1);
      expect((await post({ invitation: lapsed(), email: "x@y.example" })).status).toBe(400);
      let last = 202; for (let i = 0; i < 6; i += 1) last = (await post({ invitation: "x" })).status;
      expect(last).toBe(429);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });
});
describe("public invitation endpoints", () => {
  let server: Server, base: string;
  beforeEach(async () => {
    const app = express(); app.use(express.json());
    app.use((req, res, next) => { if (req.headers["x-staff"] === "1") res.locals.firebaseUser = { uid: "ops", email: "ops@example.com", ops: true }; next(); });
    app.use(csrfProtection, router); server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
  async function post(path: string, body: Record<string, unknown>, extra: Record<string, string> = {}) { return fetch(`${base}/${path}`, { method: "POST", headers: { "Content-Type": "application/json", cookie: "csrf_token=proof", "x-csrf-token": "proof", ...extra }, body: JSON.stringify(body) }); }
  it("requires CSRF before any account is provisioned", async () => {
    const response = await post("redeem", { invitation: robotTeamAccountInvitation(approved), mode: "link", acceptedTerms: true }, { "x-csrf-token": "wrong" });
    expect(response.status).toBe(403);
    expect(auth.createUser).not.toHaveBeenCalled();
  });
  it("denies signup without an invitation and rejects extra email/role overrides or absent terms", async () => {
    const invitation = robotTeamAccountInvitation(approved);
    for (const body of [{ mode: "link", acceptedTerms: true }, { invitation, mode: "password", password: "password123", acceptedTerms: true }, { invitation, mode: "google", email: "attacker@example.com", acceptedTerms: true }, { invitation, mode: "google", workspaceType: "site_operator", acceptedTerms: true }, { invitation, mode: "google" }]) {
      expect((await post("redeem", body)).status).toBe(400);
    }
    expect(auth.createUser).not.toHaveBeenCalled();
  });
  it("returns only the invited setup details, without the approval revision or a session", async () => {
    const response = await post("inspect", { invitation: robotTeamAccountInvitation(approved) });
    expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ email, name: "Team", organization: "Robot Co", workspaceType: "robot_team", returnTo: "/contact/robot-team", accountExists: false });
    expect(auth.createUser).not.toHaveBeenCalled();
  });
  it("says a used invitation's account exists, to the holder of a valid link only", async () => {
    auth.getUserByEmail.mockResolvedValue({ uid: "existing-user" });
    const used = await post("inspect", { invitation: robotTeamAccountInvitation(approved) });
    expect((await used.json()).accountExists).toBe(true);
    // A link that does not verify learns nothing of the address.
    const invalid = await post("inspect", { invitation: `${robotTeamAccountInvitation(approved)}x` });
    expect(invalid.status).toBe(403);
    expect(JSON.stringify(await invalid.json())).not.toContain("accountExists");
  });
});
