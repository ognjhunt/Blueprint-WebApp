# BUG-076: A paused offer can stay on the public company list for up to a minute, because the list's cache is emptied before the save commits

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The save empties the public list's one-minute cache from inside the transaction, before the commit. Any visitor to `/companies` (or the described-job offers read) between that moment and the commit reads the old offer and keeps it for a minute. A read that began before the save and ends after the reset does the same. The company that just paused its offer still sees itself listed.

## What should happen

companyProfileCache.ts: "A company that pauses its offer, or saves it under another statement, leaves the cached list at once". The sibling cache is emptied after the commit: `}).finally(forgetPublishedOffers)` in the same function.

## Cause

A side effect placed inside the transaction body.

Where: server/utils/pilotOffers.ts:425 and :439, server/utils/pastDeployments.ts:132 (`resetPublicCompaniesCache()` inside the transaction function); server/utils/companyProfileCache.ts:11-17 (a load already under way refills the cache)

## When it happens

A page read in the tens of milliseconds around a save's commit. Rare at today's traffic; the wrong state ends by itself within a minute.

## Evidence

`repro/03-company/listing.repro.ts` ("a pause and a page read at the same moment")
```
stored published: false  public list after the pause was saved: [ 'North Robotics' ]
with the cache emptied after the commit: []
```

Existing guards and tests looked at: the company's own page (`listedBySlug`) reads the store and is right at once; a revoked approval leaving within a minute is decided and not part of this.

## Proposed fix

Move the reset to `.finally(...)` beside `forgetPublishedOffers` in both functions, and give the cache a generation number so a load started before a reset does not store its value.

## Acceptance checks

- [ ] A list read that runs between the transaction body and its commit does not survive the save.
- [ ] A list load started before a reset and finished after it is not kept.
