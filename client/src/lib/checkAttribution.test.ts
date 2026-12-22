// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { declined, saveChoices } from "./measurementConsent";
import { measurementHeaders } from "./visitMetrics";
import { CHECK_AD_NOTICE, packingAd, shelfAd, stackingAd, towelAd } from "./paidSource";

vi.mock("./client-env", () => ({ measurementConfig: () => ({ analytics: true, replay: false, pixelId: "123456789" }) }));
vi.mock("./metaPixel", () => ({ firePixel: vi.fn(), clearPixel: vi.fn() }));

const arrive = (ad: string) => history.replaceState({}, "",
  "/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=" + ad + "&fbclid=discard");
const check = () => JSON.parse(measurementHeaders("check")["X-Fullshift-Visit"] || "{}");
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState({}, "", "/");
});

it.each([packingAd, shelfAd, stackingAd, towelAd])("keeps exact first-touch ID %s through a check without email", ad => {
  arrive(ad);
  expect(check()).toEqual({});
  saveChoices({ ...declined, analytics: true });
  const first = check();
  expect(first).toMatchObject({ analytics: true, marketing: false, checkAdNotice: CHECK_AD_NOTICE, tags: { ad } });
  expect(JSON.stringify(first)).not.toMatch(/fbclid|discard/);
  history.replaceState({}, "", "/post");
  expect(check().tags.ad).toBe(ad);
  arrive("999999999999999999");
  expect(check().tags.ad).toBe(ad);
  history.replaceState({}, "", "/post#private");
  expect(check()).toEqual({});
  arrive(ad);
  saveChoices({ ...declined, marketing: true });
  expect(check()).toEqual({ page: "home", analytics: false, marketing: true, replay: false });
});
