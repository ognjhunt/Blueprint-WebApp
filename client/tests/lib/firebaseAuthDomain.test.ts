import { describe, expect, it } from "vitest";
import { BRAND } from "@/data/brand";
import { firebaseAuthDomainFor } from "@/lib/firebaseAuthDomain";

const CONFIGURED = "example-project.firebaseapp.com";
const configured = () => CONFIGURED;
const HOSTS = ["tryblueprint.io", "www.tryblueprint.io", "mechlist.ai", "www.mechlist.ai"] as const;
const before = { origin: "https://tryblueprint.io", hosts: HOSTS };
const after = { origin: "https://mechlist.ai", hosts: HOSTS };

describe("the Firebase auth domain on each host the site answers on", () => {
  it("serves every host in BRAND.hosts", () => {
    expect([...BRAND.hosts].sort()).toEqual([...HOSTS].sort());
    for (const host of BRAND.hosts) expect([host, CONFIGURED]).toContain(firebaseAuthDomainFor(host, configured));
  });

  it("before the move: the old address keeps its own-host helper, the new one signs in by popup", () => {
    expect(firebaseAuthDomainFor("tryblueprint.io", configured, before)).toBe("tryblueprint.io");
    expect(firebaseAuthDomainFor("www.tryblueprint.io", configured, before)).toBe("www.tryblueprint.io");
    expect(firebaseAuthDomainFor("mechlist.ai", configured, before)).toBe(CONFIGURED);
    expect(firebaseAuthDomainFor("www.mechlist.ai", configured, before)).toBe(CONFIGURED);
  });

  it("after the move: the helper follows the origin", () => {
    expect(firebaseAuthDomainFor("mechlist.ai", configured, after)).toBe("mechlist.ai");
    expect(firebaseAuthDomainFor("www.mechlist.ai", configured, after)).toBe("www.mechlist.ai");
    expect(firebaseAuthDomainFor("tryblueprint.io", configured, after)).toBe(CONFIGURED);
  });

  it("never gives its own host to a host outside the list", () => {
    for (const brand of [before, after]) {
      expect(firebaseAuthDomainFor("tryblueprint.io.evil.example", configured, brand)).toBe(CONFIGURED);
      expect(firebaseAuthDomainFor("preview.onrender.com", configured, brand)).toBe(CONFIGURED);
      expect(firebaseAuthDomainFor(undefined, configured, brand)).toBe(CONFIGURED);
    }
  });

  it("reads the configured domain only when it is used", () => {
    let read = 0;
    expect(firebaseAuthDomainFor("www.tryblueprint.io", () => { read += 1; return CONFIGURED; }, before)).toBe("www.tryblueprint.io");
    expect(read).toBe(0);
  });
});
