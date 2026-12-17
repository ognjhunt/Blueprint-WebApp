// @vitest-environment node
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { collected, mergeCommand, publicSurfaceTouched, releaseScope, safetyTests, shardCommand, shardReportsComplete,
  siteDecisionFiles, testShards }
  from './checks.mjs';
describe('public-surface copy contracts', () => {
  it('run for any public copy source even when the release scope is narrower than full', () => {
    expect(releaseScope(['client/src/lib/evaluationPricing.ts'])).toBe('code');
    expect(publicSurfaceTouched(['client/src/lib/evaluationPricing.ts'])).toBe(true);
    expect(publicSurfaceTouched(['client/src/data/qualifyingEnvironments.ts'])).toBe(true);
    expect(publicSurfaceTouched(['e2e/pricing.spec.ts'])).toBe(true);
    expect(publicSurfaceTouched(['server/routes/site-content.ts'])).toBe(true);
    expect(publicSurfaceTouched(['scripts/qa/run-operator-surfaces.ts'])).toBe(true);
    expect(publicSurfaceTouched([])).toBe(true);
  });
  it('skip backend-only changes', () => {
    expect(publicSurfaceTouched(['server/utils/agentCostTelemetry.ts', 'server/tests/x.test.ts'])).toBe(false);
  });
});
describe('release scope fails closed', () => {
  it('bounds content and makes sensitive, mixed and unknown changes full', () => {
    expect(releaseScope(['client/src/data/qualifyingEnvironments.ts'])).toBe('content');
    expect(releaseScope(['server/agents/startup-packs.ts', 'server/tests/startup-pack-versioning.test.ts'])).toBe('code');
    expect(releaseScope(['server/utils/agentCostTelemetry.ts'])).toBe('code');
    expect(releaseScope(['server/agents/communications-draft-budget.ts'])).toBe('code');
    for (const files of [[], ['server/routes/admin-agent.ts'],
      ['client/src/data/qualifyingEnvironments.ts','firestore.rules'], ['package-lock.json'],
      ['.github/workflows/deploy.yml'], ['client/src/pages/Home.tsx']]) {
      expect(releaseScope(files)).toBe('full');
    }
  });
});
describe('job-page and intake decision helpers get the full scope', () => {
  it('runs every browser suite when one of them changes, alone or with other helpers', () => {
    for (const file of ['server/utils/taskPreparationOutcome.ts', 'server/utils/taskStatusProjection.ts',
      'server/utils/websitePreparationStatus.ts', 'server/utils/taskLifecycleNotifications.ts',
      'server/utils/betaPolicyScreeningContract.ts', 'server/utils/betaAbuseCaps.ts', 'server/utils/inviteeAllowlist.ts',
      'server/utils/websiteCaptureWithdrawal.ts', 'client/src/lib/siteCaptureDraft.ts', 'client/src/lib/selfCaptureVideo.ts']) {
      expect(releaseScope([file]), file).toBe('full');
      expect(releaseScope(['server/utils/agentCostTelemetry.ts', file]), file).toBe('full');
    }
  });
  it('keeps other helpers at code scope', () => {
    expect(releaseScope(['server/utils/emailLayout.ts'])).toBe('code');
    expect(releaseScope(['client/src/lib/analytics.ts'])).toBe('code');
  });
  it('names only files that exist', () => {
    for (const file of [...siteDecisionFiles, ...safetyTests]) expect(fs.existsSync(file), file).toBe(true);
  });
});
describe('collecting jobs fail closed', () => {
  const gates = ['success', 'success'];
  it('pass when every gate and every part succeeded', () => {
    expect(collected({gates, parts:['success'], mayBeSkipped:false})).toBe(true);
  });
  it('take skipped parts only when they may be skipped', () => {
    expect(collected({gates, parts:['skipped'], mayBeSkipped:true})).toBe(true);
    expect(collected({gates, parts:['skipped'], mayBeSkipped:false})).toBe(false);
  });
  it('fail on any failed, skipped or cancelled gate, any failed or cancelled part, or a mix of passed and skipped parts', () => {
    for (const gate of ['failure', 'skipped', 'cancelled']) {
      expect(collected({gates:['success', gate], parts:['success'], mayBeSkipped:true}), gate).toBe(false);
    }
    for (const parts of [['failure'], ['cancelled'], ['success', 'skipped']]) {
      expect(collected({gates, parts, mayBeSkipped:true}), parts.join(' ')).toBe(false);
    }
  });
  it('fail when there is nothing to collect', () => {
    expect(collected({gates:[], parts:['success'], mayBeSkipped:false})).toBe(false);
    expect(collected({gates, parts:[], mayBeSkipped:true})).toBe(false);
  });
});
describe('the unit tests as shards', () => {
  const coverageScript: string = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts['test:coverage'];
  const exclude = coverageScript.match(/--exclude (\S+)/)![1];
  it('split the full scope four ways and run every other scope whole', () => {
    expect(testShards('full')).toEqual([1, 2, 3, 4]);
    expect(testShards('code')).toEqual([1]);
    expect(testShards('content')).toEqual([1]);
  });
  it('run a shard of the same suite as test:coverage, with coverage, into a blob report', () => {
    expect(exclude).toBe('client/tests/build-output.test.ts');
    const command = shardCommand('2/4');
    expect(command).toContain('--shard=2/4');
    expect(command).toContain('--coverage');
    expect(command[command.indexOf('--exclude') + 1]).toBe(exclude);
    expect(command).toContain('--reporter=blob');
    expect(command.find(arg => arg.startsWith('--outputFile.blob='))).toMatch(/^--outputFile\.blob=test-results\/vitest-blob\//);
  });
  it('pass every argument test:coverage passes vitest run', () => {
    const [vitest, run, ...args] = coverageScript.split(/\s+/).filter(Boolean);
    expect([vitest, run]).toEqual(['vitest', 'run']);
    expect(args.length).toBeGreaterThan(0);
    const command = shardCommand('1/4');
    for (const arg of args) expect(command, arg).toContain(arg);
  });
  it('still annotate a failing test on the pull request, alongside the console and blob reporters', () => {
    const reporters = shardCommand('1/4').filter(arg => arg.startsWith('--reporter='));
    expect(reporters).toEqual(['--reporter=default', '--reporter=blob', '--reporter=github-actions']);
  });
  it('merge only when every shard wrote exactly its own report and nothing else is there', () => {
    const blobs = (n: number) => Array.from({ length: n }, (_, i) => `blob-${i + 1}-${n}.json`);
    expect(shardReportsComplete(blobs(4), 4)).toBe(true);
    expect(shardReportsComplete([...blobs(4)].reverse(), 4)).toBe(true);
    expect(shardReportsComplete(blobs(4).slice(1), 4)).toBe(false);
    expect(shardReportsComplete([...blobs(4), 'stray.json'], 4)).toBe(false);
    expect(shardReportsComplete([...blobs(4).slice(1), 'stray.json'], 4)).toBe(false);
    expect(shardReportsComplete([...blobs(4).slice(1), 'blob-1-3.json'], 4)).toBe(false);
    expect(shardReportsComplete([...blobs(4).slice(1), blobs(4)[1]], 4)).toBe(false);
    for (const n of [0, -1, 1.5, NaN, Infinity]) expect(shardReportsComplete(blobs(4), n), String(n)).toBe(false);
    expect(shardReportsComplete([], 0)).toBe(false);
  });
  it('apply the coverage floor once, to the merged shards, as vitest.config.ts sets it', () => {
    const command = mergeCommand();
    expect(command).toContain('--coverage');
    expect(command).toContain('--merge-reports=test-results/vitest-blob');
    expect(command.filter(arg => /threshold/.test(arg))).toEqual([]);
  });
});
