# BUG-092: The page-speed check reports PASS when every page answers 500

- **Severity:** P3
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`npm run perf:pages` measures how fast an answer comes and never looks at what it was. A server that answers every address with an error passes, faster than a working one.

## What should happen

The status is read and printed in the table, but a page that did not load must not count as within budget.

## Cause

`status` is recorded and not used in `passed`.

Where: scripts/measure-page-load-performance.ts:341 (`passed: medianReadyMs <= args.budgetMs`), report at :234 and exit code at :383

## When it happens

Running it against a build that fails to start properly, a wrong port, or after a route was removed (its sample paths include addresses that no longer exist).

## Evidence

`repro/08-security-platform/perf500.sh` (a local server that answers 500 to everything): `PASS 158 routes measured; 0 over 500 ms.` exit 0.

Existing guards and tests looked at: not run in CI (package.json `perf:pages` only), so it misleads a person, not a gate.

## Proposed fix

`passed: status !== null && status < 400 && medianReadyMs <= budget`, except the deliberate not-found address, which should be 404. Trap: several sampled dynamic addresses (`/jobs/perf-…`) rightly answer 404 or the sign-in page; list the expected status per route.

## Acceptance checks

- [ ] A server answering 500 gives FAIL and exit 1
- [ ] A normal build still passes
- [ ] The not-found address is expected to be 404.
