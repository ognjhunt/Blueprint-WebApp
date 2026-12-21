# BUG-078: The readiness alert misses a launch-store outage, then says "recovered" while /health/ready still answers 503

- **Severity:** P3
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The 5-minute monitor pass never probes the launch store, so it does not see that outage at all. A call to `/health/ready` (deploy gate, rollback, a person) does, and posts "regressed"; the next monitor pass compares its own, narrower snapshot with the same module variable and posts ":white_check_mark: launch readiness recovered. `/health/ready` is reporting ready again" although it is not. Each further call repeats the pair.

## What should happen

docs/runbooks/beta-monitoring.md:17 describes one signal, "same monitor + `/health/ready`", that "re-evaluates launch readiness each pass".

## Cause

Two different definitions of readiness feed one remembered status.

Where: server/routes/health.ts:138-172 (snapshot with `taskEvaluationLaunchStore`); server/utils/betaOpsMonitor.ts:383-389 (`checkLaunchReadiness`, snapshot without it); server/utils/ops-alerts.ts:23, 207-246 (one shared `lastLaunchReadinessStatus`)

## When it happens

Firestore or launch-store trouble while anyone calls `/health/ready`.

## Evidence

`repro/04-outcomes-email-ops/ops-alerts.repro.ts -t "C4"`; the store stays down throughout:
```
poll 1..3: /health/ready -> 503
:rotating_light: Fullshift launch readiness regressed
:white_check_mark: Fullshift launch readiness recovered. `/health/ready` is reporting ready again.
(three times)
/health/ready at the end -> 503
```

Existing guards and tests looked at: `maybeAlertOnLaunchReadinessTransition` has no hysteresis or source key.

## Proposed fix

Move the launch-store probe into one function both callers use (`buildLaunchReadinessWithWorkerFacts` plus the probe). Trap: keep the local-smoke exemption and the probe's own timeout so a slow store cannot hold the monitor pass.

## Acceptance checks

- [ ] Store down: the monitor pass alone raises one "regressed" with the store named
- [ ] No "recovered" until the store answers
- [ ] One "recovered" after it does.

## Related

- [BUG-077](BUG-077-a-failed-or-unknown-customer-email-is-marked-as-reported.md): the same order of marking before sending
