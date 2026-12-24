/**
 * The job's video for an approved deployment company (package E, E3): `GET /api/company-media/jobs/:jobId/video.mp4`.
 *
 * The page's `<video>` element plays it with the ticket in its address (a media element cannot send the account's
 * token); the ticket is bound to the viewer, the job and the capture and lasts 15 minutes. Every request, including
 * every byte range the player asks for, re-reads the whole sharing rule and the viewer's approval
 * (`companyMediaAllowed`) before anything is fetched, then proxies the one range straight through from the Pipeline's
 * signed read (no copy on the website's disk).
 *
 * What this does NOT do: it does not stop a copy. The ticket is a 15-minute signed URL bound to the job, the capture and
 * the viewer; whoever holds it in that time can fetch the video without signing in, as long as the viewer stays an
 * approved deployment company and the job stays listed (both re-read on every request). A browser's request to open
 * the address as a page is refused and the player hides its download control; both only discourage saving.
 */
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { Router, type Response } from "express";
import { pipeline, type Readable } from "node:stream";

import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { companyMediaRefusal } from "../utils/companyJobPage";
import { TERMS_PROMPT } from "../../client/src/lib/companyResponses";
import { fetchCompanySimulation, fetchCompanySimulationViewer, storedCompanySimulation, verifyCompanySimulationTicket,
  verifyCompanySimulationViewerTicket } from "../utils/websiteCompanySimulation";
import { fetchCompanyClip, forwardableRange, storedCompanyClip, verifyCompanyClipTicket } from "../utils/websiteCompanyClip";
import { recordSimulationUse, startsSimulationDownload } from "../utils/simulationUse";

const router = Router();

/**
 * Stream an upstream body to the company's browser. `pipeline` carries errors and cancellation both ways: an upstream
 * error (a reset connection) ends only this response, in an error; a company that goes away destroys the body, which
 * cancels the upstream read. Never `.pipe()`, which leaves the source's error unhandled and can take the process down.
 */
/** How long a company media read may go without a byte from the Pipeline before it ends, as the artifact proxy has. */
export const COMPANY_MEDIA_IDLE_TIMEOUT_MS = 30_000;
const idleTimeoutMs = () => {
  const configured = Number(process.env.COMPANY_MEDIA_IDLE_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : COMPANY_MEDIA_IDLE_TIMEOUT_MS;
};

/**
 * The overall limit on one company download (planner, 20:55Z, J3), the video and the simulation alike: from the moment
 * the bytes were first asked of the Pipeline. Past it the response ends and the upstream read is cancelled, so a Pipeline
 * that trickles cannot hold a connection for ever. A resumed download asks again with a range.
 */
export const COMPANY_MEDIA_DEADLINE_MS = 30 * 60 * 1000;
const deadlineMs = () => {
  const configured = Number(process.env.COMPANY_MEDIA_DEADLINE_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : COMPANY_MEDIA_DEADLINE_MS;
};

export function sendThrough(body: Readable, res: Response, context: { jobId: string; kind: "clip" | "simulation"; askedAtMs?: number }): void {
  const askedAtMs = context.askedAtMs ?? Date.now();
  const deadline = setTimeout(() => body.destroy(Object.assign(new Error("company_media_deadline"), { code: "company_media_deadline" })),
    Math.max(0, askedAtMs + deadlineMs() - Date.now()));
  deadline.unref?.();
  // The timer measures ONLY the Pipeline's silence while we are asking it for bytes (planner, 20:35Z, H1). Time spent
  // waiting for the company to read (the response needs to drain, so `pipeline` has paused the upstream) does not count:
  // the timer stops while paused and starts again when the upstream is resumed. A Pipeline that stalls while we read
  // still ends this response within the timeout, and the pipeline cancels its read.
  const limit = idleTimeoutMs();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitingForCompany = () => body.isPaused() || res.writableNeedDrain;
  const stop = () => { if (timer) clearTimeout(timer); timer = undefined; };
  const arm = () => {
    stop();
    if (body.destroyed || waitingForCompany()) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (waitingForCompany()) return;
      body.destroy(Object.assign(new Error("company_media_idle_timeout"), { code: "company_media_idle_timeout" }));
    }, limit);
    timer.unref?.();
  };
  body.on("data", arm);
  body.on("pause", stop);
  body.on("resume", arm);
  res.on("drain", arm);
  arm();
  pipeline(body, res, error => {
    stop();
    clearTimeout(deadline);
    body.off("data", arm); body.off("pause", stop); body.off("resume", arm); res.off("drain", arm);
    if (!error) return;
    logger.warn({ jobId: context.jobId, kind: context.kind, code: (error as NodeJS.ErrnoException).code ?? null },
      "A company media stream ended early");
    if (!res.destroyed) res.destroy();
  });
}

