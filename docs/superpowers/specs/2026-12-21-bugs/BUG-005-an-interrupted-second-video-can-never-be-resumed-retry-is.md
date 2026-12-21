# BUG-005: An interrupted second video can never be resumed: Retry is offered and fails for ever

- **Severity:** P1
- **Area:** Video capture and Pipeline delivery
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

When a "Send a new video" upload is interrupted before its privacy decision is stored, the page offers Retry. Each retry answers 502 `processing_pending` with `processingRetryAvailable: true` and "You do not need to upload or record it again." The video stays `held`, the job keeps using the old video, and the same link refuses another upload. The only way out is to ignore that sentence and start another new video from the job page.

## What should happen

The same interruption on a first video is recovered by Retry (control below). The comment just after the guard says "a different or absent source must get its own fresh screen"; the guard above it returns before that can happen.

## Cause

The request document holds one privacy decision. For a second video that decision belongs to the first capture, so `stored.capture_id !== params.captureId` returns `nothing_held` even when an exact `producerSource` was given.

Where: server/utils/capturePrivacyResume.ts:33-38

## When it happens

Any transient failure or restart between the second video's journal and its privacy record, then Retry.

## Evidence

`repro/06-capture-website-pipeline/upload-dead-ends.repro.ts`, "C1"
```
control, first video interrupted 502 -> retry {"status":200,"uploadState":"processing_ready"}
second video interrupted 502 processingRetryAvailable:true
retry +0h / +2h / +26h: 502 processing_pending, processingRetryAvailable:true (each time)
child session {"state":"held"}   active_capture_id "walkthrough-repro-job-6"
re-upload to the same link 409 capture_already_saved
a third video from the owner's page 200, upload 201
```

Existing guards and tests looked at: capture-privacy-resume.test.ts "does not alter an unrelated … capture" covers only the legacy path without a `producerSource`. No worker retries held deliveries.

## Proposed fix

When `producerSource` is given, treat another capture's stored decision as absent and screen this source fresh. Keep the early return for the legacy path.

## Acceptance checks

- [ ] An interrupted second video ends `processing_ready` after one Retry and becomes `active_capture_id`.
- [ ] The first video's decision is not changed by a retry that fails.
- [ ] The existing legacy test still passes.

## Related

- [BUG-004](BUG-004-a-video-that-was-stored-but-whose-journal-write-failed-is-a.md): the same retry path
- [BUG-006](BUG-006-after-send-a-new-video-no-preparation-status-can-ever-be.md): second videos
