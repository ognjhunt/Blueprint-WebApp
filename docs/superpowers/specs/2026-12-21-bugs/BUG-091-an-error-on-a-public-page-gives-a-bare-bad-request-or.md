# BUG-091: An error on a public page gives a bare "Bad Request" or "Internal Server Error" page, outside the site's own error handling

- **Severity:** P3
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

An error handler only sees errors from routes registered before it. `/jobs/%E0%A4%A` (an address cut off in the middle of a letter, as a mail client can do) answers Express's own unstyled page `<pre>Bad Request</pre>` with no way back to the site, and the log holds a plain stack trace instead of a structured line. The same would happen for any unexpected throw in the public pages.

## What should happen

A person gets the site's not-found page, as `/%E0%A4%A` does on every other path (404 with the app page).

## Cause

Order of registration.

Where: server/index.ts:385 (`app.use((err, …))` is registered right after registerRoutes and before publicJobPagesRouter, the sitemap, the redirects and `serveStatic`)

## When it happens

A broken percent-encoded job link.

## Evidence

`repro/08-security-platform/server.sh repro/08-security-platform/badbody.mjs`: `malformed job page: 400 type=text/html … body=<!DOCTYPE html> … <pre>Bad Request</pre>`; compare `malformed url page: 404 … cache=no-cache body=<!doctype html> <html lang="en" data-surface="light">…`. server.log: `URIError: Failed to decode param '%E0%A4%A'`.

Existing guards and tests looked at: publicJobPagesRouter catches its own read failures and falls through to the app page, so today only a decode error or a throw in serving a file gets here.

## Proposed fix

Move the handler after `serveStatic`/`setupVite`, and for a GET that accepts HTML send the app page with the status instead of JSON. Trap: Vite's dev middleware adds its own error handling; keep the order the same in both modes.

## Acceptance checks

- [ ] `/jobs/%E0%A4%A` answers 404 with the site's page
- [ ] An API error still answers JSON
- [ ] A throw while sending a page writes one structured error line.

## Related

- SEC-20 (held privately): read it before changing this
