/**
 * The part of the site's stylesheet one prerendered page needs to paint.
 *
 * Every page links the whole stylesheet (about 220 KB, every surface's rules),
 * and a stylesheet in <head> blocks the first paint until it has downloaded:
 * a phone shows nothing until then, though a page uses about 7% of it. The
 * prerender step therefore inlines, per page, only the rules whose selectors
 * match that page's markup, and loads the whole stylesheet without blocking
 * (`deferStylesheets`). A page whose chunk brings stylesheets of its own
 * (`client/src/components/site/jobListStyles.ts`) is matched against those
 * too, and they load the same way after the site's. main.tsx waits for every
 * stylesheet before React replaces the prerendered markup, so nothing the
 * client draws is unstyled.
 *
 * Matching errs toward keeping a rule: a selector the DOM cannot evaluate is
 * kept, and so is one that would match once hovered or focused (its dynamic
 * pseudo-classes and pseudo-elements are dropped before matching). State the
 * client adds later (an open menu) comes with the whole stylesheet.
 */
import { JSDOM } from "jsdom";
import postcss, { type AtRule, type ChildNode, type Root, type Rule } from "postcss";

// Pseudo-classes that depend on what the visitor does, not on the markup.
const DYNAMIC_PSEUDO_CLASSES = [
  "hover",
  "focus",
  "focus-visible",
  "focus-within",
  "active",
  "visited",
  "target",
  "autofill",
  "-webkit-autofill",
  "placeholder-shown",
  "user-invalid",
  "invalid",
];

const PSEUDO_ELEMENT = /::?(?:before|after|first-line|first-letter|placeholder|selection|marker|backdrop|file-selector-button|-webkit-[a-z-]+|-moz-[a-z-]+|-ms-[a-z-]+)(?:\([^)]*\))?/gi;
const DYNAMIC_PSEUDO = new RegExp(`:(?:${DYNAMIC_PSEUDO_CLASSES.join("|")})(?![a-z-])`, "gi");

/** The selector with the parts the markup cannot decide taken out. */
export function staticSelector(selector: string): string {
  const stripped = selector.replace(PSEUDO_ELEMENT, "").replace(DYNAMIC_PSEUDO, "").trim();
  // A selector that was only pseudo parts (`::selection`) applies anywhere.
  if (!stripped) return "*";
  // A compound left empty beside a combinator (`.a>:hover`) is any element.
  return stripped.replace(/(^|[>+~])(?=[>+~]|$)/g, "$1*");
}

function selectorMatches(document: Document, selector: string): boolean {
  // The static form matches wherever the selector could, so it alone decides.
  try {
    return document.querySelector(staticSelector(selector)) !== null;
  } catch {
    // The DOM cannot evaluate it (`:not()` left empty, an unknown pseudo): keep it.
    return true;
  }
}

function animationNames(value: string): string[] {
  return value.split(",").map((part) => part.trim().split(/\s+/)).flat();
}

/**
 * Drops from `root` every rule no element of `document` matches, and every
 * at-rule left empty. Font faces, keyframes a kept rule names and rules with
 * no selector of their own (`@page`) are kept.
 */
function pruneUnmatched(root: Root, document: Document): void {
  const usedAnimations = new Set<string>();
  root.walkRules((rule: Rule) => {
    if (rule.parent?.type === "atrule" && /keyframes$/i.test((rule.parent as AtRule).name)) return;
    const kept = rule.selectors.filter((selector) => selectorMatches(document, selector));
    if (!kept.length) {
      rule.remove();
      return;
    }
    if (kept.length !== rule.selectors.length) rule.selectors = kept;
    rule.walkDecls(/^(?:-webkit-)?animation(?:-name)?$/i, (decl) => {
      for (const name of animationNames(decl.value)) usedAnimations.add(name);
    });
  });
  root.walkAtRules((atRule: AtRule) => {
    if (/keyframes$/i.test(atRule.name) && !usedAnimations.has(atRule.params.trim())) atRule.remove();
  });
  // Innermost first, so an @media holding only an emptied @supports goes too.
  const emptyGroups: AtRule[] = [];
  root.walkAtRules((atRule: AtRule) => {
    if (/^(?:media|supports|container|layer|document)$/i.test(atRule.name)) emptyGroups.push(atRule);
  });
  for (const group of emptyGroups.reverse()) {
    if (!group.nodes?.some((node: ChildNode) => node.type !== "comment")) group.remove();
  }
}

export function criticalCss(css: string, html: string): string {
  const { window } = new JSDOM(html);
  try {
    const root = postcss.parse(css);
    pruneUnmatched(root, window.document);
    return root.toString().trim();
  } finally {
    window.close();
  }
}

/**
 * Inlines `critical` where the page's stylesheet link for `hrefs[0]` (the
 * site's) was and loads every stylesheet in `hrefs`, in that order, without
 * blocking: each is preloaded, applied as `media="print"` and switched to all
 * media once loaded (the handler the production CSP's hash covers), with a
 * plain link for browsers without JavaScript. The rest of `hrefs` are the
 * page's own stylesheets, which come after the site's as the client adds them.
 *
 * `prefetch` are the stylesheets of the page a visitor usually opens next.
 * Those this page does not link are prefetched: fetched at idle priority into
 * the HTTP cache and never applied here, so the next page does not wait for
 * them. When the client opens that page in place, Vite's preload helper still
 * adds them as stylesheets: it skips only a link that is rel="stylesheet".
 */
export function deferStylesheets(html: string, hrefs: string[], critical: string, prefetch: string[] = []): string {
  const [first] = hrefs;
  const link = new RegExp(`<link rel="stylesheet" crossorigin href="${(first ?? "").replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}">`);
  if (!first || !link.test(html)) throw new Error(`No blocking stylesheet link for ${first} in the prerendered page.`);
  const replacement = [
    `<style data-critical-css>${critical.replace(/<\/style/gi, "<\\/style")}</style>`,
    ...hrefs.flatMap((href) => [
      // A print-media stylesheet is fetched at idle priority; the preload keeps
      // it as early as a blocking one, since the client waits for it.
      `<link rel="preload" as="style" crossorigin href="${href}">`,
      `<link rel="stylesheet" crossorigin href="${href}" media="print" onload="this.media='all'">`,
      `<noscript><link rel="stylesheet" crossorigin href="${href}"></noscript>`,
    ]),
    // `crossorigin` as on the next page's own links, so its request is answered from this cache entry.
    ...prefetch.filter((href) => !hrefs.includes(href)).map((href) => `<link rel="prefetch" as="style" crossorigin href="${href}">`),
  ].join("\n    ");
  // A function, so a `$'` in the rules (`[href$='.pdf']`) is not read as a replacement pattern.
  return html.replace(link, () => replacement);
}
