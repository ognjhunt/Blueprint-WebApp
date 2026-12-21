# BUG-061: After "Wrong address? Change it", an email held back by the daily limits is not recorded as held, so the page offers a code that was never sent and nothing sends it later

- **Severity:** P3
- **Area:** Job intake and text rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site corrects a mistyped address to one that already had its two first emails today (its two earlier jobs), or on a day the overall limit is reached. No email goes. The page says "Changed. We email … now." and offers the 6-digit code field with no word that none was sent, and when the address is proven on another job this job's email is not released with the others.

## What should happen

The job reads as held. X2-2 (owner-approved 2026-11-30): "Its page then says so and offers no 6-digit code, since none was sent" (`firstEmailHeld`), and proving the address releases "the held first emails of its other unproven jobs". A job held at posting gets both.

## Cause

The change deletes `intake_message_suppression` (right for the old address) and ignores what `queueLinkEmail` returns, so a held email for the new address leaves no record.

Where: server/utils/siteLinkEmail.ts:186-206 (`changeJobContactEmail`), :81-96 (`queueLinkEmail`)

## When it happens

A poster with two earlier jobs that day mistypes the address on a third and corrects it.

## Evidence

`repro/01-intake/changed-address-held.repro.ts` — `npx vitest run repro/01-intake/changed-address-held`
```
answer: 200 {"ok":true,"sentTo":"site.owner@example.test"}
emails queued to the new address: 0
held record on the job: undefined | codes on the job: undefined
page: { proofCodeEntry: true, proofCodeHeld: undefined }
released when the address is proven elsewhere: 0
```

Existing guards and tests looked at: the route's answer is the same on purpose whether an email went or not; the held state on the page is a separate field and is shown for a job held at posting. "Email me a code" still works once the address is proven elsewhere, so the job is not stuck for good.

## Proposed fix

When `queueLinkEmail` returns false or throws after a change, record the suppression for the new address (`kind: "task_received"`, the reason admission gave) in the shape `releaseHeldFirstEmails` reads. Keep the route's answer as it is.

## Acceptance checks

- [ ] In the case above the job holds a suppression record and the status read says `proofCodeHeld: true`.
- [ ] Proving the address on another job queues this job's email with its code.
- [ ] A change whose email goes leaves no suppression record.
