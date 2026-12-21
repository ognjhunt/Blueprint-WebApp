# BUG-003: A failed first attempt in one video format locks the job against the other format for ever

- **Severity:** P1
- **Area:** Video capture and Pipeline delivery
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The in-page recorder always finishes as `mp4`; an iPhone's camera file is `.mov`. When `parts/complete` is refused for a missing part, a wrong size or an unreadable stream, nothing is stored as the walkthrough, but the job has already recorded `walkthrough.mp4` as its only allowed name. Every later `.mov` upload gets 409 "Another upload for this job is still in progress. Wait a minute, then check this page.", now and 26 hours later. The 422 answer itself tells the site to "Choose the original camera file", which is then refused. "Send a new video" fails too, saying "Your original video is saved", which is false. The status read says `not_received`.

## What should happen

A refusal that stored no walkthrough must not decide the format. The comment at websiteBrowserPending.ts:158 gives the rule's reason: an expired `.mov` writer and its `.mp4` successor could each create a video. That needs a canonical write to have started. The 422 sentence promises the camera file will work.

## Cause

The canonical name is recorded at reservation, before any check that can refuse, and release keeps it whether or not a canonical write was attempted.

Where: server/utils/websiteBrowserPending.ts:160-167 (`browser_canonical_video_name` is stored at reservation time, never cleared, and any other name is refused); server/routes/self-capture-uploads.ts:1207-1240 (`parts/complete` takes the reservation before it checks for missing parts, the size and the probe)

## When it happens

Record in the page, lose a part or produce an unreadable file, press finish; then upload the phone's own `.mov`.

## Evidence

`repro/06-capture-website-pipeline/upload-dead-ends.repro.ts`
```
PUT part 0 (mp4) 200
complete with a part missing 409 {"code":"missing_parts","missing":[1]}
session after {"browser_upload_reservation":null,"browser_modern_attempt":true,"browser_canonical_video_name":".../raw/walkthrough.mp4"}
stored walkthroughs []
POST .mov 26h later 409 {"code":"capture_delivery_held","error":"Another upload for this job is still in progress. Wait a minute, then check this page."}
GET status 26h later {"state":"ready","uploadState":"not_received","captureReceived":false}
Send a new video 409 {"code":"website_capture_binding_source_mismatch","error":"Your original video is saved. We could not start this update. ..."}
control: same .mov on a fresh job 201
complete unreadable 422 "... Choose the original camera file; you do not need to film the job again."  -> the camera's .mov, 26h later: 409
```

Existing guards and tests looked at: server/tests/capture-link-at-submit.test.ts:1233 ("does not let an expired writer escape create-only protection by changing extensions") pins only the case where a canonical write started. No owner decision found. The reservation's one-hour expiry does not help: the name check is separate from it.

## Proposed fix

Record the canonical name only immediately before the canonical write (after composition, size and probe), or clear it on release when no canonical write was attempted. Keep the create-only check of both `walkthrough.mov` and `walkthrough.mp4`.

## Acceptance checks

- [ ] After `missing_parts`, `video_identity_mismatch` or `video_unreadable`, a `.mov` POST to the same link is accepted.
- [ ] The pinned expired-writer test still passes.
- [ ] A job never ends with both `walkthrough.mov` and `walkthrough.mp4` stored.

## Related

- [BUG-007](BUG-007-after-an-interrupted-recording-the-site-can-never-record-in.md): the other way an upload locks the job
