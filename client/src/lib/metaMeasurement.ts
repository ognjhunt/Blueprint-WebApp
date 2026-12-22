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
