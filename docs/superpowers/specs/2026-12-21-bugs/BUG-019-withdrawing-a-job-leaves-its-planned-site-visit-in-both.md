# BUG-019: Withdrawing a job leaves its planned site visit in both calendars, tells nobody, and blocks both sides from cancelling it

- **Severity:** P2
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`
- **Owner decision needed:** does withdrawing a job cancel a visit that is already planned?

## What happens

A site with a confirmed visit withdraws its job. The visit record stays `confirmed`, no CANCEL is sent, and the reminder and question stop silently. The one email the company gets says the job "is no longer listed in Find jobs" and to delete saved copies; it does not mention the visit. Afterwards neither side can cancel through Fullshift. A company's people may still travel to the site.

## What should happen

Cancelling a visit clears both calendars (decision 2026-12-08), and visits stand only while "the job [is] not withdrawn" (same entry). I found no recorded decision on what withdrawal does to a planned visit; the owner may prefer that a met pair keep their visit, in which case cancelling must stay possible. Either answer needs a change.

## Cause

Withdrawal ends the visit's machinery (`withdrawn` checks) without ending the visit.

Where: server/utils/websiteCaptureWithdrawal.ts:88-125 (never reads introductions or visits); server/utils/withdrawalCompanyNotice.ts:33-41 (words); server/utils/siteVisit.ts:289 (`transact` refuses every action on a withdrawn job), 611 (queued visit emails dropped); server/routes/site-task-brief.ts:162-165 (the site's visit route is refused before it runs)

## When it happens

Site and company have met, a visit is confirmed for a later day, the site withdraws its job. Rare, but the cost is a wasted trip and a wrong calendar for real people.

## Evidence

`repro/02-site-job-page/visit.repro.ts` (V-F), through the real `recordWebsiteCaptureWithdrawal`. Output: `withdrawal: true`; `visit after: confirmed 2027-01-06T16:00:00.000Z`; new outbox rows: one, `to=company "A job you were sent has been withdrawn" ics=none`; `site cancels: { ok: false, reason: 'withdrawn' } | company cancels: { ok: false, reason: 'withdrawn' }`.

Existing guards and tests looked at: the sweep and dispatch checks stop reminders for a withdrawn job, as pinned. Decision "after a site withdraws nothing new is queued" (owner-decisions.md, 2026-12-09 list) is about the end questions, not a planned visit.

## Proposed fix

In the withdrawal transaction, for each introduction with a confirmed future visit, set the visit cancelled by the site and queue its CANCEL to both sides, and let `siteVisitEmailIsCurrent` pass that row on a withdrawn job. Reads must precede writes in that transaction, and introductions are not read there today. Smaller alternative: allow `cancelVisit` on a withdrawn job (service and the site route's guard) and add one line about the visit to the company's notice. Trap: site-visit.test.ts:73 pins that proposing on a withdrawn job is refused and sends nothing.

## Acceptance checks

- [ ] Withdrawing a job with a confirmed future visit sends both sides METHOD:CANCEL with the visit's UID.
- [ ] The visit is no longer `confirmed` afterwards.
- [ ] A withdrawn job still cannot get a new visit.
- [ ] A job with no visit withdraws exactly as before.

## Related

- [BUG-017](BUG-017-after-change-time-on-a-confirmed-visit-nobody-is-told-the.md): the calendar cancellation
- [BUG-018](BUG-018-cancelling-a-visit-and-recording-a-new-one-within-about-a.md): the calendar cancellation
