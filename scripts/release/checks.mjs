import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Helpers that decide what a site sees on its job page or intake form, or
// whether a job starts (caps, invitee allowlist, screening, outcome, withdrawal).
// Read from what client/src/pages/SelfCaptureUpload.tsx,
// client/src/components/site/SiteCaptureStart.tsx and server/routes/
// {inbound-request,self-capture-uploads,site-task-brief}.ts import. A change to
// one of them gets the full browser suites, not only its related unit tests.
/** Tests every `code`-scoped release also runs, whatever it changed. */
export const safetyTests = ['server/tests/auth-middleware.test.ts', 'server/tests/capture-owner-route-auth.test.ts',
  'server/tests/agent-private-evidence.test.ts'];

export const siteDecisionFiles = new Set([
  ...['betaAbuseCaps', 'betaPolicyScreeningContract', 'betaPolicyScreeningHold', 'captureUploadAuthorization',
    'descriptionAuthority', 'inboundRequestCommit', 'inviteeAllowlist',
    'recordingConsent', 'siteAssessmentPublic', 'siteTaskBrief', 'taskLifecycleNotifications',
    'taskPreparationOutcome', 'taskStatusProjection', 'websiteBrowserUploadStatus', 'websiteCaptureWithdrawal',
    'websitePreparationStatus', 'websiteRunClosure'].map(name => `server/utils/${name}.ts`),
  ...['footageNotice', 'invitationPrivacy', 'recordingRightsStatement',
    'selfCaptureVideo', 'siteCaptureDraft', 'siteCaptureDurability', 'siteClaim', 'siteSubmissionAuthority',
    'taskConfirmationStatement'].map(name => `client/src/lib/${name}.ts`),
]);
// Explicit content and backend/helper paths use related tests plus safety tests.
// Unknown paths, route composition, UI, rules, dependencies and CI fail to full.
export function releaseScope(files) {
  if (!files.length) return 'full';
  if (files.some(file => siteDecisionFiles.has(file))) return 'full';
  const content = /^(client\/src\/data\/qualifyingEnvironments\.ts|client\/src\/lib\/captureGroundedLanguage\.ts)$/;
  if (files.every(file => content.test(file))) return 'content';
  // Backend/helper releases get their dependency-related tests plus the fixed
  // safety floor. Route composition, UI, rules, migrations, dependencies,
  // workflow and unknown paths retain full browser/integration verification.
  const targetedCode = /^(server\/(utils|agents)\/.+\.ts|client\/src\/lib\/.+\.ts|server\/tests\/.+\.test\.ts|client\/tests\/lib\/.+\.test\.ts)$/;
  return files.every(file => targetedCode.test(file) || content.test(file)) ? 'code' : 'full';
}
// Public-surface copy contracts (brand-polish route table, pricing copy) must
// run whenever anything that can change public copy changes, even when the
// release scope is narrower than `full` (e.g. client/src/lib/evaluationPricing.ts
// or a content-only data edit). An empty or unknown base fails closed to true.
export function publicSurfaceTouched(files) {
  if (!files.length) return true;
  const publicSurface = /^(client\/src\/|e2e\/|server\/routes\/site-content\.ts$|scripts\/qa\/)/;
  return files.some(file => publicSurface.test(file));
}
export function changedFiles(base) {
  execFileSync('git', ['rev-parse', '--verify', `${base}^{commit}`]);
  return execFileSync('git', ['diff', '--name-only', '-z', base, 'HEAD'], {encoding:'utf8'})
    .split('\0').filter(Boolean);
}
// A job that collects other jobs' results passes only when every gate passed
// and its parts either all passed, or were all skipped because main took the
// pull request's result. A failed, cancelled or partly skipped set fails, so a
// collector never reads as passed because its parts did not run.
export function collected({ gates, parts, mayBeSkipped }) {
  if (!gates.length || !parts.length) return false;
  if (!gates.every(result => result === 'success')) return false;
  return parts.every(result => result === 'success') || (mayBeSkipped === true && parts.every(result => result === 'skipped'));
}
// The full scope's unit tests run as four shards side by side; every other scope
// runs its few tests whole. The floor is a measure of the whole suite, so a shard
// collects coverage with the floor off and writes a blob; `coverage` merges the
// blobs and applies the floor from vitest.config.ts once, to the whole.
export const testShards = scope => scope === 'full' ? [1, 2, 3, 4] : [1];
const blobs = 'test-results/vitest-blob';
export const shardCommand = shard => ['vitest', 'run', '--coverage', '--exclude', 'client/tests/build-output.test.ts',
  // Naming reporters turns off vitest's default github-actions reporter in CI; it is named again so a failing test
  // in a shard still shows as an annotation on the pull request.
  `--shard=${shard}`, '--reporter=default', '--reporter=blob', '--reporter=github-actions',
  `--outputFile.blob=${blobs}/blob-${shard.replace('/', '-')}.json`,
  ...['lines', 'functions', 'statements', 'branches'].map(metric => `--coverage.thresholds.${metric}=0`)];
