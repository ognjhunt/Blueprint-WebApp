# Faster From Push To Live Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A merged change whose content already passed in its pull request is live in about 3 minutes, and a pull request's checks finish in about 5.

**Architecture:** A pull request's CI run records, in a job's name, the content (git tree) and base it tested. On a push to main one job looks for that record and, on an exact match with a passing run, the slow jobs are skipped; the deploy workflow's gate is untouched. Separately the three slow jobs are split across machines, with `test` and `e2e` kept as the jobs that collect their parts.

**Tech Stack:** GitHub Actions (`.github/workflows/ci.yml`, `deploy.yml`), Node 22 ESM scripts under `scripts/release/`, Vitest 3.2 (shards, blob reports), Playwright 1.57 on the Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-12-17-faster-push-to-live-design.md`

## Global Constraints

- Branch protection requires jobs named `build`, `check`, `test`, `e2e`, `rules-emulator`. Those five job ids stay and keep reporting on every pull request.
- No check is removed, weakened or made advisory. The coverage floor stays lines 25.5, statements 25.5, functions 35, branches 50 (`vitest.config.ts`).
- The slow jobs are skipped only on the literal output `passed == 'true'` of the job `pull-request-result`. That job has no `if`.
- `.github/workflows/deploy.yml`'s gate (which commit may deploy) does not change. Its `probe()` function and the line starting `deployed_sha=$({ curl -sf --max-time 20 "${BASE_URL}/version.json" || true; }` are pinned by `server/tests/render-deploy-ci-contract.test.ts` and stay byte for byte.
- The record's name is exactly `tested tree <40 hex> on <40 hex>`.
- New markdown is registered in `scripts/docs/docs.json`; new scripts and npm scripts in `scripts/command-safety.json`. The guards' messages say how.
- `npm run check` typechecks; `npx vitest run <paths>` runs the tests for what changed. Do not run anything `scripts/command-safety.json` marks `live`.
- Commit messages are plain sentences about what changed, as in `git log`, and end with:

  ```
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01VxbcMK2MTWferrbBRyLMTk
  ```

- In this container a whole `npx vitest run` has failures that are not this work's (the git config environment, suites that want the emulators). Judge by the paths each task names.
- In this container: Chromium is at `/opt/pw-browsers/chromium` (set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` if Playwright's own is missing; never run `playwright install`), and `npx -y firebase-tools@13.35.1 emulators:exec` works.

## Review Focus

1. **A squash or rebase merge** has one parent, so the pull request is not the second parent. Expected: main still finds it through GitHub's list of pull requests for the commit. (Task 1.)
2. **A failed pull request run that was re-run to green.** Expected: the latest attempt's jobs are read (`filter=latest`) and the result is yes. (Task 1.)
3. **Two merges close together**, so the second pull request's record names the older base. Expected: no match, everything runs on main. (Task 1.)
4. **A cancelled or failed gate job** (`release-scope`, `pull-request-result`). Expected: `test` and `e2e` fail; they never read as passed because their parts were skipped. (Task 2.)
5. **Shard reports that cannot be fetched** (artifact storage refused). Expected: `test` runs the whole suite with the floor, as today. (Task 5.)

---

### Task 1: The record and the decision

**Files:**
- Create: `scripts/release/pull-request-result.mjs`
- Test: `scripts/release/pull-request-result.test.ts`
- Modify: `scripts/command-safety.json` (class `local`: it only reads GitHub's API and writes `GITHUB_OUTPUT`)

**Interfaces:**
- Produces:
  - `recordName(tree: string, base: string): string` → `` `tested tree ${tree} on ${base}` ``
  - `testedRecord({ event, tree, parents, pullRequestHead, releaseBase }): { tree: string, base: string } | null` — non-null only when `event === 'pull_request'`, `parents.length === 2`, `parents[1] === pullRequestHead`, `parents[0] === releaseBase`, and tree and base are 40 lowercase hex.
  - `verdict(runs, { repository, record }): 'passed' | 'wait' | 'run'` where a run is `{ id, status, conclusion, repository, jobNames: string[] }`.
  - `pullRequestResult({ repository, sha, tree, base, parents, api, sleep, now, waitMs = 1_800_000, everyMs = 10_000 }): Promise<{ passed: boolean, reason: string, runId?: number }>`; `api(path)` resolves to parsed JSON for `repos/${repository}/${path}`.
  - CLI `node scripts/release/pull-request-result.mjs record` — writes `tree=` and `base=` to `GITHUB_OUTPUT` (both empty when `testedRecord` is null). Reads `GITHUB_EVENT_NAME`, `PULL_REQUEST_HEAD`, `RELEASE_BASE`, and git (`HEAD^{tree}`, `git rev-list --parents -n 1 HEAD`).
  - CLI `node scripts/release/pull-request-result.mjs result` — writes `passed=true|false` to `GITHUB_OUTPUT`, prints one JSON line `{passed, reason, runId}`, and a `::notice::` naming the run it took or a `::warning::` on a lookup failure. Reads `GITHUB_EVENT_NAME`, `GITHUB_REF`, `GITHUB_REPOSITORY`, `GITHUB_SHA`, `BEFORE_SHA`, `GH_TOKEN`. Exits 0 in every case it can write the output.

**Rules `verdict` implements** (only runs whose `repository` equals the given one count):
- a completed run whose `jobNames` holds `record` and whose `conclusion` is `success` → `'passed'` (wins over everything else);
- a run not completed whose `jobNames` holds `record` → `'wait'`;
- a run not completed with no job name starting `tested tree ` yet → `'wait'` (its record is not written yet);
- anything else contributes nothing; with no `'passed'` and no `'wait'` → `'run'`.

**Rules `pullRequestResult` implements:**
- pull request heads = `parents.slice(1)` plus `head.sha` of every item of `commits/${sha}/pulls` with `merge_commit_sha === sha`; none → `{passed:false, reason:'no_pull_request'}`;
- runs = `actions/workflows/ci.yml/runs?head_sha=${head}&event=pull_request&per_page=100` for each head; job names from `actions/runs/${id}/jobs?filter=latest&per_page=100`; `repository` from `head_repository.full_name`;
- loops while `verdict` is `'wait'`, calling `sleep(everyMs)`; past `waitMs` → `reason:'timeout'`;
- `'run'` → `reason:'no_passing_run'`; any thrown error → `reason:'lookup_failed'`; `passed` is true only with `reason:'passed'` and a `runId`.
- The CLI answers `{passed:false, reason:'not_a_push_to_main'}` without calling the API unless `GITHUB_EVENT_NAME === 'push'` and `GITHUB_REF === 'refs/heads/main'`, and `reason:'no_base'` when `BEFORE_SHA` is not 40 hex or is all zeros.

- [ ] **Step 1: Write the failing tests** in `scripts/release/pull-request-result.test.ts` (`// @vitest-environment node`, style of `scripts/release/render-rollback.test.ts`). With `T='a'.repeat(40)`, `B='b'.repeat(40)`, `H='c'.repeat(40)`, `M='d'.repeat(40)`, `repo='o/r'`:

  - `recordName(T,B)` equals `` `tested tree ${T} on ${B}` ``.
  - `testedRecord`: returns `{tree:T, base:B}` for `{event:'pull_request', tree:T, parents:[B,H], pullRequestHead:H, releaseBase:B}`; returns `null` for each of: `event:'push'`; `parents:[B]`; `parents:[B,H,H]`; `pullRequestHead` not `H`; `releaseBase` not `B`; `tree:''`.
  - `verdict`: `'passed'` for a completed `success` run with the record; `'run'` for the same run with `conclusion:'failure'`, with `conclusion:'cancelled'`, with `repository:'fork/r'`, with the record for another base (`recordName(T,H)`), and for `[]`; `'wait'` for an `in_progress` run with the record and for an `in_progress` run with `jobNames:['release-scope']`; `'run'` for an `in_progress` run whose record is for another base; `'passed'` when one run failed and another passed.
  - `pullRequestResult` with a fake `api` (a `vi.fn` switching on the path) and `sleep: async () => {}`:
    - merge commit (`parents:[B,H]`), passing run → `{passed:true, reason:'passed', runId}`; the jobs path requested contains `filter=latest` (Review Focus 2).
    - squash (`parents:[B]`), `commits/${M}/pulls` returns `[{merge_commit_sha:M, head:{sha:H}}]` → passed (Review Focus 1); the same list with another `merge_commit_sha` → `reason:'no_pull_request'`.
    - record for an older base → `{passed:false, reason:'no_passing_run'}` (Review Focus 3).
    - run `in_progress` on the first two looks, then completed `success` → passed, `sleep` called twice with `10_000`.
    - run `in_progress` forever with `now` advancing past `waitMs` → `reason:'timeout'`.
    - `api` throwing → `{passed:false, reason:'lookup_failed'}`.

- [ ] **Step 2: Run them and see them fail**

  Run: `npx vitest run scripts/release/pull-request-result.test.ts`
  Expected: FAIL, cannot resolve `./pull-request-result.mjs`.

- [ ] **Step 3: Implement `scripts/release/pull-request-result.mjs`** with the exports and the CLI above. The CLI guard is the one `scripts/release/checks.mjs` uses (`import.meta.url === pathToFileURL(process.argv[1]).href`). The CLI's `api` is `fetch` on `https://api.github.com/repos/${repository}/${path}` with `Authorization: Bearer ${GH_TOKEN}`, `Accept: application/vnd.github+json`, a 20 s `AbortSignal.timeout`, and a throw on a non-2xx status.

- [ ] **Step 4: Run the tests and see them pass**

  Run: `npx vitest run scripts/release/pull-request-result.test.ts scripts/command-safety.test.ts`
  Expected: PASS.

- [ ] **Step 5: Try the CLI on real history** (read-only):

  Run: `GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=ognjhunt/blueprint-webapp GITHUB_SHA=$(git rev-parse HEAD) BEFORE_SHA=$(git rev-parse HEAD^1) GITHUB_OUTPUT=/dev/null GH_TOKEN=$(gh auth token 2>/dev/null) node scripts/release/pull-request-result.mjs result`
  Expected: one JSON line with `"passed":false` and `"reason":"no_passing_run"` (runs before this change carry no record). If no token is available here, a `lookup_failed` line is also a pass for this step; say which you saw.

- [ ] **Step 6: Commit** `scripts/release/pull-request-result.mjs`, its test and `scripts/command-safety.json`.

---

### Task 2: CI writes the record, and main takes the result

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `scripts/release/checks.mjs`, `scripts/release/checks.test.ts` (the `collect` mode)
- Create: `scripts/release/ci-workflow.test.ts`
- Modify: `package.json`, `package-lock.json` (`yaml` as a devDependency at the version already installed, 2.9.0)

**Interfaces:**
- Consumes: Task 1's two CLI modes.
- Produces:
  - `collected({ gates, parts, mayBeSkipped }): boolean` in `scripts/release/checks.mjs` — true when every `gates` entry is `'success'` and either every `parts` entry is `'success'`, or every `parts` entry is `'skipped'` and `mayBeSkipped` is true.
  - CLI `node scripts/release/checks.mjs collect` — reads `GATES` and `PARTS` (space-separated job results) and `MAY_BE_SKIPPED` (`'true'` or anything else); exits 1 with a one-line reason unless `collected` is true.
  - Job outputs later tasks use: `needs.release-scope.outputs.scope`, `.public_surface`, `.tree`, `.base`; `needs.pull-request-result.outputs.passed`.

**Workflow changes:**

1. `release-scope` gains outputs `tree` and `base` from a new step `id: record` running `node scripts/release/pull-request-result.mjs record` with `PULL_REQUEST_HEAD: ${{ github.event.pull_request.head.sha }}` and the same `RELEASE_BASE` as the scope step.
2. New job, the record:

   ```yaml
   tested-content:
     needs: release-scope
     if: github.event_name == 'pull_request'
     name: tested tree ${{ needs.release-scope.outputs.tree }} on ${{ needs.release-scope.outputs.base }}
     runs-on: ubuntu-latest
     steps:
       - run: 'true'
   ```

3. New job, the decision. It has no `if`:

   ```yaml
   pull-request-result:
     name: Take the pull request's result for the same content
     runs-on: ubuntu-latest
     timeout-minutes: 35
     permissions:
       actions: read
       contents: read
       pull-requests: read
     outputs:
       passed: ${{ steps.result.outputs.passed }}
     steps:
       - uses: actions/checkout@v4
         with:
           fetch-depth: 2
       - id: result
         env:
           GH_TOKEN: ${{ github.token }}
           BEFORE_SHA: ${{ github.event.before }}
         run: node scripts/release/pull-request-result.mjs result
   ```

4. `core-journey`, `test`, `e2e`, `public-copy-contracts` each `needs: [release-scope, pull-request-result]` and add `needs.pull-request-result.outputs.passed != 'true'` to their condition (`test` has none today; its condition becomes exactly that).
5. In this task `test` and `e2e` are still single jobs; Tasks 5 and 6 turn them into collectors.
6. `deployment-admission` adds `pull-request-result` to its `needs`.
7. A comment above `pull-request-result` says, in the file's own plain style, why it has no condition and that the slow jobs skip only on `true`.

- [ ] **Step 1: Write the failing tests.**

  In `scripts/release/checks.test.ts`, `describe('collecting jobs fail closed')`:
  - `collected({gates:['success','success'], parts:['success'], mayBeSkipped:false})` is `true`;
  - `parts:['skipped']` with `mayBeSkipped:true` is `true`, with `mayBeSkipped:false` is `false`;
  - `false` for each of: a gate `'failure'`, a gate `'skipped'`, a gate `'cancelled'`, `parts:['failure']`, `parts:['cancelled']`, `parts:['success','skipped']` with `mayBeSkipped:true` (Review Focus 4).

  In `scripts/release/ci-workflow.test.ts` (`// @vitest-environment node`; parse `.github/workflows/ci.yml` with `import { parse } from 'yaml'`), `describe('CI workflow shape')`:
  - `jobs['pull-request-result'].if` is `undefined`, and its `permissions` equal `{actions:'read', contents:'read', 'pull-requests':'read'}`;
  - for each of `core-journey`, `test`, `e2e`, `public-copy-contracts`: `needs` contains both `release-scope` and `pull-request-result`, and `if` contains `needs.pull-request-result.outputs.passed != 'true'`;
  - no job's `if` anywhere contains `passed == 'true'` joined to a skip by any other spelling: assert the only strings mentioning `pull-request-result.outputs.passed` in the whole file are `!= 'true'` in a slow job's `if` and (from Task 5 on) `== 'true'` inside a `MAY_BE_SKIPPED` value;
  - `check`, `build`, `rules-emulator` have neither `needs` nor `if`;
  - `Object.keys(jobs)` contains `build`, `check`, `test`, `e2e`, `rules-emulator`;
  - `jobs['tested-content'].name` is exactly `tested tree ${{ needs.release-scope.outputs.tree }} on ${{ needs.release-scope.outputs.base }}` and its `if` is `github.event_name == 'pull_request'`;
  - `recordName('${{ needs.release-scope.outputs.tree }}', '${{ needs.release-scope.outputs.base }}')` (imported from `./pull-request-result.mjs`) equals that job's `name`, so the name CI writes and the name main looks for cannot drift;
  - `jobs['deployment-admission'].needs` contains `pull-request-result`, `test`, `e2e`, `core-journey`, `public-copy-contracts`, `check`, `build`, `rules-emulator`.

- [ ] **Step 2: Run them and see them fail**

  Run: `npx vitest run scripts/release/checks.test.ts scripts/release/ci-workflow.test.ts`
  Expected: FAIL (`collected` is not exported; `yaml` not declared or the jobs are missing).

- [ ] **Step 3: Add `yaml`** with `npm install --save-dev yaml@2.9.0`, then implement `collected`, the `collect` mode, and the workflow changes above.

- [ ] **Step 4: Run the tests and see them pass**

  Run: `npx vitest run scripts/release scripts/command-safety.test.ts scripts/docs/docs.test.ts && npm run check`
  Expected: PASS.

- [ ] **Step 5: Lint the workflow** if `actionlint` can be had here (`go install github.com/rhysd/actionlint/cmd/actionlint@latest`, then `actionlint .github/workflows/ci.yml`). Expected: no findings in the lines this task touched. If it cannot be installed, say so in the report; do not block on it.

- [ ] **Step 6: Commit.**

---

### Task 3: The deploy step reads both services together

**Files:**
- Modify: `.github/workflows/deploy.yml` (step `Verify deployment completed at the exact SHA` only)
- Modify: `server/tests/render-deploy-ci-contract.test.ts`

**Interfaces:**
- Produces: a shell function `wait_for_deploys()` in that step, replacing `wait_for_deploy()` and its two calls. It reads both deploy records each pass, sleeps `${DEPLOY_POLL_SECONDS:-5}` between passes, makes at most `${DEPLOY_POLL_ATTEMPTS:-240}` passes (20 minutes), and leaves `web_deploy_status`, `web_deploy_commit`, `worker_deploy_status`, `worker_deploy_commit` set for the evidence line that follows.

**Behaviour, unchanged except for timing:**
- either record reaching `build_failed`, `update_failed`, `canceled` or `deactivated` ends the step at once with the same `::error::` line naming that service, even while the other is still building;
- the step goes on only when both are `live`; then each commit must equal `DEPLOY_REF`, same error lines as today;
- a `curl` that gets no answer counts as "not live yet" and the loop continues;
- the `/version.json` loop becomes `seq 1 240` with `sleep 5` (still 20 minutes); its `deployed_sha=...` line and `probe()` are not edited.

- [ ] **Step 1: Write the failing tests** in `server/tests/render-deploy-ci-contract.test.ts`, a second `describe("deploy verification waits for both services together")`. Extract `wait_for_deploys() {` … closing brace the way the file extracts `probe()`. Run it under `bash -c "set -euo pipefail\n…"` with `DEPLOY_POLL_SECONDS=0`, `DEPLOY_REF`, `RENDER_API_KEY=x`, `RENDER_SERVICE_ID=srv-web`, `RENDER_WORKER_SERVICE_ID=srv-worker`, `RENDER_WEB_DEPLOY_ID=dep-web`, `RENDER_WORKER_DEPLOY_ID=dep-worker`, and a fake `curl` on `PATH` that finds the `-o <file>` argument and the URL, writes `{"status":…,"commit":{"id":…}}` from a per-service script of statuses (one per call, last repeats) and prints `200`:
  - web `[build_in_progress, live]`, worker `[build_in_progress, update_in_progress, live]`, both at `DEPLOY_REF` → exit 0, and the web record was read 3 times (it keeps being read until both are live);
  - web `[build_in_progress]` forever, worker `[build_failed]` → non-zero exit on the first pass, stderr or stdout holds `Render worker deploy dep-worker ended with status build_failed`;
  - both `live`, worker at another commit → non-zero, output holds `expected ${DEPLOY_REF}`;
  - `DEPLOY_POLL_ATTEMPTS=3`, web never live → non-zero, output holds `did not become live after 20 minutes`;
  - fake `curl` exits 28 on the first call for each service, then answers `live` → exit 0.

- [ ] **Step 2: Run and see them fail**

  Run: `npx vitest run server/tests/render-deploy-ci-contract.test.ts`
  Expected: the four existing tests PASS, the new ones FAIL (`wait_for_deploys() {` not found).

- [ ] **Step 3: Rewrite the wait in `deploy.yml`** as `wait_for_deploys()`, called once, plus the `/version.json` loop's `seq 1 240` and `sleep 5` and its message `Waiting 5s.`; update the comment above the function to say both records are read each pass.

- [ ] **Step 4: Run and see them pass**

  Run: `npx vitest run server/tests/render-deploy-ci-contract.test.ts scripts/release/render-rollback.test.ts`
  Expected: PASS, all tests.

- [ ] **Step 5: Commit.**

---

### Task 4: The core journey runs as lanes

**Files:**
- Modify: `playwright.answer-journey.config.ts` (two more parts)
- Modify: `.github/workflows/ci.yml` (`core-journey` becomes a matrix)
- Modify: `scripts/release/ci-workflow.test.ts`

**Interfaces:**
- Produces: `ANSWER_JOURNEY_PART` values `journey-core` (`outreach-site-*.spec.ts`, `site-answer-journey.spec.ts`, `site-answer-stress-flows.spec.ts`) and `site-journeys` (`site-journey-*.spec.ts`), both with the `journey` part's 180 000 ms timeout. `journey` stays the default and still matches all four patterns.

**The lanes** (`strategy.fail-fast: false`, `matrix.include`, one `run` each; every existing setup step stays, and the five `Run …` steps become one `run: ${{ matrix.run }}` step named `Run the ${{ matrix.lane }} lane`):

| `lane` | `run` |
|---|---|
| `journey` | `ANSWER_JOURNEY_PART=journey-core npm run test:core-journey` |
| `site-journeys` | `ANSWER_JOURNEY_PART=site-journeys npm run test:core-journey` |
| `gates` | `npm run test:core-journey:gates` |
| `links-intake` | `npm run test:company-links`, then the two `emulators:exec` intake commands exactly as they are in the file today |

- [ ] **Step 1: Prove the split before making it.** With Chromium available (`PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium` if needed), after adding the two parts to the config:

  Run: `ANSWER_JOURNEY_PART=site-journeys npm run test:core-journey -- --reporter=list` (if `--` does not reach Playwright through `emulators:exec`, run the `emulators:exec` command from `package.json` by hand with `--reporter=list` added)
  Then: `ANSWER_JOURNEY_PART=journey-core npm run test:core-journey` the same way.
  Expected: both exit 0; their passed counts add up to the whole `journey` part's (37 tests, of which 1 skipped, in CI on 2026-12-17). Record each lane's wall time and test count in the report.

  **If `site-journeys` fails alone** for a reason that is its order after the journey (not a flake: run it twice), stop splitting those two: drop the `site-journeys` lane, make the `journey` lane `npm run test:core-journey`, keep the two new parts out of the config, and say so in the report. Do not change any spec to make the split work.

- [ ] **Step 2: Write the failing test** in `scripts/release/ci-workflow.test.ts`:
  - `jobs['core-journey'].strategy['fail-fast']` is `false`;
  - the matrix lanes are exactly `['journey','site-journeys','gates','links-intake']` (or without `site-journeys` under the fallback);
  - the lanes' `run` values, joined, contain each of: `test:core-journey`, `test:core-journey:gates`, `test:company-links`, `--project intake-backend`, `--project intake-durability` (nothing that ran before was dropped);
  - `core-journey` still needs `release-scope` and `pull-request-result` and keeps `timeout-minutes: 25` and `runs-on: ubuntu-24.04`.

- [ ] **Step 3: Run and see it fail**, then make the workflow change.

  Run: `npx vitest run scripts/release/ci-workflow.test.ts`

- [ ] **Step 4: Run and see it pass**; run `npm run check`.

- [ ] **Step 5: Commit.**

---

### Task 5: The unit tests run as shards and `test` collects them

**Files:**
- Modify: `scripts/release/checks.mjs`, `scripts/release/checks.test.ts`
- Modify: `.github/workflows/ci.yml` (`test-shard` and `test`)
- Modify: `scripts/release/ci-workflow.test.ts`
- Modify: `.gitignore` only if `test-results/` is not already ignored

**Interfaces:**
- Consumes: `collected` and the `collect` CLI from Task 2.
- Produces in `scripts/release/checks.mjs`:
  - `testShards(scope: string): number[]` → `[1,2,3,4]` for `'full'`, `[1]` otherwise; the `scope` mode also writes `test_shards=<JSON>` to `GITHUB_OUTPUT`.
  - `test` mode reads `RELEASE_TEST_SHARD` (`"i/n"`, default `"1/1"`). `"1/1"` behaves exactly as today for every scope. For scope `full` and `n > 1` it runs the same suite as `npm run test:coverage` restricted to shard `i/n`, with coverage collected, the floor not applied to the shard, and a blob report written to `test-results/vitest-blob/`.
  - new `coverage` mode reads `RELEASE_TEST_SHARDS` (the count `n`): when `test-results/vitest-blob/` holds exactly `n` blob files it merges them with coverage and the floor from `vitest.config.ts` applied, writing `coverage/` as today; otherwise it prints a `::warning::` and runs `npm run test:coverage` (Review Focus 5).
  - `shardCommand(shard: string): string[]` and `mergeCommand(): string[]` — the vitest argument lists the two modes run, exported so the test pins them.

**Workflow:**

- `release-scope` gains output `test_shards`.
- `test-shard`: today's `test` job, renamed, with `needs: [release-scope, pull-request-result]`, `if: needs.pull-request-result.outputs.passed != 'true'`, `strategy: { fail-fast: false, matrix: { shard: ${{ fromJSON(needs.release-scope.outputs.test_shards) }} } }`, `RELEASE_TEST_SHARD: ${{ matrix.shard }}/${{ strategy.job-total }}` on the test step, the "did not mutate tracked files" step kept, and an upload of `test-results/vitest-blob` as artifact `vitest-blob-${{ matrix.shard }}` with `retention-days: 1`, `if-no-files-found: ignore`, `continue-on-error: true`. Its "Upload coverage" step moves to `test`.
- `test`, the collector:

  ```yaml
  test:
    needs: [release-scope, pull-request-result, test-shard]
    if: always()
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: The shards passed, or the pull request's result stood in for them
        env:
          GATES: ${{ needs.release-scope.result }} ${{ needs.pull-request-result.result }}
          PARTS: ${{ needs.test-shard.result }}
          MAY_BE_SKIPPED: ${{ needs.pull-request-result.outputs.passed == 'true' }}
        run: node scripts/release/checks.mjs collect
  ```

  followed, only when `needs.test-shard.result == 'success' && needs.release-scope.outputs.scope == 'full'`, by: setup-node (as the other jobs), `npm ci`, a `download-artifact@v4` of `pattern: vitest-blob-*` with `merge-multiple: true` into `test-results/vitest-blob` and `continue-on-error: true`, `node scripts/release/checks.mjs coverage` with `RELEASE_TEST_SHARDS: 4`, and the existing "Upload coverage" step.

- [ ] **Step 1: Settle the vitest flags by running them** (Vitest 3.2.7). Find the argument lists for which all of these hold, and keep the commands and their output for the report:
  1. `shardCommand('1/4')` … `('4/4')` each exit 0 on a clean tree and leave one blob file each in `test-results/vitest-blob/` (the floor is not applied to a shard; a shard alone is below it);
  2. `mergeCommand()` over the four blobs exits 0, writes `coverage/`, and its totals match a plain `npm run test:coverage` to within 0.5 points on lines, statements, functions and branches;
  3. `mergeCommand()` with a floor set above the total (try `--coverage.thresholds.lines=99`) exits non-zero.
  Record each shard's wall time. If the slowest shard is more than twice the fastest, say which test files dominate it; do not reorder tests.

  **If Vitest cannot merge coverage with the floor applied**, stop and report back with what you tried; do not ship shards without the floor.

- [ ] **Step 2: Write the failing tests.** In `scripts/release/checks.test.ts`: `testShards('full')` is `[1,2,3,4]`; `testShards('code')` and `testShards('content')` are `[1]`; `shardCommand('2/4')` contains `--shard=2/4`, `--coverage` and the same `--exclude client/tests/build-output.test.ts` as `npm run test:coverage`; `mergeCommand()` contains `--coverage` and no threshold override. In `scripts/release/ci-workflow.test.ts`: `jobs.test.if` is `always()`; `jobs.test.needs` is `['release-scope','pull-request-result','test-shard']`; its first run step's env has `MAY_BE_SKIPPED` exactly `${{ needs.pull-request-result.outputs.passed == 'true' }}` and runs `node scripts/release/checks.mjs collect`; `jobs['test-shard'].if` contains `needs.pull-request-result.outputs.passed != 'true'` and its matrix `shard` is `${{ fromJSON(needs.release-scope.outputs.test_shards) }}`; the download step and every artifact upload have `continue-on-error: true`; the collector's `RELEASE_TEST_SHARDS` equals `String(testShards('full').length)`. Move `test` out of Task 2's slow-job assertion and put `test-shard` in.

- [ ] **Step 3: Run, see them fail, implement, see them pass**

  Run: `npx vitest run scripts/release && npm run check`

- [ ] **Step 4: Prove the fallback.** With `test-results/vitest-blob/` holding three of the four blobs, run `RELEASE_TEST_SHARDS=4 RELEASE_BASE=$(git rev-parse HEAD) node scripts/release/checks.mjs coverage` just long enough to see the `::warning::` and `npm run test:coverage` starting; stop it there.

- [ ] **Step 5: Commit.**

---

### Task 6: The browser tests split and `e2e` collects them

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `scripts/release/ci-workflow.test.ts`

**Workflow:**

- `e2e-app`: today's `e2e` job without the fixture-specs step; `needs: [release-scope, pull-request-result]`, `if: needs.release-scope.outputs.scope == 'full' && needs.pull-request-result.outputs.passed != 'true'`; its report artifact named `playwright-report-app`.
- `e2e-fixtures`: checkout, setup-node, the Playwright cache and install steps, `npm ci`, then `npm run test:fixtures:browser`; same `needs`, `if` and `runs-on: ubuntu-24.04`, `timeout-minutes: 25`; report artifact `playwright-report-fixtures`. No build step if Step 1 shows it needs none.
- `e2e`, the collector, shaped as `test` is: `needs: [release-scope, pull-request-result, e2e-app, e2e-fixtures]`, `if: always()`, checkout, then `node scripts/release/checks.mjs collect` with `GATES` the two gate results, `PARTS: ${{ needs.e2e-app.result }} ${{ needs.e2e-fixtures.result }}`, and `MAY_BE_SKIPPED: ${{ needs.pull-request-result.outputs.passed == 'true' || needs.release-scope.outputs.scope != 'full' }}`.
- `public-copy-contracts` is untouched apart from Task 2's gate.

- [ ] **Step 1: Prove the fixture specs need no build.** In a tree with no `dist/` (`mv dist /tmp/…` if one exists, and put it back after):

  Run: `npm run test:fixtures:browser`
  Expected: exit 0 with the same passed and skipped counts as CI on 2026-12-17 (89 passed is the run that had 1 failure; a green run shows 90 passed). If a spec needs `dist/`, keep the two build steps in `e2e-fixtures` and say so.

- [ ] **Step 2: Write the failing test** in `scripts/release/ci-workflow.test.ts`: `jobs.e2e.if` is `always()`; its `needs` are the four above; its collect step's `PARTS` and `MAY_BE_SKIPPED` are exactly the strings above; `e2e-app` and `e2e-fixtures` both carry the scope-and-`!= 'true'` condition; the steps of `e2e-app` and `e2e-fixtures` together run each of `npm run test:e2e`, `npm run qa:operator`, `npm run test:workspace:browser`, `npm run test:fixtures:browser` exactly once; replace `e2e` with the two part jobs in the slow-job assertion; `deployment-admission` still needs `e2e`.

- [ ] **Step 3: Run, see it fail, implement, see it pass**

  Run: `npx vitest run scripts/release && npm run check`

- [ ] **Step 4: Commit.**

---

### Task 7: The runbook, and the whole thing checked

**Files:**
- Modify: `docs/runbooks/ci-gated-deploy-2026-07-16.md` ("How a deploy happens")
- Modify: `DEPLOYMENT.md` only where it describes CI's jobs or the deploy wait, if it does

- [ ] **Step 1: Update "How a deploy happens"** so its numbered steps are true again: step 2 says main's CI runs the quick jobs on every push and skips the slow ones only when a pull request's run passed on the same content and base (name the job `pull-request-result` and the record `tested tree <tree> on <base>`), otherwise runs everything; add one paragraph, "When main runs everything", listing the cases (a direct push, a stale pull request, a failed or cancelled run, a lookup error, a timeout); and say the deploy step reads both services every 5 seconds. Plain sentences, no new headings beyond that paragraph's. Every path, npm script and link it names must exist (the docs guard checks).

- [ ] **Step 2: Run everything this change can touch**

  Run: `npm run check && npx vitest run scripts/release scripts/docs scripts/command-safety.test.ts server/tests/render-deploy-ci-contract.test.ts server/tests/worker-entrypoint.test.ts scripts/verify-client-env.test.ts`
  Expected: PASS.

- [ ] **Step 3: Read the finished `ci.yml` top to bottom once** against the spec's "Fail closed" list and Global Constraints, and list anything that does not hold.

- [ ] **Step 4: Commit.**
