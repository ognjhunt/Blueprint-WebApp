// @vitest-environment node
/**
 * Reading a deployment company's own pages (`ownSitePages.ts`): the home page of the website on its record, then a few pages
 * of the same registrable domain that the home page links to, in link order. Never a page on another domain. Every fetch
 * is injected here: no real website is read.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { readOwnSitePages } = await import("../utils/ownSitePages");

type Page = { status?: number; finalUrl?: string; html: string };
function site(pages: Record<string, Page>) {
  const fetched: string[] = [];
  const options: unknown[] = [];
  const fetchText = vi.fn(async (url: string, opts?: unknown) => {
    fetched.push(url);
    options.push(opts);
    const page = pages[url];
    if (!page) throw new Error("not_found");
    return { requestedUrl: url, finalUrl: page.finalUrl ?? url, redirects: [], status: page.status ?? 200, contentType: "text/html",
      text: page.html, truncated: false };
  });
  return { fetched, options, fetchText: fetchText as never };
}

const HOME = `<html><body><h1>Acme Robotics</h1><p>We deploy humanoid robots.</p>
  <a href="/robots">Our robots</a>
  <a href="https://evil.example/robots">Partner robots</a>
  <a href="/about">About</a>
  <a href="https://shop.acme.example/products/apollo">Products</a>
  <a href="/solutions#top">Solutions</a>
  <a href="/technology">Technology</a>
  <a href="mailto:sales@acme.example">Write to us</a>
</body></html>`;
const OPTS = { maxPages: 3, pathPattern: /(robot|product|solution|platform|technology)/i, maxChars: 40_000 };

describe("readOwnSitePages", () => {
  it("reads the home page and at most maxPages - 1 matching same-domain links, in link order", async () => {
    const reader = site({
      "https://www.acme.example/": { finalUrl: "https://acme.example/", html: HOME },
      "https://acme.example/robots": { html: "<p>Apollo humanoid robots.</p>" },
      "https://shop.acme.example/products/apollo": { html: "<p>Apollo, by Apptronik.</p>" },
      "https://acme.example/solutions": { html: "<p>Palletizing solutions.</p>" },
    });
    const result = await readOwnSitePages("https://www.acme.example/about-us", OPTS, { fetchText: reader.fetchText });
    expect(result).toEqual({ ok: true, pages: [
      { url: "https://acme.example/", text: expect.stringContaining("We deploy humanoid robots.") },
      { url: "https://acme.example/robots", text: "Apollo humanoid robots." },
      { url: "https://shop.acme.example/products/apollo", text: "Apollo, by Apptronik." },
    ] });
    expect(reader.fetched).toEqual(["https://www.acme.example/", "https://acme.example/robots", "https://shop.acme.example/products/apollo"]);
    for (const options of reader.options) expect(options).toMatchObject({ maxBytes: 1024 * 1024, timeoutMs: 10_000, maxRedirects: 3 });
  });

  it("never fetches a link to another registrable domain, and skips a further page that ends on one", async () => {
    const reader = site({
      "https://acme.example/": { html: HOME },
      "https://acme.example/robots": { finalUrl: "https://elsewhere.example/robots", html: "<p>Someone else's robots.</p>" },
      "https://shop.acme.example/products/apollo": { html: "<p>Apollo, by Apptronik.</p>" },
      "https://acme.example/solutions": { html: "<p>Palletizing solutions.</p>" },
    });
    const result = await readOwnSitePages("acme.example", OPTS, { fetchText: reader.fetchText });
    expect(reader.fetched.some(url => url.includes("evil.example"))).toBe(false);
    expect(result.ok && result.pages.map(page => page.url)).toEqual(["https://acme.example/", "https://shop.acme.example/products/apollo"]);
    expect(JSON.stringify(result)).not.toContain("Someone else");
  });

  it("is not_own_site when the home page ends on another registrable domain", async () => {
    const reader = site({ "https://acme.example/": { finalUrl: "https://parked.example/", html: HOME } });
    expect(await readOwnSitePages("https://acme.example", OPTS, { fetchText: reader.fetchText })).toEqual({ ok: false, reason: "not_own_site" });
    expect(reader.fetched).toEqual(["https://acme.example/"]);
  });

  it("is fetch_failed when the home page cannot be read", async () => {
    const reader = site({ "https://acme.example/": { status: 500, html: "" } });
    expect(await readOwnSitePages("https://acme.example", OPTS, { fetchText: reader.fetchText })).toEqual({ ok: false, reason: "fetch_failed" });
    const none = site({});
    expect(await readOwnSitePages("https://acme.example", OPTS, { fetchText: none.fetchText })).toEqual({ ok: false, reason: "fetch_failed" });
  });

  it("cuts the pages together at maxChars", async () => {
    const reader = site({
      "https://acme.example/": { html: `<p>${"a".repeat(30)}</p><a href="/robots">Robots</a>` },
      "https://acme.example/robots": { html: `<p>${"b".repeat(30)}</p>` },
    });
    const result = await readOwnSitePages("https://acme.example", { ...OPTS, maxChars: 50 }, { fetchText: reader.fetchText });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pages.reduce((sum, page) => sum + page.text.length, 0)).toBe(50);
    expect(result.pages[1].text).toBe("b".repeat(50 - result.pages[0].text.length));
  });

  it("is no_website with no website, or one that is not a web address", async () => {
    const reader = site({});
    for (const website of [undefined, null, "", "   ", 42, { url: "https://acme.example" }, "http://", "not a website"]) {
      expect(await readOwnSitePages(website, OPTS, { fetchText: reader.fetchText }), String(website)).toEqual({ ok: false, reason: "no_website" });
    }
    expect(reader.fetched).toEqual([]);
  });
});
