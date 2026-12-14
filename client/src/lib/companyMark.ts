/**
 * A company's mark (owner, 2026-11-28: "each one should have at least a thumbnail"): its initials on a tint, both read
 * from the name the page already shows beside it, so the mark adds nothing the page did not already say. Pure and
 * stable: the same name gives the same initials and the same tint on every page and every visit. No network, no image.
 */

/**
 * Six pale tints beside the site's palette (peach, sand, blue-grey, clay, lilac, stone), each with Ink text
 * (`COMPANY_MARK_INK`) above 13:1 contrast. None is the site's own peach (`--site-action-pale`), which marks a chosen state.
 */
export const COMPANY_MARK_TINTS = ["#fdd9c6", "#f1e6c4", "#dde3ea", "#ebdfd2", "#e4ddee", "#e3e3dc"] as const;
/** The tint of a mark with no name to read. */
export const COMPANY_MARK_NEUTRAL = "#eceae3";
/** The initials' colour on every tint. */
export const COMPANY_MARK_INK = "#181a19";

/** The first letter or digit of each of the name's first two words, upper case; "" when the name has none. */
export function companyInitials(name: string | null | undefined): string {
  const words = String(name ?? "").trim().split(/\s+/)
    .map(word => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean);
  return words.slice(0, 2).join("").toLocaleUpperCase("en-US");
}

/** The name's tint: a fixed FNV-1a hash of the name (trimmed, lower case, spaces collapsed) over the six tints. */
export function companyTint(name: string | null | undefined): string {
  const key = String(name ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
  if (!companyInitials(key)) return COMPANY_MARK_NEUTRAL;
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  return COMPANY_MARK_TINTS[(hash >>> 0) % COMPANY_MARK_TINTS.length];
}

/** A company's website as a page shows it beside its name: the host, without "www."; the address itself when it does not parse. */
export function websiteHost(website: string): string {
  try { return new URL(website).host.replace(/^www\./, ""); } catch { return website; }
}
