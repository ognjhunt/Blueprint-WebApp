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
 * Symbol: Twin (`twin`), drawn in a 120 by 120 box. The worker bee with a robot's head: two slot eyes and two antennae.
 * It may reach a unit past the box: draw it with overflow visible, or in the box widened by one unit each side. It has
 * a simpler drawing for 24 px and under, which the browser tab's icons use. In the lockup it is drawn at 0.96 of its
 * box, about the box's centre. The app icon draws it in white with its box at 0.684 of the orange square.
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
 * round joins. Every other letter is filled evenodd. `accent`, if the letter has one (the dot of an i or a j), is a part
 * of it drawn the same way in the accent colour, not the letters' colour.
 */
export type WordmarkGlyph = { readonly x: number; readonly d: string; readonly transform?: string; readonly stroke?: number;
  readonly accent?: string };

export const MARK_BOX = 120;
/** The symbol, in its 120 by 120 box. */
export const MARK_SHAPES: readonly MarkShape[] = [
  { tag: "path", transform: "translate(1 -1.2) scale(.926 .973)", d: "M76 51.8C73.5 27.6 58 9.9 45 10.3C33.8 10.6 28.7 21.6 36.3 31.5Q48 39.9 71.3 53.6Z" },
  { tag: "path", d: "M65.1 55.8C46 43.3 31.6 32 19.3 33.6C10.3 34.6 2.9 42.9 4.3 50.5C6 60.8 19.4 66.3 32.1 63.7C43.4 61.6 53.8 57.7 65.1 55.8Z M33.4 73.1Q17 84.3 11.5 107.3L23.7 104.4Q35.6 111.4 50.3 109.4Z M41.1 68.9Q47.2 65.5 54.2 64.2L71.3 98.9Q66.5 103.3 59 105.7Z M62.8 62.1Q70.1 60.6 81 60.6L88 74C86 81 83 87.7 78.1 93.4Z" },
  { tag: "path", d: "M88.5 48L83 32L87.5 30L93.5 47Z M101 47L105 27L109.6 28L106 47Z" },
  { tag: "circle", cx: 84, cy: 30, r: 5.6 },
  { tag: "circle", cx: 108, cy: 26, r: 5.6 },
  { tag: "path", transform: "rotate(-11 96 61)", d: "M84.5 44h22q10.5 0 10.5 10.5v13q0 10.5 -10.5 10.5h-22q-10.5 0 -10.5 -10.5v-13q0 -10.5 10.5 -10.5Z M87.65 52q3.65 0 3.65 3.65v9.5q0 3.65 -3.65 3.65q-3.65 0 -3.65 -3.65v-9.5q0 -3.65 3.65 -3.65Z M101.75 52q3.65 0 3.65 3.65v9.5q0 3.65 -3.65 3.65q-3.65 0 -3.65 -3.65v-9.5q0 -3.65 3.65 -3.65Z" },
];
/** The symbol as the browser tab's icons draw it, at 24 px and under: a simpler drawing in the same box. */
export const MARK_SMALL_SHAPES: readonly MarkShape[] = [
  { tag: "path", transform: "translate(1 -1.2) scale(.926 .973)", d: "M76 51.8C73.5 27.6 58 9.9 45 10.3C33.8 10.6 28.7 21.6 36.3 31.5Q48 39.9 71.3 53.6Z" },
  { tag: "path", d: "M65.1 55.8C46 43.3 31.6 32 19.3 33.6C10.3 34.6 2.9 42.9 4.3 50.5C6 60.8 19.4 66.3 32.1 63.7C43.4 61.6 53.8 57.7 65.1 55.8Z M33.4 73.1Q17 84.3 11.5 107.3L23.7 104.4Q35.6 111.4 50.3 109.4Z M41.1 68.9Q47.2 65.5 54.2 64.2L71.3 98.9Q66.5 103.3 59 105.7Z M62.8 62.1Q70.1 60.6 81 60.6L88 74C86 81 83 87.7 78.1 93.4Z" },
  { tag: "path", d: "M88.2 48.6L82 32.4L87.9 29.6L94.4 47.2Z M100.2 47L104.2 26.6L110.4 27.9L106.8 47Z" },
  { tag: "circle", cx: 84, cy: 30, r: 6.4 },
  { tag: "circle", cx: 108, cy: 26, r: 6.4 },
  { tag: "path", transform: "rotate(-11 96 61)", d: "M84.5 44h22q10.5 0 10.5 10.5v13q0 10.5 -10.5 10.5h-22q-10.5 0 -10.5 -10.5v-13q0 -10.5 10.5 -10.5Z M88.3 52q4.3 0 4.3 4.3v8.2q0 4.3 -4.3 4.3q-4.3 0 -4.3 -4.3v-8.2q0 -4.3 4.3 -4.3Z M102.4 52q4.3 0 4.3 4.3v8.2q0 4.3 -4.3 4.3q-4.3 0 -4.3 -4.3v-8.2q0 -4.3 4.3 -4.3Z" },
];

/** The wordmark's letters, on a baseline at 76 in a box 77 high. */
export const WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
  { x: 0, d: "M0 76V0H57V16H19V31H51V47H19V76Z" },
  { x: 62, d: "M0 76V18H18V25Q23 17 35 17Q54 17 54 40V76H36V43Q36 32 28 32Q18 32 18 44V76Z", transform: "rotate(180 27 47)" },
  { x: 122, d: "M0 0H18V76H0Z" },
  { x: 146, d: "M0 0H18V76H0Z" },
  { x: 168.5, d: "M51 36H34Q33 29 25 29Q18 29 18 34Q18 38 30 40Q52 43 52 58Q52 77 26 77Q1 77 0 57H17Q18 65 27 65Q35 65 35 60Q35 56 23 54Q1 51 1 36Q1 17 26 17Q49 17 51 36Z" },
  { x: 225, d: "M0 76V0H18V25Q23 17 35 17Q54 17 54 40V76H36V43Q36 32 28 32Q18 32 18 44V76Z" },
  { x: 285, d: "M0 18H18V76H0Z", accent: "M0 0H18V9L14 13H0Z" },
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
