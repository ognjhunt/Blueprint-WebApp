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

it("keeps city completion and code entry first-party, with no client-supplied location", async () => {
  for (const extra of [{ city: "Fresno" }, { cityProvided: true }, { code: "123456" }, { role: "team" }])
    expect(await ingestMeasurement(request({ ...base, ...extra }))).toBe("invalid");
  expect(await ingestMeasurement(request({ ...base, name: "verification_started" }))).toBe("accepted");
  expect(mocks.forwardMeasurement).not.toHaveBeenCalled();
  const req = request({ city: "Fresno" }, { "x-fullshift-visit": JSON.stringify(ctx) });
  recordOutcome(req, response(), "email_verified", "fixture", { cityProvided: true });
  await vi.waitFor(() => expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(1));
  expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ name: "email_verified", cityProvided: true }));
  expect(JSON.stringify(mocks.create.mock.calls)).not.toContain("Fresno");
  expect(JSON.stringify(mocks.forwardMeasurement.mock.calls)).not.toContain("cityProvided");
  expect(mocks.forwardMeta).not.toHaveBeenCalled();
});

it("keeps permission only on opted-in paid first verifications, never in vendor data", async () => {
  const paid = { ...ctx, tags: { source: "ig", medium: "paid_social", ad: "197654321987" } };
  const req = request({}, { "x-fullshift-visit": JSON.stringify(paid) });
  const at = Date.now();
  const consent = { cityProvided: true, at, reviewPermission: "facility-outcome-v1" as const };
  recordOutcome(req, response(), "email_verified", "review-allowed", consent);
  recordOutcome(req, response(), "email_verified", "no-link", { cityProvided: false, at });
  recordOutcome(request({}, { "x-fullshift-visit": JSON.stringify(ctx) }), response(), "email_verified", "no-ad", consent);
  await vi.waitFor(() => expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(3));
  const stored = mocks.create.mock.calls.map(call => call[0]);
  expect(stored[0]).toMatchObject({ reviewPermission: consent.reviewPermission, at });
  for (const row of stored.slice(1)) expect(row).not.toHaveProperty("reviewPermission");
  expect(JSON.stringify(mocks.forwardMeasurement.mock.calls)).not.toMatch(/reviewPermission|facility-outcome/);
  expect(await ingestMeasurement(request({ ...base, reviewPermission: consent.reviewPermission }))).toBe("invalid");
});

it("keeps QA consented events first-party and blocks advertising outcomes even with marketing-only consent", async () => {
  const { staffQaCookie } = await import("../utils/staffQa");
  const { checkAttribution } = await import("../utils/measurement");
  const cookie = "fs_staff_qa=" + staffQaCookie(Date.now() + 60_000);
  expect(checkAttribution(request(undefined, { cookie, dnt: "1" }))).toEqual({ internalTest: true });
  expect(await ingestMeasurement(request({ ...base, internalTest: true }))).toBe("invalid");
  const marketingOnly = { analytics: false, marketing: true, replay: false, page: "post" };
  const marked = { ...base, marketing: true, tags: { source: "ig", medium: "paid", ad: "198765456789" } };
  const { id: _eventId, name: _clientName, ...consented } = marked;
  expect(checkAttribution(request({}, { cookie, "x-fullshift-visit": JSON.stringify({ ...consented, checkAdNotice: "private-check-ad-v1" }) })))
    .toEqual({ internalTest: true, ad: marked.tags.ad, notice: "private-check-ad-v1" });
  expect(checkAttribution(request({}, { cookie, "x-fullshift-visit": JSON.stringify(consented) }))).toEqual({ internalTest: true });
  const legacy = { ...marked, tags: { ...marked.tags, campaign: "fullshift_qa_20261222" } };
  for (const [event, headers] of [[marked, { cookie }], [legacy, {}]] as const) {
    expect(await ingestMeasurement(request(event, headers))).toBe("accepted");
    const { name, id: _id, ...visit } = event;
    const res = response();
    recordOutcome(request({}, { ...headers, "x-fullshift-visit": JSON.stringify(visit) }), res, "check_completed", "fixture");
    expect(res.set).not.toHaveBeenCalled();
  }
  const res = response();
  recordOutcome(request({}, { cookie, "x-fullshift-visit": JSON.stringify(marketingOnly) }), res, "job_posted", "fixture");
  expect(res.set).not.toHaveBeenCalled();
  // The original request was staff QA even if the marker expires before the code is entered.
  recordOutcome(request({}, { "x-fullshift-visit": JSON.stringify(marketingOnly) }), res, "email_verified", "fixture",
    { cityProvided: false, at: Date.now(), internalTest: true });
  expect(res.set).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(4));
  expect(mocks.create.mock.calls.every(([row]) => row.internalTest && row.tags.ad === marked.tags.ad)).toBe(true);
  expect(JSON.stringify(mocks.create.mock.calls)).not.toContain(cookie);
  expect(mocks.forwardMeasurement).not.toHaveBeenCalled();
  expect(mocks.forwardMeta).not.toHaveBeenCalled();
});

