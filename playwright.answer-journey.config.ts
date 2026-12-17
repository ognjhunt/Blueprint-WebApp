import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The harness port; a second emulator slot (its own firebase config) sets its own (scripts/qa/reliability-README.md).
const port = Number(process.env.ANSWER_JOURNEY_APP_PORT ?? "4183");

/**
 * The core journey lane in parts, each run in its own emulator session (`package.json`, CI `core-journey`):
 * - `journey` (the default): the core journey, then the flows the stress test of 2026-11-24 found broken, then the
 *   privacy and money journeys (`e2e/site-journey-*.spec.ts`), on the same harness. Files run in name order: the others
 *   sort after the journey, which needs a run with no approved company yet, and they approve several. The outreach
 *   audit's walk (`outreach-site-*.spec.ts`, 2026-11-27) sorts first and approves no company.
 * - `journey-core` and `site-journeys`: `journey` cut in two so CI runs them side by side, each on its own machine
 *   with its own emulators. `journey-core` is the walk, the journey and the stress flows; `site-journeys` is the
 *   privacy and money journeys, which pass on a fresh emulator without the journey before them (2026-12-17).
 *   `journey` stays the whole, for a local run in one session.
 * - `company-links`: the deployment company's emailed links (`e2e/outreach-company-links.spec.ts`). It approves
 *   companies, so it runs after the journey, in its own session.
 * - `gates`: six stress lanes kept as gates (owner, 2026-12-09): caps and daily limits, who sees what (two), link tokens,
 *   CSRF, withdrawal. Each was written for a fresh emulator and some need the harness set for them, so
 *   `scripts/qa/run-core-journey-gates.sh` runs each file in its own session with its settings.
 * Chosen by ANSWER_JOURNEY_PART rather than Playwright projects, so a config that spreads this one keeps one test set.
 */
// Written once: `journey` is these two lists in this order, so a pattern added to either runs both locally and in CI.
const journeyCore = ["outreach-site-*.spec.ts", "site-answer-journey.spec.ts", "site-answer-stress-flows.spec.ts"];
const siteJourneys = ["site-journey-*.spec.ts"];
const parts = {
  journey: { testMatch: [...journeyCore, ...siteJourneys], timeout: 180_000 },
  "journey-core": { testMatch: journeyCore, timeout: 180_000 },
  "site-journeys": { testMatch: siteJourneys, timeout: 180_000 },
  "company-links": { testMatch: ["outreach-company-links.spec.ts"], timeout: 420_000 },
  gates: {
    testMatch: [/e2e\/qa-stress\/(qa-b-7-caps|qa-c-d-gates|qa-i-tokens|qa-i-csrf|qa-b-4-withdraw|qa-i-companies)\.spec\.ts$/],
    timeout: 600_000,
  },
} as const;
const partName = process.env.ANSWER_JOURNEY_PART ?? "journey";
if (!(partName in parts)) throw new Error(`ANSWER_JOURNEY_PART must be one of ${Object.keys(parts).join(", ")}; got ${partName}`);
const part = parts[partName as keyof typeof parts];

/** The site's answer, end to end: real handlers, Firebase emulators, a scripted video model. */
export default defineConfig({
  ...base,
  testMatch: [...part.testMatch],
  testIgnore: [],
  // One server, one emulator project: the journeys share it in turn.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: part.timeout,
  expect: { timeout: 15_000 },
  webServer: {
    command: "node scripts/qa/answer-journey-local-app.mjs",
    url: `http://127.0.0.1:${port}/api/reliability/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  use: { ...base.use, baseURL: `http://127.0.0.1:${port}` },
});
