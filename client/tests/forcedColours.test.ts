/**
 * Stress test 2026-12-04, S-56: in forced colours (Windows' contrast themes) every background is drawn in the theme's
 * own colour. "Post my job" and a site's "Accept" (`.bare-button`, a fill with no border) read as plain words, and the
 * start form's steps and the job page's tracker showed no step as done or current: their fill and ring were the only
 * marks. Each keeps its meaning in a `forced-colors` block. The pages themselves are checked in forced colours by lane
 * N-views (`e2e/qa-stress/qa-n-access.spec.ts`).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, "../src/components", file), "utf8");
/** The body of every `@media (forced-colors: active)` block of a style sheet, one after another. */
const forced = (css: string) => {
  const bodies: string[] = [];
  for (let at = css.indexOf("@media (forced-colors: active)"); at !== -1; at = css.indexOf("@media (forced-colors: active)", at + 1)) {
    let depth = 0, start = css.indexOf("{", at);
    for (let i = start; i < css.length; i += 1) {
      if (css[i] === "{") depth += 1;
      if (css[i] === "}" && --depth === 0) { bodies.push(css.slice(start + 1, i)); break; }
    }
  }
  return bodies.join("\n");
};
/** Every declaration the rules naming this selector (alone or in a list) give it, one rule after another. */
const rule = (body: string, selector: string) => Array.from(body.matchAll(new RegExp(
  `(?<=^|[\\n},])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s*,[^{]*)?\\s*\\{([^}]*)\\}`, "g")), match => match[2]).join(" ");

/** Every style sheet of the client, by its path under `src/`. */
const sheets = (dir = path.resolve(__dirname, "../src")): Array<[string, string]> => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? sheets(path.join(dir, entry.name))
    : entry.name.endsWith(".css") ? [[path.relative(path.resolve(__dirname, "../src"), path.join(dir, entry.name)), readFileSync(path.join(dir, entry.name), "utf8")] as [string, string]] : []);

describe("forced colours", () => {
  it("give a button drawn by its fill alone an edge", () => {
    expect(rule(forced(read("bare/bare.css")), ".bare-button")).toMatch(/border:\s*2px solid ButtonText/);
  });

  it("give every button style drawn by its fill alone an edge, in every style sheet", () => {
    // A rule for a button that takes its border away and draws a fill: in forced colours the fill is the theme's
    // background, so the button keeps no edge unless a forced-colors block gives it one (Find jobs' "Apply", the video ask
    // and the site chip were found by lane N-views after "Post my job").
    const edgeless: string[] = [];
    for (const [file, css] of sheets()) {
      const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
      const inForced = forced(plain);
      for (const match of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const [selectors, body] = [match[1].trim(), match[2]];
        if (!/button|\[type="?submit/i.test(selectors) || !/(^|;|\s)border\s*:\s*(0|none)\b/.test(body)) continue;
        const fill = /(^|;|\s)background(-color)?\s*:\s*([^;]+)/.exec(body)?.[3].trim() ?? "";
        if (!fill || /^(none|transparent|inherit|unset)\b/.test(fill)) continue;
        for (const selector of selectors.split(",").map(part => part.trim()).filter(part => /button|\[type="?submit/i.test(part)))
          if (!/border:\s*\d+px solid ButtonText/.test(rule(inForced, selector))) edgeless.push(`${file}: ${selector}`);
      }
    }
    expect(edgeless).toEqual([]);
  });

  it("keep the job page tracker's done step filled and its current step ringed", () => {
    const body = forced(read("site/marketplace-jobs.css"));
    expect(rule(body, ".site-job-tracker-done .site-job-tracker-dot")).toMatch(/forced-color-adjust:\s*none;[^}]*background:\s*CanvasText/);
    expect(rule(body, ".site-job-tracker-current .site-job-tracker-dot")).toMatch(/outline:\s*2px solid CanvasText/);
  });

  it("keep the start form's done and current steps filled and the current one ringed", () => {
    const body = forced(read("site/described-job.css"));
    expect(rule(body, ".dj-progress-done .dj-progress-dot")).toMatch(/forced-color-adjust:\s*none;[^}]*background:\s*CanvasText/);
    expect(rule(body, ".dj-progress-now .dj-progress-dot")).toMatch(/outline:\s*2px solid CanvasText/);
  });
});
