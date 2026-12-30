#!/usr/bin/env node
/**
 * Writes every logo file, icon and share image the site serves, from the logo's geometry
 * (`client/src/components/site/brandDrawing.ts`, which `drawing.mjs` writes from the brand) and the brand module
 * (`client/src/data/brand.ts`: the name, the colours, the dated image paths and the address). `set-brand.mjs` runs it
 * after changing the name or the symbol; run it on its own after changing the drawing or the colours, and commit what it
 * writes:
 *
 *   node scripts/brand/render-assets.mjs
 *
 * Local only: it reads those two modules, the site's font and one drawing from client/, renders in the Playwright
 * Chromium that is already installed, and writes only under client/public/ and the icon links of client/index.html.
 * Running it again writes the same bytes.
 *
 * Writes:
 *   client/public/brand/mark.svg              the symbol in the accent, its primary drawing unscaled
 *   client/public/brand/wordmark.svg          the drawn name in ink, the dot of an i or a j in the accent
 *   client/public/favicon.svg                 the symbol's small drawing in the accent (the browser tab)
 *   client/public/favicon-32.png, favicon.ico the same at 32 px, and at 16, 32 and 48 px in one icon file
 *   client/public/apple-touch-icon.png        the app icon, 180 px: the symbol in its app-icon colour (ink or white) at its
 *                                             app-icon scale on an orange square (the device rounds it)
 *   client/public/brand/logo-512.png          the app icon at 512 px (the structured data's logo)
 *   client/public/brand/email-mark-<date>.png      the email's mark and name as the lockup draws them (the mark at its
 *   client/public/brand/email-wordmark-<date>.png  lockup scale, then its gap), at twice the size the email shows them,
 *                                                  under the dated names in `BRAND.emailMarkPath` / `emailWordmarkPath`
 *   client/public/<BRAND.shareImagePath>           the link-preview card, 1200 by 630, with the lockup as its logo, and the
 *   client/public/brand/og-card-*.png, og-default  same image under every older card name there, which pages already sent
 *                                                  still point at
 * The card's drawing is the assembly plate from `client/src/components/site/BenchArt.tsx`.
 *
 * The icons keep their names, but client/index.html links each as `/<file>?v=<first 8 hex of its sha256>`, which this
 * script writes: Safari keeps site icons by address and ignores their cache lifetime, so a changed picture needs a new
 * address (2026-12-14: returning visitors kept the old icon). The version follows the content, so the address changes
 * exactly when the picture does. scripts/brand/icon-addresses.test.ts checks it.
 *
 * The three image pairs from before Fullshift keep their URLs and layout sizes. A fresh request for one of them
 * should show the current logo, just as a fresh request for an older share card does.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
// Node strips the types from these two plain modules when it imports them.
const { BRAND, BRAND_HOST } = await import(path.join(root, "client/src/data/brand.ts"));
const geometry = await import(path.join(root, "client/src/components/site/brandDrawing.ts"));
const { MARK_BOX, MARK_SHAPES, MARK_SMALL_SHAPES, WORDMARK_GLYPHS, WORDMARK_WIDTH, WORDMARK_HEIGHT, WORDMARK_INK, LOCKUP_MARK_TRANSFORM,
  LOCKUP_WORDMARK_X, LOCKUP_WORDMARK_Y, LOCKUP_WIDTH, EMAIL_LOGO_HEIGHT, EMAIL_WORDMARK_WIDTH, APP_ICON_FILL, APP_ICON_SCALE } = geometry;
const { ink, accent, paper } = BRAND.colors;
const publicDir = path.join(root, "client/public");
const out = (file) => path.join(publicDir, file);

// The card's words, as the home page says them (`HOME_TITLE`, `HOME_SEO_DESCRIPTION` and `FREE_FOR_EVERYONE` in
// client/src/lib/publicCopy.ts). Change them here when the home page's change.
const CARD_TITLE = "Could a robot handle this task?";
const CARD_LINE = "See which steps a robot arm could handle today and what still needs testing.";
const CARD_FREE = "Free check. No email needed.";
// The card's logo is as high as the 2026-12-14 lockup was at 232 px wide; a longer or shorter name makes it wider or
// narrower, not smaller.
const LOGO_WIDTH = (232 * (LOCKUP_WIDTH + 1)) / 552;
// Every older card name; each gets the new card so nothing serves the old look.
const OLDER_CARDS = readdirSync(out("brand")).filter((file) => /^og-(?:card-.+|default)\.png$/.test(file)).map((file) => `brand/${file}`)
  .filter((file) => file !== BRAND.shareImagePath.slice(1)).sort().reverse();

const escapeAttribute = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** One element of the symbol (`MARK_SHAPES` or `MARK_SMALL_SHAPES`) as SVG markup; the top-level elements carry the fill. */
function shapeMarkup(shape, fill) {
  const attributes = [["transform", shape.transform], ...(shape.tag === "path" ? [["fill-rule", "evenodd"]] : []), ["fill", fill],
    ...["d", "cx", "cy", "r", "x", "y", "width", "height", "rx"].map((key) => [key, shape[key]])].filter(([, value]) => value !== undefined);
  const open = `<${shape.tag}${attributes.map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`).join("")}`;
  return shape.tag === "g" ? `${open}>${shape.children.map((child) => shapeMarkup(child)).join("")}</g>` : `${open}/>`;
}
const symbol = (fill, shapes = MARK_SHAPES) => shapes.map((shape) => shapeMarkup(shape, fill)).join("");
/** The symbol as the lockup draws it in its box: at its lockup scale, about the box's centre. */
const lockupMark = (fill) => (LOCKUP_MARK_TRANSFORM ? `<g transform="${LOCKUP_MARK_TRANSFORM}">${symbol(fill)}</g>` : symbol(fill));
/** One letter: evenodd, or a font outline thickened by a stroke in the fill's colour; its accent part (the dot of an i
 * or a j) the same way in the accent. */
const letterPath = (glyph, d, fill, own) => `<path transform="translate(${glyph.x} 0)${glyph.transform ? ` ${glyph.transform}` : ""}"`
  + (own ? ` fill="${fill}"` : "")
  + (glyph.stroke ? ` stroke="${fill}" stroke-width="${glyph.stroke}" stroke-linejoin="round"` : ` fill-rule="evenodd"`) + ` d="${d}"/>`;
const letter = (glyph, fill) => letterPath(glyph, glyph.d, fill, false) + (glyph.accent ? letterPath(glyph, glyph.accent, accent, true) : "");
const glyphs = (fill, x = 0, y = 0) => `<g fill="${fill}" transform="translate(${x} ${y})">`
  + WORDMARK_GLYPHS.map((glyph) => letter(glyph, fill)).join("") + "</g>";
const label = `role="img" aria-label="${escapeAttribute(BRAND.name)}"`;
// A symbol may reach about one unit past its 120 box: the files widen the box so nothing is clipped.
const markSvg = (fill, shapes = MARK_SHAPES) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${MARK_BOX + 2} ${MARK_BOX + 2}" ${label}>`
  + `${symbol(fill, shapes)}</svg>\n`;
