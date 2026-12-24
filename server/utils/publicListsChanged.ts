/**
 * How one process learns that another recorded a withdrawal, so its public job lists and pages are read again.
 *
 * The public caches (`publicLiveJobsCache.ts`, `openNowDemand.ts`, `publicJobPages.ts`) live in each process's memory, and
 * a withdrawal empties only the memory of the process that took it. The withdrawal's own transaction also writes this
 * marker, and each process reads it again at most every five seconds before serving a cached public answer, so a withdrawn
 * job leaves every instance within that time. A marker that cannot be read counts as changed. No listener: Firestore can
 * run in REST mode, where there is none.
 */
import { randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { sharedRead } from "./sharedRead";

export const PUBLIC_LISTS_CHECK_MS = 5_000;
export const publicListsMarkerRef = () => db!.collection("automationState").doc("publicJobs");

const marker = sharedRead(async () => {
  if (!db) return "";
  try { return String((await publicListsMarkerRef().get()).data()?.changeId ?? ""); }
  catch (error) {
    logger.warn({ err: error }, "Could not read the public lists' change marker; they are read again");
    return `unread-${randomUUID()}`;
  }
}, PUBLIC_LISTS_CHECK_MS);

const forgets: Array<() => void> = [];
let seen: string | undefined;

/**
 * Adds one cache to those emptied when the marker changes, and gives back the check its readers make first. All are
 * emptied together, whichever is read first: they share a scan, so one kept past the change could refill another.
 */
export function forgetWhenPublicListsChange(forget: () => void): (nowMs?: number) => Promise<void> {
  forgets.push(forget);
  return async nowMs => {
    const current = await marker.get(nowMs);
    if (seen !== undefined && current !== seen) for (const each of forgets) each();
    seen = current;
  };
}
