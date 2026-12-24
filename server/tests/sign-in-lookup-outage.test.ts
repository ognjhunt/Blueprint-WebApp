// @vitest-environment node
/**
 * A failed account lookup is our trouble, not a bad sign-in: 503, still never admitted. A bad token is still 401, and on
 * the library it is still a stranger.
 */
import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
const logged = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ authAdmin: sdk, dbAdmin: null, default: { auth: () => sdk } }));
vi.mock("../logger", () => ({ logger: { warn: logged.warn, info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
const { default: verifyFirebaseToken } = await import("../middleware/verifyFirebaseToken");
const { default: robotTeamAccess } = await import("../routes/robot-team-access");

let server: Server, base = "";
const admitted = vi.fn();
beforeEach(async () => {
  sdk.verifyIdToken.mockReset(); admitted.mockReset(); logged.warn.mockReset();
  vi.stubEnv("BLUEPRINT_LOCAL_WEBAPP_ROUTE_PROOF_AUTH_TOKEN", "");
  const app = express();
  app.get("/private", verifyFirebaseToken, (_req, res) => { admitted(); res.json({ ok: true }); });
  app.use("/api/robot-team-access", robotTeamAccess);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => { server.closeAllConnections(); server.close(); vi.unstubAllEnvs(); });

const ask = (path: string) => fetch(base + path, { headers: { Authorization: "Bearer some-token" } });
const failure = (code: string, message = "private detail") => Object.assign(new Error(message), { code });

const bad = [
  failure("auth/id-token-expired"), failure("auth/id-token-revoked"), failure("auth/user-disabled"), failure("auth/user-not-found"),
  failure("auth/invalid-id-token"), failure("auth/argument-error", "Decoding Firebase ID token failed."),
  failure("auth/argument-error", "Firebase ID token has invalid signature."),
  failure("auth/argument-error", "Firebase ID token has \"kid\" claim which does not correspond to a known public key."),
];
const outage = [
  failure("app/network-error", "Error while making request: connect ECONNREFUSED. Error code: ECONNREFUSED"),
  failure("app/network-timeout", "Error while making request: timeout of 25000ms exceeded."),
  failure("auth/internal-error"), failure("auth/insufficient-permission"),
  // The signing keys could not be fetched: the SDK gives a rubbish token's own code.
  failure("auth/argument-error", "Error while making request: connect ECONNREFUSED. Error code: ECONNREFUSED"),
  failure("auth/argument-error", "Error fetching public keys for Google certs: server_error"),
  new Error("account lookup unavailable"),
];

describe("signed-in routes", () => {
  it.each(bad.map(error => [error.code, error.message, error] as const))("answers 401 for %s (%s)", async (_code, _message, error) => {
    sdk.verifyIdToken.mockRejectedValue(error);
    const response = await ask("/private");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Your sign-in has expired." });
    expect(admitted).not.toHaveBeenCalled();
  });

  it.each(outage.map(error => [String((error as { code?: string }).code), error.message, error] as const))(
    "answers 503 for %s (%s), and admits nobody", async (_code, _message, error) => {
      sdk.verifyIdToken.mockRejectedValue(error);
      const response = await ask("/private");
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "Sign-in isn't working on our side right now. Please try again shortly." });
      expect(admitted).not.toHaveBeenCalled();
      expect(logged.warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(logged.warn.mock.calls)).not.toContain(error.message);
    });
});

describe("the job library", () => {
  it("answers 503 while the lookup fails, rather than treating an approved company as a stranger", async () => {
    sdk.verifyIdToken.mockRejectedValue(outage[0]);
    const response = await ask("/api/robot-team-access/me");
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("access");
  });

  it("still shows a bad token the application", async () => {
    sdk.verifyIdToken.mockRejectedValue(bad[0]);
    const response = await ask("/api/robot-team-access/me");
    expect(response.status).toBe(200);
    expect((await response.json()).access).toMatchObject({ signedIn: false, allowed: false });
  });
});
