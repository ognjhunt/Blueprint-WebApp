# BUG-047: One failed background refresh removes the Account settings forms and loses what was being typed

- **Severity:** P2 (silent loss of typed edits on a settings page after one short server or network failure)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The workspace is read again every 30 seconds. If one of those reads fails (and its one retry), React Query sets `error` while it still holds the last good data. `Frame` checks `error` first, so it unmounts every form on the page and draws the error with "Try again". When the next read succeeds the forms are mounted afresh from the server's values. Everything typed and not yet saved is gone. The same happens right after a successful save when the refresh that follows fails: "Saved." is replaced with an error.

## What should happen

A page that already has data keeps showing it; the error screen is for a first read that failed. Other pages in the same app keep the draft through this (`PilotOfferSettings` and `PastDeploymentsSettings` hold the draft outside the framed part).

## Cause

`query.error` is used as "nothing to show", but React Query v5 keeps `data` when a refetch fails; the right test is `query.isLoadingError` (or `error && !data`).

Where: client/src/components/workspace/WorkspaceUI.tsx:54 and :94 (`Frame` draws `query.error ? alert : children`); client/src/lib/workspace.ts:49-54 (`refetchInterval` 30 s, one retry); client/src/pages/workspace/Settings.tsx (the forms keep their text in the inputs or in local state)

## When it happens

Stay on /settings longer than 30 seconds with an unsaved edit while the server restarts (a deploy), answers 5xx, or the laptop changes network. Two failed reads are enough. A 4xx also stops the polling.

## Evidence

`repro/10-client-company-shell/run.sh settings-lost`: types "Ana Maria Lopez", then the poll answers 502, 502, then 200
```
reads 200,502,502 -> page: "Bad gateway Try again", form on page: false
after next good poll: name field = "Ana"
```

Existing guards and tests looked at: client/tests/pages/WorkspaceOverviewHeld.test.tsx:106 pins the error for a 403 with no data, which the fix keeps. No test covers a failed refetch with data.

## Proposed fix

In `Frame`, draw the error only when there is no data (`query.isLoadingError`), otherwise keep the children, optionally with a quiet "Could not refresh" line. Keep the 401 and needs-setup handling: those should still replace the page. Same pattern to correct in client/src/pages/AdminJobConsole.tsx (`JobPage`: `if (detail.error) return …` after a refresh drops the hold form's text).

## Acceptance checks

- [ ] With data loaded and text typed in the account form, a failed poll leaves the form and its text on the page.
- [ ] A first read that fails still shows the error and "Try again".
- [ ] A 401 on a refresh still leads to signing in.

## Related

- [BUG-117](BUG-117-edits-typed-while-past-deployments-is-saving-disappear-under.md): typed edits lost another way
- [BUG-040](BUG-040-one-failed-read-of-the-link-leaves-a-good-job-page-saying.md): one failed read replacing a good page
