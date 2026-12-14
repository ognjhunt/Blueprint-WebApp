#!/usr/bin/env node
/**
 * Writes the logo's geometry, `client/src/components/site/brandDrawing.ts`, from the brand module: the letters of
 * `BRAND.name` and the symbol `BRAND.mark` (client/src/data/brand.ts), taken from the identity sheet's letter table
 * (`glyphs.json`) and the symbols (`symbols.json`: the identity sheet's twelve, seven variations of the Stub, and three
 * from the Fullshift symbol sheet) beside this file. Those two files stay here, out of the client: the site ships only
 * the letters and the symbol it draws.
 *
 *   node scripts/brand/drawing.mjs           write brandDrawing.ts for the current BRAND.name and BRAND.mark, and
 *                                            brandMotion.ts beside it
 *   node scripts/brand/drawing.mjs --check   exit 1 if either file is not what this script writes
 *
 * `brandMotion.ts` is the home header's animation (`motion.mjs`, from `motion.json`): drawn for one name and symbol, so
 * for any other it holds none (`MOTION = null`) and says why in its comment.
 *
 * `set-brand.mjs` runs it when the name or the symbol changes; run it on its own after changing glyphs.json or
 * symbols.json, then `node scripts/brand/render-assets.mjs` for the image files.
 *
 * The lockup follows the sheets' rule: the symbol in its 120 box, scaled about the box's centre by its `lockupScale`
 * (else 1); the letters from x = 120 + its `lockupGap` (else 18) on y = 22; between two letters the gap in `kern` for
 * that pair, or 5; each letter advances by its width; the lockup is ceil(x + 4) wide. The browser tab's icons draw the
 * symbol's `small` drawing (else its markup); the app icon draws it in `appIconFill` at `appIconScale` (else ink at 0.74)
 * on the orange square. A letter's `accent` part (the dot of an i or a j) is drawn in the accent wherever the name is.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// motion.mjs uses this module's helpers only inside its functions, so the two can import each other.
import { MOTION_FILE, motionProblem, motionSource } from "./motion.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, "../..");
export const DRAWING_FILE = "client/src/components/site/brandDrawing.ts";
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(here, file), "utf8"));
export const GLYPHS = readJson("glyphs.json");
export const SYMBOLS = readJson("symbols.json").symbols;

export const MARK_BOX = 120;
/** What a symbol without its own values gets: the identity sheet's lockup and app icon. */
const SYMBOL_DEFAULTS = { lockupScale: 1, lockupGap: 18, appIconFill: "ink", appIconScale: 0.74 };
const SYMBOL_FIELDS = ["name", "note", "markup", "small", ...Object.keys(SYMBOL_DEFAULTS)];
const LOCKUP_WORDMARK_Y = 22;
const EMAIL_LOGO_HEIGHT = 36;
const round = (value) => Math.round(value * 1000) / 1000;

/** The characters of a name the letter table cannot draw, each once, in order. */
export function missingCharacters(name) {
  return [...new Set([...name].filter((char) => !Object.hasOwn(GLYPHS.chars, char)))];
}

/** Why a name cannot be the product's name, or undefined if it can. */
export function nameProblem(name) {
  if (typeof name !== "string" || name.trim() === "") return "the name is empty";
  const missing = missingCharacters(name);
  if (missing.length) {
    return `the letter table (scripts/brand/glyphs.json) has no drawing for ${missing.map((c) => JSON.stringify(c)).join(", ")}; `
      + `it draws A-Z, a-z, 0-9, space and ${[..."!&'+-.?"].join(" ")}`;
  }
  if (name !== name.trim() || /\s{2}/.test(name)) return "the name starts or ends with a space, or has two spaces in a row";
  if (!/^\p{Lu}/u.test(name)) return "the name must start with a capital letter: the rename finds the name by its capitalised spelling";
  if (!/[\p{L}\p{N}]$/u.test(name)) return "the name must end with a letter or a digit: the rename finds the name as a whole word";
  if (name.includes("'")) return "the name has an apostrophe, which would end the quoted strings the name is written into";
  if (name.includes("&")) return "the name has an ampersand, which pages and emails write as &amp;, so the name would not read the same everywhere";
  return undefined;
}

/** Why a symbol id is not one in symbols.json, or undefined if it is. */
export function markProblem(mark) {
  if (Object.hasOwn(SYMBOLS, mark)) return undefined;
  return `there is no symbol ${JSON.stringify(mark)} in scripts/brand/symbols.json; the symbols are ${Object.keys(SYMBOLS).join(", ")}`;
}

