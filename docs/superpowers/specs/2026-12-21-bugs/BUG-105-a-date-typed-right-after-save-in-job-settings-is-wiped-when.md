# BUG-105: A date typed right after "Save" in Job settings is wiped when the page reads the job again

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (component)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site saves a start date and goes on to fill in the end date. The save triggers a status read; when it lands, `initial` changes and both fields are reset to the stored dates: the end date just typed is gone, without a word.

## What should happen

The comment above says it: a newer read shows its dates "while nothing here is being changed".

## Cause

The guard checks only for a save in flight, not for unsaved edits.

Where: client/src/components/site/JobDatesFields.tsx:54-55 (`if (state !== "saving") setDates(from(initial))`); code-reading only: the same guard in client/src/components/site/RobotPreferenceTiles.tsx:64 (`setKinds([...initial])`)

## When it happens

Typing within the time of one status read (longer on a slow phone), or another tab changing the dates.

## Evidence

`repro/09-client-posting/review.repro.tsx` test D1. Output: `D1 end date after the re-read: ""`

Existing guards and tests looked at: typing sets the state to `idle`, the same as untouched.

## Proposed fix

Remember whether the fields differ from the last stored value and skip the reset then.

## Acceptance checks

- [ ] D1 keeps 2027-02-02.
- [ ] With untouched fields, another tab's dates still appear.

## Related

- [BUG-117](BUG-117-edits-typed-while-past-deployments-is-saving-disappear-under.md): the same pattern
