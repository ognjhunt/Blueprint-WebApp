# BUG-106: An offer that could be accepted again has no button until the page is reloaded

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site presses "Agree to meet"; the server records it but the meeting is not made, for a reason that may be tried again. The page is read again and now says `retry: true`, for which the card is meant to offer the same button. Because this visit's own press is remembered for good, the card keeps "This could not go ahead. See Applicants." with no button. In the same way "Agreed to meet. We are emailing you both…" stays after the server gives the date.

## What should happen

"An introduction cancelled for a reason it may be made again after: its line, and the same button again." (comment in `cardOf`; pinned for a fresh page in client/tests/components/PilotOffers.test.tsx:279-294).

## Cause

The local result never gives way to a newer server state.

Where: client/src/components/site/PilotOffers.tsx:154-178 (`cardOf`: `pressed` always wins, `again = !pressed && …`)

## When it happens

A press that ends in a retryable refusal while the site stays on the page. Rare.

## Evidence

`repro/09-client-posting/review.repro.tsx` test O1. Output: `O1 same page: This could not go ahead. See Applicants. | buttons: ['North Robotics']`, `O1 after a reload: … | buttons: ['North Robotics', 'Agree to meet']`

Existing guards and tests looked at: `accepted` is never cleared; `CompanyEntries` clears its own `requested` when the server catches up (SiteAnswer.tsx:636-642).

## Proposed fix

Drop `accepted[offerRef]` once the server's request for that offer is `confirmed` or `refused`.

## Acceptance checks

- [ ] O1 shows "Agree to meet" after the re-read.
- [ ] Between the press and the re-read the card shows the press's result.
