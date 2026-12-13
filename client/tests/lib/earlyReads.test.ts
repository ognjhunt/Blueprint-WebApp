/**
 * The job page's reads at boot (`earlyReads.ts`): `main.tsx` starts the site's job page's three reads while the page's
 * code loads, when that code came from the browser's cache, and the page takes each answer once. The page's side is
 * pinned in `SelfCaptureUpload.earlyReads.test.tsx`.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EARLY_READ_FRESH_MS, forgetEarlyReads, jobPageReads, jobPageToken, startEarlyReads, takeEarlyRead } from "@/lib/earlyReads";

const TOKEN = "tok-early";
const BRIEF = `/api/site-task-brief/${TOKEN}`;
const UPLOAD = `/api/self-capture/uploads/${TOKEN}/status`;
const STATUS = `/api/site-task-brief/${TOKEN}/status`;
const answer = () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }) as unknown as Response;

/** The entry script's URL, as `import.meta.url` gives it in the built entry chunk. */
const ENTRY = "https://tryblueprint.io/assets/index-Abc123.js";
const BODY = 41_000;
/** The entry script's Resource Timing entry on each kind of load: its sizes, as the browser records them. */
const LOADS = {
  downloaded: { transferSize: BODY + 300, encodedBodySize: BODY },
  "from the cache": { transferSize: 0, encodedBodySize: BODY },
  "revalidated (304)": { transferSize: 300, encodedBodySize: BODY },
};
const visible = { visibilityState: "visible" } as const;
/** The page's Resource Timing, holding `entry` for ENTRY and nothing else. */
function timings(entry?: Partial<PerformanceResourceTiming>) {
  return { getEntriesByName: vi.fn((name: string, type?: string) =>
    (entry && name === ENTRY && type === "resource" ? [{ name, entryType: "resource", ...entry }] : []) as PerformanceEntryList) };
}

