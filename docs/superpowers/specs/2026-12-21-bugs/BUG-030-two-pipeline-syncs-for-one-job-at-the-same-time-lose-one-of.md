# BUG-030: Two Pipeline syncs for one job at the same time lose one of them, a "rights blocked" verdict included, and both answer 200

- **Severity:** P2
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (interleaving forced)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The route reads the record, builds whole new `pipeline`, `derived_assets`, `evaluation_readiness` and `ops` objects from that read, then writes them with a plain `update`. Two syncs that overlap both start from the same read, so the later write drops what the earlier one stored: its artifacts, derived assets, readiness fields. Both callers get `ok: true`, so the Pipeline never sends the lost one again. An operator's change to `ops` in the same moment is lost the same way.

## What should happen

Both syncs are kept. The sibling Pipeline routes (launch receipts, testbeds, screening holds, atlas) all read and write inside `db.runTransaction`. A lost `blocked` verdict leaves the job open to companies.

## Cause

Read-modify-write of whole top-level maps with no transaction, no precondition and no field paths.

Where: server/routes/internal-pipeline.ts `POST /attachments` (snapshot read near :1053, `docRef.update(updatePayload)` near :1238)

## When it happens

Two Pipeline stages of one capture (for example the rights review and the preview) posting within the same second or so; between the read and the write the route awaits only Firestore, so the window is short.

## Evidence

`repro/07-task-evaluation/attachments.repro.ts`, case D. Two real signed requests, one with `rights_review_status: "blocked"` and a preview manifest, one with another artifact, whose writes are held until both have read:
```
D -> [ 200, 200 ] | artifacts [ 'dashboard_summary_uri' ] | verdict undefined
```
(The in-memory `update` is corrected in the repro to replace top-level fields whole, as Firestore does.)

Existing guards and tests looked at: the rate limiter and signature do not serialise; there is no version or `updateTime` precondition; `buildEvaluationReadiness` merges with the read it was given, not with what is stored at write time.

## Proposed fix

Do the read, `computePipelineStateTransition` and the write of the inbound request in one `db.runTransaction` (the find-by-`site_submission_id` query can go inside it). The later linkage, entitlement and graph writes stay outside. Trap: pipeline-routes.test.ts's mock transaction has `get`/`set` only; it needs `update`, and its assertions on `docUpdate` stay valid if the mock forwards to it.

## Acceptance checks

- [ ] Two overlapping syncs with different artifacts leave both artifacts stored
- [ ] A `blocked` verdict from one of them is stored whatever the order
- [ ] A single sync writes exactly what it writes today.

## Related

- [BUG-008](BUG-008-in-the-production-build-every-pipeline-attachment-sync-and.md): hides this today
- [BUG-031](BUG-031-a-later-sync-that-carries-rights-review-status-null-lifts-a.md): the same stored record
