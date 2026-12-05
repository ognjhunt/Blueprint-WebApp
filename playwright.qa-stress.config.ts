import { defineConfig } from "@playwright/test";
import journey from "./playwright.answer-journey.config";
// Options of a run, off unless set (stress test 2026-12-04): QA_PACE=person, QA_THROTTLE=fast3g, QA_PHONE=390
// (`e2e/helpers/personPace.ts`). Imported here so every worker of the stress, matrix and WebKit configs takes them.
import { PACE_FACTOR } from "./e2e/helpers/personPace";

/**
 * The stress test of 2026-11-29 (both sides of the describe-first workflow): its drivers live in `e2e/qa-stress/` and run
 * on the core journey's harness (real handlers, Firebase emulators, scripted model passes, an outbox that never reaches a
 * mail provider), one worker, outside the default browser group and the core journey. Each lane is written for a fresh
 * emulator (its companies, its day's email limits), so run each file in its own emulator session:
 *   bash scripts/qa/run-qa-stress-lanes.sh [lane ...]
 * One lane by hand:
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-stress.config.ts e2e/qa-stress/<lane>.spec.ts --trace off"
 */
// The matrix's run id (e2e/qa-stress/qa-matrix-lib.ts), set once in the runner so every worker shares it.
process.env.QA_MATRIX_RUN ||= Date.now().toString(36).slice(-5);

// The matrix (`qa-matrix-*`) runs on its own config, `playwright.qa-matrix.config.ts`, which keeps its evidence.
export default defineConfig({ ...journey, testMatch: [/e2e\/qa-stress\/.*\.spec\.ts$/], testIgnore: [/e2e\/qa-stress\/qa-matrix-/],
  timeout: 600_000 * PACE_FACTOR });
