// @vitest-environment jsdom
/**
 * The legal pages' index reaches the first paint (2026-12-13): the prerender hands LegalDocs the section titles it read off
 * its own markup, LegalDocs hydrates from the buttons in the document, and a client render fills the index in a layout effect.
 */
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LegalDocs, legalSectionTitles, setPrerenderedLegalSections, withLegalIndex } from "@/components/site/LegalDocs";
import { META_NOTICE } from "@/lib/measurementConsent";
import Privacy from "@/pages/Privacy";
import Terms from "@/pages/Terms";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TITLES = ["First & foremost", "Second <part>", "Third"];
const Article = () => <article>
  {TITLES.map(title => <section key={title}><h2>{title}</h2><p>text</p></section>)}
</article>;
const page = <LegalDocs><Article /></LegalDocs>;

const serverMarkup = (node = page) => {
  const consoleError = console.error;
  console.error = (...args: unknown[]) => { if (!String(args[0]).includes("useLayoutEffect does nothing on the server")) consoleError(...args); };
  // jsdom defines `document`; the server has none, and LegalDocs tells them apart by it.
  vi.stubGlobal("document", undefined);
  try { return renderToString(node); } finally { vi.unstubAllGlobals(); console.error = consoleError; }
};
const buttons = (root: ParentNode) => Array.from(root.querySelectorAll(".b-index-links > button")).map(button => button.textContent);

let container: HTMLElement;
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); });
afterEach(() => { setPrerenderedLegalSections(null); container.remove(); vi.restoreAllMocks(); });

describe("LegalDocs index at the first paint", () => {
  it("renders one index button per prerendered title, in order, on the server", () => {
    setPrerenderedLegalSections(TITLES);
    container.innerHTML = serverMarkup();
    expect(buttons(container)).toEqual(TITLES);
  });

  it("renders no index on the server when no titles are set", () => {
    container.innerHTML = serverMarkup();
    expect(buttons(container)).toEqual([]);
  });

  it("hydrates the prerendered markup without a mismatch and keeps the buttons", async () => {
    setPrerenderedLegalSections(TITLES);
    container.innerHTML = serverMarkup();
    setPrerenderedLegalSections(null);
    const before = container.querySelector(".b-index-links > button");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverable = vi.fn();
    await act(async () => { hydrateRoot(container, page, { onRecoverableError: recoverable }); });
    expect(recoverable).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(buttons(container)).toEqual(TITLES);
    expect(container.querySelector(".b-index-links > button")).toBe(before);
  });

  it("fills the index at once on a client render with no prerendered markup", async () => {
    await act(async () => { createRoot(container).render(page); });
    expect(buttons(container)).toEqual(TITLES);
  });
});

describe("legalSectionTitles", () => {
  it("presents the dated opt-in notice separately from the accepted policy and leaves its index intact", () => {
    const WithNotice = withLegalIndex(Privacy, true);
    const WithoutNotice = withLegalIndex(Privacy);
    const current = serverMarkup(<WithNotice />);
    const original = serverMarkup(<WithoutNotice />);
    expect(current).toContain(`data-notice="${META_NOTICE}"`);
    expect(current).toContain("Meta Pixel");
    expect(original).not.toContain(META_NOTICE);
    expect(legalSectionTitles(current)).toEqual(legalSectionTitles(original));
  });

  it("is null for a page without the docs body", () => {
    expect(legalSectionTitles("<main><h2>x</h2></main>")).toBeNull();
  });

  it("ignores h2s that are not a section's own and anything after the article", () => {
    const markup = '<div class="b-docs-body"><article><h2>Not a section</h2><section><h2>A<!-- --> <em>b</em></h2><div><h2>nested</h2></div></section></article><section><h2>Footer</h2></section></div>';
    expect(legalSectionTitles(markup)).toEqual(["A b"]);
  });

  it.each([["Privacy", Privacy], ["Terms", Terms]])("matches the browser's headings of the %s page", (_name, Page) => {
    const markup = serverMarkup(<LegalDocs><Page /></LegalDocs>);
    const titles = legalSectionTitles(markup);
    container.innerHTML = markup;
    const fromBrowser = Array.from(container.querySelectorAll("article section > h2")).map(heading => heading.textContent?.trim() ?? "");
    expect(fromBrowser.length).toBeGreaterThan(3);
    expect(titles).toEqual(fromBrowser);
  });
});
