# BUG-111: Back to "Your jobs" leaves every "Open" button dead

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the back-forward cache is stood in for by a `pageshow` event with `persisted: true`)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site opens one job and comes back with Back. Browsers that keep the page (Safari, Chrome, Firefox) restore it as it was: the first button says "Opening…" and all are disabled until a reload.

## What should happen

The list works again. client/src/pages/CompanyJob.tsx:246-254 handles this case for its own page.

## Cause

A state that only a failed request resets.

Where: client/src/pages/YourJobs.tsx:42-52 (`opening` is never cleared after `window.location.assign`)

## When it happens

A site with two or more jobs looking at them in turn. Common for such a site; whether the page is kept is up to the browser.

## Evidence

`repro/09-client-posting/run.sh misc.repro`, test YJ1. Output: `YJ1 … after pageshow: [ 'Opening… disabled=true', 'Open disabled=true' ]`

Existing guards and tests looked at: no `pageshow` listener on the page; the page itself is not sent with `no-store`, only its API is.

## Proposed fix

On `pageshow` with `persisted`, clear `opening` (and read the list again).

## Acceptance checks

- [ ] After a restored page every "Open" is enabled.
- [ ] A double press still makes one request.

## Related

- [BUG-112](BUG-112-an-ended-your-jobs-link-says-could-not-be-opened-try-again.md): the same page
