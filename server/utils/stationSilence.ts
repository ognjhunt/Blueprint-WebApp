/**
 * The watcher outside the building. Station cannot say that it has lost its power, its network or its plug, so each
 * report made during a shift says when the shift ends, and the website keeps the time by which the next report must have
 * come (`fleetWatch.ts`). The worker reads the stations past that time, marks each quiet once and emails the people who
 * opted in. A station outside its shift, disconnected, or that never said when its shift ends has no such time.
 *
 * A station that is fine looks the same when it is the website that takes no reports. So each pass first asks the website
 * at its public address, the way in that the stations use, and after a gap in the answers every station gets a few minutes
 * to report before any is marked.
 */
import { logger } from "../logger";
import { appOrigin } from "./appOrigin";
import { createAutomationLeaderLease, type AutomationLeaderLease } from "./automationLeaderLease";
import { dueDocs, STATION_SILENT_DUE_FIELD } from "./dueSweep";
import { STATIONS } from "./fleetNotices";
import { markQuiet } from "./fleetWatch";
import { recordWorkerLoopPass, WORKER_HEARTBEAT_DOC } from "./workerHeartbeat";

/** How long one pass may go on reading. The next pass is a minute after it. */
const PASS_MS = 40_000;
/** No good answer for longer than this counts as a gap: the website was out, or nobody asked it. */
const GAP_MS = 3 * 60_000;
/** After a gap, how long the stations have to report. Each tries about once a minute. */
const CATCH_UP_MS = 5 * 60_000;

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

/** Whether the website answers at its public address and can read its records. Any answer about the worker's heartbeat but
 * "unavailable" says both. */
export async function siteTakesReports(): Promise<boolean> {
  try {
    const answer = await fetch(appOrigin() + "/health/worker",
      { headers: { "user-agent": WORKER_HEARTBEAT_DOC }, signal: AbortSignal.timeout(15_000) });
    return ["fresh", "stale", "missing"].includes((await answer.json() as { status?: string } | null)?.status ?? "");
  } catch { return false; }
}

/** The passes of one worker. Each returns false when the website did not answer: then nobody can say who is silent. */
export function stationSilencePasses(takesReports: () => Promise<boolean> = siteTakesReports): () => Promise<boolean> {
  let since = 0, last = -Infinity;
  return async () => {
    if (!await takesReports()) {
      logger.warn({ event: "station_silence_site_unreachable" }, "The website does not take station reports, so no station is marked quiet");
      return false;
    }
    const now = Date.now();
    if (now - last > GAP_MS) since = now;
    last = now;
    if (now - since >= CATCH_UP_MS) await sweepSilentStations();
    return true;
  };
}

export function startStationSilenceWorker(options: { intervalMs?: number; lease?: AutomationLeaderLease;
  takesReports?: () => Promise<boolean> } = {}): () => void {
  // A pull request preview shares the production store and must never email anybody about a station.
  if (process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true") return () => undefined;
  const lease = options.lease ?? createAutomationLeaderLease({ leaseName: "station-silence-leader" });
  lease.start();
  const pass = stationSilencePasses(options.takesReports);
  let stopped = false, running = false, timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    if (stopped) return;
    if (!running && lease.isLeader()) {
      running = true;
      // While the website does not answer no pass counts as finished, so the ops monitor says so (`workerHeartbeat.ts`).
      try { if (await pass()) await recordWorkerLoopPass("station-silence"); }
      catch (error) { logger.error({ err: error }, "Station silence sweep failed; it will retry"); }
      finally { running = false; }
    }
    if (!stopped) { timer = setTimeout(run, options.intervalMs ?? 60_000); timer.unref?.(); }
  };
  timer = setTimeout(run, 25_000); timer.unref?.();
  return () => { stopped = true; if (timer) clearTimeout(timer); void lease.stop(); };
}
