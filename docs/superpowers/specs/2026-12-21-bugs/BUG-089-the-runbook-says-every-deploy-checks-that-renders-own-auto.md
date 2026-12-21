# BUG-089: The runbook says every deploy checks that Render's own auto-deploy is off; an ordinary deploy never checks it

- **Severity:** P3
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** code-reading (needs the live Render API to run)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The only place that reads `autoDeploy` is the outreach-hold script, which runs only for a hand-started release with `release_hold` ticked. An automatic release after CI, and an ordinary manual one, never look. If auto-deploy is switched on again in the dashboard (it was, on 2026-08-06, and shipped a commit with 9 failing tests), nothing says so.

## What should happen

The runbook's own words, written as the answer to that incident.

## Cause

The check was added inside the held-release script and described as if it ran always.

Where: docs/runbooks/ci-gated-deploy-2026-07-16.md "Correction (2026-08-07)" ("Now enforced: the deploy job … reads each Render service and fails unless its `autoDeploy` is \"no\""); .github/workflows/deploy.yml:135 and :546 (`if: github.event_name == 'workflow_dispatch' && github.event.inputs.release_hold == 'true'`)

## When it happens

Someone turns auto-deploy on in Render, or recreates a service.

## Evidence

`grep -n autoDeploy .github/workflows/deploy.yml` gives lines 214-215 only, both inside `/tmp/outreach-release-holds.mjs`; the two steps that run it carry the `release_hold` condition.

Existing guards and tests looked at: render.yaml `autoDeploy: false` binds only Blueprint-synced services (runbook); render-rollback.mjs reads deploys, not service settings.

## Proposed fix

Read both services once in the "Capture healthy rollback predecessor" step (or a small step before it, on every run) and fail when `autoDeploy !== "no"`. Alternative: correct the runbook. Trap: failing here also blocks a repair release; let the operator input from BUG-036 through, or warn there.

## Acceptance checks

- [ ] A service answering `autoDeploy: "yes"` fails an automatic release before anything is deployed
- [ ] `"no"` on both passes
- [ ] An unreadable service fails, not passes.

## Related

- [BUG-036](BUG-036-while-production-is-unhealthy-or-web-and-worker-run.md): the same workflow; a new check must not block a repair
