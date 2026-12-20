// @vitest-environment node
import { createServer, type Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore as store, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { buildLegalAcceptanceRecord } from "../../client/src/lib/legalAcceptance";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/accountInvitations", () => ({ accountHasAdmission: async () => true }));

import { accessRecordId } from "../utils/robotTeamEarlyAccess";
import { stationRevisionForReport } from "../utils/companyStation";
const email = "owner@example.test", uid = "owner";
const companyId = accessRecordId(email);
const station = "companyStations/" + companyId, account = "robotTeamAccess/" + companyId;
const initial = { version: 0, config: { robot: "Arm 6", wristCamera: "Camera X1", sdk: "2.7" }, attachToReports: false };
const linkFor = (id = uid) => store.runTransaction(tx => stationRevisionForReport(tx as never, { companyId, uid: id }));
let server: Server, base: string;

beforeAll(async () => {
  const { default: router } = await import("../routes/workspace");
  const app = express();
  app.use(express.json(), (req, res, next) => {
    res.locals.firebaseUser = { uid: req.headers["x-user"] || uid, email, email_verified: !req.headers["x-unverified"] };
    next();
  });
  app.use(router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});
beforeEach(() => {
  state.docs.clear();
  state.docs.set("users/owner", { buyerType: "robot_team" });
  state.docs.set("users/other", { buyerType: "robot_team" });
  state.docs.set("users/site", { buyerType: "site_operator" });
  state.docs.set(account, { email, status: "approved", partnerRole: "deployment", termsAcceptedByUid: uid,
    termsAcceptance: buildLegalAcceptanceRecord({ acceptedAt: "2026-12-17T12:00:00.000Z" }) });
});
async function api(input?: unknown, headers: Record<string, string> = {}, path = "/station") {
  const response = await fetch(base + path, { method: input ? "PUT" : "GET", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(input) });
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
}

describe("private company station", () => {
  it("stays out of the workspace snapshot, links only after opting in and clears all equipment without reusing a number", async () => {
    expect((await api()).body).toEqual({ version: 0, config: null, attachToReports: false });
    expect(await linkFor()).toBeUndefined();
    expect(await api(initial)).toMatchObject({ status: 200, cache: "private, no-store", body: { ...initial, version: 1 } });
    expect((await api()).body).toEqual({ ...initial, version: 1 });
    expect(await linkFor()).toBeUndefined();
    expect(JSON.stringify((await api(undefined, {}, "/")).body)).not.toContain("Camera X1");
    expect((await api({ ...initial, version: 1 })).body.version).toBe(1);
    expect((await api({ ...initial, version: 1, attachToReports: true })).body.version).toBe(2);
    expect(await linkFor()).toBe(2);
    expect(await linkFor("other")).toBeUndefined();
    expect((await api({ ...initial, version: 1 })).status).toBe(409);
    expect((await api({ version: 2, config: null, attachToReports: false })).body.version).toBe(3);
    expect(state.docs.get(station)?.revisions).toEqual([]);
    expect(await linkFor()).toBeUndefined();
    expect((await api({ ...initial, version: 3 })).body.version).toBe(4);
  });
  it("bounds revision history", async () => {
    for (let version = 0; version < 26; version++) {
      const result = await api({ ...initial, version, config: { robot: "Model " + version } });
      expect(result.status).toBe(200);
    }
    const versions = state.docs.get(station)?.revisions as Array<{version: number}>;
    expect(versions).toHaveLength(24);
    expect(versions[0].version).toBe(3);
    expect((await api()).body.config.robot).toBe("Model 25");
  });
  it("rejects another account and an unverified or site account on both reads and writes", async () => {
    for (const headers of [{ "x-user": "site" }, { "x-user": "other" }, { "x-unverified": "1" }]) {
      for (const body of [initial, undefined]) expect((await api(body, headers)).status).toBe(403);
    }
    expect(state.docs.has(station)).toBe(false);
  });
  it.each([{ status: "declined" }, { partnerRole: "technology" }, { internal_test_company: {} },
    { termsAcceptance: {} }, { email: "somebody-else@example.test" }])("rechecks access for %o", async changes => {
    await api({ ...initial, attachToReports: true });
    state.docs.set(account, { ...state.docs.get(account), ...changes });
    expect((await api()).status).toBe(403);
    expect((await api(initial)).status).toBe(403);
    expect(await linkFor()).toBeUndefined();
  });
  it("never hands a previous signer's data to another UID", async () => {
    await api({ ...initial, attachToReports: true });
    state.docs.set(account, { ...state.docs.get(account), termsAcceptedByUid: "other" });
    expect((await api(undefined, { "x-user": "other" })).status).toBe(403);
    expect(await linkFor("other")).toBeUndefined();
  });
  it("refuses IDs, unexpected keys or invalid configurations", async () => {
    for (const input of [{ ...initial, companyId: "other" }, { ...initial, ownerUid: "other" },
      { ...initial, config: { robot: "Arm", serial: "1234" } }, { ...initial, config: { robot: "192.168.1.10" } },
      { ...initial, config: { robot: "Robot 5", sdk: "test@example.com" } }, { ...initial, config: {} }]) {
      expect((await api(input)).status).toBe(400);
    }
    expect(state.docs.has(station)).toBe(false);
  });
});
