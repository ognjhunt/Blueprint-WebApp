/**
 * The live credentials and live-service addresses a shell may hold, which no unit test may read (decision 9, owner
 * 2026-11-29): the Claude app's shell holds real provider keys, tokens and provider base URLs, and a test that forgot a
 * mock could call a live provider with them, or another provider than the code names (a base URL pointed elsewhere).
 * `client/tests/setup.ts` clears every one recognised here before each test file loads, as it clears Google credentials
 * (`BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE`) and live webhooks (`liveWebhooks.ts`); a test that needs one sets its own value.
 * BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS=1 keeps the shell's on purpose. Returns the names cleared, never a value.
 *
 * Recognised by a word of the name: a key, token, secret, password, credential, DSN or private key, or a service account;
 * or a live address: a name with a URL, URI, endpoint, host or base word whose value is not a local address (localhost,
 * 127.0.0.1, [::1], 0.0.0.0, or a host under .localhost, .test, .invalid or .example). Google credentials and webhooks
 * keep their own rules and switches, so they are left to them here.
 */
const SECRET_WORDS = new Set(["KEY", "KEYS", "APIKEY", "TOKEN", "TOKENS", "SECRET", "SECRETS", "PASSWORD", "PASSWORDS", "PASSWD", "PASS",
  "PASSPHRASE", "CREDENTIAL", "CREDENTIALS", "DSN", "PRIVATE"]);
const ADDRESS_WORDS = new Set(["URL", "URI", "ENDPOINT", "HOST", "BASE"]);
/** Left to the Firebase rule (`BLUEPRINT_TEST_ALLOW_LIVE_FIREBASE`) and the webhook rule (`liveWebhooks.ts`). */
const OWN_RULE = (name: string) => name === "FIREBASE_SERVICE_ACCOUNT_JSON" || name === "GOOGLE_APPLICATION_CREDENTIALS"
  || name.startsWith("SLACK_") || name.endsWith("_WEBHOOK_URL") || name.startsWith("BLUEPRINT_TEST_ALLOW_");

/** A local address, or one under a name reserved for tests: never a live service. */
function localAddress(value: string): boolean {
  const text = value.trim();
  if (!text) return true;
  let host = "";
  try { host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`).hostname.toLowerCase(); }
  catch { return false; }
  host = host.replace(/^\[|\]$/g, "");
  return ["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host)
    || [".localhost", ".test", ".invalid", ".example"].some(suffix => host.endsWith(suffix));
}

/** The names in `env` that hold a live credential or a live-service address, by the rules above. */
export function liveCredentialNames(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter(name => {
    if (OWN_RULE(name)) return false;
    const words = name.toUpperCase().split("_").filter(Boolean);
    if (words.some(word => SECRET_WORDS.has(word)) || name.toUpperCase().includes("SERVICE_ACCOUNT")) return true;
    return words.some(word => ADDRESS_WORDS.has(word)) && name === name.toUpperCase() && !localAddress(String(env[name] ?? ""));
  });
}

export function clearLiveCredentials(env: Record<string, string | undefined>): string[] {
  if (env.BLUEPRINT_TEST_ALLOW_LIVE_CREDENTIALS === "1") return [];
  const cleared = liveCredentialNames(env);
  for (const name of cleared) delete env[name];
  return cleared;
}
