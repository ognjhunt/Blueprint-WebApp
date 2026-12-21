# BUG-083: A finished upload is reported as "we could not confirm that processing started" when only releasing its reservation fails

- **Severity:** P3
- **Area:** Video capture and Pipeline delivery
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The video is stored, published and `processing_ready`, but one failed Firestore write while releasing the reservation turns the answer into 502 "Your video is saved. We could not confirm that processing started."

## What should happen

`parts/complete` and the internal test path release only in `finally` with a caught error, so they answer with the real outcome.

## Cause

An extra awaited release in the success path of the single upload.

Where: server/routes/self-capture-uploads.ts:993 (release awaited inside the `try`, after the finish succeeded) and :996-1000

## When it happens

A transient Firestore error at that one write.

## Evidence

`repro/06-capture-website-pipeline/reservation-messages.repro.ts`, "C24"
```
POST, release fails once 502 "Your video is saved. We could not confirm that processing started. ..." processingRetryAvailable:false
session {"delivery":"published"}   GET {"state":"ready","uploadState":"processing_ready"}
```

Existing guards and tests looked at: The page's next status read is right, so the harm is one wrong message.

## Proposed fix

Keep the early release (the comment wants the claim gone before the answer) but catch and log its error.

## Acceptance checks

- [ ] With release failing once, the POST answers 201 and `processing_ready`.
- [ ] The reservation is still released before the response in the normal case.
