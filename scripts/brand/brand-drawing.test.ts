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
import { DRAWING_FILE, GLYPHS, SYMBOLS, drawingSource, layoutWordmark, markProblem, nameProblem, parseSymbol } from "./drawing.mjs";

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
