// @vitest-environment node
/**
 * A deploy stops the old process cleanly (audit R2, 2026-12-02): on SIGTERM it takes no new connection and starts no
 * new pass, lets the requests and work under way finish within the grace, hands back its leases, then exits.
 */
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const releaseAutomationLeases = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../utils/automationLeaderLease", () => ({ releaseAutomationLeases }));

const { exitOnShutdownSignal, shutdownGraceMs, shutdownProcess, trackBackgroundWork } = await import("../utils/gracefulShutdown");

const servers: Server[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  releaseAutomationLeases.mockClear();
  for (const server of servers.splice(0)) { server.closeAllConnections(); server.close(); }
});

/** A server whose one route answers after `answerAfterMs` (never, when null). */
async function serving(answerAfterMs: number | null) {
  const server = createServer((_req, res) => {
    if (answerAfterMs !== null) setTimeout(() => res.end("done"), answerAfterMs);
  });
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return { server, port: (server.address() as AddressInfo).port };
}

function get(port: number, agent?: import("node:http").Agent) {
  return new Promise<{ status?: number; body: string } | { error: string }>(resolve => {
    const req = request({ host: "127.0.0.1", port, path: "/", agent }, res => {
      let body = "";
      res.on("data", chunk => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, body }));
      res.on("error", error => resolve({ error: (error as NodeJS.ErrnoException).code ?? error.message }));
    });
    req.on("error", error => resolve({ error: (error as NodeJS.ErrnoException).code ?? error.message }));
    req.end();
  });
}

