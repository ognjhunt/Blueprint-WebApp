import type { Express, Request } from "express";

import { minimalMarketingRedirects, queryDroppingRedirects } from "../../client/src/data/minimalPublicSite";
import { isRobotTeamSignup, siteSignupDestination } from "../../client/src/lib/siteOnboarding";

/** Old public addresses: each answers 301 to where it lands today, carrying the query string. */
export function registerLegacyPublicRedirects(app: Express): void {
  // A site's sign-up addresses lead to posting a job. Answered here, the sign-up page is never loaded first only to move
  // on. A company's invitation and the robot-team persona stay on the sign-up page. The query each alias adds is the one
  // its client route adds (`routes.tsx`); the kept keys and the /claim rule are `siteSignupDestination`'s.
  const siteSignups: Array<[string, string]> = [
    ["/signup", ""],
    ["/signup/business", ""],
    ["/signup/site-operator", "buyerType=site_operator&source=signup-route"],
    ["/off-waitlist-signup", ""],
    ["/join", ""],
  ];
  for (const [from, added] of siteSignups) {
    app.get(from, (req, res, next) => {
      const queryStart = req.originalUrl.indexOf("?");
      const own = queryStart >= 0 ? req.originalUrl.slice(queryStart + 1) : "";
      const search = `?${[added, own].filter(Boolean).join("&")}`;
      if (isRobotTeamSignup(search)) return next();
      res.set("Cache-Control", "no-store");
      return res.redirect(302, siteSignupDestination(search));
    });
  }

  const legacyPublicRedirects: Array<{
    from: string;
    to: string | ((req: Request) => string);
  }> = [
    ...Object.entries(minimalMarketingRedirects).map(([from, to]) => ({ from, to })),
    { from: "/proof/blueprint-proof-reel.mp4", to: "/proof/fullshift-proof-reel.mp4" },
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
