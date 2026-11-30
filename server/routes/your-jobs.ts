/**
 * "Your jobs" for a site without an account (owner, 2026-11-28): the list behind the sealed link we email to the
 * poster's own address (`posterJobsToken.ts`), from a job page or from the sign-in page's "Email me links to my jobs". The link is the credential, as the job link is for one job; it never comes
 * from a job's link alone. Three reads, all checked on every request: the list, a job's picture, and "Open", which makes
 * a fresh owner link to that one job for that press (`captureUploadUrlFor`, marked as reached through the email).
 */
import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { captureUploadUrlFor } from "../utils/captureUploadToken";
import { verifyPosterJobsToken } from "../utils/posterJobsToken";
import { listPosterJobs, posterOwnsJob } from "../utils/posterJobsList";
import { JOB_THUMBNAIL_VERSION } from "../utils/jobThumbnail";
import { logger } from "../logger";
import { csrfProtection } from "../middleware/csrf";
import { emailYourJobsSoon } from "../utils/yourJobsByEmail";

const router = Router();
const ENDED = { error: "This link has expired or does not work.", code: "poster_jobs_link_invalid" };
const JOB_ID = /^[A-Za-z0-9._-]{1,200}$/;

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

/**
 * "Email me links to my jobs" (the sign-in page; stress test S-3, owner-approved 2026-11-30): the address typed gets the
 * "Your jobs" email when it has jobs, within its limits and the network's (`yourJobsByEmail.ts`). The answer is the same
 * whatever the address, and comes before any of that work, so it tells nobody whether an address has jobs.
 */
router.post("/by-email", csrfProtection, (req, res) => {
  const body = z.object({ email: z.string().max(320) }).strict().safeParse(req.body ?? {});
  res.status(202).json({ ok: true });
  emailYourJobsSoon({ email: body.success ? body.data.email : null, network: String(req.ip ?? "") });
});

const thumbnailPath = (token: string) => (jobId: string) =>
  `/api/your-jobs/${encodeURIComponent(token)}/jobs/${encodeURIComponent(jobId)}/thumbnail`;

router.get("/:token", async (req, res) => {
  try {
    const poster = await verifyPosterJobsToken(String(req.params.token));
    if (!poster) return res.status(404).json(ENDED);
    const jobs = await listPosterJobs(poster.posterKey, thumbnailPath(String(req.params.token)));
    return res.json({ jobs });
  } catch (error) {
    logger.warn({ error }, "Could not read a site's list of jobs");
    return res.status(503).json({ error: "Your jobs could not be loaded. Try again shortly." });
  }
});

/** "Open": a fresh owner link to that one job, only when it is this poster's and not withdrawn. */
router.post("/:token/open", async (req, res) => {
  const parsed = z.object({ jobId: z.string().regex(JOB_ID) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose a job to open." });
  try {
    const poster = await verifyPosterJobsToken(String(req.params.token));
    if (!poster || !db) return res.status(404).json(ENDED);
    const record = (await db.collection("inboundRequests").doc(parsed.data.jobId).get()).data();
    if (!posterOwnsJob(record, poster.posterKey)) return res.status(404).json({ error: "This job is not in your list." });
    // The list was reached through the poster's own email, so this link is too.
    return res.json({ url: captureUploadUrlFor(parsed.data.jobId, "owner", { via: "email" }) });
  } catch (error) {
    logger.warn({ error }, "Could not open a job from a site's list");
    return res.status(503).json({ error: "That job could not be opened. Try again shortly." });
  }
});

/** A job's picture for its own site's list: the stored thumbnail its listing names, checked as the company route checks it. */
router.get("/:token/jobs/:jobId/thumbnail", async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  try {
    const poster = await verifyPosterJobsToken(String(req.params.token));
    const jobId = String(req.params.jobId);
    if (!poster || !db || !JOB_ID.test(jobId)) return res.status(404).end();
    const record = (await db.collection("inboundRequests").doc(jobId).get()).data();
    if (!posterOwnsJob(record, poster.posterKey)) return res.status(404).end();
    const listed = record.public_task_listing?.thumbnailDigest;
    const image = (await db.collection("taskThumbnails").doc(jobId).get()).data();
    if (!image || (image.consentVersion !== JOB_THUMBNAIL_VERSION && image.consentVersion !== "public-task-thumbnail-v1")
      || typeof listed !== "string" || image.digest !== listed) return res.status(404).end();
    const bytes = Buffer.from(String(image.pngBase64 ?? ""), "base64");
    if (createHash("sha256").update(bytes).digest("hex") !== image.digest) return res.status(404).end();
    return res.type("png").send(bytes);
  } catch {
    return res.status(503).end();
  }
});

export default router;
