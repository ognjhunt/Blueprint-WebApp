/**
 * The built app's preload helper: every `import()` in a production build goes through `__vitePreload`, which adds a
 * `<link>` for each file the imported chunk needs before importing it. `vite.config.ts` (`preloadInSlices`) resolves
 * Vite's own helper, `\0vite/preload-helper.js`, to this file, for this config only: base "/", no `renderBuiltUrl`, the
 * module preload polyfill on.
 *
 * It asks for the same files as Vite's helper (`vite/dist/node/chunks/dep-*.js`, `preload`), with the same links, in
 * the same order: call order, then the order of each call's files. What differs is when the links go in. Vite's helper
 * appends all of a call's links in one loop; this one appends them from one queue shared by every call, in slices of
 * `PRELOAD_SLICE_BUDGET_MS`, yielding to the browser between slices. A call imports its module only once every link it
 * needs is in the document, including links an earlier call queued and has not appended yet, and once its own
 * stylesheets have loaded or failed, as with Vite's.
 *
 * Where the first slice runs depends on where the page's files come from (`pageFilesFromCache`). On a page opened cold
 * it runs inside the call: an append only starts a request, and a phone's downloads are bound by bandwidth, so the
 * route's files are asked for as early as possible. On a page whose files come from the browser's cache, an append
 * fetches its file from the memory cache and compiles the module in the same task, so the first slice waits for a
 * yield. main.tsx preloads the job page's route (`/capture-upload/:token`) while the entry module runs: on a phone
 * profile (4× CPU), traced reload from the cache, the entry module's task was 100 ms, 25 of them the first slice's
 * appends, 14.4 of those compiling SelfCaptureUpload alone (one append can far exceed the budget). Untraced, that task
 * was ~77–80 ms, the longest left on those reloads.
 */

/**
 * How long one slice appends links before yielding to the browser, in milliseconds.
 *
 * On the site's job page (`/capture-upload/:token`), main.tsx preloads the page's route while the entry module runs,
 * and Vite's helper appended its ~33 links in one loop. Traced on a phone profile (4× CPU throttle), second reload: the
 * chunks were in Blink's memory cache, so each append fetched its file and compiled its module in the same task. Inside
 * the boot task's module evaluation (184 ms traced), the 33 appends took 126 ms, 73 ms of it in 28 module compiles
 * (SelfCaptureUpload 15 ms, JobOutcomeThanks 8.7, jobPageSections 7.4, statusPolling 6.6, ...). On a first reload, not
 * in the memory cache, the same 33 appends took 53 ms in one task. Untraced, the second reload's boot task was ~125–142
 * ms; without the loop it would be ~45 ms. At about 4 ms per append from the memory cache, 8 ms is two or three links
 * per slice; a link that alone takes longer (a large module compiled on append) ends its slice.
 */
export const PRELOAD_SLICE_BUDGET_MS = 8;

interface QueuedLink {
  /** Position in the queue, counted from 1 over the page's life. */
  seq: number;
  href: string;
  isCss: boolean;
  nonce: string | null | undefined;
  /** A stylesheet's: settles the promise its call waits on when the link loads or fails. */
  settle?: { resolve: (value: Event) => void; reject: (reason: Error) => void };
}

interface Waiter {
  seq: number;
  resolve: () => void;
}

// As Vite renders them for this config (`buildImportAnalysisPlugin`): `build.modulePreload.polyfill` on, and base "/".
const scriptRel = "modulepreload";
const assetsURL = (dep: string) => "/" + dep;

/** Every address a call has asked for, as in Vite's helper. */
const seen: Record<string, true> = {};
/** The links to append, first in first out, across all calls. */
const queue: QueuedLink[] = [];
/** The queued links not in the document yet, by address: a later call that needs one waits for it too. */
const queuedByHref = new Map<string, QueuedLink>();
/** Calls waiting for the queue to reach a link, in call order. */
let waiters: Waiter[] = [];
let lastQueued = 0;
let lastAppended = 0;
/** A slice is running, or the next one is waiting for the browser. */
let draining = false;
/** `pageFilesFromCache`'s answer, once it has one. */
let filesFromCache: boolean | undefined;

/**
 * Whether this page's files come from the browser's cache: decided at the first call that starts appending, and kept for
 * the page's life. Read from the Resource Timing of the module this helper is built into, the entry chunk
 * (`build-output.test.ts`), whose table of every page's files changes with any of their names: an entry with no bytes
 * transferred and a body came from a cache. Anything else (no entry, no Performance API, a cross-origin entry reporting
 * zeros) counts as a page opened cold, and the first slice runs inside the call.
 */
function pageFilesFromCache(): boolean {
  if (filesFromCache === undefined) {
    filesFromCache = false;
    try {
      if (typeof performance.getEntriesByName === "function") {
        const entries = performance.getEntriesByName(new URL(import.meta.url).href, "resource") as PerformanceResourceTiming[];
        filesFromCache = entries.some((entry) => entry.transferSize === 0 && entry.decodedBodySize > 0);
      }
    } catch {
      // As a page opened cold.
    }
  }
  return filesFromCache;
}

