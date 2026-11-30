import { defineConfig } from "@playwright/test";
import journey from "./playwright.answer-journey.config";

/**
 * The stress test of 2026-11-29 (both sides of the describe-first workflow): its drivers live in `e2e/qa-stress/` and run
 * on the core journey's harness (real handlers, Firebase emulators, scripted model passes, an outbox that never reaches a
 * mail provider), one worker, outside the default browser group and the core journey. Run under the emulators:
 *   npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth --project demo-blueprint-reliability \
 *     --config firebase.json "npx playwright test --config playwright.qa-stress.config.ts --trace off"
 */
export default defineConfig({ ...journey, testMatch: [/e2e\/qa-stress\/.*\.spec\.ts$/], testIgnore: [], timeout: 600_000 });
