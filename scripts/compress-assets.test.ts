// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

import { compressAssets } from "./compress-assets.mjs";

const root = path.resolve(__dirname, "..");
const SCRIPT = `export const rows = [${Array.from({ length: 200 }, (_, index) => `"row ${index}"`).join(", ")}];\n`;
const STYLES = `${Array.from({ length: 100 }, (_, index) => `.row-${index}{margin:${index}px}`).join("\n")}\n`;
const dirs: string[] = [];

/** A built assets folder: a script, a stylesheet in a subfolder, a script too small to shrink with an older copy, and files that are not scripts or stylesheets. */
function assetsDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blueprint-compress-"));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, "nested"));
  fs.writeFileSync(path.join(dir, "index-abc123.js"), SCRIPT);
  fs.writeFileSync(path.join(dir, "nested", "styles-abc123.css"), STYLES);
  fs.writeFileSync(path.join(dir, "tiny-abc123.js"), "x");
  fs.writeFileSync(path.join(dir, "tiny-abc123.js.br"), "an older copy");
  fs.writeFileSync(path.join(dir, "font-abc123.woff2"), SCRIPT);
  fs.writeFileSync(path.join(dir, "index-abc123.js.map"), SCRIPT);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("compress-assets", () => {
  it("writes a brotli copy of each script and stylesheet only, which decompresses to the file", () => {
    const dir = assetsDir();
    const totals = compressAssets(dir);

    for (const [name, text] of [["index-abc123.js", SCRIPT], ["nested/styles-abc123.css", STYLES]]) {
      const copy = fs.readFileSync(path.join(dir, `${name}.br`));
      expect(copy.length, name).toBeLessThan(Buffer.byteLength(text));
      expect(zlib.brotliDecompressSync(copy).toString("utf8"), name).toBe(text);
    }
    for (const name of ["font-abc123.woff2.br", "index-abc123.js.map.br", "index-abc123.js.br.br"]) {
      expect(fs.existsSync(path.join(dir, name)), name).toBe(false);
    }
    expect(totals).toEqual({
      files: 2,
      before: Buffer.byteLength(SCRIPT) + Buffer.byteLength(STYLES),
      after: fs.statSync(path.join(dir, "index-abc123.js.br")).size + fs.statSync(path.join(dir, "nested/styles-abc123.css.br")).size,
      skipped: 1,
    });
  });

  it("gives a file brotli would not shrink no copy, and takes away an older one", () => {
    const dir = assetsDir();
    compressAssets(dir);
    expect(fs.existsSync(path.join(dir, "tiny-abc123.js.br"))).toBe(false);
    expect(fs.readFileSync(path.join(dir, "tiny-abc123.js"), "utf8")).toBe("x");
  });

  it("takes the folder as its argument and prints one summary line", () => {
    const dir = assetsDir();
    const output = execFileSync(process.execPath, [path.join(root, "scripts", "compress-assets.mjs"), dir], { encoding: "utf8" });
    expect(output.trim().split("\n")).toHaveLength(1);
    expect(output).toMatch(/^compress-assets: 2 scripts and stylesheets .* have a brotli copy, [\d.]+ kB -> [\d.]+ kB; 1 not smaller/);
    expect(fs.existsSync(path.join(dir, "index-abc123.js.br"))).toBe(true);
  });

  it("runs in the build after the prerender step, before the sitemap", () => {
    const { scripts } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(scripts.build).toContain("scripts/prerender.tsx && node scripts/compress-assets.mjs && tsx scripts/generate-sitemap.ts");
  });
});
