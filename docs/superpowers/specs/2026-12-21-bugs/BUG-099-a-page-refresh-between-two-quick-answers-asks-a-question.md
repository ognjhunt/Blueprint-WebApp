# BUG-099: A page refresh between two quick answers asks a question that was already answered

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The job page polls its status. A read that started after answer 1 and lands after answer 2 carries only answer 1. The effect replaces the answers, so question 2 is asked again and the keyboard focus target changes under the reader. Answering it again saves twice. The next read (6 to 24 s) heals it.

## What should happen

An older read does not undo a newer answer. The sibling `QuickTaps` guards exactly this with `updatedAtIso` (DescribedJob.tsx:237).

## Cause

No version check when taking the facts from props.

Where: client/src/components/site/JobFacts.tsx:88-91, client/src/components/site/SiteFacts.tsx:36-37 (server props replace local answers whenever they differ from the last props); code-reading only: the same pattern in client/src/components/site/TextAlertsRow.tsx:38 (`setView(given)`), where a read taken before the code was confirmed can bring the code step back

## When it happens

Answering the questions one after another while the page polls (every job with a video; there `onSaved` does not restart the status read). Occasional.

## Evidence

`repro/09-client-posting/reword.repro.tsx` test J3. Output: q2 `How many hours a day does this job run?` answered (server holds `hours: one_shift`), `afterStaleRead` shows the same question again.

Existing guards and tests looked at: `onSaved` aborts the running poll only where the page passes `refresh` (described jobs).

## Proposed fix

Keep the stored facts with the newest `updatedAtIso`, as `QuickTaps` does, in both components.

## Acceptance checks

- [ ] A rerender with facts older than the last save changes nothing.
- [ ] Newer facts from another tab still replace.
