// @vitest-environment node
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { recordName } from './pull-request-result.mjs';
import { testShards } from './checks.mjs';

const workflow = parse(fs.readFileSync('.github/workflows/ci.yml', 'utf8'));
const jobs = workflow.jobs;
const slowJobs = ['core-journey', 'test-shard', 'e2e-app', 'e2e-fixtures', 'public-copy-contracts'];
const mayBeSkipped = "${{ needs.pull-request-result.outputs.passed == 'true' }}";
// The browser parts run only on the full scope, so on any other scope they are skipped too.
const e2eMayBeSkipped = "${{ needs.pull-request-result.outputs.passed == 'true' || needs.release-scope.outputs.scope != 'full' }}";
const browserPartCondition = "needs.release-scope.outputs.scope == 'full' && needs.pull-request-result.outputs.passed != 'true'";
const record = 'tested tree ${{ needs.release-scope.outputs.tree }} on ${{ needs.release-scope.outputs.base }}';
const collectRun = 'node scripts/release/checks.mjs collect';
type Step = { name?: string, uses?: string, run?: string, env?: Record<string, string>, 'continue-on-error'?: boolean };
const collectStep = (id: string) => jobs[id].steps.find(({ run }: Step) => run === collectRun);

/** Every string in the workflow, keys included, with the path that leads to it. */
function strings(value: unknown, path: string[] = []): { path: string[], text: string }[] {
  if (typeof value === 'string') return [{ path, text: value }];
  if (Array.isArray(value)) return value.flatMap((item, index) => strings(item, [...path, String(index)]));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => [{ path, text: key }, ...strings(item, [...path, key])]);
  }
  return [];
}

