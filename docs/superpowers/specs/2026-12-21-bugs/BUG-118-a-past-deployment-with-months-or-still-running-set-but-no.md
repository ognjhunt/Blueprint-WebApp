# BUG-118: A past deployment with months or "still running" set but no line is dropped, and the page says "Saved."

- **Severity:** P3
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the function)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A row counts as empty when it has no line and no link. A company that filled in the kind, robot, year, 18 months and "still running" but left the line empty sees "Saved." and the row vanishes.

## What should happen

"Empty rows are left out" (the comment) is right for a row nobody filled in. This one should be refused with what is missing; the server already refuses an entry with no line (`line: z.string().trim().min(1)`, server/utils/pastDeployments.ts:40).

## Cause

The test for "empty" ignores months and running.

Where: client/src/pages/PastDeploymentsSettings.tsx:35 (`drafts.filter(draft => draft.line.trim() || draft.url.trim())`)

## When it happens

Add an entry, fill in everything but the last text field, save.

## Evidence

`repro/10-client-company-shell/run.sh companies-past` (test L): two rows with 18 months and running, one without a line; one entry is sent.

Existing guards and tests looked at: client/tests/pages/PastDeploymentsSettings.test.tsx does not cover it.

## Proposed fix

Count a row as filled in when months or running is set too, and return an error naming the line when it is missing. Kind, robot and year have defaults, so they cannot decide it.

## Acceptance checks

- [ ] A row with months set and no line is refused with a sentence that names the line; the row stays.
- [ ] A row added and left untouched is still left out.
