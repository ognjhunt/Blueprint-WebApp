/**
 * The logo's geometry. WRITTEN BY `node scripts/brand/drawing.mjs`: do not edit it by hand. It holds the letters of
 * `BRAND.name` and the symbol `BRAND.mark` (client/src/data/brand.ts), drawn from the identity sheet's letter table and
 * symbols in scripts/brand/. To change the name or the symbol, run `node scripts/brand/set-brand.mjs`; to change a
 * letter or a symbol, change glyphs.json or symbols.json there and run drawing.mjs. A test fails when this file is not
 * what the script writes (scripts/brand/brand-drawing.test.ts).
 *
 * The header's inline logo (`BrandLogo`) draws from it, and `scripts/brand/render-assets.mjs` writes every logo file,
 * icon and email image from it.
 *
 * Symbol: Worker bee (`worker-bee`), drawn in a 120 by 120 box. A small worker in motion. The stripes make a
 * recognizable mascot even without a face. It may reach a unit past the box: draw it with overflow visible, or in the
 * box widened by one unit each side. It has a simpler drawing for 24 px and under, which the browser tab's icons use.
 * In the lockup it is drawn at 0.96 of its box, about the box's centre. The app icon draws it in white with its box at
 * 0.684 of the orange square.
 *
 * Wordmark: 9 drawn letters, 77 units tall with the baseline at 76. In the lockup the wordmark starts 12 units after
 * the mark's box (0.1 of it) and its letters run from 22 to 99 inside it, so a wordmark drawn on its own is 77/120 of
 * the mark's box high, centred on it.
 */

/** One element of the symbol: a group, or a shape filled in the mark's colour (a path is filled evenodd). */
export type MarkShape =
  | { readonly tag: "g"; readonly transform: string; readonly children: readonly MarkShape[] }
  | { readonly tag: "path"; readonly transform?: string; readonly d: string }
  | { readonly tag: "circle"; readonly transform?: string; readonly cx: number; readonly cy: number; readonly r: number }
  | { readonly tag: "rect"; readonly transform?: string; readonly x: number; readonly y: number; readonly width: number;
    readonly height: number; readonly rx?: number };

/**
 * One letter: its x offset in the wordmark and its path, with its own transform after that offset if it has one. A
 * letter with `stroke` is drawn from the font's outline: filled nonzero and stroked that wide in the fill's colour,
 * round joins. Every other letter is filled evenodd.
 */
export type WordmarkGlyph = { readonly x: number; readonly d: string; readonly transform?: string; readonly stroke?: number };

export const MARK_BOX = 120;
/** The symbol, in its 120 by 120 box. */
export const MARK_SHAPES: readonly MarkShape[] = [
  { tag: "g", transform: "translate(2.300 4.300) scale(0.945)", children: [{ tag: "path", d: "M73 51C69 23 50 7 36 10C26 12 25 22 29 30L68 52Z M63 55C44 43 28 29 13 33C0 37 1 51 12 58C25 66 40 58 63 55Z M32 72Q17 82 11 108L24 105Q33 110 48 109Z M42 67Q48 64 55 63L71 100Q65 105 58 107Z M65 61Q77 59 90 61Q90 81 79 92Z M92 39L101 22H108L99 39Z M104 40L114 27L120 30L110 43Z" }, { tag: "circle", cx: 100, cy: 60, r: 16.5 }] },
];
/** The symbol as the browser tab's icons draw it, at 24 px and under: a simpler drawing in the same box. */
export const MARK_SMALL_SHAPES: readonly MarkShape[] = [
  { tag: "g", transform: "translate(2.300 4.300) scale(0.945)", children: [{ tag: "path", d: "M75 49C69 13 36 1 30 15Q26 21 29 26L70 50Z M62 56C39 39 20 29 10 36C-2 44 10 68 32 64Z M30 76Q20 83 10 110L23 107Q35 112 47 109Z M39 70L54 66L70 101L57 107Z M63 63L91 59Q92 79 79 94Z" }, { tag: "circle", cx: 100, cy: 60, r: 17 }] },
];

/** The wordmark's letters, on a baseline at 76 in a box 77 high. */
export const WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
  { x: 0, d: "M0 76V0H57V16H19V31H51V47H19V76Z" },
  { x: 62, d: "M0 76V18H18V25Q23 17 35 17Q54 17 54 40V76H36V43Q36 32 28 32Q18 32 18 44V76Z", transform: "rotate(180 27 47)" },
  { x: 122, d: "M0 0H18V76H0Z" },
  { x: 146, d: "M0 0H18V76H0Z" },
  { x: 168.5, d: "M51 36H34Q33 29 25 29Q18 29 18 34Q18 38 30 40Q52 43 52 58Q52 77 26 77Q1 77 0 57H17Q18 65 27 65Q35 65 35 60Q35 56 23 54Q1 51 1 36Q1 17 26 17Q49 17 51 36Z" },
  { x: 225, d: "M0 76V0H18V25Q23 17 35 17Q54 17 54 40V76H36V43Q36 32 28 32Q18 32 18 44V76Z" },
  { x: 285, d: "M0 18H18V76H0ZM0 0H18V9L14 13H0Z" },
  { x: 307, d: "M7 76V32H0V18H7Q7 -2 37 0V14Q25 13 25 18H38V32H25V76Z" },
  { x: 348, d: "M7 6L25 2V18H37V32H25V55Q25 62 32 62H37V76H25Q7 76 7 58V32H0V18H7Z" },
];
export const WORDMARK_WIDTH = 385;
export const WORDMARK_HEIGHT = 77;
/** How far the letters' ink may reach, from the top of the wordmark's box: past 0 or 77 only for an accent or a descender. */
export const WORDMARK_INK = { top: -2, bottom: 77 } as const;

/**
 * The lockup: the mark's box, the gap, then the wordmark, its letters from 22 to 99 of the box.
 * In its box the symbol is drawn at LOCKUP_MARK_SCALE about the box's centre: through LOCKUP_MARK_TRANSFORM, if it has one.
 */
export const LOCKUP_MARK_SCALE = 0.96;
export const LOCKUP_MARK_TRANSFORM: string | undefined = "translate(2.4 2.4) scale(0.96)";
export const LOCKUP_GAP = 12;
export const LOCKUP_WORDMARK_X = MARK_BOX + LOCKUP_GAP;
export const LOCKUP_WORDMARK_Y = 22;
/** The letters end at 517; the lockup keeps at least 4 units after them. */
export const LOCKUP_WIDTH = 521;

/**
 * The email's logo (server/utils/emailLayout.ts), in CSS pixels: the mark's image is the box widened by one unit each
 * side, 36 px square; the name's image runs on from there to the lockup's end, 36 px high.
 */
export const EMAIL_LOGO_HEIGHT = 36;
export const EMAIL_WORDMARK_WIDTH = 118;

/** The app icon: the symbol in ink or white, its box at APP_ICON_SCALE of the orange square, about the centre. */
export const APP_ICON_FILL: "ink" | "white" = "white";
export const APP_ICON_SCALE = 0.684;
