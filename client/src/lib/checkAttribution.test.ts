// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { declined, saveChoices } from "./measurementConsent";
import { firePixel } from "./metaPixel";
import { installVisitMetrics, reviewAd, measurementHeaders, measurementPage } from "./visitMetrics";
import { adRegistry, metaSources, pilotAdSet, pilotCampaign, qaCampaign, CHECK_AD_NOTICE, packingAd, shelfAd, stackingAd, towelAd } from "./paidSource";

vi.mock("./client-env", () => ({ measurementConfig: () => ({ analytics: true, replay: false, pixelId: "123456789" }) }));
vi.mock("./metaPixel", () => ({ firePixel: vi.fn(), clearPixel: vi.fn() }));
vi.mock("./csrf", () => ({ getCsrfToken: async () => "local" }));

const arrive = (ad: string) => history.replaceState({}, "",
  "/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=" + ad + "&fbclid=discard");
const check = () => JSON.parse(measurementHeaders("check")["X-Fullshift-Visit"] || "{}");
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.cookie = "fs_staff_qa=; Max-Age=0; Path=/";
  vi.unstubAllGlobals();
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
  expect(check().session).toBe(first.session);
  arrive("999999999999999999");
  const next = check();
  expect(next.tags.ad).toBe("999999999999999999");
  expect(next.session).not.toBe(first.session);
  expect(first.tags.ad).toBe(ad);
  history.replaceState({}, "", "/post#private");
  expect(check()).toEqual({});
  arrive(ad);
  saveChoices({ ...declined, marketing: true });
  expect(check()).toEqual({ page: "home", analytics: false, marketing: true, replay: false });
});

const landing = (ad: string, source: string, extra = "") =>
  "/?utm_source=" + source + "&utm_medium=paid_social&utm_campaign=" + pilotCampaign +
  "&utm_content=" + ad + "&utm_term=" + pilotAdSet + extra;

it.each(adRegistry)("checks every permitted Meta source and a distinct link for $label", ({ id }) => {
  saveChoices({ ...declined, analytics: true });
  for (const source of metaSources) {
    const tags = "&utm_placement=Facebook_Mobile_Feed&fs_asset=still_4x5_v2";
    history.replaceState({}, "", landing(id, source, tags));
    const first = check();
    expect(first.tags).toMatchObject({ ad: id, source, placement: "facebook_mobile_feed", asset: "still_4x5_v2" });
    expect(check().session).toBe(first.session);
    history.replaceState({}, "", landing(id, source, tags.replace("still_4x5_v2", "video_4x5_v3")));
    expect(check().session).not.toBe(first.session);
  }
});

it("keeps private, duplicate, free-form and malformed placement and asset values out", () => {
  saveChoices({ ...declined, analytics: true });
  for (const extra of ["&fs_rev=v0", "&fs_rev=v1000", "&fs_rev=v1&fs_rev=v2", "&fs_rev=private", "&utm_placement=x@y.org", "&fs_asset=myjob", "&utm_placement=feed&utm_placement=reels",
    "&fs_asset=video_4x5_v2&token=private", "&fs_asset=still_4x5_v1#private", "&utm_placement=feed&fs_asset=video_9x16_v0"]) {
    history.replaceState({}, "", landing(packingAd, "fb", extra));
    expect(measurementPage()).toBeUndefined();
    expect(check()).toEqual({});
  }
});

it("keeps QA consented and isolated from visitors, vendor delivery and the next customer", () => {
  document.cookie = "fs_staff_qa=fixture; Path=/";
  arrive(packingAd);
  saveChoices({ ...declined, analytics: true, marketing: true });
  const internal = check();
  expect(internal).toMatchObject({ marketing: false, tags: { ad: packingAd } });
  expect(reviewAd()).toBe(packingAd);
  expect(JSON.stringify(internal)).not.toContain("fixture");
  expect(localStorage.getItem("fullshift.measurement.visitor.v1")).toBeNull();
  document.cookie = "fs_staff_qa=; Max-Age=0; Path=/";
  expect(reviewAd()).toBeUndefined();
  const customer = check();
  expect(customer).toMatchObject({ marketing: true, returning: false });
  expect(customer.session).not.toBe(internal.session);
  expect(customer.visitor).not.toBe(internal.visitor);
  history.replaceState({}, "", landing(shelfAd, "fb").replace(pilotCampaign, qaCampaign));
  expect(check().marketing).toBe(false);
  expect(reviewAd()).toBeUndefined();
  history.replaceState({}, "", "/post");
  expect(check().marketing).toBe(false);
  saveChoices({ ...declined, marketing: true });
  document.cookie = "fs_staff_qa=fixture; Path=/";
  expect(check()).toEqual({});
});

