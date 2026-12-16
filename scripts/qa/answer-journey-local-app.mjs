// The answer-journey harness: the reliability harness's stripped environment,
// plus the video reading switched on against a scripted (synthetic) video model
// and the Auth emulator for deployment-company and staff accounts.
import { launchReliabilityHarness, reliabilityHarnessEnv } from './reliability-local-app.mjs';

const port = Number(process.env.ANSWER_JOURNEY_APP_PORT ?? '4183');
const firestore = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
if (!/^127\.0\.0\.1:[0-9]{1,5}$/.test(firestore)) throw new Error('Core journey requires a loopback Firestore emulator');
// A second emulator slot (its own firebase config, scripts/qa/reliability-README.md) passes its own loopback ports.
const storage = process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199';
const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
if (!/^127\.0\.0\.1:[0-9]{1,5}$/.test(auth)) throw new Error('Core journey requires a loopback Auth emulator');
const env = reliabilityHarnessEnv({ project: 'demo-blueprint-reliability', port, storage });
Object.assign(env, {
  FIRESTORE_EMULATOR_HOST: firestore,
  // The coverage review reads the video. Its model sits behind the harness's
  // scripted reply; nothing reaches a real provider.
  BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED: '1',
  // A placeholder, never a key: the adapter only checks that one is configured,
  // and every request carrying it is answered inside the harness.
  GEMINI_API_KEY: 'harness-synthetic-not-a-key',
  // Company and staff accounts are real ID tokens from the local Auth emulator, verified by the product's middleware.
  FIREBASE_AUTH_EMULATOR_HOST: auth,
  TASK_UPDATE_REVIEWER_UIDS: "demo-task-reviewer",
  TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET: 'harness-only-company-media-tickets',
});
// A smaller upload limit for a run that tests a video over it (`outreach-site-walk.spec.ts`, the 2026-11-29 stress test):
// passed through only when set to a whole number of bytes; unset, the route keeps its own default (1,000,000,000 bytes).
if (/^[1-9][0-9]{0,11}$/.test(process.env.SELF_CAPTURE_MAX_UPLOAD_BYTES ?? '')) env.SELF_CAPTURE_MAX_UPLOAD_BYTES = process.env.SELF_CAPTURE_MAX_UPLOAD_BYTES;
// Opt-in, off by default (stress test, 2026-11-29): a run that tests Fullshift's internal test company names its one
// inbox, a synthetic address only (`internalTestCompany.ts`). Without it nothing is the internal test company.
const internalTestInbox = String(process.env.QA_INTERNAL_TEST_COMPANY_EMAIL ?? '').trim().toLowerCase();
if (/^[^\s@]+@[^\s@]+\.example\.test$/.test(internalTestInbox)) env.BLUEPRINT_INTERNAL_TEST_COMPANY_EMAIL = internalTestInbox;
// The stress test of 2026-11-29 (lane B): a run may lower the real intake caps to see what a site meets at them. Unset (the
// default), every cap keeps the value above or its production default; only a whole number is taken. QA_INTAKE_DAILY_LIMIT
// is the kill switch only (owner, 2026-12-02: no daily cap on new jobs): 0 closes intake, any other value caps nothing.
// QA_INTAKE_EMAIL_DAILY_LIMIT (stress test 2026-12-03): the day's first emails to unproven addresses, 40 by default; the
// job matrix posts more unproven jobs in one run than that, and raises it so each row is read with its own first email.
for (const [name, from] of [['BLUEPRINT_INTAKE_DAILY_LIMIT', 'QA_INTAKE_DAILY_LIMIT'], ['BLUEPRINT_INTAKE_PER_IP_DAILY_LIMIT',
  'QA_INTAKE_PER_IP_DAILY_LIMIT'], ['BLUEPRINT_INTAKE_PER_EMAIL_DAILY_LIMIT', 'QA_INTAKE_PER_EMAIL_DAILY_LIMIT'],
  ['BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT', 'QA_INTAKE_EMAIL_DAILY_LIMIT']]) {
  if (/^\d{1,4}$/.test(process.env[from] ?? '')) env[name] = process.env[from];
}
// Opt-in (stress test 2026-12-03): a built client folder inside the checkout's ignored output/ (or dist/), served as
// production serves it, so a run times pages as a site loads them; unset, Vite serves the source as before.
if (/^(?:output|dist)\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(process.env.QA_CLIENT_DIST ?? '') && !process.env.QA_CLIENT_DIST.includes('..'))
  env.QA_CLIENT_DIST = process.env.QA_CLIENT_DIST;
// Opt-in (perf measurement, 2026-12-12): brotli on the fly, as production's edge serves it (`edgeCompression` in
// reliability-local-app.ts). Passed through only when exactly 1; unset, responses are served raw as before.
if (process.env.QA_EDGE_COMPRESSION === '1') env.QA_EDGE_COMPRESSION = '1';
// Opt-in (perf measurement, 2026-12-12): the origin a local TLS front serves the app at (`run-core-flow.mjs --h2`,
// scripts/perf/h2-front.mjs), made its APP_URL so every link the server makes (`appOrigin()`: the job page it opens after
// "Post my job", emailed links) is on the origin the browser is on. Passed through only when exactly
// https://127.0.0.1:<port> on a port other than the app's; unset, APP_URL stays the app's own http://127.0.0.1:<port>.
const publicOrigin = /^https:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(process.env.QA_PUBLIC_ORIGIN ?? '');
if (publicOrigin && Number(publicOrigin[1]) <= 65535 && Number(publicOrigin[1]) !== port) env.APP_URL = publicOrigin[0];
// Opt-in (perf diagnosis, 2026-12-12): a trace of HTTP requests, Firestore transactions and writes
// (scripts/perf/server-trace.mjs) to a .server-trace.jsonl file under output/perf/. Unset, nothing is preloaded.
if (/^output\/perf\/[A-Za-z0-9._\/-]+\.server-trace\.jsonl$/.test(process.env.QA_SERVER_TRACE ?? '') && !process.env.QA_SERVER_TRACE.includes('..')) {
  env.QA_SERVER_TRACE = process.env.QA_SERVER_TRACE;
  env.NODE_OPTIONS = `--import=${new URL('../perf/server-trace.mjs', import.meta.url).href}`;
}
launchReliabilityHarness('scripts/qa/answer-journey-local-app.ts', env);
