import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteCaptureRecovery } from "@/lib/siteCaptureDraft";

// A small in-memory IndexedDB, just enough for siteCaptureDurability.ts: one store, get/put/getAllKeys, strict
// durability, script aborts, close, and a connection that throws InvalidStateError once it is closed.
type Handler = (() => void) | null;
class FakeTransaction {
  oncomplete: Handler = null; onabort: Handler = null; onerror: Handler = null;
  error: DOMException | null = null;
  private pending = 0; private finished = false; private readonly staged = new Map<string, unknown>();
  constructor(private readonly rows: Map<string, unknown>, readonly mode: IDBTransactionMode, readonly durability: IDBTransactionDurability) {
    setTimeout(() => this.settle());
  }
  objectStore() {
    const request = <T>(read: () => T) => {
      const req = { result: undefined as T | undefined, transaction: this as FakeTransaction, onsuccess: null as Handler, onerror: null as Handler };
      this.pending++;
      setTimeout(() => {
        if (this.finished) return;
        req.result = read(); req.onsuccess?.(); this.pending--; this.settle();
      });
      return req;
    };
    return {
      get: (key: string) => request(() => this.staged.has(key) ? this.staged.get(key) : this.rows.get(key)),
      put: (value: unknown, key: string) => request(() => { this.staged.set(key, structuredClone(value)); return key; }),
      getAllKeys: () => request(() => [...new Set([...this.rows.keys(), ...this.staged.keys()])]),
    };
  }
  abort() { if (this.finished) return; this.finished = true; setTimeout(() => this.onabort?.()); }
  private settle() {
    if (this.finished || this.pending) return;
    this.finished = true;
    for (const [key, value] of this.staged) this.rows.set(key, value);
    this.oncomplete?.();
  }
}
class FakeDatabase {
  onversionchange: Handler = null; onclose: Handler = null; closed = false;
  readonly close = vi.fn(() => { this.closed = true; });
  constructor(private readonly rows: Map<string, unknown>, private readonly strict: () => boolean) {}
  createObjectStore() { return {}; }
  transaction(_store: string, mode: IDBTransactionMode, options?: { durability?: IDBTransactionDurability }) {
    if (this.closed) throw new DOMException("The database connection is closing.", "InvalidStateError");
    return new FakeTransaction(this.rows, mode, this.strict() ? options?.durability ?? "default" : "default");
  }
}
function fakeIndexedDB() {
  const rows = new Map<string, unknown>(), connections: FakeDatabase[] = [];
  let created = false, strict = true, failNextOpen = false, nextOpenDelay = 0;
  const open = vi.fn((_name: string, _version: number) => {
    const request = { result: undefined as FakeDatabase | undefined, error: null as DOMException | null,
      onsuccess: null as Handler, onerror: null as Handler, onblocked: null as Handler, onupgradeneeded: null as Handler };
    const fails = failNextOpen, delay = nextOpenDelay;
    failNextOpen = false; nextOpenDelay = 0;
    setTimeout(() => {
      if (fails) { request.error = new DOMException("Open failed", "UnknownError"); request.onerror?.(); return; }
      const db = new FakeDatabase(rows, () => strict);
      connections.push(db); request.result = db;
      if (!created) { created = true; request.onupgradeneeded?.(); }
      request.onsuccess?.();
    }, delay);
    return request;
  });
  return { indexedDB: { open }, open, rows, connections,
    withoutStrictDurability() { strict = false; }, failNextOpen() { failNextOpen = true; }, delayNextOpen(ms: number) { nextOpenDelay = ms; } };
}

const key = "bp-site-capture:v1:anonymous:default";
const recovery = (task: string): SiteCaptureRecovery => ({ version: 1, savedAt: 1, requestId: "capture-1", retryToken: "retry-1",
  draft: { task, location: "", email: "", method: "phone", region: "", regionManuallySet: false }, pending: null });

