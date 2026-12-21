# BUG-028: A launch the Pipeline has already ended is put back to "queued" or "forward blocked", and in the second case it is forwarded again every minute without end

- **Severity:** P2 (a paid-execution authority is re-sent past its 20-attempt cap; only the Pipeline's own dedup stands between that and a second run)
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`POST /api/internal/task-evaluation-launch-submissions` writes the launch, forwards it (up to 10 s), then writes the state without looking at the record again. If the Pipeline's terminal receipt (`POST /api/internal/pipeline/task-evaluation-launches`, 201) lands during that forward, the final `state: "blocked"` / `"completed"` is overwritten with `queued_in_pipeline`, or with `forward_blocked` when the forward timed out or was cut. The Pipeline's re-sent receipt answers "replayed" and does not repair it: the launch shows queued for good. With `forward_blocked` the worker then picks the record up on every tick, POSTs it to the Pipeline, and only then finds the terminal receipt and refuses to write, so `forward_attempt_count` and `next_forward_at_iso` never move: no back-off, no 20-attempt cap, and one of the 10 slots of each pass is used up for good.

## What should happen

A terminal state is final. The worker's own comment says so: "A Pipeline terminal callback may already have advanced this record while the HTTP response was in flight; applying a stale queue snapshot must not reopen it". The submit path has the same gap and no such check. The retry cap (`TASK_EVALUATION_LAUNCH_FORWARD_MAX_ATTEMPTS`) exists to bound re-sends.

## Cause

Read, 10 s of network, unconditional merge write in the submit path; in the worker the terminal check sits after the forward and its refusal leaves nothing behind.

Where: server/utils/taskEvaluationLaunchSubmission.ts `submitTaskEvaluationLaunch` (the `ref.set({ state, forward, forward_attempt_count, … }, { merge: true })` after `forwardTaskEvaluationLaunch`); server/utils/taskEvaluationLaunchForwardWorker.ts `processTaskEvaluationLaunchForwardQueue` (forwards before its transaction looks at `current.terminal_receipt`)

## When it happens

A launch the Pipeline ends at once (no capacity, profile refused, dry run) while its intake answer is slow or lost, or a web process that stalls between the answer and the write. Rare, but permanent once it happens.

## Evidence

`npx vitest run repro/07-task-evaluation/launch-state` (real submit function, real receipts route, real worker, the repo's in-memory Firestore):
```
== forward ok
  terminal receipt while the forward is in flight -> 201
  submit -> 202 | state: queued_in_pipeline | terminal_receipt.status: blocked
  Pipeline sends the same receipt again -> 200 true | state: queued_in_pipeline
== forward timeout
  submit -> 503 | state: forward_blocked | terminal_receipt.status: blocked
  30 worker ticks: forwards 30 | forward_attempt_count 1 | next_forward_at_iso undefined | state forward_blocked
```

Existing guards and tests looked at: the worker's transaction (it stops its own write, not the submit path's, and not the forward); the receipts route's replay branch (it returns "replayed" without touching `state`); the submit replay branch (it answers from `state`, so a re-submit of the `forward_blocked` launch forwards once more, too).

## Proposed fix

(1) in the submit path write the forward result in a transaction with the worker's conditions (same digest, same attempt count, state still forward_pending/forward_blocked, no `terminal_receipt`), and answer from the stored record when it refuses; (2) in the worker, before forwarding, skip a record that has a `terminal_receipt` and set its `state` to the receipt's status, so records already in this condition heal. Trap: task-evaluation-launch-submission.test.ts's fake `set`/transaction ignore contention; its state expectations stay the same.

## Acceptance checks

- [ ] With a terminal receipt stored during the forward, the launch ends with `state` equal to the receipt's status in both the ok and the timeout case
- [ ] A stored launch with a `terminal_receipt` is never forwarded by the worker
- [ ] A normal submit and a normal retry behave as today.
