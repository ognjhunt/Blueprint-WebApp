import { defineConfig } from "@playwright/test";
import path from "node:path";

/**
 * The site intake against real handlers on the Firebase emulators: `scripts/qa/reliability-local-app.mjs` on :4181
 * (it strips live credentials, binds loopback and disables provider and mail dispatch). Start Firestore 8080 and
 * Storage 9199 first, e.g. with `firebase emulators:exec`. Two projects, one spec each; CI runs each in its own
 * emulator session (`--project intake-backend`, `--project intake-durability`), so neither sees the other's records.
 */
const durabilityOutput = path.resolve(process.env.RELIABILITY_DURABILITY_OUTPUT || "output/reliability-program/intake-durability");
const baseURL = "http://127.0.0.1:4181";
const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
  : {};

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  retries: 0,
  reporter: [["line"], ["json", { outputFile: path.join(durabilityOutput, "results.json") }]],
  projects: [
    {
      name: "intake-backend",
      testMatch: "site-intake-backend-reliability.spec.ts",
      timeout: 60_000,
      expect: { timeout: 10_000 },
      outputDir: "test-results",
      use: { baseURL, trace: "on-first-retry", ...launchOptions },
    },
    {
      name: "intake-durability",
      testMatch: "site-intake-durability.spec.ts",
      timeout: 90_000,
      expect: { timeout: 12_000 },
      outputDir: path.join(durabilityOutput, "playwright"),
      use: { baseURL, trace: "off", ...launchOptions },
    },
  ],
  webServer: {
    command: "node scripts/qa/reliability-local-app.mjs",
    url: `${baseURL}/api/reliability/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
