/**
 * GET /api/public/job-offers?kind=<kind>: the listed deployment companies whose published offer takes a kind of job, each
 * with that offer's terms, for the post page once a person has described a job (`publicJobOffers.ts`; the row is
 * `JobOfferRow` in `client/src/lib/jobOffers.ts`). No sign-in.
 *
 * owner, 2026-12-16: a company's rate shows once a person has described a job of a kind the company takes; the public
 * company list (`/api/public/companies`) still carries no terms.
 *
 * Nothing of a site is read or shared here. Read at most once a minute per process; browsers keep no copy without asking
 * again (`private, no-cache`), as the company list does. About 60 reads a minute per address.
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { logger } from "../logger";
import { PILOT_OFFER_JOB_TYPES, type OfferJobType } from "../../client/src/lib/pilotOffers";
import { publicJobOffers } from "../utils/publicJobOffers";
import { createRateLimitRedisStore } from "../utils/rate-limit-redis";

const router = Router();

router.use(rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false,
  store: createRateLimitRedisStore("rl:public-job-offers:"),
  message: { error: "Too many tries in a short time. Wait a minute and try again.", code: "rate_limited" } }));

router.get("/", async (req: Request, res: Response) => {
  const kind = typeof req.query.kind === "string" ? req.query.kind : "";
  if (!(PILOT_OFFER_JOB_TYPES as readonly string[]).includes(kind)) {
    res.set("Cache-Control", "no-store");
    return res.status(400).json({ error: "Choose a kind of job from the list." });
  }
  try {
    const companies = await publicJobOffers(kind as OfferJobType);
    res.set("Cache-Control", "private, no-cache");
    return res.json({ companies });
  } catch (error) {
    logger.warn({ error }, "Could not read the deployment offers for a kind of job");
    res.set("Cache-Control", "no-store");
    return res.status(503).json({ companies: [], error: "The companies could not be loaded. Reload the page to try again." });
  }
});

export default router;
