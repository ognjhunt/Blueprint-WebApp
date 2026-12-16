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

/** Vite supplies DEV in local development. Node prerendering and production builds leave the demo off. */
export const isDevelopmentBuild = typeof import.meta.env === "object" && import.meta.env.DEV === true;
