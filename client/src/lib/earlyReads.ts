/**
 * The site's job page asks for its job while its code loads.
 *
 * `/capture-upload/:token` (`SelfCaptureUpload.tsx`) reads three things when it mounts: the brief, the saved video's state
 * and the job's status. Those reads used to start only once the page's chunk (~187 kB) had downloaded, run and rendered:
 * on a throttled phone (4x CPU, 150 ms RTT) each of the core flow's five job-page loads then waited ~200 ms on them. The
 * entry (`main.tsx`) now starts the same three reads at boot when the address is the job page (`startEarlyReads`), and the
 * page takes each answer once (`takeEarlyRead`) instead of asking again.
 *
 * It does so only when this load did not download the entry script: the app's code came from the browser's cache (the
 * job page reloaded, a return visit). A load that downloaded it (a first visit: the emailed link opened in a fresh
 * browser) starts none, and the page reads for itself when it mounts: there the answers arrive long before the code, so
 * the page never waits for them, and the reads only compete with the code's downloads for connections and server time.
 * Measured with them → without: a cached reload 208 → 276 ms on desktop, 695 → 935 ms (HTTP/2) and 754 → 921 ms
 * (HTTP/1.1) on a phone; a first visit 153 → 129 ms (HTTP/1.1) and 154 → 123 ms (HTTP/2) on desktop, level on a phone.
 *
 * - Downloaded is read from the entry script's Resource Timing entry, under the URL `main.tsx` passes (`import.meta.url`,
 *   the absolute URL the browser records the script under): more bytes came over the network than the script's body
 *   (`transferSize > encodedBodySize`). A copy from the cache has `transferSize` 0, and a 304 only its headers, the body
 *   coming from the cache: both start the reads. With no entry, or no Resource Timing, the reads start, as before.
 * - If the entry script came from the cache but the job page's chunks did not (the browser had seen another page of the
 *   site), the reads still start, as before.
 * - The URLs are the page's own (`jobPageReads`), built from the token as the router gives it to the page
 *   (`jobPageToken`, which mirrors wouter's matching), so an answer is only ever taken for the exact URL the page reads.
 * - Plain same-origin GETs with the page's defaults: no header added, the default credentials. The token goes only where
 *   the page already sends it; nothing is logged, and nothing is kept beyond the map below, in memory.
 * - Each answer is taken at most once, within EARLY_READ_FRESH_MS of boot. Every later read (a poll, a refresh, a retry,
 *   a read after a press) fetches anew. An answer nobody takes is dropped.
 * - The status read is not started while the document is hidden, as the page's own poll (`statusPolling.ts`) reads
 *   nothing while hidden: the server counts that read as the site opening its page (`siteSawApplication.ts`).
 */

/** The job page's route, `/capture-upload/:token`, as wouter matches it (regexparam: one segment, an optional `/`, any case). */
const JOB_PAGE = /^\/capture-upload\/([^/]+?)\/?$/i;

/** How long an early answer may wait for the page: older ones are dropped, and the page reads again. */
export const EARLY_READ_FRESH_MS = 15_000;

/**
 * The job page's token in `pathname`, exactly as wouter gives it to the page (`useRoute("/capture-upload/:token")`): the
 * path is first decoded with `decodeURI` (left as it is when that fails), then matched. Null on any other page.
 */
export function jobPageToken(pathname: string): string | null {
  let path = pathname;
  try { path = decodeURI(pathname); } catch { /* As wouter: a path that cannot be decoded is matched as it is. */ }
  return JOB_PAGE.exec(path)?.[1] ?? null;
}

/** The three reads the job page makes when it mounts, for one token: the page builds its URLs here too. */
export function jobPageReads(token: string) {
  const id = encodeURIComponent(token);
  return {
    /** What to film and the drafted brief (`GET /api/site-task-brief/:token`). */
    brief: `/api/site-task-brief/${id}`,
    /** Whether the link takes a video, and the saved video's state (`GET /api/self-capture/uploads/:token/status`). */
    upload: `/api/self-capture/uploads/${id}/status`,
    /** Where the job stands: the status poll's first read (`GET /api/site-task-brief/:token/status`). */
    status: `/api/site-task-brief/${id}/status`,
  };
}

