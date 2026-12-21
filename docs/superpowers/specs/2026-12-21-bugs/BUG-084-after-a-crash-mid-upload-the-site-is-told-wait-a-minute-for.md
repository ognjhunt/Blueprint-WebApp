# BUG-084: After a crash mid-upload the site is told "Wait a minute" for up to an hour

- **Severity:** P3
- **Area:** Video capture and Pipeline delivery
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

If the server stops while a video is being written, its reservation stays for an hour. Each new try, after the whole video has been sent again, gets 409 "Another upload for this job is still in progress. Wait a minute, then check this page."

## What should happen

Say when to try again, or renew a short reservation while the write runs.

## Cause

A fixed one-hour lease with no heartbeat, a sentence that does not read the expiry, and a check made only after the upload is received.

Where: server/routes/self-capture-uploads.ts:965 and :1214; server/utils/websiteBrowserPending.ts:84 (`WRITE_RESERVATION_MS` = 1 hour)

## When it happens

A deploy or restart during a storage write, then a retry within the hour.

## Evidence

`repro/06-capture-website-pipeline/reservation-messages.repro.ts`, "C12" (the real `reserveBrowserUpload` taken and not released, as a crash leaves it)
```
same .mov again +2 min / +30 min / +59 min: 409 capture_delivery_held "... Wait a minute, then check this page."
same .mov again +61 min: 201
```

Existing guards and tests looked at: Every handled error releases the reservation in `finally`; only a dead process leaves it.

## Proposed fix

Use a lease of a few minutes renewed during the write, or return `Retry-After` and the real time. Check the reservation before receiving the body.

## Acceptance checks

- [ ] After a crash, a new upload is accepted within a few minutes.
- [ ] Two live writers still cannot both hold the reservation.
- [ ] The refusal names a time that is true.
