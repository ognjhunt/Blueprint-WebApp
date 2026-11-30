import { createHash } from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
/** `pngjs`, decoding to 8-bit RGBA whatever the file's own colour type and depth. Shared with `companyMark.ts`. */
export const { PNG } = require("pngjs") as { PNG: { sync: {
  read: (bytes: Buffer, options?: object) => { width: number; height: number; data: Buffer };
  write: (image: { width: number; height: number; data: Buffer }, options?: object) => Buffer;
} } };

const PNG_SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);

/**
 * A PNG's dimensions read from its header, before anything is decompressed; null unless the file is one the decoder's
 * memory can be bounded for. `pngjs` takes its dimensions from the LAST header chunk it meets and inflates an interlaced
 * image with no limit, so a small file could otherwise name one size here and decode at another, or inflate without
 * bound. So: the signature; a first chunk that is a 13-byte IHDR with the standard compression and filter and no
 * interlacing; every chunk inside the file; no second IHDR; and IEND as the file's last bytes.
 */
export function pngHeaderSize(input: Buffer): { width: number; height: number } | null {
  if (input.length < 45 || !input.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (input.readUInt32BE(8) !== 13 || input.toString("latin1", 12, 16) !== "IHDR") return null;
  // IHDR data: width 16..19, height 20..23, depth 24, colour type 25, compression 26, filter 27, interlace 28.
  if (input[26] !== 0 || input[27] !== 0 || input[28] !== 0) return null;
  let offset = 8, headers = 0;
  while (offset + 12 <= input.length) {
    const type = input.toString("latin1", offset + 4, offset + 8);
    const next = offset + 12 + input.readUInt32BE(offset);
    if (next > input.length) return null;
    if (type === "IHDR" && (headers += 1) > 1) return null;
    if (type === "IEND") return next === input.length ? { width: input.readUInt32BE(16), height: input.readUInt32BE(20) } : null;
    offset = next;
  }
  return null;
}

/** The sha256 of a PNG's bytes, as stored beside it and checked again when it is served. */
export const pngDigest = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

/** Accept only small raster previews. Re-encode pixels; discard EXIF, text and other metadata. */
export function sanitizeTaskThumbnail(base64: string): { pngBase64: string; digest: string } {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length > 800_000) throw new Error("Use a smaller task image.");
  const input = Buffer.from(base64, "base64");
  const size = pngHeaderSize(input);
  if (!size) throw new Error("Use a PNG preview.");
  // Check dimensions before decompression, not after allocating a caller-sized raster.
  const { width, height } = size;
  if (!width || !height || width > 480 || height > 300) throw new Error("Use a preview no larger than 480 by 300 pixels.");
  const decoded = PNG.sync.read(input, { checkCRC: true });
  const bytes = PNG.sync.write({ width: decoded.width, height: decoded.height, data: decoded.data });
  if (bytes.length > 600_000) throw new Error("Use a smaller task image.");
  return { pngBase64: bytes.toString("base64"), digest: pngDigest(bytes) };
}