describe("shutdownProcess", () => {
  // A deploy during a long upload must not hold the leases: the new instance sends email and runs the monitor from them.
  it("refuses new connections, hands back the leases once the loops are done, and lets a request under way finish", async () => {
    const { server, port } = await serving(400);
    const inFlight = get(port);
    await new Promise(resolve => setTimeout(resolve, 50));
    let loopDone = false;
    const stopPump = vi.fn(() => new Promise<void>(resolve => setTimeout(() => { loopDone = true; resolve(); }, 100)));
    const stopMonitor = vi.fn();
    const shutdown = shutdownProcess({ processName: "web", server, stops: [stopPump, stopMonitor], graceMs: 5_000 });
    // Both loops stop at once, before anything is waited for.
    expect(stopPump).toHaveBeenCalledOnce();
    expect(stopMonitor).toHaveBeenCalledOnce();
    expect(await get(port)).toEqual({ error: "ECONNREFUSED" });
    expect(releaseAutomationLeases).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(releaseAutomationLeases).toHaveBeenCalledOnce());
    expect(loopDone).toBe(true);
    let answered = false;
    void inFlight.then(() => { answered = true; });
    await Promise.resolve();
    expect(answered).toBe(false);
    expect(await inFlight).toEqual({ status: 200, body: "done" });
    await expect(shutdown).resolves.toEqual({ requests: "drained", loops: "finished", background: "finished" });
    expect(loopDone).toBe(true);
    expect(releaseAutomationLeases).toHaveBeenCalledOnce();
  });

  // The site's email waits on the web process's lease. With a long grace, one slow review must not keep it for minutes.
  it("hands the web process's leases back after 25 seconds at most, however long its loops may still finish", async () => {
    vi.useFakeTimers();
    try {
      const server = createServer();
      let finish!: () => void;
      const shutdown = shutdownProcess({ processName: "web", server, stops: [() => new Promise<void>(resolve => { finish = resolve; })],
        graceMs: 295_000 });
      await vi.advanceTimersByTimeAsync(24_000);
      expect(releaseAutomationLeases).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(releaseAutomationLeases).toHaveBeenCalledOnce();
      // The loop itself still has the whole grace.
      await vi.advanceTimersByTimeAsync(60_000);
      finish();
      await expect(shutdown).resolves.toMatchObject({ loops: "finished" });
      expect(releaseAutomationLeases).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  // The worker's loops each hand back their own lease when their pass is done: one is never given away mid-pass early.
  it("keeps the worker's leases until its loops are done", async () => {
    vi.useFakeTimers();
    try {
      let finish!: () => void;
      const shutdown = shutdownProcess({ processName: "worker", stops: [() => new Promise<void>(resolve => { finish = resolve; })],
        graceMs: 295_000 });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(releaseAutomationLeases).not.toHaveBeenCalled();
      finish();
      await expect(shutdown).resolves.toMatchObject({ loops: "finished" });
      expect(releaseAutomationLeases).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it("does not wait on a kept-alive connection that is between requests", async () => {
    const { server, port } = await serving(0);
    const { Agent } = await import("node:http");
    const agent = new Agent({ keepAlive: true });
    expect(await get(port, agent)).toEqual({ status: 200, body: "done" });
    const started = Date.now();
    await expect(shutdownProcess({ processName: "web", server, stops: [], graceMs: 5_000 }))
      .resolves.toMatchObject({ requests: "drained" });
    expect(Date.now() - started).toBeLessThan(2_000);
    agent.destroy();
  });

  it("cuts what outlasts the grace, and still hands back the leases", async () => {
    const { server, port } = await serving(null);
    const stuck = get(port);
    await new Promise(resolve => setTimeout(resolve, 50));
    const started = Date.now();
    const summary = await shutdownProcess({ processName: "web", server, stops: [() => new Promise(() => undefined)], graceMs: 1_000 });
    expect(summary).toEqual({ requests: "cut", loops: "cut", background: "finished" });
    expect(Date.now() - started).toBeLessThan(2_500);
    expect(await stuck).toMatchObject({ error: expect.any(String) });
    expect(releaseAutomationLeases).toHaveBeenCalledOnce();
  });

  it("waits for the work a request left running, within the grace", async () => {
    let finished = false;
    void trackBackgroundWork(new Promise<void>(resolve => setTimeout(() => { finished = true; resolve(); }, 100)));
    void trackBackgroundWork(Promise.reject(new Error("an email that failed is still done")));
    await expect(shutdownProcess({ processName: "worker", stops: [], graceMs: 2_000 }))
      .resolves.toEqual({ requests: "none", loops: "finished", background: "finished" });
    expect(finished).toBe(true);
    void trackBackgroundWork(new Promise(() => undefined));
    await expect(shutdownProcess({ processName: "worker", stops: [], graceMs: 1_000 }))
      .resolves.toMatchObject({ background: "cut" });
  });

  it("gives 25 seconds in production, 3 elsewhere, or what BLUEPRINT_SHUTDOWN_GRACE_MS says", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(shutdownGraceMs()).toBe(25_000);
    vi.stubEnv("NODE_ENV", "development");
    expect(shutdownGraceMs()).toBe(3_000);
    vi.stubEnv("BLUEPRINT_SHUTDOWN_GRACE_MS", "60000");
    expect(shutdownGraceMs()).toBe(60_000);
    vi.stubEnv("BLUEPRINT_SHUTDOWN_GRACE_MS", "nonsense");
    expect(shutdownGraceMs()).toBe(3_000);
  });
});

describe("exitOnShutdownSignal", () => {
  function installed(shutdown: () => Promise<unknown>) {
    const before = { SIGTERM: process.listeners("SIGTERM"), SIGINT: process.listeners("SIGINT") };
    const exit = vi.fn();
    exitOnShutdownSignal("web", shutdown, { exit, graceMs: 1_000 });
    const added = (["SIGTERM", "SIGINT"] as const).map(signal =>
      [signal, process.listeners(signal).find(listener => !before[signal].includes(listener))!] as const);
    const fire = (signal: "SIGTERM" | "SIGINT") => (added.find(([name]) => name === signal)![1] as () => void)();
    const remove = () => { for (const [signal, listener] of added) process.off(signal, listener); };
    return { exit, fire, remove };
  }

  it("shuts down once on SIGTERM and exits 0; a repeated SIGTERM changes nothing", async () => {
    let finish!: () => void;
    const shutdown = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const { exit, fire, remove } = installed(shutdown);
    try {
      fire("SIGTERM");
      fire("SIGTERM");
      expect(shutdown).toHaveBeenCalledOnce();
      expect(exit).not.toHaveBeenCalled();
      finish();
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
      expect(exit).toHaveBeenCalledOnce();
    } finally { remove(); }
  });

  it("exits at once on a second Ctrl-C, and exits 1 when the shutdown throws", async () => {
    const hanging = installed(() => new Promise(() => undefined));
    try {
      hanging.fire("SIGINT");
      hanging.fire("SIGINT");
      expect(hanging.exit).toHaveBeenCalledWith(1);
    } finally { hanging.remove(); }
    const failing = installed(async () => { throw new Error("could not stop"); });
    try {
      failing.fire("SIGTERM");
      await vi.waitFor(() => expect(failing.exit).toHaveBeenCalledWith(1));
    } finally { failing.remove(); }
  });

  it("exits on its own when the shutdown overruns the grace", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { exit, fire, remove } = installed(() => new Promise(() => undefined));
    try {
      fire("SIGTERM");
      await vi.advanceTimersByTimeAsync(4_999);
      expect(exit).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(exit).toHaveBeenCalledWith(1);
    } finally { remove(); vi.useRealTimers(); }
  });
});
