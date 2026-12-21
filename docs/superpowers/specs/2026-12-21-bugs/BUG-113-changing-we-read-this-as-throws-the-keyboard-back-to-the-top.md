# BUG-113: Changing "We read this as …" throws the keyboard back to the top of the page after one step

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (one change event); that an arrow key fires a change per step on a closed list is how Windows and Linux browsers behave, not run here
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"Change" opens a list with the focus on it. The first arrow key already picks the next kind and closes the list, and the focus falls to the page's body. A kind five places down takes five rounds of finding "Change" again from the top.

## What should happen

The list stays until the person leaves it or presses Enter, and the focus goes back to "Change" (the page uses `keepFocus.ts` for this elsewhere).

## Cause

A change is taken as a final choice.

Where: client/src/components/site/PostEstimate.tsx:58-59 (`onChange` closes the list at once; the focused element is removed)

## When it happens

Any keyboard or screen reader user who corrects the kind on Windows.

## Evidence

`repro/09-client-posting/run.sh misc.repro`, test KR1. Output: `KR1 focus on the list: true`, `KR1 after one step: list still open: false | focus: BODY`

Existing guards and tests looked at: tests cover the mouse path only (client/tests/components/SiteCaptureStart.test.tsx:3559, 3566).

## Proposed fix

Close on blur, Enter or Escape only and return the focus to the button; or leave the list always shown. Trap: the two tests expect the sentence after a change.

## Acceptance checks

- [ ] Two arrow steps in a row change the kind twice without a second press.
- [ ] After closing, the focus is on "Change".