let read: ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>;
beforeEach(() => {
  forgetEarlyReads();
  read = vi.fn(async () => answer());
  vi.stubGlobal("fetch", read);
});
afterEach(() => { forgetEarlyReads(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("the job page's reads at boot", () => {
  it("on the job page, starts its three reads once each: plain GETs of the page's own URLs", () => {
    startEarlyReads(`/capture-upload/${TOKEN}`);
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD, STATUS]);
    expect(jobPageReads(TOKEN)).toEqual({ brief: BRIEF, upload: UPLOAD, status: STATUS });
    // The page's defaults: no method, no header, no credentials mode of its own. Only a signal, to stop one nobody takes.
    for (const [, init] of read.mock.calls) expect(Object.keys(init ?? {})).toEqual(["signal"]);
  });

  it("is started by the entry at boot, from the address and the entry script's own URL", () => {
    const main = fs.readFileSync(path.resolve(import.meta.dirname, "../../src/main.tsx"), "utf8");
    expect(main).toContain('import { startEarlyReads } from "./lib/earlyReads";');
    expect(main.match(/startEarlyReads\(/g)).toHaveLength(1);
    expect(main.match(/startEarlyReads\(window\.location\.pathname, import\.meta\.url\);/g)).toHaveLength(1);
  });

  it("reads nothing early on any other page", () => {
    for (const pathname of ["/", "/jobs", "/post", "/your-jobs/tok-early", "/claim/tok-early", "/jobs/tok-early", "/capture-upload",
      "/capture-upload/", "/capture-upload/tok-early/more", "/x/capture-upload/tok-early", "/api/site-task-brief/tok-early"])
      startEarlyReads(pathname);
    expect(read).not.toHaveBeenCalled();
    for (const url of [BRIEF, UPLOAD, STATUS]) expect(takeEarlyRead(url)).toBeNull();
  });

  it("leaves the status read to the page while the document is hidden, as the page's poll reads nothing then", () => {
    startEarlyReads(`/capture-upload/${TOKEN}`, undefined, { document: { visibilityState: "hidden" } });
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD]);
    expect(takeEarlyRead(STATUS)).toBeNull();
  });

  it("gives each answer once: the next read of the same URL is the page's own", async () => {
    startEarlyReads(`/capture-upload/${TOKEN}`);
    const first = takeEarlyRead(BRIEF);
    expect(first).toBe(read.mock.results[0].value);
    await expect(first).resolves.toMatchObject({ ok: true });
    expect(takeEarlyRead(BRIEF)).toBeNull();
    // Another address's URL was never started.
    expect(takeEarlyRead(jobPageReads("tok-other").brief)).toBeNull();
  });

  it("drops an answer older than EARLY_READ_FRESH_MS, and stops it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    startEarlyReads(`/capture-upload/${TOKEN}`);
    const signals = read.mock.calls.map(([, init]) => init!.signal!);
    await vi.advanceTimersByTimeAsync(EARLY_READ_FRESH_MS - 1);
    expect(takeEarlyRead(BRIEF)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(takeEarlyRead(UPLOAD)).toBeNull();
    expect(takeEarlyRead(STATUS)).toBeNull();
    // The taken one runs on; the two nobody took are stopped.
    expect(signals.map(signal => signal.aborted)).toEqual([false, true, true]);
  });

  it("drops an old answer when it is asked for, even if its timer has not run", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    startEarlyReads(`/capture-upload/${TOKEN}`);
    vi.setSystemTime(Date.now() + EARLY_READ_FRESH_MS);
    expect(takeEarlyRead(STATUS)).toBeNull();
    expect(read.mock.calls[2][1]!.signal!.aborted).toBe(true);
  });

  it("races a taken read against the taker's signal, whose abort also stops the early read", async () => {
    read.mockImplementation(() => new Promise<Response>(() => {}));
    startEarlyReads(`/capture-upload/${TOKEN}`);
    const poll = new AbortController();
    const taken = takeEarlyRead(STATUS, poll.signal)!;
    poll.abort();
    await expect(taken).rejects.toMatchObject({ name: "AbortError" });
    expect(read.mock.calls[2][1]!.signal!.aborted).toBe(true);
    // Already stopped when taken: it fails at once, as `fetch(url, { signal })` would.
    forgetEarlyReads();
    startEarlyReads(`/capture-upload/${TOKEN}`);
    const stopped = new AbortController();
    stopped.abort();
    await expect(takeEarlyRead(STATUS, stopped.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("gives the taker the answer when it comes first, under its signal", async () => {
    startEarlyReads(`/capture-upload/${TOKEN}`);
    const poll = new AbortController();
    await expect(takeEarlyRead(STATUS, poll.signal)).resolves.toMatchObject({ ok: true, status: 200 });
  });

  it("fails the taker as the fetch failed, and a failure nobody takes is not reported", async () => {
    const failure = new TypeError("Failed to fetch");
    read.mockImplementation(() => Promise.reject(failure));
    startEarlyReads(`/capture-upload/${TOKEN}`);
    await expect(takeEarlyRead(UPLOAD)).rejects.toBe(failure);
    await expect(takeEarlyRead(STATUS, new AbortController().signal)).rejects.toBe(failure);
    // The brief's failure is never taken: vitest fails the run on an unhandled rejection.
    await new Promise(resolve => setTimeout(resolve, 0));
  });

  it("never throws at boot: the page reads for itself", () => {
    read.mockImplementation(() => { throw new Error("no fetch here"); });
    expect(() => startEarlyReads(`/capture-upload/${TOKEN}`)).not.toThrow();
    expect(() => startEarlyReads(`/capture-upload/${TOKEN}`, ENTRY, { document: visible, performance: timings(LOADS["from the cache"]) }))
      .not.toThrow();
  });
});

describe("only when the entry script came from the browser's cache", () => {
  const JOB = `/capture-upload/${TOKEN}`;

  it("starts no read on a load that downloaded the entry script: the page reads for itself when it mounts", () => {
    const timing = timings(LOADS.downloaded);
    startEarlyReads(JOB, ENTRY, { document: visible, performance: timing });
    expect(timing.getEntriesByName).toHaveBeenCalledWith(ENTRY, "resource");
    expect(read).not.toHaveBeenCalled();
    for (const url of [BRIEF, UPLOAD, STATUS]) expect(takeEarlyRead(url)).toBeNull();
  });

  it.each(["from the cache", "revalidated (304)"] as const)("starts the three reads when the entry script came %s", (load) => {
    startEarlyReads(JOB, ENTRY, { document: visible, performance: timings(LOADS[load]) });
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD, STATUS]);
    for (const url of [BRIEF, UPLOAD, STATUS]) expect(takeEarlyRead(url)).not.toBeNull();
  });

  it.each([
    ["no entry for the script", timings()],
    ["an entry for another script only", { getEntriesByName: (name: string) =>
      (name === ENTRY ? [] : [{ name, ...LOADS.downloaded }]) as unknown as PerformanceEntryList }],
    ["an entry without sizes", timings({})],
    ["no Resource Timing", undefined],
    ["no getEntriesByName", {} as { getEntriesByName: Performance["getEntriesByName"] }],
    ["getEntriesByName throwing", { getEntriesByName: () => { throw new Error("no timing here"); } }],
  ])("starts the three reads, as before, with %s", (_, performance) => {
    startEarlyReads(JOB, ENTRY, { document: visible, performance });
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD, STATUS]);
  });

  it("starts the three reads, as before, when no entry script URL is given", () => {
    const timing = timings(LOADS.downloaded);
    startEarlyReads(JOB, undefined, { document: visible, performance: timing });
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD, STATUS]);
    expect(timing.getEntriesByName).not.toHaveBeenCalled();
  });

  it("reads the page's own Resource Timing when none is given", () => {
    const lookUp = vi.spyOn(performance, "getEntriesByName").mockReturnValue([{ name: ENTRY, ...LOADS.downloaded }] as unknown as PerformanceEntryList);
    startEarlyReads(JOB, ENTRY);
    expect(lookUp).toHaveBeenCalledWith(ENTRY, "resource");
    expect(read).not.toHaveBeenCalled();
    lookUp.mockReturnValue([{ name: ENTRY, ...LOADS["from the cache"] }] as unknown as PerformanceEntryList);
    startEarlyReads(JOB, ENTRY);
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD, STATUS]);
  });

  it("still leaves the status read to the page while the document is hidden", () => {
    startEarlyReads(JOB, ENTRY, { document: { visibilityState: "hidden" }, performance: timings(LOADS["from the cache"]) });
    expect(read.mock.calls.map(([url]) => url)).toEqual([BRIEF, UPLOAD]);
    expect(takeEarlyRead(STATUS)).toBeNull();
    forgetEarlyReads();
    read.mockClear();
    startEarlyReads(JOB, ENTRY, { document: { visibilityState: "hidden" }, performance: timings(LOADS.downloaded) });
    expect(read).not.toHaveBeenCalled();
  });

  it("reads nothing early on any other page, whatever the entry script's load", () => {
    for (const load of Object.values(LOADS)) {
      const timing = timings(load);
      for (const pathname of ["/", "/jobs", "/your-jobs/tok-early", "/capture-upload"]) startEarlyReads(pathname, ENTRY, { document: visible, performance: timing });
      expect(timing.getEntriesByName).not.toHaveBeenCalled();
    }
    expect(read).not.toHaveBeenCalled();
  });
});

