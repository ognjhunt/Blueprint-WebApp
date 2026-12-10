import type { Express } from "express";

// Images and videos once served from client/public and since deleted. Their
// addresses may be indexed, so each answers 301 to the home page, never 404.
// A prefix is listed only when nothing under it is still served.
const removedPublicAssetPrefixes = [
  "/generated/",
  "/editorial/",
  "/redesign/",
  "/proof/cup-evaluation/",
  "/illustrations/task-evaluation/",
];

const removedPublicAssetPaths = new Set([
  "/proof/blueprint-site-motion-loop.mp4",
  "/proof/blueprint-site-motion-loop-poster.png",
  "/siteworld-f5fd54898cfb-runtime-reference.png",
  "/siteworld-f5fd54898cfb-presentation-reference.png",
  "/brand/wordmark-paper.svg",
  // The example clips' JPEG posters (2026-12-10), now WebP.
  ...[
    "pack-orders", "palletize", "move-totes", "pharmacy", "grocery-restock", "hospital-carts",
    "fold-towels", "portion-food", "sort-parcels", "cafe-cups", "datacentre-cables", "greenhouse-tomatoes",
  ].map((slug) => `/example-clip-posters/${slug}.jpg`),
]);

export function isRemovedPublicAsset(pathname: string): boolean {
  return (
    removedPublicAssetPaths.has(pathname) ||
    removedPublicAssetPrefixes.some((prefix) => pathname.startsWith(prefix))
  );
}

export function redirectRemovedPublicAssets(app: Express): void {
  app.use((req, res, next) => {
    if ((req.method === "GET" || req.method === "HEAD") && isRemovedPublicAsset(req.path)) {
      return res.redirect(301, "/");
    }
    return next();
  });
}
