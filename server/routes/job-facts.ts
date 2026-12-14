/**
 * `POST /api/job-facts/:token`: one tap on the site's quick questions (PACKAGE_E E1), or `{ remove: key }` to take an
 * answer off (owner, 2026-12-02: an answer read from the site's description, shown to it as "We read", can be removed).
 *
 * The credential is the site's own signed link, verified by the same function as every other owner
 * route on the job page (`verifyCaptureUploadToken`, owner scope); there is no second scheme. Rate
 * limiting is the global `/api` limiter in `server/index.ts`, as for `/api/site-task-brief`. Every
 * value is checked against the closed code lists; no free text is accepted. A tap on a question of the
 * job's brief (`{ custom, code, version }`) is checked against the brief the site's page shows now: a stale version, a question
 * it does not ask, or a choice it does not offer, is refused. A job whose site withdrew its recording
 * permission is refused and nothing is written.
 *
 * `GET /api/job-facts/:token/questions`: the questions the site's page asks now, read quickly (owner, 2026-11-30: the
 * quick questions adapt to the job from the moment it posts). The job brief's questions while it is current and used
 * (`siteJobBriefOf`), whether one may still land (`jobBriefPending`: the taps after posting read this quickly meanwhile,
 * never waiting), and the answers so far, with what the brief read from the description. A job with no current brief
 * gets one started, without waiting, as the status read does.
 * Owner link only; reads nothing else of the job.
 */
import { Router } from "express";
import { csrfProtection } from "../middleware/csrf";
import { logger } from "../logger";
import { verifyCaptureUploadToken } from "../utils/captureUploadToken";
import { errorForLog } from "../utils/contentionRetry";
import { JobFactsRefused, parseCustomJobFactTap, parseJobFactRemoval, parseJobFactTap, removeJobFactAnswer, saveCustomJobFactTap, saveJobFactTap,
  saveJobDates, saveOpenTo, saveRobotPreference } from "../utils/jobFacts";
import { OPEN_TO_NOT_SAVED, parseOpenTo } from "../../client/src/lib/openTo";
import { JOB_DATES_INVALID, JOB_DATES_NOT_SAVED, parseJobDates } from "../../client/src/lib/jobDates";
import { VISIT_RULES_NOT_SAVED, sanitizeVisitRules } from "../../client/src/lib/siteVisit";
import { ROBOT_PREFERENCE_NOT_SAVED, parseRobotPreference } from "../../client/src/lib/robotPreference";

const router = Router();

const NOT_SAVED = "Your answer could not be saved. Try again shortly.";
/** The brief's questions were written again while the page was open: nothing was saved, and the page shows the new ones. */
export const BRIEF_CHANGED = "These questions were just updated. Reload the page to answer the new ones.";

router.post("/:token", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner")
    return res.status(403).json({ ok: false, code: "job_facts_owner_link_required", error: "This link cannot change the job." });
  // A question of the job's brief names its row (`custom`); a catalog question, its key; an answer taken off, `remove`.
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body as Record<string, unknown> : null;
  const refused = (reason: string) => res.status(400).json({ ok: false, code: `job_facts_${reason}`, error: NOT_SAVED });
  let save: () => ReturnType<typeof saveJobFactTap>;
  if (body && "remove" in body) {
    const removal = parseJobFactRemoval(body);
    if (!removal.ok) return refused(removal.reason);
    save = () => removeJobFactAnswer(payload.requestId, removal.key);
  } else if (body && "custom" in body) {
    const parsed = parseCustomJobFactTap(body);
    if (!parsed.ok) return refused(parsed.reason);
    save = () => saveCustomJobFactTap(payload.requestId, parsed.tap);
  } else {
    const parsed = parseJobFactTap(req.body);
    if (!parsed.ok) return refused(parsed.reason);
    save = () => saveJobFactTap(payload.requestId, parsed.tap);
  }
  try {
    const jobFacts = await save();
    return res.json({ ok: true, jobFacts });
  } catch (error) {
    if (error instanceof JobFactsRefused) {
      if (error.code === "unknown_question" || error.code === "unknown_answer")
        return res.status(400).json({ ok: false, code: `job_facts_${error.code}`, error: NOT_SAVED });
      if (error.code === "brief_changed") return res.status(409).json({ ok: false, code: "job_facts_brief_changed", error: BRIEF_CHANGED });
      if (error.code === "consent_withdrawn") return res.status(409).json({ ok: false, code: "capture_processing_not_authorized",
        error: "Recording consent was withdrawn. Your job can no longer be changed." });
      if (error.code === "job_missing") return res.status(404).json({ ok: false, code: "job_facts_job_missing", error: NOT_SAVED });
    }
    logger.warn({ ...errorForLog(error), requestId: payload.requestId }, "Could not save a job fact");
    return res.status(503).json({ ok: false, code: "job_facts_unavailable", error: NOT_SAVED });
  }
});