type EarlyRead = { response: Promise<Response>; stop: AbortController; at: number };
const reads = new Map<string, EarlyRead>();

function drop(url: string, read: EarlyRead) {
  if (reads.get(url) !== read) return;
  reads.delete(url);
  // Nobody will read it: stop it if it is still on its way.
  read.stop.abort();
}

function readEarly(url: string) {
  const stop = new AbortController();
  const response = fetch(url, { signal: stop.signal });
  // The page that takes it sees a failure; one nobody takes is not reported as unhandled.
  response.catch(() => {});
  const read: EarlyRead = { response, stop, at: Date.now() };
  reads.set(url, read);
  setTimeout(() => drop(url, read), EARLY_READ_FRESH_MS);
}

/** Where the page's Resource Timing is read: `performance`, or a stand-in in tests. */
type ResourceTimings = Pick<Performance, "getEntriesByName">;

/**
 * Whether this page load downloaded the script at `url` over the network: its Resource Timing entry counts more bytes
 * than the script's body. False for a copy from the cache (`transferSize` 0) or a 304 (headers only), and false when
 * there is no entry, no Resource Timing, or reading it fails.
 */
function downloadedThisLoad(url: string, timings: ResourceTimings | undefined): boolean {
  try {
    const entry = timings?.getEntriesByName(url, "resource")[0] as PerformanceResourceTiming | undefined;
    // A browser that does not give the sizes leaves them undefined: never greater, so not downloaded.
    return !!entry && entry.transferSize > entry.encodedBodySize;
  } catch {
    return false;
  }
}

/**
 * Starts the job page's three reads when `pathname` is the job page and this load did not download `entry` (the entry
 * script's URL) over the network; on any other page, or after a download, nothing is read. Called once, at boot, by
 * `main.tsx`. Never throws: the page still reads for itself if anything here fails.
 */
export function startEarlyReads(
  pathname: string,
  entry?: string,
  page: { document: Pick<Document, "visibilityState">; performance?: ResourceTimings } = { document, performance: globalThis.performance },
): void {
  try {
    const token = jobPageToken(pathname);
    if (!token) return;
    // A first visit: the code comes over the network, long after the answers would, and the reads would slow it down.
    if (entry && downloadedThisLoad(entry, page.performance)) return;
    const urls = jobPageReads(token);
    readEarly(urls.brief);
    readEarly(urls.upload);
    if (page.document.visibilityState !== "hidden") readEarly(urls.status);
  } catch { /* The page reads for itself. */ }
}

/**
 * The early answer for `url`, once, or null: none was started, it was already taken, or it is older than
 * EARLY_READ_FRESH_MS. With `signal` (the status poll's timeout), the answer is raced against it, and its abort stops the
 * early read and its body too, as it would stop the page's own `fetch(url, { signal })`.
 */
export function takeEarlyRead(url: string, signal?: AbortSignal): Promise<Response> | null {
  const read = reads.get(url);
  if (!read) return null;
  reads.delete(url);
  if (Date.now() - read.at >= EARLY_READ_FRESH_MS) { read.stop.abort(); return null; }
  if (!signal) return read.response;
  const stop = () => read.stop.abort();
  if (signal.aborted) stop(); else signal.addEventListener("abort", stop, { once: true });
  return new Promise<Response>((resolve, reject) => {
    const stopped = () => reject(new DOMException("The read was stopped.", "AbortError"));
    if (signal.aborted) { stopped(); return; }
    signal.addEventListener("abort", stopped, { once: true });
    read.response.then(resolve, reject).finally(() => signal.removeEventListener("abort", stopped));
  });
}

/** Tests only: forget every early read. */
export function forgetEarlyReads(): void {
  reads.clear();
}
