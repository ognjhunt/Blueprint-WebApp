# BUG-006: After "Send a new video", no preparation status can ever be stored: the job page says "taking longer than usual" for good

- **Severity:** P1
- **Area:** Video capture and Pipeline delivery
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the WebApp side; whether the Pipeline prepares second videos cannot be seen from this repository)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Once a second video is published it becomes the job's current capture and the job page reads only that capture's status. The status callback refuses every capture whose id is not `walkthrough-<job>` before it reads anything, so the Pipeline gets 503 whatever it reports. Two hours later the page says "Your video is saved. Preparing it is taking longer than usual. You don't need to send it again." and keeps saying it. Everything that hangs on the preparation status (robot fit, the site's question, hand-off, scene progress, success thresholds) stays empty for that job. Operators get a "never reported" alert for it.

## What should happen

A second video should be reportable like the first. The rest of the same function resolves and asserts the second video's lineage (`resolveWebsiteCaptureBinding`, `captureBinding: binding`), `websiteCaptureOwnerObservation.ts:230-236` admits it, and the watch is deliberately started for it (WATCH-001). Only this line refuses it.

## Cause

A leftover first-capture-only guard at the top of `verifyCurrent`.

Where: server/utils/websitePreparationStatus.ts:468 (`selector.capture_id !== \`walkthrough-${selector.request_id}\`` → unavailable); shown by server/routes/site-task-brief.ts:2113 and server/utils/taskStatusProjection.ts:682; watch started by server/utils/websitePreparationWatch.ts:69-83

## When it happens

A site uses "Send a new video" and the upload succeeds; no fault is needed.

## Evidence

`repro/06-capture-website-pipeline/supplement-preparation.repro.ts`
```
second video {"status":201,"uploadState":"processing_ready","active":"supplement-defd203a..."}
status callback for first video (control): passes the guard, sourceReads ["captureUploadSessions","inboundRequests"]
status callback for SECOND video {"out":"website_preparation_unavailable","sourceReads":[]}
job page +3h   "Your video is saved. Preparing it is taking longer than usual. You don't need to send it again."
job page +120h (the same)
operator alert: "- <supplement> (request repro-job-1): no preparation status since its upload was recorded at ..."
```
The control stops later, on a Firebase export the fake does not provide; it is there only to show that the first video is not refused at the guard.

Existing guards and tests looked at: No comment, owner decision or test says second videos are excluded; website-preparation-status.test.ts has no case with a supplement id. The watch module's comment says it "covers uploads the Pipeline never reported on, including supplements", which suggests the Pipeline may not report them today: check that side before the fix.

## Proposed fix

Replace the guard with `isWebsitePreparationCapture(request_id, scene_id, capture_id)` and require `capture_id` to be the job's current capture; keep the lineage assertions. If second videos are deliberately not prepared, say so on the page instead.

## Acceptance checks

- [ ] A signed status for the current second video is stored and shown on the job page.
- [ ] A status for a capture that is not the job's current one is refused.
- [ ] A supplement id with a broken lineage is still refused.
- [ ] The overdue sentence and alert clear when that status arrives.

## Related

- [BUG-005](BUG-005-an-interrupted-second-video-can-never-be-resumed-retry-is.md): second videos
