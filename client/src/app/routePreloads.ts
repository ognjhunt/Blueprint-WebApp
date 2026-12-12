/**
 * The up-front tags for a page's own files (`<link rel="modulepreload">` for
 * its chunks, `<link rel="stylesheet">` for their CSS), put into the HTML the
 * page is served in. Shared by the prerenderer, which writes them into each
 * prerendered page, and the server, which adds them to the boot shell for the
 * signed-in pages listed in `ROUTE_PRELOADS_FILE`. Kept free of React and
 * browser globals.
 */

const isStylesheet = (tag: string) => /^<link rel="stylesheet"/.test(tag);

/** `lines` after the last match of `after` in `html`, or before `</head>` when there is none. */
function insertAfterLast(html: string, after: RegExp, lines: readonly string[]): string {
  if (!lines.length) return html;
  const last = [...html.matchAll(after)].pop();
  if (!last || last.index === undefined) {
    return html.replace("</head>", `${lines.join("\n")}\n</head>`);
  }
  const at = last.index + last[0].length;
  return `${html.slice(0, at)}${lines.map((line) => `    ${line}\n`).join("")}${html.slice(at)}`;
}

/**
 * Puts the scripts' tags after the template's own preloads, so the entry's
 * files are asked for first, and the stylesheets after the template's own
 * stylesheet, where the page's code would add them: a page's rule wins a tie
 * with the site's stylesheet, as it does when the page's code links it.
 */
export function injectRoutePreloads(template: string, tags: readonly string[]): string {
  if (!tags.length) return template;
  const withScripts = insertAfterLast(template, /<link rel="modulepreload"[^>]*>\n?/g, tags.filter((tag) => !isStylesheet(tag)));
  return insertAfterLast(withScripts, /<link rel="stylesheet"[^>]*>\n?/g, tags.filter(isStylesheet));
}
