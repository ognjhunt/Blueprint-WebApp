# BUG-029: A site whose rights review is "blocked" is reported ready for hosted review

- **Severity:** P2
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

With `evaluation_readiness.rights_review_status: "blocked"` (or `"needs_review"`) stored on the record, `GET /hosted-readiness/<site>` and `GET /status/<request>` answer `ready: true, blockers: []`, and the city's operating-graph event is written with stage `hosted_review_ready` and `hostedReviewReady: true`. The same record's milestone `hosted_review_ready_at` is correctly not stamped, so the two disagree.

## What should happen

`ready: false` with the blocker `rights_review:blocked`. The function says so: "PIPE-02: hosted review is buyer/reviewer-facing, so a non-cleared rights/privacy verdict blocks it regardless of which preview artifacts are present", and server/tests/pipeline-state-machine.test.ts:620 pins it. The route's own comment: "Used by the marketing/sales-facing surfaces to know when a site world is live for demos". AGENTS.md: rights fail closed.

## Cause

`rightsReviewStatus` was added to the function as an optional argument, passed at the milestone call and not at the three route calls; an absent argument reads as "no objection".

Where: server/routes/internal-pipeline.ts:1302 (operating-graph event in `POST /attachments`), :1789 (`GET /status/:requestId`), :1871 (`GET /hosted-readiness/:siteSubmissionId`): all three call `checkHostedReviewReadiness` without `rightsReviewStatus`; the gate itself is server/utils/pipelineStateMachine.ts:1034-1045

## When it happens

A site with a preview manifest and a World Labs launch URL whose rights review is not cleared. Certain for such a record. (In production no such record is stored until BUG-008 is fixed; it then appears at once.)

## Evidence

`npx vitest run repro/07-task-evaluation/attachments` (real routes, in-memory Firestore):
```
A sync -> 200 | stored verdict: blocked | hosted_review_ready_at stamped: null
A GET /hosted-readiness -> { ready: true, blockers: [] }
A GET /status -> { ready: true, blockers: [], artifactCount: 18 }
```

Existing guards and tests looked at: `teamJobAccess.rightsHold` closes the job to companies on its own, so this does not open the job page; nothing downstream of these three answers re-checks rights.

## Proposed fix

Pass `rightsReviewStatus: evaluationReadiness?.rights_review_status` at the three calls (the older `pipeline.rights_review_status` too, as `rightsHold` does). Better: make the argument required so that a caller cannot leave it out.

## Acceptance checks

- [ ] A stored `blocked` or `needs_review` verdict gives `ready: false` with `rights_review:<verdict>` on both GET routes
- [ ] The operating-graph event for such a sync is not `hosted_review_ready`
- [ ] `cleared` or no verdict answers as today.

## Related

- [BUG-008](BUG-008-in-the-production-build-every-pipeline-attachment-sync-and.md): hides this today
