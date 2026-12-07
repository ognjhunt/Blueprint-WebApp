// Lane C (pre-outreach test 2026-12-07): the answer-journey harness with the described job's name check set by
// QA_K_NAME_CHECK ("off" = the rule-based fallback; anything else leaves it on, scripted), the job brief's own caps and
// the day's intake caps passed through. Loopback emulators only, synthetic data only. Never used outside this lane.
import { launchReliabilityHarness, reliabilityHarnessEnv } from './reliability-local-app.mjs';

const port = Number(process.env.ANSWER_JOURNEY_APP_PORT ?? '4503');
const env = reliabilityHarnessEnv({ project: 'demo-blueprint-reliability', port, storage: process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199' });
Object.assign(env, {
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080',
  BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED: '1',
  GEMINI_API_KEY: 'harness-synthetic-not-a-key',
  FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099',
  TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET: 'harness-only-company-media-tickets',
});
if (process.env.QA_K_NAME_CHECK === 'off') env.BLUEPRINT_DESCRIBED_JOB_NAME_CHECK = 'off';
for (const [name, from] of [['BLUEPRINT_INTAKE_DAILY_LIMIT', 'QA_INTAKE_DAILY_LIMIT'], ['BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT',
  'QA_INTAKE_PER_IP_DAILY_LIMIT'], ['BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT', 'QA_INTAKE_PER_EMAIL_DAILY_LIMIT'],
  ['BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT', 'QA_INTAKE_EMAIL_DAILY_LIMIT']]) {
  if (/^\d{1,4}$/.test(process.env[from] ?? '')) env[name] = process.env[from];
}
launchReliabilityHarness('scripts/qa/answer-journey-local-app.ts', env);
