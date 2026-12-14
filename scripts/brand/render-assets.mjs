#!/usr/bin/env node
/**
 * Writes every logo file, icon and share image the site serves, from the logo's geometry
 * (`client/src/components/site/brandDrawing.ts`) and the brand module (`client/src/data/brand.ts`: the name, the colours
 * and the address). Run it after changing either, and commit what it writes:
 *
 *   node scripts/brand/render-assets.mjs
 *
 * Local only: it reads those two modules, the site's font and one drawing from client/, renders in the Playwright
 * Chromium that is already installed, and writes only under client/public/. Running it again writes the same bytes.
 *
 * Writes:
 *   client/public/brand/mark.svg              the Stub in the accent
 *   client/public/brand/wordmark.svg          the drawn name in ink
 *   client/public/favicon.svg                 the Stub in the accent (the browser tab)
 *   client/public/favicon-32.png, favicon.ico the same at 32 px, and at 16, 32 and 48 px in one icon file
 *   client/public/apple-touch-icon.png        the app icon, 180 px: the Stub in ink on an orange square (the device rounds it)
 *   client/public/brand/logo-512.png          the app icon at 512 px (the structured data's logo)
 *   client/public/brand/email-mark-<date>.png      the email's mark and name, at twice the size the email shows them,
 *   client/public/brand/email-wordmark-<date>.png  under the dated names in `BRAND.emailMarkPath` / `emailWordmarkPath`
 *   client/public/brand/<BRAND.shareImagePath>     the link-preview card, 1200 by 630, and the same image under the older
 *   client/public/brand/og-card-2026-12-10.png etc. card names that pages already sent still point at
 * Its drawing is the assembly plate from `client/src/components/site/BenchArt.tsx`.
 *
 * The emails' own images under older names (`email-mark.png`, `email-wordmark.png`) are left as they are: emails already
 * sent point at them. A new name for the product needs new letters in `WORDMARK_GLYPHS`; the rest follows from `BRAND`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
// Node strips the types from these two plain modules when it imports them.
const { BRAND, BRAND_HOST } = await import(path.join(root, "client/src/data/brand.ts"));
const geometry = await import(path.join(root, "client/src/components/site/brandDrawing.ts"));
const { MARK_BOX, STUB_PATH, STUB_TILT, WORDMARK_GLYPHS, WORDMARK_WIDTH, WORDMARK_HEIGHT, LOCKUP_WORDMARK_X, LOCKUP_WORDMARK_Y,
  LOCKUP_WIDTH } = geometry;
const { ink, accent, paper } = BRAND.colors;
const publicDir = path.join(root, "client/public");
const out = (file) => path.join(publicDir, file);

// The card's words, as the home page says them (`HOME_TITLE`, `HOME_SEO_DESCRIPTION` and `FREE_FOR_EVERYONE` in
// client/src/lib/publicCopy.ts). Change them here when the home page's change.
const CARD_TITLE = "Post a job for robots.";
const CARD_LINE = "Describe one repetitive job. Companies that deploy AI robots can apply or send you their offer.";
const CARD_FREE = "Free for everyone.";
// The older card names; each gets the new card so nothing serves the old look.
const OLDER_CARDS = ["brand/og-card-2026-12-10b.png", "brand/og-card-2026-12-10.png", "brand/og-default.png"];

const stub = (fill) => `<path transform="${STUB_TILT}" fill-rule="evenodd" fill="${fill}" d="${STUB_PATH}"/>`;
const glyphs = (fill, x = 0, y = 0) => `<g fill="${fill}" transform="translate(${x} ${y})">`
  + WORDMARK_GLYPHS.map((glyph) => `<path transform="translate(${glyph.x} 0)" fill-rule="evenodd" d="${glyph.d}"/>`).join("") + "</g>";
const label = `role="img" aria-label="${BRAND.name}"`;
// The Stub reaches about one unit past its 120 box at each side: the files widen the box so nothing is clipped.
const markSvg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${MARK_BOX + 2} ${MARK_BOX + 2}" ${label}>${stub(fill)}</svg>\n`;
const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}" ${label}>${glyphs(ink)}</svg>\n`;
/** The app icon: the Stub in ink at 74% on a full orange square. */
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_BOX} ${MARK_BOX}" ${label}><rect width="${MARK_BOX}" height="${MARK_BOX}" fill="${accent}"/>`
  + `<g transform="translate(60 60) scale(0.74) translate(-60 -60)">${stub(ink)}</g></svg>`;
