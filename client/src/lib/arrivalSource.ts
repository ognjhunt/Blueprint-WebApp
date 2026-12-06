/**
 * Where a job or a company application came from: the small record kept with each (owner's goal, 2026-12-06: as large
 * a share as possible of robot deployments start on Blueprint, which needs to know what brings people in).
 *
 * It holds at most five values, all from outside and all checked here: the `ref` of the address the person arrived on,
 * its `utm_source`, `utm_medium` and `utm_campaign`, and the host name of the website that sent them (never the
 * referring address itself). No other query value, nothing personal, no cookie.
 *
 * Between arriving and posting (another page, a sign-in, a Google sign-in that leaves and comes back) the record waits
 * in this tab's sessionStorage, under one key: the tab forgets it when it closes, and nothing is sent until the form
 * that posts the job or the application sends it. Server and browser both run `cleanArrivalSource` on it.
 */

export interface ArrivalSource {
  ref?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  referrerHost?: string;
}

export const ARRIVAL_SOURCE_KEYS = ["ref", "utmSource", "utmMedium", "utmCampaign", "referrerHost"] as const;
/** A tag value's length once cleaned; longer is cut. */
export const ARRIVAL_TAG_MAX_LENGTH = 64;
/** A host name's length (DNS's own limit). */
export const ARRIVAL_HOST_MAX_LENGTH = 253;
export const ARRIVAL_SOURCE_STORAGE_KEY = "blueprint.arrivalSource";

/** Blueprint's own hosts: arriving from one of them is not arriving from another website. */
const OWN_HOSTS = new Set(["tryblueprint.io", "www.tryblueprint.io", "localhost", "127.0.0.1"]);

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
export function cleanArrivalSource(input: unknown): ArrivalSource | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const record: ArrivalSource = {};
  for (const key of ["ref", "utmSource", "utmMedium", "utmCampaign"] as const) {
    const value = cleanArrivalTag(raw[key]);
    if (value) record[key] = value;
  }
  const host = cleanArrivalHost(raw.referrerHost);
  if (host && !OWN_HOSTS.has(host)) record.referrerHost = host;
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
export function arrivalSourceFrom(search: string, referrer: string, ownHost: string): ArrivalSource | null {
  let params: URLSearchParams;
  try { params = new URLSearchParams(search); } catch { params = new URLSearchParams(); }
  return cleanArrivalSource({
    ref: params.get("ref") ?? undefined,
    utmSource: params.get("utm_source") ?? undefined,
    utmMedium: params.get("utm_medium") ?? undefined,
    utmCampaign: params.get("utm_campaign") ?? undefined,
    referrerHost: referrerHostOf(referrer, ownHost),
  });
}

function tabStorage(): Storage | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
}

/**
 * Run once when a page loads (`main.tsx`), before any redirect: an arrival that carries a tag or comes from another
 * website replaces what this tab held; a load with neither (a reload, a page reached from Blueprint's own) keeps it.
 */
export function rememberArrivalSource(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const arrival = arrivalSourceFrom(window.location.search, document.referrer, window.location.hostname);
  if (!arrival) return;
  try { tabStorage()?.setItem(ARRIVAL_SOURCE_STORAGE_KEY, JSON.stringify(arrival)); } catch { /* a full or blocked storage keeps nothing */ }
}

/** What this tab holds, or what the current address and referrer say when it holds nothing. */
export function currentArrivalSource(): ArrivalSource | null {
  try {
    const stored = tabStorage()?.getItem(ARRIVAL_SOURCE_STORAGE_KEY);
    if (stored) {
      const parsed = cleanArrivalSource(JSON.parse(stored));
      if (parsed) return parsed;
    }
  } catch { /* unreadable storage: read the address instead */ }
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  return arrivalSourceFrom(window.location.search, document.referrer, window.location.hostname);
}
