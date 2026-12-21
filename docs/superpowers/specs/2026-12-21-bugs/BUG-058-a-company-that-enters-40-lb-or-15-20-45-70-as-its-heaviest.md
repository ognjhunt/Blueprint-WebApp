# BUG-058: A company that enters "40 lb" (or 15, 20, 45, 70) as its heaviest item is never told about jobs with a 40 lb item

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The company's 40 lb is stored as 18.14 kg; the site's "40 lb" is kept as typed and read as 18.1437 kg, which is "over" 18.14, so the job is ruled out. The new-job email is never sent and the home does not mark the job "new". It happens for every pound value whose kilograms round down: 15, 20, 40, 45, 70 lb of the usual ones; 10, 25, 30, 35, 50, 60 lb round up and work.

## What should happen

"Whether a job matches the company's job preferences: yes unless a stated preference rules it out"; an item exactly at the stated limit is within it.

## Cause

One side rounded, the other not, and a strict comparison with no tolerance.

Where: client/src/components/workspace/JobPreferences.tsx:46 (`inputOf` rounds lb → kg to two decimals); client/src/lib/pilotOfferFit.ts:104-108 (`typed > maxKg`, unrounded); client/src/lib/jobPreferences.ts:74-88 (`jobMatchesPreferences`); server/utils/jobAutoSend.ts:184-187; server/utils/jobPreferences.ts:58+ (`preferenceStanding`)

## When it happens

Settings or Find jobs' "What jobs should we send you?", unit lb (the default), 20 or 40 lb; a site typing its heaviest item in lb (or the brief reading "up to 40 lb" from its description). Both are the most ordinary values in the trade.

## Evidence

`repro/11-shared-lib/preference-weight.repro.ts` — `npx vitest run repro/11-shared-lib/preference-weight`
```
20 lb typed -> stored maxKg 9.07; job item 20 lb matches: false
30 lb typed -> stored maxKg 13.61; job item 30 lb matches: true
40 lb typed -> stored maxKg 18.14; job item 40 lb matches: false
45 lb typed -> stored maxKg 20.41; job item 45 lb matches: false
50 lb typed -> stored maxKg 22.68; job item 50 lb matches: true
```

Existing guards and tests looked at: none downstream; the card says "Save: new-job emails cover only jobs that match", so the company cannot tell. The offer form takes kg only, so offers are affected only by a hand conversion to 18.14.

## Proposed fix

Compare with a tolerance in `pilotOfferFit` (e.g. `typed > maxKg + 0.01`, or both rounded to two decimals): one place that also repairs preferences already stored. Rounding up in `inputOf` alone leaves stored records wrong.

## Acceptance checks

- [ ] For every whole pound from 1 to 200, a limit of N lb matches a job at N lb
- [ ] N lb does not match N+1 lb
- [ ] Preferences stored as 18.14 match a 40 lb job without a resave
- [ ] A 30 kg limit still rules out 31 kg.

## Related

- [BUG-010](BUG-010-an-offers-weight-limit-typed-as-25-kg-50-lb-or-1-000-is.md): the same limit in the offer form
