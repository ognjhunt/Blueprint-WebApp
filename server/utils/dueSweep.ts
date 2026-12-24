/**
 * What a background sweep reads: the records due now, never every record ever (efficiency audit T1 to T3, 2026-12-02).
 *
 * Each record a sweep looks after carries the time its next look is due, as a number of milliseconds in one field of its
 * own. The record's writer sets it when something happens that the sweep acts on (a job posted, a listing written, a
 * clip received, an introduction made), and the sweep sets the next one after each look, or `null` once nothing more is
 * owed. A pass reads `where(field <= now).orderBy(field).limit(n)`: one inequality on one field, which Firestore's
 * automatic single-field index serves, so no index is deployed by hand. A record with nothing due costs nothing.
 *
 * Records written before the field existed have none. A lazy backfill gives them one: each pass reads a page (or a few)
 * of the sweep's old query, in document order, before its due read, and stamps the records that have no field yet
 * (`null` counts as stamped), so a legacy record due now is looked at in the same pass; it ends once a whole scan has run
 * that began a day after the first. The second scan catches anything an older process wrote while
 * the two were deployed side by side. Its progress is one document in `automationCursors`; deleting it runs the
 * backfill again.
 *
 * Only the time of a look is stored. What the sweep does when it looks is unchanged.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The job's thumbnail is owed a look (`jobThumbnail.ts`). */
export const JOB_THUMBNAIL_DUE_FIELD = "thumbnail_due_at_ms";
/** The job's site company research is owed a look (`siteCompanyResearch.ts`). */
export const SITE_COMPANY_RESEARCH_DUE_FIELD = "site_company_research_due_at_ms";
/** The site job's window, its clock and its ask are owed a look (`websiteJobWindowSweep.ts`). */
export const JOB_WINDOW_SWEEP_DUE_FIELD = "window_sweep_due_at_ms";
/** One of the job's introductions is owed its outcome question (`jobOutcomes.ts`). */
export const OUTCOME_QUESTIONS_DUE_FIELD = "outcome_questions_due_at_ms";
/** A station counts as silent if it has not reported by then (`stationSilence.ts`). */
export const STATION_SILENT_DUE_FIELD = "station_silent_due_at_ms";

/** An uploaded video is owed a look: was it sent to processing? (`scanUnpublishedWebsiteVideos`; on its upload session.) */
export const UNPUBLISHED_VIDEO_DUE_FIELD = "unpublished_check_due_at_ms";
/** When the upload was last started, so an attempt that stored nothing is looked at less often as it ages. */
export const UNPUBLISHED_VIDEO_SINCE_FIELD = "unpublished_check_since_ms";

/**
 * What a listing record's writer stamps beside it: the thumbnail and the site company research are both owed a look
 * from the moment a job is shared, whatever else is true of it then.
 */
export function listingSweepDueFields(atMs: number): Record<string, number> {
  const due = Number.isFinite(atMs) ? atMs : Date.now();
  return { [JOB_THUMBNAIL_DUE_FIELD]: due, [SITE_COMPANY_RESEARCH_DUE_FIELD]: due };
}

/**
 * A writer's stamp of an event due at `atMs`: the earlier of that and the time already stored; `atMs` on a record that
 * was owed nothing (null); now on a record that never had a time, so the sweep's next look reads all of it.
 */
export function earlierDue(stored: unknown, atMs: number, nowMs: number): number {
  const at = Number.isFinite(atMs) ? atMs : nowMs;
  if (typeof stored === "number" && Number.isFinite(stored)) return Math.min(stored, at);
  return stored === null ? at : nowMs;
}

/**
 * How soon a record that waits on something nobody tells the sweep about is looked at again, by how long it has waited:
 * every five minutes in its first eight days (the site's week, and its reminder a day in), hourly to 45 days, then daily.
 * A job that becomes ready is caught by the next look; an old one costs one look a day.
 */
export function recheckAfterMs(waitedMs: number): number {
  if (!Number.isFinite(waitedMs) || waitedMs < 8 * DAY_MS) return 5 * MINUTE_MS;
  return waitedMs < 45 * DAY_MS ? HOUR_MS : DAY_MS;
}

/** The records of `collection` whose `field` is due by `nowMs`, earliest first, at most `limit`. */
export async function dueDocs(collection: string, field: string, nowMs: number, limit: number) {
  if (!db) return [];
  return (await db.collection(collection).where(field, "<=", nowMs).orderBy(field).limit(limit).get()).docs;
}

/**
 * Write a record's next due time after a look: `next` gets the record as it is now, in the same transaction. When
 * another writer stamped the field since the look read it (`observed`), the earlier of the two stands, so a stamp is
 * never lost. A record that is gone is left gone; an unchanged time is not written again.
 */
