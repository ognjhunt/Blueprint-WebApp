import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { LineIcon } from "@/components/site/BenchArt";

const SECTION_HEADINGS = "article section > h2";

/**
 * Bench's docs layout (2026-12-11) around a legal page: the way back and an index of the page's sections on the left,
 * the page itself on the right (above it on a phone). The legal pages keep their files byte for byte, since a digest of
 * each file pins its version (`client/tests/legalPages.pinned.test.ts`), so the index reads the page's own section
 * headings once the page is drawn, and a press moves to that section.
 */
export function LegalDocs({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<string[]>([]);
  const headings = () => Array.from(body.current?.querySelectorAll<HTMLElement>(SECTION_HEADINGS) ?? []);
  useEffect(() => { setSections(headings().map(heading => heading.textContent?.trim() ?? "")); }, []);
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
export function withLegalIndex<P extends object>(Page: ComponentType<P>): ComponentType<P> {
  const Docs = (props: P) => <LegalDocs><Page {...props} /></LegalDocs>;
  Docs.displayName = `LegalDocs(${Page.displayName ?? Page.name ?? "Page"})`;
  return Docs;
}
