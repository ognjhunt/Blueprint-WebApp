# BUG-101: "Reword your job" never says why the server refused the words

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Every refusal of `/confirm` reads "Your job could not be saved. Try again.", also the ones that can never succeed on a retry: the scope is locked by an agreement (409 `pilot_scope_locked`), the link is not the owner's or has expired. The site presses the same button again and again.

## What should happen

The server's own sentence, as the sibling form on the same route family shows it (SuccessRule.tsx, FinalTerms.tsx `postSiteFinalTerms`).

## Cause

The response body is dropped.

Where: client/src/components/site/DescribedJob.tsx:638-650 (`if (!response.ok) throw new Error()`), used at 607 and by "Change my job description" (SelfCaptureUpload.tsx:1023)

## When it happens

Changing the description after agreeing terms or a pilot scope; an expired link.

## Evidence

`repro/09-client-posting/companies.repro.tsx` test W1. Output for a 409 with a message: `W1: Your job could not be saved. Try again.`

Existing guards and tests looked at: the settings block does not hide this editor when the scope is locked.

## Proposed fix

Read `error` from the body when it is a string, else the present line.

## Acceptance checks

- [ ] A 409 shows the server's sentence.
- [ ] A network failure shows the present line and keeps the text.

## Related

- [BUG-098](BUG-098-the-reword-box-stays-empty-when-the-jobs-status-arrives.md): the same reword box
