# BUG-035: The documented rollback command always refuses, because main is made of merge commits

- **Severity:** P2
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`
- **Owner decision needed:** mend the rollback script, or drop it and document "run Deploy with the last good commit, then revert the pull request"?

## What happens

During an incident the operator runs the one documented command (`npm run deploy:rollback -- --target <last-good-sha> …`) and gets one line and exit 1, whatever target on main they give. Nothing is reverted. No document says what to do then.

## What should happen

The runbook, DEPLOYMENT.md, the data-recovery runbook and the deploy workflow's header all name this command as how a bad release is undone ("Rollback is revert-commit based (scripts/deploy-rollback.mjs)").

## Cause

Pull requests land as merge commits (29 of the last 30 first-parent commits of HEAD acc0f35 are merges), and the script refuses any range that holds one. Its only test (scripts/release/rollback.test.ts) builds a straight three-commit history, so it passes.

Where: scripts/deploy-rollback.mjs:78-79 (`git rev-list --merges target..HEAD` → "Rollback range includes merge commits; prepare an explicit reviewed revert instead."); docs/runbooks/ci-gated-deploy-2026-07-16.md "## Rollback"; DEPLOYMENT.md:35-44; header of .github/workflows/deploy.yml

## When it happens

Any bad release that was not caught by the deploy workflow's own automatic restore.

## Evidence

In a throwaway clone (so the repo is untouched): `git clone --shared <repo> <scratch>/clone && cd <scratch>/clone && node scripts/deploy-rollback.mjs --target HEAD^1 --verify-command true` → `Rollback range includes merge commits; prepare an explicit reviewed revert instead.` exit 1. The same with `--target 35f873a` (several merges back).

Existing guards and tests looked at: the deploy workflow restores the previous release by itself only when that same release fails its own checks; a release that passes them and turns out bad an hour later needs this command. A manual run of the workflow with an older SHA still works and is described only as "redeploy/roll-forward".

## Proposed fix

Walk the first-parent history (`git rev-list --first-parent target..HEAD`) and revert each entry, with `-m 1` for the ones that have two parents. Alternative: change the runbooks to "run Deploy with the last good SHA, then revert the pull request on GitHub" and delete the script. Trap: `git revert` with a mixed list cannot take one `-m` for all, so revert one at a time and stop on a conflict with a clear message. Also `--health-url` is read straight after the local revert, before anything is pushed or deployed, so "Rollback health check passed" describes the bad release still running; drop it from the preparation step.

## Acceptance checks

- [ ] In a test repo with two merged branches after the target, the command leaves the tree equal to the target's and history not rewritten
- [ ] A straight history still works
- [ ] A conflicting revert exits non-zero and says which commit
- [ ] Nothing prints "health check passed" before a deploy.

## Related

- [BUG-036](BUG-036-while-production-is-unhealthy-or-web-and-worker-run.md): what an operator meets in the same incident
