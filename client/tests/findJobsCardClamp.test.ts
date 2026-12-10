/**
 * Finding H-10 (owner, 2026-11-29): on Find jobs a long site sentence made its card many times taller than the others,
 * pushing the rest of the list down. The card clamps the site's words to three lines (the labelled answers under them are rows of one line each); the job page shows it whole.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "../src/components/site/marketplace-jobs.css"), "utf8");
const rule = (selector: string) => new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[2] ?? "";

describe("a Find jobs card's sentence", () => {
  it("is clamped to three lines", () => {
    const body = rule(".opportunity-sentence");
    expect(body).toMatch(/-webkit-line-clamp:\s*3;/);
    expect(body).toMatch(/display:\s*-webkit-box;/);
    expect(body).toMatch(/-webkit-box-orient:\s*vertical;/);
    expect(body).toMatch(/overflow:\s*hidden;/);
  });
});
