import type { Express, Request } from "express";

import { minimalMarketingRedirects, queryDroppingRedirects } from "../../client/src/data/minimalPublicSite";

/** Old public addresses: each answers 301 to where it lands today, carrying the query string. */
export function registerLegacyPublicRedirects(app: Express): void {
  const legacyPublicRedirects: Array<{
    from: string;
    to: string | ((req: Request) => string);
  }> = [
    ...Object.entries(minimalMarketingRedirects).map(([from, to]) => ({ from, to })),
    { from: "/product", to: "/" },
    { from: "/readiness", to: "/" },
    { from: "/readiness-pack", to: "/" },
    { from: "/quality-standard", to: "/" },
    { from: "/for-robot-integrators", to: "/jobs" },
    { from: "/contact", to: (req) => ["robot_team", "robot-team"].includes(String(req.query.persona || req.query.buyerType || "")) ? "/contact/robot-team" : "/post" },
    { from: "/world-models", to: "/jobs" },
    { from: "/world-models/:slug", to: "/jobs" },
    { from: "/agents", to: "/contact/robot-team?persona=robot-team&source=server-redirect" },
    // The capturer network and its app pages are retired for now: sites film
    // their own tasks. Every old entry point lands on the site start page.
    { from: "/capture", to: "/post" },
    { from: "/capture-app", to: "/post" },
    { from: "/capture-app/launch-access", to: "/post" },
    { from: "/signup/capturer", to: "/post" },
    { from: "/capture-jobs", to: "/post" },
    { from: "/capture-network", to: "/post" },
    { from: "/capturer", to: "/post" },
    { from: "/capturers", to: "/post" },
    { from: "/capturer-access", to: "/post" },
    { from: "/become-a-capturer", to: "/post" },
    { from: "/for-capturers", to: "/post" },
    { from: "/earn", to: "/post" },
    { from: "/sample-deliverables", to: "/#how-it-works" },
    { from: "/launch-map", to: "/post" },
    { from: "/updates", to: "/" },
    { from: "/careers", to: "/contact/robot-team?persona=robot-team&source=server-redirect" },
    // Help lands on the site start page (sites are the primary audience); the
    // client router's /help alias sends the same place.
    { from: "/help", to: "/post" },
    { from: "/help/contact", to: "/post" },
    { from: "/help/category/:categorySlug", to: "/post" },
    { from: "/help/article/:articleSlug", to: "/post" },
    // Every legacy target is a final destination: one 301, never a chain
    // through another legacy path such as /proof or /pricing.
    { from: "/pilot-exchange", to: "/#how-it-works" },
    { from: "/pilot-exchange-guide", to: "/#how-it-works" },
    { from: "/qualified-opportunities", to: "/#how-it-works" },
    { from: "/qualified-opportunities-guide", to: "/#how-it-works" },
    { from: "/solutions", to: "/" },
    { from: "/docs", to: "/#how-it-works" },
    { from: "/exact-site-hosted-review", to: "/" },
    { from: "/sample-evaluation", to: "/#how-it-works" },
    { from: "/case-studies", to: "/#how-it-works" },
    {
      from: "/book-exact-site-review",
      to: "/contact/robot-team?persona=robot-team&buyerType=robot_team&interest=task-evaluation-run&path=task-evaluation-run&requestedOutputs=Task%20Evaluation%20Run&source=book-exact-site-review",
    },
    { from: "/policy-shortlist", to: "/questions" },
    { from: "/robot-match", to: "/questions" },
    { from: "/policy-improvement-run", to: "/questions" },
    { from: "/post-training-data-package", to: "/questions" },
    { from: "/post-training-policy-improvement-package", to: "/questions" },
    { from: "/data-packages", to: "/questions" },
    // Bare bones (2026-11-11): "Jobs we support" folded into How it works, "About" into the Questions page.
    { from: "/jobs-we-support", to: "/#how-it-works" },
    { from: "/about", to: "/questions#who-we-are" },
    { from: "/blog", to: "/" },
    { from: "/environments", to: "/#how-it-works" },
    { from: "/marketplace", to: "/jobs" },
    { from: "/site-worlds", to: "/jobs" },
    { from: "/site-worlds/:slug", to: "/jobs" },
    { from: "/site-worlds/:slug/start", to: "/jobs" },
    { from: "/site-worlds/:slug/workspace", to: "/jobs" },
  ];

  legacyPublicRedirects.forEach(({ from, to }) => {
    app.get([from, `${from}/`], (req, res) => {
      const queryStart = req.originalUrl.indexOf("?");
      // A retired link that carried a credential loses its query on the way out.
      const query = queryStart >= 0 && !queryDroppingRedirects.has(from) ? req.originalUrl.slice(queryStart + 1) : "";
      const target = typeof to === "function" ? to(req) : to;
      const [targetPath, targetHash] = target.split("#");
      const separator = query ? (targetPath.includes("?") ? "&" : "?") : "";
      return res.redirect(301, `${targetPath}${separator}${query}${targetHash ? `#${targetHash}` : ""}`);
    });
  });
}
