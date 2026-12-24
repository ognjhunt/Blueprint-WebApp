/**
 * Where a job or a company application came from: the small record kept with each (owner's goal, 2026-12-06: as large
 * a share as possible of robot deployments start on Fullshift, which needs to know what brings people in).
 *
 * It holds at most five values, all from outside and all checked here: the `ref` of the address the person arrived on,
 * its `utm_source`, `utm_medium` and `utm_campaign`, and the host name of the website that sent them (never the
 * referring address itself). No other query value, nothing personal, no cookie.
 *
 * By default nothing is written to the browser and no referrer is read (`arrivalSourceTabStorageOn`): the tags come
 * from the address of the page the person posts or applies on, from the page it was loaded on (in memory), or from a
 * link on Fullshift's own site, which carries `ref` and `utm_*` to the next page (`carryArrivalTagsOnLinks`). With the
 * switch on, the record also waits in this tab's sessionStorage between arriving and posting, with the referring host.
 * Server and browser both clean it (`cleanArrivalSource`, `allowedArrivalSource`).
 */
import { checkDestination } from "./campaignTags";
import { BRAND } from "../data/brand";

export interface ArrivalSource {
  ref?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrerHost?: string;
}

/** A tag value's length once cleaned; longer is cut. */
export const ARRIVAL_TAG_MAX_LENGTH = 64;
/** A host name's length (DNS's own limit). */
export const ARRIVAL_HOST_MAX_LENGTH = 253;
export const ARRIVAL_SOURCE_STORAGE_KEY = "blueprint.arrivalSource";

/** The site's own hosts for a list of the hosts it answers on: arriving from one of them is not arriving from another website. */
export const ownHostsOf = (hosts: readonly string[]): ReadonlySet<string> => new Set([...hosts, "localhost", "127.0.0.1"]);
/** The site's own hosts: every one in `BRAND.hosts`, and the local ones. */
export const OWN_HOSTS: ReadonlySet<string> = ownHostsOf(BRAND.hosts);

/**
 * One tag value: lower case, letters, digits, `.`, `-` and `_` only (any other run of characters becomes one `_`),
 * at most 64 characters. Nothing usable is `undefined`.
 */
export function cleanArrivalTag(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.slice(0, 512).trim().toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, ARRIVAL_TAG_MAX_LENGTH)
    .replace(/[._-]+$/g, "");
  return cleaned || undefined;
}

/** A host name only: lower case, labels of letters, digits and `-`, with a dot between two of them. */
export function cleanArrivalHost(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host.length > ARRIVAL_HOST_MAX_LENGTH) return undefined;
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)) return undefined;
  return host;
}

/** The record as stored: only the five keys, each cleaned, empty ones left out. `null` when nothing is left. */
export function cleanArrivalSource(input: unknown, ownHosts: ReadonlySet<string> = OWN_HOSTS): ArrivalSource | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const record: ArrivalSource = {};
  for (const key of ["ref", "utmSource", "utmMedium", "utmCampaign"] as const) {
    const value = cleanArrivalTag(raw[key]);
    if (value) record[key] = value;
  }
  const host = cleanArrivalHost(raw.referrerHost);
  if (host && !ownHosts.has(host)) record.referrerHost = host;
  return Object.keys(record).length ? record : null;
}

/** The referring website's host name, from the browser's referrer; the address's path and query are dropped here. */
function referrerHostOf(referrer: string, ownHost: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return host && host !== ownHost.toLowerCase() ? host : undefined;
  } catch {
    return undefined;
  }
}

/** The record for one arrival: the address's query (`?ref=…&utm_source=…`), the referrer, and this site's own host. */
export function arrivalSourceFrom(search: string, referrer: string, ownHost: string,
  ownHosts: ReadonlySet<string> = OWN_HOSTS): ArrivalSource | null {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { params = new URLSearchParams(); }
  return cleanArrivalSource({
    ref: params.get("ref") ?? undefined,
    utmSource: params.get("utm_source") ?? undefined,
    utmMedium: params.get("utm_medium") ?? undefined,
    utmCampaign: params.get("utm_campaign") ?? undefined,
    referrerHost: referrerHostOf(referrer, ownHost),
  }, ownHosts);
}

/**
 * The tab storage and the referring host are off unless the build sets `VITE_ARRIVAL_SOURCE_TAB_STORAGE` to exactly `on`
 * (the server reads the same name at run time). Off, because the Privacy Policy's list of browser storage ("keep you
 * signed in, protect forms from forgery, remember your cookie choices and keep an unsent job draft") does not name it,
 * and "What we collect automatically" names "pages you visit", not the website that sent you. Only the owner changes
 * those words; once they say so, the switch turns both on.
 */