/**
 * `POST /api/job-facts/:token/robot-kinds`: the kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`),
 * from Job settings. Exactly `{ robotKinds }`, a closed list of robot kinds, each once (an empty list is any kind), checked
 * as an offer's robot kinds are at save; anything else is refused and nothing is written. The owner link only.
 */
router.post("/:token/robot-kinds", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner")
    return res.status(403).json({ ok: false, code: "job_facts_owner_link_required", error: "This link cannot change the job." });
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body as Record<string, unknown> : null;
  const kinds = body && Object.keys(body).every(field => field === "robotKinds") ? parseRobotPreference(body.robotKinds) : null;
  if (!kinds) return res.status(400).json({ ok: false, code: "robot_kinds_invalid", error: ROBOT_PREFERENCE_NOT_SAVED });
  try {
    return res.json({ ok: true, robotKinds: await saveRobotPreference(payload.requestId, kinds) });
  } catch (error) {
    if (error instanceof JobFactsRefused) {
      if (error.code === "consent_withdrawn") return res.status(409).json({ ok: false, code: "capture_processing_not_authorized",
        error: "Recording consent was withdrawn. Your job can no longer be changed." });
      if (error.code === "job_missing") return res.status(404).json({ ok: false, code: "job_facts_job_missing", error: ROBOT_PREFERENCE_NOT_SAVED });
    }
    logger.warn({ error, requestId: payload.requestId }, "Could not save the site's robot preference");
    return res.status(503).json({ ok: false, code: "job_facts_unavailable", error: ROBOT_PREFERENCE_NOT_SAVED });
  }
});

/**
 * `POST /api/job-facts/:token/open-to`: what the site would be open to if a company looks like a good fit (design
 * 2026-12-14; `openTo.ts`), from the quick questions after posting and the job page. Exactly `{ openTo }`, a closed list,
 * each once, "Just exploring for now" alone (an empty list takes the answer off); anything else is refused and nothing is
 * written. The owner link only.
 */
router.post("/:token/open-to", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner")
    return res.status(403).json({ ok: false, code: "job_facts_owner_link_required", error: "This link cannot change the job." });
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body as Record<string, unknown> : null;
  const openTo = body && Object.keys(body).every(field => field === "openTo") ? parseOpenTo(body.openTo) : null;
  if (!openTo) return res.status(400).json({ ok: false, code: "open_to_invalid", error: OPEN_TO_NOT_SAVED });
  try {
    return res.json({ ok: true, openTo: await saveOpenTo(payload.requestId, openTo) });
  } catch (error) {
    if (error instanceof JobFactsRefused) {
      if (error.code === "consent_withdrawn") return res.status(409).json({ ok: false, code: "capture_processing_not_authorized",
        error: "Recording consent was withdrawn. Your job can no longer be changed." });
      if (error.code === "job_missing") return res.status(404).json({ ok: false, code: "job_facts_job_missing", error: OPEN_TO_NOT_SAVED });
    }
    logger.warn({ error, requestId: payload.requestId }, "Could not save what the site is open to");
    return res.status(503).json({ ok: false, code: "job_facts_unavailable", error: OPEN_TO_NOT_SAVED });
  }
});

