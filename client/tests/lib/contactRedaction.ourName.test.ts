import { describe, expect, it, vi } from "vitest";

// The product's name comes from the brand module, whatever it is: under another name, that name is ours and the old
// one still counts, and nothing in the screening spells a name out.
vi.mock("@/data/brand", () => ({ BRAND: { name: "Zorblat Works", previousNames: ["Mechlist", "Blueprint"] } }));

const { capitalisedWordsAfterFirst } = await import("@/lib/contactRedaction");

describe("our own name in a site's words", () => {
  it("is never taken for a person or a business the site named", () => {
    expect(capitalisedWordsAfterFirst("Cartons go out daily. Zorblat said to post it here. Acme needs them packed."))
      .toEqual(["Acme"]);
    expect(capitalisedWordsAfterFirst("We pack boxes. We found you through Zorblat Works, and Mechlist's page before.")).toEqual([]);
    expect(capitalisedWordsAfterFirst("We pack boxes. Blueprint sent us here; Harbor Fresh runs the dock.")).toEqual(["Harbor"]);
  });

  it("follows the brand module, not a word written in the screening", async () => {
    const source = (await import("node:fs")).readFileSync("client/src/lib/contactRedaction.ts", "utf8");
    expect(source).not.toMatch(/["'`](?:blueprint|mechlist)["'`]/i);
  });
});
