#!/usr/bin/env node
/**
 * Writes a brotli copy (`<name>.br`, quality 11) beside every built script and
 * stylesheet, by default in dist/public/assets. Runs in `npm run build` after
 * the prerender step.
 *
 * The production server sends these copies to a client that takes brotli
 * (`serveStatic` in server/vite.ts). Cloudflare asks the origin for brotli and
 * passes an origin's brotli on as it is; at quality 11 the app's scripts and
 * stylesheets are some 15% smaller than the edge's own on-the-fly brotli, and
 * a first visit on a slow phone is bound by bytes.
 *
 * A file brotli would not shrink gets no copy (and loses any older one), so
 * the server sends it as it is.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

export const DEFAULT_ASSETS_DIR = "dist/public/assets";

export function compressAssets(dir) {
  const totals = { files: 0, before: 0, after: 0, skipped: 0 };
  const names = fs.readdirSync(dir, { recursive: true }).filter((name) => /\.(?:js|css)$/.test(name)).sort();
  for (const name of names) {
    const file = path.join(dir, name);
    if (!fs.statSync(file).isFile()) continue;
    const source = fs.readFileSync(file);
    const compressed = zlib.brotliCompressSync(source, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    });
    if (compressed.length >= source.length) {
      fs.rmSync(`${file}.br`, { force: true });
      totals.skipped += 1;
      continue;
    }
    fs.writeFileSync(`${file}.br`, compressed);
    totals.files += 1;
    totals.before += source.length;
    totals.after += compressed.length;
  }
  return totals;
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const dir = process.argv[2] ?? DEFAULT_ASSETS_DIR;
  const { files, before, after, skipped } = compressAssets(dir);
  const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
  console.log(
    `compress-assets: ${files} scripts and stylesheets in ${dir} have a brotli copy, ${kB(before)} -> ${kB(after)}` +
      (skipped ? `; ${skipped} not smaller, left without one` : ""),
  );
}
