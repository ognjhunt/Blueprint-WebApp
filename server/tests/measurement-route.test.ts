// @vitest-environment node
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { csrfProtection } from "../middleware/csrf";
import { requireAdminRole } from "../middleware/requireAdminRole";

const read = vi.hoisted(() => vi.fn(async () => ({ truncated: false, events: [] })));
const ingest = vi.hoisted(() => vi.fn(async () => "accepted"));
vi.mock("../utils/measurement", () => ({ readMeasurementWindow: read, ingestMeasurement: ingest }));
vi.mock("../utils/access-control", () => ({
  hasAnyRole: async (res: express.Response, roles: string[]) => roles.includes(res.locals.firebaseUser.role),
}));
import { adminMeasurementRouter } from "../routes/admin-measurement";
import { measurementRequestGuard, measurementRouter } from "../routes/measurement";

let server: Server, base: string;
beforeAll(async () => {
  const app = express();
  app.post("/api/measurement", ...measurementRequestGuard);
  app.use("/api/measurement", csrfProtection, measurementRouter);
  app.use("/api/admin/measurement", csrfProtection, (req, res, next) => {
    if (req.get("authorization")) res.locals.firebaseUser = { role: req.get("authorization") };
    next();
  }, requireAdminRole, adminMeasurementRouter);
  await new Promise<void>(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

describe("measurement HTTP boundaries", () => {
  it("requires JSON, CSRF, bounded bodies and an exact path without query data", async () => {
    const url = base + "/api/measurement";
    const post = (body: string, token = true, path = url) => fetch(path, { method: "POST", body,
      headers: { "content-type": "application/json", ...(token ? { cookie: "csrf_token=valid", "x-csrf-token": "valid" } : {}) } });
    expect((await post("{}" , false)).status).toBe(403);
    expect((await post('{"bad":')).status).toBe(400);
    expect((await post(JSON.stringify({ value: "a".repeat(2048) }))).status).toBe(413);
    expect((await post("{}", true, url + "?extra=1")).status).toBe(400);
    expect(ingest).not.toHaveBeenCalled();
    expect((await post("{}")).status).toBe(204);
  });

  it("refuses a burst before processing more measurements", async () => {
    const post = () => fetch(base + "/api/measurement", { method: "POST", body: "{}",
      headers: { "content-type": "application/json", cookie: "csrf_token=valid", "x-csrf-token": "valid" } });
    let status = 0;
    for (let i = 0; i < 121 && status !== 429; i++) status = (await post()).status;
    expect(status).toBe(429);
    const calls = ingest.mock.calls.length;
    expect((await post()).status).toBe(429);
    expect(ingest.mock.calls.length).toBe(calls);
  });

  it("binds production authentication and limits staff to bounded reports", async () => {
    const source = readFileSync("server/routes.ts", "utf8");
    expect(source).toContain('"/api/admin/measurement", csrfProtection, verifyFirebaseToken, requireAdminRole, adminMeasurementRouter');
    const get = (query: string, role?: string) => fetch(base + "/api/admin/measurement" + query, { headers: role ? { authorization: role } : {} });
    expect((await get("")).status).toBe(401);
    expect((await get("", "member")).status).toBe(403);
    expect((await get("?days=99", "admin")).status).toBe(400);
    expect((await get("?days=1&raw=1", "admin")).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
    const response = await get("?days=1", "ops");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).not.toHaveProperty("events");
    expect(read).toHaveBeenCalledWith(1, expect.any(Number));
    read.mockRejectedValueOnce(new Error("private service error"));
    const failure = await get("", "admin");
    expect(failure.status).toBe(503);
    expect(await failure.text()).not.toContain("private service error");
  });
});
