import { describe, expect, it, vi } from "vitest";

// The product's name comes from the brand module, whatever it is (a made-up name here): under another name, that name
// is ours and the earlier ones still count, and nothing in the screening spells a name out.
vi.mock("@/data/brand", () => ({ BRAND: { name: "Zorblat Works", previousNames: ["Quillo", "Tandemry"] } }));

const { capitalisedWordsAfterFirst } = await import("@/lib/contactRedaction");

describe("our own name in a site's words", () => {
  it("is never taken for a person or a business the site named", () => {
    expect(capitalisedWordsAfterFirst("Cartons go out daily. Zorblat said to post it here. Acme needs them packed."))
      .toEqual(["Acme"]);
    expect(capitalisedWordsAfterFirst("We pack boxes. We found you through Zorblat Works, and Quillo's page before.")).toEqual([]);
    expect(capitalisedWordsAfterFirst("We pack boxes. Tandemry sent us here; Harbor Fresh runs the dock.")).toEqual(["Harbor"]);
  });

  it("follows the brand module, not a word written in the screening", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("client/src/lib/contactRedaction.ts", "utf8");
    // The real names, read from the brand module's source (the module itself is replaced above).
    const brand = readFileSync("client/src/data/brand.ts", "utf8");
    const names = [...brand.match(/^ {2}(?:name: "[^"]+"|previousNames: \[[^\]]*\])/gm)!.join(" ").matchAll(/"([^"]+)"/g)].map(match => match[1]);
    expect(names.length).toBeGreaterThan(1);
    for (const name of names) expect(source.toLowerCase()).not.toContain(`"${name.toLowerCase()}"`);
  });
});
