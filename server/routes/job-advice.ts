import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import os from "node:os";
import multer from "multer";
import { logger } from "../logger";
import { Router, type Request } from "express";
import { JOB_CHECK_VIDEO_MAX_BYTES } from "../../client/src/lib/jobCheckVideo";
import { JobCheckVideoRefused, admitJobCheckVideo, claimJobCheckVideo, jobCheckVideoReading, jobCheckVideoStatus, storeJobCheckVideo } from "../utils/jobCheckVideo";
import { trackBackgroundWork } from "../utils/gracefulShutdown";
import { clientIp } from "../utils/clientIp";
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
  // A video the person added, once it has been read: what it shows goes to the review beside the task. One that was not
  // read, or is not held, changes nothing: the check runs on the words alone.
  const video = input.data.video;
  const seen = video ? await jobCheckVideoReading(video).catch(() => null) : null;
  const check = beginJobCheck(input.data.task, req.get("X-Job-Check-Source"), input.data.emailLink, seen ? video : undefined);
  // A used video is kept as long as its check, not the one day an unused one gets.
  if (seen && video) void trackBackgroundWork(Promise.resolve(claimJobCheckVideo(video)).catch(() => false));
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
    advice = await getJobAdvice(input.data.task, controller.signal, undefined, flags, telemetry, seen ?? undefined);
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

/**
 * A video added to a job check on the home page (owner, 2026-12-20): `POST /api/job-check/video` takes one file in one
 * request and answers with its id once the sound-free copy is stored; reading it goes on after the answer, and
 * `GET /api/job-check/video/:id` says where that stands. The check then takes the id (`video` above).
 *
 * The job check has no limit of its own, and reading a video is a second paid service, so a video is counted against its
 * own daily limits before a byte of it is read (`admitJobCheckVideo`). The upload is spooled to disk, never held in
 * memory, and the spooled file is deleted whatever happens.
 */
const upload = multer({
  storage: multer.diskStorage({ destination: os.tmpdir(), filename: (_req, _file, done) => done(null, `job-check-video-${randomUUID()}`) }),
  limits: { fileSize: JOB_CHECK_VIDEO_MAX_BYTES, files: 1, fields: 2, fieldSize: 200 },
});
type VideoRequest = Request & { file?: { path: string; size: number; originalname: string } };
const refuse = (res: { status(code: number): { json(body: unknown): unknown } }, error: unknown) => {
  const refused = error instanceof JobCheckVideoRefused ? error : new JobCheckVideoRefused(503, "video_unavailable");
  if (!(error instanceof JobCheckVideoRefused)) logger.warn({ event: "job_check_video_failed", phase: "route" }, "Job check video unavailable");
  res.status(refused.status).json({ code: refused.code });
};

router.post("/video", async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (Object.keys(req.query).length) return res.sendStatus(400);
  if (!productionUpdatesEnabled()) return res.sendStatus(503);
  // A body that says it is larger than a video may be is turned away before it is read (the form adds a few hundred bytes).
  if (Number(req.get("Content-Length")) > JOB_CHECK_VIDEO_MAX_BYTES + 65_536) return refuse(res, new JobCheckVideoRefused(413, "video_too_large"));
  try {
    // The visitor's address as the rest of the server reads it behind the proxy, so the per-visitor limit is per visitor.
    await admitJobCheckVideo(clientIp(req));
  } catch (error) {
    return refuse(res, error);
  }
  next();
}, (req, res, next) => {
  upload.single("video")(req, res, (error: unknown) => {
    if (!error) return next();
    const tooLarge = (error as { code?: unknown } | null)?.code === "LIMIT_FILE_SIZE";
    return tooLarge ? refuse(res, new JobCheckVideoRefused(413, "video_too_large")) : res.sendStatus(400);
  });
}, async (req: VideoRequest, res) => {
  const file = req.file;
  if (!file) return res.sendStatus(400);
  try {
    const { id } = await storeJobCheckVideo(file, typeof req.body?.statement === "string" ? req.body.statement : "");
    res.status(201).json({ video: id });
  } catch (error) {
    refuse(res, error);
  } finally {
    await unlink(file.path).catch(() => undefined);
  }
});

router.get("/video/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!productionUpdatesEnabled()) return res.sendStatus(503);
  const status = await jobCheckVideoStatus(req.params.id).catch(() => null);
  return status ? res.json({ status }) : res.sendStatus(404);
});
export default router;
