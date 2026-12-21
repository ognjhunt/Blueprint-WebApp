# BUG-013: "90 minutes a week" is read as 90 hours a week in the job's estimate

- **Severity:** P2
- **Area:** Job intake and text rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the server's reading of the model's quote; which words the model quotes was not run)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Hours per week stated in minutes are taken as hours, 60 times too many. The labour cost and the savings shown for the job are built on it, the "Hours a week" box is filled with it, and if the site posts, that number goes with the job. When a daily time is stated as well ("30 minutes a day, 6 days a week, 180 minutes a week") the two then disagree (3 against 180) and the hours are dropped as conflicting.

## What should happen

90 minutes a week is 1.5 hours. The same function converts minutes for `dailyHours` and `shiftHours` (`duration`), a test pins it for a day ("30 minutes a day, 6 days a week" is 3), and the model is told "Include duration units even for minutes".

## Cause

`weeklyHours` goes through `amount`, which reads the number only, not through `duration`.

Where: server/utils/jobEconomics.ts:108 (`const explicit = amount(text, b.weeklyHours)`), beside `duration` at :91-96

## When it happens

A site describes a small job: "One person mops the lobby, about 90 minutes a week."

## Evidence

`repro/01-intake/weekly-minutes.ts`
```
"One person mops the lobby, about 90 minutes a week." {"weeklyHours":"90 minutes a week"} -> {"weekHours":90,…}
"One person mops the lobby, 30 minutes a day, 6 days a week." … -> {"dailyHours":0.5,"weekHours":3,…}
```

Existing guards and tests looked at: `parseJobNumbers` accepts up to a week's hours, so 90 passes; `amount` with no role ignores the unit after the number.

## Proposed fix

Convert minutes for the weekly quote as `duration` does, without its 24-hour ceiling (a helper with the ceiling as an argument).

## Acceptance checks

- [ ] `weeklyHours: "90 minutes a week"` gives `weekHours: 1.5`.
- [ ] "forty hours a week" still gives 40.
- [ ] "30 minutes a day, 6 days a week, 180 minutes a week" gives 3, not a conflict.