/** The lockup in a given window of its own units, for the email's two images. */
const lockupWindow = (x, width) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} -1 ${width} ${MARK_BOX + 2}">`
  + `<rect x="${x}" y="-1" width="${width}" height="${MARK_BOX + 2}" fill="#ffffff"/>${stub(accent)}${glyphs(ink, LOCKUP_WORDMARK_X, LOCKUP_WORDMARK_Y)}</svg>`;

const fontData = readFileSync(path.join(root, "client/src/assets/fonts/schibsted-grotesk-latin-wght-normal.woff2")).toString("base64");
// The assembly plate (a robot arm placing a carton on a roller conveyor), the drawing the site's pages carry, read from
// its component's markup string and coloured as the site colours it: ink lines, cream faces, sand sides, orange tape.
const benchArt = readFileSync(path.join(root, "client/src/components/site/BenchArt.tsx"), "utf8");
const plateMarkup = JSON.parse(benchArt.match(/const PLATE_MARKUP = ("(?:[^"\\]|\\.)*");/)[1]);
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const lockupSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${LOCKUP_WIDTH + 1} ${MARK_BOX + 2}" ${label}>${stub(accent)}`
  + `${glyphs(ink, LOCKUP_WORDMARK_X, LOCKUP_WORDMARK_Y)}</svg>`;
const cardHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Card"; src: url(data:font/woff2;base64,${fontData}) format("woff2"); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; background: #ffffff; font-family: "Card", sans-serif; color: ${ink}; -webkit-font-smoothing: antialiased; }
.card { display: grid; grid-template-columns: 676px 524px; width: 1200px; height: 630px; }
.words { display: flex; flex-direction: column; padding: 64px 56px 58px 72px; }
.logo { display: block; width: 232px; height: auto; }
h1 { margin-top: 74px; font-size: 76px; font-weight: 760; line-height: 0.98; letter-spacing: -0.06em; }
h1 span { color: ${accent}; }
p { margin-top: 26px; max-width: 520px; font-size: 25px; line-height: 1.4; letter-spacing: -0.01em; color: #5b5e5a; }
p b { color: ${ink}; font-weight: 700; }
.host { margin-top: auto; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
.picture { display: grid; place-items: center; background: ${BRAND.colors.mid}; }
.picture svg { display: block; width: 440px; height: auto; color: ${ink};
  --plate-sheet: ${paper}; --plate-shade: #e3decf; --plate-accent: ${accent}; }
</style></head><body><div class="card">
<div class="words">${lockupSvg.replace("<svg ", '<svg class="logo" ')}
<h1>${escapeHtml(CARD_TITLE.replace(/\.$/, "")).replace(" for ", "<br>for ")}${CARD_TITLE.endsWith(".") ? "<span>.</span>" : ""}</h1>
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
  writeFileSync(out("favicon.svg"), markSvg(accent));

  const tab = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await render(markSvg(accent), size, size, { transparent: true }) })));
  writeFileSync(out("favicon-32.png"), tab.find(({ size }) => size === 32).data);
  writeFileSync(out("favicon.ico"), ico(tab));
  writeFileSync(out("apple-touch-icon.png"), await render(iconSvg, 180, 180));
  writeFileSync(out("brand/logo-512.png"), await render(iconSvg, 512, 512));

  // The email's logo (server/utils/emailLayout.ts): the mark's box 36 px high, the name beside it, both on the card's
  // white so they read as one label in a dark mail client. The mark's image is the box widened by one unit each side
  // (122 units, 36 px); the name's image runs on from there to the lockup's end (430.4 units, 127 px). At 2x.
  const unit = 72 / (MARK_BOX + 2);
  writeFileSync(out(BRAND.emailMarkPath.slice(1)), await render(lockupWindow(-1, MARK_BOX + 2), 72, 72));
  writeFileSync(out(BRAND.emailWordmarkPath.slice(1)), await render(lockupWindow(MARK_BOX + 1, 254 / unit), 254, 72));

  const card = await render(cardHtml, 1200, 630, { html: true });
  for (const file of [BRAND.shareImagePath.slice(1), ...OLDER_CARDS]) writeFileSync(out(file), card);
} finally {
  await browser.close();
}
console.log("Wrote the logo files, icons, email images and share card under client/public.");
