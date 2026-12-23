// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND } from "../src/data/brand";
import { firePixel, clearPixel } from "../src/lib/metaPixel";
import { META_FRAME_PATH } from "../src/lib/metaMeasurement";
import { META_NOTICE } from "../src/lib/measurementConsent";
vi.mock("../src/lib/client-env", () => ({ measurementConfig: () => ({ analytics: true, pixelId: "1234567890" }) }));

const id = "c19f882a-4e98-45e1-905f-37192aee9aa0";
function childFrame() {
  return { setAttribute: vi.fn(), addEventListener: vi.fn(), contentWindow: { postMessage: vi.fn() }, remove: vi.fn(),
    src: "", referrerPolicy: "" };
}
let child: ReturnType<typeof childFrame>;
beforeEach(() => {
  child = childFrame();
  vi.stubGlobal("window", { location: new URL(BRAND.origin + "/post?job=private") });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ analytics: false, replay: false,
    marketing: true, metaNotice: META_NOTICE, until: Date.now() + 60_000 }) });
  vi.stubGlobal("document", { cookie: "", createElement: vi.fn(() => child), body: { appendChild: vi.fn() } });
});
afterEach(() => { clearPixel(); vi.unstubAllGlobals(); });
describe("isolated browser pixel", () => {
  it("keeps URLs and site DOM out of the vendor context and uses one call per event", () => {
    firePixel("email_requested", id, "post");
    expect(document.createElement).not.toHaveBeenCalled();
    firePixel("job_posted", id, "post");
    expect(child.setAttribute).toHaveBeenCalledWith("sandbox", "allow-scripts");
    expect(child.referrerPolicy).toBe("no-referrer");
    expect(child.src).toBe(META_FRAME_PATH);
    child.addEventListener.mock.calls[0][1]();
    expect(child.contentWindow.postMessage).toHaveBeenCalledExactlyOnceWith({ pixel: "1234567890", event: "Lead", id }, "*");
    firePixel("email_verified", id, "post");
    expect(child.contentWindow.postMessage).toHaveBeenLastCalledWith({ pixel: "1234567890", event: "CompleteRegistration", id }, "*");
    expect(document.createElement).toHaveBeenCalledTimes(1);
  });
  it("drops queued work on revocation and declines GPC or preview hosts", () => {
    firePixel("page_view", id, "home");
    clearPixel();
    expect(child.remove).toHaveBeenCalledOnce();
    child.addEventListener.mock.calls[0][1]();
    expect(child.contentWindow.postMessage).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { globalPrivacyControl: true });
    firePixel("job_posted", id, "post");
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("window", { location: new URL("https://preview.example/") });
    firePixel("job_posted", id, "post");
    expect(document.createElement).toHaveBeenCalledTimes(1);
  });
  it("reports one registration for a retried confirmation before and after frame load", () => {
    firePixel("email_verified", id, "post");
    firePixel("email_verified", id, "post");
    child.addEventListener.mock.calls[0][1]();
    firePixel("email_verified", id, "post");
    expect(child.contentWindow.postMessage).toHaveBeenCalledExactlyOnceWith(
      { pixel: "1234567890", event: "CompleteRegistration", id }, "*",
    );
    firePixel("check_completed", id, "post");
    expect(child.contentWindow.postMessage).toHaveBeenCalledTimes(2);
  });
  it.each(["withdrawn", "staff", "DNT"])("rechecks %s before sending queued events", reason => {
    firePixel("email_verified", id, "post");
    if (reason === "withdrawn") vi.stubGlobal("localStorage", { getItem: () => null });
    if (reason === "staff") document.cookie = "fs_staff_qa=local";
    if (reason === "DNT") Object.assign(window, { doNotTrack: "1" });
    child.addEventListener.mock.calls[0][1]();
    firePixel("page_view", id, "home");
    expect(child.contentWindow.postMessage).not.toHaveBeenCalled();
    expect(child.remove).toHaveBeenCalledOnce();
    expect(document.createElement).toHaveBeenCalledTimes(1);
  });
});
