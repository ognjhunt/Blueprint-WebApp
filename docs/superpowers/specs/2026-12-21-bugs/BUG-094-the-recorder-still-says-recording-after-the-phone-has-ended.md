# BUG-094: The recorder still says "Recording." after the phone has ended the camera

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (component with a recorder that stops by itself); that phones end the track on a call or when another app takes the camera is from the MediaRecorder/MediaStreamTrack specs, not run on a device
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

An incoming call, another app taking the camera or a revoked permission ends the track, and the MediaRecorder stops. The page goes on showing "Recording. Press Finish after one full round of the job." The person films the round and gets a video that ends where the camera stopped, saved without a word.

## What should happen

Say at once that the camera stopped and offer Finish (keep what was filmed) or a new take.

## Cause

Only `ondataavailable` is wired; `onstop` is set only inside `finish`.

Where: client/src/components/site/CaptureRecorder.tsx:323-336 (no `onstop`/`onerror` on the recorder, no `ended` on the track)

## When it happens

A phone call while filming.

## Evidence

`repro/09-client-posting/recorder.repro.tsx` test F. Output: `F: FinishRecording. Press Finish after one full round of the job. [ 'Finish' ] inactive`

Existing guards and tests looked at: none found; the wake lock is best effort by comment.

## Proposed fix

Set `recorder.onstop` and `track.onended` at start; outside `finish`, move to a state "The camera stopped. Send what you filmed, or film again." (film again needs the second-take fix).

## Acceptance checks

- [ ] A recorder stopping by itself changes the screen.
- [ ] Finish from there completes with the parts filmed.
- [ ] A normal Finish shows no such notice.
