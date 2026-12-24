/**
 * The watcher outside the building. Station cannot say that it has lost its power, its network or its plug, so each
 * report made during a shift says when the shift ends, and the website keeps the time by which the next report must have
 * come (`fleetWatch.ts`). The worker reads the stations past that time, marks each quiet once and emails the people who
 * opted in. A station outside its shift, disconnected, or that never said when its shift ends has no such time.
 */
import { logger } from "../logger";
import { createAutomationLeaderLease, type AutomationLeaderLease } from "./automationLeaderLease";
import { dueDocs, STATION_SILENT_DUE_FIELD } from "./dueSweep";
import { STATIONS } from "./fleetNotices";
import { markQuiet } from "./fleetWatch";
import { recordWorkerLoopPass } from "./workerHeartbeat";

/** How long one pass may go on reading. The next pass is a minute after it. */
const PASS_MS = 40_000;

/** Returns how many stations were marked quiet. A single-field query, which Firestore's automatic index serves. When many
 * fall silent together the pass reads on until none is due, so that none is told after its shift. */
export async function sweepSilentStations(options: { limit?: number; now?: () => number; passMs?: number } = {}): Promise<number> {
  const clock = options.now ?? Date.now, now = clock(), limit = options.limit ?? 50;
  let quiet = 0;
  for (;;) {
    const rows = await dueDocs(STATIONS, STATION_SILENT_DUE_FIELD, now, limit);
    const marked = await Promise.all(rows.map(row => markQuiet(row.id, now).catch(error => {
      logger.warn({ err: error }, "A silent station could not be marked; the next pass reads it again");
    })));
    quiet += marked.filter(Boolean).length;
    if (rows.length < limit || marked.every(done => done === undefined)) return quiet;
    if (clock() - now >= (options.passMs ?? PASS_MS)) {
      logger.warn({ event: "station_silence_pass_full", quiet }, "More silent stations are due than one pass can mark; the next pass goes on");
      return quiet;
    }
  }
}

export function startStationSilenceWorker(options: { intervalMs?: number; lease?: AutomationLeaderLease } = {}): () => void {
  // A pull request preview shares the production store and must never email anybody about a station.
  if (process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true") return () => undefined;
  const lease = options.lease ?? createAutomationLeaderLease({ leaseName: "station-silence-leader" });
  lease.start();
  let stopped = false, running = false, timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    if (stopped) return;
    if (!running && lease.isLeader()) {
      running = true;
      try { await sweepSilentStations(); await recordWorkerLoopPass("station-silence"); }
      catch (error) { logger.error({ err: error }, "Station silence sweep failed; it will retry"); }
      finally { running = false; }
    }
    if (!stopped) { timer = setTimeout(run, options.intervalMs ?? 60_000); timer.unref?.(); }
  };
  timer = setTimeout(run, 25_000); timer.unref?.();
  return () => { stopped = true; if (timer) clearTimeout(timer); void lease.stop(); };
}
