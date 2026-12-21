import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HERO_FULLER_PLACEHOLDER_MEDIA } from "@/components/site/HeroJobBox";

// Owner, 2026-12-17: "just add the second sentence in genreal for the placeholders". The home box's placeholder types the
// fuller example only where the box rests tall enough for it (HERO_FULLER_PLACEHOLDER_MEDIA), and bare-public.css raises the
// box there in one block under that same condition. If you change one, change the other, and measure the twelve again.
const css = fs.readFileSync(path.resolve(import.meta.dirname, "../../src/components/bare/bare-public.css"), "utf8");
const block = `@media ${HERO_FULLER_PLACEHOLDER_MEDIA} {`;

describe("the home box's height where the placeholder types the fuller example", () => {
  it("raises the box in a block under exactly the component's condition", () => {
    expect(HERO_FULLER_PLACEHOLDER_MEDIA).toBe("(min-width: 581px)");
    expect(css.split(block)).toHaveLength(2);
    const inside = css.slice(css.indexOf(block)).match(/^@media[^{]+\{\s*\.hero-box textarea \{ min-height: (\d+)px; \}/);
    expect(inside?.[1]).toBe("121");
  });

  it("comes after every other rule that sets the box's resting height, so none of them wins inside it", () => {
    const at = css.indexOf(block);
    const end = css.indexOf("\n}\n", at);
    const rules = [...css.matchAll(/\.hero-box textarea \{[^}]*min-height/g)].map(m => m.index!);
    const outside = rules.filter(index => index < at || index > end);
    expect(outside.length).toBeGreaterThan(0);
    for (const index of outside) expect(index).toBeLessThan(at);
  });

  // 107 px since 2026-12-21: the 84 px it was, and one line at the bottom for "Add video" (owner: inside the box).
  it("keeps the short box (107 px) to widths under the condition, where the placeholder stays short", () => {
    const short = [...css.matchAll(/@media ([^{]+)\{[^@]*?\.hero-box textarea \{ min-height: 107px; \}/g)].map(m => m[1].trim());
    expect(short).toEqual(["(max-width: 372px), (max-width: 580px) and (max-height: 700px)"]);
    const widest = Math.max(...[...short[0].matchAll(/max-width: (\d+)px/g)].map(m => Number(m[1])));
    expect(widest + 1).toBe(Number(HERO_FULLER_PLACEHOLDER_MEDIA.match(/min-width: (\d+)px/)![1]));
  });

  // Owner, 2026-12-21: "Add video" sits inside the box at the bottom left, as the Tab hint sits at the bottom right. The
  // box keeps one line at the bottom for the two of them, as padding, so words never run under either.
  it("keeps one line at the bottom of the box for Add video and the Tab hint", () => {
    expect(css).toMatch(/\.hero-box textarea \{[^}]*padding: 13px 15px calc\(13px \+ 23\.2px\);/);
    // Above 580 px the box already rested one line taller than its longest placeholder, for the hint: the same heights.
    expect(css.slice(css.indexOf(block))).toMatch(/^@media[^{]+\{\s*\.hero-box textarea \{ min-height: 121px; \}/);
    // On a phone it had no line to spare, so it is one line taller there: 112 + 23 and 84 + 23.
    expect(css).toMatch(/@media \(max-width: 580px\) \{[^@]*?\.hero-box textarea \{ min-height: 135px; \}/);
  });
});
