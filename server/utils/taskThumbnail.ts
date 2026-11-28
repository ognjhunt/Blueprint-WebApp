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
 * A PNG's dimensions read from its header, before anything is decompressed; null unless the bytes start with the PNG
 * signature and an IHDR chunk.
 */
export function pngHeaderSize(input: Buffer): { width: number; height: number } | null {
  if (input.length < 33 || !input.subarray(0, 8).equals(PNG_SIGNATURE) || input.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: input.readUInt32BE(16), height: input.readUInt32BE(20) };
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
