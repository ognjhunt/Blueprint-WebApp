// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentChoices, declined, saveChoices, CHOICES_KEY } from "./measurementConsent";
import { installVisitMetrics, measure, measurementHeaders, measurementPage, measureResponse } from "./visitMetrics";
import { PAGE_PATHS } from "./measurementContract";

const { config, firePixel, clearPixel, getCsrfToken } = vi.hoisted(() => ({
  config: { metaClickMatching: false, analytics: true, replay: true, pixelId: "123456789" },
  firePixel: vi.fn(), clearPixel: vi.fn(), getCsrfToken: vi.fn(async () => "csrf"),
}));
vi.mock("./client-env", () => ({ measurementConfig: () => config }));
vi.mock("./metaPixel", () => ({ firePixel, clearPixel }));
vi.mock("./campaignTags", async importOriginal => ({
  ...await importOriginal<typeof import("./campaignTags")>(), getCampaignTags: () => ({ campaign: "launch", source: "bad@email.example", referrerHost: "private" }) }));
vi.mock("./csrf", () => ({ getCsrfToken }));
const post = vi.fn(async (_url: string, _options: RequestInit) => ({ status: 200 }));
let stop: ReturnType<typeof installVisitMetrics>;
const events = () => post.mock.calls.map(([, options]) => JSON.parse(String(options.body)));
const visit = () => JSON.parse(measurementHeaders()["X-Fullshift-Visit"]);
const navigate = (to: string) => { history.pushState({}, "", to); window.dispatchEvent(new Event("popstate")); };

