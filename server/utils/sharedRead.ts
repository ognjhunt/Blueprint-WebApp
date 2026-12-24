/**
 * One read that many readers share for a short while (efficiency audit 2026-12-02, E2).
 *
 * A site's job page reads its status every few seconds while it is open. Some of what that read needs is the same for
 * every job and every page (the approved companies, the published deployment offers), and read for each view it grows
 * with every company Fullshift approves. Here it is read once: readers that ask at the same moment wait on the same read,
 * and its answer is kept for `keptMs`, then read again. A read that fails is not kept. The process that changes what was
 * read forgets it at once (`forget`), so its own pages show the change on their next read.
 *
 * Only for what a page shows. Whatever decides who sees a job, an introduction, a billable event or money reads the store
 * itself, fresh, never this.
 *
 * No imports, so the test setup can forget every shared read between tests without loading anything else.
 */
export interface SharedRead<T> {
  /** The kept answer while it is younger than `keptMs`, else a new read (shared by every reader until it lands). */
  get(nowMs?: number): Promise<T>;
  /**
   * Reads a new answer beside the kept one, which readers go on getting (never past `keptMs`), and swaps it in when it
   * lands: unless something was forgotten since the read began, or a later read has started. A failure changes nothing.
   */
  refresh(nowMs?: number): Promise<void>;
  /** The next reader reads again. */
  forget(): void;
}

const everyRead = new Set<{ forget(): void }>();

export function sharedRead<T>(read: () => Promise<T>, keptMs: number): SharedRead<T> {
  const shared = oneRead(read, keptMs);
  everyRead.add(shared);
  return shared;
}

function oneRead<T>(read: () => Promise<T>, keptMs: number): SharedRead<T> {
  let kept: { atMs: number; value: Promise<T> } | null = null;
  let forgets = 0;
  const shared: SharedRead<T> = {
    get(nowMs = Date.now()) {
      if (kept && nowMs - kept.atMs < keptMs) return kept.value;
      const entry = { atMs: nowMs, value: Promise.resolve().then(read) };
      kept = entry;
      // A failed read is not kept: the next reader reads again. Each reader still gets the failure.
      entry.value.catch(() => { if (kept === entry) kept = null; });
      return entry.value;
    },
    async refresh(nowMs = Date.now()) {
      const before = forgets;
      const value = await read();
      if (forgets === before && !(kept && kept.atMs > nowMs)) kept = { atMs: nowMs, value: Promise.resolve(value) };
    },
    forget() { kept = null; forgets += 1; },
  };
  return shared;
}

/** For tests: forget every shared read, so none outlives the test that made it. */
export function forgetSharedReads(): void {
  for (const shared of everyRead) shared.forget();
}

/** `sharedRead`, one kept answer for each key; the oldest is dropped past `most`. */
export function sharedReadByKey<T>(read: (key: string) => Promise<T>, keptMs: number, most = 2000) {
  const kept = new Map<string, SharedRead<T>>();
  everyRead.add({ forget: () => kept.clear() });
  return {
    get(key: string): Promise<T> {
      let entry = kept.get(key);
      if (!entry) {
        if (kept.size >= most) kept.delete(kept.keys().next().value!);
        kept.set(key, entry = oneRead(() => read(key), keptMs));
      }
      return entry.get();
    },
    forget(key: string) { kept.delete(key); },
  };
}
