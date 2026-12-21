# BUG-004: A video that was stored but whose journal write failed is a permanent dead end, and nobody is told

- **Severity:** P1
- **Area:** Video capture and Pipeline delivery
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The video object is written first; Firestore learns of it only after several more reads and the journal write. One Firestore error, a crash or a deploy in that window leaves the video in storage with no journal. The site is told "Your video is saved … You do not need to upload or record it again." Retry then answers `capture_source_unverified`, sending the video again answers `capture_already_saved` ("choose Send a new video"), and Send a new video answers "Refresh the job and try again" for ever. No completion marker is written, so nothing is processed, and no worker or alert picks it up.

## What should happen

Every other interruption in this module recovers through the stored journal (server/tests/capture-link-at-submit.test.ts:639-1000 pin the journaled cases). The comment at browserCaptureProcessing.ts, "Keep the exact server-built manifest with the observed write response", states that aim. A video we hold must be processable or replaceable.

## Cause

The storage write and its journal are two steps with no intent record before the first, and no path adopts an object that has no journal.

Where: server/utils/browserCaptureProcessing.ts:128-183 (everything between the storage write and `recordBrowserStoredUpload` at :181); server/routes/self-capture-uploads.ts:271-277 (`assertNoRetainedSource`), :996-999 (catch)

## When it happens

A transient Firestore error, instance restart or deploy between the storage write and the journal write, on a single POST or on `parts/complete`.

## Evidence

`repro/06-capture-website-pipeline/upload-dead-ends.repro.ts`, "C2"
```
POST with one Firestore failure 502 "Your video is saved. We could not confirm that processing started. You do not need to upload or record it again." processingRetryAvailable:false
session {"browser_upload_reservation":null,"browser_modern_attempt":true,"browser_canonical_video_name":".../walkthrough.mov"}
(26 h later) GET {"state":"ready","uploadState":"retained","captureReceived":true,"processingRetryAvailable":false}
retry 409 capture_source_unverified "... Keep your original file while we check it."
POST same video again 409 capture_already_saved "... choose Send a new video on your job page."
Send a new video 409 website_capture_binding_source_mismatch
marker present false
```

Existing guards and tests looked at: `processing-retry` needs a journal or a held delivery. The preparation watch (websitePreparationWatch.ts) starts only at publish, so the operator scan never sees it. No worker recovers retained uploads; the only recovery is the HTTP retry.

## Proposed fix

Write a small intent (object name, reservation id, and manifest inputs or their digest) before the storage write. On retry, adopt an unjournaled canonical object by its exact generation, rebuild the manifest and continue. Start an operator watch when a retained source has no delivery after some minutes.

## Acceptance checks

- [ ] With `recordBrowserStoredUpload` failing once, `processing-retry` ends in `processing_ready`.
- [ ] The status read offers Retry whenever a canonical video exists without a delivery.
- [ ] A retained video with no delivery for an hour appears in the operator alert.
- [ ] Withdrawn consent still deletes or refuses the source.

## Related

- [BUG-005](BUG-005-an-interrupted-second-video-can-never-be-resumed-retry-is.md): the same retry path
- [BUG-083](BUG-083-a-finished-upload-is-reported-as-we-could-not-confirm-that.md): the same message to the site