let fake: ReturnType<typeof fakeIndexedDB>;
let durability: typeof import("@/lib/siteCaptureDurability");
beforeEach(async () => {
  // A fresh module per test: the connection it keeps belongs to the page, so each test starts as a new page.
  vi.resetModules();
  fake = fakeIndexedDB();
  vi.stubGlobal("indexedDB", fake.indexedDB);
  durability = await import("@/lib/siteCaptureDurability");
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("siteCaptureDurability keeps one connection per page", () => {
  it("opens the database once for two writes and a read, and keeps it open", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    await durability.writeDurableSiteCaptureRecovery(key, recovery("ab"));
    expect(await durability.readDurableSiteCaptureRecovery(key)).toMatchObject({ retired: false, value: { draft: { task: "ab" } } });
    expect(fake.open).toHaveBeenCalledTimes(1);
    expect(fake.connections[0].close).not.toHaveBeenCalled();
  });

  it("opens once for a write and a read that start together", async () => {
    await Promise.all([durability.writeDurableSiteCaptureRecovery(key, recovery("a")), durability.durableSiteCaptureRecoveryKeys()]);
    expect(fake.open).toHaveBeenCalledTimes(1);
  });

  it("closes the connection on versionchange, so another tab is not blocked, and the next write opens afresh", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    const [first] = fake.connections;
    first.onversionchange?.();
    expect(first.close).toHaveBeenCalledTimes(1);
    await durability.writeDurableSiteCaptureRecovery(key, recovery("ab"));
    expect(fake.open).toHaveBeenCalledTimes(2);
    expect(fake.connections[1].close).not.toHaveBeenCalled();
    expect(await durability.readDurableSiteCaptureRecovery(key)).toMatchObject({ value: { draft: { task: "ab" } } });
    expect(fake.open).toHaveBeenCalledTimes(2);
  });

  it("opens afresh after the browser closes the connection", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    fake.connections[0].closed = true; fake.connections[0].onclose?.();
    await durability.writeDurableSiteCaptureRecovery(key, recovery("ab"));
    expect(fake.open).toHaveBeenCalledTimes(2);
  });

  it("reopens a connection that was closed under it once, then writes", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    fake.connections[0].closed = true; // closed with no event seen yet: transaction() throws InvalidStateError
    await durability.writeDurableSiteCaptureRecovery(key, recovery("ab"));
    expect(fake.open).toHaveBeenCalledTimes(2);
    expect(fake.connections[0].close).toHaveBeenCalled();
    expect(await durability.readDurableSiteCaptureRecovery(key)).toMatchObject({ value: { draft: { task: "ab" } } });
  });

  it("retries a closed connection only once", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    fake.connections[0].closed = true;
    const transaction = FakeDatabase.prototype.transaction;
    const closing = vi.spyOn(FakeDatabase.prototype, "transaction").mockImplementation(function (this: FakeDatabase, ...args) {
      this.closed = true; return transaction.apply(this, args);
    });
    await expect(durability.writeDurableSiteCaptureRecovery(key, recovery("ab"))).rejects.toMatchObject({ name: "InvalidStateError" });
    expect(fake.open).toHaveBeenCalledTimes(2);
    closing.mockRestore();
    await durability.writeDurableSiteCaptureRecovery(key, recovery("abc"));
    expect(fake.open).toHaveBeenCalledTimes(3);
  });

  it("does not retry any other error from starting a transaction, and the next write opens afresh", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    const failing = vi.spyOn(FakeDatabase.prototype, "transaction").mockImplementationOnce(() => { throw new Error("isolated commit failure"); });
    await expect(durability.writeDurableSiteCaptureRecovery(key, recovery("ab"))).rejects.toThrow("isolated commit failure");
    expect(fake.open).toHaveBeenCalledTimes(1);
    expect(fake.connections[0].close).toHaveBeenCalled();
    failing.mockRestore();
    await durability.writeDurableSiteCaptureRecovery(key, recovery("abc"));
    expect(fake.open).toHaveBeenCalledTimes(2);
  });

  it("does not keep a failed open, so the next write tries again", async () => {
    fake.failNextOpen();
    await expect(durability.writeDurableSiteCaptureRecovery(key, recovery("a"))).rejects.toMatchObject({ name: "UnknownError" });
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    expect(fake.open).toHaveBeenCalledTimes(2);
  });

  it("does not keep an open that timed out, closes it when it arrives late, and the next write opens afresh", async () => {
    vi.useFakeTimers();
    try {
      fake.delayNextOpen(6000);
      const first = expect(durability.writeDurableSiteCaptureRecovery(key, recovery("a"))).rejects.toThrow("Durable browser storage did not open");
      await vi.advanceTimersByTimeAsync(5000);
      await first;
      await vi.advanceTimersByTimeAsync(1000);
      expect(fake.connections[0].close).toHaveBeenCalledTimes(1);
      const second = durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
      await vi.advanceTimersByTimeAsync(10);
      await second;
      expect(fake.open).toHaveBeenCalledTimes(2);
      expect(fake.connections[1].close).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it("still refuses a write without strict durability, on the kept connection", async () => {
    fake.withoutStrictDurability();
    await expect(durability.writeDurableSiteCaptureRecovery(key, recovery("a"))).rejects.toThrow("Strict browser durability is unavailable");
    await expect(durability.writeDurableSiteCaptureRecovery(key, recovery("a"))).rejects.toThrow("Strict browser durability is unavailable");
    expect(fake.rows.size).toBe(0);
    expect(fake.open).toHaveBeenCalledTimes(1);
  });

  it("still refuses a delayed write from another generation", async () => {
    await durability.writeDurableSiteCaptureRecovery(key, recovery("a"));
    await expect(durability.writeDurableSiteCaptureRecovery(key, { ...recovery("stale"), requestId: "capture-2" }))
      .rejects.toThrow("Durable recovery transaction was aborted");
    await durability.retireDurableSiteCaptureRecovery(key);
    await expect(durability.writeDurableSiteCaptureRecovery(key, recovery("after logout"))).rejects.toThrow("Durable recovery transaction was aborted");
    expect(await durability.readDurableSiteCaptureRecovery(key)).toEqual({ value: null, retired: true });
    expect(fake.open).toHaveBeenCalledTimes(1);
  });
});
