// @vitest-environment node
import { describe, expect, it } from "vitest";

import { criticalCss, deferStylesheets, staticSelector } from "./criticalCss";

const page = `<!doctype html><html data-surface="paper"><head></head><body class="font-sans">
<div id="root"><main class="bare-page"><h1 class="title">Start</h1><a class="cta" href="/x">Go</a>
<ul class="list"><li>One</li></ul><input class="field" placeholder="Where"></main></div></body></html>`;

describe("staticSelector", () => {
  it("drops what the visitor does and pseudo-elements, keeping what the markup decides", () => {
    expect(staticSelector(".cta:hover")).toBe(".cta");
    expect(staticSelector(".cta:focus-visible>.icon")).toBe(".cta>.icon");
    expect(staticSelector(".field::placeholder")).toBe(".field");
    expect(staticSelector(".list>li:first-child")).toBe(".list>li:first-child");
    expect(staticSelector("::selection")).toBe("*");
    expect(staticSelector(".menu>:hover")).toBe(".menu>*");
  });
});

describe("criticalCss", () => {
  it("keeps only the rules the page's markup can use, in their order", () => {
    const css = [
      "*,:before,:after{box-sizing:border-box}",
      "html[data-surface=paper]{background:#f6f5ef}",
      ".title{font-size:26px}",
      ".cta:hover{color:red}",
      ".field::placeholder{color:gray}",
      ".admin-console{display:grid}",
      ".list>li+li{margin-top:8px}",
      "@media (min-width:768px){.title{font-size:44px}.admin-console{gap:4px}}",
      "@media print{.admin-console{display:none}}",
    ].join("");

    const out = criticalCss(css, page);

    expect(out).toContain("*,:before,:after{box-sizing:border-box}");
    expect(out).toContain("html[data-surface=paper]");
    expect(out).toContain(".cta:hover{color:red}");
    expect(out).toContain(".field::placeholder");
    expect(out).toContain("@media (min-width:768px){.title{font-size:44px}}");
    expect(out).not.toContain("admin-console");
    expect(out).not.toContain("@media print");
    expect(out).not.toContain(".list>li+li");
    expect(out.indexOf(".title{font-size:26px}")).toBeLessThan(out.indexOf("@media (min-width:768px)"));
  });

  it("keeps the :root custom properties every page's look reads (the --site-* tokens)", () => {
    const out = criticalCss(":root{--site-ink:#14201a;--site-font:\"Schibsted Grotesk\",sans-serif}.title{color:var(--site-ink)}", page);
    expect(out).toContain(":root{--site-ink:#14201a;");
    expect(out).toContain(".title{color:var(--site-ink)}");
  });

  it("keeps a group's selectors that match and drops the rest", () => {
    expect(criticalCss(".title,.admin-console{color:red}", page)).toBe(".title{color:red}");
  });

  it("keeps a selector the DOM cannot evaluate rather than guess", () => {
    expect(criticalCss(".title:not(:hover){color:red}", page)).toContain(".title:not(:hover)");
  });

  it("keeps font faces and only the keyframes a kept rule names", () => {
    const css = [
      "@font-face{font-family:Barlow;src:url(/a.woff2)}",
      "@keyframes spin{to{transform:rotate(1turn)}}",
      "@keyframes pulse{50%{opacity:.5}}",
      ".title{animation:spin 1s linear infinite}",
      ".admin-console{animation-name:pulse}",
    ].join("");

    const out = criticalCss(css, page);

    expect(out).toContain("@font-face");
    expect(out).toContain("@keyframes spin");
    expect(out).not.toContain("@keyframes pulse");
  });
});

