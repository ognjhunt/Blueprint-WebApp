# BUG-016: A deployment mark dated an earlier day is filed at noon UTC, so "Stopped" can sort before an earlier "Doing the job" and be ignored

- **Severity:** P2
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A mark for today is stored at the moment of the press; one for an earlier day is stored at 12:00 UTC of that day. If a mark of that same day was already recorded live after 12:00 UTC (07:00 Eastern in winter), the newer press sorts before it. "Stopped" is saved and answered `ok`, but the deployment keeps reading "Doing the job": no current stop, the end questions stay closed on the pages, and the reason it stopped is not shown.

## What should happen

The comment on `currentStopOf` and `deploymentStatusOf` says the current mark is the latest of either side's. A side that says "Stopped" after "Doing the job" on the same day has stopped. The client comment says the date starts as "the browser's own day"; it is the UTC day.

## Cause

Day-precision input is given an arbitrary time of day and then compared with moment-precision input, with no tie-break on recording order. The client makes it likelier: at 19:30 on 21 Dec in Chicago the field is pre-filled with 22 Dec; correcting it to the true day sends an "earlier" day to the server. A page left open overnight keeps yesterday's date and does it with no user action.

Where: server/utils/finalTerms.ts:290-297 (`markTime`); server/utils/introductionRecord.ts:88-93 (`deploymentMarksOf` sorts by `atIso`); server/utils/jobOutcomes.ts:69-80; client/src/components/site/FinalTerms.tsx:35-36, 55, 72 (`today()` is the UTC date, read once at mount)

## When it happens

Company marks "Doing the job" at 09:00 Chicago; the same evening after 18:00 Chicago either side presses "Stopped" with today's local date, or presses it the next morning dated yesterday. Likely wherever two marks fall on one day.

## Evidence

`repro/02-site-job-page/final-terms.repro.ts` (FT-A, with control FT-A2) and `repro/02-site-job-page/visit-ui.repro.tsx` (second test). Output:
`working: 2026-12-21T15:00:00.000Z`, `stopped (pressed 2026-12-22T09:00Z, dated 2026-12-21): { ok: true, atIso: '2026-12-21T12:00:00.000Z' }`
`marks: robot_stopped@12:00, robot_working@15:00`, `currentStop: 0`, `status: doing_the_job`, `company review shown: {"open":false}`
control (both live): `status: stopped_early`, `currentStop: 1`, review `open: true`
UI at 19:30 Mon 21 Dec Chicago: `marks: value = 2026-12-22 max = 2026-12-22`

Existing guards and tests looked at: `markTime` refuses only later days; nothing compares the new time with the marks already recorded; both readers sort by `atIso` alone.

## Proposed fix

When the chosen day is earlier than today, use 12:00Z of that day or, if a mark of either side already stands later on that same day, one millisecond after the last of them. Separately make `today()` the local date, computed at render/press. Alternative: keep a `recordedAtIso` on each mark and break same-day ties by it; larger, and it touches every reader. Traps: server/tests/final-terms.test.ts pins `2026-12-09T12:00:00.000Z` for an earlier-day mark with none recorded that day, and pins `markTime` for today, tomorrow and later (keep all). "Same day" on the server is the UTC day, so an evening mark in the US is already on the next UTC day.

## Acceptance checks

- [ ] "Doing the job" at 15:00Z on day D, then "Stopped" dated D and pressed on D+1: status is a stopped one, `currentStopOf` is not empty, the end questions open.
- [ ] An earlier-day mark with no other mark that day is still 12:00Z.
- [ ] A mark dated before the day of an existing later-day mark still sorts before it.
- [ ] At 19:30 in Chicago the date field shows the Chicago date.

## Related

- [BUG-100](BUG-100-a-deployment-mark-made-in-the-evening-is-dated-tomorrow.md): the date the page sends with a mark
