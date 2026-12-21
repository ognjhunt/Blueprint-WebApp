# BUG-018: Cancelling a visit and recording a new one within about a minute drops the calendar cancellation for the old one

- **Severity:** P2
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the dispatch check on the queued rows; the pump itself was not run)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Cancel queues two METHOD:CANCEL emails at revision n. If either side proposes or records a new visit before they are dispatched, the visit is at n+1 and the check calls both stale, so they are not sent. The new visit has a new UID, so both calendars end up with the old event and the new one.

## What should happen

The check exists so "a time that changed or was cancelled since is never sent as the old one". A cancellation of an ended visit stays true whatever comes after it. Decision 2026-12-08: "cancel on cancel".

## Cause

One rule ("row revision equals the visit's revision") is applied to every visit email, though a CANCEL belongs to a finished UID.

Where: server/utils/siteVisit.ts:603-614 (`siteVisitEmailIsCurrent`), 351-355 (`newVisit`); dispatch check at server/utils/captureOutbox.ts:640

## When it happens

Press "Cancel visit", then "We already agreed a time" within the outbox pump's interval (60 s; the visit routes do not start a delivery), or at any time while a failed send waits for its retry. Cancel-then-record is a natural way to move a visit.

## Evidence

`repro/02-site-job-page/visit.repro.ts` (V-B). Output: `cancels current before the new visit: [ true, true ]`; `40 s later, after the new time was recorded: [ false, false ]`; rows: CANCEL `visit-f82588ce` x2, then REQUEST `visit-5adf7c1e` x2.

Existing guards and tests looked at: the same function also drops a queued CANCEL when the job is withdrawn meanwhile (see BUG-019). The REQUEST rows are rightly dropped when the time changed.

## Proposed fix

Let a cancellation row pass once its revision is at or below the visit's, by naming it in the idempotency key or on the row, and check it against history or the visit number rather than the current revision. Trap: site-visit.test.ts:276 pins that the check refuses a stale revision, a cancelled visit and a withdrawn job; keep that for confirmations, reminders and questions. Order also matters: the CANCEL should not be sent after a REQUEST with the same UID.

## Acceptance checks

- [ ] Cancel, record a new time at once, then dispatch: both CANCELs for the old UID and both REQUESTs for the new one are sent.
- [ ] A confirmation whose time has changed since is still not sent.
- [ ] A reminder for a cancelled visit is still not sent.

## Related

- [BUG-017](BUG-017-after-change-time-on-a-confirmed-visit-nobody-is-told-the.md): the calendar cancellation
- [BUG-019](BUG-019-withdrawing-a-job-leaves-its-planned-site-visit-in-both.md): the calendar cancellation
