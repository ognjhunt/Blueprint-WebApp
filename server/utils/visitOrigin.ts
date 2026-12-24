/**
 * What a request says about who sent it and roughly from where, worked out on this server from files it holds. The
 * address and user agent are read here and never stored: only a closed label and a coarse place leave.
 */
import { createRequire } from "node:module";
import { BlockList, isIP } from "node:net";
import type { Request } from "express";
import { isbot } from "isbot";
import { legalEffectiveAtMs } from "../../client/src/lib/legalAcceptance";
import type { VisitOrigin, VisitPlace } from "../../client/src/lib/measurementContract";
import { usStateCodeOf } from "../../client/src/lib/pilotOffers";
import { clientIp } from "./clientIp";
import { openMmdb, type Mmdb } from "./mmdbReader";

/** The Privacy Policy version that says an approximate place is recorded. */
const VISIT_LOCATION_PRIVACY_VERSION = "2027-01-02.1";

export function visitLocationOn(now = Date.now()) {
  return process.env.FULLSHIFT_VISIT_LOCATION === "on" && now >= legalEffectiveAtMs(VISIT_LOCATION_PRIVACY_VERSION);
}

// Meta's own, and the large hosting networks. Not Cloudflare, Akamai or Fastly: iCloud Private Relay and WARP send
// real people through them.
const META_NETWORKS = new Set([32934, 54115, 63293]);
const CLOUD_NETWORKS = new Set([16509, 14618, 396982, 8075, 14061, 24940, 213230, 16276, 63949, 20473, 31898, 45102,
  132203, 12876, 51167, 60781, 28753]);

const reserved = new BlockList();
for (const range of ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.168.0.0/16", "224.0.0.0/3", "::/127", "fc00::/7", "fe80::/10", "ff00::/8"]) {
  const [network, prefix] = range.split("/");
  reserved.addSubnet(network, Number(prefix), network.includes(":") ? "ipv6" : "ipv4");
}

/** Private, loopback and other addresses that are nowhere in particular, or not an address at all. */
export function isReservedAddress(ip: string) {
  const family = isIP(ip);
  return !family || reserved.check(ip, family === 6 ? "ipv6" : "ipv4");
}

// Opened on first use and kept. A file that cannot be found or opened answers "unknown" from then on.
const files = new Map<string, Mmdb | null>();
function lookup(name: string, ip: string): Record<string, unknown> | undefined {
  try {
    let file = files.get(name);
    if (file === undefined) {
      files.set(name, null);
      file = openMmdb(createRequire(import.meta.url).resolve("@ip-location-db/" + name));
      files.set(name, file);
    }
    return file?.lookup(ip) as Record<string, unknown> | undefined;
  } catch {
    return undefined;
  }
}

export function networkOf(ip: string): "meta" | "cloud" | undefined {
  const network = lookup("iptoasn-asn-mmdb/iptoasn-asn.mmdb", ip)?.autonomous_system_number;
  if (typeof network !== "number") return;
  return META_NETWORKS.has(network) ? "meta" : CLOUD_NETWORKS.has(network) ? "cloud" : undefined;
}

// Facebook's, Instagram's and Threads' (Barcelona) in-app browsers end with the app's own details, where a phone's maker
// can read as a bot ("Google; Pixel 7"). The browser's part of the line is what is judged.
const APP_DETAILS = / (?:(?:Instagram|Barcelona) \d|\[FB(?:AN|_IAB)\/).*$/;

/** The strongest sign that this is not a person looking: it says it is a bot, a script drives it, or its network. */
export function originOf(req: Request, automated?: boolean): VisitOrigin | undefined {
  try {
    if (isbot(req.get("user-agent")?.replace(APP_DETAILS, ""))) return "declared_bot";
    if (automated) return "automation";
    const network = networkOf(clientIp(req));
    if (network) return `${network}_network`;
  } catch { /* A request that cannot be read is unknown. */ }
}

const PLACE_NAME = /^[\p{L}\p{M} .'’()-]+$/u;
function placeName(value: unknown) {
  if (typeof value !== "string") return;
  const name = value.trim().slice(0, 64).trim();
  return PLACE_NAME.test(name) ? name : undefined;
}
// The file names a part of some cities after them: "Los Angeles (Westwood, Los Angeles)". Only the city is ours to keep.
const cityName = (value: unknown) => typeof value === "string" ? placeName(value.replace(/\s*\(.*$/s, "")) : undefined;
const countryCode = (value: unknown) =>
  typeof value === "string" && /^[A-Z]{2}$/.test(value) && value !== "XX" ? value : undefined;

/** Country, region and city for an address. `cfCountry` is Cloudflare's header, used when the file has no answer. */
export function placeOf(ip: string, cfCountry?: string): VisitPlace | undefined {
  const family = isIP(ip);
  if (isReservedAddress(ip) || networkOf(ip)) return;
  const row = lookup(`dbip-city-mmdb/dbip-city-ipv${family}.mmdb`, ip);
  const country = countryCode(row?.country_code) ?? countryCode(cfCountry);
  if (!country) return;
  const fromFile = country === row?.country_code;
  const region = !fromFile ? undefined : country === "US" ? usStateCodeOf(row?.state1) ?? undefined : placeName(row?.state1);
  const city = fromFile ? cityName(row?.city) : undefined;
  return { country, ...(region ? { region } : {}), ...(city ? { city } : {}) };
}
