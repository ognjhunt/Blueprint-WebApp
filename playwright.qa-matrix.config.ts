import { defineConfig } from "@playwright/test";
import stress from "./playwright.qa-stress.config";

/**
 * The stress matrix of 2026-12-03 (`e2e/qa-stress/qa-matrix-*.spec.ts`) on the stress harness. Playwright empties its
 * output folder at the start of every run; the default, `test-results/`, holds the matrix's evidence
 * (`test-results/qa-matrix/<row>/`), so one part's run would delete the parts before it. Playwright's own output goes
 * to a folder of its own inside the evidence instead. Run each part under the emulators, serialized:
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-matrix.config.ts e2e/qa-stress/qa-matrix-1-post.spec.ts --trace off"
 */
export default defineConfig({ ...stress, testMatch: [/e2e\/qa-stress\/qa-matrix-.*\.spec\.ts$/], testIgnore: [],
  outputDir: "test-results/qa-matrix/_playwright" });
