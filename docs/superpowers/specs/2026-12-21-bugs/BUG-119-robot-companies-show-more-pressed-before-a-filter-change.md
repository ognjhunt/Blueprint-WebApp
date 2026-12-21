# BUG-119: Robot companies: "Show more" pressed before a filter change adds the wrong companies, and a failed filter keeps the old list

- **Severity:** P3 (the directory is unlisted for now)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

(1) `more()` never checks that the filter is still the one it asked for, so its answer is added to the new filter's list, and its `nextPage` replaces the new list's. (2) When a filter's read fails, "The list could not be loaded" shows above the previous filter's cards, with the new filter pressed.

## What should happen

Only companies that match the pressed filter. The filtered read right above already guards itself with `active`.

## Cause

No request check in `more()`; `setFailed(true)` leaves the old companies.

Where: client/src/pages/Companies.tsx:247-255 (`more`), :231-241 (the filtered read)

## When it happens

Press "Show more" and then a filter before it answers; or a filter press on a dropped connection.

## Evidence

`repro/10-client-company-shell/run.sh companies-past` (R1, R2)
```
after choosing packing:        [ 'PACK CO' ]
after the old More answers:    [ 'PACK CO', 'PALLET CO (page 2 of Any)' ]
R2 alert: The list could not be loaded… | cards still shown: [ 'FIRST CO' ] | packing pressed: true
```

Existing guards and tests looked at: no test presses both. 32798a7 unlisted the page; companies can still be sent its address.

## Proposed fix

Remember the filter query (or a counter) at the press and drop an answer that no longer matches; clear the list when a new filter's read fails.

## Acceptance checks

- [ ] A late "Show more" for another filter changes nothing.
- [ ] After a failed filter read no card of another filter is shown.
