/**
 * Lane H of the stress test of 2026-11-29 (screens and accessibility): one audit of the screen a page shows, at a given
 * width, written to the lane's evidence folder. No dependency of the repo's: axe-core is read from the evidence folder's
 * own `tools/` copy (`npm pack axe-core@4.10.2`), injected with `addScriptTag`, and skipped when it is not there.
 *
 * What one audit records: horizontal scroll (`scrollingElement.scrollWidth > innerWidth`) and the elements that stick
 * out; tap targets under 24 px (any control) or 44 px (a primary action); headings in order; unnamed controls; status
 * messages and live regions; clipped text; the words a page must not say (pilot, a required video, a price, a promise);
 * a Tab walk (focus visible, focus in view); and axe's WCAG 2.x A/AA rules.
 */
import { type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { PRICE_PATTERN } from "../helpers/journey";

export const EVIDENCE = process.env.QA_H_EVIDENCE ?? "/home/user/Blueprint-WebApp/qa-2026-11-29/h";
const AXE = path.join(EVIDENCE, "tools/package/axe.min.js");
export const WIDTHS = [390, 768, 1280] as const;

export type AuditResult = {
  screen: string; width: number; url: string; shot: string;
  overflow: { scrollWidth: number; innerWidth: number; offenders: string[] };
  smallTargets: Array<{ what: string; w: number; h: number; primary: boolean }>;
  headings: { list: string[]; h1Count: number; skips: string[] };
  unnamed: string[]; liveRegions: number; clipped: string[];
  words: Array<{ rule: string; text: string }>;
  focus: { stops: number; invisible: string[]; offscreen: string[]; trapped: boolean };
  axe: Array<{ id: string; impact: string | null; nodes: string[] }> | null;
  notes: string[];
};

const RESULTS: AuditResult[] = [];
export const results = () => RESULTS;
export function flush(name = "audit-results.json") {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE, name), JSON.stringify(RESULTS, null, 1));
}

/** Words no page may say (CLAUDE.md, client/src/AGENTS.md): pilot, a required video, a price, a promised response or result. */
const WORD_RULES: Array<{ rule: string; pattern: RegExp }> = [
  { rule: "pilot", pattern: /\bpilots?\b/i },
  { rule: "video-required", pattern: /\b(?:(?<!no )video (?:is |are )?(?:required|needed)|(?:need|needs|require|requires|must) (?:a |an |your )?(?:video|film|footage)|film (?:it|the job) first|upload a video to (?:post|start))\b/i },
  { rule: "price", pattern: PRICE_PATTERN },
  { rule: "promise", pattern: /\b(?:guarantee[sd]?|we(?:'ll| will) (?:find|match|get) you|you(?:'ll| will) (?:hear back|get (?:a |an )?(?:response|answer|offer|deployment))|within \d+ (?:hours?|days?|minutes?)|companies will (?:respond|answer|reply)|will respond)\b/i },
];

export function wordsOf(text: string) {
  const found: Array<{ rule: string; text: string }> = [];
  for (const line of text.split(/\n+/).map(line => line.trim()).filter(Boolean)) {
    for (const { rule, pattern } of WORD_RULES) {
      if (pattern.test(line)) found.push({ rule, text: line.slice(0, 300) });
    }
  }
  return found;
}

async function injectAxe(page: Page) {
  if (!fs.existsSync(AXE)) return false;
  if (await page.evaluate(() => Boolean((window as never as { axe?: unknown }).axe)).catch(() => false)) return true;
  await page.addScriptTag({ path: AXE }).catch(() => undefined);
  return page.evaluate(() => Boolean((window as never as { axe?: unknown }).axe)).catch(() => false);
}

/** Wait for the page's own loading lines to go (at most 10 s): what the screen shows once it has read its data. */
export async function settle(page: Page) {
  await page.waitForLoadState("load").catch(() => undefined);
  // The app renders after its scripts run and then reads its data: wait for the network to go quiet (capped, as a page
  // that keeps a connection open never goes idle), then for its loading lines to go.
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  await page.waitForFunction(() => {
    const busy = /^(Loading…|Loading\.\.\.|Checking where your job stands…|Checking your link…|Signing in…)$/;
    const root = document.querySelector("#root");
    return Boolean(root && root.children.length) && !Array.from(document.querySelectorAll("[role=status], p, span, div"))
      .some(el => el.children.length === 0 && busy.test((el.textContent || "").trim()) && (el as HTMLElement).offsetParent !== null);
  }, undefined, { timeout: 15_000 }).catch(() => undefined);
  await page.waitForTimeout(400);
}

