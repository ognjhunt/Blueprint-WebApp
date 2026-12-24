// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tryblueprint.io/"}
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveChoices, declined } from "./measurementConsent";
import { clearPixel, firePixel } from "./metaPixel";

vi.mock("./client-env", () => ({ measurementConfig: () => ({ analytics: true, pixelId: "123456789" }) }));
const fire = () => firePixel("page_view", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "home");
const frame = () => document.querySelector("iframe");

afterEach(() => {
  clearPixel();
  localStorage.clear();
  document.cookie = "fs_staff_browser=; max-age=0; path=/";
  delete (navigator as { webdriver?: boolean }).webdriver;
});

describe("the Meta Pixel frame", () => {
  it("loads for a consenting visitor and never for staff or a driven browser", () => {
    saveChoices({ ...declined, marketing: true });
    fire();
    expect(frame()).not.toBeNull();
    document.cookie = "fs_staff_browser=marker; path=/";
    fire();
    expect(frame()).toBeNull();
    document.cookie = "fs_staff_browser=; max-age=0; path=/";
    Object.defineProperty(navigator, "webdriver", { configurable: true, value: true });
    fire();
    expect(frame()).toBeNull();
  });
});
