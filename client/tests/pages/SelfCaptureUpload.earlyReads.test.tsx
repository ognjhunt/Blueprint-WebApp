/**
 * The site's job page takes the reads the entry started at boot (`earlyReads.ts`, perf 2026-12-12): its three reads at
 * mount (the brief, the saved video's state, the status poll's first read) used to start only once the page's chunk had
 * run. The page now renders from the boot's answers without asking again; every later read fetches.
 *
 * wouter is not mocked here: the token is the one the real router gives the page, from the real address.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useRoute } from "wouter";
import SelfCaptureUpload, { STATUS_POLL_TIMEOUT_MS } from "@/pages/SelfCaptureUpload";
import { forgetEarlyReads, jobPageToken, startEarlyReads } from "@/lib/earlyReads";

const TOKEN = "tok-early-page";
const BRIEF = `/api/site-task-brief/${TOKEN}`;
const UPLOAD = `/api/self-capture/uploads/${TOKEN}/status`;
const STATUS = `/api/site-task-brief/${TOKEN}/status`;
/** What each of the three answers puts on the page: the status's headline, the saved video, the confirmed brief. */
const HEADLINE = "Preparing your task";
const VIDEO_SAVED = "Video received.";
const BRIEF_CONFIRMED = "Your job description is confirmed.";

const DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";
beforeEach(() => {
  Object.defineProperty(window.navigator, "userAgent", { value: DESKTOP_UA, configurable: true });
  forgetEarlyReads();
});
afterEach(() => {
  cleanup();
  forgetEarlyReads();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

type Read = (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>;
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body });

/** A job with a saved video, as its owner link reads it, at the three URLs `urls` names. */
function jobFetch(urls = { brief: BRIEF, upload: UPLOAD, status: STATUS }, override: Partial<Record<"brief" | "upload" | "status", Read>> = {}) {
  return vi.fn<Read>((input, init) => {
    const url = String(input);
    if (url === urls.brief) return override.brief?.(input, init) ?? json({ ready: true, scope: "owner", brief: { summary: "Pack cartons",
      captureMode: "self_capture", proposed: [], unresolved: [], confirmedAtIso: "2026-10-01T00:00:00Z" } });
    if (url === urls.upload) return override.upload?.(input, init) ?? json({ ok: true, state: "ready", accepts: ["mov", "mp4"],
      expiresAt: "2099-01-01T00:00:00Z", captureReceived: true, uploadState: "processing_ready", blockers: [], openQuestions: [] });
    if (url === urls.status) return override.status?.(input, init) ?? json({ scope: "owner", captureReceived: true,
      status: { decision: "assessing", headline: "Preparing your task", operatorAction: null, missingViews: [], nextUpdateIso: null } });
    if (url.includes("/clarification?mode=assessment")) return json({ revision: "a".repeat(64), needed: false, questions: [], assessmentState: "queued" });
    if (url.includes("/items")) return json({ items: [], allItemsCovered: false, requestedShots: [] });
    return json({ ok: true, ready: false });
  });
}
const readsOf = (read: ReturnType<typeof jobFetch>, url: string) => read.mock.calls.filter(([input]) => String(input) === url);
const flush = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
function expectJobShown() {
  for (const text of [HEADLINE, VIDEO_SAVED, BRIEF_CONFIRMED]) expect(screen.getByText(text)).toBeVisible();
}

/** Opens the job page at `pathname` as a browser would: the entry's boot, then the page. */
function boot(pathname: string) {
  window.history.replaceState(null, "", pathname);
  startEarlyReads(window.location.pathname);
  return render(<SelfCaptureUpload />);
}

describe("the job page takes the reads started at boot", () => {
  it("renders from the boot's three reads without asking for them again; the next status read fetches", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const read = jobFetch();
    vi.stubGlobal("fetch", read);
    boot(`/capture-upload/${TOKEN}`);
    await flush();
    expectJobShown();
    // One read of each, the boot's: the page did not ask again.
    expect([BRIEF, UPLOAD, STATUS].map(url => readsOf(read, url).length)).toEqual([1, 1, 1]);
    expect(read.mock.calls.slice(0, 3).map(([input]) => String(input))).toEqual([BRIEF, UPLOAD, STATUS]);
    // The poll's next read is its own, under its own signal; the brief and the video's state are not read again.
    await flush(6000);
    expect([BRIEF, UPLOAD, STATUS].map(url => readsOf(read, url).length)).toEqual([1, 1, 2]);
    expect(readsOf(read, STATUS)[1][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("reads for itself when nothing was started at boot (another page, then here)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const read = jobFetch();
    vi.stubGlobal("fetch", read);
    window.history.replaceState(null, "", "/post");
    startEarlyReads(window.location.pathname);
    expect(read).not.toHaveBeenCalled();
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}`);
    render(<SelfCaptureUpload />);
    await flush();
    expectJobShown();
    expect([BRIEF, UPLOAD, STATUS].map(url => readsOf(read, url).length)).toEqual([1, 1, 1]);
  });

  it("on a first visit, which downloaded the entry script, starts nothing at boot: the page reads for itself", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const read = jobFetch();
    vi.stubGlobal("fetch", read);
    const entry = "https://tryblueprint.io/assets/index-Abc123.js";
    const downloaded = [{ name: entry, entryType: "resource", transferSize: 41_300, encodedBodySize: 41_000 }] as unknown as PerformanceEntryList;
    window.history.replaceState(null, "", `/capture-upload/${TOKEN}`);
    startEarlyReads(window.location.pathname, entry, { document, performance: { getEntriesByName: () => downloaded } });
    expect(read).not.toHaveBeenCalled();
    render(<SelfCaptureUpload />);
    await flush();
    expectJobShown();
    expect([BRIEF, UPLOAD, STATUS].map(url => readsOf(read, url).length)).toEqual([1, 1, 1]);
  });

  it("asks for the same URLs the page builds from the router's token, encoded as the page encodes it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // wouter gives the page `decodeURI(pathname)`'s segment: "tok early%2Fé", which the page encodes with encodeURIComponent.
    const id = "tok%20early%252F%C3%A9";
    const urls = { brief: `/api/site-task-brief/${id}`, upload: `/api/self-capture/uploads/${id}/status`, status: `/api/site-task-brief/${id}/status` };
    const read = jobFetch(urls);
    vi.stubGlobal("fetch", read);
    boot("/capture-upload/tok%20early%2F%C3%A9");
    await flush();
    expectJobShown();
    expect([urls.brief, urls.upload, urls.status].map(url => readsOf(read, url).length)).toEqual([1, 1, 1]);
    // Every read of the job, the page's and the boot's, carries the token encoded the one way.
    const jobReads = read.mock.calls.map(([input]) => String(input)).filter(url => /^\/api\/(site-task-brief|self-capture\/uploads)\//.test(url));
    expect(jobReads.length).toBeGreaterThanOrEqual(3);
    expect(jobReads.filter(url => !url.includes(`/${id}`))).toEqual([]);
  });

  it.each([
    "/capture-upload/tok-early-page", "/capture-upload/tok-early-page/", "/Capture-Upload/tok-early-page",
    "/capture-upload/tok%20early", "/capture-upload/tok%2Fearly", "/capture-upload/tok%25early", "/capture-upload/tok%C3%A9",
    "/capture-upload/tok%E0%A4%A", "/capture-upload/a.b_c-d~e",
  ])("finds the token in %s exactly as wouter gives it to the page", (pathname) => {
    window.history.replaceState(null, "", pathname);
    let routed: string | null | undefined;
    function Probe() { const [, params] = useRoute("/capture-upload/:token"); routed = params?.token ?? null; return null; }
    render(<Probe />);
    expect(routed).not.toBeNull();
    expect(jobPageToken(window.location.pathname)).toBe(routed);
  });

  it("keeps the poll's timeout on a taken status read: one that hangs fails at the timeout, and the next read fetches", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let statusReads = 0;
    const read = jobFetch(undefined, {
      // The boot's read never answers, whatever its signal says; the page's own reads answer.
      status: () => (++statusReads === 1 ? new Promise(() => {}) : undefined) as Promise<unknown>,
    });
    vi.stubGlobal("fetch", read);
    boot(`/capture-upload/${TOKEN}`);
    await flush();
    expect(readsOf(read, STATUS)).toHaveLength(1);
    expect(screen.queryByText(HEADLINE)).toBeNull();
    await flush(STATUS_POLL_TIMEOUT_MS - 1);
    expect(readsOf(read, STATUS)).toHaveLength(1);
    expect(screen.queryByText(HEADLINE)).toBeNull();
    // At the timeout the read is stopped, the boot's fetch with it, and the poll reads again 6 seconds on.
    await flush(1);
    expect(readsOf(read, STATUS)[0][1]?.signal?.aborted).toBe(true);
    await flush(6000);
    expect(readsOf(read, STATUS)).toHaveLength(2);
    expectJobShown();
  });
});

describe("a failed read at boot reads as a failed fetch", () => {
  const failures = {
    "the network": () => Promise.reject(new TypeError("Failed to fetch")),
    "a refusal": () => json({ ok: false, error: "This job link is not valid or has expired." }, 404),
    "our side": () => json({ ok: false, error: "We could not check this upload right now." }, 503),
  } satisfies Record<string, Read>;
  const said = { "the network": "We could not check this link. Try again shortly.", "a refusal": "This job link is not valid or has expired.",
    "our side": "We could not check this upload right now." };

  it.each(Object.keys(failures) as Array<keyof typeof failures>)("%s: the same page as when the page's own reads fail", async (kind) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const fail = failures[kind];
    const shown = async (early: boolean) => {
      const read = jobFetch(undefined, { brief: fail, upload: fail, status: fail });
      vi.stubGlobal("fetch", read);
      window.history.replaceState(null, "", `/capture-upload/${TOKEN}`);
      if (early) startEarlyReads(window.location.pathname);
      const page = render(<SelfCaptureUpload />);
      await flush();
      const text = page.container.textContent;
      // Each read once: with the boot's reads, the page took them and did not ask again.
      expect([BRIEF, UPLOAD, STATUS].map(url => readsOf(read, url).length)).toEqual([1, 1, 1]);
      page.unmount();
      forgetEarlyReads();
      return text;
    };
    const fetched = await shown(false);
    const taken = await shown(true);
    expect(taken).toBe(fetched);
    expect(taken).toContain(said[kind]);
  });
});
