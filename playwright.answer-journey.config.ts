import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The harness port; a second emulator slot (its own firebase config) sets its own (scripts/qa/reliability-README.md).
const port = Number(process.env.ANSWER_JOURNEY_APP_PORT ?? "4183");
/** The site's answer, end to end: real handlers, Firebase emulators, a scripted video model. */
export default defineConfig({
  ...base,
  // The core journey, then the flows the stress test of 2026-11-24 found broken, then the privacy and money journeys
  // (`e2e/site-journey-*.spec.ts`), on the same harness. Files run in name order: the others sort after the journey,
  // which needs a run with no approved company yet, and they approve several.
  // The outreach audit's walk (`outreach-site-*.spec.ts`, 2026-11-27) sorts first and approves no company.
  testMatch: ["outreach-site-*.spec.ts", "site-answer-journey.spec.ts", "site-answer-stress-flows.spec.ts", "site-journey-*.spec.ts"],
  testIgnore: [],
  // One server, one emulator project: the journeys share it in turn.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  webServer: {
    command: "node scripts/qa/answer-journey-local-app.mjs",
    url: `http://127.0.0.1:${port}/api/reliability/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  use: { ...base.use, baseURL: `http://127.0.0.1:${port}` },
});