describe("deferStylesheets", () => {
  const html = '<head>\n    <link rel="stylesheet" crossorigin href="/assets/index-abc.css">\n</head>';

  it("inlines the critical rules and loads the whole stylesheet without blocking the first paint", () => {
    const out = deferStylesheets(html, ["/assets/index-abc.css"], ".title{color:red}");

    expect(out).toContain("<style data-critical-css>.title{color:red}</style>");
    expect(out).toContain('<link rel="preload" as="style" crossorigin href="/assets/index-abc.css">');
    // The handler the CSP's hash covers.
    expect(out).toContain(`<link rel="stylesheet" crossorigin href="/assets/index-abc.css" media="print" onload="this.media='all'">`);
    expect(out).toContain('<noscript><link rel="stylesheet" crossorigin href="/assets/index-abc.css"></noscript>');
    expect(out).not.toContain('<link rel="stylesheet" crossorigin href="/assets/index-abc.css">\n</head>');
  });

  // A page's own stylesheets (`jobListStyles.ts`): after the site's, as the client adds them, none blocking.
  it("loads a page's own stylesheets after the site's, the same way", () => {
    const hrefs = ["/assets/index-abc.css", "/assets/styles-job-lists-1.css", "/assets/styles-job-2.css"];
    const out = deferStylesheets(html, hrefs, ".title{color:red}");

    const applied = [...out.matchAll(/<link rel="stylesheet" crossorigin href="([^"]+)" media="print" onload="this\.media='all'">/g)];
    expect(applied.map((match) => match[1])).toEqual(hrefs);
    for (const href of hrefs) {
      expect(out).toContain(`<link rel="preload" as="style" crossorigin href="${href}">`);
      expect(out).toContain(`<noscript><link rel="stylesheet" crossorigin href="${href}"></noscript>`);
    }
    // The inline rules come first; every plain link is for browsers without JavaScript.
    expect(out.indexOf("<style data-critical-css>")).toBeLessThan(out.indexOf("<link"));
    const plain = out.match(/(?:<noscript>)?<link rel="stylesheet" crossorigin href="[^"]+">/g) ?? [];
    expect(plain).toHaveLength(hrefs.length);
    expect(plain.every((tag) => tag.startsWith("<noscript>"))).toBe(true);
  });

  // The next page's stylesheets (`next` in scripts/prerender.tsx): fetched into the cache with the same `crossorigin` as
  // that page's links, never applied here, and not asked for again when this page links them already.
  it("prefetches the next page's stylesheets that this page does not link, without applying them", () => {
    const next = ["/assets/index-abc.css", "/assets/styles-job-lists-1.css", "/assets/styles-job-2.css"];
    const out = deferStylesheets(html, ["/assets/index-abc.css"], ".title{color:red}", next);

    const prefetched = [...out.matchAll(/<link rel="prefetch" as="style" crossorigin href="([^"]+)">/g)].map((match) => match[1]);
    expect(prefetched).toEqual(["/assets/styles-job-lists-1.css", "/assets/styles-job-2.css"]);
    for (const href of prefetched) {
      expect(out).not.toMatch(new RegExp(`<link rel="(?:stylesheet|preload)"[^>]*href="${href}"`));
    }
    expect(out.match(/<link [^>]*href="\/assets\/index-abc\.css"[^>]*>/g)).toEqual([
      '<link rel="preload" as="style" crossorigin href="/assets/index-abc.css">',
      `<link rel="stylesheet" crossorigin href="/assets/index-abc.css" media="print" onload="this.media='all'">`,
      '<link rel="stylesheet" crossorigin href="/assets/index-abc.css">',
    ]);
    expect(deferStylesheets(html, ["/assets/index-abc.css"], "")).not.toContain('rel="prefetch"');
  });

  it("cannot close its own style element early", () => {
    expect(deferStylesheets(html, ["/assets/index-abc.css"], "a{content:'</style>'}")).toContain("<\\/style>");
  });

  it("keeps rules that look like replacement patterns as they are", () => {
    const rules = "a[href$='.pdf']{color:red}b::after{content:'$&'}";
    expect(deferStylesheets(html, ["/assets/index-abc.css"], rules)).toContain(`<style data-critical-css>${rules}</style>`);
  });

  it("refuses a page with no such stylesheet", () => {
    expect(() => deferStylesheets(html, ["/assets/other.css"], "")).toThrow(/No blocking stylesheet/);
    expect(() => deferStylesheets(html, [], "")).toThrow(/No blocking stylesheet/);
  });
});