/** Why a symbol's entry in symbols.json cannot be drawn, or undefined if it can. */
export function symbolProblem(symbol) {
  const stray = Object.keys(symbol).filter((key) => !SYMBOL_FIELDS.includes(key));
  if (stray.length) return `unexpected ${stray.join(", ")}: a symbol has ${SYMBOL_FIELDS.join(", ")}`;
  for (const key of ["name", "note", "markup"]) if (typeof symbol[key] !== "string" || !symbol[key]) return `${key} is missing`;
  if (symbol.small !== undefined && typeof symbol.small !== "string") return "small must be markup";
  const { lockupScale, lockupGap, appIconFill, appIconScale } = { ...SYMBOL_DEFAULTS, ...symbol };
  if (!(lockupScale > 0 && lockupScale <= 1)) return "lockupScale must be more than 0 and at most 1";
  if (!(lockupGap >= 0 && lockupGap <= 60)) return "lockupGap must be from 0 to 60 units";
  if (!["ink", "white"].includes(appIconFill)) return "appIconFill must be ink or white";
  if (!(appIconScale > 0 && appIconScale <= 1)) return "appIconScale must be more than 0 and at most 1";
  return undefined;
}

/** A symbol's lockup and app-icon values, its own or the defaults. */
export function symbolValues(mark) {
  const { lockupScale, lockupGap, appIconFill, appIconScale } = { ...SYMBOL_DEFAULTS, ...SYMBOLS[mark] };
  return { lockupScale, lockupGap, appIconFill, appIconScale };
}

/** The name's letters placed by the sheet's rule: each letter's x from the start of the wordmark, and the width. */
export function layoutWordmark(name) {
  const problem = nameProblem(name);
  if (problem) throw new Error(`Cannot draw ${JSON.stringify(name)}: ${problem}.`);
  const letters = [];
  let x = 0;
  [...name].forEach((char, index, chars) => {
    if (index > 0) x += GLYPHS.kern[chars[index - 1] + char] ?? GLYPHS.gap;
    letters.push({ char, x: round(x) });
    x += GLYPHS.chars[char].advance;
  });
  return { letters, width: round(x) };
}

/** The affine matrix [a, b, c, d, e, f] of an SVG transform list made of translate, scale and rotate. */
export function matrixOf(transform = "") {
  let m = [1, 0, 0, 1, 0, 0];
  const times = (n) => { m = [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]; };
  for (const [, op, list] of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = list.trim().split(/[\s,]+/).map(Number);
    if (op === "translate") times([1, 0, 0, 1, v[0], v[1] ?? 0]);
    else if (op === "scale") times([v[0], 0, 0, v[1] ?? v[0], 0, 0]);
    else if (op === "rotate") {
      const r = (v[0] * Math.PI) / 180;
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
      times([1, 0, 0, 1, cx, cy]);
      times([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]);
      times([1, 0, 0, 1, -cx, -cy]);
    } else throw new Error(`Unexpected transform ${op} in the letter table.`);
  }
  return m;
}

/**
 * How far a letter's ink can reach above and below its box: every point of its path, control points included (so a
 * little generous), through its transform and widened by half its stroke; the accent part, if the letter has one,
 * counts as ink too. The letter table's paths use only absolute M, L, H, V, Q and Z.
 */
export function inkExtent(glyph) {
  if (!glyph.d) return { top: 0, bottom: 0 };
  const m = matrixOf(glyph.transform);
  const pad = glyph.stroke ? (glyph.stroke / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) : 0;
  let top = Infinity;
  let bottom = -Infinity;
  let x = 0;
  let y = 0;
  const take = (px, py) => { const ty = m[1] * px + m[3] * py + m[5]; top = Math.min(top, ty - pad); bottom = Math.max(bottom, ty + pad); };
  for (const [, command, list] of `${glyph.d}${glyph.accent ?? ""}`.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = list.trim() ? list.trim().split(/[\s,]+/).map(Number) : [];
    if (command === "M" || command === "L" || command === "Q") for (let i = 0; i < v.length; i += 2) { [x, y] = [v[i], v[i + 1]]; take(x, y); }
    else if (command === "H") for (const value of v) { x = value; take(x, y); }
    else if (command === "V") for (const value of v) { y = value; take(x, y); }
    else if (command !== "Z") throw new Error(`Unexpected path command ${command} in the letter table.`);
  }
  return { top, bottom };
}

