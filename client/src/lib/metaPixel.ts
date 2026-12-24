import { measurementConfig } from "./client-env";
import { BRAND } from "../data/brand";
import { MEASURE_PAGES, type MeasurePage, type OutcomeName } from "./measurementContract";
import { MEASUREMENT_ID, META_FRAME_PATH, PIXEL_ID, metaEventName } from "./metaMeasurement";
import { currentChoices } from "./measurementConsent";
import { automatedBrowser, internalBrowser, prerendering } from "./staffQa";

let frame: HTMLIFrameElement | undefined;
let ready = false;
type PixelCall = { pixel: string; event: string; id: string };
let pending: PixelCall[] = [];
// A retried success response carries the same server event ID. Keep this
// bounded and in memory only, for the lifetime of the consented frame.
const sentOutcomes = new Set<string>();

function permitted() {
  return !internalBrowser() && !automatedBrowser() && !prerendering() && currentChoices().marketing;
}

export function clearPixel(): void {
  sentOutcomes.clear();
  pending = [];
  ready = false;
  frame?.remove();
  frame = undefined;
}

// An opaque sandbox cannot read the parent's DOM, storage, job URL or referrer.
// Its response also carries CSP sandbox, so direct navigation cannot remove isolation.
export function firePixel(name: "page_view" | OutcomeName, id: string, page: MeasurePage): void {
  if (typeof window === "undefined") return;
  if (!permitted()) return clearPixel();
  const { analytics, pixelId: pixel } = measurementConfig();
  if (!analytics) return;
  const event = metaEventName(name);
  if (!event || !PIXEL_ID.test(pixel) || !MEASUREMENT_ID.test(id) || !MEASURE_PAGES.includes(page)
    || window.location.protocol !== "https:" || !BRAND.hosts.some(host => host === window.location.hostname)) return;

  const message = { pixel, event, id };
  if (!ready && pending.length >= 32) return;
  if (name !== "page_view") {
    const key = event + ":" + id;
    if (sentOutcomes.has(key)) return;
    sentOutcomes.add(key);
    if (sentOutcomes.size > 64) sentOutcomes.delete(sentOutcomes.values().next().value!);
  }
  if (ready && frame) {
    frame.contentWindow?.postMessage(message, "*"); // sandbox has an opaque origin
    return;
  }
  pending.push(message);
  if (frame || !document.body) return;
  const child = document.createElement("iframe");
  frame = child;
  child.hidden = true;
  child.title = "Advertising measurement";
  child.setAttribute("sandbox", "allow-scripts");
  child.referrerPolicy = "no-referrer";
  child.addEventListener("load", () => {
    if (frame !== child) return;
    // Consent can expire or change in another tab while the frame is loading.
    if (!permitted()) return clearPixel();
    ready = true;
    for (const call of pending) child.contentWindow?.postMessage(call, "*");
    pending = [];
  }, { once: true });
  child.src = META_FRAME_PATH;
  document.body.appendChild(child);
}