it("accepts only approved inventory and versioned asset tags on paid ads", async () => {
  const tags = { source: "whatsapp", medium: "paid_social", ad: "120252725164200564", revision: "v2", asset: "still_4x5_v12", placement: "whatsapp_status" };
  expect(await ingestMeasurement(request({ ...base, tags }))).toBe("accepted");
  expect(mocks.create.mock.calls[0][0]).toMatchObject({ tags });
  for (const extra of [{ revision: "private" }, { revision: "v1000" }, { placement: "private" }, { asset: "video_4x5_unreviewed" }, { source: "organic" }, { ad: undefined }]) {
    expect(await ingestMeasurement(request({ ...base, tags: { ...tags, ...extra } }))).toBe("invalid");
  }
});

it("accepts a visible waitlist form but only trusts server-confirmed joins, without exposing membership", async () => {
  expect(await ingestMeasurement(request({ ...base, name: "waitlist_joined" }))).toBe("invalid");
  expect(await ingestMeasurement(request({ ...base, name: "waitlist_shown" }))).toBe("accepted");
  const res = response();
  const at = Date.now() - 20;
  recordOutcome(request({}, { "x-fullshift-visit": JSON.stringify(ctx) }), res, "waitlist_joined", "first-save", { cityProvided: true, at });
  await vi.waitFor(() => expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(2));
  expect(mocks.create).toHaveBeenLastCalledWith(expect.objectContaining({ name: "waitlist_joined", cityProvided: true, at }));
  expect(mocks.forwardMeasurement).toHaveBeenLastCalledWith(expect.not.objectContaining({ cityProvided: true }));
  expect(mocks.forwardMeta).not.toHaveBeenCalled();
  expect(res.set).not.toHaveBeenCalled();
});

it("keeps marketing-only joins server-side and withholds staff tests", async () => {
  const req = request({}, { "x-fullshift-visit": JSON.stringify({ analytics: false, marketing: true, replay: false, page: "home" }) });
  const res = response();
  recordOutcome(req, res, "waitlist_joined", "internal", { cityProvided: false, internalTest: true });
  recordOutcome(req, res, "waitlist_joined", "public", { cityProvided: false });
  expect(mocks.forwardMeta).toHaveBeenCalledTimes(1);
  expect(mocks.forwardMeta).toHaveBeenCalledWith(req, "waitlist_joined", expect.stringMatching(/^[a-f0-9]{40}$/), "home");
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.forwardMeasurement).not.toHaveBeenCalled();
  expect(res.set).not.toHaveBeenCalled();
});

