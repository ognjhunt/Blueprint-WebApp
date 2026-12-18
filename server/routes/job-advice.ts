import { logger } from "../logger";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { consumeDailyCaps } from "../utils/durableDailyCaps";
import { productionUpdatesEnabled } from "../utils/taskUpdateRuntime";
import { getUsableOpenAiApiKey } from "../utils/openaiApiHost";
import { adviceRequest, getJobAdvice, reviewFailure, type ReviewFlag } from "../utils/jobAdvice";

export { adviceRequest, getJobAdvice };
const router = Router();
router.post("/", rateLimit({ windowMs: 60000, limit: 5, legacyHeaders: false }), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const input = adviceRequest.safeParse(req.body);
  if (!input.success || Object.keys(req.query).length) return res.sendStatus(400);
  if (!productionUpdatesEnabled() || !getUsableOpenAiApiKey()) {
    logger.warn({ event: "job_review_failed", reason: "disabled" }, "Job review unavailable");
    return res.sendStatus(503);
  }
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  try {
    const cap = await consumeDailyCaps({ scope: "job_advice", failClosed: true, idempotencyKey: null, caps: [
      { name: "job_advice_network", subject: req.ip || "unknown", limit: 25 },
      { name: "job_advice_total", limit: 500 },
    ] });
    if (!cap.allowed) {
      logger.warn({ event: "job_review_failed", reason: "daily_cap" }, "Job review unavailable");
      return res.sendStatus(429);
    }
    if (controller.signal.aborted) return;
    const flags = new Set<ReviewFlag>();
    const start = performance.now();
    const advice = await getJobAdvice(input.data.task, controller.signal, undefined, flags);
    if (controller.signal.aborted) return;
    logger.info({ event: "job_review_completed", flags: [...flags], clarification: !!advice.uncertain,
      overTenSeconds: performance.now() - start >= 10_000 }, "Job review completed");
    res.json(advice);
  } catch (error) {
    if (controller.signal.aborted) return;
    // Only a coarse failure class. Never log the provider response or task.
    const failure = reviewFailure(error);
    const timeout = failure.reason === "timeout";
    logger.warn({ event: "job_review_failed", timeout, ...failure }, "Job review unavailable");
    res.sendStatus(timeout ? 504 : 503);
  }
});
export default router;
