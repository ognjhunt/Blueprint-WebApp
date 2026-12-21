# BUG-093: Pressing "Finish" when the job no longer takes video replaces the reason with a Resume button

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

(a) a 409 on the last part sets the real reason, then `finish` overwrites it at once with "Some of your video has not uploaded yet. Press resume to finish sending it." (b) A refusal that can never succeed, 404 (link expired), 413 `part_too_large`, 415 (not a video), is retried 4 times and then called "Your connection dropped…press resume". The server's sentences ("This job link is not valid or has expired.", "Reload the page and try again.") are never shown.

## What should happen

Show the server's refusal and stop, as `uploadSelfCaptureVideo` does for the file upload (`final: true`).

## Cause

`drainQueue` returns nothing, so `finish` infers from the queue; only 409 is read from the response.

Where: client/src/components/site/CaptureRecorder.tsx:365-372 (`queueRef.current.length` → "Some of your video has not uploaded yet"), 218-226 (every non-409 refusal is "Your connection dropped")

## When it happens

Withdrawal or conflict during a short recording (one part, sent at Finish); a link that expires while filming.

## Evidence

`repro/09-client-posting/recorder.repro.tsx` tests C and H. Output: `C: Some of your video has not uploaded yet. Press resume to finish sending it. [ 'Resume upload' ]`; `H: Your connection dropped. What has uploaded is saved — press resume to send the rest. [ 'Resume upload' ] 4`

Existing guards and tests looked at: route statuses in server/routes/self-capture-uploads.ts:858-900, 1082-1160.

## Proposed fix

`drainQueue` returns `"done" | "refused" | "unsent"`; 4xx other than 408/429 is `refused` with the server's `error`; `finish` returns on `refused` without touching the state.

## Acceptance checks

- [ ] 409 on Finish keeps the server's sentence.
- [ ] 404 is not retried and shows the expired-link sentence.
- [ ] 503 and network errors still retry and offer Resume.
