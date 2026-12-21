# BUG-037: A connection drop while filming hides the recording controls, and "Resume upload" ends the film

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Parts upload while filming. If one part fails 4 times (about 7 s offline, common in a warehouse), the screen changes from "Recording / Finish" to "Your connection dropped. What has uploaded is saved — press resume to send the rest" with only "Resume upload". The camera and MediaRecorder are still running, nothing on screen says so, and the message stays even after the network is back and later parts have gone up by themselves. Pressing "Resume upload" stops the recorder and completes the video at that moment, so a person who pressed it to continue filming ends with a cut-off walkthrough saved as final ("Saved.").

## What should happen

A failed part while the recorder is live must not end or hide the recording. The file's own comment: "leave it queued: the recording is still in the page and the operator can resume".

## Cause

One state variable carries both "is filming" and "last upload attempt failed"; `resume` assumes the recording is over and always calls `finish()`.

Where: client/src/components/site/CaptureRecorder.tsx:218-226 (state → `failed` inside `drainQueue`), 231-239 (progress updates only while `recording`/`uploading`), 326-333 (`ondataavailable` keeps draining), 435-471 (`resume` → `finish`)

## When it happens

Film on a weak connection; ~7 seconds without network is enough. Likely on site wifi.

## Evidence

`repro/09-client-posting/recorder.repro.tsx` test A (`repro/09-client-posting/run.sh recorder.repro`). Output: `A after outage: Your connection dropped… | buttons [ 'Resume upload' ] | recorder recording | camera stopped false`; `A network back, parts sent: [… 'PUT parts/0', 'PUT parts/1'] | still says Your connection dropped… recording`; `A after Resume: inactive | calls [ 'PUT parts/2', 'POST parts/complete' ] | Saved.`

Existing guards and tests looked at: `setState` inside the success path updates only `recording`/`uploading`; no test in client/tests/components/CaptureRecorder.test.tsx covers a failed part.

## Proposed fix

While `recorderRef.current?.state === "recording"`, keep `status: "recording"` with a quiet line ("Your connection dropped. Keep filming; we send the rest when it is back.") and let the next chunk's drain retry; show `failed`/Resume only once the recorder is inactive. In `resume`, call `finish()` only when the recorder is inactive.

## Acceptance checks

- [ ] With every PUT failing for 10 s, "Finish" stays on screen and the recorder keeps running.
- [ ] When PUTs succeed again the notice goes away without a press.
- [ ] "Resume upload" never stops a live recorder.
- [ ] Finish while offline still leads to Resume, and Resume then completes.

## Related

- [BUG-007](BUG-007-after-an-interrupted-recording-the-site-can-never-record-in.md): what the site meets when it films again
- [BUG-034](BUG-034-the-300-calls-per-15-minutes-limit-on-all-of-api-cuts-off-a.md): a request limit that looks like a dropped connection
