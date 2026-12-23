// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import { BRAND } from "../../client/src/data/brand";
import { META_NOTICE, META_FRAME_PATH } from "../../client/src/lib/metaMeasurement";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import { forwardMeasurement, forwardMeta } from "../utils/measurementVendors";
import { serveMetaPixelFrame } from "../utils/metaPixelFrame";
import { staffQaCookie } from "../utils/staffQa";

const fetchMock = vi.fn();
const event: MeasurementEvent = {
  id: "c19f882a-4e98-45e1-905f-37192aee9aa0", visitor: "e6f1e0d6-b182-441d-9268-2a8a9a5c9e99",
  name: "click", analytics: true, marketing: false, replay: true, page: "post", at: 1700000000000,
  tags: { source: "instagram", campaign: "some-private-value" }, x: 6, y: 1, target: "add_video",
};
function request(headers: Record<string, string> = {}) {
  return { originalUrl: META_FRAME_PATH, hostname: BRAND.hosts[0], ip: "192.0.2.1", headers,
    get: (key: string) => headers[key] } as unknown as Request;
}
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ events_received: 1 }) });
  vi.stubGlobal("fetch", fetchMock);
  for (const [key, value] of Object.entries({
    NODE_ENV: "production", VITEST: "", BLUEPRINT_E2E: "", FIRESTORE_EMULATOR_HOST: "", FIREBASE_AUTH_EMULATOR_HOST: "",
    IS_PULL_REQUEST: "", FULLSHIFT_ANALYTICS: "on", FULLSHIFT_POSTHOG_ENABLED: "1", FULLSHIFT_META_ENABLED: "1",
    META_PIXEL_ID: "1234567890", VITE_META_PIXEL_ID: "1234567890", META_CAPI_ACCESS_TOKEN: "private-fixture", POSTHOG_PROJECT_TOKEN: "fixture",
    FULLSHIFT_META_CAPI_ENABLED: "1", META_TEST_EVENT_CODE: "", POSTHOG_HOST: "https://eu.i.posthog.com",
  })) vi.stubEnv(key, value);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("optional measurement vendors", () => {
  it("sends only enumerated dimensions to the configured PostHog region", async () => {
    await forwardMeasurement(event);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://eu.i.posthog.com/i/v0/e/");
    expect(JSON.parse(options.body)).toEqual({
      api_key: "fixture", distinct_id: event.visitor, event: "click", timestamp: new Date(event.at).toISOString(),
      properties: { $geoip_disable: true, $process_person_profile: false, $insert_id: event.id,
        source: "instagram", page: "post", target: "add_video" },
    });
    vi.stubEnv("POSTHOG_HOST", "https://eu.i.posthog.com.evil.example");
    await forwardMeasurement(event);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops on local, preview and disabled switches, analytics refusal and ad privacy signals", async () => {
    await forwardMeasurement({ ...event, analytics: false });
    await forwardMeta(request({ "sec-gpc": "1" }), "job_posted", event.id, "post");
    for (const [key, value] of [["IS_PULL_REQUEST", "true"], ["VITEST", "true"], ["NODE_ENV", "development"],
      ["BLUEPRINT_E2E", "1"], ["FULLSHIFT_ANALYTICS", "off"]]) {
      const orig = process.env[key];
      vi.stubEnv(key, value);
      await forwardMeasurement(event);
      await forwardMeta(request({ "user-agent": "Mozilla/5.0" }), "job_posted", event.id, "post");
      vi.stubEnv(key, orig);
    }
    vi.stubEnv("FULLSHIFT_META_ENABLED", "");
    vi.stubEnv("FULLSHIFT_POSTHOG_ENABLED", "");
    await forwardMeasurement(event);
    await forwardMeta(request({ "user-agent": "Mozilla/5.0" }), "job_posted", event.id, "post");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses a canonical public source URL and ignores cookies, unverified requests and unselected outcomes", async () => {
    const req = request({ "user-agent": "Mozilla/5.0", cookie: "email=private" });
    req.originalUrl = "/post?secret=private";
    await forwardMeta(req, "email_requested", event.id, "post");
    await forwardMeta(req, "check_failed", event.id, "post");
    await forwardMeta(req, "job_posted", "private", "post");
    await forwardMeta(request({ "user-agent": "Crawler (+https://example.org/private)" }), "job_posted", event.id, "post");
    await forwardMeta(req, "job_posted", event.id, "post");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v25.0/1234567890/events");
    expect(options.headers.Authorization).toBe("Bearer private-fixture");
    expect(JSON.parse(options.body).data[0]).toEqual({
      event_name: "Lead", event_id: event.id, action_source: "website", event_time: expect.any(Number),
      event_source_url: BRAND.origin + "/post", user_data: { client_user_agent: "Mozilla/5.0", client_ip_address: "192.0.2.1" },
    });
  });

  it("only runs the SDK after receiving a matching call from its parent, using the CAPI name and ID", async () => {
    const res = { set: vi.fn(), setHeader: vi.fn(), type: vi.fn().mockReturnThis(), send: vi.fn(), sendStatus: vi.fn() };
    serveMetaPixelFrame(request(), res as unknown as Response);
    const script = /<script>([\s\S]+)<\/script>/.exec(res.send.mock.calls[0][0])![1];
    const policy = res.setHeader.mock.calls[0][1];
    expect(policy).toContain("sandbox allow-scripts;");
    expect(policy).not.toContain("allow-same-origin");
    expect(policy).toContain(createHash("sha256").update(script).digest("base64"));
    const parent = {};
    const sdk = vi.fn();
    const context = { window: { parent, addEventListener: vi.fn(), fbq: undefined as any },
      navigator: {}, location: { hash: "" }, document: { createElement: () => ({}), head: { appendChild: sdk } } };
    runInNewContext(script, context);
    const receive = context.window.addEventListener.mock.calls[0][1];
    const data = { event: "Lead", id: event.id, pixel: "1234567890" };
    const message = { source: parent, origin: BRAND.origin, data };
    receive({ ...message, source: {} });
    receive({ ...message, origin: "https://elsewhere.example" });
    receive({ ...message, data: { ...data, pixel: "999999" } });
    expect(sdk).not.toHaveBeenCalled();
    receive(message);
    expect(sdk).toHaveBeenCalledTimes(1);
    expect(context.window.fbq.queue.map((args: any) => Array.from(args))).toEqual([
      ["set", "autoConfig", false, "1234567890"], ["init", "1234567890"], ["track", "Lead", {}, { eventID: event.id }],
    ]);
    const req = request();
    req.originalUrl += "?job=private";
    serveMetaPixelFrame(req, res as unknown as Response);
    expect(res.sendStatus).toHaveBeenCalledWith(404);
  });

  it("exposes only generic delivery failures", async () => {
    fetchMock.mockRejectedValue(new Error("private-fixture"));
    await expect(forwardMeasurement(event)).rejects.toThrow(/^Measurement delivery failed$/);
  });

  it("withholds the SDK frame from a staff QA browser", () => {
    vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "fixture-only-measurement-secret");
    const res = { set: vi.fn(), sendStatus: vi.fn() };
    const cookie = "fs_staff_qa=" + staffQaCookie(Date.now() + 60_000);
    serveMetaPixelFrame(request({ cookie }), res as unknown as Response);
    expect(res.sendStatus).toHaveBeenCalledWith(404);
  });

  it("serves a browser-only Pixel without a token and never uses an inherited token", async () => {
    vi.stubEnv("FULLSHIFT_META_CAPI_ENABLED", undefined);
    for (const token of [undefined, "inherited-fixture"]) {
      vi.stubEnv("META_CAPI_ACCESS_TOKEN", token);
      const res = { set: vi.fn(), setHeader: vi.fn(), type: vi.fn().mockReturnThis(), send: vi.fn() };
      serveMetaPixelFrame(request(), res as unknown as Response);
      expect(res.send).toHaveBeenCalledWith(expect.stringContaining('fbq("init", "1234567890")'));
      await forwardMeta(request({ "user-agent": "Safari" }), "email_verified", event.id, "post");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["99887766", undefined])("refuses conflicting or missing browser IDs (%s)", async browserId => {
    vi.stubEnv("VITE_META_PIXEL_ID", browserId);
    const res = { set: vi.fn(), sendStatus: vi.fn() };
    serveMetaPixelFrame(request(), res as unknown as Response);
    await forwardMeta(request({ "user-agent": "Safari" }), "email_verified", event.id, "post");
    expect(res.sendStatus).toHaveBeenCalledWith(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a receipt for the registration and never echoes diagnostic contents", async () => {
    const req = request({ "user-agent": "Safari" });
    for (const receipt of [{ events_received: 0, messages: ["private-fixture"] }, {}, null]) {
      fetchMock.mockResolvedValueOnce({ ok: true, json: async () => receipt });
      await expect(forwardMeta(req, "email_verified", event.id, "post")).rejects.toThrow(/^Measurement delivery failed$/);
    }
    vi.stubEnv("META_TEST_EVENT_CODE", "TEST123");
    await forwardMeta(req, "email_verified", event.id, "post");
    const body = JSON.parse(fetchMock.mock.calls.at(-1)![1].body);
    expect(body).toMatchObject({ test_event_code: "TEST123", data: [{ event_name: "CompleteRegistration", event_id: event.id }] });
  });
});

it("never calls an unverified join a completed registration and respects the CAPI switch", async () => {
  const req = request({ "user-agent": "TestBrowser/1" });
  await forwardMeta(req, "waitlist_joined", event.id, "post");
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).data[0]).toMatchObject({ event_name: "WaitlistSignup", event_id: event.id });
  vi.stubEnv("FULLSHIFT_META_CAPI_ENABLED", undefined);
  await forwardMeta(req, "waitlist_joined", event.id, "post");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("forwards only a current, versioned click header when optional matching is enabled", async () => {
  const at = Date.now(), id = "CaseSensitive_1234567890";
  const fbc = "fb.1." + at + "." + id;
  async function match(value: string) {
    await forwardMeta(request({ "user-agent": "FixtureBrowser", "x-fullshift-meta-click": value }), "waitlist_joined", event.id, "post");
    return JSON.parse(fetchMock.mock.calls.at(-1)![1].body).data[0].user_data.fbc;
  }
  expect(await match(META_NOTICE + " " + fbc)).toBeUndefined();
  vi.stubEnv("VITE_FULLSHIFT_META_CLICK_MATCHING", "1");
  expect(await match(META_NOTICE + " " + fbc)).toBe(fbc);
  for (const invalid of ["old " + fbc, META_NOTICE + " fb.1." + (at - 1800000) + "." + id,
    META_NOTICE + " fb.1." + (at + 60000) + "." + id, META_NOTICE + " " + fbc + "@private.test"]) {
    expect(await match(invalid)).toBeUndefined();
  }
  vi.stubEnv("META_TEST_EVENT_CODE", "TEST123");
  expect(await match(META_NOTICE + " " + fbc)).toBeUndefined();
});
