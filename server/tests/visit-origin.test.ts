// @vitest-environment node
import type { Request } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { networkOf, originOf, placeOf, visitLocationOn } from "../utils/visitOrigin";

const request = (ip: string, agent?: string) => ({ ip, headers: {}, socket: {},
  get: (name: string) => name.toLowerCase() === "user-agent" ? agent : undefined }) as unknown as Request;

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IN_APP = [
  IPHONE + " [FBAN/FBIOS;FBAV/495.0.0.48.95;FBBV/1;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]",
  "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.86 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.63.82;IABMV/1;]",
  IPHONE + " Instagram 360.0.0.23.103 (iPhone14,5; iOS 18_1; en_US; en; scale=3.00; 1170x2532; 123456789)",
  "Mozilla/5.0 (Linux; Android 13; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0 Mobile Safari/537.36 Instagram 350.0.0.30.109 Android (33/13; 420dpi; 1080x2205; Google; Pixel 7; panther; en_US; 1)",
  // Threads names itself Barcelona.
  "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 Barcelona 350.0.0.30.109 Android (34/14; 420dpi; 1080x2205; Google; Pixel 8; shiba; en_US; 1)",
];

afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("../utils/mmdbReader"); vi.resetModules(); });

describe("networkOf", () => {
  it("names Meta's and the big hosting networks, and leaves privacy relays and home networks alone", () => {
    expect(networkOf("31.13.24.1")).toBe("meta");
    expect(networkOf("2a03:2880:f003::1")).toBe("meta");
    expect(networkOf("3.5.140.2")).toBe("cloud");
    // Cloudflare (WARP, iCloud Private Relay), a home network, private and unreadable addresses.
    for (const ip of ["1.1.1.1", "73.162.0.1", "10.0.0.1", "unknown"]) expect(networkOf(ip), ip).toBeUndefined();
  });
});

describe("originOf", () => {
  it("takes a declared bot, then a driven browser, then the network", () => {
    expect(originOf(request("31.13.24.1", "facebookexternalhit/1.1"), true)).toBe("declared_bot");
    expect(originOf(request("31.13.24.1", IPHONE), true)).toBe("automation");
    expect(originOf(request("31.13.24.1", IPHONE))).toBe("meta_network");
    expect(originOf(request("3.5.140.2", IPHONE))).toBe("cloud_network");
    expect(originOf(request("73.162.0.1", IPHONE))).toBeUndefined();
  });

  it("does not take Facebook's, Instagram's or Threads' in-app browser for a bot", () => {
    for (const agent of IN_APP) expect(originOf(request("73.162.0.1", agent)), agent).toBeUndefined();
  });

  it("answers unknown, never an error, for a request it cannot read", () => {
    expect(originOf({ get: () => undefined } as unknown as Request)).toBeUndefined();
  });
});

describe("placeOf", () => {
  it("gives country, region and city, with a US state as its code", () => {
    expect(placeOf("73.162.0.1")).toEqual({ country: "US", region: "CA", city: "Monterey" });
    expect(placeOf("81.2.69.142")).toEqual({ country: "GB", region: "England", city: "London" });
  });

  it("gives nothing for reserved, Meta and hosting addresses, whatever the header says", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "192.168.1.4", "100.64.0.1", "::1", "fd00::1", "31.13.24.1", "3.5.140.2", "unknown"])
      expect(placeOf(ip, "US"), ip).toBeUndefined();
  });

  async function withFile(lookup: (ip: string) => unknown) {
    vi.resetModules();
    vi.doMock("../utils/mmdbReader", () => ({ openMmdb: () => ({ lookup, close() {} }) }));
    return (await import("../utils/visitOrigin")).placeOf;
  }

  it("keeps only plain place names, trimmed to 64 characters", async () => {
    const place = await withFile(ip => ip === "73.0.0.1"
      ? { country_code: "JP", state1: "  東京都 ", city: "St. John's-Old Town " + "a".repeat(80) }
      : ip === "73.0.0.2" ? { country_code: "United States", state1: "<script>", city: "12 Elm Street" }
      : ip === "73.0.0.3" ? { country_code: "US", state1: "Atlantis", city: "" } : undefined);
    expect(place("73.0.0.1")).toEqual({ country: "JP", region: "東京都", city: ("St. John's-Old Town " + "a".repeat(80)).slice(0, 64) });
    expect(place("73.0.0.2")).toBeUndefined();
    expect(place("73.0.0.3")).toEqual({ country: "US" });
  });

  it("keeps the city and never the part of it, which the file gives for one US address in six", async () => {
    const cities: Record<string, string> = { "73.0.0.1": "Los Angeles (Westwood, Los Angeles)", "73.0.0.2": "Houston (Northside/Northline)",
      "73.0.0.3": "Cambridge (Area 2/MIT)", "73.0.0.4": "(Downtown)" };
    const place = await withFile(ip => ({ country_code: "US", city: cities[ip] }));
    expect(Object.keys(cities).map(ip => place(ip)?.city)).toEqual(["Los Angeles", "Houston", "Cambridge", undefined]);
  });

  it("falls back to Cloudflare's country header, and fails open without its files", async () => {
    const empty = await withFile(() => undefined);
    expect(empty("73.0.0.1", "DE")).toEqual({ country: "DE" });
    for (const header of ["XX", "T1", "Germany", "", undefined]) expect(empty("73.0.0.1", header)).toBeUndefined();
    vi.resetModules();
    vi.doMock("../utils/mmdbReader", () => ({ openMmdb: () => { throw new Error("missing"); } }));
    const broken = await import("../utils/visitOrigin");
    expect(broken.networkOf("31.13.24.1")).toBeUndefined();
    expect(broken.placeOf("73.0.0.1", "DE")).toEqual({ country: "DE" });
  });
});

describe("visitLocationOn", () => {
  it("needs the switch and the privacy wording that says so to be in force", () => {
    const effective = Date.parse("2027-01-02T08:00:00Z");
    vi.stubEnv("FULLSHIFT_VISIT_LOCATION", "");
    expect(visitLocationOn(effective)).toBe(false);
    vi.stubEnv("FULLSHIFT_VISIT_LOCATION", "on");
    expect(visitLocationOn(effective - 1)).toBe(false);
    expect(visitLocationOn(effective)).toBe(true);
  });
});
