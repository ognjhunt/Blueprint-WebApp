// @vitest-environment jsdom
/** Who is asked about optional measurement, and who can turn it off instead (owner, 2026-12-22). */
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ usStartsOn: true, accountsTold: false }));
vi.mock("@/lib/client-env", async original => ({
  ...await original<typeof import("@/lib/client-env")>(),
  measurementConfig: () => ({ analytics: true, replay: true, pixelId: "12345678", usStartsOn: env.usStartsOn, accountsTold: env.accountsTold }),
}));

import { CookieConsent, openCookieSettings } from "@/components/CookieConsent";
import { US_STARTS_ON } from "@/lib/client-env";
import { US_MEASUREMENT_PRIVACY_VERSION, legalEffectiveAtMs } from "@/lib/legalAcceptance";
import { CHOICES_KEY, currentChoices, saveChoices, declined, startsOn } from "@/lib/measurementConsent";

const on = { analytics: true, marketing: true, replay: false, decided: true };
const asked = { analytics: false, marketing: false, replay: false, decided: false };
const refused = { ...asked, decided: true };
function visitFrom(timeZone: string | undefined) {
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
}
const banner = () => screen.queryByRole("complementary", { name: "Optional cookies" });

const IN_FORCE = legalEffectiveAtMs(US_MEASUREMENT_PRIVACY_VERSION);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: IN_FORCE });
  env.usStartsOn = true;
  env.accountsTold = false;
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState({}, "", "/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "globalPrivacyControl");
});