/** The drawn letters of a name, as the drawing file holds them: x, path, and the letter's transform, stroke and accent part. */
export function wordmarkGlyphs(name) {
  return layoutWordmark(name).letters.filter(({ char }) => GLYPHS.chars[char].d).map(({ char, x }) => {
    const { d, transform, stroke, accent } = GLYPHS.chars[char];
    return Object.fromEntries(Object.entries({ x, d, transform, stroke, accent }).filter(([, value]) => value !== undefined));
  });
}

/** One element of a symbol's markup, as the drawing file holds it. Paths are filled evenodd. */
const SHAPE_ATTRIBUTES = { g: ["transform"], path: ["transform", "fill-rule", "d"], circle: ["transform", "cx", "cy", "r"],
  rect: ["transform", "x", "y", "width", "height", "rx"] };

/** The sheet's markup of a symbol as a tree of plain objects, with groups that do nothing folded away. */
export function parseSymbol(markup) {
  const rootNode = { tag: "root", children: [] };
  const stack = [rootNode];
  let at = 0;
  for (const match of markup.matchAll(/<(\/?)(\w+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (markup.slice(at, match.index).trim()) throw new Error(`Unexpected text in a symbol: ${markup.slice(at, match.index)}`);
    at = match.index + match[0].length;
    const [, closing, tag, attributeText, selfClosing] = match;
    if (closing) {
      if (stack.pop().tag !== tag) throw new Error(`Unbalanced </${tag}> in a symbol.`);
      continue;
    }
    if (!SHAPE_ATTRIBUTES[tag]) throw new Error(`Unexpected <${tag}> in a symbol: the drawing holds g, path, circle and rect.`);
    const node = { tag };
    for (const [, name, value] of attributeText.matchAll(/([\w-]+)="([^"]*)"/g)) {
      if (!SHAPE_ATTRIBUTES[tag].includes(name)) throw new Error(`Unexpected attribute ${name} on <${tag}> in a symbol.`);
      if (name === "fill-rule") { if (value !== "evenodd") throw new Error("A symbol's path must be filled evenodd."); continue; }
      node[name] = name === "transform" || name === "d" ? value.trim() : Number(value);
    }
    if (tag === "path" && !node.d) throw new Error("A symbol's path has no d.");
    stack.at(-1).children.push(node);
    if (tag === "g") { node.children = []; if (!selfClosing) stack.push(node); }
  }
  if (stack.length !== 1 || markup.slice(at).trim()) throw new Error("A symbol's markup is not balanced.");
  return simplify(rootNode.children);
}

/** A group that does not move anything gives way to its children; a group of one passes its transform to it. */
function simplify(shapes) {
  return shapes.flatMap((shape) => {
    if (shape.tag !== "g") return [shape];
    const children = simplify(shape.children);
    const transform = /^rotate\(0(?: [\d.-]+ [\d.-]+)?\)$/.test(shape.transform ?? "") ? undefined : shape.transform;
    if (!transform) return children;
    if (children.length === 1) {
      const [child] = children;
      return [{ ...child, transform: child.transform ? `${transform} ${child.transform}` : transform }];
    }
    return [{ tag: "g", transform, children }];
  });
}

/** A paragraph of a block comment, its lines no longer than 120 characters. */
function commentParagraph(text) {
  const lines = [];
  let line = " *";
  for (const word of text.split(" ")) {
    if (line.length + 1 + word.length > 120) { lines.push(line); line = " *"; }
    line += ` ${word}`;
  }
  return [...lines, line].join("\n");
}

/** A shape as one line of TypeScript, its keys in a fixed order. */
function shapeLiteral(shape) {
  const order = ["tag", "transform", "d", "cx", "cy", "r", "x", "y", "width", "height", "rx"];
  const parts = order.filter((key) => shape[key] !== undefined).map((key) => `${key}: ${JSON.stringify(shape[key])}`);
  if (shape.children) parts.push(`children: [${shape.children.map(shapeLiteral).join(", ")}]`);
  return `{ ${parts.join(", ")} }`;
}

/** The whole of brandDrawing.ts for a name and a symbol. */
export function drawingSource({ name, mark }) {
  const problem = nameProblem(name) ?? markProblem(mark);
  if (problem) throw new Error(problem);
  const symbol = SYMBOLS[mark];
  const symbolIssue = symbolProblem(symbol);
  if (symbolIssue) throw new Error(`The symbol ${mark} in scripts/brand/symbols.json: ${symbolIssue}.`);
  const { lockupScale, lockupGap, appIconFill, appIconScale } = symbolValues(mark);
  const shapes = parseSymbol(symbol.markup);
  const smallShapes = symbol.small === undefined ? undefined : parseSymbol(symbol.small);
  const shift = round(MARK_BOX / 2 - (MARK_BOX / 2) * lockupScale);
  const markTransform = lockupScale === 1 ? undefined : `translate(${shift} ${shift}) scale(${lockupScale})`;
  const { letters, width } = layoutWordmark(name);
  const height = GLYPHS.letterHeight;
  let top = 0;
  let bottom = height;
  for (const { char } of letters) {
    const ink = inkExtent(GLYPHS.chars[char]);
    top = Math.min(top, Math.floor(ink.top));
    bottom = Math.max(bottom, Math.ceil(ink.bottom));
  }
  const wordmarkX = MARK_BOX + lockupGap;
  const lockupWidth = Math.ceil(wordmarkX + width + 4);
  const emailWordmarkWidth = Math.round(((lockupWidth - MARK_BOX - 1) * EMAIL_LOGO_HEIGHT) / (MARK_BOX + 2));
  const glyphLines = wordmarkGlyphs(name).map((glyph) => {
    const parts = [`x: ${glyph.x}`, `d: ${JSON.stringify(glyph.d)}`];
    if (glyph.transform) parts.push(`transform: ${JSON.stringify(glyph.transform)}`);
    if (glyph.stroke) parts.push(`stroke: ${glyph.stroke}`);
    if (glyph.accent) parts.push(`accent: ${JSON.stringify(glyph.accent)}`);
    return `  { ${parts.join(", ")} },`;
  });
  return `/**
 * The logo's geometry. WRITTEN BY \`node scripts/brand/drawing.mjs\`: do not edit it by hand. It holds the letters of
 * \`BRAND.name\` and the symbol \`BRAND.mark\` (client/src/data/brand.ts), drawn from the identity sheet's letter table and
 * symbols in scripts/brand/. To change the name or the symbol, run \`node scripts/brand/set-brand.mjs\`; to change a
 * letter or a symbol, change glyphs.json or symbols.json there and run drawing.mjs. A test fails when this file is not
 * what the script writes (scripts/brand/brand-drawing.test.ts).
 *
 * The header's inline logo (\`BrandLogo\`) draws from it, and \`scripts/brand/render-assets.mjs\` writes every logo file,
 * icon and email image from it.
 *
${commentParagraph(`Symbol: ${symbol.name} (\`${mark}\`), drawn in a ${MARK_BOX} by ${MARK_BOX} box. ${symbol.note} It may reach a unit `
  + "past the box: draw it with overflow visible, or in the box widened by one unit each side. "
  + (smallShapes ? "It has a simpler drawing for 24 px and under, which the browser tab's icons use. " : "")
  + `In the lockup it is drawn at ${lockupScale} of its box, about the box's centre. The app icon draws it in `
  + `${appIconFill} with its box at ${appIconScale} of the orange square.`)}
 *
${commentParagraph(`Wordmark: ${letters.length} drawn letters, ${height} units tall with the baseline at 76. In the lockup the wordmark `
  + `starts ${lockupGap} units after the mark's box (${round(lockupGap / MARK_BOX)} of it) and its letters run from ${LOCKUP_WORDMARK_Y} to `
  + `${LOCKUP_WORDMARK_Y + height} inside it, so a wordmark drawn on its own is ${height}/${MARK_BOX} of the mark's box high, centred on it.`)}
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
 * letter with \`stroke\` is drawn from the font's outline: filled nonzero and stroked that wide in the fill's colour,
 * round joins. Every other letter is filled evenodd. \`accent\`, if the letter has one (the dot of an i or a j), is a part
 * of it drawn the same way in the accent colour, not the letters' colour.
 */
export type WordmarkGlyph = { readonly x: number; readonly d: string; readonly transform?: string; readonly stroke?: number;
  readonly accent?: string };

export const MARK_BOX = ${MARK_BOX};
/** The symbol, in its ${MARK_BOX} by ${MARK_BOX} box. */
export const MARK_SHAPES: readonly MarkShape[] = [
${shapes.map((shape) => `  ${shapeLiteral(shape)},`).join("\n")}
];
/** The symbol as the browser tab's icons draw it, at 24 px and under${smallShapes ? ": a simpler drawing in the same box" : ""}. */
${smallShapes ? `export const MARK_SMALL_SHAPES: readonly MarkShape[] = [
${smallShapes.map((shape) => `  ${shapeLiteral(shape)},`).join("\n")}
];` : "export const MARK_SMALL_SHAPES: readonly MarkShape[] = MARK_SHAPES;"}

/** The wordmark's letters, on a baseline at 76 in a box ${height} high. */
export const WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
${glyphLines.join("\n")}
];
export const WORDMARK_WIDTH = ${width};
export const WORDMARK_HEIGHT = ${height};
/** How far the letters' ink may reach, from the top of the wordmark's box: past 0 or ${height} only for an accent or a descender. */
export const WORDMARK_INK = { top: ${top}, bottom: ${bottom} } as const;

/**
 * The lockup: the mark's box, the gap, then the wordmark, its letters from ${LOCKUP_WORDMARK_Y} to ${LOCKUP_WORDMARK_Y + height} of the box.
 * In its box the symbol is drawn at LOCKUP_MARK_SCALE about the box's centre: through LOCKUP_MARK_TRANSFORM, if it has one.
 */
export const LOCKUP_MARK_SCALE = ${lockupScale};
export const LOCKUP_MARK_TRANSFORM: string | undefined = ${markTransform ? JSON.stringify(markTransform) : "undefined"};
export const LOCKUP_GAP = ${lockupGap};
export const LOCKUP_WORDMARK_X = MARK_BOX + LOCKUP_GAP;
export const LOCKUP_WORDMARK_Y = ${LOCKUP_WORDMARK_Y};
/** The letters end at ${round(wordmarkX + width)}; the lockup keeps at least 4 units after them. */
export const LOCKUP_WIDTH = ${lockupWidth};

/**
 * The email's logo (server/utils/emailLayout.ts), in CSS pixels: the mark's image is the box widened by one unit each
 * side, ${EMAIL_LOGO_HEIGHT} px square; the name's image runs on from there to the lockup's end, ${EMAIL_LOGO_HEIGHT} px high.
 */
export const EMAIL_LOGO_HEIGHT = ${EMAIL_LOGO_HEIGHT};
export const EMAIL_WORDMARK_WIDTH = ${emailWordmarkWidth};

/** The app icon: the symbol in ink or white, its box at APP_ICON_SCALE of the orange square, about the centre. */
export const APP_ICON_FILL: "ink" | "white" = ${JSON.stringify(appIconFill)};
export const APP_ICON_SCALE = ${appIconScale};
`;
}

