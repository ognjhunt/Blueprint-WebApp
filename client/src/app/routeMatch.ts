/**
 * Route matching shared by the client router lookup and the server.
 *
 * The server has to know which paths the client renders so an unknown path
 * can be answered with a real 404 instead of a 200 that happens to show a
 * "page not found" message. It cannot import the route table (that pulls in
 * React), so the build writes the table's patterns to `ROUTE_PATTERNS_FILE`
 * and both sides match them with this one function.
 */

/** Written next to `dist/public` by `scripts/prerender.tsx`. */
export const ROUTE_PATTERNS_FILE = "app-route-patterns.json";

/**
 * Written next to `dist/public` by `scripts/prerender.tsx`: for the signed-in
 * pages served the boot shell, the tags naming each page's own files and the
 * Firebase client, keyed by route pattern
 * (`{ "preloads": { "/app": ["<link ...>"] } }`). Not `app-route-preloads.json`:
 * builds made while an earlier version of this was in left that file in `dist`,
 * listing other pages, and copies of it sit beside those builds.
 */
export const ROUTE_PRELOADS_FILE = "app-signed-in-preloads.json";

/**
 * Mirrors wouter's matching for the patterns this app uses: literal segments
 * plus `:param` segments, compared segment by segment.
 */
export function routePatternMatches(pattern: string, pathname: string): boolean {
  return routePatternParams(pattern, pathname) !== null;
}

/**
 * The `:param` segments of `pathname` under `pattern`, as the address has them
 * (not decoded, like wouter's `useParams`), or null when it does not match.
 */
export function routePatternParams(pattern: string, pathname: string): Record<string, string> | null {
  const segments = pathname.split("/").filter(Boolean);
  const routeSegments = pattern.split("/").filter(Boolean);
  if (routeSegments.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (const [index, segment] of routeSegments.entries()) {
    if (segment.startsWith(":")) params[segment.slice(1)] = segments[index];
    else if (segment !== segments[index]) return null;
  }
  return params;
}
