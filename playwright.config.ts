import { defineConfig } from '@playwright/test';

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;
const operatorQaFakeAuthEnabled = process.env.VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH === '1';
const webServerEnvPrefix = [
  'BLUEPRINT_E2E=1',
  process.env.BLUEPRINT_E2E_STATIC === '1' ? 'BLUEPRINT_E2E_STATIC=1' : '',
  process.env.BLUEPRINT_E2E_STATIC_DIR
    ? `BLUEPRINT_E2E_STATIC_DIR=${process.env.BLUEPRINT_E2E_STATIC_DIR}`
    : '',
  operatorQaFakeAuthEnabled ? 'VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1' : '',
  // The test server never runs background delivery or monitoring, and never
  // uses a live Firebase credential that the shell happens to hold. With
  // BLUEPRINT_E2E=1 the server also initialises Firebase only when both the
  // Firestore and the Storage emulator hosts are set, whatever credentials the
  // machine holds (client/src/lib/firebaseAdmin.ts).
  'BLUEPRINT_DISABLE_OPS_AUTOMATION_SCHEDULER=1',
  process.env.BLUEPRINT_E2E_ALLOW_LIVE_FIREBASE === '1'
    ? 'BLUEPRINT_E2E_ALLOW_LIVE_FIREBASE=1'
    : 'FIREBASE_SERVICE_ACCOUNT_JSON= GOOGLE_APPLICATION_CREDENTIALS=',
]
  .filter(Boolean)
  .join(' ');

export default defineConfig({
  testDir: './e2e',
  // The posting form's own tests need a build with posting on: `npm run test:fixtures:browser`, project `posting`.
  grepInvert: /@posting/,
  // job-companies.spec.ts renders an authenticated admin surface and requires
  // VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1 (no real Firebase credentials exist
  // in CI or most dev setups) plus its own isolated server/port — both set up
  // by `npm run qa:operator` (scripts/qa/run-operator-surfaces.ts), which
  // targets that file directly. It is excluded from the default sweep so a
  // plain `playwright test` run doesn't load it without that bypass.
  testIgnore: ['**/qa-stress/**', '**/site-intake-first.spec.ts', '**/private-task-updates.spec.ts', '**/site-intake-durability.spec.ts', '**/reliability-program-intake.spec.ts', '**/site-intake-backend-reliability.spec.ts', '**/site-intake-recovery.spec.ts', '**/site-private-link-reliability.spec.ts', '**/site-answer-journey.spec.ts', '**/site-answer-stress-flows.spec.ts', '**/site-journey-*.spec.ts', '**/outreach-company-links.spec.ts', '**/outreach-site-*.spec.ts', '**/invited-site-beta.spec.ts', ...(operatorQaFakeAuthEnabled
    ? ['**/workspace-account-setup.spec.ts']
    : [
        '**/workspace-account-setup.spec.ts',
        // Signs in with the operator QA bypass: `npm run qa:operator`.
        '**/job-companies.spec.ts',
        '**/admin-owner-tools.spec.ts',
      ])],
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL,
    trace: 'on-first-retry',
    // Sandboxed/cloud environments that pre-provision a system Chromium can
    // point this at the binary instead of downloading the pinned browser
    // build. Unset (the CI/dev default) keeps Playwright's own browsers.
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
      : {}),
  },
  webServer: {
    command: `${webServerEnvPrefix ? `${webServerEnvPrefix} ` : ''}PORT=${port} npx tsx server/index.ts`,
    url: baseURL,
    reuseExistingServer: !process.env.CI && !operatorQaFakeAuthEnabled,
    timeout: 300_000,
  },
});
