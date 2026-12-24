/*
 * A token that failed to verify is either bad (expired, revoked, disabled, rubbish) or could not be checked, because
 * Google's account lookup or signing keys were out of reach. Only the first is the person's to fix. Neither is admitted.
 */
const BAD_CREDENTIAL = new Set(["auth/id-token-expired", "auth/id-token-revoked", "auth/user-disabled",
  "auth/user-not-found", "auth/invalid-id-token"]);
/** The SDK gives a failed fetch of the signing keys a rubbish token's own code (`auth/argument-error`). */
const KEYS_NOT_FETCHED = /Error while making request|Error fetching public keys|timeout/i;

export function isBadCredential(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code === "auth/argument-error") return !KEYS_NOT_FETCHED.test(String(message ?? ""));
  return BAD_CREDENTIAL.has(String(code));
}

/** The account could not be looked up just now: a route answers 503 with `SIGN_IN_UNAVAILABLE`. */
export class SignInCheckFailed extends Error {}
export const SIGN_IN_UNAVAILABLE = "Sign-in isn't working on our side right now. Please try again shortly.";
