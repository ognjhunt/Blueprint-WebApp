import { useCallback, useEffect, useState, type ComponentType, type CSSProperties } from "react";
import { BRAND } from "@/data/brand";
import { LOCKUP_GAP, LOCKUP_MARK_TRANSFORM, MARK_BOX, MARK_SHAPES, WORDMARK_GLYPHS, WORDMARK_HEIGHT, WORDMARK_INK, WORDMARK_WIDTH,
  type MarkShape, type WordmarkGlyph } from "./brandDrawing";

/** A name with a descender or an accent draws past its letters' box; only then is the box left open (it would change the
 * antialiasing at the edges of a name that stays inside it). */
const WORDMARK_OVERFLOW = WORDMARK_INK.top < 0 || WORDMARK_INK.bottom > WORDMARK_HEIGHT ? "visible" : undefined;

/** The gap between the mark's box and the name, as a fraction of the box: the stylesheets read it as `--brand-gap`. */
const BRAND_STYLE = { "--brand-gap": String(LOCKUP_GAP / MARK_BOX) } as CSSProperties;

/** The session's mark that the header's animation has played in this tab. */
export const BRAND_MOTION_PLAYED_KEY = "brand-motion-played";
/** How long after the header mounts the animation starts: once the page has settled. */
export const BRAND_MOTION_DELAY_MS = 1000;

/** Whether this tab may play the animation: not yet played here, no reduced motion asked for, and SVG animation drawn. */
function motionAllowed() {
  try {
    if (window.sessionStorage.getItem(BRAND_MOTION_PLAYED_KEY)) return false;
  } catch {
    return false;
  }
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return typeof window.SVGAnimateTransformElement === "function" && typeof window.SVGSVGElement?.prototype.setCurrentTime === "function";
}

type Overlay = ComponentType<{ onDone: () => void }>;

/**
 * The header's animation, when `motion` asks for it: about a second after the page settles, while the tab is shown,
 * once a tab, the overlay (`BrandMotion`, its own chunk, loaded only then) and while it is up the still mark and dot
 * are hidden (`ms-brand-playing`). Its first and last frames are the still logo, so neither swap shows.
 */
function useBrandMotion(motion: boolean) {
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  useEffect(() => {
    if (!motion || !motionAllowed()) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      if (document.visibilityState !== "visible") return;
      // A chunk that does not load (a network drop, a tab open across a deploy) leaves the still logo, quietly, and the
      // tab unmarked, so a later home page may try again.
      let BrandMotion: Overlay | null;
      try {
        ({ BrandMotion } = await import("./BrandMotion.tsx"));
      } catch {
        return;
      }
      if (cancelled || !BrandMotion || document.visibilityState !== "visible" || !motionAllowed()) return;
      try { window.sessionStorage.setItem(BRAND_MOTION_PLAYED_KEY, "1"); } catch { return; }
      document.removeEventListener("visibilitychange", shown);
      setOverlay(() => BrandMotion);
    };
    const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { void start(); }, BRAND_MOTION_DELAY_MS); };
    function shown() { if (document.visibilityState === "visible") schedule(); else clearTimeout(timer); }
    document.addEventListener("visibilitychange", shown);
    if (document.visibilityState === "visible") schedule();
    return () => { cancelled = true; clearTimeout(timer); document.removeEventListener("visibilitychange", shown); };
  }, [motion]);
  const done = useCallback(() => setOverlay(null), []);
  return { Overlay: overlay, done };
}

/** One element of the symbol, as `brandDrawing.ts` holds it: no markup is parsed in the browser. */
function MarkPart({ shape, fill }: { shape: MarkShape; fill?: string }) {
  switch (shape.tag) {
    case "g":
      return <g transform={shape.transform} fill={fill}>{shape.children.map((child, index) => <MarkPart key={index} shape={child} />)}</g>;
    case "path":
      return <path transform={shape.transform} fillRule="evenodd" fill={fill} d={shape.d} />;
    case "circle":
      return <circle transform={shape.transform} fill={fill} cx={shape.cx} cy={shape.cy} r={shape.r} />;
    case "rect":
      return <rect transform={shape.transform} fill={fill} x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} />;
  }
}

/** One letter: evenodd, or a font outline thickened by a stroke in the text colour. Its accent part (the dot of an i
 * or a j) is drawn the same way in the accent. */
function Letter({ glyph }: { glyph: WordmarkGlyph }) {
  const transform = `translate(${glyph.x} 0)${glyph.transform ? ` ${glyph.transform}` : ""}`;
  const part = (d: string, colour: string, className?: string) => glyph.stroke
    ? <path className={className} transform={transform} fill={className && colour} stroke={colour} strokeWidth={glyph.stroke}
      strokeLinejoin="round" d={d} />
    : <path className={className} transform={transform} fill={className && colour} fillRule="evenodd" d={d} />;
  return <>{part(glyph.d, "currentColor")}{glyph.accent && part(glyph.accent, "var(--site-accent)", "ms-wordmark-dot")}</>;
}

/**
 * The mark and the drawn name, as the link home at the top of a page. Both are drawn inline, from the same geometry as
 * `/brand/mark.svg` and `/brand/wordmark.svg` (`./brandDrawing`, written from `BRAND`), so the name is in the page's first
 * paint: as an image or a CSS background it came about 0.4 s later, after its own request (phone audit, 2026-12-09). The
 * mark is in the accent, at its lockup scale in its box; the name takes the text colour, but for the dot of an i or a j,
 * which is in the accent. The stylesheets size both from one height, the mark's box (`--brand-h`), and set the gap from
 * the lockup's (`--brand-gap`, a fraction of the box), so they keep the logo's proportions at every size; the name's
 * width follows from its own proportions. The header is never under 26 px high, so it draws the symbol's primary
 * drawing, not the small one the browser tab uses.
 *
 * With `motion` (the home page's header, `MinimalSiteLayout`) it plays the owner's animation once a visit
 * (`useBrandMotion`); the still logo is drawn the same either way.
 */
export function BrandLogo({ motion = false }: { motion?: boolean }) {
  const { Overlay, done } = useBrandMotion(motion);
  const mark = MARK_SHAPES.map((shape, index) => <MarkPart key={index} shape={shape} fill="var(--site-accent)" />);
  return <a className={Overlay ? "ms-brand ms-brand-playing" : "ms-brand"} href="/" aria-label={`${BRAND.name} home`} style={BRAND_STYLE}>
    <svg className="ms-brand-mark" viewBox={`0 0 ${MARK_BOX} ${MARK_BOX}`} overflow="visible" aria-hidden="true" focusable="false">
      {LOCKUP_MARK_TRANSFORM ? <g transform={LOCKUP_MARK_TRANSFORM}>{mark}</g> : mark}
    </svg>
    <svg className="ms-wordmark" viewBox={`0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}`} overflow={WORDMARK_OVERFLOW} fill="currentColor"
      style={{ aspectRatio: `${WORDMARK_WIDTH} / ${WORDMARK_HEIGHT}` }} aria-hidden="true" focusable="false">
      {WORDMARK_GLYPHS.map(glyph => <Letter key={glyph.x} glyph={glyph} />)}
    </svg>
    {Overlay && <Overlay onDone={done} />}
  </a>;
}
