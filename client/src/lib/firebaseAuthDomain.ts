import { BRAND } from "../data/brand";

/**
 * Which host serves Firebase's sign-in helper (`/__/auth/*`) for a page on `hostname`.
 *
 * The server proxies `/__/auth/*` to Firebase (`server/utils/firebaseAuthProxy.ts`), so a page can use its own host as
 * the auth domain. That keeps the helper on the same origin, which Google redirect sign-in needs in browsers that block
 * third-party storage; phones use redirect sign-in only then (`canUseGoogleRedirect`), everything else uses a popup.
 * Using a host this way needs two dashboard entries for it: Firebase Authentication's authorised domains, and
 * `https://<host>/__/auth/handler` on the Google OAuth web client's redirect URIs.
 *
 * So only the hosts of `BRAND.origin` (the address the site calls its own, and its `www.` twin) use their own host.
 * Every other host in `BRAND.hosts` (today mechlist.ai and www.mechlist.ai, before the move) uses the configured
 * Firebase auth domain (`VITE_FIREBASE_AUTH_DOMAIN`): sign-in there is a popup, which needs only the authorised-domains
 * entry, so the new address works with one dashboard step. When `BRAND.origin` moves, the new hosts take the own-host
 * helper with it; `docs/runbooks/move-to-mechlist-ai.md` puts the redirect-URI step before the move.
 */
export function firebaseAuthDomainFor(hostname: string | undefined, configured: () => string,
  brand: { origin: string; hosts: readonly string[] } = BRAND): string {
  if (!hostname) return configured();
  const host = hostname.toLowerCase();
  const originBare = new URL(brand.origin).hostname.replace(/^www\./, "");
  const ownHelper = brand.hosts.includes(host) && (host === originBare || host === `www.${originBare}`);
  return ownHelper ? host : configured();
}
