// @vitest-environment node
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const create = vi.fn();
  const get = vi.fn(async () => ({ empty: true, docs: [], size: 0 }));
  const query = { where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get };
  const batch = { delete: vi.fn(), commit: vi.fn() };
  return { create, query, batch, db: { collection: vi.fn(() => ({ ...query, doc: () => ({ create }) })), batch: () => batch },
    forwardMeasurement: vi.fn(async () => {}), forwardMeta: vi.fn(async () => {}) };
});
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: mocks.db }));
vi.mock("../utils/measurementVendors", () => ({ forwardMeasurement: mocks.forwardMeasurement, forwardMeta: mocks.forwardMeta }));
import { ingestMeasurement, recordOutcome, readMeasurementWindow, deleteExpiredMeasurements } from "../utils/measurement";

const id = "542bf366-cf63-4dc9-9116-4767b96cbd96";
const ctx = { analytics: true, marketing: false, replay: false, page: "home", session: id, visitor: id, returning: false, device: "mobile" };
const base = { ...ctx, id, name: "page_view" };
const request = (body: unknown, headers: Record<string, string> = {}) =>
  ({ body, get: (key: string) => headers[key.toLowerCase()] }) as Request;
const response = () => ({ set: vi.fn() }) as unknown as Response;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("FULLSHIFT_ANALYTICS", "on");
  vi.stubEnv("FULLSHIFT_REPLAY", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("first-party measurement", () => {
  it("ignores disabled measurement, DNT and GPC on both paths", async () => {
    for (const [mode, headers] of [["", {}], ["on", { dnt: "1" }], ["on", { "sec-gpc": "1" }]] as const) {
      vi.stubEnv("FULLSHIFT_ANALYTICS", mode);
      const req = request(base, { ...headers, "x-fullshift-visit": JSON.stringify({ ...ctx, marketing: true }) });
      expect(await ingestMeasurement(req)).toBe("ignored");
      const res = response();
      recordOutcome(req, res, "job_posted", "business-record");
      expect(res.set).not.toHaveBeenCalled();
    }
    expect(mocks.db.collection).not.toHaveBeenCalled();
    expect(mocks.forwardMeta).not.toHaveBeenCalled();
  });

  it("rejects unknown fields, server outcomes, malformed IDs and incompatible detail fields", async () => {
    for (const extra of [
      { name: "check_completed" }, { analytics: false }, { page: "/private?token=secret" },
      { visitor: "x@y.test" }, { raw: "job description" }, { tags: { email: "x" } }, { tags: { ad: "abc@example.test" } },
      { tags: { source: "meta", medium: "paid", ad: "creative_title" } }, { tags: { ad: "123456" } },
      { x: 0, y: 1 }, { name: "click", target: "button", x: 1, y: 2 }, { name: "scroll", depth: 101 },
      { name: "active_time", activeMs: 60001 }, { at: Date.now() }, { device: undefined },
    ]) expect(await ingestMeasurement(request({ ...base, ...extra }))).toBe("invalid");
    expect(mocks.db.collection).not.toHaveBeenCalled();
  });

  it("stores server time and TTL, strips replay unless enabled, and forwards only newly created rows", async () => {
    const click = { ...base, name: "click", target: "link", replay: true, x: 2, y: 7 };
    expect(await ingestMeasurement(request(click))).toBe("accepted");
    const [row] = mocks.create.mock.calls[0];
    expect(row).toMatchObject({ name: "click", replay: false, at: expect.any(Number) });
    expect(row.expiresAt.getTime() - row.at).toBe(30 * 86400000);
    expect(row).not.toHaveProperty("x");
    expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(1);
    mocks.create.mockRejectedValueOnce({ code: 6 });
    expect(await ingestMeasurement(request(click))).toBe("accepted");
    expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(1);
    vi.stubEnv("FULLSHIFT_REPLAY", "on");
    await ingestMeasurement(request(click));
    expect(mocks.forwardMeasurement).toHaveBeenLastCalledWith(expect.objectContaining({ x: 2, y: 7, replay: true }));
  });

  it("keeps marketing-only success out of storage and sends matching opaque IDs for repeated business outcomes", () => {
    const req = request(undefined, { "x-fullshift-visit": JSON.stringify({ analytics: false, marketing: true, replay: false, page: "post" }) });
    const res = response();
    recordOutcome(req, res, "job_posted", "private-business-record");
    recordOutcome(req, res, "job_posted", "private-business-record");
    const call = mocks.forwardMeta.mock.calls[0] as unknown as [Request, string, string, string];
    expect(call[2]).toMatch(/^[a-f0-9]{40}$/);
    expect(mocks.forwardMeta.mock.calls[1]).toEqual(call);
    expect(res.set).toHaveBeenCalledWith("X-Fullshift-Conversion", JSON.stringify({ name: "job_posted", id: call[2] }));
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("reserves a stored conversion before either vendor sees it", async () => {
    const req = request({}, { "x-fullshift-visit": JSON.stringify({ ...ctx, marketing: true }) });
    mocks.create.mockResolvedValueOnce(undefined).mockRejectedValueOnce({ code: 6 });
    recordOutcome(req, response(), "job_posted", "same-job");
    recordOutcome(req, response(), "job_posted", "same-job");
    await vi.waitFor(() => expect(mocks.forwardMeta).toHaveBeenCalledTimes(1));
    expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(1);
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("keeps padded email-request responses indistinguishable and discards malformed consent", async () => {
    const res = response();
    for (const raw of [null, "bogus", JSON.stringify({ ...ctx, hidden: "value" })]) {
      recordOutcome(request({}, raw ? { "x-fullshift-visit": raw } : {}), res, "job_posted", "x");
    }
    expect(mocks.create).not.toHaveBeenCalled();
    recordOutcome(request({}, { "x-fullshift-visit": JSON.stringify({ ...ctx, marketing: true }) }), res, "email_requested", "x");
    await vi.waitFor(() => expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(1));
    expect(mocks.forwardMeta).not.toHaveBeenCalled();
    expect(res.set).not.toHaveBeenCalled();
  });

  it("bounds UTC-day reads and removes expired rows with a concurrency precondition", async () => {
    const now = Date.UTC(2026, 1, 10, 12);
    expect(await readMeasurementWindow(1, now)).toEqual({ events: [], truncated: false });
    expect(mocks.query.where).toHaveBeenCalledWith("at", ">=", Date.UTC(2026, 1, 10));
    expect(mocks.query.limit).toHaveBeenCalledWith(10001);
    mocks.query.get.mockResolvedValueOnce({ empty: false, docs: [{ ref: "ref", updateTime: 1 }], size: 1 } as never);
    await deleteExpiredMeasurements(now);
    expect(mocks.query.where).toHaveBeenCalledWith("at", "<=", now - 30 * 86400000);
    expect(mocks.batch.delete).toHaveBeenCalledWith("ref", { lastUpdateTime: 1 });
    expect(mocks.batch.commit).toHaveBeenCalledOnce();
  });
});
