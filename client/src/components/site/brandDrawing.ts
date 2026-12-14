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
 * Symbol: Stub, bigger eyes and antenna (`stub-eyes-antenna`), drawn in a 120 by 120 box. A job ticket with two eyes
 * punched in it and an antenna on its top edge. It may reach a unit past the box: draw it with overflow visible, or in
 * the box widened by one unit each side.
 *
 * Wordmark: 8 drawn letters, 77 units tall with the baseline at 76. In the lockup the wordmark starts 18 units after
 * the mark's box (0.15 of it) and its letters run from 22 to 99 inside it, so a wordmark drawn on its own is 77/120 of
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
  { tag: "g", transform: "rotate(-12 60 60)", children: [{ tag: "path", d: "M15 22H105Q114 22 114 31V46A14 14 0 0 0 114 74V89Q114 98 105 98H15Q6 98 6 89V74A14 14 0 0 0 6 46V31Q6 22 15 22Z M42 44a9.5 9.5 0 0 1 9.5 9.5v13a9.5 9.5 0 0 1 -19 0v-13a9.5 9.5 0 0 1 9.5 -9.5Z M78 44a9.5 9.5 0 0 1 9.5 9.5v13a9.5 9.5 0 0 1 -19 0v-13a9.5 9.5 0 0 1 9.5 -9.5Z" }, { tag: "rect", x: 57, y: 8, width: 6, height: 16 }, { tag: "circle", cx: 60, cy: 8, r: 7 }] },
];

/** The wordmark's letters, on a baseline at 76 in a box 77 high. */
export const WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
  { x: 0, d: "M0 76V0H22L42 41L62 0H84V76H65V31L48 64H36L19 31V76Z" },
  { x: 89, d: "M57 52H17Q18 64 30 64Q38 64 40 59H57Q54 77 29 77Q0 77 0 47Q0 17 29 17Q57 17 57 46ZM17 41H40Q39 30 29 30Q19 30 17 41Z" },
  { x: 151, d: "M56 40H39Q37 32 29 32Q17 32 17 47Q17 62 29 62Q37 62 39 54H56Q54 77 29 77Q0 77 0 47Q0 17 29 17Q54 17 56 40Z" },
  { x: 211, d: "M0 76V0H18V25Q23 17 35 17Q54 17 54 40V76H36V43Q36 32 28 32Q18 32 18 44V76Z" },
  { x: 271, d: "M0 0H18V76H0Z" },
  { x: 295, d: "M0 18H18V76H0ZM0 0H18V9L14 13H0Z" },
  { x: 317, d: "M51 36H34Q33 29 25 29Q18 29 18 34Q18 38 30 40Q52 43 52 58Q52 77 26 77Q1 77 0 57H17Q18 65 27 65Q35 65 35 60Q35 56 23 54Q1 51 1 36Q1 17 26 17Q49 17 51 36Z" },
  { x: 371.4, d: "M7 6L25 2V18H37V32H25V55Q25 62 32 62H37V76H25Q7 76 7 58V32H0V18H7Z" },
];
export const WORDMARK_WIDTH = 408.4;
export const WORDMARK_HEIGHT = 77;
/** How far the letters' ink may reach, from the top of the wordmark's box: past 0 or 77 only for an accent or a descender. */
export const WORDMARK_INK = { top: 0, bottom: 77 } as const;

/** The lockup: the mark's box, the gap, then the wordmark, its letters from 22 to 99 of the box. */
export const LOCKUP_GAP = 18;
export const LOCKUP_WORDMARK_X = MARK_BOX + LOCKUP_GAP;
export const LOCKUP_WORDMARK_Y = 22;
/** The letters end at 546.4; the lockup keeps at least 4 units after them. */
export const LOCKUP_WIDTH = 551;

/**
 * The email's logo (server/utils/emailLayout.ts), in CSS pixels: the mark's image is the box widened by one unit each
 * side, 36 px square; the name's image runs on from there to the lockup's end, 36 px high.
 */
export const EMAIL_LOGO_HEIGHT = 36;
export const EMAIL_WORDMARK_WIDTH = 127;
