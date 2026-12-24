/**
 * Keeping ourselves out of the visit numbers. A request that passes a staff check leaves a signed marker in that browser
 * and remembers the network it came from, as a keyed hash, for a week: a phone opening an ad inside the Facebook app has
 * its own cookies but the same network.
 */
import { timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { clientIp } from "./clientIp";
import { isCloudflareAddress } from "./cloudflareNetworks";
import { dailyCapSubjectKey } from "./dailyCapSubjectKey";
import { isReservedAddress } from "./visitOrigin";

export const STAFF_BROWSER_COOKIE = "fs_staff_browser";
const DAY = 86_400_000;
const LIFETIME = 180 * DAY;
const RENEW_AFTER = 30 * DAY;
const COLLECTION = "measurementStaffNetworks";
const NETWORK_LIFE = 7 * DAY;

// A signed deadline, as for staff QA. It contains no staff or visitor identifier.
export function staffBrowserCookie(until: number) {
  return until + "." + dailyCapSubjectKey("staff_browser", String(until));
}

function markedUntil(req: Request, now: number): number | undefined {
  try {
    const raw = /(?:^|;\s*)fs_staff_browser=(\d{13}\.[a-f0-9]{40})(?:;|$)/.exec(req.get("cookie") ?? "")?.[1];
    if (!raw) return;
    const until = Number(raw.split(".")[0]);
    if (until <= now || until > now + LIFETIME) return;
    if (timingSafeEqual(Buffer.from(raw), Buffer.from(staffBrowserCookie(until)))) return until;
  } catch { /* An unreadable marker is no marker. */ }
}

export function isStaffBrowser(req: Request, now = Date.now()) {
  return markedUntil(req, now) !== undefined;
}

// The exact IPv4 address or the IPv6 /64. A proxy's or a private address is shared by strangers and is never kept.
function networkKey(req: Request): string | undefined {
  try {
    const ip = clientIp(req);
    if (isReservedAddress(ip) || isCloudflareAddress(ip)) return;
    return dailyCapSubjectKey("staff_network", ipKeyGenerator(ip, 64));
  } catch { /* Unknown. */ }
}

let listed = new Map<string, number>();
const written = new Map<string, number>();
let readAt = -Infinity;
let reading: Promise<void> | undefined;

function refresh(now: number) {
  if (now - readAt < 60_000 || reading || !dbAdmin) return;
  readAt = now;
  reading = (async () => {
    const rows = await dbAdmin!.collection(COLLECTION).where("until", ">=", now).limit(500).get();
    listed = new Map(rows.docs.map(doc => [doc.id, Number(doc.data().until)]));
  })().catch(() => logger.warn("Could not read the staff networks")).finally(() => { reading = undefined; });
}

function known(key: string, now: number) {
  return Math.max(listed.get(key) ?? 0, written.has(key) ? written.get(key)! + NETWORK_LIFE : 0) > now;
}

/** What is already in memory, asking for a newer list behind it. */
export function isStaffNetworkNow(req: Request, now = Date.now()) {
  const key = networkKey(req);
  if (!key) return false;
  refresh(now);
  return known(key, now);
}

/** As above, giving a list that is being read a moment to arrive. */
export async function isStaffNetwork(req: Request, now = Date.now()) {
  const key = networkKey(req);
  if (!key) return false;
  refresh(now);
  if (reading && !known(key, now)) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([reading, new Promise<void>(resolve => { timer = setTimeout(resolve, 300); })]);
    clearTimeout(timer);
  }
  return known(key, now);
}

function rememberNetwork(req: Request, now: number) {
  const key = networkKey(req);
  // Nothing to keep out of the numbers while nothing is counted.
  if (!key || !dbAdmin || process.env.FULLSHIFT_ANALYTICS !== "on" || now - (written.get(key) ?? -Infinity) < 3_600_000) return;
  written.set(key, now);
  const until = now + NETWORK_LIFE;
  void dbAdmin.collection(COLLECTION).doc(key).set({ until, expiresAt: new Date(until) }).catch(() => {
    written.delete(key);
    logger.warn("Could not remember a staff network");
  });
}

/** Called once a request has passed a staff check. It never changes that request's answer. */
export function rememberStaff(req: Request, res: Response, now = Date.now()) {
  try {
    const user = res.locals.firebaseUser;
    if (!user?.email_verified || user.localRouteProof) return;
    rememberNetwork(req, now);
    const until = markedUntil(req, now);
    if (until !== undefined && until > now + LIFETIME - RENEW_AFTER) return;
    res.cookie(STAFF_BROWSER_COOKIE, staffBrowserCookie(now + LIFETIME), {
      path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production", expires: new Date(now + LIFETIME),
    });
  } catch { /* A missing secret or a sent response leaves this browser unmarked. */ }
}
