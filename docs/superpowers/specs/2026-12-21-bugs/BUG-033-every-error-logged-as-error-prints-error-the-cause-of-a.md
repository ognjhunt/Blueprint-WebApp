# BUG-033: Every error logged as `{ error }` prints `"error":{}`: the cause of a failure is thrown away

- **Severity:** P2
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

In production a failed read logs `{"level":40,…,"error":{},"msg":"Could not list the public live jobs"}`. Name, message, code and stack are lost, so an operator cannot tell a missing index from a permission error from a bug.

## What should happen

The lines exist to record the cause ("the cause stays in the log below", server/index.ts:350); the few callers that use `err` get it.

## Cause

Pino serialises Error objects only under the key `err` (its default serializer). Error's own fields are not enumerable, so under any other key JSON gives `{}`. The code base uses `error` almost everywhere.

Where: server/logger.ts:42-66 (no `serializers`), and its callers: ~200 `logger.warn/error({ error …` lines across server/ (for example server/routes/public-live-jobs.ts, server/routes/health.ts "Readiness check failed", server/utils/slack.ts, server/utils/rate-limit-redis.ts, every route's catch)

## When it happens

Any caught exception in production.

## Evidence

`repro/08-security-platform/server.sh repro/08-security-platform/leak5xx.mjs` first version; server.log line: `"error":{},"msg":"Could not list the public live jobs"` (the real cause was a missing Firestore client).

Existing guards and tests looked at: pino-pretty in development hides nothing extra; no formatter, mixin or child serializer is set anywhere (`grep -rn serializers server` is empty).

## Proposed fix

`serializers: { err: pino.stdSerializers.err, error: pino.stdSerializers.err }` in logger.ts (one line). stdSerializers.err passes non-Error values through, so `error: "text"` callers keep working. Trap: messages now reach the log; some provider errors embed request config or an address, so keep the REDACTED_FIELDS `error.config.headers.*` paths (they are already written for the `error` key, which shows the intent) and check that no thrown message carries contact details.

## Acceptance checks

- [ ] `logger.warn({ error: new Error("boom") })` writes `error.message` "boom" and a stack
- [ ] A string under `error` is written unchanged
- [ ] `error.config.headers.Authorization` is still `[REDACTED]`.

## Related

- [BUG-090](BUG-090-a-failed-account-request-leaves-no-trace-the-workspace.md): an error that is not logged at all
