# BUG-122: "Three shifts a week" is stored as running around the clock, and "two shifts per week" as two shifts a day

- **Severity:** P3
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The patterns match "three shifts"/"two shifts"/"one shift" wherever they are and ignore "a week", "per week", "on Saturday". A job that runs three shifts in a whole week is stored as `around_the_clock`, shown to companies as the site's answer, and passes offers whose smallest job is "around the clock".

## What should happen

The question is the hours of a working day ("8, 16 or 24 hours a day"); the header says words that do not say the value plainly are not read.

## Cause

No per-week guard after the count of shifts.

Where: client/src/lib/descriptionFacts.ts:280-296 (`HOURS`, `hoursFromWords`)

## When it happens

A small site describing part-time work ("We run three shifts a week"). Uncommon but plain English.

## Evidence

`repro/11-shared-lib/description-facts.ts`:
```
"We run three shifts a week." [["hours","around_the_clock"]] offer {"minHours":"around_the_clock"} -> true null []
"We run two shifts per week on Saturday." [["hours","two_shifts"]] offer {"minHours":"two_shifts"} -> true null []
```

Existing guards and tests looked at: `clauseGuards` has no rule for hours; the site can correct "We read".

## Proposed fix

Return null when a shift count is followed by `(a|per|each|every) (week|month)` or a weekday. "one of two shifts" → `two_shifts` could be refused in the same change.

## Acceptance checks

- [ ] "three shifts a week" → null
- [ ] "3 shifts" and "3 shifts, 5 days a week" still → `around_the_clock`
- [ ] "two shifts a day" still → `two_shifts`.

## Related

- [BUG-055](BUG-055-a-rate-said-as-10-boxes-every-5-minutes-or-1-2k-per-hour-is.md): the same reader
