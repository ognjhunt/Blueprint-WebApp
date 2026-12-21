# BUG-049: When a page's code cannot be loaded, the visitor gets a blank white page

- **Severity:** P2 (total loss of the page on the public funnel; needs a deploy during the visit or a dropped connection)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (component, and the built site in Chrome)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Each page is a lazy chunk named by its content hash. If the import fails, React has no error boundary above the public routes, so it removes the whole tree and leaves an empty page. Two ways: (1) the home page is open, a deploy replaces the hashed files, and "Check my job" goes to /post in the page: the address changes and the screen is blank. (2) On a first load, the prerendered page is readable, its own chunk fails to download, and `mountApp` runs anyway and wipes the readable page.

## What should happen

A sentence and a way to reload, as every signed-in page already has (`ProtectedRoute.tsx` wraps its page in `ErrorBoundary` with "Something went wrong. Reload the page to try again."). In case 2 the readable page should stay.

## Cause

The error boundary sits inside `ProtectedRoute` only; nothing listens to `vite:preloadError` (dispatched by client/src/app/preloadInSlices.ts); the failed promise is memoized, so nothing retries.

Where: client/src/app/AppRoot.tsx:55-69 (`AppRoutes`: `Suspense`, no error boundary), client/src/app/routes.tsx:33-50 (`lazyRoute` keeps the rejected promise), client/src/main.tsx (`.catch(() => {}).then(mountApp)`)

## When it happens

(1) any tab opened before a deploy. The site is deployed several times on a busy day (see git log for 2026-12-21). A CDN that still holds the old file hides it. (2) a phone that loses its connection between the HTML and the chunk.

## Evidence

`repro/10-client-company-shell/run.sh stale-chunk`, and `node repro/10-client-company-shell/browser.mjs deploy`
```
home: "Could a robot do your job?"  root characters: 4094
after the press: /post | root HTML: ""
first load of /jobs, chunk fails: before mount "Prerendered Find jobs page…", after mount ""
Chrome: deploy | address /post | words on the page: 0 | UNCAUGHT Failed to fetch dynamically imported module: …/assets/PostJob-B2kBni1-.js
```

Existing guards and tests looked at: no test covers a failed route chunk; client/tests for `preloadInSlices` only check that the event is dispatched. No decision.

## Proposed fix

Put the existing `ErrorBoundary` with ProtectedRoute's fallback around `<Switch>` in `AppRoutes`. On `vite:preloadError`, reload once (guard with a sessionStorage flag so it cannot loop). In main.tsx, do not mount when the route's own chunk failed on a prerendered page. Trap: the words from the home box are in history state and an attached video is only in memory, so a reload keeps the words but not the video.

## Acceptance checks

- [ ] With the /post chunk returning 404, pressing "Check my job" ends on a working /post after one reload, or on a page that says what to do; never on an empty page.
- [ ] With a prerendered page's own chunk failing, its text stays on screen.
- [ ] A chunk that keeps failing does not reload more than once.
