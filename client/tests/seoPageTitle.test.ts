import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pageTitle } from "@/components/SEO";
import { BRAND } from "@/data/brand";
import { LEGAL_PAGE_DIGESTS } from "@/lib/legalAcceptance";

/**
 * The tab title names the product once, at the end, under its current name. The Terms and Privacy pages are frozen byte
 * for byte (`legalPages.pinned.test.ts`), so they still pass a title that ends in the name they were written under; the
 * title shown ends in the current name instead. Their descriptions are passed through as written: in those pages the old
 * name is the defined name of the party. `build-output.test.ts` checks the built pages' titles.
 */
const ROOT = path.resolve(import.meta.dirname, "../..");
const [previous] = BRAND.previousNames;

describe("pageTitle", () => {
  it("adds the name to a title without it", () => {
    expect(pageTitle("Sign in")).toBe(`Sign in | ${BRAND.name}`);
  });

  it("keeps a title that already names the product", () => {
    expect(pageTitle(`Questions | ${BRAND.name}`)).toBe(`Questions | ${BRAND.name}`);
    expect(pageTitle(`${BRAND.name} | Post a job for robots.`)).toBe(`${BRAND.name} | Post a job for robots.`);
  });

  it("ends a title that ends in a previous name in the current name, once", () => {
    for (const name of BRAND.previousNames) {
      expect(pageTitle(`Terms of Service | ${name}`)).toBe(`Terms of Service | ${BRAND.name}`);
      expect(pageTitle(`Privacy Policy, previous version | ${name}`)).toBe(`Privacy Policy, previous version | ${BRAND.name}`);
    }
  });

  it("leaves a previous name inside a title alone: only the ending is the site's name", () => {
    expect(pageTitle(`${previous} Bakery's job`)).toBe(`${previous} Bakery's job | ${BRAND.name}`);
  });
});

describe("the frozen Terms and Privacy pages", () => {
  const pages = Object.keys(LEGAL_PAGE_DIGESTS).map(file => {
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    const seo = source.match(/<SEO\s+title="([^"]+)"\s+description=\{`([^`]+)`\}/);
    return { file, title: seo?.[1], description: seo?.[2] };
  });

  it("each pass a literal title and description to SEO", () => {
    expect(pages).toHaveLength(31);
    for (const page of pages) {
      expect(page.title, page.file).toBeTruthy();
      expect(page.description, page.file).toBeTruthy();
    }
  });

  it("show a title that ends in the current name, never in a previous one", () => {
    for (const { file, title } of pages) {
      const shown = pageTitle(title!);
      expect(shown, file).toMatch(new RegExp(` \\| ${BRAND.name}$`));
      for (const name of BRAND.previousNames) expect(shown, file).not.toContain(name);
    }
  });

});
