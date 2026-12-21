# BUG-055: A rate said as "10 boxes every 5 minutes" or "1.2k per hour" is stored as "fewer than 60 an hour" and hides offers that fit

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`EVERY` reads only "every N minutes/seconds" and ignores the count before it, so "10 boxes every 5 minutes" (120/h) is read as 12/h and "100 parts every 10 minutes" (600/h) as 6/h: band `under_60`. "1k an hour"/"1.2k per hour" lets the "k" be taken as a word between the count and the time (`(?:[\p{L}'’-]+\s+){0,3}?`), so it is 1/h: `under_60` instead of `over_300`. The band is stored as the site's own answer ("We read"), shown to companies in the site's name, and an offer with "Smallest job you take" (`minRate`) is ruled out: the site is told fewer companies fit, and the company never gets the job.

## What should happen

The file's own rule: "a fact only when … the value parses from those words alone"; "words that do not say the value plainly, and the fact is simply not read: the site is asked it". Either 120/h → `60_300`, or null.

## Cause

The count before "every" is never looked at; a magnitude suffix (`k`) is not refused.

Where: client/src/lib/descriptionFacts.ts:231-232 (`RATE`, `EVERY`), 247-276 (`rateFromWords`); used by `readDescriptionFacts` (472) → `mergeDescriptionReads` (512) → `job_facts.perHour`; read by client/src/lib/pilotOfferFit.ts:128-134

## When it happens

The site's description at posting ("We stack 10 boxes every 5 minutes"), the ordinary way to state a slow batch rate; the brief's model is told to copy the whole clause, so the quote holds the count. "every 5 minutes" with a count of 1 is right; any other count is off by that factor.

## Evidence

`repro/11-shared-lib/description-fit.ts` (and `repro/11-shared-lib/description-facts.ts` for the tables)
```
"We stack 10 boxes every 5 minutes onto a pallet." [["perHour","under_60"]] offer {"minRate":"60_300"} -> false rate []
"We stack 100 parts every 10 minutes." [["perHour","under_60"]] offer {"minRate":"over_300"} -> false rate []
"We pack about 1.2k per hour." [["perHour","under_60"]] offer {"minRate":"over_300"} -> false rate []
"2 pallets every 30 minutes" -> under_60 (right by luck)   "3 cases every 15 seconds" -> 60_300 (true 720/h, over_300)
```

Existing guards and tests looked at: `clauseGuards` (hedge/past/negation/planned only), `isJobFactCode`; the site sees "We read …" and can change it, but the emailed-offer matching and the stored band run from the wrong value meanwhile.

## Proposed fix

Let `EVERY` capture an optional count (and count words) with up to three words before "every" and multiply; when a figure stands before "every" and cannot be tied to it, return null. Refuse (null) or multiply a figure followed by `k`/`thousand`. Traps: client/tests/lib/descriptionFacts.test.ts:49 pins "every 30 seconds" → `60_300` and "Every night" → null.

## Acceptance checks

- [ ] "10 boxes every 5 minutes" → `60_300`
- [ ] "100 parts every 10 minutes" → `over_300`
- [ ] "one box every 30 seconds" and "every 30 seconds" still → `60_300`
- [ ] "1.2k per hour" → `over_300` or null, never `under_60`.

## Related

- [BUG-056](BUG-056-a-size-written-with-a-fraction-48-1-2-in-3-4-ft-is-read-as-a.md): the same reader
- [BUG-122](BUG-122-three-shifts-a-week-is-stored-as-running-around-the-clock.md): the same reader
- [BUG-059](BUG-059-a-pace-said-per-worker-4-workers-pack-50-orders-an-hour-each.md): a pace read wrongly on /post
