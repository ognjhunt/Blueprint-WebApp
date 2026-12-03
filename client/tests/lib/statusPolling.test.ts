/**
 * How a page that shows where a job stands keeps reading it (`statusPolling.ts`; efficiency audit 2026-12-02, E2): never
 * while hidden, at once when shown again, and less often while reads change nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pollStatus, statusFingerprint, statusPollDelayMs, STATUS_POLL_DELAYS_MS } from "@/lib/statusPolling";

let visibility: DocumentVisibilityState = "visible";
const page = () => ({ document, window });
function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the wait between status reads", () => {
  it("is 6 seconds, then 12, then 24 from then on, and stays under the job page's hold with a read's timeout", () => {
    expect([0, 1, 2, 3, 40].map(statusPollDelayMs)).toEqual([6_000, 12_000, 24_000, 24_000, 24_000]);
    // The longest wait and a read's 15-second limit together stay inside the 45-second hold (`LAST_STATUS_HOLD_MS`).
    expect(Math.max(...STATUS_POLL_DELAYS_MS) + 15_000).toBeLessThan(45_000);
  });

  it("leaves signed links out of what is compared", () => {
    expect(statusFingerprint({ status: "a", claimUrl: "https://x/1", nested: { sceneViewUrl: "https://x/2" } }))
      .toBe(statusFingerprint({ status: "a", claimUrl: "https://x/9", nested: { sceneViewUrl: "https://x/8" } }));
    expect(statusFingerprint({ status: "a" })).not.toBe(statusFingerprint({ status: "b" }));
  });
});

describe("pollStatus", () => {
  it("reads at once, then waits longer while nothing changes, and from 6 seconds again once something does", async () => {
    let said = "same";
    const read = vi.fn(async () => said);
    const stop = pollStatus(read, page());
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(read).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(6_000);
      expect(read).toHaveBeenCalledTimes(2);
      // Unchanged: 12 seconds, then 24.
      await vi.advanceTimersByTimeAsync(11_999);
      expect(read).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(read).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(24_000);
      expect(read).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(24_000);
      expect(read).toHaveBeenCalledTimes(5);
      // A change: the next read 6 seconds later.
      said = "changed";
      await vi.advanceTimersByTimeAsync(24_000);
      expect(read).toHaveBeenCalledTimes(6);
      await vi.advanceTimersByTimeAsync(6_000);
      expect(read).toHaveBeenCalledTimes(7);
    } finally { stop(); }
  });

  it("reads again 6 seconds after a failed or incomplete read", async () => {
    let said: string | null = "same";
    const read = vi.fn(async () => { if (said === "throw") throw new Error("offline"); return said; });
    const stop = pollStatus(read, page());
    try {
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(6_000);
      await vi.advanceTimersByTimeAsync(12_000);
      expect(read).toHaveBeenCalledTimes(3);
      said = null;
      await vi.advanceTimersByTimeAsync(24_000);
      expect(read).toHaveBeenCalledTimes(4);
      said = "throw";
      await vi.advanceTimersByTimeAsync(6_000);
      expect(read).toHaveBeenCalledTimes(5);
      await vi.advanceTimersByTimeAsync(6_000);
      expect(read).toHaveBeenCalledTimes(6);
    } finally { stop(); }
  });

  it("reads nothing while the page is hidden, and reads at once when it is shown or focused again", async () => {
    const read = vi.fn(async () => "same");
    const stop = pollStatus(read, page());
    try {
      await vi.advanceTimersByTimeAsync(0);
      setVisibility("hidden");
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      // The read already waiting when the page was hidden does not run; nothing after it either.
      expect(read).toHaveBeenCalledTimes(1);
      setVisibility("visible");
      await vi.advanceTimersByTimeAsync(0);
      expect(read).toHaveBeenCalledTimes(2);
      // From the shortest wait again.
      await vi.advanceTimersByTimeAsync(6_000);
      expect(read).toHaveBeenCalledTimes(3);
      window.dispatchEvent(new Event("focus"));
      await vi.advanceTimersByTimeAsync(0);
      expect(read).toHaveBeenCalledTimes(4);
    } finally { stop(); }
  });

  it("starts no read once stopped, and never two at once", async () => {
    let finish!: (value: string) => void;
    const read = vi.fn(() => new Promise<string>(resolve => { finish = resolve; }));
    const stop = pollStatus(read, page());
    await vi.advanceTimersByTimeAsync(0);
    window.dispatchEvent(new Event("focus"));
    setVisibility("visible");
    expect(read).toHaveBeenCalledTimes(1);
    stop();
    finish("done");
    await vi.advanceTimersByTimeAsync(60_000);
    window.dispatchEvent(new Event("focus"));
    expect(read).toHaveBeenCalledTimes(1);
  });
});
