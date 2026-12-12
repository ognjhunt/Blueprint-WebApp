// @vitest-environment node
/**
 * The web font faces declared in client/index.html. scripts/fonts/subset-schibsted.py splits Schibsted Grotesk's latin
 * file into a core file (ASCII and the few other characters our own pages show) and a rest file, so a page downloads
 * the rest file only when it shows one of its characters. This pins that the two faces cover exactly the latin face
 * they replace, that the core face covers what our pages show, and that each file holds exactly the source's
 * characters in its face's range (read from the woff2 files' cmap tables).
 */
import fs from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const FONTS = "client/src/assets/fonts";
const SOURCE = "schibsted-grotesk-latin-wght-normal.woff2";
const LATIN_EXT = "schibsted-grotesk-latin-ext-wght-normal.woff2";
const CORE = "schibsted-grotesk-latin-core-wght-normal.woff2";
const REST = "schibsted-grotesk-latin-rest-wght-normal.woff2";

/** The latin face's unicode-range in @fontsource-variable/schibsted-grotesk 5.3.1, as client/index.html declared it. */
const LATIN_RANGE = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,"
  + "U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
/** The latin-ext face's, unchanged. */
const LATIN_EXT_RANGE = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,"
  + "U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

/** The non-ASCII characters of the latin face that our own pages show (2026-12-12), and where. */
const SITE_CHARACTERS: ReadonlyArray<[string, string]> = [
  ["©", "the footer of every page; © OpenStreetMap"],
  ["°", "the success thresholds on a site's job page (server/utils/websiteOwnerSuccessConfirmation.ts)"],
  ["·", "separators across the site and the server's job pages; CSS content on /jobs"],
  ["×", "the example job on /post (16 × 12 × 10 inches); final terms"],
  ["é", "Café on /jobs and the example jobs"],
  ["–", "ranges in the job forms (2–10 kg)"],
  ["—", "sentences across the site"],
  ["’", "&rsquo; across the site"],
  ["“", "quotations; /privacy, /terms"],
  ["”", "quotations; /privacy, /terms"],
  ["…", "Loading… and Saving…"],
  ["‹", "Back links"],
  ["›", "menu and link arrows"],
  ["−", "the open marker of every fold (CSS content \\2212)"],
];

const REGENERATE = "Rerun scripts/fonts/subset-schibsted.py (its header has the command) and copy the two unicode-range "
  + "values it prints into client/index.html.";

function parseRange(value: string): Set<number> {
  const points = new Set<number>();
  for (const part of value.split(",")) {
    const [low, high = low] = part.trim().replace(/^U\+/, "").split("-");
    for (let point = parseInt(low, 16); point <= parseInt(high, 16); point++) points.add(point);
  }
  return points;
}

const hex = (points: Iterable<number>) => [...points].sort((a, b) => a - b).map(point => `U+${point.toString(16).toUpperCase().padStart(4, "0")}`);
const intersection = (a: Set<number>, b: Set<number>) => new Set([...a].filter(point => b.has(point)));

type Face = Record<string, string>;

function declaredFaces(): Face[] {
  const html = fs.readFileSync(path.join(ROOT, "client/index.html"), "utf8");
  return [...html.matchAll(/@font-face\{([^}]*)\}/g)].map(match => Object.fromEntries(match[1].split(";").filter(Boolean)
    .map(declaration => [declaration.slice(0, declaration.indexOf(":")), declaration.slice(declaration.indexOf(":") + 1)])));
}

const fileOf = (face: Face) => face.src.match(/fonts\/([^)]+)\)/)?.[1];

/** WOFF2 known table tags, in the order of their index in a table directory entry's flags. */
const WOFF2_TAGS = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep",
  "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS",
  "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln",
  "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf",
  "Silf", "Glat", "Gloc", "Feat", "Sill"];

/** The characters a woff2 file maps to a glyph, from its Unicode BMP (format 4) cmap subtable. */
function woff2Characters(file: string): Set<number> {
  const data = fs.readFileSync(path.join(ROOT, FONTS, file));
  if (data.toString("latin1", 0, 4) !== "wOF2" || data.readUInt32BE(4) !== 0x00010000) throw new Error(`${file} is not a woff2 TrueType font`);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = data[at++];
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error(`${file}: a table length is not a valid UIntBase128`);
  };
  const tables: Array<{ tag: string; length: number }> = [];
  for (let i = 0; i < data.readUInt16BE(12); i++) {
    const flags = data[at++];
    let tag = WOFF2_TAGS[flags & 0x3f];
    if ((flags & 0x3f) === 0x3f) { tag = data.toString("latin1", at, at + 4); at += 4; }
    const version = flags >> 6;
    const origLength = base128();
    // glyf and loca are transformed unless their version is 3; every other table only when its version is not 0.
    const transformed = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
    tables.push({ tag, length: transformed ? base128() : origLength });
  }
  const stream = brotliDecompressSync(data.subarray(at, at + data.readUInt32BE(20)));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === "cmap") return cmapCharacters(file, stream.subarray(offset, offset + table.length));
    offset += table.length;
  }
  throw new Error(`${file} has no cmap table`);
}

