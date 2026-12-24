// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { openMmdb } from "../utils/mmdbReader";

const dir = mkdtempSync(join(tmpdir(), "mmdb-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const text = (value: string) => Buffer.concat([Buffer.from([0x40 | value.length]), Buffer.from(value)]);
const uint = (type: number, value: number) => Buffer.from([(type << 5) | 2, value >> 8, value & 255]);
const map = (...entries: [string, Buffer][]) => Buffer.concat([Buffer.from([0xe0 | entries.length]),
  ...entries.flatMap(([key, value]) => [text(key), value])]);
const double = (value: number) => { const out = Buffer.alloc(9); out[0] = 0x68; out.writeDoubleBE(value, 1); return out; };

/** One-node IPv4 tree: addresses starting with a 0 bit find the record, the rest find nothing. */
function database(recordSize: 24 | 28 | 32) {
  // The record's "name" is a pointer to a string written before it, as real files share their strings.
  const shared = text("Lyon");
  const record = map(["name", Buffer.from([0x20, 0x00])], ["lat", double(45.75)], ["asn", uint(6, 32934)]);
  const [found, none] = [1 + 16 + shared.length, 1];
  const node = Buffer.alloc(recordSize / 4);
  if (recordSize === 24) { node.writeUIntBE(found, 0, 3); node.writeUIntBE(none, 3, 3); }
  if (recordSize === 28) { node.writeUIntBE(found & 0xffffff, 0, 3); node.writeUIntBE(none & 0xffffff, 4, 3); }
  if (recordSize === 32) { node.writeUInt32BE(found, 0); node.writeUInt32BE(none, 4); }
  const metadata = map(["node_count", uint(6, 1)], ["record_size", uint(5, recordSize)], ["ip_version", uint(5, 4)]);
  const path = join(dir, recordSize + ".mmdb");
  writeFileSync(path, Buffer.concat([node, Buffer.alloc(16), shared, record,
    Buffer.from([0xab, 0xcd, 0xef]), Buffer.from("MaxMind.com"), metadata]));
  return path;
}

describe("openMmdb", () => {
  it.each([24, 28, 32] as const)("reads %i-bit trees, pointers and values", size => {
    const read = openMmdb(database(size));
    expect(read.lookup("1.2.3.4")).toEqual({ name: "Lyon", lat: 45.75, asn: 32934 });
    expect(read.lookup("200.2.3.4")).toBeUndefined();
    for (const ip of ["2001:db8::1", "nonsense", ""]) expect(read.lookup(ip)).toBeUndefined();
    read.close();
  });

  it("answers as the maxmind package does from the files we ship", () => {
    const require = createRequire(import.meta.url);
    const open = (name: string) => openMmdb(require.resolve(name));
    const city4 = open("@ip-location-db/dbip-city-mmdb/dbip-city-ipv4.mmdb");
    const city6 = open("@ip-location-db/dbip-city-mmdb/dbip-city-ipv6.mmdb");
    const asn4 = open("@ip-location-db/iptoasn-asn-mmdb/iptoasn-asn-ipv4.mmdb");
    const asn6 = open("@ip-location-db/iptoasn-asn-mmdb/iptoasn-asn-ipv6.mmdb");
    expect(city4.lookup("8.8.8.8")).toMatchObject({ country_code: "US", state1: "California", city: "Mountain View" });
    expect(city4.lookup("81.2.69.142")).toMatchObject({ country_code: "GB", state1: "England", city: "London" });
    expect(city4.lookup("10.0.0.1")).toBeUndefined();
    expect(city6.lookup("2600:1700::1")).toMatchObject({ country_code: "US", state1: "Michigan", city: "Detroit" });
    expect(asn4.lookup("31.13.24.1")).toEqual({ autonomous_system_number: 32934, autonomous_system_organization: "FACEBOOK" });
    expect(asn4.lookup("3.5.140.2")).toMatchObject({ autonomous_system_number: 16509 });
    expect(asn6.lookup("2a03:2880:f003::1")).toMatchObject({ autonomous_system_number: 32934 });
    expect(asn6.lookup("::1")).toBeUndefined();
  });
});
