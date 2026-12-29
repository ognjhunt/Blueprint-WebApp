/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blankCheckVisit, KEPT_CHECK_MS } from "@/lib/blankCheck";
import { homeJobCheck } from "@/lib/jobLink";
import { newSiteCaptureRecovery, SITE_CAPTURE_DRAFT_TTL_MS, siteCaptureDraftKey, type SiteCaptureDraft } from "@/lib/siteCaptureDraft";

const env = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/client-env", async original => ({ ...await original<object>(), get POSTING_OPEN() { return env.open; } }));

const visit = (address: string, state: unknown = null) => window.history.replaceState(state, "", address);
/** A copy the form keeps, as it writes it. */
function keep(draft: Partial<SiteCaptureDraft>, extra: object = {}, uid: string | null = null) {
  const fresh = newSiteCaptureRecovery();
  localStorage.setItem(siteCaptureDraftKey(uid, "default"), JSON.stringify({ ...fresh, draft: { ...fresh.draft, ...draft }, ...extra }));
}
const page = window as Window & { __fullshiftReview?: string };

beforeEach(() => { env.open = false; localStorage.clear(); document.body.innerHTML = ""; });
afterEach(() => {
  delete page.__jobEmailLink; delete page.__fullshiftReview; delete page.__fullshiftEdit; delete page.__fullshiftPrivateEdit;
  visit("/");
});

it.each(["/post", "/post/", "/contact/site-operator", "/post?ref=mail-1&utm_source=newsletter&source=workspace"])("sends a blank visit to %s home", address => {
  visit(address);
  expect(blankCheckVisit()).toBe(true);
  // The form writes an empty copy as soon as it opens: still nothing to show.
  keep({});
  expect(blankCheckVisit()).toBe(true);
});

it("leaves every other page alone, and the posting form while posting is open", () => {
  for (const address of ["/", "/questions", "/post-a-job", "/jobs"]) { visit(address); expect(blankCheckVisit(), address).toBe(false); }
  visit("/post");
  env.open = true;
  expect(blankCheckVisit()).toBe(false);
});

it("keeps a press on the home page's box and a link that carries a job", () => {
  visit("/post", homeJobCheck("Fold towels."));
  expect(blankCheckVisit()).toBe(false);
  visit("/post", { bpSuggestion: "job=Fold+towels" });
  expect(blankCheckVisit()).toBe(false);
  for (const query of ["job=Fold+towels", "example=fold", "authoring=x"]) { visit("/post?" + query); expect(blankCheckVisit(), query).toBe(false); }
});

it("keeps every link we email", () => {
  for (const hash of ["#stop-updates", "#edit-updates=x", "#review-match=x"]) { visit("/post" + hash); expect(blankCheckVisit(), hash).toBe(false); }
  // index.html's script takes these out of the address before the app starts.
  visit("/post");
  page.__jobEmailLink = { token: "a".repeat(48), until: Date.now() + 1000 };
  expect(blankCheckVisit()).toBe(false);
  delete page.__jobEmailLink;
  page.__fullshiftReview = "ab".repeat(32);
  expect(blankCheckVisit()).toBe(false);
  delete page.__fullshiftReview;
  // A malformed edit link leaves an empty string, and its page says so.
  page.__fullshiftEdit = "";
  expect(blankCheckVisit()).toBe(false);
});

it("keeps the check or job this browser holds, whichever account it was kept for, until it expires", () => {
  visit("/post");
  for (const uid of [null, "account-1"]) {
    keep({ task: "Pack 400 orders a day" }, {}, uid);
    expect(blankCheckVisit(), String(uid)).toBe(false);
    localStorage.clear();
  }
  keep({ details: { weight: "20 lb" } as unknown as SiteCaptureDraft["details"] });
  expect(blankCheckVisit()).toBe(false);
  keep({}, { pending: { body: "{}", endpoint: "/api/inbound-request", acknowledged: true } });
  expect(blankCheckVisit()).toBe(false);
  expect(KEPT_CHECK_MS).toBe(SITE_CAPTURE_DRAFT_TTL_MS);
  keep({ task: "Pack 400 orders a day" }, { savedAt: Date.now() - KEPT_CHECK_MS });
  expect(blankCheckVisit()).toBe(true);
  localStorage.setItem(siteCaptureDraftKey(null, "default"), "not json");
  expect(blankCheckVisit()).toBe(true);
});

it("never takes away words typed before the app started", () => {
  visit("/post");
  document.body.innerHTML = '<textarea id="start-task">Pack</textarea>';
  expect(blankCheckVisit()).toBe(false);
});

describe("index.html's first script, before anything is drawn", () => {
  const script = readFileSync("client/index.html", "utf8").match(/<script>(.*?)<\/script>/s)![1];
  /** Runs it on a page built at `address`; the address it opens instead, or null. */
  function opens(address: string, { state = null as unknown, referrer = "", kept = {}, checkOnly = true } = {}) {
    const url = new URL(address, "https://tryblueprint.io"), replace = vi.fn(), attributes = new Set(checkOnly ? ["data-check-only"] : []);
    const history = { state, replaceState: (next: unknown, _title: string, to: string) => {
      history.state = next;
      const now = new URL(to, url); url.search = now.search; url.hash = now.hash;
    } };
    const location = { get pathname() { return url.pathname; }, get search() { return url.search; }, get hash() { return url.hash; }, origin: url.origin, replace };
    const root = { hasAttribute: (name: string) => attributes.has(name), setAttribute: (name: string) => { attributes.add(name); } };
    new Function("location", "history", "document", "window", "localStorage", script)(location, history, { referrer, documentElement: root }, {}, kept);
    expect(attributes.has("data-leaving")).toBe(replace.mock.calls.length > 0);
    return replace.mock.calls[0]?.[0] ?? null;
  }

  it("sends a first visit with nothing to show home, with the address's tags", () => {
    expect(opens("/post?ref=mail-1")).toBe("/?ref=mail-1");
    expect(opens("/contact/site-operator")).toBe("/");
    expect(opens("/post", { referrer: "https://tryblueprint.io/questions" })).toBe("/");
  });

  it("leaves everything else to the app or as it is", () => {
    for (const address of ["/", "/post?job=Fold", "/post?example=fold", "/post?authoring=x", "/post#stop-updates", "/post#edit-updates=x",
      "/post#review-match=" + "a".repeat(64), "/post#job-email=" + "a".repeat(48), "/post#job-email=" + "a".repeat(48) + "&job=Fold"]) expect(opens(address), address).toBeNull();
    for (const state of [homeJobCheck("Fold towels."), { bpSuggestion: "job=Fold" }, { bpCheck: "x" }]) expect(opens("/post", { state })).toBeNull();
    expect(opens("/post", { kept: { [siteCaptureDraftKey(null, "default")]: "{}" } })).toBeNull();
    // Where the visit came from is read in the app, which another page load would lose.
    expect(opens("/post", { referrer: "https://www.google.com/" })).toBeNull();
    // Built with posting open, the page is the posting form.
    expect(opens("/post", { checkOnly: false })).toBeNull();
  });
});
