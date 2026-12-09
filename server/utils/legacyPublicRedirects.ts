import type { Express, Request } from "express";

import { minimalMarketingRedirects, queryDroppingRedirects } from "../../client/src/data/minimalPublicSite";

/** Old public addresses: each answers 301 to where it lands today, carrying the query string. */
export function registerLegacyPublicRedirects(app: Express): void {
  const legacyPublicRedirects: Array<{
    from: string;
    to: string | ((req: Request) => string);
  }> = [
    ...Object.entries(minimalMarketingRedirects).map(([from, to]) => ({ from, to })),
    { from: "/contact", to: (req) => ["robot_team", "robot-team"].includes(String(req.query.persona || req.query.buyerType || "")) ? "/contact/robot-team" : "/post" },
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
