# BUG-048: On and after 1 January every page built in the old year is redrawn from scratch, and the start form loses what was typed

- **Severity:** P2 (brings back a fixed bug on the main form for every visitor on a slow load, until the next build)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (component, and the built site in Chrome)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The public pages are built to HTML by `scripts/prerender.tsx`. The footer prints the build's year. In a new year the browser prints another year, React 18 finds different text, throws the prerendered page away and draws it again. On `/post`, words typed before the scripts ran are lost.

## What should happen

The year must not break taking up the page. Keeping what is typed before the scripts run is pinned for the start form: e2e/contact.spec.ts "what is typed before the page's script runs is kept and saved once it runs" (walk finding F1, 2026-12-02).

## Cause

A time-dependent value drawn in the first render of a hydrated page.

Where: client/src/components/site/MinimalSiteLayout.tsx:117 (`© {new Date().getFullYear()}`), adopted by `hydrateRoot` in client/src/main.tsx

## When it happens

A build made in 2026 and visited from 1 January 2027 (11 days from now) until the next deploy; also for some hours each New Year for visitors whose local year differs from the build's (UTC).

## Evidence

`repro/10-client-company-shell/run.sh footer-year`, and in Chrome with the built site and the browser's clock moved: `node repro/10-client-company-shell/browser.mjs year`
```
year /post on 2026-12-31 | once ready "Pack 400 orders a day" | redrawn 0
year /post on 2027-01-02 | once ready ""                       | redrawn 2
```

Existing guards and tests looked at: main.tsx's comment says "A mismatch is not fatal: React redraws the page on the client", which accepts a redraw in general, not lost typing (F1). No decision on the year.

## Proposed fix

`suppressHydrationWarning` on that `<small>` (React then keeps the prerendered text and does not redraw), or a year fixed at build time. client/src/components/blueprint/app/AppShell.tsx:242 has the same line but is not prerendered.

## Acceptance checks

- [ ] Hydrating HTML built in 2026 with the clock in 2027 reports no recoverable error.
- [ ] The F1 e2e test passes with the browser's clock set to the next year.

## Related

- [BUG-011](BUG-011-words-typed-in-the-home-pages-job-box-before-the-scripts-run.md): another way the page loses early typing
- [BUG-115](BUG-115-with-reduce-motion-on-the-example-controls-are-wrong-after.md): another redraw
