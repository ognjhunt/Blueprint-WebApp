/**
 * The site's job page asks for its job while its code loads.
 *
 * `/capture-upload/:token` (`SelfCaptureUpload.tsx`) reads three things when it mounts: the brief, the saved video's state
 * and the job's status. Those reads used to start only once the page's chunk (~187 kB) had downloaded, run and rendered:
 * on a throttled phone (4x CPU, 150 ms RTT) each of the core flow's five job-page loads then waited ~200 ms on them. The
 * entry (`main.tsx`) now starts the same three reads at boot when the address is the job page (`startEarlyReads`), and the
 * page takes each answer once (`takeEarlyRead`) instead of asking again.
 *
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

/**
 * Starts the job page's three reads when `pathname` is the job page; on any other page nothing is read. Called once, at
 * boot, by `main.tsx`. Never throws: the page still reads for itself if anything here fails.
 */
export function startEarlyReads(pathname: string, page: { document: Pick<Document, "visibilityState"> } = { document }): void {
  try {
    const token = jobPageToken(pathname);
    if (!token) return;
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