function appendLink(entry: QueuedLink): void {
  const link = document.createElement("link");
  link.rel = entry.isCss ? "stylesheet" : scriptRel;
  if (!entry.isCss) {
    link.as = "script";
  }
  link.crossOrigin = "";
  link.href = entry.href;
  if (entry.nonce) {
    link.setAttribute("nonce", entry.nonce);
  }
  document.head.appendChild(link);
  const settle = entry.settle;
  if (settle) {
    link.addEventListener("load", settle.resolve);
    link.addEventListener("error", () => settle.reject(new Error(`Unable to preload CSS for ${entry.href}`)));
  }
}

function releaseWaiters(): void {
  const waiting: Waiter[] = [];
  for (const waiter of waiters) {
    if (waiter.seq <= lastAppended) waiter.resolve();
    else waiting.push(waiter);
  }
  waiters = waiting;
}

/** `scheduler.yield()` where the browser has it (Chromium), else a task of its own. */
function yieldToBrowser(): Promise<unknown> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<unknown> } }).scheduler;
  if (scheduler && typeof scheduler.yield === "function") {
    return scheduler.yield();
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function runSlice(): void {
  const start = performance.now();
  try {
    let entry: QueuedLink | undefined;
    while ((entry = queue.shift())) {
      queuedByHref.delete(entry.href);
      // Counted before the append, so a link that fails to go in does not hold back the calls waiting on it.
      lastAppended = entry.seq;
      appendLink(entry);
      if (performance.now() - start >= PRELOAD_SLICE_BUDGET_MS) break;
    }
  } finally {
    releaseWaiters();
    if (queue.length > 0) {
      yieldToBrowser().then(runSlice, runSlice);
    } else {
      draining = false;
    }
  }
}

/** Resolves once every link up to `seq` is in the document; undefined when they all are already. */
function appendedThrough(seq: number): Promise<void> | undefined {
  if (seq <= lastAppended) return undefined;
  return new Promise<void>((resolve) => {
    waiters.push({ seq, resolve });
  });
}

type PreloadErrorEvent = Event & { payload?: unknown };

/**
 * Vite's `__vitePreload(baseModule, deps)`. `deps` are the files the chunk needs, relative to the base; `undefined` or
 * empty when there are none. Resolves to `baseModule()`'s module, or to `undefined` when a listener of
 * `vite:preloadError` called `preventDefault()` on a failed import, as with Vite's.
 */
export function __vitePreload<T>(baseModule: () => Promise<T>, deps?: readonly string[]): Promise<T> {
  let promise: Promise<PromiseSettledResult<unknown>[] | void> = Promise.resolve();
  if (deps && deps.length > 0) {
    const cspNonceMeta = document.querySelector<HTMLMetaElement>("meta[property=csp-nonce]");
    const cspNonce = cspNonceMeta?.nonce || cspNonceMeta?.getAttribute("nonce");
    const stylesheets: Promise<Event>[] = [];
    let waitFor = 0;
    for (const relative of deps) {
      const dep = assetsURL(relative);
      if (dep in seen) {
        const queued = queuedByHref.get(dep);
        if (queued) waitFor = Math.max(waitFor, queued.seq);
        continue;
      }
      seen[dep] = true;
      const isCss = dep.endsWith(".css");
      const cssSelector = isCss ? '[rel="stylesheet"]' : "";
      if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) {
        continue;
      }
      const entry: QueuedLink = { seq: ++lastQueued, href: dep, isCss, nonce: cspNonce };
      if (isCss) {
        stylesheets.push(
          new Promise<Event>((resolve, reject) => {
            entry.settle = { resolve, reject };
          }),
        );
      }
      queue.push(entry);
      queuedByHref.set(dep, entry);
      waitFor = entry.seq;
    }
    if (queue.length > 0 && !draining) {
      draining = true;
      if (pageFilesFromCache()) {
        yieldToBrowser().then(runSlice, runSlice);
      } else {
        runSlice();
      }
    }
    // Settled from now on, so a stylesheet that fails while the call waits for its other links is not reported as an
    // unhandled rejection.
    const settled = Promise.allSettled(stylesheets);
    const appended = appendedThrough(waitFor);
    promise = appended ? appended.then(() => settled) : settled;
  }

  function handlePreloadError(err: unknown) {
    const e: PreloadErrorEvent = new Event("vite:preloadError", { cancelable: true });
    e.payload = err;
    window.dispatchEvent(e);
    if (!e.defaultPrevented) {
      throw err;
    }
  }

  return promise.then((res) => {
    for (const item of res || []) {
      if (item.status !== "rejected") continue;
      handlePreloadError(item.reason);
    }
    return baseModule().catch(handlePreloadError) as Promise<T>;
  });
}
