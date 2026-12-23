import type { OutcomeName } from "./measurementContract";

// The browser and Conversions API must use exactly the same event name and ID.
export const META_EVENTS = {
  page_view: "PageView",
  check_completed: "JobCheckCompleted",
  email_verified: "CompleteRegistration",
  job_posted: "Lead",
} as const;

export function metaEventName(name: "page_view" | OutcomeName) {
  return Object.hasOwn(META_EVENTS, name) ? META_EVENTS[name as keyof typeof META_EVENTS] : undefined;
}

export const META_FRAME_PATH = "/measurement/meta-frame";
export const PIXEL_ID = /^[1-9]\d{5,24}$/;
export const MEASUREMENT_ID = /^(?:[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}|[\da-f]{40})$/i;

export const META_NOTICE = "meta-click-matching-v2";
export const META_CLICK_HEADER = "x-fullshift-meta-click";
export const META_CLICK_LIFETIME = 30 * 60_000;
export const META_CLICK_ID = /^[A-Za-z0-9_-]{16,500}$/;

export function recentMetaClick(header: string | undefined, now = Date.now()) {
  if (!header || header.length > 560) return;
  const parts = header.split(" ");
  if (parts.length !== 2 || parts[0] !== META_NOTICE) return;
  const match = /^fb\.1\.(\d{13})\.([A-Za-z0-9_-]+)$/.exec(parts[1]);
  if (!match || !META_CLICK_ID.test(match[2])) return;
  const age = now - Number(match[1]);
  if (age >= 0 && age < META_CLICK_LIFETIME) return parts[1];
}
