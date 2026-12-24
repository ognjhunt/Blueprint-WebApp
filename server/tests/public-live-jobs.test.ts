// @vitest-environment node
/**
 * The public live-jobs list after a withdrawal (stress test round 2, 2026-11-24: a withdrawn job stayed on it for up to
 * six minutes, a one-minute server read cache plus `max-age=300` in browsers). OFFLINE: the real withdrawal against the
 * fake Firestore, and the real route with its listing scripted.
 */
import express from "express";
import http, { type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/pipelineCompanyRecheck", () => ({ recheckCaptureInBackground: vi.fn(), askPipelineToRecheckCapture: vi.fn() }));
const listed = vi.hoisted(() => ({ jobs: [{ ref: "l-one", kind: "Pick and place", kindKey: "pick", country: null, postedOn: "2026-11-24",
  simulationReady: false }] as Array<Record<string, unknown>>, reads: 0 }));
vi.mock("../utils/taskBrowse", () => ({ listPublicLiveJobs: vi.fn(async () => { listed.reads += 1; return listed.jobs; }),
  listOpenNowEntries: vi.fn(async () => []) }));

const router = (await import("../routes/public-live-jobs")).default;
const { resetPublicLiveJobsCache } = await import("../routes/public-live-jobs");
const { recordWebsiteCaptureWithdrawal } = await import("../utils/websiteCaptureWithdrawal");

let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  app.use("/api/public/live-jobs", router);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/api/public/live-jobs`;
});
afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));
beforeEach(() => {
  state.docs.clear();
  resetPublicLiveJobsCache();
  listed.reads = 0;
  listed.jobs = [{ ref: "l-one", kind: "Pick and place", kindKey: "pick", country: null, postedOn: "2026-11-24", simulationReady: false }];
});

describe("the public live-jobs list", () => {
  it("is never kept by a browser without asking again, and answers an unchanged list with 304", async () => {
    const first = await fetch(base);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    const tag = first.headers.get("etag");
    expect(tag).toBeTruthy();
    // A browser's revalidation, as a plain request (fetch keeps a 304 from its caller).
    const status = await new Promise<number>((resolve, reject) => http.get(base, { headers: { "If-None-Match": tag! } },
      response => { response.resume(); resolve(response.statusCode ?? 0); }).on("error", reject));
    expect(status).toBe(304);
  });

  it("reads the jobs at most once a minute, until a withdrawal empties the cache", async () => {
    await fetch(base);
    await fetch(base);
    expect(listed.reads).toBe(1);
    state.docs.set("inboundRequests/req-wd", { requestId: "req-wd", request: { buyerType: "site_operator",
      consent_attestation: { granted: true, statement_version: "2026-11-12.v4", recorded_at_iso: "2026-11-12T10:00:00.000Z" } } });
    await recordWebsiteCaptureWithdrawal({ requestId: "req-wd", requestedBy: "signed_owner_link", authorize: () => undefined });
    listed.jobs = [];
    expect(await (await fetch(base)).json()).toEqual({ jobs: [] });
    expect(listed.reads).toBe(2);
  });
});

// A read in flight when a site withdrew stored its older answer after the cache was emptied.
describe("the list's one-minute cache", () => {
  it("is not filled by a read that a withdrawal overtook, is shared by cold callers, and keeps no failure", async () => {
    const { cachedPublicLiveJobs } = await import("../utils/publicLiveJobsCache");
    let release!: (value: string[]) => void;
    const slow = vi.fn(() => new Promise<string[]>(resolve => { release = resolve; }));
    const before = cachedPublicLiveJobs(slow);
    const also = cachedPublicLiveJobs(slow);
    await vi.waitFor(() => expect(slow).toHaveBeenCalled());
    expect(slow).toHaveBeenCalledTimes(1);
    resetPublicLiveJobsCache();
    release(["withdrawn"]);
    expect(await before).toEqual(["withdrawn"]);
    expect(await also).toEqual(["withdrawn"]);
    expect(await cachedPublicLiveJobs(async () => [])).toEqual([]);
    resetPublicLiveJobsCache();
    await expect(cachedPublicLiveJobs(async () => { throw new Error("unavailable"); })).rejects.toThrow("unavailable");
    expect(await cachedPublicLiveJobs(async () => ["again"])).toEqual(["again"]);
  });
});

// A withdrawal handled by another process empties only that process's memory; a marker in the store tells the others.
describe("a withdrawal handled by another process", () => {
  const otherProcessWithdrew = (changeId: string) => state.docs.set("automationState/publicJobs", { changeId });

  it("is written down with the withdrawal itself", async () => {
    state.docs.set("inboundRequests/req-wd", { requestId: "req-wd", request: { buyerType: "site_operator",
      consent_attestation: { granted: true, statement_version: "2026-11-12.v4", recorded_at_iso: "2026-11-12T10:00:00.000Z" } } });
    await recordWebsiteCaptureWithdrawal({ requestId: "req-wd", requestedBy: "signed_owner_link", authorize: () => undefined });
    expect(state.docs.get("automationState/publicJobs")).toMatchObject({ changeId: expect.any(String) });
  });

  it("empties the live list, the open-now counts and the public job index within five seconds, for one read in that time", async () => {
    const { cachedPublicLiveJobs } = await import("../utils/publicLiveJobsCache");
    const { cachedOpenNowDemand } = await import("../utils/openNowDemand");
    const { publicJobIndex, forgetPublicJobIndex } = await import("../utils/publicJobPages");
    forgetPublicJobIndex();
    const start = Date.now();
    let loads = 0;
    const read = async (atMs: number) => {
      await cachedPublicLiveJobs(async () => ++loads, atMs);
      await cachedOpenNowDemand(async () => ++loads, atMs);
      return (await publicJobIndex(atMs)).builtAtIso;
    };
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    try {
      const built = await read(start);
      state.reads = 0;
      for (let request = 0; request < 20; request += 1) expect(await read(start + 1_000)).toBe(built);
      expect(loads).toBe(2);
      expect(state.reads).toBe(0);
      otherProcessWithdrew("elsewhere-1");
      vi.setSystemTime(start + 5_000);
      expect(await read(start + 5_000)).not.toBe(built);
      expect(loads).toBe(4);
    } finally { vi.useRealTimers(); }
  });

  it("counts a marker that cannot be read as changed, once in five seconds", async () => {
    const { cachedPublicLiveJobs } = await import("../utils/publicLiveJobsCache");
    const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
    const start = Date.now() + 60_000;
    let loads = 0;
    const load = async () => ++loads;
    await cachedPublicLiveJobs(load, start);
    const real = sharedFakeFirestore.collection;
    const broken = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation((name: string) => {
      if (name === "automationState") throw new Error("unavailable");
      return real(name);
    });
    try {
      expect(await cachedPublicLiveJobs(load, start + 5_000)).toBe(2);
      expect(await cachedPublicLiveJobs(load, start + 6_000)).toBe(2);
      expect(await cachedPublicLiveJobs(load, start + 10_000)).toBe(3);
    } finally { broken.mockRestore(); }
  });

  it("never counts a withdrawn job from a scan another list made, even at this list's first look", async () => {
    vi.resetModules();
    const scanned = { entries: [{ id: "since-withdrawn" }] };
    vi.doMock("../utils/taskBrowse", async () => {
      const { sharedOpenNowScan } = await import("../utils/openNowDemand");
      return { projectTaskBrowseCard: vi.fn(), sharedOpenNowEntries: () => sharedOpenNowScan(async () => ({ atMs: Date.now(), ...scanned })) };
    });
    const { cachedOpenNowDemand } = await import("../utils/openNowDemand");
    const { sharedOpenNowEntries } = await import("../utils/taskBrowse");
    const { moreForApprovedCompanies } = await import("../utils/publicJobPages");
    const start = Date.now() + 120_000;
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    try {
      await cachedOpenNowDemand(sharedOpenNowEntries);
      scanned.entries = [];
      otherProcessWithdrew("elsewhere-2");
      vi.setSystemTime(start + 5_000);
      expect(await moreForApprovedCompanies()).toBe(0);
    } finally { vi.useRealTimers(); vi.doUnmock("../utils/taskBrowse"); }
  });
});