it("observes paid same-page navigation once, even across history syncs and ad consent toggles", async () => {
  const post = vi.fn(async () => ({ status: 204 }));
  vi.stubGlobal("fetch", post);
  arrive(packingAd);
  const allow = { ...declined, marketing: true, analytics: true };
  saveChoices(allow);
  const stop = installVisitMetrics();
  try {
    const first = check();
    expect(firePixel).toHaveBeenCalledTimes(1);
    saveChoices({ ...allow, marketing: false });
    saveChoices(allow);
    expect(firePixel).toHaveBeenCalledTimes(1);
    arrive(stackingAd);
    window.dispatchEvent(new Event("popstate"));
    window.dispatchEvent(new Event("popstate"));
    expect(firePixel).toHaveBeenCalledTimes(2);
    const second = check();
    expect(second.visitor).toBe(first.visitor);
    expect(second.session).not.toBe(first.session);
    expect(second.tags.ad).toBe(stackingAd);
    history.replaceState({}, "", "/post");
    window.dispatchEvent(new Event("popstate"));
    expect(check().session).toBe(second.session);
    expect(firePixel).toHaveBeenCalledTimes(3);
  } finally { stop?.(); }
});

it("keeps an open staff tab quiet when the shared test expires", async () => {
  const post = vi.fn(async () => ({ status: 204 }));
  vi.stubGlobal("fetch", post);
  document.cookie = "fs_staff_qa=fixture; Path=/";
  arrive(shelfAd);
  saveChoices({ ...declined, marketing: true, analytics: true });
  const stop = installVisitMetrics();
  try {
    expect(check().marketing).toBe(false);
    document.cookie = "fs_staff_qa=; Max-Age=0; Path=/";
    window.dispatchEvent(new Event("pageshow"));
    window.dispatchEvent(new Event("scroll"));
    await Promise.resolve();
    expect(check()).toEqual({});
    expect(post).not.toHaveBeenCalled();
    expect(firePixel).not.toHaveBeenCalled();
  } finally { stop?.(); }
});

it("keeps a no-email check on its own revision and clears the pinned format on a mixed ad arrival", () => {
  const go = (extra: string) => history.replaceState({}, "", landing(packingAd, "ig", extra));
  go("&fs_rev=v2&fs_asset=video_4x5_v2");
  expect(check()).toEqual({});
  saveChoices({ ...declined, analytics: true });
  const pinned = check();
  expect(pinned.tags).toMatchObject({ ad: packingAd, revision: "v2", asset: "video_4x5_v2" });
  go("&fs_rev=v2");
  const mixed = check();
  expect(mixed.session).not.toBe(pinned.session);
  expect(mixed.tags.revision).toBe("v2");
  expect(mixed.tags.asset).toBeUndefined();
  go("&fs_rev=v3");
  const revised = check();
  expect(revised.session).not.toBe(mixed.session);
  history.replaceState({}, "", "/post");
  expect(check().session).toBe(revised.session);
  expect(check().tags.revision).toBe("v3");
  go("");
  expect(check().tags.revision).toBeUndefined();
});

it("drops an unfamiliar placement without losing the ad or carrying a previous placement forward", () => {
  saveChoices({ ...declined, analytics: true });
  const base = landing(packingAd, "ig", "&fs_rev=v2&fs_asset=video_9x16_v2&utm_placement=");
  history.replaceState({}, "", base + "Instagram_Stories");
  const seen = check();
  expect(seen.tags.placement).toBe("instagram_stories");
  history.replaceState({}, "", base + "new_inventory");
  const next = check();
  expect(next.tags).toMatchObject({ ad: packingAd, revision: "v2", asset: "video_9x16_v2" });
  expect(next.tags.placement).toBeUndefined();
  expect(next.session).not.toBe(seen.session);
  expect(JSON.stringify(next)).not.toContain("new_inventory");
});
