import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { BRAND } from "../../client/src/data/brand";
import { MEASUREMENT_ID, META_EVENTS, META_FRAME_PATH } from "../../client/src/lib/metaMeasurement";
import { activeMetaPixel } from "./measurementVendors";
import { isStaffQa } from "./staffQa";

// Only this response can load the Meta SDK. Its absolute, fixed URL contains
// no job route, search term, fragment or advertising click identifier.
export function serveMetaPixelFrame(req: Request, res: Response) {
  res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" });
  const pixel = activeMetaPixel();
  if (!pixel || isStaffQa(req) || req.get("sec-gpc") === "1" || req.get("dnt") === "1" || req.originalUrl !== META_FRAME_PATH
    || !BRAND.hosts.some(host => host === req.hostname)) {
    return res.sendStatus(404);
  }
  const origins = BRAND.hosts.map(host => "https://" + host);
  const script = `
"use strict";
const events = ${JSON.stringify(Object.values(META_EVENTS))};
const origins = ${JSON.stringify(origins)};
function initialize() {
  function fbq() {
    if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
    else fbq.queue.push(arguments);
  }
  fbq.queue = []; fbq.push = fbq; fbq.loaded = true; fbq.version = "2.0";
  window.fbq = window._fbq = fbq;
  fbq("set", "autoConfig", false, "${pixel}");
  fbq("init", "${pixel}");
  const sdk = document.createElement("script");
  sdk.src = "https://connect.facebook.net/en_US/fbevents.js";
  sdk.async = true;
  sdk.referrerPolicy = "no-referrer";
  document.head.appendChild(sdk);
}
window.addEventListener("message", function (message) {
  if (window.parent === window || location.hash || message.source !== window.parent || !origins.includes(message.origin)
    || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  const call = message.data;
  if (!call || call.pixel !== "${pixel}" || !events.includes(call.event)
    || typeof call.id !== "string" || !${MEASUREMENT_ID}.test(call.id)) return;
  if (!window.fbq) initialize();
  window.fbq(call.event === "JobCheckCompleted" ? "trackCustom" : "track", call.event, {}, { eventID: call.id });
});
`;
  const digest = createHash("sha256").update(script).digest("base64");
  res.setHeader("Content-Security-Policy", [
    "sandbox allow-scripts", "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'",
    `script-src 'sha256-${digest}' https://connect.facebook.net`,
    "connect-src https://www.facebook.com https://connect.facebook.net",
    "img-src https://www.facebook.com",
  ].join("; "));
  return res.type("html").send(`<!doctype html><html><head><title>Advertising measurement</title><meta name="referrer" content="no-referrer"><script>${script}</script></head><body></body></html>`);
}
