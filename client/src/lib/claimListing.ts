/**
 * "Is this your company? Request access" under "Not on Fullshift yet" (owner, 2026-12-16: "Add all four"): the link
 * carries a key for that listing, and the application form looks the key up in our own static list
 * (`companiesNotJoined.ts`, `notJoinedByClaimKey`) to prefill the company's name and website. Only a key that maps to the
 * list is ever used; no other text from the address reaches the form.
 *
 * This module holds only the key's shape and the addresses that carry it, so the sign-in and sign-up pages can pass the
 * key along without loading the list.
 */

/** The query name the key travels under. */
export const CLAIM_PARAM = "claim";
/** A key: lower-case letters and digits in runs joined by single hyphens, at most 60 characters. */
const CLAIM_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLAIM_KEY_MAX = 60;

/** A listing's key from its name: "Collaborative Robotics (Cobot)" -> "collaborative-robotics-cobot". */
export function claimKeyOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, CLAIM_KEY_MAX).replace(/-+$/g, "");
}

/** The value as a key when it has a key's shape; null otherwise. Whether it names a listing is checked against the list. */
export function claimKeyShape(value: unknown): string | null {
  return typeof value === "string" && value.length <= CLAIM_KEY_MAX && CLAIM_KEY.test(value) ? value : null;
}

/**
 * The key an address carries: its own `?claim=`, or one inside its `?next=` (a sign-in page on the way to the form).
 * Null for anything else.
 */
export function claimKeyFromSearch(search: string): string | null {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { return null; }
  const own = claimKeyShape(params.get(CLAIM_PARAM));
  if (own) return own;
  const next = params.get("next");
  if (!next) return null;
  const query = next.indexOf("?");
  if (query < 0) return null;
  const hash = next.indexOf("#", query);
  return claimKeyFromSearchOnly(next.slice(query, hash < 0 ? undefined : hash));
}
function claimKeyFromSearchOnly(search: string): string | null {
  try { return claimKeyShape(new URLSearchParams(search).get(CLAIM_PARAM)); } catch { return null; }
}

/** The key this page's address carries, or null (and null on the server). */
export function currentClaimKey(): string | null {
  return typeof window === "undefined" ? null : claimKeyFromSearch(window.location.search);
}

/** The application on Find jobs, with the listing's key when there is one: "/jobs?claim=ultra#partner-application". */
export function applicationHref(key: string | null): string {
  const shaped = claimKeyShape(key);
  return shaped ? `/jobs?${CLAIM_PARAM}=${shaped}#partner-application` : "/jobs#partner-application";
}

/** The job library's page with the key, for a sign-in on the way to the form: "/contact/robot-team?claim=ultra". */
export function jobLibraryPathWithClaim(base: string, key: string | null): string {
  const shaped = claimKeyShape(key);
  if (!shaped) return base;
  const hash = base.indexOf("#");
  const path = hash < 0 ? base : base.slice(0, hash);
  return `${path}?${CLAIM_PARAM}=${shaped}${hash < 0 ? "" : base.slice(hash)}`;
}

/**
 * Where the application says it came from when the address carries no outside tag of its own: the listing, as an
 * arrival `ref` ("companies-claim-ultra"). An outside `ref` or `utm_*` is never replaced.
 */
export const claimArrivalRef = (key: string): string => `companies-claim-${key}`;