// The name's file holds all of its ink: an accent or a descender reaches past the letters' box.
const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${WORDMARK_INK.top} ${WORDMARK_WIDTH} ${WORDMARK_INK.bottom - WORDMARK_INK.top}" `
  + `${label}>${glyphs(ink)}</svg>\n`;
/** The app icon: the symbol in its app-icon colour, its box at its app-icon scale, on a full orange square. */
const iconFill = APP_ICON_FILL === "white" ? "#ffffff" : ink;
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_BOX} ${MARK_BOX}" ${label}><rect width="${MARK_BOX}" height="${MARK_BOX}" fill="${accent}"/>`
  + `<g transform="translate(60 60) scale(${APP_ICON_SCALE}) translate(-60 -60)">${symbol(iconFill)}</g></svg>`;
/** The lockup in a given window of its own units, for the email's two images. */
const lockupWindow = (x, width) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} -1 ${width} ${MARK_BOX + 2}">`
  + `<rect x="${x}" y="-1" width="${width}" height="${MARK_BOX + 2}" fill="#ffffff"/>${lockupMark(accent)}${glyphs(ink, LOCKUP_WORDMARK_X, LOCKUP_WORDMARK_Y)}</svg>`;

const fontData = readFileSync(path.join(root, "client/src/assets/fonts/schibsted-grotesk-latin-wght-normal.woff2")).toString("base64");
// The assembly plate (a robot arm placing a carton on a roller conveyor), the drawing the site's pages carry, read from
// its component's markup string and coloured as the site colours it: ink lines, cream faces, sand sides, orange tape.
const benchArt = readFileSync(path.join(root, "client/src/components/site/BenchArt.tsx"), "utf8");
const plateMarkup = JSON.parse(benchArt.match(/const PLATE_MARKUP = ("(?:[^"\\]|\\.)*");/)[1]);
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const lockupSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${LOCKUP_WIDTH + 1} ${MARK_BOX + 2}" ${label}>${lockupMark(accent)}`
  + `${glyphs(ink, LOCKUP_WORDMARK_X, LOCKUP_WORDMARK_Y)}</svg>`;
const cardHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Card"; src: url(data:font/woff2;base64,${fontData}) format("woff2"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; background: #ffffff; font-family: "Card", sans-serif; color: ${ink}; -webkit-font-smoothing: antialiased; }
.card { display: grid; grid-template-columns: 676px 524px; width: 1200px; height: 630px; }
.words { display: flex; flex-direction: column; padding: 64px 56px 58px 72px; }
.logo { display: block; width: ${LOGO_WIDTH}px; height: auto; }
h1 { margin-top: 74px; font-size: 70px; font-weight: 760; line-height: 0.98; letter-spacing: -0.06em; }
h1 span { color: ${accent}; }
p { margin-top: 26px; max-width: 520px; font-size: 25px; line-height: 1.4; letter-spacing: -0.01em; color: #5b5e5a; }
p b { color: ${ink}; font-weight: 700; }
.host { margin-top: auto; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
.picture { display: grid; place-items: center; background: ${BRAND.colors.mid}; }
.picture svg { display: block; width: 440px; height: auto; color: ${ink};
  --plate-sheet: ${paper}; --plate-shade: #e3decf; --plate-accent: ${accent}; }
</style></head><body><div class="card">
<div class="words">${lockupSvg.replace("<svg ", '<svg class="logo" ')}
<h1>${escapeHtml(CARD_TITLE.slice(0, -1)).replace(" handle this ", "<br>handle this ")}<span>${escapeHtml(CARD_TITLE.slice(-1))}</span></h1>
<p>${escapeHtml(CARD_LINE)} <b>${escapeHtml(CARD_FREE)}</b></p>
<div class="host">${escapeHtml(BRAND_HOST)}</div></div>
<div class="picture"><svg viewBox="-6 -51 383 342" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" fill="none">${plateMarkup}</svg></div>
</div></body></html>`;

/** An ICO file: a 6-byte header, a 16-byte entry per image, then each image as a PNG. */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, index) => {
    const at = 6 + 16 * index;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt8(0, at + 2);
    header.writeUInt8(0, at + 3);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map(({ data }) => data)]);
}

const browser = await chromium.launch();
try {
  /** One SVG or HTML page, screenshotted at a pixel size; transparent where the drawing leaves the ground empty. */
  async function render(markup, width, height, { transparent = false, html = false } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const body = html ? markup : `<!DOCTYPE html><html><head><style>html,body{margin:0;width:${width}px;height:${height}px;background:transparent}`
      + `svg{display:block;width:${width}px;height:${height}px}</style></head><body>${markup}</body></html>`;
    await page.setContent(body, { waitUntil: "load" });
    if (html) await page.evaluate(() => document.fonts.ready);
    const data = await page.screenshot({ type: "png", omitBackground: transparent, clip: { x: 0, y: 0, width, height } });
    await page.close();
    return data;
  }

  mkdirSync(out("brand"), { recursive: true });
  writeFileSync(out("brand/mark.svg"), markSvg(accent));
  writeFileSync(out("brand/wordmark.svg"), wordmarkSvg);
  // The browser tab shows the icon at 16 to 32 px: the symbol's small drawing.
  writeFileSync(out("favicon.svg"), markSvg(accent, MARK_SMALL_SHAPES));

  const tab = await Promise.all([16, 32, 48].map(async (size) => ({ size,
    data: await render(markSvg(accent, MARK_SMALL_SHAPES), size, size, { transparent: true }) })));
  writeFileSync(out("favicon-32.png"), tab.find(({ size }) => size === 32).data);
  writeFileSync(out("favicon.ico"), ico(tab));
  writeFileSync(out("apple-touch-icon.png"), await render(iconSvg, 180, 180));
  writeFileSync(out("brand/logo-512.png"), await render(iconSvg, 512, 512));

  // The email's logo (server/utils/emailLayout.ts): the mark's box 36 px high, the name beside it, both on the card's
  // white so they read as one label in a dark mail client. The mark's image is the box widened by one unit each side
  // (122 units, 36 px); the name's image runs on from there to the lockup's end (EMAIL_WORDMARK_WIDTH px). At 2x.
  const high = 2 * EMAIL_LOGO_HEIGHT;
  const wide = 2 * EMAIL_WORDMARK_WIDTH;
  const unit = high / (MARK_BOX + 2);
  const mark = lockupWindow(-1, MARK_BOX + 2);
  const wordmark = lockupWindow(MARK_BOX + 1, wide / unit);
  const currentMark = await render(mark, high, high);
  writeFileSync(out(BRAND.emailMarkPath.slice(1)), currentMark);
  writeFileSync(out(BRAND.emailWordmarkPath.slice(1)), await render(wordmark, wide, high));

  // Old messages specify both dimensions. Keep the symbol and text at the same scale and put any extra white
  // space after the name. SVG's default aspect ratio also keeps a longer name inside a narrower box.
  for (const [suffix, size, width, height] of [
    ["", 140, 368, 70],
    ["-2026-12-14", 72, 254, 72],
    ["-2026-12-14b", 72, 254, 72],
  ]) {
    const windowWidth = Math.max(wide / unit, width * (MARK_BOX + 2) / height);
    writeFileSync(out(`brand/email-mark${suffix}.png`), size === high ? currentMark : await render(mark, size, size));
    writeFileSync(out(`brand/email-wordmark${suffix}.png`), await render(lockupWindow(MARK_BOX + 1, windowWidth), width, height));
  }

  const card = await render(cardHtml, 1200, 630, { html: true });
  for (const file of [BRAND.shareImagePath.slice(1), ...OLDER_CARDS]) writeFileSync(out(file), card);
} finally {
  await browser.close();
}

// The icon links in client/index.html, each with its file's content version.
const indexFile = path.join(root, "client/index.html");
let index = readFileSync(indexFile, "utf8");
for (const file of ["favicon.ico", "favicon.svg", "apple-touch-icon.png"]) {
  const version = createHash("sha256").update(readFileSync(out(file))).digest("hex").slice(0, 8);
  const link = new RegExp(`(<link\\b[^>]*\\bhref=")/${file.replace(/\./g, "\\.")}(?:\\?v=[0-9a-f]*)?(")`, "g");
  if (!link.test(index)) throw new Error(`client/index.html has no link to /${file}: add it, then run this again.`);
  index = index.replace(link, `$1/${file}?v=${version}$2`);
}
writeFileSync(indexFile, index);
console.log("Wrote the logo files, icons, email images and share card under client/public, and the icons' versions in client/index.html.");
