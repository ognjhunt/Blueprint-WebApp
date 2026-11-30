/**
 * The live webhooks a shell may hold, which no unit test may post to (stress test, 2026-11-29: the Claude app's shell
 * holds six SLACK_*_WEBHOOK_URL values, and `server/utils/slack.ts` posts to them with the global fetch). Every Slack
 * variable and every `*_WEBHOOK_URL` is a live destination. `client/tests/setup.ts` clears them before each test file
 * loads; a test that needs one sets its own value. BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS=1 keeps the shell's on purpose,
 * as BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE=1 keeps its Firebase credentials. Returns the names cleared, never a value.
 */
export function clearLiveWebhooks(env: Record<string, string | undefined>): string[] {
  if (env.BLUEPRINT_TEST_ALLOW_LIVE_WEBHOOKS === "1") return [];
  const cleared = Object.keys(env).filter(key => key.startsWith("SLACK_") || key.endsWith("_WEBHOOK_URL"));
  for (const key of cleared) delete env[key];
  return cleared;
}
