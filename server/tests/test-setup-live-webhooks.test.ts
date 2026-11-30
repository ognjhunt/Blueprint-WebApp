// @vitest-environment node
/**
 * No unit test posts to a live webhook (stress test, 2026-11-29). The Claude app's shell holds real SLACK_*_WEBHOOK_URL
 * values, and `server/utils/slack.ts` posts with the global fetch, so before this a test that set off an ops alert
 * without mocking could reach Blueprint's real Slack channel, and a test that counted a stubbed fetch's calls counted the
 * alert (the scene intake's "rejects changed family context" case). `client/tests/setup.ts` now clears them before every
 * test file (`clearLiveWebhooks`), unless BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS=1 keeps the shell's on purpose.
 *
 * The first test reads this process's own environment: run with an inherited value
 * (`env SLACK_WEBHOOK_URL=https://slack-webhook.invalid/x npx vitest run <this file>`), it fails without the setup's
 * clearing. The rest check the clearing itself on a synthetic environment, so CI, whose shell holds none, checks it too.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const SYNTHETIC = "https://slack-webhook.invalid/synthetic";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("a live webhook the shell holds", () => {
  it("never reaches a test: no Slack variable and no *_WEBHOOK_URL is left in this process", () => {
    if (process.env.BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS === "1") return;
    expect(Object.keys(process.env).filter(key => key.startsWith("SLACK_") || key.endsWith("_WEBHOOK_URL"))).toEqual([]);
  });

  it("so an ops alert from a test with no Slack mock posts nothing", async () => {
    const fetcher = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetcher);
    const { sendSlackMessage } = await import("../utils/slack");
    await sendSlackMessage("synthetic alert from a unit test");
    if (process.env.BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS !== "1") expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("clearLiveWebhooks", () => {
  it("clears every Slack variable and every *_WEBHOOK_URL, names them, and keeps everything else", async () => {
    const { clearLiveWebhooks } = await import("../../client/tests/liveWebhooks");
    const env: Record<string, string | undefined> = { SLACK_WEBHOOK_URL: SYNTHETIC, SLACK_OPS_WEBHOOK_URL: SYNTHETIC,
      SLACK_BOT_TOKEN: "xoxb-synthetic", OTHER_NOTIFICATION_WEBHOOK_URL: SYNTHETIC, STRIPE_WEBHOOK_SECRET: "whsec_synthetic",
      PATH: "/usr/bin", NODE_ENV: "test" };
    expect(clearLiveWebhooks(env).sort()).toEqual(["OTHER_NOTIFICATION_WEBHOOK_URL", "SLACK_BOT_TOKEN", "SLACK_OPS_WEBHOOK_URL",
      "SLACK_WEBHOOK_URL"]);
    expect(env).toEqual({ STRIPE_WEBHOOK_SECRET: "whsec_synthetic", PATH: "/usr/bin", NODE_ENV: "test" });
  });

  it("keeps the shell's webhooks when BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS is exactly 1", async () => {
    const { clearLiveWebhooks } = await import("../../client/tests/liveWebhooks");
    const kept = { BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS: "1", SLACK_WEBHOOK_URL: SYNTHETIC };
    expect(clearLiveWebhooks(kept)).toEqual([]);
    expect(kept.SLACK_WEBHOOK_URL).toBe(SYNTHETIC);
    const notExactly = { BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS: "true", SLACK_WEBHOOK_URL: SYNTHETIC };
    expect(clearLiveWebhooks(notExactly)).toEqual(["SLACK_WEBHOOK_URL"]);
  });
});