router.get("/jobs/:jobId/video.mp4", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  const jobId = String(req.params.jobId), captureId = String(req.query.capture ?? ""), viewer = String(req.query.viewer ?? "");
  if (req.get("sec-fetch-dest") === "document" || req.get("sec-fetch-mode") === "navigate")
    return res.status(403).json({ error: "Watch the video on the job's page.", code: "company_clip_view_only" });
  if (!verifyCompanyClipTicket(jobId, captureId, viewer, req.query.expires, req.query.signature))
    return res.status(404).json({ error: "The video is not available.", code: "company_clip_unavailable" });
  if (!db) return res.status(503).json({ error: "The video is not available right now." });
  try {
    // The clip companies see: the current video's, or while a new one is prepared the one it replaces (finding D-8).
    const refusal = await companyMediaRefusal(jobId, captureId, viewer, undefined, "clip");
    if (refusal === "terms_acceptance_required") return res.status(403).json({ error: TERMS_PROMPT, code: refusal });
    if (refusal)
      return res.status(404).json({ error: "The video is not available.", code: "company_clip_unavailable" });
    const clip = storedCompanyClip((await db.collection("captureUploadSessions").doc(captureId).get()).data(), captureId);
    if (!clip) return res.status(404).json({ error: "The video is not available.", code: "company_clip_unavailable" });
    const askedAtMs = Date.now();
    const read = await fetchCompanyClip(jobId, clip, forwardableRange(req.get("range")));
    if (!read.ok) {
      if (read.status === 416) {
        if (read.contentRange) res.set("Content-Range", read.contentRange);
        return res.status(416).end();
      }
      if (read.status === 404) return res.status(404).json({ error: "The site's video is not available.", code: "company_clip_unavailable" });
      return res.status(503).json({ error: "The video is not available right now. Try again in a few minutes." });
    }
    res.status(read.status).set({ ...read.headers, "Content-Disposition": "inline" });
    sendThrough(read.body, res, { jobId, kind: "clip", askedAtMs });
  } catch (error) {
    logger.warn({ error, jobId }, "Company clip unavailable");
    if (!res.headersSent) return res.status(503).json({ error: "The video is not available right now. Try again in a few minutes." });
    res.destroy();
  }
});

/**
 * "Download the simulation" (E9 A; `COMPANY_SIMULATION_CONTRACT.md` section 2): the package a company downloads (the
 * job summary, the page's words as a PDF, is the other download, `site-worlds.ts`). Same ticket rule and the same
 * re-check on every request (every range); the zip is proxied straight through as `simulation-<version>.zip`
 * (`companySimulationFileName`), a name that names nothing of the site. A resumed download's range is passed through; the
 * Pipeline's 206 and 416 are passed back; its 403 (a configuration fault) is logged and shown as "not available right now".
 */
