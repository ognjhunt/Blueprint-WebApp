// @vitest-environment node
/**
 * Safari keeps its own store of site icons, keyed by the icon's address, and does not follow the file's cache lifetime:
 * after the rebrand a returning visitor still saw the old icon at the unchanged /favicon.ico (owner's iPhone,
 * 2026-12-14). So each icon link in client/index.html names its file with a version taken from the file's content: the
 * address changes exactly when the picture does. `scripts/brand/render-assets.mjs` writes the files and the versions.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const ICONS = ["favicon.ico", "favicon.svg", "apple-touch-icon.png"];
const version = (file: string) => createHash("sha256").update(fs.readFileSync(path.join(root, "client/public", file))).digest("hex").slice(0, 8);
const iconHrefs = (html: string) => [...html.matchAll(/<link\b[^>]*\brel="(?:icon|apple-touch-icon)"[^>]*>/g)]
  .map(([tag]) => tag.match(/\bhref="([^"]+)"/)?.[1] ?? "");

describe("the icon links in client/index.html", () => {
  it("name each icon file with the version of its committed content", () => {
    const html = fs.readFileSync(path.join(root, "client/index.html"), "utf8");
    const expected = ICONS.map(file => `/${file}?v=${version(file)}`);
    expect(iconHrefs(html), "Each icon link in client/index.html must carry the version of the file it names "
      + "(/<file>?v=<first 8 hex of its sha256>), so a browser that keeps icons by address fetches a changed picture. "
      + "Run `node scripts/brand/render-assets.mjs`, which writes the icons and their versions.").toEqual(expected);
  });
});
