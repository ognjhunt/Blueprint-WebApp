# BUG-031: A later sync that carries `rights_review_status: null` lifts a stored rights block, and a sync for a new recording keeps the old recording's scene

- **Severity:** P2
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

(a) `{...current, ...readiness}` lets an explicit `null` ("no verdict") replace a stored `"blocked"` or `"needs_review"`; `rightsHold` then finds nothing and the job is open to companies again, though nobody cleared it. (b) artifacts are merged over the old ones whatever `capture_id` says, so after a sync for capture 2 the record names capture 2 with capture 1's `worldlabs_world_manifest_uri`, and the company library labels the job "simulation built" for a recording that has none.

## What should happen

Only a stated verdict (`cleared`) lifts a hold; "no verdict" must not (AGENTS.md: rights fail closed; "PIPE-02: rights/privacy verdict the WebApp gates buyer-facing progression on"). Artifacts belong to the capture whose id they are stored under; `libraryJobStage` promises "null whenever any read is uncertain … rather than something untrue".

## Cause

A blind object spread; no notion of which capture the kept values came from.

Where: server/routes/internal-pipeline.ts:637-649 (`buildEvaluationReadiness`), :576-593 (`buildPipelineAttachment`); schema server/utils/pipelineAttachmentContract.ts:167 (`rights_review_status … .nullable().optional()`); readers server/utils/teamJobAccess.ts:145-150, server/utils/taskBrowse.ts:40 and :66

## When it happens

(a) any stage that sends the readiness block before its own rights stage has run, after an earlier block (the schema allows null and the producer's optional fields are sent as null elsewhere in the same payload). (b) a site that replaces its recording. Both need BUG-008 fixed first: today nothing is stored in production.

## Evidence

`repro/07-task-evaluation/attachments.repro.ts`, case B (first sync: capture cap-1, `blocked`, a world manifest; second: capture cap-2, `rights_review_status: null`, one other artifact):
```
B second sync -> 200 | capture_id cap-2 | world manifest gs://bucket/scenes/scene-1/captures/cap-1/world.json | verdict null
B company access while blocked: rights_blocked | after the null sync: older_statement   (the rights stop is gone; the test record then closes for having no statement)
B libraryJobStage -> simulation_built
```

Existing guards and tests looked at: `authoritative_state_update: false` protects only the qualification and opportunity states; pipeline-routes.test.ts pins the merge of artifacts within one capture, not across captures, and says nothing on a null verdict.

## Proposed fix

(a) in `buildEvaluationReadiness`, when the new `rights_review_status` is null or absent keep the current one, unless the sync is for another capture and that capture has its own verdict to come (then hold as `needs_review`). (b) in `buildPipelineAttachment`, start from empty artifacts (and derived assets) when `body.capture_id` is set and differs from the stored one. Trap for (b): stages that send `capture_id: ""` must keep merging.

## Acceptance checks

- [ ] `blocked` followed by `null` stays `blocked`; followed by `cleared` it is `cleared`
- [ ] After a sync for a new capture id no artifact of the old one is left on `pipeline.artifacts`, and the library no longer says "simulation built"
- [ ] Syncs of one capture still accumulate.

## Related

- [BUG-008](BUG-008-in-the-production-build-every-pipeline-attachment-sync-and.md): hides this today
- [BUG-030](BUG-030-two-pipeline-syncs-for-one-job-at-the-same-time-lose-one-of.md): the same stored record