/**
 * `POST /api/job-facts/:token/dates`: the job's optional start and end date (owner, 2026-12-08; `jobDates.ts`), from Job
 * settings. Exactly `{ start, end }`, each YYYY-MM-DD or empty (empty takes a date off), the end not before the start; anything
 * else is refused and nothing is written. The owner link only.
 */
router.post("/:token/dates", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner")
    return res.status(403).json({ ok: false, code: "job_facts_owner_link_required", error: "This link cannot change the job." });
  const parsed = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? parseJobDates(req.body) : null;
  if (!parsed?.ok) return res.status(400).json({ ok: false, code: "job_dates_invalid", error: JOB_DATES_INVALID });
  try {
    return res.json({ ok: true, dates: await saveJobDates(payload.requestId, parsed.dates) });
  } catch (error) {
    if (error instanceof JobFactsRefused) {
      if (error.code === "consent_withdrawn") return res.status(409).json({ ok: false, code: "capture_processing_not_authorized",
        error: "Recording consent was withdrawn. Your job can no longer be changed." });
      if (error.code === "job_missing") return res.status(404).json({ ok: false, code: "job_facts_job_missing", error: JOB_DATES_NOT_SAVED });
    }
    logger.warn({ error, requestId: payload.requestId }, "Could not save the site's job dates");
    return res.status(503).json({ ok: false, code: "job_facts_unavailable", error: JOB_DATES_NOT_SAVED });
  }
});

/**
 * `POST /api/job-facts/:token/visit-rules`: the site's rules for visitors (owner, 2026-12-08; `siteVisit.ts`). Exactly
 * `{ choices, arrive }`: any of the closed list of rules, and one arrival line of at most 200 characters; anything else is
 * refused and nothing is written. The owner link only. Companies read it only once they met the site, whether or not a
 * visit is planned.
 */
router.post("/:token/visit-rules", csrfProtection, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner")
    return res.status(403).json({ ok: false, code: "job_facts_owner_link_required", error: "This link cannot change the job." });
  const rules = sanitizeVisitRules(req.body);
  if (!rules) return res.status(400).json({ ok: false, code: "visit_rules_invalid", error: VISIT_RULES_NOT_SAVED });
  try {
    const { saveVisitRules, SiteVisitRefused } = await import("../utils/siteVisit");
    try { return res.json({ ok: true, visitRules: await saveVisitRules(payload.requestId, rules) }); }
    catch (error) {
      if (error instanceof SiteVisitRefused && error.code === "consent_withdrawn") return res.status(409).json({ ok: false, code: "capture_processing_not_authorized",
        error: "Recording consent was withdrawn. Your job can no longer be changed." });
      if (error instanceof SiteVisitRefused && error.code === "job_missing") return res.status(404).json({ ok: false, code: "job_facts_job_missing", error: VISIT_RULES_NOT_SAVED });
      throw error;
    }
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not save the site's rules for visitors");
    return res.status(503).json({ ok: false, code: "job_facts_unavailable", error: VISIT_RULES_NOT_SAVED });
  }
});

router.get("/:token/questions", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload || payload.scope !== "owner")
    return res.status(403).json({ ok: false, code: "job_facts_owner_link_required", error: "This link cannot read the job." });
  try {
    const { siteQuestionsRead } = await import("../utils/jobBrief");
    const read = await siteQuestionsRead(payload.requestId);
    if (!read) return res.status(404).json({ ok: false, code: "job_facts_job_missing" });
    return res.json({ ok: true, ...read });
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not read the job's quick questions");
    return res.status(503).json({ ok: false, code: "job_facts_unavailable" });
  }
});

export default router;