/** The Tab walk: up to `max` stops from the top of the page. */
async function tabWalk(page: Page, max = 70) {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur?.(); window.scrollTo(0, 0); });
  // Start from the document, as a person arriving would.
  await page.locator("body").focus().catch(() => undefined);
  const seen: string[] = [], invisible: string[] = [], offscreen: string[] = [];
  let trapped = false;
  for (let stop = 0; stop < max; stop++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const name = (el.getAttribute("aria-label") || el.innerText || (el as HTMLInputElement).value || el.getAttribute("name") || el.id || "")
        .replace(/\s+/g, " ").trim().slice(0, 60);
      const what = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.className && typeof el.className === "string" ? `.${el.className.split(/\s+/).filter(Boolean).slice(0, 2).join(".")}` : ""} "${name}"`;
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
      const shadow = style.boxShadow && style.boxShadow !== "none";
      // A label around a checkbox or radio may carry the ring (`:focus-within`).
      const parent = el.closest("label") as HTMLElement | null;
      const parentStyle = parent ? getComputedStyle(parent) : null;
      const parentRing = Boolean(parentStyle && ((parentStyle.outlineStyle !== "none" && parseFloat(parentStyle.outlineWidth) > 0)
        || (parentStyle.boxShadow && parentStyle.boxShadow !== "none")));
      const rect = el.getBoundingClientRect();
      const inView = rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth && rect.width > 0;
      return { what, ring: outline || Boolean(shadow) || parentRing, inView, hidden: rect.width === 0 && rect.height === 0 };
    });
    if (!info) { if (stop > 0) break; else continue; }
    if (seen.length >= 3 && seen.slice(-3).every(entry => entry === info.what)) { trapped = true; break; }
    if (seen.includes(info.what) && seen[0] === info.what) break;
    seen.push(info.what);
    if (!info.ring && !info.hidden) invisible.push(info.what);
    if (!info.inView && !info.hidden) offscreen.push(info.what);
  }
  return { stops: seen.length, invisible: [...new Set(invisible)], offscreen: [...new Set(offscreen)], trapped };
}

/**
 * Audit the screen as it is now at `width`, screenshot it to `screens/<screen>-<width>.png`. `scale2` takes a second
 * screenshot at device scale 2 for a finding cited as evidence (a separate context is not needed: CSS zoom is not
 * used; the screenshot's `scale: "device"` follows the context, so a 2x copy is taken by the caller when it matters).
 */
export async function audit(page: Page, screen: string, width: number, options: { tab?: boolean; notes?: string[]; fullPage?: boolean } = {}) {
  const height = width < 600 ? 844 : width < 1000 ? 1024 : 900;
  await page.setViewportSize({ width, height });
  await settle(page);
  const shotName = `${screen}-${width}.png`.replace(/[^a-z0-9.-]+/gi, "-");
  const shot = path.join(EVIDENCE, "screens", shotName);
  fs.mkdirSync(path.dirname(shot), { recursive: true });
  const measured = await page.evaluate(() => {
    const scroller = document.scrollingElement as HTMLElement;
    const visible = (el: Element) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none" && !el.closest("[aria-hidden=true], [data-bot-trap]");
    };
    const describe = (el: Element) => {
      const name = ((el as HTMLElement).getAttribute("aria-label") || (el as HTMLElement).innerText || (el as HTMLInputElement).value
        || el.getAttribute("placeholder") || el.id || "").replace(/\s+/g, " ").trim().slice(0, 50);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${typeof (el as HTMLElement).className === "string" && (el as HTMLElement).className ? `.${(el as HTMLElement).className.split(/\s+/).filter(Boolean).slice(0, 2).join(".")}` : ""} "${name}"`;
    };
    // Horizontal scroll and what sticks out past the right edge (outside a scrolling box of its own).
    const offenders: string[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      if (!visible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.right <= innerWidth + 1) continue;
      let clipped = false;
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { clipped = true; break; }
      }
      if (!clipped) offenders.push(`${describe(el)} right=${Math.round(rect.right)}`);
      if (offenders.length > 12) break;
    }
    // Tap targets. Inline links inside running text are exempt (WCAG 2.5.8); a checkbox or radio is measured by its label.
    const controls = Array.from(document.querySelectorAll<HTMLElement>("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=switch], [role=tab], [tabindex]:not([tabindex='-1'])"));
    const small: Array<{ what: string; w: number; h: number; primary: boolean }> = [];
    for (const el of controls) {
      if (!visible(el) || (el as HTMLButtonElement).disabled && el.tagName === "BUTTON" && false) continue;
      const input = el as HTMLInputElement;
      const box = (input.type === "checkbox" || input.type === "radio") && el.closest("label") ? el.closest("label")! : el;
      const rect = box.getBoundingClientRect();
      if (el.tagName === "A") {
        const block = el.parentElement;
        const text = block ? (block.innerText || "").trim() : "";
        const own = (el.innerText || "").trim();
        if (block && text.length > own.length + 8 && getComputedStyle(el).display === "inline") continue;
      }
      const cls = typeof el.className === "string" ? el.className : "";
      const primary = /\b(bare-button|ws-primary|ms-button|dj-video-button|dj-chip-solid|dj-wide|ms-primary|primary)\b/.test(cls)
        || (el.tagName === "BUTTON" && (el as HTMLButtonElement).type === "submit");
      const minimum = primary ? 44 : 24;
      if (rect.width < minimum - 0.5 || rect.height < minimum - 0.5) small.push({ what: describe(el), w: Math.round(rect.width), h: Math.round(rect.height), primary });
    }
    // Headings in order.
    const headings = Array.from(document.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6, [role=heading]")).filter(visible);
    const list = headings.map(el => `h${el.getAttribute("aria-level") ?? el.tagName.slice(1)} ${(el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 70)}`);
    const skips: string[] = [];
    let last = 0;
    for (const entry of list) {
      const level = Number(entry.slice(1, 2));
      if (last && level > last + 1) skips.push(`${entry} after h${last}`);
      last = level;
    }
    // Controls with no name (axe says it too; this is the quick list).
    const unnamed: string[] = [];
    for (const el of controls) {
      if (!visible(el)) continue;
      const labelled = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title")
        || ((el as HTMLInputElement).labels && (el as HTMLInputElement).labels!.length > 0) || (el.innerText || "").trim()
        || (el.tagName === "INPUT" && ["submit", "button"].includes((el as HTMLInputElement).type) && (el as HTMLInputElement).value)
        || el.querySelector("img[alt]:not([alt=''])");
      if (!labelled) unnamed.push(`${describe(el)} ${el.outerHTML.replace(/\s+/g, " ").slice(0, 220)}`);
    }
    // Clipped text: a box that hides what it holds.
    const clipped: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
      if (!visible(el) || !el.childNodes.length) continue;
      const style = getComputedStyle(el);
      const hidesX = /(hidden|clip)/.test(style.overflowX) || style.textOverflow === "ellipsis";
      const hidesY = /(hidden|clip)/.test(style.overflowY) || style.webkitLineClamp !== "none" && style.webkitLineClamp !== "";
      const hasText = Array.from(el.childNodes).some(node => node.nodeType === 3 && (node.textContent || "").trim());
      if (!hasText) continue;
      if ((hidesX && el.scrollWidth > el.clientWidth + 1) || (hidesY && el.scrollHeight > el.clientHeight + 2)) clipped.push(describe(el));
      if (clipped.length > 10) break;
    }
    const liveRegions = document.querySelectorAll("[role=status], [role=alert], [aria-live]").length;
    return { scrollWidth: scroller.scrollWidth, innerWidth, offenders, small, list, h1Count: list.filter(entry => entry.startsWith("h1")).length, skips,
      unnamed, clipped, liveRegions, text: document.body.innerText, url: location.href };
  });
  let axe: AuditResult["axe"] = null;
  if (await injectAxe(page)) {
    axe = await page.evaluate(async () => {
      const run = await (window as never as { axe: { run: (context: unknown, options: unknown) => Promise<{ violations: Array<{ id: string; impact: string | null; nodes: Array<{ target: string[]; failureSummary?: string }> }> }> } })
        .axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }, resultTypes: ["violations"] });
      return run.violations.map(violation => ({ id: violation.id, impact: violation.impact,
        nodes: violation.nodes.slice(0, 8).map(node => `${node.target.join(" ")}${node.failureSummary ? ` :: ${node.failureSummary.replace(/\s+/g, " ").slice(0, 200)}` : ""}`) }));
    }).catch(error => [{ id: "axe-error", impact: null, nodes: [String(error).slice(0, 200)] }]);
  }
  const focus = options.tab === false ? { stops: 0, invisible: [], offscreen: [], trapped: false } : await tabWalk(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: shot, fullPage: options.fullPage !== false }).catch(() => undefined);
  const result: AuditResult = {
    screen, width, url: measured.url.replace(/\/(capture-upload|your-jobs|claim)\/[^/?#]+/, "/$1/<token>"), shot,
    overflow: { scrollWidth: measured.scrollWidth, innerWidth: measured.innerWidth, offenders: measured.scrollWidth > measured.innerWidth ? measured.offenders : [] },
    smallTargets: measured.small, headings: { list: measured.list, h1Count: measured.h1Count, skips: measured.skips },
    unnamed: measured.unnamed, liveRegions: measured.liveRegions, clipped: measured.clipped, words: wordsOf(measured.text), focus, axe,
    notes: options.notes ?? [],
  };
  RESULTS.push(result);
  flush();
  return result;
}

/** The same screen at every width. */
export async function sweep(page: Page, screen: string, options: { tab?: boolean; notes?: string[]; widths?: readonly number[] } = {}) {
  const out: AuditResult[] = [];
  for (const width of options.widths ?? WIDTHS) out.push(await audit(page, screen, width, options));
  return out;
}

/** A 2x screenshot of the screen as it is (same page, same sign-in), for a finding cited as evidence. */
export async function evidenceShot(page: Page, name: string, width: number) {
  const height = width < 600 ? 844 : 900;
  const file = path.join(EVIDENCE, "screens", `evidence-${name}-${width}@2x.png`);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
    await page.waitForTimeout(500);
    await page.screenshot({ path: file, fullPage: true });
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
    await cdp.detach().catch(() => undefined);
    await page.setViewportSize({ width, height });
  }
  return file;
}

/** What the focused element is, in one line. */
export async function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "body";
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${(el.innerText || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 60)}"`;
  });
}

/** A line of the lane's log. */
export function note(line: string) {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  fs.appendFileSync(path.join(EVIDENCE, "driver-notes.log"), `${new Date().toISOString()} ${line}\n`);
}
