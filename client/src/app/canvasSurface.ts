/**
 * Which ground the browser canvas paints for a route.
 *
 * The canvas is the surface behind everything React renders: it shows during a
 * route transition (while the next route's lazy chunk is in flight and the
 * Suspense fallback has replaced the page shell), during overscroll, and below
 * a document shorter than the viewport. Every Blueprint shell paints its own
 * ground (`.minimal-site`, `.auth-shell`, `.workspace-shell`, `.bare`, `.staff`),
 * but those live *inside* the Suspense boundary, so none of them is mounted
 * during the gap. The canvas has to know the surface on its own.
 *
 * Every page, the staff console included, is on the site's paper (`#fffefa`,
 * `--site-paper`) since the dark look was removed on 2026-12-11, so there is one
 * surface. The module keeps its shape (a surface per pathname, stamped on
 * `<html>`) so the server, the prerenderer and `CanvasSurfaceSync` need no change
 * if a second ground ever returns.
 *
 * Kept free of React and browser globals so the client, the Express server, and
 * the prerenderer can all resolve a surface from a pathname.
 */
export type CanvasSurface = "light";

/** Page ground per surface. Mirrored by the `html` rule in `index.css`. */
export const canvasSurfaceColors: Record<CanvasSurface, string> = {
  light: "#fffefa", // --site-paper
};

export const defaultCanvasSurface: CanvasSurface = "light";

export function canvasSurfaceFor(_pathname: string): CanvasSurface {
  return defaultCanvasSurface;
}

/**
 * Stamps the resolved surface onto a document's `<html>` tag so the very first
 * paint uses the right ground, before the JS bundle has run. Used by the
 * prerenderer for its static documents and by the server for the SPA shell,
 * which is served for many routes and so cannot carry a baked-in surface. A
 * surface already stamped (an old value included) is replaced, not duplicated.
 */
export function stampCanvasSurface(html: string, pathname: string): string {
  const surface = canvasSurfaceFor(pathname);
  return html.replace(
    /<html\b([^>]*)>/i,
    (match, attrs: string) =>
      /\bdata-surface=/i.test(attrs)
        ? match.replace(/\bdata-surface="[^"]*"/i, `data-surface="${surface}"`)
        : `<html${attrs} data-surface="${surface}">`,
  );
}
