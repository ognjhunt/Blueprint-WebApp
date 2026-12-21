# CI-Gated Render Deploy — Runbook (2026-07-16)

Blueprint-WebApp and its independent launch-forward worker have exactly one
deploy owner: `.github/workflows/deploy.yml`.
Render-native auto-deploy is off (`render.yaml` `autoDeploy: false`).

> **RESOLVED 2026-07-21 — deployment ownership is singular.** PR #419 merged as
> `1cf156f2e38127c3b2a38727232c7c7451d6646e`. Main CI run `29836994895`
> completed successfully, then workflow-run-gated deploy run `29837245844`
> created Render deploy `dep-d9fno0hkh4rs73cr9fsg` for that exact SHA.
>
> The deployment evidence records provider status `live`, an exact match
> between requested and public SHA, `/health` 200, and `/health/ready` 200.
> Render service configuration was then updated and read back as
> `autoDeploy: no`. `.github/workflows/deploy.yml` is now the only production
> deploy trigger.

Current-state refresh (2026-07-21): production serves
`1cf156f2e38127c3b2a38727232c7c7451d6646e`, `/health` and `/health/ready`
return 200, beta capacity is 100 total invites and 25 admissions per day, and
the provider reports native auto-deploy disabled. The Render API credential
shared in chat still requires rotation and replacement in GitHub Actions; that
security task is separate from deployment-owner activation.

## How a deploy happens

1. A commit lands on `main`.
2. The `CI` workflow runs. The quick jobs run on every push: `check`
   (typecheck, rules parity, contract mirrors, asset audit, claims),
   `rules-emulator`, and `build` (build, build-output tests, isolated local
   smoke). Beyond what the change's scope already skips, the slow jobs
   (`core-journey`, `test-shard`, `e2e-app`, `e2e-fixtures`,
   `public-copy-contracts`) are skipped only when a pull request's run already
   passed on the same content and the same base:
   - On a pull request, `release-scope` records the git tree of GitHub's test
     merge and the base it was merged onto, and the job `tested-content`
     carries them as its name: `tested tree <tree> on <base>`.
   - On a push to `main`, the job `pull-request-result`
     (`scripts/release/pull-request-result.mjs`) looks for a passing run, in
     this repository, of the merged pull request with the pushed commit's tree
     on the commit `main` was at before the push. If it finds one it answers
     `passed=true` and the slow jobs are skipped. If that run is still going,
     it waits for it, for up to 30 minutes. In every other case it answers
     `false` and main runs everything.
   - `test` and `e2e`, the checks branch protection requires, pass when their
     parts passed, or when the parts were skipped because the pull request's
     result stood in (for `e2e`, also when the scope is not `full`). On the
     full scope `test` then merges the shards' coverage and applies the
     coverage floor from `vitest.config.ts`; if the shards' reports cannot be
     fetched, it runs the whole suite with the floor. Branch coverage measured
     by merging the shards reads up to about 0.7 points higher than the same
     suite measured in one run (on 2026-12-17: 85.77 against 85.09; the other
     three figures matched to within 0.4), so a figure in CI slightly above a
     local run is expected.
3. Only if CI concludes `success` does the `Deploy (Render, CI-gated)`
   workflow fire, POSTing Render's authenticated deploy API for both the web
   and worker services with the exact `workflow_run.head_sha` as `commitId`.
4. The deploy step reads both Render deploy records together every 5 seconds;
   both must become live at that exact commit. Then it requests
   `/version.json` from the live site every 5 seconds until its `git_sha`
   (written by `scripts/generate-build-info.mjs` at build time) is the green
   SHA.

**When main runs everything.** `pull-request-result` answers `false`, and
`main` runs every slow job its change's scope calls for, when the commit was
pushed directly with no pull request; when the pull request comes from a fork
(its runs never count); when the run's head branch has, or ever had, a pull
request that is not against `main` of this repository, or one whose base was
changed; when GitHub lists no pull request for that branch, or 100 or more;
when a pull request has 1,000 or more events; or when the run has no head
branch (GitHub's records cannot then say which base's workflow file a run of
that branch used); when the pull request's run wrote no record (it was not a
test merge of the pull request's head onto its base); when the pull request is
stale (`main` moved on from the base its run tested, or its run tested other
content); when the pull request's run failed or was cancelled; when reading
GitHub's API fails (one failed read while waiting is tried again, up to three
in a row); and when the pull request's run is still going after 30 minutes. The
rule reads pull requests by head branch name: it has been checked that a pull
request stays listed after its branch is deleted, but not what a branch rename
does to that list, nor that GitHub records an automatic base change (made when
a merged base branch is deleted) as a base change, so people and agents who can
push branches here are still trusted not to forge a run. If
`pull-request-result` itself fails or is cancelled, the slow jobs do not run,
`test` and `e2e` fail, and nothing deploys.

Fail-closed properties:

- A red CI run never triggers the deploy job.
- A missing `RENDER_API_KEY` secret or invalid `RENDER_SERVICE_ID` or
  `RENDER_WORKER_SERVICE_ID` variable errors the deploy job loudly; it never
  silently skips the independent worker or falls back.
- No push to a non-main branch can deploy.

## One-time activation steps (Render + GitHub)

Completed on 2026-07-21:

1. In GitHub: repo → Settings → Secrets and variables → Actions, add the
   Render control-plane key as secret `RENDER_API_KEY`.
2. Add the production Render web and worker service IDs as repository
   variables `RENDER_SERVICE_ID` and `RENDER_WORKER_SERVICE_ID`.
3. Merge the API-workflow change and observe one exact-SHA deploy complete with
   a green `deploy-verification` artifact.
