type ClientEnvKey = "VITE_GOOGLE_MAPS_API_KEY" | "VITE_FIREBASE_APPCHECK_SITE_KEY";

const cache = new Map<ClientEnvKey, string | null>();

function readClientEnv(key: ClientEnvKey): string | null {
  if (cache.has(key)) {
    return cache.get(key) ?? null;
  }

  const value = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  )?.env?.[key];
  const normalized = typeof value === "string" && value.trim() ? value.trim() : null;
  cache.set(key, normalized);
  return normalized;
}

function getOptionalClientEnv(key: ClientEnvKey): string | null {
  return readClientEnv(key);
}

/** reCAPTCHA Enterprise site key for Firebase App Check; unset leaves App Check off. */
export function getFirebaseAppCheckSiteKey(): string | null {
  return getOptionalClientEnv("VITE_FIREBASE_APPCHECK_SITE_KEY");
}

export function getGoogleMapsApiKey(): string | null {
  return getOptionalClientEnv("VITE_GOOGLE_MAPS_API_KEY");
}

export function resetClientEnvCacheForTests() {
  cache.clear();
}

/**
 * Whether a site can post a job. Off unless VITE_POSTING_OPEN is "1" when the site is built and served: posting waits
 * until outreach shows that sites and deployment companies are both ready (owner, 2026-12-21). While it is off the site
 * offers the private check and the private email when a company could help; every job already posted works as before.
 * The server and the prerender run outside Vite and read the same value from the process.
 */
export const POSTING_OPEN: boolean = typeof import.meta.env === "object"
  ? import.meta.env.VITE_POSTING_OPEN === "1"
  : typeof process === "object" && process.env.VITE_POSTING_OPEN === "1";

/** Vite supplies DEV in local development. Node prerendering and production builds leave the demo off. */
export const isDevelopmentBuild = typeof import.meta.env === "object" && import.meta.env.DEV === true;

/**
 * Whether website analytics and Meta advertising measurement start on, with no banner, for a visitor in the United States
 * (owner, 2026-12-22). Everyone else is still asked. Privacy 2026-12-23.1 and the website notice say so:
 * `client/tests/measurementRegion.test.tsx` fails if this is on while they promise that measurement stays off.
 */
export const US_STARTS_ON: boolean = true;

/**
 * Whether people whose account is older than Privacy 2026-12-23.1 have been emailed about it, as the policy before it
 * promises: the accounts with a confirmed address were, on December 23, 2026, before it took effect. Measurement stays
 * off, with no banner, in a browser where an older account without a confirmed address is signed in.
 */
export const ACCOUNTS_TOLD: boolean = true;

/** Only public build flags and the public pixel number. Server tokens never belong in the bundle. */
export function measurementConfig() {
  const env = typeof import.meta.env === "object" ? import.meta.env : undefined;
  const pixelId = env?.VITE_META_PIXEL_ID?.trim() ?? "";
  return {
    analytics: env?.VITE_FULLSHIFT_ANALYTICS === "on",
    replay: env?.VITE_FULLSHIFT_REPLAY === "on",
    pixelId: env?.VITE_FULLSHIFT_ANALYTICS === "on" && /^[1-9][0-9]{5,24}$/.test(pixelId) ? pixelId : "",
    metaClickMatching: env?.VITE_FULLSHIFT_META_CLICK_MATCHING === "1",
    usStartsOn: US_STARTS_ON,
    accountsTold: ACCOUNTS_TOLD,
  };
}
