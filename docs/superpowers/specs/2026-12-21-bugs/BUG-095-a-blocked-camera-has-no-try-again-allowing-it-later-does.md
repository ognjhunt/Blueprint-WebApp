# BUG-095: A blocked camera has no "try again": allowing it later does nothing

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"Camera access was blocked. Allow the camera for this page in your browser settings, or record in your phone's camera app and upload the file below." There is no button to open the camera again after allowing it; only a reload brings it back, which is not said. The other way it offers fails on phones (BUG-039).

## What should happen

A "Try again" beside the instruction it follows.

## Cause

`failed` has one action, meant for uploads.

Where: client/src/components/site/CaptureRecorder.tsx:264-279, 563-573 (only `recoverable` shows a button, and that button is "Resume upload")

## When it happens

A first "Don't allow", then following the page's own instruction.

## Evidence

`repro/09-client-posting/recorder.repro.tsx` test G. Output: `G: Camera access was blocked. Allow the camera for this page in your browser settings, or record in your phone's camera app and upload the file below. []`

Existing guards and tests looked at: state machine; no other route back to `idle`.

## Proposed fix

`retry: "camera"` on that failure, showing "Open the camera" again (calls `start`).

## Acceptance checks

- [ ] After a refused prompt an "Open the camera" button is on screen.
- [ ] Pressing it with permission now granted reaches "Start recording".

## Related

- [BUG-039](BUG-039-on-a-phone-already-have-a-video-upload-it-instead-can-only.md): the other way out when the camera cannot be used