beforeEach(() => {
  config.metaClickMatching = false;
  config.analytics = config.replay = true;
  localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers();
  vi.clearAllMocks(); vi.stubGlobal("fetch", post); navigate("/");
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});
afterEach(() => {
  stop?.(); stop = undefined;
  delete (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;
  vi.unstubAllGlobals(); vi.useRealTimers(); document.body.replaceChildren();
});

describe("optional public visit measurement", () => {
  it("allows just the paid shelf hint and never measures the hint itself", () => {
    const link = "/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=6789123456&fs_example=pick";
    navigate(link);
    expect(measurementPage()).toBe("home");
    expect(measurementHeaders()).toEqual({});
    saveChoices({ ...declined, analytics: true });
    expect(visit().page).toBe("home");
    expect(JSON.stringify(visit())).not.toMatch(/fs_example|pick/);
    for (const path of ["/?fs_example=pick", "/post" + link.slice(1), link + "&fs_example=pick",
      link + "&private=token", link + "#private", link + "x", link.replace("paid_social", "organic")]) {
      navigate(path);
      expect(measurementPage()).toBeUndefined();
    }
  });

  it("preserves prior analytics choices without granting a new advertising permission", () => {
    localStorage.setItem(CHOICES_KEY, JSON.stringify({
      analytics: true, marketing: true, replay: false, until: Date.now() + 60000,
    }));
    stop = installVisitMetrics();
    expect(visit()).toMatchObject({ analytics: true, marketing: false });
    expect(firePixel).not.toHaveBeenCalled();
    saveChoices({ ...declined, marketing: true });
    expect(firePixel).toHaveBeenCalledTimes(1);
    saveChoices(declined);
    expect(clearPixel).toHaveBeenCalled();
    expect(measurementHeaders()).toEqual({});
  });

  it("starts off, respects privacy signals and disallows sensitive routes or query strings", async () => {
    stop = installVisitMetrics();
    expect(measurementHeaders()).toEqual({});
    expect(localStorage.length).toBe(0);
    saveChoices({ analytics: true, marketing: true, replay: true });
    for (const path of ["/admin/numbers", "/your-jobs/token", "/?token=private", "/#private", "/?utm_source=name%40example.com"]) {
      navigate(path); expect(measurementPage()).toBeUndefined(); expect(measurementHeaders()).toEqual({});
    }
    Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: true });
    navigate("/"); measure("job_typing");
    expect(measurementHeaders()).toEqual({});
    expect(clearPixel).toHaveBeenCalled(); await Promise.resolve();
    expect(events()).toEqual([]);
  });

  it("uses stable consented identifiers, expires idle sessions, and discards unapproved campaign data", () => {
    saveChoices({ ...declined, analytics: true });
    const first = visit();
    navigate("/jobs");
    expect(visit()).toMatchObject({ page: "jobs", visitor: first.visitor, session: first.session, returning: false, tags: { campaign: "launch" } });
    expect(first.tags).toEqual({ campaign: "launch" });
    vi.advanceTimersByTime(31 * 60000);
    expect(visit()).toMatchObject({ visitor: first.visitor, returning: true });
    expect(visit().session).not.toEqual(first.session);
  });

  it("sends coarse enabled interactions only, caps idle time, and suspends hidden time", async () => {
    saveChoices({ ...declined, analytics: true });
    stop = installVisitMetrics();
    document.body.innerHTML = '<button data-measure-target="example">sensitive text</button><input value="private">';
    function click(selector: string) {
      document.querySelector(selector)!.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, clientX: 100, clientY: 100 }));
    }
    click("button"); click("input");
    vi.advanceTimersByTime(90000); await Promise.resolve();
    expect(events().filter(e => e.name === "click")).toHaveLength(1);
    expect(events().find(e => e.name === "click")).not.toHaveProperty("x");
    expect(JSON.stringify(events())).not.toMatch(/sensitive text|private/);
    expect(events().reduce((sum, e) => sum + (e.activeMs || 0), 0)).toBe(30000);
    saveChoices({ analytics: true, marketing: false, replay: true });
    click("button"); await Promise.resolve();
    expect(events().at(-1)).toMatchObject({ name: "click", target: "example", x: 1, y: 2 });
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange")); vi.advanceTimersByTime(60000); await Promise.resolve();
    expect(events().reduce((sum, e) => sum + (e.activeMs || 0), 0)).toBe(30000);
    expect(post.mock.calls[0][1]).toMatchObject({ keepalive: true, referrerPolicy: "no-referrer", headers: { "X-CSRF-Token": "csrf" } });
    expect(firePixel).not.toHaveBeenCalled();
  });

  it("supports marketing alone and immediately revokes consent across tabs", async () => {
    stop = installVisitMetrics();
    saveChoices({ ...declined, marketing: true });
    expect(visit()).toEqual({ ...declined, marketing: true, page: "home" });
    expect(firePixel).toHaveBeenCalledTimes(1);
    const headers = new Headers({ "X-Fullshift-Conversion": JSON.stringify({ name: "job_posted", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) });
    measureResponse({ headers }); expect(firePixel).toHaveBeenCalledTimes(2);
    localStorage.removeItem(CHOICES_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: CHOICES_KEY }));
    measureResponse({ headers }); expect(firePixel).toHaveBeenCalledTimes(2);
    expect(clearPixel).toHaveBeenCalled(); await Promise.resolve();
    expect(events()).toEqual([]);
  });

  it("requires separate replay opt-in, expires stale consent, and rechecks consent before sending", async () => {
    config.replay = false; saveChoices({ analytics: true, marketing: false, replay: true });
    expect(currentChoices().replay).toBe(false);
    stop = installVisitMetrics(); measure("check_clicked"); saveChoices(declined); await Promise.resolve();
    expect(post).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 181 * 86400000);
    expect(currentChoices()).toEqual({ ...declined, decided: false });
    expect(sessionStorage.length).toBe(0);
  });
});

it("permits only defined directory choices on the directory without sending those values", () => {
  saveChoices({ ...declined, analytics: true });
  navigate("/companies?kind=packing_kitting&robot=arm&state=CA");
  expect(measurementPage()).toBe("companies");
  expect(JSON.stringify(visit())).not.toMatch(/packing_kitting|arm|CA/);
  for (const path of ["/?kind=packing_kitting", "/companies?kind=private", "/companies?robot=secret",
    "/companies?state=ZZ", "/companies?state=CA&state=TX", "/companies?state=CA&email=x"]) {
    navigate(path);
    expect(measurementHeaders()).toEqual({});
  }
});

