/**
 * "Open now" on /jobs: how much work is listed to deployment companies, as counts only (owner-approved, 2026-12-07).
 *
 * Aggregate by design, so a company can see there is work without any one job being shown. Each row is a kind of job
 * with its count; a state is named under a kind only when that kind has at least `OPEN_NOW_MIN_JOBS` listed jobs there,
 * and every smaller kind-and-state pair is folded into "elsewhere in the US". Nothing else leaves the server: no words
 * of a site, no city, title or date, no id or reference.
 */
import type { PublicLiveJob } from "../../client/src/types/taskBrowse";
import { US_STATE_NAMES } from "../../client/src/lib/pilotOffers";
import { forgetWhenPublicListsChange } from "./publicListsChanged";
import { sharedRead } from "./sharedRead";

/** A state is shown under a kind only from this many jobs of that kind in it. */
export const OPEN_NOW_MIN_JOBS = 3;
/** The server reads the listed jobs at most this often (about ten minutes). */
export const OPEN_NOW_FRESH_MS = 10 * 60_000;

/** One listed job as the count reads it: its kind, and its US state code when the place rule gives one. */
export type OpenNowRow = Pick<PublicLiveJob, "kind" | "kindKey"> & { state: string | null };

export interface OpenNowKind {
  kind: string;
  kindKey: PublicLiveJob["kindKey"];
  count: number;
  /** States with at least `OPEN_NOW_MIN_JOBS` of this kind, most first. */
  states: Array<{ code: string; name: string; count: number }>;
  /** The rest of this kind's jobs: every state with fewer than `OPEN_NOW_MIN_JOBS`, and jobs with no state. */
  elsewhere: number;
}

export interface OpenNowDemand {
  total: number;
  kinds: OpenNowKind[];
}

/** The counts for a list of listed jobs. With none, `{ total: 0, kinds: [] }`: the page then shows no section. */
export function openNowDemand(rows: readonly OpenNowRow[]): OpenNowDemand {
  const byKind = new Map<string, { kindKey: OpenNowRow["kindKey"]; count: number; states: Map<string, number> }>();
  for (const row of rows) {
    const entry = byKind.get(row.kind) ?? { kindKey: row.kindKey, count: 0, states: new Map<string, number>() };
    entry.count += 1;
    if (row.state && US_STATE_NAMES[row.state]) entry.states.set(row.state, (entry.states.get(row.state) ?? 0) + 1);
    byKind.set(row.kind, entry);
  }
  const kinds = [...byKind.entries()].map(([kind, entry]): OpenNowKind => {
    const states = [...entry.states.entries()].filter(([, count]) => count >= OPEN_NOW_MIN_JOBS)
      .map(([code, count]) => ({ code, name: US_STATE_NAMES[code], count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { kind, kindKey: entry.kindKey, count: entry.count, states, elsewhere: entry.count - states.reduce((sum, state) => sum + state.count, 0) };
  }).sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
  return { total: rows.length, kinds };
}

let cached: { atMs: number; value: Promise<unknown> } | null = null;

/**
 * The cached counts while they are under ten minutes old, else a fresh read (kept for the next ten minutes). Callers that
 * arrive while a read is running wait on that one read (stress test, 2026-12-08: 20 cold callers ran 20 loads); a read that
 * fails is not kept.
 */
const forgetIfChanged = forgetWhenPublicListsChange(resetOpenNowDemandCache);

export async function cachedOpenNowDemand<T>(load: (readAt: (atMs?: number) => void) => Promise<T>, nowMs = Date.now()): Promise<T> {
  await forgetIfChanged(nowMs);
  if (cached && nowMs - cached.atMs <= OPEN_NOW_FRESH_MS) return cached.value as Promise<T>;
  const entry = { atMs: nowMs, value: Promise.resolve() as Promise<unknown> };
  // Counts of jobs read before now (a read shared with the public pages) are kept only for the rest of that read's time.
  entry.value = entry.value.then(() => load((atMs = nowMs) => { entry.atMs = Math.min(entry.atMs, atMs); }));
  cached = entry;
  entry.value.catch(() => { if (cached === entry) cached = null; });
  return entry.value as Promise<T>;
}

let readScan: () => Promise<unknown>;
const scan = sharedRead(() => readScan(), OPEN_NOW_FRESH_MS);
/**
 * The one scan of the listed jobs that these counts and the public pages' count share (`publicJobPages.ts`), kept ten
 * minutes. It lives here so that one call empties it with the counts: they are never made again from a scan older than a
 * withdrawal.
 */
export function sharedOpenNowScan<T>(read: () => Promise<T>): Promise<T> {
  readScan = read;
  return scan.get() as Promise<T>;
}

/** The next scan, read beside the kept one (`sharedRead.refresh`), so no page waits for it. */
export function refreshSharedOpenNowScan<T>(read: () => Promise<T>): Promise<void> {
  readScan = read;
  return scan.refresh();
}

export function resetOpenNowDemandCache() {
  cached = null;
  scan.forget();
}
