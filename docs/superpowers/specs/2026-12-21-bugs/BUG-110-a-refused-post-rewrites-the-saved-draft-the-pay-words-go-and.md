# BUG-110: A refused post rewrites the saved draft: the pay words go and the answers move into the description

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

When the words hold a money amount, the copy frozen for sending has the amount taken out and the answers under "Add more about the job" written into the description. If the server then refuses (400, 401, 403, 422 or a daily limit), that copy stays as the draft. After a reload the box reads "Fold hotel towels into stacks of ten. What it folds: About 200 a day.", the answer's own field is empty, and "We pay $18 an hour." is gone.

## What should happen

The comment at that line: "Never alter the browser's original draft or a previously submitted body."

## Cause

One record holds both the draft and the submission.

Where: client/src/components/site/SiteCaptureStart.tsx:1334-1339 (`submission` replaces `draft.task` and sets `details: undefined`), 1495 (after a refusal that draft is kept)

## When it happens

Words with a wage or price, any answer filled, a refused press, then a reload without another edit (an edit saves the form as it stands again). Uncommon.

## Evidence

`repro/09-client-posting/run.sh post2.repro`, test MONEY. Output: `before press stored= {"task":"Fold hotel towels … We pay $18 an hour.","details":{"handles":"About 200 a day"}}`, `after reload box= Fold hotel towels into stacks of ten. What it folds: About 200 a day.`

Existing guards and tests looked at: the form on screen keeps its text, but `retain` writes the changed draft to both stores.

## Proposed fix

On a definite refusal put `operationRecovery.draft` back instead of `frozen.value.draft`. Trap: while a submission waits, `validSiteCaptureRecovery` needs the draft to match the body, so only the refusal path may restore it.

## Acceptance checks

- [ ] After a 400 and a reload the words and the answers are as typed.
- [ ] The body sent still holds no amount.
- [ ] "Recover saved job" after a lost answer still sends the same bytes.
