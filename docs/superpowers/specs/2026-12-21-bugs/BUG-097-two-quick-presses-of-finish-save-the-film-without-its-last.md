# BUG-097: Two quick presses of "Finish" save the film without its last seconds

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The first press calls `recorder.stop()` and waits for the browser to hand over the last piece. The button is still there. A second press finds the recorder already `inactive`, skips the wait, sends `parts/complete` for the pieces it has, and the page says "Saved." The last piece (up to 4 s, `TIMESLICE_MS`) is uploaded afterwards and refused as "already saved": the first press's own answer is a 409, so the page may also flip from "Saved." to an error with "Resume upload".

## What should happen

One press, one finish. The comment above `drainPromiseRef` (142-149) says the last piece in flight is the normal case and must be waited for.

## Cause

`state.status` changes only after `await onstop`, and `finish` treats "inactive" as "already flushed".

Where: client/src/components/site/CaptureRecorder.tsx:339-363 (`finish` has no re-entry guard; the state stays `recording` until `onstop`), 523 (button not disabled)

## When it happens

A double tap on "Finish" within the time the browser needs to flush the last chunk (tens to a few hundred ms). Occasional.

## Evidence

`repro/09-client-posting/recorder.repro.tsx` test I (`repro/09-client-posting/run.sh recorder.repro`). Output: `I end: ['PUT parts/0', 'POST parts/complete', 'PUT parts/1', 'POST parts/complete'] [{parts: 1, sizeBytes: 3}, {parts: 2, sizeBytes: 17}] Saved.`

Existing guards and tests looked at: the server compares only the size the client sent with the parts composed, which match (3 bytes, 1 part). A second completion answers 409 `capture_already_saved` (server/routes/self-capture-uploads.ts:299-307, 1213).

## Proposed fix

A `finishingRef` set synchronously at the top of `finish` and cleared when it ends (resume calls `finish` too, so clear it on every return), and show "uploading" before awaiting `onstop`.

## Acceptance checks

- [ ] Two presses 100 ms apart send `parts/complete` once, with every part.
- [ ] Resume after a failed completion still works.

## Related

- [BUG-038](BUG-038-finishing-a-recording-can-hang-on-uploading-0-pieces-left.md): the end of a recording