function cmapCharacters(file: string, cmap: Buffer): Set<number> {
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const table = cmap.readUInt32BE(8 + i * 8);
    if (!(platform === 3 && encoding === 1) || cmap.readUInt16BE(table) !== 4) continue;
    const segments2 = cmap.readUInt16BE(table + 6);
    const ends = table + 14;
    const starts = ends + segments2 + 2;
    const deltas = starts + segments2;
    const rangeOffsets = deltas + segments2;
    const chars = new Set<number>();
    for (let s = 0; s < segments2; s += 2) {
      const start = cmap.readUInt16BE(starts + s);
      const end = cmap.readUInt16BE(ends + s);
      const delta = cmap.readInt16BE(deltas + s);
      const rangeOffset = cmap.readUInt16BE(rangeOffsets + s);
      for (let char = start; char <= end && char !== 0xffff; char++) {
        const raw = rangeOffset === 0 ? char : cmap.readUInt16BE(rangeOffsets + s + rangeOffset + (char - start) * 2);
        if (rangeOffset !== 0 && raw === 0) continue;
        if (((raw + delta) & 0xffff) !== 0) chars.add(char);
      }
    }
    return chars;
  }
  throw new Error(`${file} has no Windows Unicode BMP (3, 1) format 4 cmap subtable`);
}

describe("the web font faces in client/index.html", () => {
  const faces = declaredFaces();
  const byFile = new Map(faces.map(face => [fileOf(face), face]));
  const core = parseRange(byFile.get(CORE)?.["unicode-range"] ?? "");
  const rest = parseRange(byFile.get(REST)?.["unicode-range"] ?? "");
  const latin = parseRange(LATIN_RANGE);

  it("declares latin-ext, then the core and rest latin faces, all with the same family, style, weights and display", () => {
    expect(faces.map(fileOf), "The faces are latin-ext first, then the latin core and rest: a face declared later is tried "
      + "first where unicode-ranges overlap (U+0304, U+0308, U+0329), and the latin faces won there before the split.")
      .toEqual([LATIN_EXT, CORE, REST]);
    for (const face of faces) {
      const { src, "unicode-range": _range, ...descriptors } = face;
      expect(descriptors, `${fileOf(face)}: the faces differ only in their file and unicode-range`).toEqual({
        "font-family": "\"Schibsted Grotesk\"", "font-style": "normal", "font-display": "swap", "font-weight": "400 900" });
      expect(src).toBe(`url(/src/assets/fonts/${fileOf(face)}) format("woff2")`);
    }
    expect(byFile.get(LATIN_EXT)?.["unicode-range"], "The latin-ext face is served as the package declares it.").toBe(LATIN_EXT_RANGE);
  });

  it("splits the package's latin range exactly between the core and rest faces", () => {
    expect(hex(intersection(core, rest)), `The core and rest ranges overlap. ${REGENERATE}`).toEqual([]);
    expect(hex(new Set([...core, ...rest])), `The core and rest ranges together must be the latin range the package declares. ${REGENERATE}`)
      .toEqual(hex(latin));
  });

  it("puts every ASCII character and every non-ASCII character our pages show in the core face", () => {
    const missing = SITE_CHARACTERS.filter(([char]) => !core.has(char.codePointAt(0)!));
    expect(missing.map(([char, where]) => `${char} (${where})`), "A character our own pages show is not in the core face, so "
      + "every page that shows it also downloads the rest file. Add it to SITE_CHARACTERS in scripts/fonts/subset-schibsted.py "
      + `and here. ${REGENERATE}`).toEqual([]);
    expect(hex([...Array(0x7f - 0x20).keys()].map(i => 0x20 + i).filter(point => !core.has(point)))).toEqual([]);
  });

  it("each file holds exactly the source's characters in its face's range", () => {
    const source = intersection(woff2Characters(SOURCE), latin);
    const coreFile = woff2Characters(CORE);
    const restFile = woff2Characters(REST);
    expect(hex(coreFile), `${CORE} does not match its range in client/index.html. ${REGENERATE}`).toEqual(hex(intersection(source, core)));
    expect(hex(restFile), `${REST} does not match its range in client/index.html. ${REGENERATE}`).toEqual(hex(intersection(source, rest)));
    expect(SITE_CHARACTERS.filter(([char]) => !coreFile.has(char.codePointAt(0)!)).map(([char]) => char)).toEqual([]);
    // The rest range holds only characters the rest file has: a code point the source lacks never downloads it.
    expect(hex([...rest].filter(point => !restFile.has(point)))).toEqual([]);
  });
});