describe("where optional measurement starts on", () => {
  it.each(["America/Chicago", "America/New_York", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "America/Indianapolis", "Pacific/Honolulu"])(
    "starts on without a notice in %s, and leaves interaction replay off", zone => {
      visitFrom(zone);
      expect(currentChoices()).toMatchObject(on);
      render(<CookieConsent />);
      expect(banner()).toBeNull();
    });

  it.each(["America/Toronto", "America/Vancouver", "America/Mexico_City", "America/Tijuana", "America/Puerto_Rico", "Europe/London", "Asia/Tokyo", "UTC", "", undefined])(
    "asks first in %s", zone => {
      visitFrom(zone);
      expect(currentChoices()).toMatchObject(asked);
      render(<CookieConsent />);
      expect(banner()).toBeInTheDocument();
    });

  it("keeps everything off for a browser that sends a privacy signal", () => {
    visitFrom("America/Chicago");
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
    expect(startsOn()).toBe(false);
    expect(currentChoices()).toMatchObject(refused);
  });

  it("never turns a no into a yes, even after it runs out", () => {
    visitFrom("America/Chicago");
    saveChoices(declined);
    expect(currentChoices()).toMatchObject(refused);
    const saved = JSON.parse(localStorage.getItem(CHOICES_KEY)!);
    localStorage.setItem(CHOICES_KEY, JSON.stringify({ ...saved, until: Date.now() - 1 }));
    expect(currentChoices()).toMatchObject(asked);
    localStorage.setItem(CHOICES_KEY, "not a record");
    expect(currentChoices()).toMatchObject(asked);
  });

  it("asks where a no could not be kept", async () => {
    vi.resetModules();
    const fresh = await import("@/lib/measurementConsent");
    visitFrom("America/Chicago");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(fresh.currentChoices()).toMatchObject(asked);
  });

  it("waits until the Privacy Policy that says so is in force", () => {
    visitFrom("America/Chicago");
    vi.setSystemTime(IN_FORCE - 1);
    expect(currentChoices()).toMatchObject(asked);
    vi.setSystemTime(IN_FORCE);
    expect(currentChoices()).toMatchObject(on);
  });

  it.each([
    ["local storage", () => localStorage, { createdAt: String(IN_FORCE - 1) }],
    ["session storage", () => sessionStorage, { createdAt: String(IN_FORCE - 1) }],
    ["a session with no date", () => localStorage, {}],
  ])("stays off, without a notice, while someone with an older account is signed in and has not been emailed (%s)", async (_name, store, user) => {
    vi.resetModules();
    const fresh = await import("@/lib/measurementConsent");
    visitFrom("America/Chicago");
    expect(fresh.currentChoices()).toMatchObject(on);
    store().setItem("firebase:authUser:key:[DEFAULT]", JSON.stringify(user));
    expect(fresh.currentChoices()).toMatchObject(refused);
    // Firebase moves its session out of local storage for a moment as it starts.
    store().clear();
    expect(fresh.currentChoices()).toMatchObject(refused);
  });

  it.each([["confirmed", true, on], ["unconfirmed", false, refused]])("once the email has gone, an older account with a %s address", async (_name, emailVerified, then) => {
    env.accountsTold = true;
    localStorage.setItem("firebase:authUser:key:[DEFAULT]", JSON.stringify({ createdAt: String(IN_FORCE - 1), emailVerified }));
    vi.resetModules();
    const fresh = await import("@/lib/measurementConsent");
    visitFrom("America/Chicago");
    expect(fresh.currentChoices()).toMatchObject(then);
  });

  it.each([
    ["an older account", [{ fbase_key: "firebase:authUser:key:[DEFAULT]", value: { createdAt: String(IN_FORCE - 1) } }], refused],
    ["a newer account", [{ fbase_key: "firebase:authUser:key:[DEFAULT]", value: { createdAt: String(IN_FORCE + 1) } }], on],
    ["no account", [{ fbase_key: "firebase:other", value: "x" }], on],
  ])("stays off until Firebase's own database says whose session it holds: %s", async (_name, records, then) => {
    const answer = (result: unknown) => {
      const request: Record<string, any> = {};
      setTimeout(() => { request.result = result; request.onsuccess?.(); }, 0);
      return request;
    };
    const store = { getAll: () => answer(records) };
    vi.stubGlobal("indexedDB", { databases: async () => [{ name: "firebaseLocalStorageDb" }],
      open: () => answer({ objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => store }), close: () => {} }) });
    try {
      vi.resetModules();
      const fresh = await import("@/lib/measurementConsent");
      visitFrom("America/Chicago");
      expect(fresh.currentChoices()).toMatchObject(refused);
      await new Promise(resolve => window.addEventListener(fresh.CHOICES_CHANGED, resolve, { once: true }));
      expect(fresh.currentChoices()).toMatchObject(then);
    } finally { vi.unstubAllGlobals(); }
  });

  it("stays off when that database cannot be read", async () => {
    vi.stubGlobal("indexedDB", { databases: () => new Promise((_resolve, reject) => setTimeout(() => reject(new Error("blocked")), 0)) });
    try {
      vi.resetModules();
      const fresh = await import("@/lib/measurementConsent");
      visitFrom("America/Chicago");
      await new Promise(resolve => window.addEventListener(fresh.CHOICES_CHANGED, resolve, { once: true }));
      expect(fresh.currentChoices()).toMatchObject(refused);
    } finally { vi.unstubAllGlobals(); }
  });

  it("starts on for an account made under the new policy", async () => {
    vi.resetModules();
    const fresh = await import("@/lib/measurementConsent");
    visitFrom("America/Chicago");
    localStorage.setItem("firebase:authUser:key:[DEFAULT]", JSON.stringify({ createdAt: String(IN_FORCE + 1) }));
    expect(fresh.currentChoices()).toMatchObject(on);
  });

  it("shows what is on in the settings and turns it all off in one press", () => {
    visitFrom("America/Chicago");
    render(<CookieConsent />);
    act(() => openCookieSettings());
    expect(screen.getByRole("dialog", { name: "Cookie preferences" })).toHaveTextContent("The settings below are on unless you turn them off.");
    expect(screen.getByRole("checkbox", { name: /Website analytics/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Meta advertising/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Interaction replay/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Turn all off" }));
    expect(currentChoices()).toMatchObject(refused);
    expect(banner()).toBeNull();
  });
});

describe("the switch", () => {
  it("asks everyone while it is off", () => {
    env.usStartsOn = false;
    visitFrom("America/Chicago");
    expect(currentChoices()).toMatchObject(asked);
    render(<CookieConsent />);
    expect(banner()).toBeInTheDocument();
  });

  it("cannot be turned on while the published pages promise that measurement stays off", () => {
    const read = (file: string) => readFileSync(file, "utf8").replace(/\s+/g, " ");
    const promised = read("client/src/pages/Privacy.tsx").includes("neither category is pre-selected") ||
      read("client/src/components/site/MeasurementNotice.tsx").includes("Each choice starts off");
    expect(US_STARTS_ON && promised, "Publish the approved Privacy Policy and website notice in the same change.").toBe(false);
    expect(US_STARTS_ON).toBe(true);
  });
});
