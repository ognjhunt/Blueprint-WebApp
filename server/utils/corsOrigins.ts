import { BRAND } from "../../client/src/data/brand";

/** Every host the site answers on (`BRAND.hosts`, old address and new), as an https origin. */
export const PRODUCTION_DEFAULT_ORIGINS: readonly string[] = BRAND.hosts.map((host) => `https://${host}`);
export const DEVELOPMENT_DEFAULT_ORIGINS = [
  "http://localhost:5000",
  "http://localhost:3000",
  ...PRODUCTION_DEFAULT_ORIGINS,
] as const;

/**
 * CORS allowlist. An explicit ALLOWED_ORIGINS wins. Without it, production
 * allows only the public hostnames; localhost is a development default only.
 */
export function resolveAllowedOrigins(configured: string | undefined | null, nodeEnv: string | undefined): string[] {
  const explicit = String(configured || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (explicit.length) return explicit;
  return nodeEnv === "production" ? [...PRODUCTION_DEFAULT_ORIGINS] : [...DEVELOPMENT_DEFAULT_ORIGINS];
}