export function arrivalSourceTabStorageOn(): boolean {
  const viteEnv = (import.meta as { env?: Record<string, unknown> }).env;
  const value = viteEnv?.VITE_ARRIVAL_SOURCE_TAB_STORAGE
    ?? (typeof process !== "undefined" ? process.env?.VITE_ARRIVAL_SOURCE_TAB_STORAGE : undefined);
  return typeof value === "string" && value.trim() === "on";
}

/** The record as the switch allows it: with the switch off, never the referring host. */
export function allowedArrivalSource(input: unknown, on = arrivalSourceTabStorageOn()): ArrivalSource | null {
  const source = cleanArrivalSource(input);
  if (!source || on) return source;
  const { referrerHost: _dropped, ...tags } = source;
  return Object.keys(tags).length ? tags : null;
}

function tabStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
}

/** This page's own tags, kept in memory only (never browser storage) while the page stays open. */
let heldInPage: ArrivalSource | null = null;
const LINK_TAGS: ReadonlyArray<[keyof ArrivalSource, string]> = [["ref", "ref"], ["utmSource", "utm_source"], ["utmMedium", "utm_medium"],
  ["utmCampaign", "utm_campaign"]];

/**
 * Run once when a page loads (`main.tsx`), before any redirect. The address's tags are held in memory for this page.
 * With the switch on, an arrival that carries a tag or comes from another website also replaces what this tab's storage
 * held; a load with neither keeps it.
 */
export function rememberArrivalSource(on = arrivalSourceTabStorageOn()): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const fromAddress = arrivalSourceFrom(window.location.search, "", window.location.hostname);
  if (fromAddress) heldInPage = fromAddress;
  if (!on) return;
  const arrival = arrivalSourceFrom(window.location.search, document.referrer, window.location.hostname);
  if (!arrival) return;
  try { tabStorage()?.setItem(ARRIVAL_SOURCE_STORAGE_KEY, JSON.stringify(arrival)); } catch { /* a full or blocked storage keeps nothing */ }
}

/**
 * The source to send. Switch on: what this tab holds, or the address and referrer. Switch off: the tags of the address
 * this page was loaded on (kept in memory, so a move inside the app keeps them) or of the address now; no referrer.
 */
export function currentArrivalSource(on = arrivalSourceTabStorageOn()): ArrivalSource | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  if (!on) return arrivalSourceFrom(window.location.search, "", window.location.hostname) ?? heldInPage;
  try {
    const stored = tabStorage()?.getItem(ARRIVAL_SOURCE_STORAGE_KEY);
    if (stored) {
      const parsed = cleanArrivalSource(JSON.parse(stored));
      if (parsed) return parsed;
    }
  } catch { /* unreadable storage: read the address instead */ }
  return arrivalSourceFrom(window.location.search, document.referrer, window.location.hostname);
}

/** A link on Fullshift's own site with this page's `ref` and `utm_*` added, where the link has none of its own. */
export function withArrivalTags(href: string, origin: string, source: ArrivalSource | null, page: string = origin): string {
  // An anchor within the page only scrolls: rewritten, it would open another page.
  if (!source || href.startsWith("#")) return href;
  let url: URL;
  try { url = new URL(href, page); } catch { return href; }
  if (url.origin !== origin || url.pathname.startsWith("/api/")) return href;
  if (LINK_TAGS.some(([, name]) => url.searchParams.has(name))) return href;
  let added = false;
  for (const [key, name] of LINK_TAGS) {
    const value = source[key];
    if (value) { url.searchParams.set(name, value); added = true; }
  }
  return added ? url.toString() : href;
}

/**
 * So a tag survives a move to another page with the tab storage off: a press on a link to one of Fullshift's own pages
 * carries this page's `ref` and `utm_*` in the address it opens (the query string only). Installed once (`main.tsx`).
 * The tags are added as the pointer, the keyboard or a finger reaches the link, so the page the browser fetches ahead
 * (`client/public/speculation-rules.json`) is the one the press opens.
 */
export function carryArrivalTagsOnLinks(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const tag = (event: Event) => {
    const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!anchor || anchor.hasAttribute("download")) return;
    const source = currentArrivalSource(false);
    const href = anchor.getAttribute("href") ?? "";
    const next = withArrivalTags(href, window.location.origin, source, window.location.href);
    if (next !== href) {
      const url = new URL(next);
      if (href === "/post") checkDestination(url);
      // The short address: a press is measured by the page its link names (`visitMetrics.ts`, `clickTarget`).
      anchor.setAttribute("href", url.pathname + url.search + url.hash);
    }
  };
  for (const type of ["pointerover", "focusin", "touchstart", "click"]) {
    document.addEventListener(type, tag, { capture: true, passive: true });
  }
}
