import type { RequestHandler } from "express";
import { BRAND, BRAND_HOST } from "../../client/src/data/brand";

// The production Render alias also serves a copy of the site. It is a DNS target,
// not a browser origin we trust for sign-in. Leave previews on their own hosts.
const previousHosts = new Set<string>([...BRAND.redirectHosts, "blueprint-webapp.onrender.com"]);
// Keep integrations, open tabs and health probes working on the address they called.
const sameHost = /^\/(?:api|v1|health|assets|\.well-known)(?:\/|$)|^\/(?:jobs|version)\.json$/i;

/** Move page links, including those in old emails. Firebase's helper runs before this middleware. */
export const redirectPreviousHost: RequestHandler = (req, res, next) => {
  const host = req.headers.host?.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  if (!host || !previousHosts.has(host) || host === BRAND_HOST ||
      (req.method !== "GET" && req.method !== "HEAD") || sameHost.test(req.path) || !req.originalUrl.startsWith("/")) {
    return next();
  }

  // An invitation can contain a private path, encoded query or browser-only fragment.
  // A fixed origin keeps even a path beginning with // on Fullshift. No response body echoes the link.
  res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
  res.status(301).location(BRAND.origin + req.originalUrl).end();
};
