import { measurementConfig } from "./client-env";
import { BRAND } from "../data/brand";
import { MEASURE_PAGES, type MeasurePage, type OutcomeName } from "./measurementContract";
import { MEASUREMENT_ID, META_FRAME_PATH, PIXEL_ID, metaEventName } from "./metaMeasurement";

let frame: HTMLIFrameElement | undefined;
let ready = false;
type PixelCall = { pixel: string; event: string; id: string };
let pending: PixelCall[] = [];

function privacySignal() {
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
    || navigator.doNotTrack === "1";
}

export function clearPixel(): void {
  pending = [];
  ready = false;
  frame?.remove();
  frame = undefined;
}

// An opaque sandbox cannot read the parent's DOM, storage, job URL or referrer.
// Its response also carries CSP sandbox, so direct navigation cannot remove isolation.
export function firePixel(name: "page_view" | OutcomeName, id: string, page: MeasurePage): void {
  if (typeof window === "undefined") return;
  if (privacySignal()) return clearPixel();
  const { analytics, pixelId: pixel } = measurementConfig();
  if (!analytics) return;
  const event = metaEventName(name);
  if (!event || !PIXEL_ID.test(pixel) || !MEASUREMENT_ID.test(id) || !MEASURE_PAGES.includes(page)
    || window.location.protocol !== "https:" || !BRAND.hosts.some(host => host === window.location.hostname)) return;

  const message = { pixel, event, id };
  if (ready && frame) {
    frame.contentWindow?.postMessage(message, "*"); // sandbox has an opaque origin
    return;
  }
  if (pending.length < 32) pending.push(message);
  if (frame || !document.body) return;
  const child = document.createElement("iframe");
  frame = child;
  child.hidden = true;
  child.title = "Advertising measurement";
  child.setAttribute("sandbox", "allow-scripts");
  child.referrerPolicy = "no-referrer";
  child.addEventListener("load", () => {
    if (frame !== child) return;
    if (privacySignal()) return clearPixel();
    ready = true;
    for (const call of pending) child.contentWindow?.postMessage(call, "*");
    pending = [];
  }, { once: true });
  child.src = META_FRAME_PATH;
  document.body.appendChild(child);
}
