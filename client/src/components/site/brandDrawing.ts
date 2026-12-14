/**
 * The logo's geometry, in one place: the header's inline logo (`BrandLogo`) draws from it, and
 * `scripts/brand/render-assets.mjs` writes every logo file, icon and email image from it. Change the drawing here, then
 * run that script; the files it writes are committed.
 *
 * The mark is the Stub (owner, 2026-12-14): a job ticket with two punches, tilted 12 degrees, drawn in a 120 by 120 box.
 * Tilted, it is about 121 wide and 97 tall, so it reaches just past the box on the left and right: draw it with overflow
 * visible, or in the box widened by one unit each side.
 *
 * The wordmark is "Mechlist", eight drawn letters 77 units tall. In the lockup the wordmark starts 18 units after the
 * mark's box (0.15 of it) and its letters run from 22 to 99 inside it, so a wordmark drawn on its own is 77/120 of the
 * mark's box high, centred on it.
 */

/** The Stub, in its 120 by 120 box, before its tilt. */
export const STUB_PATH = "M15 22H105Q114 22 114 31V46A14 14 0 0 0 114 74V89Q114 98 105 98H15Q6 98 6 89V74A14 14 0 0 0 6 46V31Q6 22 "
  + "15 22Z M45 43a7 7 0 0 1 7 7v20a7 7 0 0 1 -14 0v-20a7 7 0 0 1 7 -7Z M75 43a7 7 0 0 1 7 7v20a7 7 0 0 1 -14 0v-20a7 7 0 0 1 "
  + "7 -7Z";
export const STUB_TILT = "rotate(-12 60 60)";
export const MARK_BOX = 120;

/** The wordmark's letters: each a path and its x offset, on a baseline at 76 in a box 77 high. */
export const WORDMARK_GLYPHS: ReadonlyArray<{ x: number; d: string }> = [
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

/** The lockup: the mark's box, the gap, then the wordmark, its letters from 22 to 99 of the box. */
export const LOCKUP_GAP = 18;
export const LOCKUP_WORDMARK_X = MARK_BOX + LOCKUP_GAP;
export const LOCKUP_WORDMARK_Y = 22;
/** The letters end at 546.4; the lockup keeps 4.6 units after them. */
export const LOCKUP_WIDTH = 551;
