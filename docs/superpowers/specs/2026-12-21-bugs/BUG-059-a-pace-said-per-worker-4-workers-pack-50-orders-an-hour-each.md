# BUG-059: A pace said per worker ("4 workers pack 50 orders an hour each") is taken as the whole team's, so the cost per item and the savings shown are wrong by the size of the crew

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"4 workers pack 50 orders an hour each, 40 hours a week" fills People 4, Hours 40 and "Orders an hour" 50. The site makes 200 an hour. At $20 an hour of pay the page says each order costs $1.60 today (it is $0.40), that one robot at 60 an hour could cover the job (it needs 4), and that a company charging $0.50 an order "Saves $9,533 a month" when it would cost $3,467 a month more. The company list says the same "for your job".

## What should happen

The pace is the team's: jobAssessment.ts:103 words the same number "completed per hour as a team". The sibling reading for shifts leaves per-person totals out (jobCheck.ts:108, `/\b(?:each|per person|per worker)\b/`), pinned by jobCheck.test.ts:71 ("Two packers each complete 600 orders in eight hours." reads no pace). This file's own header: "Only what is unambiguous is read".

## Cause

The hourly rule has no per-person check.

Where: client/src/lib/numbersFromWords.ts:62 (`PACE_AFTER`), 87-120 (`readDigits`): nothing looks for "each", "per person", "each person"; used by client/src/lib/jobCheck.ts:104; the reading is saved by client/src/components/site/SiteCaptureStart.tsx:944-979 (`writeDescribedJob`) and used by client/src/lib/companyListRates.ts:107-117 and client/src/components/site/PostEstimate.tsx:157, 294-296, 314

## When it happens

A site that describes its pace per worker, a common way to say it, on /post. No unusual step. The boxes can be edited, but nothing says the 50 was read as the total. A model review that returns a `basis` replaces the figures on /post; without one (not run, failed, over its limit) the wrong reading is stored and used.

## Evidence

`repro/11-shared-lib/per-person-pace.ts`
```
4 workers pack 50 orders an hour each, 40 hours a week.  perHour 50   each now $1.60 | offer at $0.50 each: $4,333  robots 1 | Saves $9,533 a month
4 packers, 50 orders an hour per person, 40 hours a week. perHour 50   (same)
(what the site said: 4 x 50 = 200 an hour)               perHour 200  each now $0.40 | offer at $0.50 each: $17,333 robots 4 | Costs $3,467 more a month
sibling, per shift: {"people":2}
```

Existing guards and tests looked at: `NOT_A_THING`, `PAY_*` and range rules do not apply; no "each" row in client/tests/lib/numbersFromWords.test.ts.

## Proposed fix

In `readDigits`, when the words just before ("each", "every person|worker|packer", "a person") or just after the pace ("each", "apiece", "per person|worker|employee|head") say it is per person, mark `perHour` unclear so the box stays empty (same as the sibling). Alternative: multiply by a clear people count; more useful, but a guess when shifts differ. Trap: "each order"/"one label on each box" must not count, so match "each" only next to a person word or right after the pace. client/src/lib/workCriteria.ts:30 (`OTHER_BASIS`) has the same gap for "per employee/picker/packer".

## Acceptance checks

- [ ] The three sentences above leave the pace empty (or read 200)
- [ ] "2 people pack about 200 orders an hour, 80 hours a week" still reads 2, 200 and 80
- [ ] "put a slip in each box, 200 orders an hour" still reads 200.

## Related

- [BUG-055](BUG-055-a-rate-said-as-10-boxes-every-5-minutes-or-1-2k-per-hour-is.md): a pace read wrongly by the other reader
