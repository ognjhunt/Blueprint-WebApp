# BUG-123: A company's own hourly rate is shown rounded to a whole dollar ("At your $19 an hour" for $18.50, "$0 an hour" for $0.40), and so is the site's own pay

- **Severity:** P3
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The job card's line rounds the rate it says it used but not the sum: "At your $19 an hour: about $3,207 a month" for a company whose offer says $18.50 (19 × 40 h would be $3,293). A site that typed $18.50 pay reads "$19 an hour" back in its described-job line.

## What should happen

The offer itself reads "$18.50 an hour" everywhere (`fleetRatesInWords`, pinned in client/tests/lib/pilotOfferPays.test.tsx:99). `ownRateLine`'s header calls it "the company's own hourly rate". `money()` documents "cents only under ten dollars", which suits monthly sums, not hourly rates.

## Cause

`usd()` (whole dollars, for monthly totals) used for hourly rates.

Where: client/src/lib/ownRateLine.ts:27, 38, 47 (`range` over `hourly`); client/src/lib/companyListRates.ts:22-24, 33 (`money(payAnHour)`), 150-156 (`notJoinedRateWords`); client/src/components/site/ExampleClips.tsx:174

## When it happens

Any published offer whose robot rate has cents, on Find jobs; any typed pay with cents on /companies. Common ($18.50, $17.25).

## Evidence

`repro/11-shared-lib/rates.ts`
```
{"low":18.5,"high":18.5} -> At your $19 an hour: about $3,207 a month
{"low":0.4,"high":0.4} -> At your $0 an hour: about $69 a month
2 people · 37.5 hours a week · $19 an hour · 40 orders an hour
```

Existing guards and tests looked at: `ownHourlyOf` (server/utils/pilotOffers.ts:1466) passes the stored rate unrounded.

## Proposed fix

Format hourly rates with `usdInWords`/`usdRangeInWords` (client/src/lib/companyResponses.ts:108-114, cents only when there are any); keep `usd()` for monthly figures. Trap: server/tests/company-list-own-rate.test.ts and companyListRates.test.ts pin whole-dollar examples, which do not change.

## Acceptance checks

- [ ] 18.5 → "At your $18.50 an hour"
- [ ] 18 → "At your $18 an hour"
- [ ] A typed pay of 18.5 → "$18.50 an hour"
- [ ] Monthly figures stay whole dollars.
