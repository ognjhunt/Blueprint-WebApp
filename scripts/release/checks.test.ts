// @vitest-environment node
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { collected, publicSurfaceTouched, releaseScope, safetyTests, siteDecisionFiles } from './checks.mjs';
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
