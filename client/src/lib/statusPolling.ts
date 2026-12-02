/**
 * How a page that shows where a job stands keeps reading it (efficiency audit 2026-12-02, E2).
 *
 * The site's job page and the start form's "posted" screen read the job's status on their own, so a company's answer or
 * the phone's video shows without a reload. Each read costs the server a few dozen store reads, and a page left open in a
 * background tab used to read every 6 seconds for as long as it stayed open. Now:
 *
 * - a hidden page is not read at all, and is read at once when it is shown again or its window regains focus;
 * - a read that changes nothing on the page waits longer before the next one: 6 seconds, then 12, then 24, and 24 from
 *   then on. A read that changes something, a failed read and the site's own press start again at 6 seconds.
 *
 * The longest wait stays under the job page's hold (`LAST_STATUS_HOLD_MS`, 45 seconds, less the read's own 15-second
 * limit): a read that fails after the longest wait still finds the last status inside the hold, said as of its time.
 */
export const STATUS_POLL_DELAYS_MS = [6_000, 12_000, 24_000] as const;

/** The wait before the next read, after `unchanged` reads in a row that changed nothing on the page. */
export function statusPollDelayMs(unchanged: number): number {
  return STATUS_POLL_DELAYS_MS[Math.min(Math.max(0, Math.floor(unchanged)), STATUS_POLL_DELAYS_MS.length - 1)];
}

/**
 * What a status read says, as text to compare with the last read's: equal when nothing on the page changed. Signed links
 * (every key ending in `Url`) are left out, since each read signs them anew.
 */
export function statusFingerprint(value: unknown): string {
  return JSON.stringify(value, (key, field) => (/Url$/.test(key) ? undefined : field)) ?? "";
}

/**
 * Reads now, then again after each wait (`statusPollDelayMs`) while the page is visible. `read` resolves to the read's
 * fingerprint (`statusFingerprint`), or null when the read failed or was incomplete, which counts as a change. Returns the
 * stop: no read starts after it.
 */
export function pollStatus(read: () => Promise<string | null>,
  page: { document: Document; window: Window } = { document, window }): () => void {
  let stopped = false, reading = false, unchanged = 0;
  let last: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hidden = () => page.document.visibilityState === "hidden";
  const run = async () => {
    timer = undefined;
    if (stopped || reading || hidden()) return;
    reading = true;
    let fingerprint: string | null = null;
    try { fingerprint = await read(); } catch { fingerprint = null; } finally { reading = false; }
    if (stopped) return;
    unchanged = fingerprint !== null && fingerprint === last ? unchanged + 1 : 0;
    if (fingerprint !== null) last = fingerprint;
    // A page hidden meanwhile waits for `again`, when it is shown.
    if (!hidden()) timer = setTimeout(run, statusPollDelayMs(unchanged));
  };
  // Shown again, or its window focused again: read now, and from the shortest wait, as when the page opened.
  const again = () => {
    if (stopped || reading || hidden()) return;
    if (timer) clearTimeout(timer);
    unchanged = 0;
    last = null;
    void run();
  };
  page.document.addEventListener("visibilitychange", again);
  page.window.addEventListener("focus", again);
  void run();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    page.document.removeEventListener("visibilitychange", again);
    page.window.removeEventListener("focus", again);
  };
}
