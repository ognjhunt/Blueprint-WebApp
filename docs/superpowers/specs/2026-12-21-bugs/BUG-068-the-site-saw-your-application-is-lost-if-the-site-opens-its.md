# BUG-068: "The site saw your application" is lost if the site opens its page while the job is briefly unlisted

- **Severity:** P3
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

When the job is not listed at the moment the site opens its page (for example an operator hold), no application is recorded as seen, but the job's "unseen" marker is removed. When the job is listed again, later page opens find no marker. Unless another company applies later and sets the marker again, those companies never get the email and their page never says "Seen".

## What should happen

Owner decision 2026-12-07, in the file header: the company is told once per application that the site opened its page. The marker should last until that is recorded.

## Cause

"nothing recorded because the job is unlisted" and "everything recorded" end in the same delete.

Where: server/utils/siteSawApplication.ts (`recordOnce`: `access.listed ? ... : []`, then the unconditional delete of `application_unseen`)

## When it happens

An application arrives, the job goes on hold, the site opens its page, the hold is lifted. Rare.

## Evidence

`repro/02-site-job-page/small.repro.ts` (SAW-1; `teamJobAccess` is mocked, so the hold is simulated by `listed: false`). Output: `unlisted read: marker: undefined`, answer without `siteSeenAtIso`; `listed again, site reads again`: still without it; `control, listed all along: siteSeenAtIso: '2026-12-21T21:14:55.312Z'`

Existing guards and tests looked at: withdrawn, revoked and internal test jobs return before the transaction and keep the marker. A later application sets the marker again, and by the code the next read then records the earlier ones too.

## Proposed fix

Inside the transaction, return 0 without clearing the marker when `!access.listed`. Cost: one extra transaction per status read while the job is on hold, since the marker stays.

## Acceptance checks

- [ ] An unlisted read leaves the marker and writes nothing.
- [ ] The first read after relisting records the application and queues its one email.
- [ ] A listed read still clears the marker.
