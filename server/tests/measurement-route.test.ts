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
const rangeRead = vi.hoisted(() => vi.fn(async () => ({ truncated: false, events: [] })));
vi.mock("../utils/measurement", () => ({ readMeasurementRange: rangeRead, readMeasurementWindow: read, ingestMeasurement: ingest }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
}));
vi.mock("../utils/access-control", () => ({
  resolveExecutionAccessContext: async (res: express.Response) => ({ isOps: res.locals.firebaseUser.role === "ops" }),
  hasAnyRole: async (res: express.Response, roles: string[]) => roles.includes(res.locals.firebaseUser.role),
}));
import { adminMeasurementRouter } from "../routes/admin-measurement";
import { measurementRequestGuard, measurementRouter } from "../routes/measurement";

let server: Server, base: string;
beforeAll(async () => {
  const app = express();
  app.post("/api/measurement", ...measurementRequestGuard);
  app.use("/api/measurement", csrfProtection, measurementRouter);
  app.use("/api/admin/measurement", express.json(), csrfProtection, (req, res, next) => {
    if (req.get("authorization")) res.locals.firebaseUser = { role: req.get("authorization"), uid: "staff",
      email_verified: req.get("verified") === "yes", localRouteProof: req.get("proof") === "local" };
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
    // Room for a flush of twenty events, and no more.
    expect((await post(JSON.stringify({ value: "a".repeat(16384) }))).status).toBe(413);
    expect((await post("{}", true, url + "?extra=1")).status).toBe(400);
    expect(ingest).not.toHaveBeenCalled();
    expect((await post("{}")).status).toBe(204);
  });

  it("takes a full flush of twenty events", async () => {
    const event = { id: "542bf366-cf63-4dc9-9116-4767b96cbd96", name: "click", ageMs: 60000, target: "email_updates", page: "companies" };
    const response = await fetch(base + "/api/measurement", { method: "POST", body: JSON.stringify({ events: Array(20).fill(event) }),
      headers: { "content-type": "application/json", cookie: "csrf_token=valid", "x-csrf-token": "valid" } });
    expect(response.status).toBe(204);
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

it("checks verified operator access and protects stored spend from stale edits or unexpected fields", async () => {
  const midnight = Math.floor(Date.now() / 86400000) * 86400000;
  const range = { from: new Date(midnight - 86400000).toISOString().slice(0, 16),
    until: new Date(midnight).toISOString().slice(0, 16), zone: "UTC" };
  const entry = { ad: "120252725030760564", cents: 12345, revision: 0 };
  const path = base + "/api/admin/measurement";
  const save = (headers = {}, row = {}) => fetch(path + "/costs", {
    method: "POST", body: JSON.stringify({ range, entry: { ...entry, ...row } }),
    headers: { authorization: "ops", verified: "yes", "content-type": "application/json",
      cookie: "csrf_token=valid", "x-csrf-token": "valid", ...headers },
  });
  for (const headers of [{ authorization: "admin" }, { verified: "no" }, { proof: "local" }, { "x-csrf-token": "invalid" }]) {
    expect((await save(headers)).status).toBe(403);
  }
  expect((await save({}, { description: "forbidden" })).status).toBe(400);
  expect((await save()).status).toBe(200);
  expect((await save()).status).toBe(409);
  const result = await fetch(path + "?" + new URLSearchParams(range), { headers: { authorization: "ops", verified: "yes" } });
  expect(result.status).toBe(200);
  expect(rangeRead).toHaveBeenCalledWith(midnight - 86400000, midnight);
  expect(await result.json()).toMatchObject({ costs: { entries: [{ ...entry, revision: 1 }] } });
});

it("confirms paid visits from the ad results saved for exactly the dates on screen", async () => {
  const midnight = Math.floor(Date.now() / 86400000) * 86400000;
  const window = (days: number) => ({ from: new Date(midnight - days * 86400000).toISOString().slice(0, 16),
    until: new Date(midnight).toISOString().slice(0, 16), zone: "UTC" });
  const path = base + "/api/admin/measurement";
  const ad = "120252725164200564";
  const saved = await fetch(path + "/costs", { method: "POST", body: JSON.stringify({ range: window(2), entry: { ad, cents: 100, revision: 0, outbound: 1 } }),
    headers: { authorization: "ops", verified: "yes", "content-type": "application/json", cookie: "csrf_token=valid", "x-csrf-token": "valid" } });
  expect(saved.status).toBe(200);
  const events = ["one", "two"].map(session => ({ id: session, name: "page_view", page: "home", at: midnight - 1000, analytics: true, marketing: false,
    replay: false, visitor: session, session, tags: { source: "fb", medium: "paid_social", ad } }));
  const paid = async (days: number) => {
    rangeRead.mockResolvedValueOnce({ truncated: false, events } as never);
    return (await (await fetch(path + "?" + new URLSearchParams(window(days)), { headers: { authorization: "ops" } })).json()).paid.rows;
  };
  expect(await paid(2)).toMatchObject([{ ad, tagged: 2, confirmed: 1 }]);
  expect(await paid(3)).toMatchObject([{ ad, tagged: 2, confirmed: 0 }]);
});

it("saves a month's bills for a verified operator only, and returns them with the check costs", async () => {
  const path = base + "/api/admin/measurement";
  const month = new Date().toISOString().slice(0, 7);
  const bill = { month, revision: 0, render: 7526, google: 0, workspace: 840, other: 0 };
  const save = (headers = {}, row = {}) => fetch(path + "/bills", { method: "POST", body: JSON.stringify({ bill: { ...bill, ...row } }),
    headers: { authorization: "ops", verified: "yes", "content-type": "application/json", cookie: "csrf_token=valid", "x-csrf-token": "valid", ...headers } });
  for (const headers of [{ authorization: "admin" }, { verified: "no" }, { proof: "local" }, { "x-csrf-token": "invalid" }]) {
    expect((await save(headers)).status).toBe(403);
  }
  expect((await save({}, { month: "2099-01" })).status).toBe(400);
  expect((await save({}, { note: "forbidden" })).status).toBe(400);
  expect((await save()).status).toBe(200);
  expect((await save()).status).toBe(409);
  const report = await (await fetch(path + "?days=1", { headers: { authorization: "ops" } })).json();
  expect(report).toMatchObject({ usage: { attempts: 0, checks: 0, videos: [] }, bills: { months: [{ ...bill, revision: 1 }], used: [{ month, from: month }] } });
  expect(report.bills.share).toBeGreaterThanOrEqual(0);
});

it("issues and clears a short-lived signed staff marker only for a verified operator", async () => {
  const { isStaffQa, STAFF_QA_LIFETIME } = await import("../utils/staffQa");
  const toggle = (enabled: boolean, headers = {}) => fetch(base + "/api/admin/measurement/qa", {
    method: "POST", body: JSON.stringify({ enabled }), headers: { authorization: "ops", verified: "yes",
      "content-type": "application/json", cookie: "csrf_token=valid", "x-csrf-token": "valid", ...headers },
  });
  // Any verified staff request also marks the browser as staff's (`staffBrowser.ts`); this is the test marker.
  const set = (response: Response) => response.headers.getSetCookie().find(value => value.startsWith("fs_staff_qa=")) ?? null;
  for (const headers of [{ authorization: "member" }, { authorization: "admin" }, { verified: "no" },
    { proof: "local" }, { "x-csrf-token": "invalid" }]) {
    const denied = await toggle(true, headers);
    expect(denied.status).toBe(403);
    expect(set(denied)).toBeNull();
  }
  const before = Date.now();
  const on = await toggle(true);
  expect(on.status).toBe(200);
  const cookie = set(on)!;
  expect(cookie).toMatch(/fs_staff_qa=\d{13}\.[a-f0-9]{40}; Path=\//);
  expect(cookie).toContain("SameSite=Lax");
  expect(cookie).not.toContain("HttpOnly");
  const body = await on.json();
  expect(body).toEqual({ ok: true, enabled: true, until: expect.any(Number) });
  expect(body.until).toBeGreaterThanOrEqual(before + STAFF_QA_LIFETIME);
  const marked = (value: string, now = Date.now()) => isStaffQa({ get: () => value } as unknown as express.Request, now);
  expect(marked(cookie)).toBe(true);
  expect(marked(cookie.replace(String(body.until), String(body.until - 1)))).toBe(false);
  expect(marked(cookie, body.until)).toBe(false);
  const off = await toggle(false);
  expect(await off.json()).toEqual({ ok: true, enabled: false, until: null });
  expect(set(off)).toMatch(/fs_staff_qa=;.*1970/);
  expect(marked(set(off)!)).toBe(false);
});
