// @vitest-environment node
/**
 * No unit test reads a live credential or reaches a live service through the shell's environment (decision 9, owner
 * 2026-11-29). The Claude app's shell holds real provider keys, tokens and provider base URLs; a test that forgot a mock
 * could call a live provider with them, or a provider other than the one the code names (a base URL pointed elsewhere).
 * `client/tests/setup.ts` clears every one it recognises before each test file (`clearLiveCredentials`), as it clears
 * Google credentials and live webhooks, unless BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS=1 keeps the shell's on purpose.
 *
 * The first test reads this process's own environment: run with an inherited value
 * (`env OPENAI_API_KEY=sk-synthetic npx vitest run <this file>`), it fails without the setup's clearing. The rest check
 * the clearing itself on a synthetic environment, so CI, whose shell holds none, checks it too.
 */
import { describe, expect, it } from "vitest";

const LOCAL = "http://127.0.0.1:8080";
const LIVE = "https://api.provider.example.net/v1";

describe("a live credential the shell holds", () => {
  it("never reaches a test: nothing the setup recognises is left in this process", async () => {
    if (process.env.BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS === "1") return;
    const { liveCredentialNames } = await import("../../client/tests/liveCredentials");
    expect(liveCredentialNames(process.env)).toEqual([]);
  });
});

describe("clearLiveCredentials", () => {
  it("clears API keys, tokens, secrets, passwords, service-account paths and live provider addresses, and names them", async () => {
    const { clearLiveCredentials } = await import("../../client/tests/liveCredentials");
    const env: Record<string, string | undefined> = {
      OPENAI_API_KEY: "sk-synthetic", ANTHROPIC_API_KEY: "sk-ant-synthetic", RESEND_API_KEY: "re_synthetic", GEMINI_APIKEY: "synthetic",
      STRIPE_SECRET_KEY: "sk_test_synthetic", STRIPE_WEBHOOK_SECRET: "whsec_synthetic", FIELD_ENCRYPTION_MASTER_KEY: "synthetic",
      GITHUB_TOKEN: "ghp_synthetic", NOTION_TOKEN: "secret_synthetic", CLAUDE_CODE_OAUTH_TOKEN: "synthetic", SESSION_SECRET: "synthetic",
      REDIS_PASSWORD: "synthetic", SMTP_PASS: "synthetic", GCP_SERVICE_ACCOUNT_PATH: "/tmp/sa.json", SENTRY_DSN: "https://k@o.ingest.invalid/1",
      ANTHROPIC_BASE_URL: "https://api.other-provider.example.net", OPENAI_BASE_URL: LIVE, REDIS_URL: "rediss://user:pw@redis.prod.internal:6380",
      PIPELINE_API_URL: LIVE, OTEL_EXPORTER_OTLP_ENDPOINT: LIVE, REDIS_HOST: "redis.prod.internal",
      // Left as they are: local addresses (the emulators), what is not a credential, and the opt-in switches.
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099", LOCAL_API_URL: LOCAL,
      APP_BASE_URL: "http://app.localhost:5173", PATH: "/usr/bin", NODE_ENV: "test", TZ: "UTC", SSH_AUTH_SOCK: "/tmp/agent",
      npm_config_registry: "https://registry.npmjs.org/", BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE: "0",
    };
    const cleared = clearLiveCredentials(env).sort();
    expect(cleared).toEqual(["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_OAUTH_TOKEN", "FIELD_ENCRYPTION_MASTER_KEY",
      "GCP_SERVICE_ACCOUNT_PATH", "GEMINI_APIKEY", "GITHUB_TOKEN", "NOTION_TOKEN", "OPENAI_API_KEY", "OPENAI_BASE_URL",
      "OTEL_EXPORTER_OTLP_ENDPOINT", "PIPELINE_API_URL", "REDIS_HOST", "REDIS_PASSWORD", "REDIS_URL", "RESEND_API_KEY", "SENTRY_DSN",
      "SESSION_SECRET", "SMTP_PASS", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]);
    expect(env).toEqual({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080", FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099", LOCAL_API_URL: LOCAL,
      APP_BASE_URL: "http://app.localhost:5173", PATH: "/usr/bin", NODE_ENV: "test", TZ: "UTC", SSH_AUTH_SOCK: "/tmp/agent",
      npm_config_registry: "https://registry.npmjs.org/", BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE: "0" });
  });

  it("leaves Google credentials and webhooks to their own rules and switches", async () => {
    const { clearLiveCredentials } = await import("../../client/tests/liveCredentials");
    const env = { BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE: "1", GOOGLE_APPLICATION_CREDENTIALS: "/tmp/sa.json",
      FIREBASE_SERVICE_ACCOUNT_JSON: "{}", BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS: "1", SLACK_BOT_TOKEN: "xoxb-synthetic",
      OPS_WEBHOOK_URL: LIVE };
    expect(clearLiveCredentials(env)).toEqual([]);
    expect(Object.keys(env)).toHaveLength(6);
  });

  it("keeps the shell's credentials when BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS is exactly 1", async () => {
    const { clearLiveCredentials } = await import("../../client/tests/liveCredentials");
    const kept = { BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS: "1", OPENAI_API_KEY: "sk-synthetic", OPENAI_BASE_URL: LIVE };
    expect(clearLiveCredentials(kept)).toEqual([]);
    expect(kept.OPENAI_API_KEY).toBe("sk-synthetic");
    const notExactly = { BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS: "true", OPENAI_API_KEY: "sk-synthetic" };
    expect(clearLiveCredentials(notExactly)).toEqual(["OPENAI_API_KEY"]);
  });
});