4. In Render: Service → Settings → set **Auto-Deploy** to **Off**. The
   `render.yaml` value governs Blueprint-synced services only; confirm the live
   service reports `autoDeploy: no` through the API.
5. Recommended: branch protection on `main` requiring the CI workflow's
   `check`, `test`, `e2e`, and `build` jobs.

All activation steps are complete. `.github/workflows/deploy.yml` is the only
production deploy owner. Rotate the exposed API key without changing these
ownership semantics.

## Manual redeploy / roll-forward

`Actions → Deploy (Render, CI-gated) → Run workflow` with the exact SHA to
deploy. Use only SHAs that have a green CI run.

Set the `clear_cache` input to `true` when a previous deploy failed *during
clone or checkout* rather than during build. A failed clone can leave a
partially-populated `/opt/render/project/src` in the build cache, after which
Render's retries all fail with `destination path ... already exists and is not
an empty directory` no matter how healthy the commit is. Clearing the cache is
the only way out; leave it off otherwise, since it makes the build materially
slower.

## Repairing production while it is down

A release first records the healthy release it would go back to, and refuses when
there is none: `release_health_failed` when the live site does not answer 200 on
`/version.json`, `/health` and `/health/ready`, or `predecessor_pair_diverged`
when the web and the worker are on different commits. A release that repairs
exactly that would be refused too. For that case run
`Actions → Deploy (Render, CI-gated) → Run workflow` with the exact SHA and
`repair_unhealthy` set. The SHA must still be on `main` with a green CI run, and
nothing starts while another deploy is under way. If the repair itself fails,
nothing is restored, since nothing healthy was live: release the next repair the
same way.

## Correction (2026-08-07): deploy ownership is not currently singular

> Now enforced: the deploy job in `.github/workflows/deploy.yml` reads each
> Render service and fails unless its `autoDeploy` is "no" (a
> `repair_unhealthy` run warns instead).

The "RESOLVED 2026-07-21" banner above and `render.yaml`'s `autoDeploy: false`
both assert that this workflow is the only path to production. As of
2026-08-07 that is **not** what the evidence shows, and the banner is retained
above only as the record of what was true on 2026-07-21.

What was observed:

- `d6bddb4` (merge of #436) landed on `main` on 2026-08-06 and **no `CI`
  workflow run exists for it**. The newest `CI` run on `main` is `e3e7181`
  from 2026-08-04.
- Render nevertheless attempted a deploy of `d6bddb4` on 2026-08-06 at
  16:24 CDT. With no green CI run for that SHA, `deploy.yml` cannot have
  fired it — its `workflow_run` trigger requires a completed successful `CI`
  run on `main`.

The remaining explanation is that Render-native auto-deploy is still enabled
on the service. `render.yaml`'s `autoDeploy: false` governs Blueprint-synced
services only, so the dashboard setting can drift from the file without
anything failing loudly.

Two consequences worth stating plainly:

- Production can currently ship a commit that CI never verified. That is how
  `d6bddb4` reached Render carrying 9 failing tests.
- Conversely, while `main` is red the CI-gated path cannot deploy at all, so
  native auto-deploy is the only thing still shipping.

Not changed here, deliberately: turning auto-deploy off while `main` is red
would leave no working deploy path. Re-confirm the service's `autoDeploy`
setting through the Render API once `main` is green again, and re-assert
single ownership then. The open question of *why* no `CI` run was created for
that push (Actions usage limits, disabled workflows, or a branch-protection
gap) is still unresolved and is the reason a red merge shipped unnoticed.

## Failure mode: Git LFS breaks the deploy clone (2026-08-06)

The 2026-08-06 deploy of `d6bddb4` (merge of #436, the kinetic site redesign)
failed before the build started, leaving production on the older `e3e7181`.

Cause: `client/public/world-model-previews/` held two Git LFS-tracked binaries
(a 76 MB `.ply` and a 16 MB `.spz`). Render clones the repo on every deploy, and
a checked-in LFS pointer makes that clone run the `git-lfs filter-process`
smudge filter. The GitHub account's LFS budget was exhausted, so the smudge
returned `This repository exceeded its LFS budget`, the clone aborted, and the
retries then hit the stale-directory error above.

The important property: **an LFS-tracked binary is an account-wide deploy
dependency, not just a storage choice.** Blowing the LFS quota takes production
deploys down even when every commit is green.

Resolution and current guard rails:

- Both binaries were removed; nothing in the app referenced them (the only
  mention in the repo was a docs line recommending they move to a CDN).
- `.gitattributes` no longer routes `*.ply` / `*.spz` through LFS.
- `npm run audit:assets` (a CI `check`-job step) now fails on any checked-in
  LFS pointer file, so this cannot silently return.

Large preview binaries belong on a CDN / Firebase Storage, referenced by URL.
The LFS objects themselves still exist in GitHub's LFS store and in git history,
so they remain recoverable if the budget is raised.

## Rollback

Rollback is revert-commit based — never rewrite history:

```bash
node scripts/deploy-rollback.mjs --target <last-good-sha> --verify-command "npm run check"
```

The target is a commit that was the head of `main`: the `git_sha` of an earlier
release. The command undoes every pull request and direct commit since, newest
first, and leaves the branch as it was if it cannot. It deploys nothing.

Push the revert commits to a branch, PR them to main, let CI go green, and the
deploy workflow ships the rollback commit. Verify `GET /version.json` and
`GET /health/ready` afterwards.

## Observability

- Deployed SHA: `GET /version.json` (`git_sha`, `built_at_iso`).
- Launch-critical dependency state: `GET /health/ready` (503 + blockers when
  not ready; `profile` field distinguishes the loopback-only local-smoke mode
  from standard production readiness).
