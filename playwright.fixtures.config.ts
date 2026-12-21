import { defineConfig } from "@playwright/test";
import path from "node:path";

/**
 * Frontend-only browser specs: each runs the real client on a loopback dev server of its own, with no backend,
 * dotenv files or live credentials, and every API call answered by the spec's fixtures. One project per spec set, each
 * with its own server, port, output and timeouts (Playwright starts every server listed below for any run of this
 * config). Run one set with `--project <name>`.
 *   invited-beta        invited-site-beta                        result-consumer Vite, fixture sign-in, :42873
 *   site-reliability    site-private-link-reliability, site-intake-first   result-consumer Vite, fixture project, :31874
 *   reliability-intake  reliability-program-intake               result-consumer Vite :28879, and signed in :28880
 *   intake-recovery     site-intake-recovery                     plain Vite, no fixture sign-in, :4181
 *   posting             the tests tagged @posting                the same server as intake-recovery
 *   privacy             account-deletion, cookie-consent, privacy-pages    plain Vite, fixture sign-in, analytics on, :5197
 */

// The specs that sign in (invited-site-beta, account-deletion) skip unless this is set, and must agree with the servers
// that turn the DEV-only fixture sign-in on. Servers that must not have it unset it themselves.
process.env.VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH = "1";

const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
  : {};
const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { launchOptions: chromiumExecutable } : {};

const invitedPort = Number(process.env.RESULT_CONSUMER_QA_PORT || 42873);
if (!Number.isInteger(invitedPort) || invitedPort < 1024 || invitedPort > 65535) throw new Error("Invalid local result-consumer QA port");
const invitedOutput = path.resolve(process.env.RESULT_CONSUMER_QA_OUTPUT || "output/qa/result-consumer");

// Both ports sit below Linux's ephemeral range (32768-60999). A fixed port inside that range can already be
// held by an outbound connection or a port-0 listener when the dev server starts, and --strictPort then fails
// the whole run ("Port 42880 is already in use", CI on main, 2026-11-14).
const intakePort = 28879;
// A second, fake-signed-in frontend: footage waits for a saved job (owner
// decision 2026-10-18), so the start form sends a video only for a signed-in
// site account, and the transport cases run there.
const intakeSitePort = 28880;
const intakeOutput = path.resolve(process.env.RELIABILITY_INTAKE_OUTPUT || "output/reliability-program/intake/browser");

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  projects: [
    {
      name: "invited-beta",
      testMatch: ["invited-site-beta.spec.ts"],
      timeout: 60_000,
      expect: { timeout: 15_000 },
      outputDir: path.join(invitedOutput, "browser"),
      use: { baseURL: `http://127.0.0.1:${invitedPort}`, trace: "retain-on-failure", ...launchOptions },
    },
    {
      name: "site-reliability",
      testMatch: ["site-private-link-reliability.spec.ts", "site-intake-first.spec.ts", "private-task-updates.spec.ts"],
      timeout: 30_000,
      expect: { timeout: 10_000 },
      outputDir: "work/site-reliability/browser",
      use: {
        // Keep the listener below Linux's default ephemeral port range.
        baseURL: "http://127.0.0.1:31874",
        serviceWorkers: "block",
        trace: "retain-on-failure",
        launchOptions: { ...chromiumExecutable, args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] },
      },
    },
    {
      name: "reliability-intake",
      testMatch: "reliability-program-intake.spec.ts",
      timeout: 45_000,
      expect: { timeout: 12_000 },
      outputDir: intakeOutput,
      use: { baseURL: `http://127.0.0.1:${intakePort}`, trace: "on", ...launchOptions },
    },
    {
      name: "intake-recovery",
      testMatch: "site-intake-recovery.spec.ts",
      timeout: 60_000,
      expect: { timeout: 10_000 },
      use: { baseURL: "http://127.0.0.1:4181", trace: "on-first-retry", ...launchOptions },
    },
    {
      name: "posting",
      testMatch: ["contact.spec.ts", "description-first-intake.spec.ts", "onboarding-p1.spec.ts"],
      grep: /@posting/,
      timeout: 60_000,
      expect: { timeout: 10_000 },
      use: { baseURL: "http://127.0.0.1:4181", trace: "on-first-retry", ...launchOptions },
    },
    {
      name: "privacy",
      testMatch: ["account-deletion.spec.ts", "cookie-consent.spec.ts", "privacy-pages.spec.ts"],
      timeout: 60_000,
      expect: { timeout: 15_000 },
      outputDir: "output/qa/privacy",
      use: { baseURL: "http://127.0.0.1:5197", trace: "retain-on-failure", ...launchOptions },
    },
  ],
  webServer: [
    {
      // invited-beta. The isolated loopback Vite launcher: no backend, dotenv, or live APIs.
      command: "node scripts/qa/start-result-consumer-vite.mjs",
      env: { RESULT_CONSUMER_QA_PORT: String(invitedPort), RESULT_CONSUMER_QA_OUTPUT: invitedOutput },
      url: `http://127.0.0.1:${invitedPort}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // site-reliability. Fixture Firebase project; credentials are never inherited.
      command: "node scripts/qa/start-site-reliability-vite.mjs",
      url: "http://127.0.0.1:31874",
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // reliability-intake. Frontend only, no dotenv files (existing result-consumer Vite config),
      // no inherited provider credentials; every API is intercepted by the spec.
      command: `env -i PATH="$PATH" HOME="$HOME" RESULT_CONSUMER_QA_OUTPUT="${intakeOutput}" VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=0 VITE_POSTING_OPEN=1 node node_modules/vite/bin/vite.js --config vite.result-consumer.config.ts --host 127.0.0.1 --port ${intakePort} --strictPort`,
      url: `http://127.0.0.1:${intakePort}`,
      reuseExistingServer: false,
      timeout: 90_000,
    },
    {
      // reliability-intake. The same frontend with the dev-only operator QA account signed in. Still
      // no credentials: the account is local, and every API is intercepted.
      // Its own output, so the two dev servers never share a Vite cache.
      command: `env -i PATH="$PATH" HOME="$HOME" RESULT_CONSUMER_QA_OUTPUT="${intakeOutput}/site-account" VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1 VITE_POSTING_OPEN=1 node node_modules/vite/bin/vite.js --config vite.result-consumer.config.ts --host 127.0.0.1 --port ${intakeSitePort} --strictPort`,
      url: `http://127.0.0.1:${intakeSitePort}`,
      reuseExistingServer: false,
      timeout: 90_000,
    },
    {
      // intake-recovery. The spec intercepts every API call; no fixture sign-in.
      command: "env -u VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH VITE_POSTING_OPEN=1 npx vite --host 127.0.0.1 --port 4181",
      url: "http://127.0.0.1:4181",
      reuseExistingServer: false,
    },
    {
      // privacy. The spec and its isolated frontend must agree on the DEV-only auth fixture.
      // Loopback frontend only. Specs mock APIs; no Firebase/backend or provider jobs.
      command: "BLUEPRINT_E2E=1 VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH=1 VITE_ENABLE_ANALYTICS=1 VITE_GA_MEASUREMENT_ID=G-PRIVACYAUDIT npx vite --host 127.0.0.1 --port 5197 --strictPort",
      url: "http://127.0.0.1:5197",
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
