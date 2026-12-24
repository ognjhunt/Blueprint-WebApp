/**
 * Stopping a process when Render replaces it (audit R2, 2026-12-02).
 *
 * On a deploy Render moves traffic to the new instance, sends the old one SIGTERM 60 seconds later, and kills it 30
 * seconds after that (https://render.com/docs/deploys, read 2026-12-02; `maxShutdownDelaySeconds` in render.yaml
 * lengthens the second wait, up to 300). The web process had no handler, so Node quit at once: a request still running
 * was cut, a model call's hold stayed unsettled, and the ops lease stayed held for its full minute, so the new
 * instance's outbox pump and monitor waited for it. Now a signal stops new connections and new background passes at
 * once, hands back the leases this process holds as soon as its loops are done, lets what is running finish for up to
 * 25 seconds, and exits.
 *
 * The web service starts through `npm run start`; its script `exec`s node so that npm's forwarded SIGTERM reaches it
 * (with a plain `sh -c`, dash leaves node running and the signal never arrives).
 */
import type { Server } from "node:http";

import { logger } from "../logger";
import { releaseAutomationLeases } from "./automationLeaderLease";

/** Inside Render's 30 seconds, with room to hand back the leases and log. */
export const PRODUCTION_SHUTDOWN_GRACE_MS = 25_000;

/**
 * How long in-flight work may run after a signal: 25 seconds in production, 3 elsewhere (a development restart should
 * not wait on an open live-reload socket). BLUEPRINT_SHUTDOWN_GRACE_MS overrides it, for a service whose Render
 * shutdown delay was lengthened.
 */
export function shutdownGraceMs(): number {
  const value = Number(process.env.BLUEPRINT_SHUTDOWN_GRACE_MS);
  if (Number.isFinite(value) && value >= 1_000) return Math.min(value, 295_000);
  return process.env.NODE_ENV === "production" ? PRODUCTION_SHUTDOWN_GRACE_MS : 3_000;
}

let stoppingNow = false;
/** True once this process has begun to stop: a loop starts no new long or paid piece of work. */
export const processIsStopping = () => stoppingNow;

const backgroundWork = new Set<Promise<void>>();

/** Work a request started and did not wait for (an email, a record): a shutdown lets it finish within the grace. */
export function trackBackgroundWork<T>(work: Promise<T>): Promise<T> {
  const settled = work.then(() => undefined, () => undefined);
  backgroundWork.add(settled);
  void settled.finally(() => backgroundWork.delete(settled));
  return work;
}

function untilDeadline(work: Promise<unknown>, deadlineMs: number): Promise<"finished" | "cut"> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    work.then(() => "finished" as const),
    new Promise<"cut">(resolve => { timer = setTimeout(() => resolve("cut"), Math.max(0, deadlineMs - Date.now())); }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Stops the server taking connections and waits for the requests it is serving, until `deadlineMs`; then closes every
 * connection left. Says whether every request finished.
 */
export function closeHttpServer(server: Server, deadlineMs: number): Promise<"drained" | "cut"> {
  return new Promise(resolve => {
    let done = false;
    const finish = (result: "drained" | "cut") => {
      if (done) return;
      done = true;
      clearInterval(sweep);
      clearTimeout(cut);
      resolve(result);
    };
    // A kept-alive connection holds the close open between requests: each is closed as soon as it is idle.
    const sweep = setInterval(() => server.closeIdleConnections(), 250);
    const cut = setTimeout(() => {
      server.closeAllConnections();
      finish("cut");
    }, Math.max(0, deadlineMs - Date.now()));
    server.close(() => finish("drained"));
    server.closeIdleConnections();
  });
}

export type ShutdownSummary = {
  requests: "drained" | "cut" | "none";
  /** The work the stopped loops had started (a row being sent, a review being read). */
  loops: "finished" | "cut";
  /** The work requests left running (`trackBackgroundWork`). */
  background: "finished" | "cut";
};

/**
 * Stops one process: every timer and loop at once (`stops`; a stop may return a promise that settles when the work it
 * had started is done) and the server's connections. Hands back every lease this process holds once the loops are done
 * (the web process within 25 seconds), and waits for the requests and their own background work until the grace runs out.
 */
export async function shutdownProcess(options: {
  processName: "web" | "worker";
  server?: Server;
  stops: ReadonlyArray<() => unknown>;
  graceMs?: number;
}): Promise<ShutdownSummary> {
  const startedMs = Date.now();
  const deadlineMs = startedMs + (options.graceMs ?? shutdownGraceMs());
  // Nothing new starts: every loop is stopped before anything is waited for.
  stoppingNow = true;
  const stopping = options.stops.map(stop => {
    try { return Promise.resolve(stop()); } catch (error) { return Promise.reject(error); }
  });
  // The leases go back as soon as the loops are done, not after the requests: a long upload may hold the server open for
  // minutes, and the new instance sends email and runs the monitor only once it holds them.
  const loopsDone = untilDeadline(Promise.allSettled(stopping), deadlineMs);
  // The web process's go back after 25 seconds even so: with a longer grace, one slow review would hold every email back.
  // Each email and review is claimed on its own record, so nothing is done twice. A worker loop returns its own lease.
  const leasesDue = options.server
    ? untilDeadline(loopsDone, Math.min(deadlineMs, startedMs + PRODUCTION_SHUTDOWN_GRACE_MS)) : loopsDone;
  const released = leasesDue.then(() => releaseAutomationLeases());
  const [requests, loops] = await Promise.all([
    options.server ? closeHttpServer(options.server, deadlineMs) : Promise.resolve("none" as const),
    loopsDone,
  ]);
  let background: "finished" | "cut" = "finished";
  while (backgroundWork.size > 0 && background === "finished") {
    background = await untilDeadline(Promise.allSettled([...backgroundWork]), deadlineMs);
  }
  await released;
  const summary: ShutdownSummary = { requests, loops, background };
  logger.info({ event: "shutdown_complete", processName: options.processName, ...summary, elapsedMs: Date.now() - startedMs },
    `Fullshift ${options.processName} stopped`);
  return summary;
}

/**
 * Runs `shutdown` once on SIGTERM or SIGINT, then exits 0 (1 if it threw). A repeated SIGTERM is ignored (npm forwards
 * Render's, and a group signal may come too); a second SIGINT, a person pressing Ctrl-C again, exits at once. If
 * `shutdown` overruns the grace by four seconds the process exits anyway, before Render's kill.
 */
export function exitOnShutdownSignal(processName: "web" | "worker", shutdown: (signal: NodeJS.Signals) => Promise<unknown>,
  options: { exit?: (code: number) => void; graceMs?: number } = {}): void {
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let started = false;
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      if (started) {
        if (signal === "SIGINT") exit(1);
        return;
      }
      started = true;
      logger.info({ event: "shutdown_started", processName, signal }, `Fullshift ${processName} received ${signal}, stopping`);
      const backstop = setTimeout(() => {
        logger.error({ event: "shutdown_overran", processName }, `Fullshift ${processName} did not stop in time; exiting`);
        exit(1);
      }, (options.graceMs ?? shutdownGraceMs()) + 4_000);
      backstop.unref();
      void shutdown(signal).then(
        () => exit(0),
        (error) => {
          logger.error({ event: "shutdown_failed", processName, err: error }, `Fullshift ${processName} shutdown failed`);
          exit(1);
        },
      ).finally(() => clearTimeout(backstop));
    });
  }
}
