// What a stored measurement document holds, shared by the server's reports and scripts/ops/website-report.ts.
// Imports no database client, so the script can use it.
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";

/** The most stored documents one report reads. Above it, the report is a partial sample and says so. */
export const MAX_REPORT_ROWS = 20_000;
/**
 * The most events the server takes out of those documents. Visits hold about two in each. Full documents of twenty would
 * be 400,000 events and more memory than the web service has, and anybody can send those.
 */
export const MAX_REPORT_EVENTS = 60_000;
/** Documents held at a time while the server reads. */
export const REPORT_PAGE = 2_000;
/** The longest an event is taken to have waited in the browser before it was sent. */
export const MAX_EVENT_AGE = 120_000;

/**
 * A document is one event (what tabs opened before this release still send, and every server outcome) or one flush of a
 * visit: the visit's fields once and its `events`. Either way this returns one row for each event inside the window.
 * A flush is filed under its newest event's time, so readers ask for documents up to MAX_EVENT_AGE past their window.
 */
export function storedEvents(row: Record<string, unknown>, from = -Infinity, end = Infinity): MeasurementEvent[] {
  const { events, expiresAt: _expiry, ...fields } = row;
  const list = (Array.isArray(events) ? events.map(event => ({ ...fields, ...event })) : [fields]) as MeasurementEvent[];
  return list.filter(event => !(event.at < from || event.at >= end));
}
