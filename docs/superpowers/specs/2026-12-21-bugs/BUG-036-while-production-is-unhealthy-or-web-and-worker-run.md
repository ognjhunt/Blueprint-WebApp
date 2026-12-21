# BUG-036: While production is unhealthy, or web and worker run different commits, no release can go out, the fix included

- **Severity:** P2
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`
- **Owner decision needed:** may an operator release a repair while nothing healthy is live, and who may press it?

## What happens

Before each release the workflow requires that the release now live answers 200 on `/version.json`, `/health` and `/health/ready` and that web and worker are at one commit. If a bug has taken production down, the release that repairs it is refused with `release_health_failed`. If an earlier release ended with only one service restored, every later release is refused with `predecessor_pair_diverged`. The only ways out are outside the workflow (Render's own dashboard), which the workflow header says is not a path to production and no runbook describes.

## What should happen

The check exists so a failed release has something healthy to go back to. When there is nothing healthy to go back to, refusing protects nothing and lengthens the outage. An operator-started run needs a stated way through.

## Cause

The snapshot both records the rollback target and acts as a gate, with no input to release without a target.

Where: scripts/release/render-rollback.mjs:8-23 (`captureRollbackTarget`) and the `probe` in its CLI part; .github/workflows/deploy.yml "Capture healthy rollback predecessor" (every run, automatic and manual)

## When it happens

`/health/ready` answers 503 for: a failed read of the launch store, Redis configured but not connected, email settings missing, the worker reporting it cannot send withdrawals (health.ts, launch-readiness.ts), or the process not starting; or one of the two services failed in a restore (`rollback_pair_unverified`).

## Evidence

`node repro/08-security-platform/predecessor.mjs` calls the exported function with a stand-in Render API:
`healthy => release may start aaaaaa` / `production answers 503 on /health/ready (the fix is waiting to ship) => RELEASE REFUSED: release_health_failed` / `last release left web and worker on different commits => RELEASE REFUSED: predecessor_pair_diverged`

Existing guards and tests looked at: refusing is deliberate and pinned (scripts/release/render-rollback.test.ts "rejects active deployments, divergent pairs and unhealthy predecessors before writing"); what is missing is the way through. No decision or runbook covers it (grep predecessor/break-glass in docs: only a passing mention in the 2026-12-17 design). `clear_cache`, `release_hold` and the other inputs do not skip the step.

## Proposed fix

A `workflow_dispatch` input such as `repair_unhealthy: true` that keeps the exact-SHA and green-CI gates, records "no healthy predecessor" as evidence, and skips only the automatic restore. Keep automatic releases as strict as now. At the least write the dashboard route in the runbook. Trap: the restore step's `if` tests `steps.predecessor.outcome == 'success'`, so the skip must not leave a half-written target file for it to read.

## Acceptance checks

- [ ] With the input set, a 503 on `/health/ready` does not stop a green SHA
- [ ] Without it, the refusal stays
- [ ] A red or missing CI run is refused with or without it
- [ ] A failed repair release does not try to restore a target that was never recorded.

## Related

- [BUG-035](BUG-035-the-documented-rollback-command-always-refuses-because-main.md): what an operator meets in the same incident
- [BUG-089](BUG-089-the-runbook-says-every-deploy-checks-that-renders-own-auto.md): the same workflow
