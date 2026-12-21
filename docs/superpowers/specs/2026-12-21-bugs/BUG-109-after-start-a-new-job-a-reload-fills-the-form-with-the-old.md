# BUG-109: After "Start a new job", a reload fills the form with the old job's words

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A site that came from the home page and posted presses "Start a new job" (or "Start over" over a restored draft; same function, not run) and gets an empty form. If the page reloads before it types, which phones do by themselves after a switch of app, the first job's words are back in the box as if they were the new job.

## What should happen

An empty form stays empty.

## Cause

The words live in the draft and in the tab's history; only the draft is cleared.

Where: client/src/components/site/SiteCaptureStart.tsx:1182-1224 (`startNewJob` leaves `history.state.bpJob`), 586-617 (`fillFromLink` reads it again); `editSuggestion` (446-452) does remove it

## When it happens

A reload or a return with Back right after the press. Occasional; the risk is a job posted twice.

## Evidence

`repro/09-client-posting/run.sh post.repro`, test C10b. Output: `C10b after 'Start a new job' box= ""`, `C10b after a reload box= "Move totes to the cart"`

Existing guards and tests looked at: `bpExploring` protects only a draft that has words.

## Proposed fix

Remove `bpJob`, `bpReview`, `bpSuggestion` and `bpExploring` from the history state in `startNewJob`. Trap: with the fix for the lost second job (BUG-009) the words must be cleared only after they were used.

## Acceptance checks

- [ ] C10b gives an empty box after the reload.
- [ ] A reload of a check that was not started over still brings the words back.

## Related

- [BUG-009](BUG-009-checking-a-second-job-from-the-home-page-loses-its-words-its.md): fix first: the words must be cleared only after they were used
