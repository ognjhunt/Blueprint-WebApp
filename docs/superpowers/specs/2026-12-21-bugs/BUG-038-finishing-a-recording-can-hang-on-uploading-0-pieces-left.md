# BUG-038: Finishing a recording can hang on "Uploading — 0 pieces left" with no way on

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

After the last part is sent, `finish` reads a CSRF token before `parts/complete`. If that small request fails (connection drops at the end, 429, 5xx), `getCsrfToken` throws, `finish` rejects unhandled, and the page stays on "Uploading — 0 pieces left. Keep this page open until it says saved." for ever. No Resume button, no error. All bytes are on the server but the video is never composed, so the site waits for nothing; a reload then hits the second-take conflict above.

## What should happen

The same recoverable state every other failure of this step has ("We could not finish your upload. What we have is saved — press resume to retry.").

## Cause

Only the `fetch` promise has a `.catch`; its arguments are awaited before it exists.

Where: client/src/components/site/CaptureRecorder.tsx:375-397 (`await withCsrfHeader(...)` at 380 is evaluated outside the `fetch(...).catch`)

## When it happens

This page does not warm the token, so the first CSRF read of a filming session is exactly this one. Network loss in that moment. Plausible on the same weak connections the recorder is built for.

## Evidence

`repro/09-client-posting/recorder.repro.tsx` test D. Output: `D: Uploading — 0 pieces left. Keep this page open until it says saved. | buttons [] | calls [ 'PUT parts/0?extension=mp4' ] | rejection TypeError: Failed to fetch`

Existing guards and tests looked at: `client/src/lib/csrf.ts` throws on non-OK and network errors; `parts/complete` checks App Check only, not CSRF (server/routes.ts:91 mounts the router without `csrfProtection`, server/routes/self-capture-uploads.ts:1163), so the read that can hang the page is not even needed by the server.

## Proposed fix

Wrap header building and the fetch in one try/catch that leads to the existing recoverable failure. Alternative: drop the CSRF header from this call, since the route does not check it (the other two sends, app check, never reject).

## Acceptance checks

- [ ] `/api/csrf` failing once at the end shows "Resume upload".
- [ ] Pressing it sends `parts/complete` once and shows "Saved.".
- [ ] No unhandled rejection.

## Related

- [BUG-097](BUG-097-two-quick-presses-of-finish-save-the-film-without-its-last.md): the end of a recording
