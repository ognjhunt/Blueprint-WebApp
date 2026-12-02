/**
 * The account's rolling model spend, counted as it happens (finding E1, 2026-12-02).
 *
 * The runtime's cost stop (`BLUEPRINT_AGENT_COST_STOP_15M_USD`, `_HOUR_USD`, `_DAY_USD`) and its warnings compare the
 * spend of the runs started in the last 15 minutes, hour and day with their thresholds. That spend used to be read from
 * the runs themselves: the last 500 twice over, every record whole (up to 512 KB each, fetched back from storage when
 * offloaded), after every model call and, with a stop set, before it. That was 1,000 to 3,000 reads for a call costing
 * $0.0005, and one unreadable run stopped every lane.
 *
 * Now each run adds its spend once, when it ends, to a counter for the minute it started in: one document per UTC hour
 * in `agentSpendWindows`, holding a map of its minutes. A window is read from the 25 hour documents it can touch,
 * whatever the number of runs. A window takes the whole minute at its old edge, so it may count up to a minute more
 * than the runs' start times alone would, never less.
 *
 * What a run adds is decided by the runtime (`countedRunSpendUsd` in runtime.ts): the spend its cost record counts, or
 * a bound, or unknown. An unknown spend is kept as an unknown run in its minute, and a window holding one is unknown
 * until the run is older than the window.
 *
 * A counter that cannot be written is kept on this instance, added to every window it reads, and written with the next
 * run. Never dropped, never counted as zero.
 *
 * The change over: counting starts with the first run recorded (`counting_since`). Until the counters have covered the
 * longest window and an hour more (a deploy's old instances may still be finishing runs they do not count), the runtime
 * also reads the recent runs as before and takes the larger of the two (`complete` below).
 */
import { FieldValue } from "firebase-admin/firestore";

import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";

export const SPEND_WINDOWS_COLLECTION = "agentSpendWindows";
/** The document that says since when every run's spend is counted. */
export const SPEND_COUNTING_SINCE_DOC = "counting_since";
const SCHEMA_VERSION = "agent_spend_window.v1";

export type SpendWindowKey = "last15m" | "lastHour" | "lastDay";
export const SPEND_WINDOW_MS: Record<SpendWindowKey, number> = {
  last15m: 15 * 60 * 1000,
  lastHour: 60 * 60 * 1000,
  lastDay: 24 * 60 * 60 * 1000,
};
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const LONGEST_WINDOW_MS = Math.max(...Object.values(SPEND_WINDOW_MS));
/** The longest window, and an hour for a deploy's old instances to finish the runs they started. */
export const SPEND_CHANGE_OVER_MS = LONGEST_WINDOW_MS + HOUR_MS;

export type RunSpendEntry = {
  /** When the run started: its minute is where it is counted, as the old read placed it. */
  startedAtMs: number;
  /** What the run counts in dollars; null when its spend is unknown and has no bound. */
  spendUsd: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  cachedTokens: number | null;
};

export type CountedSpendWindow = {
  runs: number;
  cost_usd: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  cached_tokens: number | null;
  /** Runs (or unreadable minutes) whose spend is unknown: the window's spend cannot be told while this is above 0. */
  unknown_runs: number;
};

type Store = NonNullable<typeof dbAdmin>;

const COUNTERS = ["nano_usd", "runs", "unknown_runs", "prompt_tokens", "completion_tokens", "cached_tokens",
  "tokens_unreported_runs"] as const;
type Counter = (typeof COUNTERS)[number];

/** Spend on this instance that could not be written yet. */
const unwritten: RunSpendEntry[] = [];
let countingSinceWritten = false;
let changeOverDone = false;

function hourDocId(ms: number) {
  return new Date(Math.floor(ms / HOUR_MS) * HOUR_MS).toISOString().slice(0, 13);
}

/** Whole nano-dollars, rounded up, so a sum of counters is never below the sum of the spends. */
function nanoUsd(usd: number) {
  return Math.ceil(Number((usd * 1e9).toFixed(3)));
}

function count(value: number | null) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

function counters(entry: RunSpendEntry): Record<Counter, number> {
  const known = typeof entry.spendUsd === "number" && Number.isFinite(entry.spendUsd) && entry.spendUsd >= 0;
  const tokensReported = [entry.promptTokens, entry.completionTokens, entry.cachedTokens]
    .every(value => typeof value === "number" && Number.isFinite(value) && value >= 0);
  return {
    nano_usd: known ? nanoUsd(entry.spendUsd as number) : 0,
    runs: 1,
    unknown_runs: known ? 0 : 1,
    prompt_tokens: count(entry.promptTokens),
    completion_tokens: count(entry.completionTokens),
    cached_tokens: count(entry.cachedTokens),
    tokens_unreported_runs: tokensReported ? 0 : 1,
  };
}

async function writeEntry(store: Store, entry: RunSpendEntry) {
  const startedAtMs = Number.isFinite(entry.startedAtMs) ? entry.startedAtMs : Date.now();
  const minute = String(new Date(startedAtMs).getUTCMinutes()).padStart(2, "0");
  const increments = Object.fromEntries(Object.entries(counters(entry)).map(([field, value]) => [field, FieldValue.increment(value)]));
  await store.collection(SPEND_WINDOWS_COLLECTION).doc(hourDocId(startedAtMs)).set({
    schema_version: SCHEMA_VERSION,
    hour_start_ms: Math.floor(startedAtMs / HOUR_MS) * HOUR_MS,
    minutes: { [minute]: increments },
  }, { merge: true });
}

/**
 * Add one run's spend to its minute. Never throws: a write that fails is kept on this instance, counted in every
 * window it reads, and tried again with the next run.
 */
