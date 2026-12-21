# BUG-057: A full address with a comma or full stop between the state and the ZIP code is refused with "add its state and ZIP code"

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"12 Testfield Road, Austin, TX, 78701", "…, Austin, Texas, 78701", "…, Austin, TX. 78701", "…, Austin TX, 78701", "…, Washington, D.C. 20500" and "…, TX 78701 US" are not read when suggestions show (`stateWithZip`): the ZIP code stands alone in the last part, or "D.C."/"TX." is not a code. The site cannot post and is told "Choose your address from the list, or add its state and ZIP code.", which it already did; "TX 78701 US" is refused in both cases ("Add its ZIP code").

## What should happen

Owner, 2026-12-09: "a typed address is also taken with suggestions showing, without a pick, when a state is typed beside its ZIP code and agrees with it". These all name both.

## Cause

A state is looked for only in the same comma-separated part as the ZIP code; the `D.C.` rewrite runs on the string that still ends with the ZIP; `COUNTRY_AFTER` has "U.S." but not "US".

Where: client/src/lib/typedUsAddress.ts:162-195 (`typedUsAddress`), 67 (`COUNTRY_AFTER`), 166 (`D.C.` replacement anchored before the ZIP is taken off); client/src/components/site/SiteCaptureStart.tsx:1290-1298

## When it happens

The start form with an address the provider's list does not have (new building, rural route: exactly why the rule exists), typed in the comma style many forms and spreadsheets produce. Every site in DC writing "D.C.".

## Evidence

`repro/11-shared-lib/typed-address.ts`
```
"12 Testfield Road, Austin, TX, 78701" => plain: TX | Texas  stateWithZip: null
"12 Testfield Road, Austin, Texas, 78701" => plain: Texas | Texas  stateWithZip: null
"12 Testfield Road, Austin, TX. 78701" => plain: TX. | Texas  stateWithZip: null
"1 Test Ave NW, Washington, D.C. 20500" => plain: D.C. | District of Columbia  stateWithZip: null
"12 Testfield Road, Austin, TX 78701 US" => plain: null  stateWithZip: null
```

Existing guards and tests looked at: no other reader steps in: `placeToChoose` stops the press. The wrong "city" ("TX") of the plain read never leaves the browser's request: `typedPlaceMetadata` (server/utils/typedPlaceState.ts:27) drops every typed city.

## Proposed fix

When the last part is only a ZIP code and the part before it is a state's name or code, join the two before `readEnd`; strip full stops in the state token (`D.C.`, `TX.`) before matching; add `us` (capitals) to `COUNTRY_AFTER`. Trap: the two-part "Tbilisi, Georgia" and "Paris, France 75001" refusals must hold; the server runs the same function on the typed text, so both sides change together.

## Acceptance checks

- [ ] The five addresses above read as Texas/DC with `stateWithZip`
- [ ] "Perth, WA" and "12 Main St 78701" (with suggestions) are still refused
- [ ] A state that disagrees with the ZIP is still refused in the comma form ("…, OH, 78701")
- [ ] City for "…, Austin, TX, 78701" is "Austin".
