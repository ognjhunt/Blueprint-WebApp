# BUG-121: "Sign in to Fleet" leads to the fleet only by email; Google and password go to the job pages, and the page is redrawn on arrival

- **Severity:** P3
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the redraw), code-reading (where Google and password lead)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`/sign-in?fleet=1` is titled "Sign in to Fleet" and offers Google and a password as on the plain page. Those go to /app or Find jobs. The fleet opens only from the emailed private link (`/your-jobs/<token>?fleet=1`), so a person who picks Google never gets there and is not told why. Also, `?fleet=1` and `?link=` are read in the first render of a prerendered page, so the page is thrown away and drawn again, and an email typed early is lost.

## What should happen

On the Fleet entry, only the way that leads to the fleet, or a line saying that the email link is that way.

## Cause

Commits 1473aba and 8840c53 changed the title and the email form for Fleet, not the other two ways or the first render.

Where: client/src/pages/Login.tsx:34 (`fleetEntry`), :243-262, client/src/contexts/AuthContext.tsx `resolveRedirectPath` (no fleet case); reached from client/src/components/site/SiteFleet.tsx:73 ("Sign in again to see your fleet")

## When it happens

A fleet link that has run out, then "Continue with Google".

## Evidence

`repro/10-client-company-shell/run.sh sign-in-hydrate`
```
""             | errors 0
"?fleet=1"     | errors 15 | redrawn true
"?link=abc123" | errors 3  | redrawn true | link button true
```

Existing guards and tests looked at: main.tsx accepts a redraw in general. No decision or test on Google from the Fleet entry.

## Proposed fix

Hide Google and the password on `fleetEntry`, and read the two parameters after the first draw (as `claimKey` in the same component is).

## Acceptance checks

- [ ] `/sign-in?fleet=1` offers nothing that ends outside the fleet without saying so.
- [ ] Hydrating `/sign-in?fleet=1` and `?link=…` reports no recoverable error.