describe('CI workflow shape', () => {
  it('decides on every run, with only read access', () => {
    expect(jobs['pull-request-result'].if).toBeUndefined();
    expect(jobs['pull-request-result'].permissions).toEqual({actions:'read', contents:'read', issues:'read', 'pull-requests':'read'});
  });
  it('pins the deciding job whole: no needs, nothing that may fail quietly, and its output read from its one step', () => {
    const job = jobs['pull-request-result'];
    expect(job.needs).toBeUndefined();
    expect(job['continue-on-error']).toBeUndefined();
    for (const step of job.steps) expect(step['continue-on-error'], JSON.stringify(step)).toBeUndefined();
    expect(job.outputs).toEqual({ passed: '${{ steps.result.outputs.passed }}' });
    expect(job.steps.find(({ id }: { id?: string }) => id === 'result')).toEqual({
      id: 'result',
      env: { GH_TOKEN: '${{ github.token }}', BEFORE_SHA: '${{ github.event.before }}' },
      run: 'node scripts/release/pull-request-result.mjs result',
    });
  });
  it('reads the pushed commit and its parents in the deciding job', () => {
    expect(jobs['pull-request-result'].steps[0]).toEqual({uses:'actions/checkout@v4', with:{'fetch-depth':2}});
  });
  it('skips each slow job only when the pull request result passed', () => {
    for (const id of slowJobs) {
      expect(jobs[id].needs, id).toEqual(expect.arrayContaining(['release-scope', 'pull-request-result']));
    }
    expect(Object.fromEntries(slowJobs.map(id => [id, jobs[id].if]))).toEqual({
      'core-journey': "needs.release-scope.outputs.scope != 'content' && needs.pull-request-result.outputs.passed != 'true'",
      'test-shard': "needs.pull-request-result.outputs.passed != 'true'",
      'e2e-app': browserPartCondition,
      'e2e-fixtures': browserPartCondition,
      'public-copy-contracts': "needs.release-scope.outputs.scope != 'full' && needs.release-scope.outputs.public_surface == 'true' && needs.pull-request-result.outputs.passed != 'true'",
    });
  });
  it('reads the result nowhere else and by no other spelling', () => {
    // Any read of the deciding job's outputs: dotted, bracketed, every needed job's outputs at once (`needs.*.outputs`),
    // or the whole needs context at once. `needs.*.result` reads no output and stays allowed.
    const reads = /pull-request-result\W*outputs|needs\s*\[|\(\s*needs\s*\)|needs\s*\.\s*\*\s*\.\s*outputs/;
    for (const { path, text } of strings(workflow)) {
      const inJobCondition = path.length === 3 && path[0] === 'jobs' && path[2] === 'if';
      // The other reads: a collector's step tells `collect` its parts may have been skipped, each collector in its
      // own exact value: `test` and `e2e`, and no other job.
      const [top, id, steps, index, env, key] = path;
      const allowed = id === 'test' ? mayBeSkipped : id === 'e2e' ? e2eMayBeSkipped : undefined;
      const collectorMayBeSkipped = path.length === 6 && top === 'jobs' && steps === 'steps' && env === 'env' && key === 'MAY_BE_SKIPPED'
        && jobs[id].steps[index].run === collectRun && allowed !== undefined && text === allowed;
      if (collectorMayBeSkipped) continue;
      let rest = text;
      if (inJobCondition) rest = rest.replaceAll("needs.pull-request-result.outputs.passed != 'true'", '');
      expect(rest, path.join('.')).not.toMatch(reads);
    }
  });
  it('keeps the fast required jobs unconditional', () => {
    for (const id of ['check', 'build', 'rules-emulator']) {
      expect(jobs[id].needs, id).toBeUndefined();
      expect(jobs[id].if, id).toBeUndefined();
    }
  });
  it('keeps every job branch protection requires', () => {
    expect(Object.keys(jobs)).toEqual(expect.arrayContaining(['build', 'check', 'test', 'e2e', 'rules-emulator']));
  });
  it('writes the record on pull requests under the name main looks for', () => {
    expect(jobs['tested-content'].name).toBe(record);
    expect(jobs['tested-content'].needs).toBe('release-scope');
    expect(jobs['tested-content'].if).toBe("github.event_name == 'pull_request'");
    expect(jobs['release-scope'].outputs.tree).toBe('${{ steps.record.outputs.tree }}');
    expect(jobs['release-scope'].outputs.base).toBe('${{ steps.record.outputs.base }}');
    expect(jobs['release-scope'].steps.find(({ id }: { id?: string }) => id === 'record')).toEqual({
      id: 'record',
      env: {
        PULL_REQUEST_HEAD: '${{ github.event.pull_request.head.sha }}',
        RELEASE_BASE: '${{ github.event.pull_request.base.sha || github.event.before }}',
      },
      run: 'node scripts/release/pull-request-result.mjs record',
    });
    expect(recordName('${{ needs.release-scope.outputs.tree }}', '${{ needs.release-scope.outputs.base }}'))
      .toBe(jobs['tested-content'].name);
  });
  it('runs the core journey as lanes side by side, each to its end', () => {
    const coreJourney = jobs['core-journey'];
    expect(coreJourney.strategy['fail-fast']).toBe(false);
    const lanes: { lane: string, run: string }[] = coreJourney.strategy.matrix.include;
    expect(lanes.map(({ lane }) => lane)).toEqual(['journey', 'site-journeys', 'gates', 'links-intake']);
    expect(coreJourney.steps.at(-1)).toEqual({ name: 'Run the ${{ matrix.lane }} lane', run: '${{ matrix.run }}' });
    // A short name per leg; without it GitHub names each leg from all its matrix values, the whole `run` included.
    expect(coreJourney.name).toBe('core-journey (${{ matrix.lane }})');
  });
  it('drops nothing the core journey ran before it became lanes', () => {
    const intake = (project: string) => 'npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth'
      + ' --project demo-blueprint-reliability --config firebase.json'
      + ` "npx playwright test --config playwright.intake-emulator.config.ts --project ${project} --trace off"`;
    const lanes = jobs['core-journey'].strategy.matrix.include.map(({ lane, run }: { lane: string, run: string }) => [lane, run]);
    expect(Object.fromEntries(lanes)).toEqual({
      journey: 'ANSWER_JOURNEY_PART=journey-core npm run test:core-journey',
      'site-journeys': 'ANSWER_JOURNEY_PART=site-journeys npm run test:core-journey',
      gates: 'npm run test:core-journey:gates',
      'links-intake': `npm run test:company-links\n${intake('intake-backend')}\n${intake('intake-durability')}\n`,
    });
  });
  it('keeps the core journey on its gates, machine and time limit', () => {
    expect(jobs['core-journey'].needs).toEqual(expect.arrayContaining(['release-scope', 'pull-request-result']));
    expect(jobs['core-journey']['timeout-minutes']).toBe(25);
    expect(jobs['core-journey']['runs-on']).toBe('ubuntu-24.04');
  });
  it('runs the unit tests as shards side by side, each to its end', () => {
    const shard = jobs['test-shard'];
    expect(shard.needs).toEqual(['release-scope', 'pull-request-result']);
    expect(shard.strategy['fail-fast']).toBe(false);
    expect(shard.strategy.matrix.shard).toBe('${{ fromJSON(needs.release-scope.outputs.test_shards) }}');
    expect(jobs['release-scope'].outputs.test_shards).toBe('${{ steps.scope.outputs.test_shards }}');
    const run = shard.steps.find(({ run }: { run?: string }) => run === 'node scripts/release/checks.mjs test');
    expect(run.env.RELEASE_TEST_SHARD).toBe('${{ matrix.shard }}/${{ strategy.job-total }}');
    expect(shard.steps.map(({ name }: { name?: string }) => name)).toContain('Verify tests did not mutate tracked files');
    const upload = shard.steps.find(({ uses }: { uses?: string }) => uses === 'actions/upload-artifact@v4');
    expect(upload.with).toEqual({ name: 'vitest-blob-${{ matrix.shard }}', path: 'test-results/vitest-blob',
      'if-no-files-found': 'ignore', 'retention-days': 1 });
  });
  it('collects the shards in test, which passes only when they passed or the pull request result stood in', () => {
    expect(jobs.test.if).toBe('always()');
    expect(jobs.test.needs).toEqual(['release-scope', 'pull-request-result', 'test-shard']);
    expect(jobs.test['continue-on-error']).toBeUndefined();
    expect(collectStep('test')).toEqual({
      name: 'The shards passed, or the pull request\'s result stood in for them',
      env: { GATES: '${{ needs.release-scope.result }} ${{ needs.pull-request-result.result }}',
        PARTS: '${{ needs.test-shard.result }}', MAY_BE_SKIPPED: mayBeSkipped },
      run: collectRun,
    });
  });
  it('merges the shards with the coverage floor, after they passed on the full scope', () => {
    const steps = jobs.test.steps.slice(jobs.test.steps.indexOf(collectStep('test')) + 1);
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(step.if, step.name).toBe("needs.test-shard.result == 'success' && needs.release-scope.outputs.scope == 'full'");
    }
    const download = steps.find(({ uses }: { uses?: string }) => uses === 'actions/download-artifact@v4');
    expect(download.with).toEqual({ pattern: 'vitest-blob-*', 'merge-multiple': true, path: 'test-results/vitest-blob' });
    const coverage = steps.find(({ run }: { run?: string }) => run === 'node scripts/release/checks.mjs coverage');
    expect(String(coverage.env.RELEASE_TEST_SHARDS)).toBe(String(testShards('full').length));
    expect(steps.find(({ name }: { name?: string }) => name === 'Upload coverage').with.path).toBe('coverage');
  });
  it('runs the browser parts side by side, on the full scope only', () => {
    for (const id of ['e2e-app', 'e2e-fixtures']) {
      expect(jobs[id].needs, id).toEqual(['release-scope', 'pull-request-result']);
      expect(jobs[id].if, id).toBe(browserPartCondition);
      expect(jobs[id]['runs-on'], id).toBe('ubuntu-24.04');
    }
    expect(jobs['e2e-fixtures']['timeout-minutes']).toBe(25);
  });
  it('drops nothing e2e ran before it became parts, and runs each browser command once', () => {
    const runs = ['e2e-app', 'e2e-fixtures'].flatMap((id) => jobs[id].steps.map(({ run }: { run?: string }) => run ?? ''));
    for (const command of ['npm run test:e2e', 'npm run qa:operator', 'npm run test:workspace:browser',
      'npm run test:fixtures:browser']) {
      expect(runs.filter((run: string) => run.includes(command)), command).toHaveLength(1);
    }
  });
  it('builds both browser-test clients in e2e-app before any browser command, which run against the static build', () => {
    const steps: Step[] = jobs['e2e-app'].steps;
    const at = (run: string) => steps.findIndex(step => step.run === run);
    const builds = [at('npm run build'), at('npx vite build --mode development --outDir ../dist/e2e-auth-public')];
    for (const build of builds) expect(build).toBeGreaterThanOrEqual(0);
    for (const command of ['npm run test:e2e', 'npm run qa:operator', 'npm run test:workspace:browser']) {
      expect(at(command), command).toBeGreaterThan(Math.max(...builds));
    }
    for (const command of ['npm run test:e2e', 'npm run qa:operator']) {
      expect(steps[at(command)].env?.BLUEPRINT_E2E_STATIC, command).toBe('1');
    }
  });
  it('collects the browser parts in e2e, which passes only when they passed or were meant to be skipped', () => {
    expect(jobs.e2e.if).toBe('always()');
    expect(jobs.e2e.needs).toEqual(['release-scope', 'pull-request-result', 'e2e-app', 'e2e-fixtures']);
    expect(jobs.e2e['continue-on-error']).toBeUndefined();
    expect(jobs.e2e['runs-on']).toBe('ubuntu-latest');
    const collect = {
      name: 'The browser parts passed, or were skipped by the scope or the pull request\'s result',
      env: { GATES: '${{ needs.release-scope.result }} ${{ needs.pull-request-result.result }}',
        PARTS: '${{ needs.e2e-app.result }} ${{ needs.e2e-fixtures.result }}', MAY_BE_SKIPPED: e2eMayBeSkipped },
      run: collectRun,
    };
    expect(collectStep('e2e')).toEqual(collect);
    expect(jobs.e2e.steps).toEqual([{ uses: 'actions/checkout@v4' }, collect]);
  });
  it('never fails a job because artifact storage refused an upload or a download', () => {
    for (const [id, job] of Object.entries(jobs) as [string, { steps?: { uses?: string, 'continue-on-error'?: boolean }[] }][]) {
      for (const step of job.steps ?? []) {
        if (/^actions\/(upload|download)-artifact@/.test(step.uses ?? '')) expect(step['continue-on-error'], id).toBe(true);
      }
    }
  });
  it('lets no job fail quietly, and no step but an artifact upload or download', () => {
    for (const [id, job] of Object.entries(jobs) as [string, { 'continue-on-error'?: unknown, steps?: Step[] }][]) {
      expect(job['continue-on-error'], id).toBeUndefined();
      for (const step of job.steps ?? []) {
        if (step['continue-on-error'] === undefined) continue;
        expect(step.uses ?? '', `${id}: ${step.name ?? step.run}`).toMatch(/^actions\/(upload|download)-artifact@/);
      }
    }
  });
  it('holds deployment admission on the decision and every check', () => {
    expect(jobs['deployment-admission'].needs).toEqual(expect.arrayContaining(['pull-request-result', 'test', 'e2e',
      'core-journey', 'public-copy-contracts', 'check', 'build', 'rules-emulator']));
  });
});
