/**
 * GET /api/public/open-now: the work listed to deployment companies right now, as counts only (owner-approved,
 * 2026-12-07; `openNowDemand.ts`). No sign-in. A kind of job with its count, the states where that kind has at least
 * three listed jobs, and the rest as "elsewhere"; never a site's words, a city, a title, a date, an id or one job.
 * Read at most once in ten minutes per process, and browsers may keep it for the same time.
 */
import { Router, type Request, type Response } from "express";
import { logger } from "../logger";
import { listOpenNowRows } from "../utils/taskBrowse";
import { cachedOpenNowDemand, openNowDemand, OPEN_NOW_FRESH_MS } from "../utils/openNowDemand";

const router = Router();

router.get("/", async (_req: Request, res: Response) => {
  try {
    const demand = await cachedOpenNowDemand(async () => openNowDemand(await listOpenNowRows()));
    res.set("Cache-Control", `public, max-age=${Math.floor(OPEN_NOW_FRESH_MS / 1000)}`);
    return res.json(demand);
  } catch (error) {
    logger.warn({ error }, "Could not count the open jobs");
    res.set("Cache-Control", "no-store");
    return res.status(503).json({ total: 0, kinds: [], error: "Open jobs are not available right now." });
  }
});

export default router;