export async function setNextDue(ref: FirebaseFirestore.DocumentReference, field: string, observed: unknown,
  next: (record: Record<string, any>, tx: FirebaseFirestore.Transaction) => number | null | Promise<number | null>): Promise<void> {
  if (!db) return;
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const record = snapshot.data();
    if (!snapshot.exists || !record) return;
    const current = record[field];
    let value = await next(record, tx);
    if (current !== observed && typeof current === "number") value = value === null ? current : Math.min(value, current);
    if (value === current) return;
    tx.update(ref, { [field]: value });
  });
}

/** The backfill's stamp: `value` on a record that has no due time yet, read again in a transaction so no newer time is lost. */
export async function stampDueIfMissing(ref: FirebaseFirestore.DocumentReference, field: string, value: number): Promise<void> {
  if (!db) return;
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (snapshot.exists && snapshot.data()?.[field] === undefined) tx.update(ref, { [field]: value });
  });
}

/** How long after the backfill's first page its last scan must begin. */
export const DUE_BACKFILL_SETTLE_MS = DAY_MS;
const CURSORS = "automationCursors";

/**
 * One pass of the lazy backfill named `name` over `query` (the sweep's old query): at most `pages` pages. `visit` stamps
 * one record that may have no due time yet; with `field` it is called only for a record that has none. A page that
 * fails is read again next pass. `cursorOf` names a record for `startAfter`: its id, or its full path in a
 * collection-group query. Returns true once the backfill is complete; after that a pass costs one read.
 */
export async function backfillDuePage(options: { name: string; query: FirebaseFirestore.Query; field?: string; pageSize: number;
  pages?: number; nowMs: number; visit: (doc: FirebaseFirestore.QueryDocumentSnapshot) => Promise<void>;
  cursorOf?: (doc: FirebaseFirestore.QueryDocumentSnapshot) => string }): Promise<boolean> {
  if (!db) return true;
  const ref = db.collection(CURSORS).doc(options.name);
  const marker = (await ref.get()).data() ?? {};
  if (typeof marker.complete_at_iso === "string") return true;
  const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
  let after = typeof marker.last_id === "string" ? marker.last_id : null;
  const firstStartedAtMs = number(marker.first_started_at_ms) ?? options.nowMs;
  const scanStartedAtMs = after ? number(marker.scan_started_at_ms) ?? options.nowMs : options.nowMs;
  const progress = { first_started_at_ms: firstStartedAtMs, scan_started_at_ms: scanStartedAtMs };
  for (let pageNumber = 0; pageNumber < Math.max(1, options.pages ?? 1); pageNumber += 1) {
    let page = options.query.orderBy("__name__").limit(options.pageSize);
    if (after) page = page.startAfter(after);
    const { docs } = await page.get();
    for (const doc of docs) {
      if (options.field && doc.data()?.[options.field] !== undefined) continue;
      try { await options.visit(doc); }
      catch (error) {
        logger.warn({ err: error, backfill: options.name, id: doc.id }, "Could not stamp a record's due time; the page is read again next pass");
        await ref.set({ ...progress, last_id: after });
        return false;
      }
    }
    if (docs.length < options.pageSize) {
      // The end of a scan: complete when it began a day after the first; else the next pass begins another.
      if (scanStartedAtMs - firstStartedAtMs >= DUE_BACKFILL_SETTLE_MS) {
        await ref.set({ ...progress, last_id: null, complete_at_iso: new Date(options.nowMs).toISOString() });
        logger.info({ backfill: options.name }, "Every record has its due time; the sweep now reads only what is due");
        return true;
      }
      await ref.set({ ...progress, last_id: null });
      return false;
    }
    after = (options.cursorOf ?? (doc => doc.id))(docs[docs.length - 1]);
  }
  await ref.set({ ...progress, last_id: after });
  return false;
}

/**
 * A row read by a date (`where(field <= now)`) drops the date once nothing more is owed for it, or it stays at the head
 * of every later read. A row finished without that (written before rows did it, or by an older process during a deploy)
 * is cleared by the pass that meets it: read again first, as its id may have been given a new wait since the query.
 */
export async function clearSpentDates(ref: FirebaseFirestore.DocumentReference,
  spent: (row: FirebaseFirestore.DocumentData) => string[]): Promise<void> {
  if (!db) return;
  await db.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    const fields = row ? spent(row).filter(field => typeof row[field] === "string") : [];
    if (fields.length) tx.set(ref, Object.fromEntries(fields.map(field => [field, null])), { merge: true });
  });
}