router.get("/jobs/:jobId/simulation.zip", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  const jobId = String(req.params.jobId), captureId = String(req.query.capture ?? ""), viewer = String(req.query.viewer ?? "");
  const unavailable = () => res.status(404).json({ error: "The simulation is not available.", code: "company_simulation_unavailable" });
  // Simulation is switched off (owner, 2026-12-24): nothing of one is served, whatever ticket is still held.
  if (!simulationOn()) return unavailable();
  if (!verifyCompanySimulationTicket(jobId, captureId, viewer, req.query.expires, req.query.signature)) return unavailable();
  if (!db) return res.status(503).json({ error: "The simulation is not available right now. Try again in a few minutes." });
  try {
    const refusal = await companyMediaRefusal(jobId, captureId, viewer);
    if (refusal === "terms_acceptance_required") return res.status(403).json({ error: TERMS_PROMPT, code: refusal });
    if (refusal) return unavailable();
    const reference = storedCompanySimulation((await db.collection("captureUploadSessions").doc(captureId).get()).data(), captureId);
    if (!reference) return unavailable();
    const askedAtMs = Date.now();
    const read = await fetchCompanySimulation(jobId, reference, forwardableRange(req.get("range")));
    if (!read.ok) {
      if (read.status === 416) {
        if (read.contentRange) res.set("Content-Range", read.contentRange);
        return res.status(416).end();
      }
      if (read.issuerRefused) logger.error({ jobId, captureId }, "The Pipeline refused the website's signed read of a company simulation");
      if (read.status === 404) return unavailable();
      return res.status(503).json({ error: "The simulation is not available right now. Try again in a few minutes." });
    }
    res.status(read.status).set(read.headers);
    // The owner's count of downloads (`simulationUse.ts`): a download started, not a resumed part; never waited for.
    if (req.method === "GET" && startsSimulationDownload(req.get("range"))) recordSimulationUse(jobId, viewer, "download");
    sendThrough(read.body, res, { jobId, kind: "simulation", askedAtMs });
  } catch (error) {
    logger.warn({ error, jobId }, "Company simulation unavailable");
    if (!res.headersSent) return res.status(503).json({ error: "The simulation is not available right now. Try again in a few minutes." });
    res.destroy();
  }
});

/**
 * The 3D view of a simulation built with SpAItial Proxima-1 (`website_company_simulation.v2`, owner, 2026-12-16): the job's
 * `scene.glb`, which the job page's viewer loads with the ticket in its address (`companySimulationViewerUrl`). Same rule
 * as the download and the splat viewer: a 15-minute ticket bound to the viewer, the job and the capture; on every request
 * the whole sharing rule, the viewer's approval and the stored record are read again (a withdrawal or a hold stops it at
 * once); the file is read whole through the Pipeline's signed route and checked against the stored viewer digest while it
 * streams (`fetchCompanySimulationViewer`); no copy on the website's disk. It is sent inline and an address opened as a
 * page is refused, as for the video. A record with no viewer (version 1, or `viewer: null`) answers "not available".
 */
router.get("/jobs/:jobId/scene.glb", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  const jobId = String(req.params.jobId), captureId = String(req.query.capture ?? ""), viewer = String(req.query.viewer ?? "");
  const unavailable = () => res.status(404).json({ error: "The 3D view is not available.", code: "company_simulation_viewer_unavailable" });
  if (!simulationOn()) return unavailable();
  if (req.get("sec-fetch-dest") === "document" || req.get("sec-fetch-mode") === "navigate")
    return res.status(403).json({ error: "View the simulation on the job's page.", code: "company_simulation_view_only" });
  if (!verifyCompanySimulationViewerTicket(jobId, captureId, viewer, req.query.expires, req.query.signature)) return unavailable();
  if (!db) return res.status(503).json({ error: "The 3D view is not available right now. Try again in a few minutes." });
  try {
    const refusal = await companyMediaRefusal(jobId, captureId, viewer);
    if (refusal === "terms_acceptance_required") return res.status(403).json({ error: TERMS_PROMPT, code: refusal });
    if (refusal) return unavailable();
    const reference = storedCompanySimulation((await db.collection("captureUploadSessions").doc(captureId).get()).data(), captureId);
    if (!reference) return unavailable();
    const askedAtMs = Date.now();
    const read = await fetchCompanySimulationViewer(jobId, reference);
    if (!read.ok) {
      if (read.issuerRefused) logger.error({ jobId, captureId }, "The Pipeline refused the website's signed read of a company simulation's 3D view");
      if (read.status === 404) return unavailable();
      return res.status(503).json({ error: "The 3D view is not available right now. Try again in a few minutes." });
    }
    res.status(read.status).set({ ...read.headers, "Content-Disposition": "inline" });
    // The owner's count of viewer opens (`simulationUse.ts`): a company's viewer loading the scene; never waited for.
    if (req.method === "GET") recordSimulationUse(jobId, viewer, "viewer_open");
    sendThrough(read.body, res, { jobId, kind: "simulation", askedAtMs });
  } catch (error) {
    logger.warn({ error, jobId }, "Company simulation 3D view unavailable");
    if (!res.headersSent) return res.status(503).json({ error: "The 3D view is not available right now. Try again in a few minutes." });
    res.destroy();
  }
});

export default router;
