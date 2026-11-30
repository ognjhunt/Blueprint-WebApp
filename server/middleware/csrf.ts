import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

const CSRF_COOKIE_NAME = "csrf_token";
const CSRF_HEADER_NAME = "x-csrf-token";
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const NATIVE_CLIENT_HEADER_NAME = "x-blueprint-native-client";

/** The request's cookies by name; a malformed entry is skipped. Shared with the site proof check (`siteProof.ts`). */
export const parseCookies = (cookieHeader?: string) => {
  if (!cookieHeader) {
    return {};
  }

  return cookieHeader.split(";").reduce<Record<string, string>>((acc, entry) => {
    const [rawKey, ...rest] = entry.trim().split("=");
    if (!rawKey) {
      return acc;
    }
    try { acc[decodeURIComponent(rawKey)] = decodeURIComponent(rest.join("=")); }
    catch { /* Malformed cookie entries are not CSRF credentials. */ }
    return acc;
  }, {});
};

export const csrfCookieHandler = (req: Request, res: Response) => {
  // A token read in another tab must not invalidate an already-open page.
  const current = parseCookies(req.headers.cookie)[CSRF_COOKIE_NAME];
  const token = typeof current === "string" && /^[0-9a-f]{64}$/.test(current)
    ? current : crypto.randomBytes(32).toString("hex");

  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  return res.status(200).json({ csrfToken: token });
};

export const csrfProtection = (req: Request, res: Response, next: NextFunction) => {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }

  // WEB-06: the native-client exemption must not be a pure request-controlled
  // header — an attacker could set it to disable CSRF on every csrfProtection route.
  // Only honor it for a request that also presents a Bearer Authorization token.
  // Bearer-authenticated requests are inherently CSRF-safe (a cross-site request
  // cannot forge a custom Authorization header without a CORS preflight), and real
  // native clients authenticate with a Firebase Bearer token, so this preserves the
  // legitimate path while closing the spoof.
  const nativeClient = String(req.header(NATIVE_CLIENT_HEADER_NAME) || "").trim().toLowerCase();
  const hasBearerAuth = /^Bearer\s+\S/i.test(req.header("authorization") || "");
  if (
    hasBearerAuth &&
    (nativeClient === "ios" || nativeClient === "android" || nativeClient === "blueprint-capture")
  ) {
    return next();
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[CSRF_COOKIE_NAME];
  const headerToken = req.header(CSRF_HEADER_NAME) || req.header("X-CSRF-Token");

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    // Forms show this text as is, so it says what the person can do.
    return res.status(403).json({
      error: "This page needs a refresh. Reload it and try again. If it keeps happening, allow cookies for this site." });
  }

  return next();
};

export const getCsrfCookieName = () => CSRF_COOKIE_NAME;
