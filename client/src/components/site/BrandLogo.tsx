import { BRAND } from "@/data/brand";
import { MARK_BOX, STUB_PATH, STUB_TILT, WORDMARK_GLYPHS, WORDMARK_HEIGHT, WORDMARK_WIDTH } from "./brandDrawing";

/**
 * The mark and the drawn name, as the link home at the top of a page. Both are drawn inline, from the same geometry as
 * `/brand/mark.svg` and `/brand/wordmark.svg` (`./brandDrawing`), so the name is in the page's first paint: as an image or
 * a CSS background it came about 0.4 s later, after its own request (phone audit, 2026-12-09). The mark is the Stub in the
 * accent; the name takes the text colour. The stylesheets size both from one height, the mark's box (`--brand-h`), so
 * they keep the logo's proportions at every size.
 */
export function BrandLogo() {
  return <a className="ms-brand" href="/" aria-label={`${BRAND.name} home`}>
    <svg className="ms-brand-mark" viewBox={`0 0 ${MARK_BOX} ${MARK_BOX}`} overflow="visible" aria-hidden="true" focusable="false">
      <path transform={STUB_TILT} fillRule="evenodd" fill="var(--site-accent)" d={STUB_PATH} />
    </svg>
    <svg className="ms-wordmark" viewBox={`0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}`} fill="currentColor" aria-hidden="true" focusable="false">
      {WORDMARK_GLYPHS.map(glyph => <path key={glyph.x} transform={`translate(${glyph.x} 0)`} fillRule="evenodd" d={glyph.d} />)}
    </svg>
  </a>;
}
