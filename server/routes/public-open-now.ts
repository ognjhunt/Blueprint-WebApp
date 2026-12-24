/**
 * GET /api/public/open-now: the work listed to deployment companies right now, as counts only (owner-approved,
 * 2026-12-07; `openNowDemand.ts`). No sign-in. A kind of job with its count, the states where that kind has at least
 * three listed jobs, and the rest as "elsewhere"; never a site's words, a city, a title, a date, an id or one job.
 * Read at most once in ten minutes per process (`openNowDemand.ts`; a withdrawal empties that cache at once). Browsers keep
 * no copy without asking again (`private, no-cache`, answered 304 by its ETag when unchanged), as `public-live-jobs.ts`
 * does, so a withdrawn job leaves the counts on the next read.
 */
import { Router, type Request, type Response } from "express";
import { logger } from "../logger";
import { listOpenNowRows } from "../utils/taskBrowse";
import { cachedOpenNowDemand, openNowDemand } from "../utils/openNowDemand";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  try {
    const demand = await cachedOpenNowDemand(async readAt => {
      const rows = await listOpenNowRows({ shared: true });
      readAt((rows as { readAtMs?: number }).readAtMs);
      return openNowDemand(rows);
    });
    res.set("Cache-Control", "private, no-cache");
    return res.json(demand);
  } catch (error) {
    logger.warn({ error }, "Could not count the open jobs");
    res.set("Cache-Control", "no-store");
    return res.status(503).json({ total: 0, kinds: [], error: "Open jobs are not available right now." });
  }
});

export default router;