export const mergeCommand = () => ['vitest', 'run', `--merge-reports=${blobs}`, '--coverage'];
/** True only when the names are exactly `blob-1-n.json` … `blob-n-n.json`, one per shard and nothing else. */
export function shardReportsComplete(names, n) {
  if (!Number.isInteger(n) || n < 1 || names.length !== n) return false;
  const expected = new Set(Array.from({ length: n }, (_, i) => `blob-${i + 1}-${n}.json`));
  return names.every(name => expected.has(name)) && new Set(names).size === n;
}
const results = value => (value ?? '').split(/\s+/).filter(Boolean);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'collect') {
  const gates = results(process.env.GATES), parts = results(process.env.PARTS);
  const mayBeSkipped = process.env.MAY_BE_SKIPPED === 'true';
  if (!collected({ gates, parts, mayBeSkipped })) {
    console.error(`collect: not passed (gates: ${gates.join(' ') || 'none'}; parts: ${parts.join(' ') || 'none'}; may be skipped: ${mayBeSkipped})`);
    process.exit(1);
  }
  console.log(JSON.stringify({ gates, parts, mayBeSkipped, collected: true }));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'coverage') {
  // Anything but exactly one blob per shard, under its own name and with nothing else there, runs the whole suite
  // with the floor, as before shards.
  const shards = Number(process.env.RELEASE_TEST_SHARDS);
  const found = existsSync(blobs) ? readdirSync(blobs) : [];
  if (shardReportsComplete(found, shards)) execFileSync('npx', mergeCommand(), {stdio:'inherit'});
  else {
    const what = found.length ? found.map(name => name.replace(/[^\w.-]/g, '?')).join(', ') : 'nothing';
    const n = process.env.RELEASE_TEST_SHARDS;
    console.log(`::warning::Expected exactly blob-1-${n}.json … blob-${n}-${n}.json in ${blobs}, found ${what}; running the whole suite with coverage instead`);
    execFileSync('npm', ['run','test:coverage'], {stdio:'inherit'});
  }
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  const base = process.env.RELEASE_BASE;
  // A missing/zero push base is deliberately broad, never an empty green test run.
  const files = base && !/^0+$/.test(base) ? changedFiles(base) : [];
  const scope = files.some(file => !existsSync(file)) ? 'full' : releaseScope(files);
  if (mode === 'scope') {
    if (!process.env.GITHUB_OUTPUT) throw Error('github_output_missing');
    const publicSurface = publicSurfaceTouched(files);
    appendFileSync(process.env.GITHUB_OUTPUT,
      `scope=${scope}\npublic_surface=${publicSurface}\ntest_shards=${JSON.stringify(testShards(scope))}\n`);
    console.log(JSON.stringify({scope, publicSurface, changedFiles:files.length}));
  } else if (mode === 'test') {
    const start = Date.now(), shard = process.env.RELEASE_TEST_SHARD || '1/1';
    const [index, count] = (shard.match(/^(\d+)\/(\d+)$/) ?? []).slice(1).map(Number);
    if (!(index >= 1 && index <= count)) throw Error(`release_test_shard_invalid:${shard}`);
    if (count > 1 && scope !== 'full') throw Error(`release_test_shard_not_full:${shard}:${scope}`);
    if (count > 1) execFileSync('npx', shardCommand(shard), {stdio:'inherit'});
    else if (scope === 'full') execFileSync('npm', ['run','test:coverage'], {stdio:'inherit'});
    else {
      for (const file of [...files, ...safetyTests]) if (!existsSync(file)) throw Error(`release_file_missing:${file}`);
      // --passWithNoTests is deliberately absent: no related coverage fails closed.
      const sources = files.filter(file => !/\.(test|spec)\.[tj]sx?$/.test(file));
      const changedTests = files.filter(file => /\.(test|spec)\.[tj]sx?$/.test(file));
      if (sources.length) execFileSync('npx', ['vitest','related','--run',...sources], {stdio:'inherit'});
      if (changedTests.length) execFileSync('npx', ['vitest','run',...changedTests], {stdio:'inherit'});
      execFileSync('npx', ['vitest','run',...safetyTests], {stdio:'inherit'});
    }
    console.log(JSON.stringify({scope,shard,elapsedMs:Date.now()-start}));
  } else throw Error('usage: checks.mjs scope|test|coverage|collect');
}