it("only offers per-check attribution after the current analytics notice, independently of advertising", () => {
  const check = () => JSON.parse(measurementHeaders("check")["X-Fullshift-Visit"] || "{}");
  saveChoices({ ...declined, marketing: true });
  expect(check().checkAdNotice).toBeUndefined();
  saveChoices({ ...declined, analytics: true });
  expect(check().checkAdNotice).toBe("private-check-ad-v1");
  expect(visit().checkAdNotice).toBeUndefined();
  const prior = JSON.parse(localStorage.getItem(CHOICES_KEY)!);
  delete prior.checkAdNotice;
  localStorage.setItem(CHOICES_KEY, JSON.stringify(prior));
  expect(check().analytics).toBe(true);
  expect(check().checkAdNotice).toBeUndefined();
  saveChoices(declined);
  expect(measurementHeaders("check")).toEqual({});
});

it("keeps an actual consented landing click in memory for conversion requests only", async () => {
  config.metaClickMatching = true;
  const id = "CaseSensitive_1234567890";
  navigate("/?fbclid=" + id);
  const at = Date.now();
  const href = location.href;
  vi.stubGlobal("performance", { timeOrigin: at, getEntriesByType: () => [{ type: "navigate", name: href }] });
  stop = installVisitMetrics();
  expect(measurementHeaders("conversion")).toEqual({});
  saveChoices({ ...declined, analytics: true, marketing: true });
  navigate("/post");
  const headers = measurementHeaders("conversion");
  expect(headers["x-fullshift-meta-click"]).toContain("fb.1." + at + "." + id);
  expect(headers["X-Fullshift-Visit"]).not.toContain(id);
  expect(measurementHeaders()["x-fullshift-meta-click"]).toBeUndefined();
  await Promise.resolve();
  for (const outside of [events(), firePixel.mock.calls, { ...sessionStorage }, { ...localStorage }])
    expect(JSON.stringify(outside)).not.toContain(id);
  saveChoices(declined);
  navigate("/?fbclid=" + id);
  saveChoices({ ...declined, marketing: true });
  expect(measurementHeaders("conversion")["x-fullshift-meta-click"]).toBeUndefined();
});

it.each(["reload", "expired", "staff", "duplicate", "gpc", "dnt", "disabled"])("omits click matching for %s", scenario => {
  config.metaClickMatching = scenario !== "disabled";
  navigate("/?fbclid=CaseSensitive_1234567890" + (scenario === "duplicate" ? "&fbclid=CaseSensitive_1234567891" : ""));
  vi.stubGlobal("performance", { timeOrigin: Date.now() - (scenario === "expired" ? 1800000 : 0),
    getEntriesByType: () => [{ type: scenario === "reload" ? "reload" : "navigate", name: location.href }] });
  if (scenario === "staff") document.cookie = "fs_staff_qa=fixture";
  if (scenario === "gpc") Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: true });
  if (scenario === "dnt") Object.defineProperty(navigator, "doNotTrack", { configurable: true, value: "1" });
  try {
    saveChoices({ ...declined, marketing: true });
    stop = installVisitMetrics();
    expect(measurementHeaders("conversion")["x-fullshift-meta-click"]).toBeUndefined();
  } finally {
    document.cookie = "fs_staff_qa=; Max-Age=0";
    delete (navigator as { doNotTrack?: string }).doNotTrack;
  }
});

