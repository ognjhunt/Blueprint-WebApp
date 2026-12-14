import { BRAND } from "../../client/src/data/brand";

/**
 * The app's public origin, for every link the server generates (G-7, owner, 2026-11-30): `VITE_PUBLIC_APP_URL`, the
 * canonical public origin for generated links (DEPLOYMENT.md), first; then `APP_URL`; then `BRAND.origin`.
 * Never with a trailing slash. One reader, so no one gets links on two origins when the two variables differ.
 */
export function appOrigin(): string {
  return (process.env.VITE_PUBLIC_APP_URL?.trim() || process.env.APP_URL?.trim() || BRAND.origin).replace(/\/+$/, "");
}
