import { isIP } from "node:net";
import type { Request } from "express";
import { BRAND } from "../../client/src/data/brand";
import {
  CLICK_TARGETS, CLIENT_EVENTS, DEVICES, MEASURE_PAGES, OUTCOMES, PAGE_PATHS,
  type MeasurementEvent, type MeasurePage, type OutcomeName,
} from "../../client/src/lib/measurementContract";
import { MEASUREMENT_ID, META_CLICK_HEADER, recentMetaClick, PIXEL_ID, metaEventName } from "../../client/src/lib/metaMeasurement";
import { clientIp } from "./clientIp";

const UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const EVENTS = new Set<string>([...CLIENT_EVENTS, ...OUTCOMES]);

function vendorEnabled(switchName: string) {
  const env = process.env;
  return env.FULLSHIFT_ANALYTICS === "on" && env[switchName] === "1" && env.NODE_ENV === "production"
    && env.IS_PULL_REQUEST?.trim().toLowerCase() !== "true" && !env.BLUEPRINT_E2E
    && !env.FIRESTORE_EMULATOR_HOST && !env.FIREBASE_AUTH_EMULATOR_HOST
    && !env.VITEST && env.VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH !== "1";
}

export function activeMetaPixel() {
  const pixel = process.env.META_PIXEL_ID?.trim() ?? "";
  const browserPixel = process.env.VITE_META_PIXEL_ID?.trim();
  if (pixel !== browserPixel) return;
  return vendorEnabled("FULLSHIFT_META_ENABLED") && PIXEL_ID.test(pixel) ? pixel : undefined;
}

async function postJson(url: string, body: unknown, metaToken?: string) {
  try {
    const response = await fetch(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(3500),
      headers: { "Content-Type": "application/json", ...(metaToken ? { Authorization: "Bearer " + metaToken } : {}) },
      body: JSON.stringify(body),
    });
    if (metaToken && response.ok) {
      // Every Conversions API request here sends exactly one event. A 2xx
      // alone does not tell us that Meta acknowledged receipt of that event.
      const receipt = await response.json() as { events_received?: unknown };
      if (receipt?.events_received === 1) return;
    } else {
      await response.body?.cancel();
      if (response.ok) return;
    }
  } catch {
    // Errors and vendor response bodies can contain credentials or event data.
  }
  throw new Error("Measurement delivery failed");
}

function bounded(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export async function forwardMeasurement(event: MeasurementEvent): Promise<void> {
  if (!vendorEnabled("FULLSHIFT_POSTHOG_ENABLED") || event.analytics !== true || !event.visitor || !UUID.test(event.visitor)
    || !EVENTS.has(event.name) || !MEASURE_PAGES.includes(event.page) || !MEASUREMENT_ID.test(event.id)) return;
  const token = process.env.POSTHOG_PROJECT_TOKEN?.trim();
  const host = (process.env.POSTHOG_HOST?.trim() || "https://us.i.posthog.com").replace(/\/$/, "");
  if (!token || !["https://us.i.posthog.com", "https://eu.i.posthog.com"].includes(host)) return;

  const properties: Record<string, unknown> = {
    page: event.page, $geoip_disable: true, $process_person_profile: false, $insert_id: event.id,
  };
  if (event.session && UUID.test(event.session)) properties.$session_id = event.session;
  if (typeof event.returning === "boolean") properties.returning = event.returning;
  if (event.device && DEVICES.includes(event.device)) properties.device = event.device;
  if (event.name === "click" && event.target && CLICK_TARGETS.includes(event.target)) properties.target = event.target;
  if (event.name === "scroll" && bounded(event.depth, 0, 100)) properties.depth = event.depth;
  if (event.name === "active_time" && bounded(event.activeMs, 1, 60_000)) properties.active_ms = event.activeMs;
  // Campaign IDs, referral codes and replay coordinates stay first-party.
  if (event.tags?.source && ["meta", "facebook", "instagram", "fb", "ig", "google"].includes(event.tags.source)) {
    properties.source = event.tags.source;
  }
  await postJson(host + "/i/v0/e/", {
    api_key: token, event: event.name, distinct_id: event.visitor, properties,
    timestamp: new Date(event.at).toISOString(),
  });
}

export async function forwardMeta(req: Request, name: OutcomeName, id: string, page: MeasurePage): Promise<void> {
  // The browser-only launch must not enable server delivery, even if a
  // service inherits an access token from a shared environment group.
  if (process.env.FULLSHIFT_META_CAPI_ENABLED !== "1") return;
  const pixel = activeMetaPixel();
  const token = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  // First saves are server-only to avoid exposing whether this email was already on the list.
  const eventName = name === "waitlist_joined" ? "WaitlistSignup" : metaEventName(name);
  if (!pixel || !token || !eventName || !MEASUREMENT_ID.test(id) || !MEASURE_PAGES.includes(page)
    || req.get("sec-gpc") === "1" || req.get("dnt") === "1") return;
  const version = process.env.META_GRAPH_API_VERSION?.trim() || "v25.0";
  if (!/^v\d{1,2}\.\d$/.test(version)) return;
  const agent = req.get("user-agent");
  const ip = clientIp(req);
  // A custom agent header can contain a contact address or callback URL.
  if (!agent || agent.length > 512 || /[@\r\n]|:\/\//.test(agent) || !isIP(ip)) return;
  const testCode = process.env.META_TEST_EVENT_CODE?.trim();
  const fbc = !testCode && process.env.VITE_FULLSHIFT_META_CLICK_MATCHING === "1"
    ? recentMetaClick(req.get(META_CLICK_HEADER)) : undefined;
  await postJson(`https://graph.facebook.com/${version}/${pixel}/events`, {
    data: [{
      action_source: "website", event_name: eventName, event_id: id, event_time: Math.floor(Date.now() / 1000),
      event_source_url: BRAND.origin + PAGE_PATHS[page],
      user_data: { client_user_agent: agent, client_ip_address: ip, ...(fbc ? { fbc } : {}) },
    }],
    ...(testCode ? { test_event_code: testCode } : {}),
  }, token);
}