describe("whose visit it is, and roughly from where", () => {
  const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
  const HOME = "73.162.0.1", META = "31.13.24.1", AWS = "3.5.140.2";
  const from = (ip: string, body: unknown = base, headers: Record<string, string> = {}) =>
    Object.assign(request(body, { "user-agent": PHONE, host: "tryblueprint.io", ...headers }), { ip, headers: {}, socket: {} });
  const stored = () => mocks.create.mock.calls.map(call => call[0]);
  afterEach(() => vi.useRealTimers());

  it("leaves our own visits out under a named reason and sends them to nobody", async () => {
    const { staffBrowserCookie, rememberStaff } = await import("../utils/staffBrowser");
    const { staffQaCookie } = await import("../utils/staffQa");
    const marker = "fs_staff_browser=" + staffBrowserCookie(Date.now() + 86400000);
    rememberStaff(from("24.60.0.9"), { locals: { firebaseUser: { email_verified: true } }, cookie: vi.fn() } as unknown as Response);
    mocks.create.mockClear();
    await ingestMeasurement(from(HOME, base, { cookie: marker + "; fs_staff_qa=" + staffQaCookie(Date.now() + 60_000) }));
    await ingestMeasurement(from(HOME, base, { cookie: marker }));
    await ingestMeasurement(from("24.60.0.9"));
    await ingestMeasurement(from(HOME));
    vi.stubEnv("NODE_ENV", "production");
    await ingestMeasurement(from(HOME, base, { host: "blueprint-webapp-pr-9.onrender.com" }));
    for (const host of ["tryblueprint.io", "WWW.tryblueprint.io:443", ""]) await ingestMeasurement(from(HOME, base, { host }));
    expect(stored().map(row => row.internalReason)).toEqual(
      ["staff_test", "staff_browser", "staff_network", undefined, "not_live_site", undefined, undefined, undefined]);
    for (const row of stored()) expect(row.internalTest).toBe(row.internalReason ? true : undefined);
    expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(4);
  });

  it("labels bots and driven browsers, keeps them from vendors and still forwards a hosting-network visit", async () => {
    await ingestMeasurement(from(HOME, base, { "user-agent": "facebookexternalhit/1.1" }));
    await ingestMeasurement(from(HOME, { ...base, automated: true }));
    await ingestMeasurement(from(META));
    expect(mocks.forwardMeasurement).not.toHaveBeenCalled();
    await ingestMeasurement(from(AWS));
    await ingestMeasurement(from(HOME));
    expect(stored().map(row => row.origin)).toEqual(["declared_bot", "automation", "meta_network", "cloud_network", undefined]);
    expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(2);
    for (const row of stored()) expect(row).not.toHaveProperty("automated");
    expect(JSON.stringify(stored())).not.toMatch(/73\.162|31\.13|3\.5\.140|iPhone|facebookexternalhit/);
    expect(JSON.stringify(mocks.forwardMeasurement.mock.calls)).not.toMatch(/origin|cloud_network/);
    expect(await ingestMeasurement(from(HOME, { ...base, automated: false }))).toBe("invalid");
    expect(await ingestMeasurement(from(HOME, { ...base, origin: "automation" }))).toBe("invalid");
  });

  it("sends no advertising conversion for a bot, a driven browser or Meta's own network", async () => {
    const visit = { ...ctx, marketing: true };
    for (const [ip, extra] of [[META, {}], [HOME, { automated: true }]] as const) {
      const res = response();
      recordOutcome(from(ip, {}, { "x-fullshift-visit": JSON.stringify({ ...visit, ...extra }) }), res, "job_posted", "job-" + ip);
      recordOutcome(from(ip, {}, { "x-fullshift-visit": JSON.stringify({ ...visit, ...extra, analytics: false, visitor: undefined,
        session: undefined, device: undefined, returning: undefined }) }), res, "job_posted", "job-" + ip);
      expect(res.set).not.toHaveBeenCalled();
    }
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.forwardMeasurement).not.toHaveBeenCalled();
    expect(mocks.forwardMeta).not.toHaveBeenCalled();
    const res = response();
    recordOutcome(from(AWS, {}, { "x-fullshift-visit": JSON.stringify(visit) }), res, "job_posted", "cloud");
    expect(res.set).toHaveBeenCalledWith("X-Fullshift-Conversion", expect.any(String));
    await vi.waitFor(() => expect(mocks.forwardMeta).toHaveBeenCalledOnce());
  });

  it("records a rough place on page views and outcomes only once the wording and the switch allow it", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-02T07:00:00Z") });
    vi.stubEnv("FULLSHIFT_VISIT_LOCATION", "on");
    await ingestMeasurement(from(HOME));
    vi.setSystemTime(Date.parse("2027-01-05T12:00:00Z"));
    vi.stubEnv("FULLSHIFT_VISIT_LOCATION", "");
    await ingestMeasurement(from(HOME));
    vi.stubEnv("FULLSHIFT_VISIT_LOCATION", "on");
    await ingestMeasurement(from(HOME));
    await ingestMeasurement(from(HOME, { ...base, name: "click", target: "link" }));
    recordOutcome(from(HOME, {}, { "x-fullshift-visit": JSON.stringify(ctx) }), response(), "job_posted", "placed");
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(5));
    const place = { country: "US", region: "CA", city: "Monterey" };
    expect(stored().map(row => row.place)).toEqual([undefined, undefined, place, undefined, place]);
    await vi.waitFor(() => expect(mocks.forwardMeasurement).toHaveBeenCalledTimes(5));
    expect(JSON.stringify(mocks.forwardMeasurement.mock.calls)).not.toContain("Monterey");
  });

  it("labels a job check from a browser where staff signed in", async () => {
    const { staffBrowserCookie } = await import("../utils/staffBrowser");
    const { checkAttribution, isQaRequest } = await import("../utils/measurement");
    const req = from(HOME, {}, { cookie: "fs_staff_browser=" + staffBrowserCookie(Date.now() + 86400000) });
    expect(checkAttribution(req)).toEqual({ internalTest: true });
    expect(isQaRequest(req)).toBe(false);
  });
});
