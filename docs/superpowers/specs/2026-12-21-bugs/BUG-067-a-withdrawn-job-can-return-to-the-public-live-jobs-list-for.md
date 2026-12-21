# BUG-067: A withdrawn job can return to the public live-jobs list for up to a minute

- **Severity:** P3
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

If a read of the list is in flight when a site withdraws, the withdrawal empties the cache, then the older read finishes and stores its answer. The withdrawn job is served from the cache for up to 60 s.

## What should happen

The file and the route both say "a withdrawal empties that cache at once" and the job "leaves the list on the next read" (stress test round 2, 2026-11-24). `sharedRead.ts` and `cachedOpenNowDemand` already do it safely.

## Cause

The cache is assigned after `await load()`, with no check that a reset happened during the load.

Where: server/utils/publicLiveJobsCache.ts:12-17

## When it happens

A list read overlapping a withdrawal. The window is one list read, so it is rare. The list shows only kind, country, day and simulation state, never the site's identity.

## Evidence

`repro/02-site-job-page/small.repro.ts` (PUB-1). Output: `30 s after the withdrawal: [ { id: 'job-withdrawn' } ] | 61 s after: []`

Existing guards and tests looked at: the public job pages and their index use `sharedRead` and are not affected. render.yaml runs one instance.

## Proposed fix

Use `sharedRead(listPublicLiveJobs, PUBLIC_LIVE_JOBS_FRESH_MS)`, which also shares one read among concurrent callers. Trap: public-live-jobs.test.ts imports `resetPublicLiveJobsCache` from the route; keep the export.

## Acceptance checks

- [ ] A reset during a load means the next caller reads again.
- [ ] Concurrent cold callers cause one read.
- [ ] A failed read is not kept.
