import { describe, expect, it } from "vitest";
import { BRAND } from "@/data/brand";
import { firebaseAuthDomainFor } from "@/lib/firebaseAuthDomain";

const CONFIGURED = "example-project.firebaseapp.com";
const configured = () => CONFIGURED;
// A made-up second address, listed beside the first as it would be before a move (docs/runbooks/move-the-site-address.md).
const HOSTS = ["tryblueprint.io", "www.tryblueprint.io", "next-address.example", "www.next-address.example"] as const;
const before = { origin: "https://tryblueprint.io", hosts: HOSTS };
const after = { origin: "https://next-address.example", hosts: HOSTS };

describe("the Firebase auth domain on each host the site answers on", () => {
  it("serves every host in BRAND.hosts: the hosts of BRAND.origin use their own helper", () => {
    const originHost = new URL(BRAND.origin).hostname.replace(/^www\./, "");
    for (const host of BRAND.hosts) {
      const own = host === originHost || host === `www.${originHost}`;
      expect(firebaseAuthDomainFor(host, configured), host).toBe(own ? host : CONFIGURED);
    }
  });

  it("before the move: the old address keeps its own-host helper, the new one signs in by popup", () => {
    expect(firebaseAuthDomainFor("tryblueprint.io", configured, before)).toBe("tryblueprint.io");
    expect(firebaseAuthDomainFor("www.tryblueprint.io", configured, before)).toBe("www.tryblueprint.io");
    expect(firebaseAuthDomainFor("next-address.example", configured, before)).toBe(CONFIGURED);
    expect(firebaseAuthDomainFor("www.next-address.example", configured, before)).toBe(CONFIGURED);
  });

  it("after the move: the helper follows the origin", () => {
    expect(firebaseAuthDomainFor("next-address.example", configured, after)).toBe("next-address.example");
    expect(firebaseAuthDomainFor("www.next-address.example", configured, after)).toBe("www.next-address.example");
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
