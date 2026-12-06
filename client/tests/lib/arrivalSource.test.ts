import { afterEach, describe, expect, it } from "vitest";
import {
  ARRIVAL_SOURCE_STORAGE_KEY,
  ARRIVAL_TAG_MAX_LENGTH,
  arrivalSourceFrom,
  cleanArrivalSource,
  currentArrivalSource,
  rememberArrivalSource,
} from "@/lib/arrivalSource";

/** Load a page at this address with this referrer, as the browser would. */
function land(pathAndQuery: string, referrer = "") {
  window.history.replaceState(null, "", pathAndQuery);
  Object.defineProperty(document, "referrer", { value: referrer, configurable: true });
  rememberArrivalSource();
}

afterEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  Object.defineProperty(document, "referrer", { value: "", configurable: true });
});

describe("where a job or an application came from", () => {
  it("keeps ref, three utm tags and the referring host name only: no other query value, no path, nothing else", () => {
    expect(arrivalSourceFrom("?ref=robot-week&utm_source=LinkedIn&utm_medium=social&utm_campaign=Spring%20Push&utm_term=x"
      + "&utm_content=y&email=someone%40example.com&job=abc", "https://www.linkedin.com/feed/some/path?id=123", "tryblueprint.io"))
      .toEqual({ ref: "robot-week", utmSource: "linkedin", utmMedium: "social", utmCampaign: "spring_push", referrerHost: "www.linkedin.com" });
    expect(arrivalSourceFrom("", "", "tryblueprint.io")).toBeNull();
    expect(arrivalSourceFrom("?job=abc", "https://tryblueprint.io/jobs", "tryblueprint.io")).toBeNull();
  });

  it("limits each value's length and characters, and drops what is left empty", () => {
    const long = "a".repeat(500);
    expect(cleanArrivalSource({ ref: long })!.ref).toHaveLength(ARRIVAL_TAG_MAX_LENGTH);
    expect(cleanArrivalSource({ ref: "<script>alert(1)</script>" })).toEqual({ ref: "script_alert_1_script" });
    expect(cleanArrivalSource({ ref: "!!!", utmSource: 42, utmMedium: { a: 1 }, utmCampaign: ["x"] })).toBeNull();
    expect(cleanArrivalSource({ referrerHost: "https://evil.example/path" })).toBeNull();
    expect(cleanArrivalSource({ referrerHost: "Mail.Google.COM" })).toEqual({ referrerHost: "mail.google.com" });
    expect(cleanArrivalSource({ referrerHost: "tryblueprint.io" })).toBeNull();
    expect(cleanArrivalSource({ ref: "ok", name: "Someone", email: "a@b.example" })).toEqual({ ref: "ok" });
    for (const value of [null, undefined, "ref=x", 7, ["ref"]]) expect(cleanArrivalSource(value)).toBeNull();
  });

  it("holds the tag in this tab from arriving to posting: through other pages, a reload and a sign-in that comes back", () => {
    land("/?ref=meetup&utm_campaign=dec", "https://news.example/item?id=9");
    expect(JSON.parse(sessionStorage.getItem(ARRIVAL_SOURCE_STORAGE_KEY)!)).toEqual({ ref: "meetup", utmCampaign: "dec", referrerHost: "news.example" });
    // A page reached from Blueprint's own, or a sign-in page's return, carries no tag and keeps it.
    land("/sign-in", "http://localhost:3000/");
    land("/app", "");
    expect(currentArrivalSource()).toEqual({ ref: "meetup", utmCampaign: "dec", referrerHost: "news.example" });
    // A new tagged arrival in the same tab is the one that counts.
    land("/?ref=newsletter");
    expect(currentArrivalSource()).toEqual({ ref: "newsletter" });
  });

  it("reads the current address when the tab holds nothing, and sets no cookie", () => {
    const cookies = document.cookie;
    window.history.replaceState(null, "", "/?utm_source=search");
    expect(currentArrivalSource()).toEqual({ utmSource: "search" });
    sessionStorage.setItem(ARRIVAL_SOURCE_STORAGE_KEY, "not json");
    expect(currentArrivalSource()).toEqual({ utmSource: "search" });
    land("/?ref=x");
    expect(document.cookie).toBe(cookies);
  });
});
