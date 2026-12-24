/**
 * Who is this request from?
 *
 * Every per-IP rate limit and every request log line depends on the answer,
 * and the answer depends on the proxies between the visitor and this process.
 * Render sits behind Cloudflare: Cloudflare sets `CF-Connecting-IP` to the
 * visitor, and Render's proxy appends the peer it saw, a Cloudflare address,
 * to `X-Forwarded-For`. So the trusted hops give Cloudflare's address for
 * everybody, and the visitor is in the header.
 *
 * The header is read when at least one hop is trusted, it holds one valid
 * address, and the address the trusted hops give is one of Cloudflare's
 * (`cloudflareNetworks.ts`). A request that came straight from somewhere else
 * has no Cloudflare peer, so a header written by the sender is ignored.
 * Otherwise the answer is the address the trusted hops give. Trusting too many
 * hops lets a visitor write their own address and mint a fresh quota.
 *
 * - `BLUEPRINT_TRUST_PROXY_HOPS` — how many proxies to trust. Default 1 in
 *   production (Render's proxy) and 0 elsewhere. 0 trusts nothing.
 * - `BLUEPRINT_TRUST_CF_CONNECTING_IP=1` — read `CF-Connecting-IP` whatever
 *   the peer. Only safe when every request reaches the app through Cloudflare.
 *   Off unless set, and ignored when no proxy is trusted.
 *
 * DEPLOYMENT.md ("Client IP behind proxies") says how to confirm the setting
 * against one real request in production.
 */

import type { Request } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { isIP } from "node:net";
import { isCloudflareAddress } from "./cloudflareNetworks";

const MAX_TRUSTED_HOPS = 5;

export type ClientIpConfig = {
  /** Proxies trusted from the right of X-Forwarded-For; 0 trusts none. */
  trustProxyHops: number;
  /** Read CF-Connecting-IP (only when trustProxyHops > 0). */
  trustCfConnectingIp: boolean;
  /** Set when the env value was unusable and the default was used instead. */
  invalidHopsValue?: string;
};

export function resolveClientIpConfig(env: NodeJS.ProcessEnv = process.env): ClientIpConfig {
  const fallback = env.NODE_ENV === "production" ? 1 : 0;
  const raw = env.BLUEPRINT_TRUST_PROXY_HOPS?.trim();
  let trustProxyHops = fallback;
  let invalidHopsValue: string | undefined;
  if (raw) {
    if (/^\d+$/.test(raw) && Number(raw) <= MAX_TRUSTED_HOPS) {
      trustProxyHops = Number(raw);
    } else {
      invalidHopsValue = raw;
    }
  }
  const trustCfConnectingIp = env.BLUEPRINT_TRUST_CF_CONNECTING_IP?.trim() === "1";
  return { trustProxyHops, trustCfConnectingIp, ...(invalidHopsValue ? { invalidHopsValue } : {}) };
}

/** The value for `app.set("trust proxy", ...)`: a hop count, or false for none. */
export function trustProxySetting(config: ClientIpConfig = resolveClientIpConfig()): number | false {
  return config.trustProxyHops > 0 ? config.trustProxyHops : false;
}

/** `::ffff:203.0.113.7` and `203.0.113.7` are one visitor, not two buckets. */
function normalizeAddress(address: string): string {
  const trimmed = address.trim();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(trimmed);
  return mapped ? mapped[1] : trimmed;
}

function headerValue(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === "string" ? value : undefined;
}

/**
 * The visitor's address under the configured trust, normalised. Falls back to
 * the socket peer, then "unknown", so a limiter never keys on undefined.
 */
export function clientIp(req: Request, config: ClientIpConfig = resolveClientIpConfig()): string {
  // After pinClientIp, req.ip holds this function's own answer, and asking again gives it again: a visitor who is on
  // a Cloudflare address themselves (WARP) is the one the header names.
  const derived = req.ip || req.socket?.remoteAddress;
  const peer = derived ? normalizeAddress(derived) : "unknown";
  if (config.trustProxyHops > 0) {
    const cf = headerValue(req, "cf-connecting-ip")?.trim();
    if (cf && isIP(cf) && (config.trustCfConnectingIp || isCloudflareAddress(peer))) return normalizeAddress(cf);
  }
  return peer;
}

/**
 * Rate-limit key for express-rate-limit. Keeps the library's IPv6 /56
 * grouping, so one IPv6 allocation cannot rotate through addresses for quota.
 */
export function clientIpRateLimitKey(req: Request): string {
  const ip = clientIp(req);
  return isIP(ip) ? ipKeyGenerator(ip) : ip;
}

/**
 * Make `req.ip` itself the resolved address for the rest of the request, so
 * every limiter that uses express-rate-limit's default key, every log line and
 * every route reading `req.ip` agree with clientIp().
 */
export function pinClientIp(config: ClientIpConfig = resolveClientIpConfig()) {
  return (req: Request, _res: unknown, next: () => void) => {
    const resolved = clientIp(req, config);
    Object.defineProperty(req, "ip", { value: resolved, configurable: true, enumerable: true });
    next();
  };
}

export type ClientIpSample = {
  event: "client_ip_resolution_sample";
  trustProxyHops: number;
  trustCfConnectingIp: boolean;
  resolvedIp: string;
  resolvedIsCloudflare: boolean;
  forwardedForEntries: number;
  resolvedIsLeftmostForwardedFor: boolean;
  cfRayPresent: boolean;
  cfConnectingIpPresent: boolean;
  cfConnectingIpMatchesResolved: boolean | null;
};

/**
 * One structured line describing how a forwarded request was resolved, so the
 * hop count can be checked against reality without logging the whole header
 * chain. Compare `resolvedIp` with your own public address after making one
 * request. `resolvedIsCloudflare` true means the visitor was not found behind
 * Cloudflare.
 */
export function describeClientIpResolution(
  req: Request,
  config: ClientIpConfig = resolveClientIpConfig(),
): ClientIpSample {
  const resolvedIp = clientIp(req, config);
  const forwarded = (headerValue(req, "x-forwarded-for") || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const cf = headerValue(req, "cf-connecting-ip");
  return {
    event: "client_ip_resolution_sample",
    trustProxyHops: config.trustProxyHops,
    trustCfConnectingIp: config.trustCfConnectingIp,
    resolvedIp,
    resolvedIsCloudflare: isCloudflareAddress(resolvedIp),
    forwardedForEntries: forwarded.length,
    resolvedIsLeftmostForwardedFor:
      forwarded.length > 0 && normalizeAddress(forwarded[0]) === resolvedIp,
    cfRayPresent: typeof req.headers["cf-ray"] === "string",
    cfConnectingIpPresent: Boolean(cf),
    cfConnectingIpMatchesResolved: cf ? normalizeAddress(cf) === resolvedIp : null,
  };
}
