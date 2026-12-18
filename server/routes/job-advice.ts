import { logger } from "../logger";
import { Router } from "express";
import { productionUpdatesEnabled } from "../utils/taskUpdateRuntime";
import { getUsableOpenAiApiKey } from "../utils/openaiApiHost";
import { adviceRequest, getJobAdvice, reviewFailure } from "../utils/jobAdvice";
import { beginJobCheck } from "../utils/jobCheckArchive";

export { adviceRequest, getJobAdvice };
const router = Router();
// No request or daily limits: owner decision, 2026-12-18. The OpenAI
// project's own spend limit is the only cap on provider cost.
router.post("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const input = adviceRequest.safeParse(req.body);
  if (!input.success || Object.keys(req.query).length) return res.sendStatus(400);
  if (!productionUpdatesEnabled()) return res.sendStatus(503);
  const check = beginJobCheck(input.data.task, req.get("X-Job-Check-Source"), input.data.emailLink);
  if (!getUsableOpenAiApiKey()) {
    void check.finish({ failure: { reason: "disabled" } });
    logger.warn({ event: "job_review_failed", reason: "disabled" }, "Job review unavailable");
    return res.sendStatus(503);
  }
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const { flags, telemetry } = check;
  const start = performance.now();
  let advice;
  try {
    advice = await getJobAdvice(input.data.task, controller.signal, undefined, flags, telemetry);
  } catch (error) {
    // Only a coarse failure class. Never log the provider response or task.
    const failure = controller.signal.aborted ? { reason: "disconnected" } : reviewFailure(error);
    void check.finish({ failure });
    if (controller.signal.aborted) return;
    const timeout = failure.reason === "timeout";
    logger.warn({ event: "job_review_failed", timeout, ...failure }, "Job review unavailable");
    return res.sendStatus(timeout ? 504 : 503);
  }
  void check.finish({ advice });
  if (controller.signal.aborted) return;
  logger.info({ event: "job_review_completed", flags: [...flags], clarification: !!advice.uncertain,
    overTenSeconds: performance.now() - start >= 10_000 }, "Job review completed");
  res.json(advice);
});
export default router;
