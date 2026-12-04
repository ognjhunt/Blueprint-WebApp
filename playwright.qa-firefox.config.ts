import { defineConfig, devices } from "@playwright/test";
import stress from "./playwright.qa-stress.config";

/**
 * The stress lanes and matrix on Firefox at 1280 px (`devices["Desktop Firefox"]`, its viewport set to 1280 x 900), as the
 * stress test of 2026-12-04 asked (part F). Contexts a test makes itself keep their own viewport and take the rest.
 *
 * Playwright's Firefox is not in the image's shared browser folder; download it to a folder of its own, so the shared
 * Chromium is left as it is, and point PLAYWRIGHT_BROWSERS_PATH there for the run:
 *   PLAYWRIGHT_BROWSERS_PATH=<dir> npx playwright install firefox && sudo npx playwright install-deps firefox
 * Then one file per emulator session under the shared lock (`scripts/qa/run-qa-stress-lanes.sh`, with
 * QA_LANES_CONFIG=playwright.qa-firefox.config.ts and QA_LANES_OUT set to a folder of the run's own).
 * The lanes that slow an upload through Chromium's DevTools protocol cannot do so here.
 */
export default defineConfig({
  ...stress,
  testMatch: [/e2e\/qa-stress\/.*\.spec\.ts$/],
  testIgnore: [],
  outputDir: "test-results/qa-firefox/_playwright",
  projects: [{ name: "desktop-firefox", use: { ...stress.use, ...devices["Desktop Firefox"], viewport: { width: 1280, height: 900 } } }],
});
