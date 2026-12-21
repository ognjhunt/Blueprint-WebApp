import { Router } from "express";
import { jobCheckVideoAvailable } from "../utils/jobCheckVideo";
import { productionUpdatesEnabled } from "../utils/taskUpdateRuntime";

/**
 * `GET /api/public/job-check-video`: whether the home box should offer "Add video" at all (owner, 2026-12-20). True when
 * the job check is on, a video reader can run and videos are not switched off. The home page asks once it is idle and
 * takes the button away on a plain no, so a visitor is never offered a video that could not be read. It says nothing
 * else, is the same for every visitor, and counts nothing.
 */
const router = Router();
router.get("/", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json({ available: productionUpdatesEnabled() && jobCheckVideoAvailable() });
});
export default router;
