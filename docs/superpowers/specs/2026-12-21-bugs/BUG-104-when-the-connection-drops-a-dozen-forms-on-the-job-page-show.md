# BUG-104: When the connection drops, a dozen forms on the job page show the browser's own words ("Failed to fetch", "Load failed")

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Offline, "Save" and "Yes, stop using my video" answer "Failed to fetch" ("Load failed" on an iPhone); with the token route failing, "Failed to fetch CSRF token (503)". The written sentences for these cases ("Your dates could not be saved. Try again shortly.", "We could not record your withdrawal. Nothing changed. Try again shortly.") are never shown, because a network error always has a message.

## What should happen

The written sentence. `friendlyAuthError` in client/src/lib/siteClaim.ts already treats a `TypeError` this way, and FinalTerms.tsx, SiteVisit.tsx and RewordForm use a plain `catch`.

## Cause

One `catch` serves the server's sentence (thrown as an Error) and transport errors.

Where: `setError(cause instanceof Error && cause.message ? cause.message : …)` in client/src/components/site/DescribedJob.tsx:327, JobDatesFields.tsx:73, JobFacts.tsx:148, OpenTo.tsx:35, OwnerRecordingWithdrawal.tsx:137, RobotPreferenceTiles.tsx:82, SiteAnswer.tsx:478, 562, 843, SuccessRule.tsx:65, SuccessThresholds.tsx:48, TaskClarification.tsx:62, TaskDestinationChoice.tsx:58, TaskTargetChoice.tsx:42, TextAlertsRow.tsx:48, WeRead.tsx:49; client/src/pages/SelfCaptureUpload.tsx:275, 464, 1136; also `client/src/lib/csrf.ts:13` ("Failed to fetch CSRF token (503)")

## When it happens

A weak connection in a warehouse; common.

## Evidence

`repro/09-client-posting/review.repro.tsx` test N1. Output: `N1: ['Failed to fetch', 'Failed to fetch']`

Existing guards and tests looked at: no global fetch wrapper turns these into sentences.

## Proposed fix

One helper, e.g. `messageOf(cause, fallback)`, that returns the message only for an error class the forms throw themselves; make `csrf.ts` throw a class the helper does not show. Trap: the withdrawal's fallback says "Nothing changed", which is not known after a lost answer.

## Acceptance checks

- [ ] Each listed form shows its own sentence when `fetch` rejects with a TypeError.
- [ ] A refusal with an `error` string still shows the server's words.