/** BRAND.name and BRAND.mark as brand.ts has them now. */
export async function currentBrand() {
  const href = pathToFileURL(path.join(root, "client/src/data/brand.ts")).href;
  const { BRAND } = await import(`${href}?at=${Date.now()}`);
  return { name: BRAND.name, mark: BRAND.mark };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const brand = await currentBrand();
  const problem = nameProblem(brand.name) ?? markProblem(brand.mark);
  if (problem) {
    console.error(`client/src/data/brand.ts: ${problem}.`);
    process.exit(1);
  }
  const files = [[DRAWING_FILE, drawingSource(brand)], [MOTION_FILE, motionSource(brand)]];
  if (process.argv.includes("--check")) {
    const stale = files.filter(([file, source]) => !fs.existsSync(path.join(root, file)) || fs.readFileSync(path.join(root, file), "utf8") !== source);
    for (const [file] of files) {
      const same = !stale.some(([other]) => other === file);
      console.log(same ? `${file} is what drawing.mjs writes.` : `${file} is not what drawing.mjs writes: run node scripts/brand/drawing.mjs.`);
    }
    process.exit(stale.length ? 1 : 0);
  }
  for (const [file, source] of files) fs.writeFileSync(path.join(root, file), source);
  console.log(`Wrote ${DRAWING_FILE}: "${brand.name}" with the symbol ${brand.mark}.`);
  const off = motionProblem(brand);
  console.log(off ? `Wrote ${MOTION_FILE}: no animation (${off}).` : `Wrote ${MOTION_FILE}: the header's animation for "${brand.name}".`);
}
