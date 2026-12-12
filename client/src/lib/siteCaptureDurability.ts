/** Device-local crash recovery. No provider, server, or bearer URL is stored here. */
import type { SiteCaptureRecovery } from "./siteCaptureDraft";
import { cleanJobDetails } from "./jobDetails";
import { parseRobotPreference } from "./robotPreference";
import { isIsoDate } from "./jobDates";
export type DurableSiteCaptureRow = { value: SiteCaptureRecovery | null; retired: boolean };
const DATABASE = "blueprint-site-capture-recovery-v1";
const STORE = "recovery";
async function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") throw new Error("Durable browser storage is unavailable");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let settled = false;
    const timeout = setTimeout(() => { settled = true; reject(new Error("Durable browser storage did not open")); }, 5000);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => { clearTimeout(timeout); settled = true; reject(request.error); };
    request.onblocked = () => { clearTimeout(timeout); settled = true; reject(new Error("Durable browser storage is blocked")); };
    request.onsuccess = () => { clearTimeout(timeout); if (settled) request.result.close(); else resolve(request.result); };
  });
}
// The post form saves its draft on every keystroke, so the page opens the database once and keeps the connection
// for later saves instead of opening and closing it per letter. It is let go (closed, and the next save opens
// afresh) when another tab upgrades or deletes the database (versionchange, so that tab is never blocked), when
// the browser closes it, when opening fails or times out, and when starting a transaction on it throws.
let connection: Promise<IDBDatabase> | null = null;
function letGo(opened: Promise<IDBDatabase>, db?: IDBDatabase) {
  db?.close();
  if (connection === opened) connection = null;
}
function connect(): Promise<IDBDatabase> {
  if (connection) return connection;
  const opened: Promise<IDBDatabase> = openDatabase().then(db => {
    db.onversionchange = () => letGo(opened, db);
    db.onclose = () => letGo(opened, db);
    return db;
  }, error => { letGo(opened); throw error; });
  return connection = opened;
}
async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore, setResult: (value: T) => void) => void): Promise<T> {
  for (let retried = false; ; retried = true) {
    const opened = connect(), db = await opened;
    let tx: IDBTransaction;
    try { tx = db.transaction(STORE, mode, mode === "readwrite" ? { durability: "strict" } : undefined); }
    catch (error) {
      letGo(opened, db);
      // A connection closed under us (InvalidStateError) is reopened once; any other error fails as before.
      if (retried || (error as { name?: unknown } | null)?.name !== "InvalidStateError") throw error;
      continue;
    }
    return new Promise<T>((resolve, reject) => {
      if (mode === "readwrite" && tx.durability !== "strict") { tx.abort(); reject(new Error("Strict browser durability is unavailable")); return; }
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || new Error("Durable recovery transaction was aborted"));
      tx.onerror = () => reject(tx.error || new Error("Durable recovery transaction failed"));
      try { action(tx.objectStore(STORE), value => { result = value; }); }
      catch (error) { tx.abort(); reject(error); }
    });
  }
}
export async function readDurableSiteCaptureRecovery(key: string): Promise<DurableSiteCaptureRow | null> {
  return transaction("readonly", (store, done) => { const request = store.get(key); request.onsuccess = () => done(request.result ?? null); });
}
export async function writeDurableSiteCaptureRecovery(key: string, value: SiteCaptureRecovery, replaceIdentity = false): Promise<void> {
  await transaction<void>("readwrite", (store, done) => {
    const request = store.get(key);
    request.onsuccess = () => {
      const current = request.result as DurableSiteCaptureRow | undefined;
      // Ordinary delayed writes cannot reopen a logout tombstone or replace another generation.
      if (!replaceIdentity && current && (current.retired || current.value?.requestId !== value.requestId
        || current.value?.retryToken !== value.retryToken)) { request.transaction!.abort(); return; }
      const { task, location, email, company, method, region, regionManuallySet, regionFromPlace, placeParts, privateHandling, jobFrequency, purchaseReadiness, successDefinition, startDate, endDate, robotKinds, details, example, kind, kindByHand } = value.draft;
      const keepsPlace = Boolean(regionFromPlace && region && !regionManuallySet);
      const robots = parseRobotPreference(robotKinds);
      const canonical = { version: value.version, savedAt: value.savedAt, requestId: value.requestId, retryToken: value.retryToken,
        draft: { task, location, email, ...(company !== undefined ? { company } : {}), method, region, regionManuallySet,
          ...(keepsPlace ? { regionFromPlace } : {}), ...(keepsPlace && placeParts ? { placeParts } : {}), ...(privateHandling === true ? { privateHandling } : {}),
          ...(jobFrequency ? { jobFrequency } : {}), ...(purchaseReadiness ? { purchaseReadiness } : {}), ...(successDefinition ? { successDefinition } : {}),
          ...(isIsoDate(startDate) ? { startDate } : {}), ...(isIsoDate(endDate) ? { endDate } : {}),
          ...(robots?.length ? { robotKinds: robots } : {}), ...(cleanJobDetails(details) ? { details: cleanJobDetails(details)! } : {}),
          ...(example ? { example } : {}), ...(kind ? { kind } : {}), ...(kindByHand ? { kindByHand } : {}) },
        pending: value.pending ? { body: value.pending.body, endpoint: value.pending.endpoint, acknowledged: value.pending.acknowledged } : null };
      store.put({ value: canonical, retired: false } satisfies DurableSiteCaptureRow, key); done(undefined);
    };
  });
}
export async function retireDurableSiteCaptureRecovery(key: string): Promise<void> {
  await transaction<void>("readwrite", (store, done) => { store.put({ value: null, retired: true } satisfies DurableSiteCaptureRow, key); done(undefined); });
}
export async function durableSiteCaptureRecoveryKeys(): Promise<string[]> {
  return transaction("readonly", (store, done) => { const request = store.getAllKeys(); request.onsuccess = () => done(request.result.filter((key): key is string => typeof key === "string")); });
}
