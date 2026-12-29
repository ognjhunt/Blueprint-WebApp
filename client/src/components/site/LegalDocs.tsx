import { ManagedTerms } from "./ManagedTerms";
import { useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { LineIcon } from "@/components/site/BenchArt";
import { MeasurementNotice } from "./MeasurementNotice";

const SECTION_HEADINGS = "article section > h2";

/** Titles the prerender read off the page's own markup; only `scripts/prerender.tsx` sets them, on the server. */
let prerenderedSections: string[] | null = null;

/** Server only: the section titles `LegalDocs` draws as its index in the render that follows, or null once the route is done. */
export function setPrerenderedLegalSections(titles: string[] | null) {
  prerenderedSections = titles;
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/**
 * The section titles of a prerendered legal page, read from React's server markup: for the `article` inside the
 * `b-docs-body` element, each `<h2>` that is a direct child of a `<section>`, in order, tags dropped, entities decoded and
 * trimmed, which is what `textContent.trim()` of `article section > h2` returns in the browser. Null when the markup has
 * no `b-docs-body` (not a legal page); [] when it has no sections.
 */
export function legalSectionTitles(markup: string): string[] | null {
  const marker = markup.search(/class="b-docs-body"/);
  if (marker < 0) return null;
  const titles: string[] = [];
  const stack: string[] = [];
  const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/g;
  tag.lastIndex = marker;
  let seenArticle = false;
  let heading: { from: number } | null = null;
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    if (match[0].startsWith("<!--")) continue;
    const name = match[2].toLowerCase();
    if (match[1]) {
      if (name === "h2" && heading) {
        titles.push(decodeEntities(markup.slice(heading.from, match.index).replace(/<!--[\s\S]*?-->|<[^>]*>/g, "")).trim());
        heading = null;
      }
      const at = stack.lastIndexOf(name);
      if (at >= 0) stack.length = at;
      if (name === "article" && seenArticle && !stack.includes("article")) break;
    } else if (!VOID_TAGS.has(name) && !match[0].endsWith("/>")) {
      if (name === "article") seenArticle = true;
      if (name === "h2" && stack[stack.length - 1] === "section" && stack.includes("article")) heading = { from: match.index + match[0].length };
      stack.push(name);
    }
  }
  return titles;
}

/** The titles of the index buttons already in the document: the prerendered page being hydrated (or the page left). */
function titlesInDocument(): string[] {
  return Array.from(document.querySelectorAll(".b-docs .b-index-links > button")).map(button => button.textContent?.trim() ?? "");
}

/**
 * Bench's docs layout (2026-12-11) around a legal page: the way back and an index of the page's sections on the left,
 * the page itself on the right (above it on a phone). The legal pages keep their files byte for byte, since a digest of
 * each file pins its version (`client/tests/legalPages.pinned.test.ts`), so the index reads the page's own section
 * headings, and a press moves to that section.
 *
 * The index must be there at the first paint. On a first visit over slow 4G the phone layout, with the index above the
 * text, moved the whole text down 587 px when an index added after mount arrived (CLS 0.49 to 0.59), and on a wide screen
 * its buttons grew once the full stylesheet came. So the prerender reads the headings off its own markup and hands them
 * in (`setPrerenderedLegalSections`), and the prerendered HTML carries the index. The first render here must equal that
 * markup, or React discards the page and redraws it: on the server it starts from those titles; in the browser it starts
 * from the buttons already in the document. The headings are then read in a layout effect, which runs before the browser
 * paints, so a client render (`/privacy/previous`, `/terms/previous`, or a move between legal pages) has its index filled
 * at the first paint too. State changes only when the titles differ.
 */
export function LegalDocs({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<string[]>(() => typeof document === "undefined" ? prerenderedSections ?? [] : titlesInDocument());
  const headings = () => Array.from(body.current?.querySelectorAll<HTMLElement>(SECTION_HEADINGS) ?? []);
  useLayoutEffect(() => {
    const titles = headings().map(heading => heading.textContent?.trim() ?? "");
    setSections(current => current.length === titles.length && current.every((title, index) => title === titles[index]) ? current : titles);
  }, []);
  const jump = (index: number) => {
    const heading = headings()[index];
    const section = heading?.closest<HTMLElement>("section") ?? heading;
    if (!section) return;
    if (!section.hasAttribute("tabindex")) section.setAttribute("tabindex", "-1");
    section.scrollIntoView?.({ block: "start" });
    section.focus({ preventScroll: true });
  };
  return <div className="bench-page bench-width b-pad b-docs b-legal">
    <nav className="b-index" aria-label="Sections">
      <a className="b-back" href="/"><LineIcon name="prev" />Back</a>
      {sections.length > 0 && <div className="b-index-links">
        {sections.map((title, index) => <button key={index} type="button" onClick={() => jump(index)}>{title}</button>)}
      </div>}
    </nav>
    <div className="b-docs-body" ref={body}>{children}</div>
  </div>;
}

/** A legal page's route component, drawn inside `LegalDocs`. */
export function withLegalIndex(Page: ComponentType, showMeasurementNotice = false, managed?: "terms" | "privacy"): ComponentType {
  const Docs = () => <LegalDocs>{managed && <ManagedTerms document={managed} />}{showMeasurementNotice && <MeasurementNotice />}<Page /></LegalDocs>;
  Docs.displayName = `LegalDocs(${Page.displayName ?? Page.name ?? "Page"})`;
  return Docs;
}
