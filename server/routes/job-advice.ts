import { checkAttribution, recordOutcome } from "../utils/measurement";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import os from "node:os";
import multer from "multer";
import { logger } from "../logger";
import { Router, type Request } from "express";
import { JOB_CHECK_VIDEO_MAX_BYTES } from "../../client/src/lib/jobCheckVideo";
import { JobCheckVideoRefused, admitJobCheckVideoTry, claimJobCheckVideo, deleteJobCheckVideo, jobCheckVideoReading, jobCheckVideoStatus,
  storeJobCheckVideo } from "../utils/jobCheckVideo";
import { trackBackgroundWork } from "../utils/gracefulShutdown";
import { clientIpRateLimitKey } from "../utils/clientIp";
import { productionUpdatesEnabled } from "../utils/taskUpdateRuntime";
import { getUsableOpenAiApiKey } from "../utils/openaiApiHost";
import { managedIntakeEnabled } from "../utils/taskUpdateRuntime";
import { adviceRequest, getJobAdvice, reviewFailure } from "../utils/jobAdvice";
import { beginJobCheck } from "../utils/jobCheckArchive";
import { sendRateLimitedOpsAlert } from "../utils/opsProcessAlerts";

export { adviceRequest, getJobAdvice };
const router = Router();
// No request or daily limits: owner decision, 2026-12-18. The OpenAI
// project's own spend limit is the only cap on provider cost. So ops are told
// (counts only, never a visitor's words) when that money is gone and when this
// process runs far more checks than people would. Nobody is refused.
const CHECKS_AN_HOUR_ALERT = 500;
// With no Slack webhook there is nobody to tell, and the check's own log line already says why it failed.
const tellOps = (key: string, message: string) => {
  if (process.env.SLACK_WEBHOOK_URL) void sendRateLimitedOpsAlert(key, message);
};
let checkHour = 0;
let checksThisHour = 0;
function countPaidCheck() {
  const hour = Math.floor(Date.now() / 3_600_000);
  if (hour !== checkHour) { checkHour = hour; checksThisHour = 0; }
  if (++checksThisHour > CHECKS_AN_HOUR_ALERT) tellOps("job_check_volume",
    `:warning: Fullshift job check: more than ${CHECKS_AN_HOUR_ALERT} paid checks started this hour. None are refused; check the OpenAI spend.`);
}
router.post("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const input = adviceRequest.safeParse(req.body);
  if (!input.success || Object.keys(req.query).length) return res.sendStatus(400);
  if (!productionUpdatesEnabled()) return res.sendStatus(503);
  // A video the person added, once it has been read: what it shows goes to the review beside the task. One that was not
  // read, or is not held, changes nothing: the check runs on the words alone.
  const video = input.data.video;
  let seen: string | null = null;
  // Not held (never read, past its time, taken back) is one thing; a record that could not be read just now is another,
  // and the page is told which, so it does not give up a video the server still has (second review, 2026-12-21).
  let unreachable = false;
  if (video) {
    try {
      seen = await jobCheckVideoReading(video);
    } catch {
      unreachable = true;
    }
  }
  const check = beginJobCheck(input.data.task, req.get("X-Job-Check-Source"), input.data.emailLink, seen ? video : undefined, input.data.consent, checkAttribution(req));
  // The automatic second pass supplements the same displayed check with its video.
  const measured = req.get("X-Job-Check-Source") !== "video";
  if (measured) recordOutcome(req, res, "check_started", check.id);
  // Said with the answer, so the page claims a video only for an answer that had one.
  if (seen) res.set("X-Job-Check-Video", "used");
  else if (unreachable) res.set("X-Job-Check-Video", "unavailable");
  // A used video is kept as long as its check, not the one day an unused one gets.
  if (seen && video) void trackBackgroundWork(Promise.resolve(claimJobCheckVideo(video)).catch(() => false));
  if (!getUsableOpenAiApiKey()) {
    if (measured) recordOutcome(req, res, "check_failed", check.id);
    void check.finish({ failure: { reason: "disabled" } });
    logger.warn({ event: "job_review_failed", reason: "disabled" }, "Job review unavailable");
    return res.sendStatus(503);
  }
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const { flags, telemetry } = check;
  const start = performance.now();
  // Only the schema choice and durations. Never log a prompt, result, token or task identifier.
  function timings() {
    const reviewMs = Math.round(performance.now() - start);
    const { evidenceMs = 0, modelMs = 0 } = telemetry;
    if (!res.headersSent && !res.destroyed)
      res.set("Server-Timing", `evidence;dur=${evidenceMs}, model;dur=${modelMs}, review;dur=${reviewMs}`);
    return { compactReview: !!telemetry.compactReview, evidenceMs, modelMs, reviewMs };
  }
  let advice;
  countPaidCheck();
  try {
    advice = await getJobAdvice(input.data.task, controller.signal, undefined, flags, telemetry, seen ?? undefined);
  } catch (error) {
    // Only a coarse failure class. Never log the provider response or task.
    const failure = controller.signal.aborted ? { reason: "disconnected" } : reviewFailure(error);
    if (measured) recordOutcome(req, res, "check_failed", check.id);
    void check.finish({ failure });
    if (controller.signal.aborted) return;
    const timeout = failure.reason === "timeout";
    logger.warn({ event: "job_review_failed", timeout, ...failure, ...timings() }, "Job review unavailable");
    if (failure.reason === "quota" || failure.reason === "credits") tellOps("job_check_provider_exhausted",
      `:rotating_light: Fullshift job check is down for every visitor: OpenAI says ${failure.reason}. Check the project's limits and credit at OpenAI.`);
    return res.sendStatus(timeout ? 504 : 503);
  }
  void check.finish({ advice });
  if (controller.signal.aborted) return;
  logger.info({ event: "job_review_completed", flags: [...flags], clarification: !!advice.uncertain,
    overTenSeconds: performance.now() - start >= 10_000, ...timings() }, "Job review completed");
  if (measured) recordOutcome(req, res, "check_completed", check.id);
  // Only this server chooses the active catalog. Never take a mode from the model,
  // the visitor, local storage or a failed check of the private service.
  res.json(managedIntakeEnabled() ? { ...advice, managedReview: true } : advice);
});

