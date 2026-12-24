/**
 * The public live-jobs list's one-minute read cache (`server/routes/public-live-jobs.ts`), kept apart from the route so a
 * withdrawal can empty it without importing a route (stress test round 2, 2026-11-24: a withdrawn job stayed on the
 * public list for up to six minutes, a minute here plus five in browsers). A withdrawal empties it at once
 * (`recordWebsiteCaptureWithdrawal`), a read already under way included; browsers revalidate every read.
 */
import { forgetWhenPublicListsChange } from "./publicListsChanged";
import { sharedRead } from "./sharedRead";

export const PUBLIC_LIVE_JOBS_FRESH_MS = 60_000;

let loader: () => Promise<unknown>;
const list = sharedRead(() => loader(), PUBLIC_LIVE_JOBS_FRESH_MS);
const forgetIfChanged = forgetWhenPublicListsChange(() => list.forget());

/** The cached list while it is under a minute old, else one fresh read, shared and kept for the next minute. */
export async function cachedPublicLiveJobs<T>(load: () => Promise<T>, nowMs = Date.now()): Promise<T> {
  await forgetIfChanged(nowMs);
  loader = load;
  return list.get(nowMs) as Promise<T>;
}

export function resetPublicLiveJobsCache() {
  list.forget();
}
