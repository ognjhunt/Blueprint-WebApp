# BUG-032: Almost no API request is logged, and 5xx answers are not counted, because the log line tests the stripped path

- **Severity:** P2
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Every request answered inside a router mounted with `app.use("/api/…", router)` (all of them except `/api/csrf`, the Resend webhook, requests that fall through to 404, and requests that end in the error handler) writes no request line, is not counted in `errorCount` (`/health/status` errorRate reads near 0% during an outage), and never logs "Slow request detected". A 503 from `/api/public/live-jobs` and a 404 from `/api/site-visit/…` left no request line at all; `/api/csrf` and `/api/nothing-here` did.

## What should happen

The middleware exists to write one structured line per API request (level by status), count 5xx and warn on requests over 5 s; the Slack alert tells the operator to "Check the Render logs (level=error …)", where there is nothing.

## Cause

At "finish" `req.path` is relative to the mount (`/TOKEN`), so the `/api` test fails and the function returns before counting or logging.

Where: server/index.ts:325-375 (`res.on("finish")`: `if (!req.path.startsWith("/api") && !req.path.startsWith("/health")) return;`)

## When it happens

Every normal API call in production.

## Evidence

`repro/08-security-platform/finish.ts` (Express alone: `finish path= /TOKEN originalUrl= /api/site-visit/TOKEN baseUrl= /api/site-visit`) and the real server: driver asked `/api/csrf` 200, `/api/public/live-jobs` 503, `/api/site-visit/abc.def` 404, `/api/nothing-here` 404; server.log holds request lines only for `/api/csrf` and `/api/nothing-here`.

Existing guards and tests looked at: Express restores the URL only through `next()`; no other request logger exists (grep pino-http/morgan: none).

## Proposed fix

Use the path captured at the start of the request (read SEC-02 (held privately) first). Trap: logs will grow from almost nothing to every API call, and three signed-link prefixes are missing from the redaction list; add them first.

## Acceptance checks

- [ ] A 200, a 404 and a 503 answered by a mounted router each write exactly one request line with the full `/api/...` path
- [ ] A mounted 503 raises errorCount by one
- [ ] `/api/site-visit/<token>`, `/api/company-application/decide/<token>` and `/api/company-application/status/<token>` are logged as `[link]`.

## Related

- SEC-02 (held privately): read it before changing this
