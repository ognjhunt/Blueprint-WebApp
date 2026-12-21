# BUG-023: One failed queue write loses a company's "How did it go?" question for good

- **Severity:** P2
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`enqueueOutbox` catches every storage error and returns `{ enqueued: false }`, the same answer as "already queued". The sweep takes that as done, reports nothing failed and moves `outcome_questions_due_at_ms` to the next question day. The day-14 question is never queued; at day 90 the due time becomes null and the last question is lost forever.

## What should happen

The function's comment: "Returns whether anything could not be queued, so the job is read again at the next pass", and the warning "the next sweep tries again". The site's round is written in a transaction (`queueSiteOutcomeRound`) and does retry.

## Cause

A duplicate key and a failed write are the same return value of `enqueueOutbox`.

Where: server/utils/jobOutcomes.ts:177-191 (`queueOwedQuestions`), :210-245 (`queueJobOutcomeQuestions`), :279-287 (`setNextDue`); server/utils/captureOutbox.ts `enqueueOutbox` (~:400-419)

## When it happens

One Firestore UNAVAILABLE/DEADLINE_EXCEEDED on the `create` during the sweep that a question is due (a deploy, a short outage). Rare per row, silent and permanent.

## Evidence

`repro/04-outcomes-email-ops/outcome-enqueue-lost.repro.ts`; one `create` fails with code 14 at day 14.01 and again at day 90.01:
```
day 14.01: company rows=[] due=day 45.000 failedCreates=1
day 45.01: company rows=["job-outcome-question:req-1:co-1:company:d45"] due=day 90.000 failedCreates=1
day 90.01: company rows=["job-outcome-question:req-1:co-1:company:d45"] due=null failedCreates=2
day 200:   company rows=["job-outcome-question:req-1:co-1:company:d45"] due=null failedCreates=2
```

Existing guards and tests looked at: `dueOutcomeQuestionDay` returns only the current day window, so a later pass never goes back; the backfill stamps only jobs whose due field is missing (null counts as set).

## Proposed fix

Make `enqueueOutbox` tell the two apart (`{ enqueued: false, failed: true }`, additive) and set `failed` in `queueOwedQuestions` when it is there; or throw from a strict variant used by sweeps. Trap: other callers rely on it never throwing, so do not change the default.

## Acceptance checks

- [ ] A failed create at day 14.01 leaves the job due within `RETRY_AFTER_MS` and the next pass queues d14
- [ ] A duplicate key still moves the due time on
- [ ] A failure at day 90 leaves a non-null due time.
