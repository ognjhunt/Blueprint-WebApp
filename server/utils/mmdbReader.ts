/**
 * A reader for the MaxMind DB format (https://maxmind.github.io/MaxMind-DB/) that leaves the file on disk: each lookup
 * reads only the few tree nodes and the one record it needs. The web service has 512 MB, and the city files are 60-70 MB.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { isIP } from "node:net";

const MARKER = Buffer.from("\xab\xcd\xefMaxMind.com", "latin1");
const METADATA_MAX = 128 * 1024;

export type Mmdb = { lookup(ip: string): unknown; close(): void };

/** The 4 or 16 bytes of an address `isIP` accepts. */
function addressBytes(ip: string, family: number): number[] {
  if (family === 4) return ip.split(".").map(Number);
  const words = (part: string) => part ? part.split(":").flatMap(word => {
    if (!word.includes(".")) return [parseInt(word, 16)];
    const [a, b, c, d] = word.split(".").map(Number);
    return [a * 256 + b, c * 256 + d];
  }) : [];
  const [head, tail] = ip.split("%")[0].split("::");
  const before = words(head), after = words(tail ?? "");
  return [...before, ...Array(8 - before.length - after.length).fill(0), ...after].flatMap(word => [word >> 8, word & 255]);
}

export function openMmdb(path: string): Mmdb {
  const fd = openSync(path, "r");
  const read = (position: number, length: number) => {
    const out = Buffer.allocUnsafe(length);
    if (readSync(fd, out, 0, length, position) !== length) throw new Error("Truncated database");
    return out;
  };

  // One value at `at`, and where the next one starts. A pointer is relative to `base`.
  function decode(at: number, base: number): [unknown, number] {
    const control = read(at++, 1)[0];
    let type = control >> 5;
    if (type === 1) {
      const width = ((control >> 3) & 3) + 1;
      let target = width === 4 ? 0 : control & 7;
      for (const byte of read(at, width)) target = target * 256 + byte;
      target += [0, 2048, 526336, 0][width - 1];
      return [decode(base + target, base)[0], at + width];
    }
    if (type === 0) type = 7 + read(at++, 1)[0];
    let size = control & 31;
    if (size > 28) {
      const width = size - 28;
      let extra = 0;
      for (const byte of read(at, width)) extra = extra * 256 + byte;
      size = [29, 285, 65821][width - 1] + extra;
      at += width;
    }
    if (type === 7) { // map
      const map: Record<string, unknown> = {};
      for (let i = 0; i < size; i++) {
        const [key, next] = decode(at, base);
        [map[String(key)], at] = decode(next, base);
      }
      return [map, at];
    }
    if (type === 11) { // array
      const list: unknown[] = [];
      for (let i = 0; i < size; i++) [list[i], at] = decode(at, base);
      return [list, at];
    }
    if (type === 14) return [size === 1, at]; // boolean
    const bytes = read(at, size);
    const next = at + size;
    if (type === 2) return [bytes.toString("utf8"), next];
    if (type === 3) return [bytes.readDoubleBE(0), next];
    if (type === 15) return [bytes.readFloatBE(0), next];
    if (type === 8) return [size === 4 ? bytes.readInt32BE(0) : bytes.reduce((n, byte) => n * 256 + byte, 0), next];
    if (type === 5 || type === 6) return [bytes.reduce((n, byte) => n * 256 + byte, 0), next];
    if (type === 9 || type === 10) return [bytes.reduce((n, byte) => n * BigInt(256) + BigInt(byte), BigInt(0)), next];
    return [bytes, next];
  }

  const length = fstatSync(fd).size;
  const tailStart = Math.max(0, length - METADATA_MAX);
  const marker = read(tailStart, length - tailStart).lastIndexOf(MARKER);
  if (marker < 0) { closeSync(fd); throw new Error("Not a MaxMind database"); }
  const metadataStart = tailStart + marker + MARKER.length;
  const { node_count: nodes, record_size: recordSize, ip_version: version } =
    decode(metadataStart, metadataStart)[0] as { node_count: number; record_size: number; ip_version: number };
  if (![24, 28, 32].includes(recordSize)) { closeSync(fd); throw new Error("Unsupported record size"); }
  const nodeBytes = recordSize / 4;
  const dataStart = nodes * nodeBytes + 16;

  function child(node: number, bit: number) {
    const bytes = read(node * nodeBytes, nodeBytes);
    if (recordSize === 24) return bytes.readUIntBE(bit * 3, 3);
    if (recordSize === 32) return bytes.readUInt32BE(bit * 4);
    const high = bit ? bytes[3] & 15 : bytes[3] >> 4;
    return high * 0x1000000 + bytes.readUIntBE(bit * 4, 3);
  }

  return {
    lookup(ip) {
      const family = isIP(ip);
      if (!family || (family === 6 && version === 4)) return undefined;
      const bytes = addressBytes(ip, family);
      // An IPv4 address sits at ::/96 of an IPv6 tree.
      if (family === 4 && version === 6) bytes.unshift(...Array(12).fill(0));
      let node = 0;
      for (let i = 0; i < bytes.length * 8 && node < nodes; i++) node = child(node, (bytes[i >> 3] >> (7 - (i & 7))) & 1);
      return node > nodes ? decode(dataStart + node - nodes - 16, dataStart)[0] : undefined;
    },
    close: () => closeSync(fd),
  };
}
