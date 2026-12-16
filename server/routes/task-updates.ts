import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { COMPANY_SLUG } from "../../client/src/lib/companySlug";
import { BARRIERS } from "../../client/src/lib/taskUpdates";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { requireExecutionRole } from "../middleware/requireAdminRole";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { requestSchema, requestUpdate, reviewChange, reviewUpdates, stateCode, stopUpdate, verifyUpdate } from "../utils/taskUpdates";

const router = Router();

// Until permission, retention and delivery are approved this surface exists only in the demo harness.
export function demoUpdatesEnabled(env = process.env) {
  return (env.NODE_ENV === "test" || env.NODE_ENV === "development")
    && /^demo-blueprint-reliability(?:-a|-b)?$/.test(env.GOOGLE_CLOUD_PROJECT ?? "")
    && /^127\.0\.0\.1:\d+$/.test(env.FIRESTORE_EMULATOR_HOST ?? "")
    && /^127\.0\.0\.1:\d+$/.test(env.FIREBASE_AUTH_EMULATOR_HOST ?? "")
    && !env.FIELD_ENCRYPTION_KMS_KEY_NAME;
}
router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!demoUpdatesEnabled()) return res.sendStatus(404);
  next();
});
router.use(rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false }));

function handle(run: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try { await run(req, res); }
    catch (error) {
      res.status(error instanceof z.ZodError ? 400 : 503).json({ ok: false });
    }
  };
}
// Keep the challenge lifecycle out of both the public response and its ordinary timing.
async function padded<T>(action: Promise<T>) {
  const [result] = await Promise.all([action, new Promise(resolve => setTimeout(resolve, 500))]);
  return result;
}
router.post("/request", handle(async (req, res) => {
  const input = requestSchema.parse(req.body);
  await padded(requestUpdate(input, req.ip || "unknown"));
  // Same receipt for suppressed, duplicate, capped and new addresses.
  res.status(202).json({ ok: true });
}));

const verify = z.object({ request: requestSchema, code: z.string().regex(/^\d{6}$/) }).strict();
router.post("/verify", handle(async (req, res) => {
  const { request, code } = verify.parse(req.body);
  const ok = await padded(verifyUpdate(request, code));
  res.status(ok ? 200 : 400).json({ ok });
}));
router.post("/stop", handle(async (req, res) => {
  const { token } = z.object({ token: z.string().regex(/^[a-f0-9]{40}\.[a-f0-9]{64}$/) }).strict().parse(req.body);
  const ok = await stopUpdate(token);
  res.status(ok ? 200 : 400).json({ ok });
}));

// Require a fresh Firebase staff role and a dedicated reviewer assignment. No profile fallback.
router.use("/staff", verifyFirebaseToken, requireExecutionRole, (_req, res, next) => {
  const user = res.locals.firebaseUser;
  if (!user?.uid || user.localRouteProof || !user.email_verified ||
    !process.env.TASK_UPDATE_REVIEWER_UIDS?.split(",").includes(user.uid)) return res.sendStatus(403);
  next();
});
const id = z.string().regex(/^[a-f0-9]{40}$/);
const filters = z.object({
  kind: z.enum(PILOT_OFFER_JOB_TYPES).optional(), state: stateCode.optional(), cursor: id.optional(),
  barrier: z.string().refine(b => b === "unspecified" || Object.keys(BARRIERS).includes(b)).optional(),
}).strict();
router.post("/staff/review", handle(async (req, res) => {
  res.json(await reviewUpdates(filters.parse(req.body)));
}));
const candidate = z.object({ id, change: z.union([
  z.object({ offer: z.string().regex(COMPANY_SLUG) }).strict(),
  z.object({ evidence: z.string().regex(/^[a-z0-9-]{1,64}$/) }).strict(),
]) }).strict();
router.post("/staff/preview", handle(async (req, res) => {
  const { id, change } = candidate.parse(req.body);
  const preview = await reviewChange(id, change);
  if (!preview) return res.sendStatus(409);
  res.json(preview);
}));
router.post("/staff/send-test", handle(async (req, res) => {
  const { id, change, preview } = candidate.extend({ preview: z.string().regex(/^[a-f0-9]{64}$/) }).parse(req.body);
  const sent = await reviewChange(id, change, preview);
  res.sendStatus(sent ? 204 : 409);
}));
export default router;