describe("the token, as the router gives it to the page", () => {
  it.each([
    ["/capture-upload/tok-early", "tok-early"],
    ["/capture-upload/tok-early/", "tok-early"],
    ["/Capture-Upload/tok-early", "tok-early"],
    // wouter matches `decodeURI(pathname)`: `%20` and `%25` are decoded, `%2F` is not.
    ["/capture-upload/tok%20early", "tok early"],
    ["/capture-upload/tok%2Fearly", "tok%2Fearly"],
    ["/capture-upload/tok%25early", "tok%early"],
    ["/capture-upload/tok%C3%A9", "toké"],
    // A path that cannot be decoded is matched as it is.
    ["/capture-upload/tok%E0%A4%A", "tok%E0%A4%A"],
  ])("%s → %s", (pathname, token) => {
    expect(jobPageToken(pathname)).toBe(token);
  });

  it("is encoded into the URLs as the page encodes it", () => {
    const token = "tok early%2Fé";
    const id = encodeURIComponent(token);
    expect(id).toBe("tok%20early%252F%C3%A9");
    expect(jobPageReads(token)).toEqual({ brief: `/api/site-task-brief/${id}`, upload: `/api/self-capture/uploads/${id}/status`,
      status: `/api/site-task-brief/${id}/status` });
  });
});
