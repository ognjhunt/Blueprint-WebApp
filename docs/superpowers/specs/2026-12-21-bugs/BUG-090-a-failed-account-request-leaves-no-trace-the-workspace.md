# BUG-090: A failed account request leaves no trace: the workspace routes answer 500 and log nothing

- **Severity:** P3
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Any unexpected failure in `/api/workspace/**` (sign-up, posting while signed in, withdrawing, preferences, "Your jobs") answers "Your account could not be updated. Please try again." and drops the error. With the request line missing too (BUG-032), the operator has nothing at all.

## What should happen

The app's error handler keeps "the cause … in the log below" (server/index.ts:387-389) while hiding it from the browser; this wrapper takes its place and keeps only the hiding.

## Cause

The wrapper never calls `next(error)` or the logger, though the file imports it.

Where: server/routes/workspace.ts:60-81 (`handle`)

## When it happens

A Firestore outage, a missing index, or a bug in any of these routes.

## Evidence

`npx vitest run repro/08-security-platform/workspace500`: the account read throws "14 UNAVAILABLE" → `status 500 {"error":"Your account could not be updated. Please try again."} | log lines: 0`.

Existing guards and tests looked at: no logger call in the wrapper; the 5xx rate alert fires only at 10 in 5 minutes and names a path, not a cause.

## Proposed fix

`if (status >= 500) logger.error({ err: error, path: privateWorkLogPath(req.originalUrl) }, "Workspace request failed")`. Trap: use `err`, not `error` (BUG-033). The message is also wrong for a failed read ("could not be updated"); say "We could not do that just now. Please try again."

## Acceptance checks

- [ ] A thrown store error writes one error line with its message and stack
- [ ] A 4xx refusal writes none
- [ ] The browser still never sees the cause.

## Related

- [BUG-033](BUG-033-every-error-logged-as-error-prints-error-the-cause-of-a.md): use the key `err`
- [BUG-032](BUG-032-almost-no-api-request-is-logged-and-5xx-answers-are-not.md): the request line is missing too
