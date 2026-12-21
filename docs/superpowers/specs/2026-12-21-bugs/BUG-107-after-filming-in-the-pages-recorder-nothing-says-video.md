# BUG-107: After filming in the page's recorder nothing says "Video received."

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the page is real; the recorder is stood in for by a button that calls `onSaved`)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

On a described job with a first look, choosing a file shows "Video received." and moves the focus to it. Filming the same job in the recorder ends on the job page with no word that the film arrived, and the focus falls to the page's body, so a screen reader says nothing.

## What should happen

"A video this page just sent: said once, here, even where the job's first look came before it" (comment at line 889).

## Cause

The recorder's path was not given the two calls.

Where: client/src/pages/SelfCaptureUpload.tsx:1616 (`onSaved={() => setUpload({ status: "done" })}`) against 697 (`send` also calls `receivedLine.arm(); setVideoJustSent(true)`)

## When it happens

Every film made with the recorder on a job whose first look came first, the usual order since 2026-12-02.

## Evidence

`repro/09-client-posting/run.sh recorder-received`. Output: `RV recorder | 'Video received.' shown: false | focus: BODY`, `RV file | 'Video received.' shown: true | focus: job-video-received`

Existing guards and tests looked at: the job page says "We're watching your video." only once a later status read brings that state.

## Proposed fix

One function for both paths that arms the focus, sets the flag and sets the upload.

## Acceptance checks

- [ ] The recorder's end shows the line and focuses it.
- [ ] The file path is unchanged.
