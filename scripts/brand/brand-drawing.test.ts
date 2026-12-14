// @vitest-environment node
/**
 * The logo follows the brand module. `client/src/components/site/brandDrawing.ts` is written by
 * `scripts/brand/drawing.mjs` from `BRAND.name` and `BRAND.mark`; the lockup follows the identity sheet's rule; and
 * `set-brand.mjs` refuses what it cannot draw before it changes anything.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND } from "../../client/src/data/brand";
import { DRAWING_FILE, GLYPHS, SYMBOLS, drawingSource, layoutWordmark, markProblem, nameProblem, parseSymbol,
  symbolProblem, inkExtent, wordmarkGlyphs } from "./drawing.mjs";

const root = path.resolve(import.meta.dirname, "../..");

describe("brandDrawing.ts", () => {
  it("is what drawing.mjs writes for BRAND.name and BRAND.mark", () => {
    const written = fs.readFileSync(path.join(root, DRAWING_FILE), "utf8");
    const expected = drawingSource({ name: BRAND.name, mark: BRAND.mark });
    expect(written === expected, `${DRAWING_FILE} is not the drawing of "${BRAND.name}" with the symbol ${BRAND.mark}. It is `
      + "written, not edited: to change the name or the symbol run `node scripts/brand/set-brand.mjs --name <NewName> "
      + "--mark <symbol id>`; after changing scripts/brand/glyphs.json or symbols.json run `node scripts/brand/drawing.mjs` "
      + "and then `node scripts/brand/render-assets.mjs`.").toBe(true);
  });

  it("names no product and no symbol in its exports", () => {
    const written = fs.readFileSync(path.join(root, DRAWING_FILE), "utf8");
    const exported = [...written.matchAll(/^export (?:const|type) (\w+)/gm)].map(match => match[1]);
    expect(exported).toContain("MARK_SHAPES");
    for (const symbol of Object.values(SYMBOLS) as Array<{ name: string }>) {
      for (const word of symbol.name.toUpperCase().split(/\s+/)) expect(exported.join(" ")).not.toMatch(new RegExp(`\\b${word}_|_${word}\\b`));
    }
    for (const name of [BRAND.name, ...BRAND.previousNames]) expect(exported.join(" ").toLowerCase()).not.toContain(name.toLowerCase());
  });
});

describe("the sheet's lockup rule", () => {
  it("places the letters of Mechlist where the sheet does", () => {
    const { letters, width } = layoutWordmark("Mechlist");
    expect(letters.map((letter: { x: number }) => letter.x)).toEqual([0, 89, 151, 211, 271, 295, 317, 371.4]);
    expect(width).toBe(408.4);
    expect(drawingSource({ name: "Mechlist", mark: "stub" })).toContain("export const LOCKUP_WIDTH = 551;");
  });

  it("places the letters of Fullshift where the Fullshift symbol sheet does", () => {
    const { letters, width } = layoutWordmark("Fullshift");
    expect(letters.map((letter: { x: number }) => letter.x)).toEqual([0, 62, 122, 146, 168.5, 225, 285, 307, 348]);
    expect(width).toBe(385);
  });

  it("uses the default gap of 5 where the sheet has no kerning for a pair, and each letter's advance", () => {
    expect(GLYPHS.kern.RM).toBeUndefined();
    const { letters, width } = layoutWordmark("RM");
    expect(letters.map((letter: { x: number }) => letter.x)).toEqual([0, GLYPHS.chars.R.advance + 5]);
    expect(width).toBe(GLYPHS.chars.R.advance + 5 + GLYPHS.chars.M.advance);
    const kerned = layoutWordmark("Ta");
    expect(kerned.letters[1].x).toBe(GLYPHS.chars.T.advance + GLYPHS.kern.Ta);
  });

  it("draws every symbol on the sheet and every name of its letters", () => {
    for (const mark of Object.keys(SYMBOLS)) {
      const source = drawingSource({ name: "Runlist", mark });
      expect(source, mark).toContain("export const MARK_SHAPES");
      expect(parseSymbol(SYMBOLS[mark].markup).length, mark).toBeGreaterThan(0);
    }
    expect(drawingSource({ name: "Jiggy Bots 2", mark: "hard-hat" })).toMatch(/WORDMARK_INK = \{ top: -?\d+, bottom: (\d+) \}/);
  });

  it("folds the sheet's Stub's tilt into its one path, and keeps a tilted group of several shapes whole", () => {
    expect(parseSymbol(SYMBOLS.stub.markup)).toEqual([{ tag: "path", transform: "rotate(-12 60 60)", d: expect.stringMatching(/^M15 22H105/) }]);
    // The Stub with bigger eyes and an antenna: the ticket, the antenna's stem and its ball, all under one tilt.
    expect(parseSymbol(SYMBOLS["stub-eyes-antenna"].markup)).toEqual([{ tag: "g", transform: "rotate(-12 60 60)", children: [
      { tag: "path", d: expect.stringMatching(/^M15 22H105/) }, { tag: "rect", x: 57, y: 8, width: 6, height: 16 }, { tag: "circle", cx: 60, cy: 8, r: 7 }] }]);
    const relay = parseSymbol(SYMBOLS.relay.markup);
    expect(relay.map((shape: { tag: string }) => shape.tag)).toEqual(["path", "path", "circle", "circle"]);
    const clasp = parseSymbol(SYMBOLS.clasp.markup);
    expect(clasp).toHaveLength(1);
    expect(clasp[0]).toMatchObject({ tag: "g", transform: "translate(10 10) scale(0.8333) rotate(-35 60 60)" });
  });
});

describe("the dot drawn in the accent", () => {
  type Glyph = { x: number; d: string; accent?: string };
  it("splits the dot of i and j into the accent part, keeping each letter's advance, drawing and ink", () => {
    expect(GLYPHS.chars.i.advance).toBe(18);
    expect(GLYPHS.chars.j.advance).toBe(31.979);
    expect(GLYPHS.chars.i.d + GLYPHS.chars.i.accent).toBe("M0 18H18V76H0ZM0 0H18V9L14 13H0Z");
    expect(GLYPHS.chars.i.accent).toBe("M0 0H18V9L14 13H0Z");
    expect(GLYPHS.chars.j.accent).toMatch(/^M139 573Q.*Z$/);
    expect(GLYPHS.chars.j.d).toMatch(/^M-29 -220V.*Z$/);
    expect(GLYPHS.chars.j.d).not.toContain("M139");
    for (const char of ["i", "j"]) {
      const glyph = GLYPHS.chars[char];
      expect(inkExtent(glyph), char).toEqual(inkExtent({ ...glyph, accent: undefined, d: glyph.d + glyph.accent }));
    }
    expect(inkExtent(GLYPHS.chars.j).bottom).toBeGreaterThan(77);
    expect(Object.entries(GLYPHS.chars).filter(([, glyph]) => (glyph as { accent?: string }).accent).map(([char]) => char)).toEqual(["i", "j"]);
  });

  it("gives Fullshift one accent part, the dot of its i, at x 285 and from 0 to 13 of the wordmark", () => {
    const accents = (wordmarkGlyphs("Fullshift") as Glyph[]).filter((glyph) => glyph.accent);
    expect(accents).toHaveLength(1);
    expect(accents[0].x).toBe(285);
    expect(inkExtent({ d: accents[0].accent })).toEqual({ top: 0, bottom: 13 });
    expect(drawingSource({ name: "Fullshift", mark: "twin" })).toContain('{ x: 285, d: "M0 18H18V76H0Z", accent: "M0 0H18V9L14 13H0Z" },');
  });

  it("gives Mechlist its dot without moving a letter, and a name without i or j none", () => {
    const mechlist = wordmarkGlyphs("Mechlist") as Glyph[];
    expect(mechlist.map((glyph) => glyph.x)).toEqual([0, 89, 151, 211, 271, 295, 317, 371.4]);
    expect(mechlist.filter((glyph) => glyph.accent).map((glyph) => glyph.x)).toEqual([295]);
    expect((wordmarkGlyphs("Runway 2") as Glyph[]).some((glyph) => glyph.accent)).toBe(false);
    expect((wordmarkGlyphs("Jiggy Bots") as Glyph[]).filter((glyph) => glyph.accent)).toHaveLength(1);
  });
});

describe("a symbol's own lockup, small drawing and app icon", () => {
  const constant = (source: string, name: string) => source.match(new RegExp(`^export const ${name}(?:: [^=]+)? = (.+);$`, "m"))?.[1];

  it("carries the Fullshift symbols' values (the sheet's three and Twin) through to the drawing", () => {
    const expected = { "first-pick": 0.95, "day-night": 0.9, "worker-bee": 0.96, twin: 0.96 } as Record<string, number>;
    for (const [mark, scale] of Object.entries(expected)) {
      const source = drawingSource({ name: "Fullshift", mark });
      expect(constant(source, "LOCKUP_MARK_SCALE"), mark).toBe(String(scale));
      const shift = Math.round((60 - 60 * scale) * 1000) / 1000;
      expect(constant(source, "LOCKUP_MARK_TRANSFORM"), mark).toBe(JSON.stringify(`translate(${shift} ${shift}) scale(${scale})`));
      expect(constant(source, "LOCKUP_GAP"), mark).toBe("12");
      // The sheet's lockup: the letters at 132, ending at 517, and the lockup keeps 4 units after them.
      expect(constant(source, "LOCKUP_WIDTH"), mark).toBe("521");
      expect(constant(source, "APP_ICON_FILL"), mark).toBe('"white"');
      expect(constant(source, "APP_ICON_SCALE"), mark).toBe("0.684");
      const small = source.match(/^export const MARK_SMALL_SHAPES: readonly MarkShape\[] = \[\n([\s\S]*?)\n\];$/m)?.[1];
      const primary = source.match(/^export const MARK_SHAPES: readonly MarkShape\[] = \[\n([\s\S]*?)\n\];$/m)?.[1];
      expect(small, mark).toBeTruthy();
      expect(small, mark).not.toBe(primary);
      expect(SYMBOLS[mark].small, mark).toBeTruthy();
    }
  });

  it("gives an older symbol the defaults: its own drawing when small, scale 1, gap 18, ink at 0.74 on the app icon", () => {
    for (const mark of ["stub", "hard-hat", "stub-eyes-antenna"]) {
      const source = drawingSource({ name: "Fullshift", mark });
      expect(constant(source, "LOCKUP_MARK_SCALE"), mark).toBe("1");
      expect(constant(source, "LOCKUP_MARK_TRANSFORM"), mark).toBe("undefined");
      expect(constant(source, "LOCKUP_GAP"), mark).toBe("18");
      expect(constant(source, "LOCKUP_WIDTH"), mark).toBe("527");
      expect(constant(source, "APP_ICON_FILL"), mark).toBe('"ink"');
      expect(constant(source, "APP_ICON_SCALE"), mark).toBe("0.74");
      expect(constant(source, "MARK_SMALL_SHAPES"), mark).toBe("MARK_SHAPES");
    }
  });

  it("refuses a symbol whose own values make no drawing", () => {
    expect(symbolProblem({ name: "X", note: "Y", markup: "<circle cx=\"60\" cy=\"60\" r=\"9\"/>", appIconFill: "green" })).toMatch(/appIconFill/);
    expect(symbolProblem({ name: "X", note: "Y", markup: "<circle cx=\"60\" cy=\"60\" r=\"9\"/>", lockupScale: 1.5 })).toMatch(/lockupScale/);
    expect(symbolProblem({ name: "X", note: "Y", markup: "<circle cx=\"60\" cy=\"60\" r=\"9\"/>", shape: 1 })).toMatch(/shape/);
    for (const [mark, symbol] of Object.entries(SYMBOLS)) expect(symbolProblem(symbol), mark).toBeUndefined();
  });

  it("reads Twin as the owner draws it: top wing, lower wing and body, antenna stems, two balls, then the turned head", () => {
    for (const drawing of ["markup", "small"] as const) {
      const shapes = parseSymbol(SYMBOLS.twin[drawing]);
      expect(shapes.map((shape: { tag: string }) => shape.tag), drawing).toEqual(["path", "path", "path", "circle", "circle", "path"]);
      expect(shapes[0], drawing).toEqual({ tag: "path", transform: "translate(1 -1.2) scale(.926 .973)", d: expect.stringMatching(/^M76 51\.8C/) });
      expect(shapes.slice(1, 5).every((shape: { transform?: string }) => shape.transform === undefined), drawing).toBe(true);
      // The head's path with the two eyes cut out of it; the group of one folds into it.
      expect(shapes[5], drawing).toEqual({ tag: "path", transform: "rotate(-11 96 61)", d: expect.stringMatching(/^M84\.5 44h22.* M.* M.*Z$/) });
    }
  });

  it("reads Day & night's rays, each a group turned about the sun's centre, inside the mark's own placing", () => {
    const ray = expect.stringMatching(/^M55 1H67V21H55Z$/);
    expect(parseSymbol(SYMBOLS["day-night"].markup)).toEqual([{ tag: "g", transform: "translate(1.000 7.000) scale(1)", children: [
      { tag: "path", d: expect.stringMatching(/^M54 25A39 39/) },
      { tag: "path", d: ray },
      { tag: "path", transform: "rotate(45 61 54)", d: ray },
      { tag: "path", transform: "rotate(90 61 54)", d: ray },
      { tag: "path", transform: "rotate(135 61 54)", d: ray },
    ] }]);
    expect(parseSymbol(SYMBOLS["day-night"].small)[0].children).toHaveLength(5);
    expect(parseSymbol(SYMBOLS["worker-bee"].markup)).toEqual([{ tag: "g", transform: "translate(2.300 4.300) scale(0.945)", children: [
      { tag: "path", d: expect.stringMatching(/^M73 51C/) }, { tag: "circle", cx: 100, cy: 60, r: 16.5 }] }]);
  });
});

describe("refusals", () => {
  it("names the character the letter table lacks, and an unknown symbol with the ones there are", () => {
    expect(nameProblem("Mech€")).toMatch(/no drawing for "€"/);
    expect(nameProblem("Robotä")).toMatch(/no drawing for "ä"/);
    expect(nameProblem("runlist")).toMatch(/capital letter/);
    expect(nameProblem("Run's")).toMatch(/apostrophe/);
    expect(nameProblem("Run & Co")).toMatch(/ampersand/);
    expect(nameProblem("Runlist!")).toMatch(/end with a letter or a digit/);
    expect(nameProblem("Run  list")).toMatch(/two spaces/);
    expect(nameProblem("Runlist")).toBeUndefined();
    expect(nameProblem("Run-List 2")).toBeUndefined();
    expect(markProblem("rocket")).toMatch(/stub, skip, .*hard-hat/);
    expect(markProblem("hard-hat")).toBeUndefined();
  });

  it("set-brand.mjs refuses before it changes a file, and says why", () => {
    const brandFile = path.join(root, "client/src/data/brand.ts");
    const brandBefore = fs.readFileSync(brandFile, "utf8");
    const run = (...args: string[]) => {
      try {
        execFileSync(process.execPath, ["scripts/brand/set-brand.mjs", ...args], { cwd: root, encoding: "utf8", stdio: "pipe" });
        return { status: 0, stderr: "" };
      } catch (error) {
        const failed = error as { status: number; stderr: string };
        return { status: failed.status, stderr: failed.stderr };
      }
    };
    const badName = run("--name", "Mech€", "--mark", "hard-hat");
    expect(badName.status).toBe(1);
    expect(badName.stderr).toMatch(/no drawing for "€"/);
    expect(badName.stderr).toMatch(/Nothing was changed/);
    const badMark = run("--name", "Runlist", "--mark", "rocket");
    expect(badMark.status).toBe(1);
    expect(badMark.stderr).toMatch(/no symbol "rocket"/);
    expect(run("--name", BRAND.name.toUpperCase()).stderr).toMatch(/only in its capitals/);
    expect(run().status).toBe(2);
    expect(fs.readFileSync(brandFile, "utf8")).toBe(brandBefore);
  });
});
