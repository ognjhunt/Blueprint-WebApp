import { defineConfig, devices } from "@playwright/test";
import stress from "./playwright.qa-stress.config";

/**
 * The stress lanes and matrix on WebKit, Safari's engine, as an iPhone (`devices["iPhone 13"]`: 390 px wide, touch, a
 * mobile viewport, iOS Safari's user agent). It is not iOS Safari itself: the keyboard, the camera roll, the location
 * prompt and iOS's storage rules need a Mac's iOS Simulator or a phone. Contexts a test makes itself keep their own
 * viewport and take the rest of the profile.
 *
 * Playwright's WebKit is not in the image's shared browser folder; download it to a folder of its own, so the shared
 * Chromium is left as it is, and point PLAYWRIGHT_BROWSERS_PATH there for the run:
 *   PLAYWRIGHT_BROWSERS_PATH=<dir> npx playwright install webkit && sudo npx playwright install-deps webkit
 * Then, like the other stress runs, one file per emulator session under the shared lock, with the matrix's evidence in
 * a folder of its own (QA_MATRIX_DIR) so Chromium's stays:
 *   PLAYWRIGHT_BROWSERS_PATH=<dir> QA_MATRIX_DIR=test-results/qa-webkit/matrix \
 *     flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-webkit.config.ts e2e/qa-stress/<file>.spec.ts --trace off"
 */
export default defineConfig({
  ...stress,
  testMatch: [/e2e\/qa-stress\/.*\.spec\.ts$/],
  testIgnore: [],
  outputDir: "test-results/qa-webkit/_playwright",
  projects: [{ name: "iphone-webkit", use: { ...stress.use, ...devices["iPhone 13"] } }],
});