/**
 * A video added to a job check on the home page (owner, 2026-12-20): `POST /api/job-check/video` takes one file in one
 * request and answers with its id once the sound-free copy is stored; reading it goes on after the answer, and
 * `GET /api/job-check/video/:id` says where that stands. The check then takes the id (`video` above).
 *
 * The job check has no limit of its own, and reading a video is a second paid service, so videos have their own limits.
 * A visitor's try is counted before a byte is read (`admitJobCheckVideoTry`); the video itself is counted against the
 * day once it is known to be one the box takes, before it is stored or read (`storeJobCheckVideo`). The upload is
 * spooled to disk, never held in memory, and the spooled file is deleted whatever happens.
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
    // The visitor as the server's own limiters key one (the address behind the proxy; one IPv6 allocation is one visitor).
    await admitJobCheckVideoTry(clientIpRateLimitKey(req));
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
  // The page can close the connection once the bytes are in: the person pressed "Remove video". The store asks before it
  // counts, keeps or reads anything, so a video taken back at that moment is not kept.
  let gone = false;
  res.once("close", () => { if (!res.writableEnded) gone = true; });
  // The spooled upload is deleted before the page hears back, whatever the outcome: by then it is gone from this disk.
  let stored: string | null = null;
  let failure: unknown;
  try {
    stored = (await storeJobCheckVideo(file, typeof req.body?.statement === "string" ? req.body.statement : "", clientIpRateLimitKey(req),
      undefined, () => !gone && !req.socket?.destroyed)).id;
  } catch (error) {
    failure = error;
  }
  await unlink(file.path).catch(() => undefined);
  if (stored && !gone) recordOutcome(req, res, "video_uploaded", stored);
  return stored ? res.status(201).json({ video: stored }) : refuse(res, failure);
});

router.get("/video/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!productionUpdatesEnabled()) return res.sendStatus(503);
  // A record that could not be read just now is not "no such video": the page asks again (review, 2026-12-20).
  let status;
  try {
    status = await jobCheckVideoStatus(req.params.id);
  } catch {
    return res.sendStatus(503);
  }
  return status ? res.json({ status }) : res.sendStatus(404);
});

/** The page that sent a video takes it back: its file and record are deleted now, not at the end of their time. */
router.delete("/video/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!productionUpdatesEnabled()) return res.sendStatus(503);
  try {
    return res.sendStatus(await deleteJobCheckVideo(req.params.id) ? 204 : 404);
  } catch {
    logger.warn({ event: "job_check_video_failed", phase: "delete" }, "Job check video could not be deleted");
    return res.sendStatus(503);
  }
});
export default router;
