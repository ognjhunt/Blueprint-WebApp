import { afterEach, describe, expect, it } from "vitest";
import { carryArrivalTagsOnLinks,
  ARRIVAL_SOURCE_STORAGE_KEY,
  ARRIVAL_TAG_MAX_LENGTH,
  allowedArrivalSource,
  arrivalSourceFrom,
  arrivalSourceTabStorageOn,
  cleanArrivalSource,
  currentArrivalSource,
  rememberArrivalSource,
  withArrivalTags,
  OWN_HOSTS,
  ownHostsOf,
} from "@/lib/arrivalSource";
import { BRAND } from "@/data/brand";

/** Load a page at this address with this referrer, as the browser would. */
function land(pathAndQuery: string, referrer = "", on = true) {
  window.history.replaceState(null, "", pathAndQuery);
  Object.defineProperty(document, "referrer", { value: referrer, configurable: true });
  rememberArrivalSource(on);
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
    expect(arrivalSourceFrom("?job=abc", "https://fullshift.us/jobs", "tryblueprint.io")).toBeNull();
  });

  it("limits each value's length and characters, and drops what is left empty", () => {
    const long = "a".repeat(500);
    expect(cleanArrivalSource({ ref: long })!.ref).toHaveLength(ARRIVAL_TAG_MAX_LENGTH);
    expect(cleanArrivalSource({ ref: "<script>alert(1)</script>" })).toEqual({ ref: "script_alert_1_script" });
    expect(cleanArrivalSource({ ref: "!!!", utmSource: 42, utmMedium: { a: 1 }, utmCampaign: ["x"] })).toBeNull();
    expect(cleanArrivalSource({ referrerHost: "https://evil.example/path" })).toBeNull();
    expect(cleanArrivalSource({ referrerHost: "Mail.Google.COM" })).toEqual({ referrerHost: "mail.google.com" });
    expect(cleanArrivalSource({ referrerHost: "tryblueprint.io" })).toBeNull();
    // Every host the site answers on is the site's own.
    for (const host of ["tryblueprint.io", "www.tryblueprint.io", ...BRAND.hosts]) {
      expect(OWN_HOSTS.has(host), host).toBe(true);
      expect(cleanArrivalSource({ referrerHost: host }), host).toBeNull();
    }
    // A second address, once listed, is the site's own too: arriving from the old address at the new one is no referral.
    const listed = ownHostsOf([...BRAND.hosts, "next-address.example", "www.next-address.example"]);
    for (const host of ["next-address.example", "www.next-address.example", "tryblueprint.io"]) {
      expect(cleanArrivalSource({ referrerHost: host }, listed), host).toBeNull();
    }
    expect(arrivalSourceFrom("", "https://tryblueprint.io/jobs", "fullshift.us")).toBeNull();
    expect(arrivalSourceFrom("", "https://fullshift.us/jobs", "next-address.example", listed)).toBeNull();
    expect(arrivalSourceFrom("", "https://next-address.example/jobs", "tryblueprint.io", listed)).toBeNull();
    // Unlisted, it is another website.
    expect(cleanArrivalSource({ referrerHost: "next-address.example" })).toEqual({ referrerHost: "next-address.example" });
    expect(arrivalSourceFrom("", "https://next-address.example/jobs", "tryblueprint.io")).toEqual({ referrerHost: "next-address.example" });
    expect(cleanArrivalSource({ ref: "ok", name: "Someone", email: "a@b.example" })).toEqual({ ref: "ok" });
    for (const value of [null, undefined, "ref=x", 7, ["ref"]]) expect(cleanArrivalSource(value)).toBeNull();
  });

  // Off by default: the Privacy Policy's list of browser storage and of what is collected names neither the tab storage
  // nor the referring site. Only the owner changes those words.
  it("is off by default: nothing written to the browser, no referrer, the address's tags only (held in memory)", () => {
    expect(arrivalSourceTabStorageOn()).toBe(false);
    land("/?ref=meetup&utm_campaign=dec", "https://news.example/item?id=9", false);
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.getItem(ARRIVAL_SOURCE_STORAGE_KEY)).toBeNull();
    expect(currentArrivalSource(false)).toEqual({ ref: "meetup", utmCampaign: "dec" });
    // A move inside the app drops the query; the page keeps the tags in memory.
    window.history.pushState(null, "", "/contact/site-operator");
    expect(currentArrivalSource(false)).toEqual({ ref: "meetup", utmCampaign: "dec" });
    expect(sessionStorage.length).toBe(0);
    expect(allowedArrivalSource({ ref: "a", referrerHost: "news.example" }, false)).toEqual({ ref: "a" });
    expect(allowedArrivalSource({ referrerHost: "news.example" }, false)).toBeNull();
    expect(allowedArrivalSource({ ref: "a", referrerHost: "news.example" }, true)).toEqual({ ref: "a", referrerHost: "news.example" });
  });

  it("carries ref and utm tags on links to Fullshift's own pages, and nowhere else", () => {
    const origin = "https://fullshift.us", tags = { ref: "meetup", utmSource: "news", referrerHost: "news.example" };
    expect(withArrivalTags("/contact/site-operator", origin, tags)).toBe("https://fullshift.us/contact/site-operator?ref=meetup&utm_source=news");
    expect(withArrivalTags("/jobs#partner-application", origin, { ref: "x" })).toBe("https://fullshift.us/jobs?ref=x#partner-application");
    expect(withArrivalTags("https://other.example/page", origin, tags)).toBe("https://other.example/page");
    expect(withArrivalTags("/api/job-outcomes/t", origin, tags)).toBe("/api/job-outcomes/t");
    expect(withArrivalTags("/?ref=own", origin, tags)).toBe("/?ref=own");
    expect(withArrivalTags("/start", origin, null)).toBe("/start");
    expect(withArrivalTags("/start", origin, { referrerHost: "news.example" })).toBe("/start");
  });

  it("leaves an in-page anchor alone and reads any other link from the page it is on", () => {
    land("/companies?ref=meetup", "", false);
    carryArrivalTagsOnLinks();
    const press = (href: string) => {
      const anchor = document.body.appendChild(Object.assign(document.createElement("a"), { textContent: href }));
      anchor.setAttribute("href", href);
      anchor.addEventListener("click", event => event.preventDefault());
      anchor.click();
      const after = anchor.getAttribute("href")!;
      anchor.remove();
      return after;
    };
    expect(press("#main-content")).toBe("#main-content");
    expect(window.location.pathname).toBe("/companies");
    expect(new URL(press("?page=2"), window.location.href).pathname).toBe("/companies");
    expect(new URL(press("?page=2"), window.location.href).searchParams.get("ref")).toBe("meetup");
    expect(new URL(press("/start"), window.location.href).search).toBe("?ref=meetup");
    for (const other of ["mailto:hello@tryblueprint.io", "tel:+15550100", "https://other.example/x"]) expect(press(other)).toBe(other);
  });

  // The browser fetches a page ahead as the pointer reaches its link (`speculation-rules.json`): the address fetched
  // must be the one the press then opens, or the fetch is thrown away.
  it("tags a link as the pointer, the keyboard or a finger reaches it, not only at the press", () => {
    land("/companies?ref=meetup", "", false);
    carryArrivalTagsOnLinks();
    for (const type of ["pointerover", "focusin", "touchstart"]) {
      const anchor = document.body.appendChild(document.createElement("a"));
      anchor.setAttribute("href", "/questions");
      anchor.dispatchEvent(new Event(type, { bubbles: true }));
      // Still the site's own short address: the press's measured name is read from it (`visitMetrics.ts`, `clickTarget`).
      expect(anchor.getAttribute("href"), type).toBe("/questions?ref=meetup");
      anchor.remove();
    }
  });

  it("with the switch on, holds the tag in this tab from arriving to posting: through other pages, a reload and a sign-in", () => {
    land("/?ref=meetup&utm_campaign=dec", "https://news.example/item?id=9");
    expect(JSON.parse(sessionStorage.getItem(ARRIVAL_SOURCE_STORAGE_KEY)!)).toEqual({ ref: "meetup", utmCampaign: "dec", referrerHost: "news.example" });
    // A page reached from Fullshift's own, or a sign-in page's return, carries no tag and keeps it.
    land("/sign-in", "http://localhost:3000/");
    land("/app", "");
    expect(currentArrivalSource(true)).toEqual({ ref: "meetup", utmCampaign: "dec", referrerHost: "news.example" });
    // A new tagged arrival in the same tab is the one that counts.
    land("/?ref=newsletter");
    expect(currentArrivalSource(true)).toEqual({ ref: "newsletter" });
  });

  it("with the switch on, reads the current address when the tab holds nothing, and sets no cookie", () => {
    const cookies = document.cookie;
    window.history.replaceState(null, "", "/?utm_source=search");
    expect(currentArrivalSource(true)).toEqual({ utmSource: "search" });
    sessionStorage.setItem(ARRIVAL_SOURCE_STORAGE_KEY, "not json");
    expect(currentArrivalSource(true)).toEqual({ utmSource: "search" });
    land("/?ref=x");
    expect(document.cookie).toBe(cookies);
  });
});