describe("visits that are not a visitor's", () => {
  afterEach(() => {
    document.cookie = "fs_staff_browser=; max-age=0; path=/";
    delete (navigator as { webdriver?: boolean }).webdriver;
    delete (document as { prerendering?: boolean }).prerendering;
  });
  const conversion = new Headers({ "X-Fullshift-Conversion": JSON.stringify({ name: "job_posted", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) });

  it("isolates a browser where staff signed in and keeps the Meta Pixel off", async () => {
    document.cookie = "fs_staff_browser=marker; path=/";
    saveChoices({ analytics: true, marketing: true, replay: false });
    stop = installVisitMetrics();
    measureResponse({ headers: conversion });
    await Promise.resolve();
    expect(visit()).toMatchObject({ analytics: true, marketing: false, returning: false });
    expect(localStorage.getItem("fullshift.measurement.visitor.v1")).toBeNull();
    expect(events()).toMatchObject([{ name: "page_view", marketing: false }]);
    expect(firePixel).not.toHaveBeenCalled();
  });

  it("says when a script drives the browser and never fires the Meta Pixel for it", async () => {
    Object.defineProperty(navigator, "webdriver", { configurable: true, value: true });
    saveChoices({ analytics: true, marketing: true, replay: false });
    stop = installVisitMetrics();
    measureResponse({ headers: conversion });
    await Promise.resolve();
    expect(visit()).toMatchObject({ automated: true, marketing: false });
    expect(events()).toMatchObject([{ name: "page_view", automated: true }]);
    expect(firePixel).not.toHaveBeenCalled();
    saveChoices({ ...declined, marketing: true });
    expect(measurementHeaders()).toEqual({});
  });

  it("does not count a page the browser is only preparing", async () => {
    Object.defineProperty(document, "prerendering", { configurable: true, value: true });
    saveChoices({ ...declined, analytics: true });
    stop = installVisitMetrics();
    measure("signup_shown");
    vi.advanceTimersByTime(30000);
    await Promise.resolve();
    expect(events()).toEqual([]);
    expect(measurementHeaders()).toEqual({});
    Object.defineProperty(document, "prerendering", { configurable: true, value: false });
    document.dispatchEvent(new Event("prerenderingchange"));
    await Promise.resolve();
    expect(events()).toMatchObject([{ name: "page_view" }]);
  });
});

it("measures the job page reached by the site's own tagged links, and only by those exact ones", () => {
  saveChoices({ ...declined, analytics: true });
  for (const source of ["beta", "sign-in", "public-route-redirect", "signup-route"]) {
    navigate("/post?source=" + source + "&utm_source=fb");
    expect(measurementPage()).toBe("post");
    expect(JSON.stringify(visit())).not.toContain(source);
  }
  for (const path of ["/post?source=other", "/post?source=beta&source=beta", "/post?source=beta&token=1", "/jobs?source=beta"]) {
    navigate(path); expect(measurementPage()).toBeUndefined();
  }
});

it("has no link of its own that stops measurement of the page it opens", () => {
  saveChoices({ ...declined, analytics: true });
  const files = readdirSync("client/src", { recursive: true, encoding: "utf8" })
    .filter(name => /\.tsx?$/.test(name) && !/\.test\./.test(name));
  const measured = new Set<string>(Object.values(PAGE_PATHS));
  const tagged = files.flatMap(name => [...readFileSync("client/src/" + name, "utf8")
    .matchAll(/["'`](\/[a-z/-]*\?[^"'`\s$]*|\$\{[A-Z_]+PATH\}\?[^"'`\s$]*)/g)].map(match => match[1]))
    .map(link => link.replace("${POST_PATH}", PAGE_PATHS.post));
  // The scan finds the site's tagged links at all.
  expect(tagged).toContain("/contact/robot-team?persona=robot-team&source=public-route-redirect");
  for (const link of tagged.filter(link => measured.has(link.split("?")[0]) && !link.includes("<"))) {
    navigate(link);
    expect(measurementPage(), link).toBeDefined();
  }
});

it("keeps measuring at the site's own named sections and at no other fragment", () => {
  saveChoices({ ...declined, analytics: true });
  stop = installVisitMetrics();
  for (const [link, page] of [["/#main-content", "home"], ["/#how-it-works", "home"], ["/post#main-content", "post"],
    ["/questions#who-we-are", "questions"], ["/beta#checking", "beta"], ["/jobs#partner-application", "jobs"],
    ["/jobs?claim=ultra#partner-application", "jobs"], ["/jobs#sample-job", "jobs"], ["/companies#cd-not-joined-title", "companies"]]) {
    navigate(link);
    expect(measurementPage(), link).toBe(page);
    expect(JSON.stringify(visit())).not.toContain(link.split("#")[1]);
  }
  for (const link of ["/#private", "/#who-we-are", "/post#stop-updates", "/post#main-content=x", "/questions#who-we-are&token=1",
    "/post#edit-updates=" + "a".repeat(40), "/#main%2Dcontent"]) {
    navigate(link);
    expect(measurementPage(), link).toBeUndefined();
  }
});

it("counts one view when a visitor moves between sections of a page", async () => {
  saveChoices({ ...declined, analytics: true });
  navigate("/questions");
  stop = installVisitMetrics();
  navigate("/questions#who-we-are");
  navigate("/questions#checking");
  await Promise.resolve();
  expect(events().filter(event => event.name === "page_view")).toHaveLength(1);
});
