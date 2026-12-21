# BUG-039: On a phone, "Already have a video? Upload it instead" can only open the camera

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the attribute on the live page); the effect of `capture` on iOS Safari and Android Chrome is the HTML Media Capture behaviour (straight to the camera, no library), not run on a device
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Under the recorder a phone shows "Already have a video of the work area? Upload it instead." and "Choose or record a video". The file input carries `capture="environment"`, so the press opens the camera app and never the photo library or files. A site with a video on its phone cannot send it. The two fallbacks the recorder names (browser can't record; camera blocked: "record in your phone's camera app and upload the file") cannot be followed either.

## What should happen

The picker offers existing videos. The home box's picker has a test that it carries no `capture` (client/tests/components/HeroJobBoxVideo.test.tsx:55), and the page's `?video=existing` route drops it for the same reason (SelfCaptureUpload.test.tsx:773).

## Cause

The attribute dates from when this input was the camera (CaptureHandoffQr.tsx header); the in-page recorder has since taken that role and the button's words changed.

Where: client/src/pages/SelfCaptureUpload.tsx:1532-1537 (`capture={existingVideoOnly ? undefined : "environment"}`), 1636 and 1660 (the words), client/src/components/site/CaptureRecorder.tsx:269-277, 476 (both send people to "upload the file below")

## When it happens

Any phone owner on "Add a video" who already filmed. Common. The only way round is a first upload that fails, or typing `?video=existing`.

## Evidence

`repro/09-client-posting/jobpage.repro.tsx` test P1 (`repro/09-client-posting/run.sh jobpage`). Output: `P1 Already have a video of the work area? Upload it instead. … Choose or record a video | <input type="file" accept=".mov,.mp4" capture="environment" style="display: none;">`

Existing guards and tests looked at: no test pins `capture` present on this input; docs/qa/stress-2026-12-03/not-covered.md lists "the camera roll and file picker" as never tested.

## Proposed fix

Drop `capture` from this input (phones then offer library, camera and files, which is what "Choose or record" says). Consider `CAPTURE_VIDEO_ACCEPT` for `accept`, as the start form uses. Trap: where the recorder is `unsupported`, the picker is the only camera; without `capture` it still offers "Take video".

## Acceptance checks

- [ ] With a phone user agent the input has no `capture` attribute.
- [ ] On an iPhone the press shows Photo Library, Take Video and Choose File.
- [ ] `?video=existing` is unchanged.

## Related

- [BUG-095](BUG-095-a-blocked-camera-has-no-try-again-allowing-it-later-does.md): the other way out when the camera cannot be used
