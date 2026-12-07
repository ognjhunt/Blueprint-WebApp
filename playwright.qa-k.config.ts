import { defineConfig } from "@playwright/test";
import journey from "./playwright.answer-journey.config";

/** Lane C of the pre-outreach test (2026-12-07): `e2e/qa-stress/qa-k-sitefail-*.spec.ts` on its own port (4503) with the
 *  name check's position set by QA_K_NAME_CHECK (see scripts/qa/qa-k-local-app.mjs). */
const port = Number(process.env.ANSWER_JOURNEY_APP_PORT ?? "4503");
process.env.ANSWER_JOURNEY_APP_PORT = String(port);
export default defineConfig({ ...journey, testMatch: [/e2e\/qa-stress\/qa-k-sitefail-.*\.spec\.ts$/], testIgnore: [], timeout: 600_000,
  webServer: { command: "node scripts/qa/qa-k-local-app.mjs", url: `http://127.0.0.1:${port}/api/reliability/health`, reuseExistingServer: false, timeout: 120_000 },
  use: { ...journey.use, baseURL: `http://127.0.0.1:${port}` } });
