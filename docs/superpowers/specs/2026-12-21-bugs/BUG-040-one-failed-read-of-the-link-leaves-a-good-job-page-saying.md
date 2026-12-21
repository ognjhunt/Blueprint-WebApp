# BUG-040: One failed read of the link leaves a good job page saying "This link doesn't work anymore" until a reload

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`GET /api/self-capture/uploads/:token/status` is read once per page load. A network blip, 429 or 503 is stored as `{status:"invalid"}` and never read again, although the job's own status goes on polling and answering. On a job with a video the page then has the heading "This link doesn't work anymore" and "Email me a new link", with the way to stop using the video, "Send a new video" and Job settings gone. On a described job the page looks right but Job settings and Your jobs are missing, and "Add a video" opens "This link doesn't work anymore".

## What should happen

Only a refusal (404) means a dead link. The sibling status poll separates "refused" (4xx) from "failed on our side" and retries (SelfCaptureUpload.tsx:731-745); the server's 503 body says `retryAllowed: true`.

## Cause

No split between refused and failed, and no retry.

Where: client/src/pages/SelfCaptureUpload.tsx:589-661 (one read, every non-OK or thrown answer → `invalid`), 1196 (`settingsOpen`), 1084, 1105, 1502-1526, 1736, 1830; server/routes/self-capture-uploads.ts:553-565 (503 with `retryAllowed: true`)

## When it happens

One dropped request while the page opens on a phone; a deploy or cold start answering 503. Occasional, on every kind of job page.

## Evidence

`repro/09-client-posting/jobpage.repro.tsx` tests P2 (first link read 503, every later read good, 5 minutes pass). Output: `P2 job with a received video | h1: This link doesn't work anymore | … settings: false | link reads: 1`; `P2 after Add a video | ‹ Back to my jobThis link doesn't work anymoreYour job is saved.We could not check this upload right now. Keep your original video and try again shortly.Email me a new link | link reads: 1`

Existing guards and tests looked at: SelfCaptureUpload.earlyReads.test.tsx:157-187 pins the sentence for each failure and exactly one read at the moment it fails (its fake timers do not advance, so a later retry keeps it green); nothing pins the heading for a 5xx.

## Proposed fix

Add `{status:"unreachable"}` for network errors, 5xx and 429: heading "Your job", the sentence, a "Try again" button, and an automatic re-read with the next status poll. Keep `invalid` for 4xx refusals.

## Acceptance checks

- [ ] 503 then 200 shows the normal page without a reload.
- [ ] While failing, the heading is not "This link doesn't work anymore" and no new link is offered.
- [ ] 404 is unchanged.
- [ ] Withdrawal stays reachable on a job with a video once the read succeeds.

## Related

- [BUG-047](BUG-047-one-failed-background-refresh-removes-the-account-settings.md): one failed read replacing a good page