export async function recordRunSpend(entry: RunSpendEntry, store: Store | null = dbAdmin): Promise<void> {
  if (!store) return;
  const pending = [...unwritten.splice(0), entry];
  const failed: RunSpendEntry[] = [];
  for (const item of pending) {
    try { await writeEntry(store, item); } catch { failed.push(item); }
  }
  unwritten.push(...failed);
  if (failed.length) {
    logger.error({ unwrittenRuns: unwritten.length }, "Agent spend could not be counted; this instance counts it until it is written");
    return;
  }
  if (!countingSinceWritten) {
    // Created once, after a counted run, so it is never earlier than counting began. Another instance may have made it.
    try {
      await store.collection(SPEND_WINDOWS_COLLECTION).doc(SPEND_COUNTING_SINCE_DOC)
        .create({ schema_version: SCHEMA_VERSION, started_at_ms: Date.now() });
      countingSinceWritten = true;
    } catch (error) {
      const code = error && typeof error === "object" ? (error as { code?: unknown }).code : null;
      if (code === 6 || code === "already-exists") countingSinceWritten = true;
    }
  }
}

function emptyWindow(): CountedSpendWindow & { tokens_unreported_runs: number; nano_usd: number } {
  return { runs: 0, cost_usd: 0, prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0, unknown_runs: 0,
    tokens_unreported_runs: 0, nano_usd: 0 };
}

/**
 * The account's spend in each window, from the counters (and this instance's unwritten runs). `complete` is false while
 * the counters cannot yet stand alone (the change over above). A store that cannot be read throws: the caller refuses.
 */
export async function readSpendWindows(nowMs = Date.now(), store: Store | null = dbAdmin): Promise<{
  windows: Record<SpendWindowKey, CountedSpendWindow>;
  counting_since_ms: number | null;
  complete: boolean;
}> {
  const windows = Object.fromEntries(Object.keys(SPEND_WINDOW_MS).map(key => [key, emptyWindow()])) as
    Record<SpendWindowKey, ReturnType<typeof emptyWindow>>;
  const add = (minuteStartMs: number, fields: Record<Counter, number> | null) => {
    for (const [key, durationMs] of Object.entries(SPEND_WINDOW_MS) as Array<[SpendWindowKey, number]>) {
      // A minute counts when any part of it is inside the window.
      if (minuteStartMs + MINUTE_MS <= nowMs - durationMs) continue;
      const window = windows[key];
      if (!fields) { window.unknown_runs += 1; continue; }
      for (const field of COUNTERS) window[field] += fields[field];
    }
  };

  let countingSinceMs: number | null = null;
  if (store) {
    const collection = store.collection(SPEND_WINDOWS_COLLECTION);
    const hours: number[] = [];
    for (let hour = Math.floor((nowMs - LONGEST_WINDOW_MS) / HOUR_MS); hour <= Math.floor(nowMs / HOUR_MS); hour++) hours.push(hour);
    const [snapshots, since] = await Promise.all([
      Promise.all(hours.map(hour => collection.doc(hourDocId(hour * HOUR_MS)).get())),
      changeOverDone ? null : collection.doc(SPEND_COUNTING_SINCE_DOC).get(),
    ]);
    snapshots.forEach((snapshot, index) => {
      if (!snapshot.exists) return;
      const hourStartMs = hours[index] * HOUR_MS;
      // A counter that cannot be read is unknown spend, never zero, placed at the latest minute it may belong to.
      const lastMinuteMs = hourStartMs + HOUR_MS - MINUTE_MS;
      const minutes = snapshot.data()?.minutes;
      if (!minutes || typeof minutes !== "object" || Array.isArray(minutes)) { add(lastMinuteMs, null); return; }
      for (const [minute, raw] of Object.entries(minutes as Record<string, unknown>)) {
        const offset = /^[0-5][0-9]$/.test(minute) ? Number(minute) : null;
        const value = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
        const fields = value && Object.fromEntries(COUNTERS.map(field => [field, value[field] === undefined ? 0 : value[field]]));
        const readable = offset !== null && fields
          && Object.values(fields).every(entry => typeof entry === "number" && Number.isFinite(entry) && entry >= 0);
        add(offset === null ? lastMinuteMs : hourStartMs + offset * MINUTE_MS, readable ? fields as Record<Counter, number> : null);
      }
    });
    const started = since?.exists ? Number(since.data()?.started_at_ms) : NaN;
    countingSinceMs = Number.isFinite(started) ? started : null;
    if (countingSinceMs !== null && nowMs - countingSinceMs >= SPEND_CHANGE_OVER_MS) changeOverDone = true;
  }
  for (const entry of unwritten) {
    add(Math.floor(entry.startedAtMs / MINUTE_MS) * MINUTE_MS, counters(entry));
  }

  const result = {} as Record<SpendWindowKey, CountedSpendWindow>;
  for (const [key, window] of Object.entries(windows) as Array<[SpendWindowKey, ReturnType<typeof emptyWindow>]>) {
    const tokensKnown = window.tokens_unreported_runs === 0;
    result[key] = { runs: window.runs, cost_usd: Number((window.nano_usd / 1e9).toFixed(9)),
      prompt_tokens: tokensKnown ? window.prompt_tokens : null, completion_tokens: tokensKnown ? window.completion_tokens : null,
      cached_tokens: tokensKnown ? window.cached_tokens : null, unknown_runs: window.unknown_runs };
  }
  return { windows: result, counting_since_ms: countingSinceMs, complete: changeOverDone };
}

/** Tests only: forget this instance's state. */
export function resetSpendWindowsStateForTests() {
  unwritten.length = 0;
  countingSinceWritten = false;
  changeOverDone = false;
}
