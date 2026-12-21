# BUG-124: "Our warehouse in LA", "in Washington DC" and "in Kansas City" are read as Louisiana, Washington State and Kansas on the post page

- **Severity:** P3
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

When the model review is not there (failed, timed out, over its limit or not yet run), the state comes from fixed rules: `in XX` for any two capitals and `in <state name>` anywhere. "in LA" (Los Angeles) gives Louisiana, "in Washington DC"/"in Washington D.C." gives Washington State, "in Kansas City" gives Kansas (most of it is Missouri), ", OK" gives Oklahoma, "between ICU, OR and ER" gives Oregon. The page then leaves out offers that do not cover that state ("No offers covering Louisiana yet") and presets the private request's "Job state" with it, which is what staff match on.

## What should happen

The function's own comment: "A state must be explicit and unambiguous. Avoid reading "in", "or" and other short words as state codes". The address reader refuses "Washington" for the same reason (typedPlaceState.ts:60).

## Cause

No rule for a state name that starts a city's name, nor for codes that are ordinary capitals (LA, OK, OR, ME, HI, ID, IN, PA).

Where: client/src/lib/jobAssessment.ts:24-44 (`statedState`), 140 (`state:` when the review gives none); used by client/src/components/site/SiteCaptureStart.tsx:982 (`jobOfferSummary`), 1013, 2108 and 2149 (`TaskUpdates initialState`), client/src/lib/checkedDraft.ts:46

## When it happens

A description on /post naming its city the short way; needs the review to be absent, so occasional. "in LA" is the likeliest.

## Evidence

`repro/11-shared-lib/stated-state.ts`
```
"Pack boxes at our warehouse in LA." -> "LA"        "Restaurant in Washington DC." -> "WA"
"Warehouse in Kansas City." -> "KS"                 "The robot should be fast, OK?" -> "OK"
"Move beds between ICU, OR and ER." -> "OR"         "Work with staff in ME and NH." -> "ME"
```

Existing guards and tests looked at: the review's own `siteState` wins when present (server/tests/job-advice.test.ts:190); the select stays editable, but nothing says it was guessed.

## Proposed fix

Skip a state name followed by "City", "DC", "D.C." (keep New York City and Oklahoma City); read "in Washington DC" as DC; accept a bare two-letter code only after a comma that follows a capitalised word (", TX") and drop LA/OK/OR/ME/HI/ID/IN/PA after "in" alone. Trap: client/tests/lib/jobCheck.test.ts:84-90 and jobOfferSummary.test.ts:20-30 pin current readings.

## Acceptance checks

- [ ] The six rows above give "" (or "DC" for Washington DC)
- [ ] "Austin, TX", "in Texas", "in West Virginia" are unchanged.
