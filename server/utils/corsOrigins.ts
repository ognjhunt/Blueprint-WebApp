import { BRAND } from "../../client/src/data/brand";

const browserHeaders = "Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Trace-ID, X-CSRF-Token";
const internalHeaders = browserHeaders + ", X-Blueprint-Pipeline-Timestamp, X-Blueprint-Pipeline-Nonce, X-Blueprint-Pipeline-Signature";

/** The signed callbacks live under /api/internal. Preserve their wire names only on that router. */
export function corsAllowedHeaders(path: string): string {
  return /^\/api\/internal(?:\/|$)/i.test(path) ? internalHeaders : browserHeaders;
}

/** Each host as an https origin. */
const originsOf = (hosts: readonly string[]) => hosts.map((host) => `https://${host}`);
/**
 * Every host the site answers on (`BRAND.hosts`), as an https origin. A host is listed only once the owner holds its
 * domain: these origins may call the API with a visitor's sign-in.
 */
export const PRODUCTION_DEFAULT_ORIGINS: readonly string[] = originsOf(BRAND.hosts);
export const DEVELOPMENT_DEFAULT_ORIGINS = [
  "http://localhost:5000",
  "http://localhost:3000",
  ...PRODUCTION_DEFAULT_ORIGINS,
] as const;

/**
 * CORS allowlist. An explicit ALLOWED_ORIGINS wins. Without it, production
 * allows only the public hostnames; localhost is a development default only.
 */
export function resolveAllowedOrigins(configured: string | undefined | null, nodeEnv: string | undefined,
  hosts: readonly string[] = BRAND.hosts): string[] {
  const explicit = String(configured || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (explicit.length) return explicit;
  const production = originsOf(hosts);
  return nodeEnv === "production" ? production : ["http://localhost:5000", "http://localhost:3000", ...production];
}
