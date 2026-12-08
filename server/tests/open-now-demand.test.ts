// @vitest-environment node
/**
 * "Open now" on /jobs (owner-approved, 2026-12-07): counts only. A state is named under a kind only from 3 jobs; the rest
 * folds into elsewhere; nothing else leaves the server. OFFLINE: the counting, the cache and the real route with its read scripted.
 */
import express from "express";
import http, { type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const read = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, reads: 0 }));
vi.mock("../utils/taskBrowse", () => ({ listOpenNowRows: vi.fn(async () => { read.reads += 1; return read.rows; }) }));

const { openNowDemand, resetOpenNowDemandCache, OPEN_NOW_FRESH_MS, cachedOpenNowDemand } = await import("../utils/openNowDemand");
const router = (await import("../routes/public-open-now")).default;

const row = (kind: string, state: string | null) => ({ kind, kindKey: "palletizing" as const, state });
const times = (count: number, make: () => ReturnType<typeof row>) => Array.from({ length: count }, make);

describe("openNowDemand", () => {
  it("names a state only where a kind has at least 3 jobs, and folds the rest into elsewhere", () => {
    const demand = openNowDemand([...times(4, () => row("Palletize cartons", "TX")), ...times(2, () => row("Palletize cartons", "OH")),
      row("Palletize cartons", null), ...times(3, () => row("Pick and place job", "OH")), row("Pick and place job", "TX")]);
    expect(demand).toEqual({ total: 11, kinds: [
      { kind: "Palletize cartons", kindKey: "palletizing", count: 7, states: [{ code: "TX", name: "Texas", count: 4 }], elsewhere: 3 },
      { kind: "Pick and place job", kindKey: "palletizing", count: 4, states: [{ code: "OH", name: "Ohio", count: 3 }], elsewhere: 1 },
    ] });
  });

  it("counts a state per kind, never across kinds: 2 and 2 in one state make no state row", () => {
    const demand = openNowDemand([...times(2, () => row("A", "TX")), ...times(2, () => row("B", "TX"))]);
    expect(demand.kinds.map(kind => [kind.states, kind.elsewhere])).toEqual([[[], 2], [[], 2]]);
  });

  it("is empty with no jobs, and ignores a state that is not a US state code", () => {
    expect(openNowDemand([])).toEqual({ total: 0, kinds: [] });
    expect(openNowDemand(times(3, () => row("A", "ZZ"))).kinds[0]).toMatchObject({ states: [], elsewhere: 3 });
  });

  it("carries nothing but kinds, counts and state names", () => {
    const parsed = JSON.parse(JSON.stringify(openNowDemand([...times(3, () => row("Palletize cartons", "TX")), row("Palletize cartons", "OH")])));
    expect(Object.keys(parsed)).toEqual(["total", "kinds"]);
    expect(Object.keys(parsed.kinds[0])).toEqual(["kind", "kindKey", "count", "states", "elsewhere"]);
    expect(Object.keys(parsed.kinds[0].states[0])).toEqual(["code", "name", "count"]);
  });
});

describe("the open-now cache", () => {
  beforeEach(() => resetOpenNowDemandCache());
  it("reads once, again after about ten minutes, and again after a reset", async () => {
    const load = vi.fn(async () => ({ n: load.mock.calls.length }));
    await cachedOpenNowDemand(load, 1_000);
    await cachedOpenNowDemand(load, 1_000 + OPEN_NOW_FRESH_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await cachedOpenNowDemand(load, 1_000 + OPEN_NOW_FRESH_MS + 1);
    expect(load).toHaveBeenCalledTimes(2);
    resetOpenNowDemandCache();
    await cachedOpenNowDemand(load, 1_000 + OPEN_NOW_FRESH_MS + 2);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("shares one load between 20 concurrent cold calls, and does not keep a failed load", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const load = vi.fn(async () => { await gate; return { total: 7 }; });
    const calls = Array.from({ length: 20 }, () => cachedOpenNowDemand(load, 5_000));
    release();
    expect(await Promise.all(calls)).toEqual(Array(20).fill({ total: 7 }));
    expect(load).toHaveBeenCalledTimes(1);
    resetOpenNowDemandCache();
    const failing = vi.fn(async () => { throw new Error("down"); });
    await expect(cachedOpenNowDemand(failing, 9_000)).rejects.toThrow("down");
    await expect(cachedOpenNowDemand(async () => ({ total: 1 }), 9_001)).resolves.toEqual({ total: 1 });
  });
});

describe("GET /api/public/open-now", () => {
  let server: Server;
  let base = "";
  beforeAll(async () => {
    const app = express();
    app.use("/api/public/open-now", router);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", () => resolve()));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/api/public/open-now`;
  });
  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));
  beforeEach(() => { resetOpenNowDemandCache(); read.reads = 0; read.rows = []; });

  it("answers counts only, never kept by a browser without asking again, read once for two requests", async () => {
    read.rows = [...times(3, () => row("Palletize cartons", "TX")), row("Palletize cartons", null)];
    const first = await fetch(base);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    expect(await first.json()).toEqual({ total: 4, kinds: [{ kind: "Palletize cartons", kindKey: "palletizing", count: 4,
      states: [{ code: "TX", name: "Texas", count: 3 }], elsewhere: 1 }] });
    await fetch(base);
    expect(read.reads).toBe(1);
  });

  it("answers an unchanged count with 304 when the browser asks again", async () => {
    read.rows = times(3, () => row("Palletize cartons", "TX"));
    const tag = (await fetch(base)).headers.get("etag");
    expect(tag).toBeTruthy();
    // A browser's revalidation, as a plain request (fetch keeps a 304 from its caller).
    const status = await new Promise<number>((resolve, reject) => http.get(base, { headers: { "If-None-Match": tag! } },
      response => { response.resume(); resolve(response.statusCode ?? 0); }).on("error", reject));
    expect(status).toBe(304);
  });

  it("answers no kinds when nothing is listed", async () => {
    expect(await (await fetch(base)).json()).toEqual({ total: 0, kinds: [] });
  });
});
