/**
 * The status of a company's page (`/companies/:slug`): a real 404 for a company that does not exist, for link checkers
 * and crawlers that run no scripts. The page itself is the same document either way, and says so once it runs. Anything
 * not surely missing is passed on and served 200 as before: a failed or slow read must not remove a real page.
 */
import { Router } from "express";
import { logger } from "../logger";
import { COMPANY_SLUG } from "../../client/src/lib/companyProfiles";
import { companyPageListed } from "../utils/companyProfiles";
import { shellFor } from "../utils/publicShell";

/** The longest a page waits to learn whether its company exists; after that it is served as it is. */
const LOOKUP_LIMIT_MS = 800;

export function companyPageRouter(limitMs = LOOKUP_LIMIT_MS): Router {
  const router = Router();
  router.get("/companies/:slug", async (req, res, next) => {
    const slug = String(req.params.slug || "");
    // A file's name is left to the static server.
    if (slug.includes(".")) return next();
    try {
      if (COMPANY_SLUG.test(slug)) {
        let timer: NodeJS.Timeout | undefined;
        const listed = await Promise.race([companyPageListed(slug),
          new Promise<null>((resolve) => { timer = setTimeout(resolve, limitMs, null); })])
          .finally(() => clearTimeout(timer));
        if (listed !== false) return next();
      }
      const shell = await shellFor(req.path, req.originalUrl);
      if (!shell) return next();
      // Not kept: a company listed a moment ago through another server process is there on the next load.
      res.status(404).type("html").set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" }).send(shell);
    } catch (error) {
      logger.warn({ error }, "Could not tell whether a company page exists");
      next();
    }
  });
  return router;
}
