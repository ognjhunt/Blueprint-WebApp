import { timingSafeEqual } from "node:crypto";
import { askForCode, confirmReview, manageReview, allowedReview, demandForOffice, reviewQueue, actOnReview } from "../utils/firstRobotReviews";
import { firstRequest } from "../utils/taskUpdateInput";
import { checkSetups, clipId, managedKey, readClip, robotWork } from "../utils/managedOffice";
import { demandFilters } from "../utils/deploymentPreferences";
import { contractVersion } from "../../client/src/lib/managedContract";
import { steps } from "../../client/src/lib/researchDesk";
import { importSchema } from "../utils/staffResearch";
import { rulingSchema } from "../utils/weeklyResearch";
import { addResearch, requestIntro, stopProgress, researchDesk, reviewReport, reviewSignal, recordStep } from "../utils/taskUpdates";
import { REVIEW_PERMISSION } from "../../client/src/lib/paidSource";
import { opportunityDecision } from "../../client/src/lib/opportunityReview";
import { visitConversions } from "../utils/ownershipDemand";
import { DAY } from "../../client/src/lib/reportWindow";
import type { DemandReport } from "../../client/src/types/ownershipDemand";
import { isQaRequest, recordOutcome, measurementEnabled, readMeasurementRange } from "../utils/measurement";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { logger } from "../logger";
import { loggedRequestPath } from "../utils/blueprintWorkLogPrivacy";
import { clientIpRateLimitKey } from "../utils/clientIp";
import { changeSchema } from "../utils/taskUpdateChanges";
import { demoUpdatesEnabled, managedIntakeEnabled, productionUpdatesEnabled, taskMailPaused } from "../utils/taskUpdateRuntime";
import { BARRIERS } from "../../client/src/lib/taskUpdates";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { requireExecutionRole } from "../middleware/requireAdminRole";
import verifyFirebaseToken from "../middleware/verifyFirebaseToken";
import { waitlistDemand, candidatesFor, monthlyRoboticsReaders, privateMailOff, readMatch, requestSchema, requestUpdate, qualifyUpdate, reviewChange, reviewUpdates, savedUpdate, stateCode, stopRoundup, stopUpdate,
  verifyForEditing, editMatch, saveDestination, withdrawNew, joinWaitlist, openEditLink, requestEditLink } from "../utils/taskUpdates";
import { destinationSchema, editSchema, estimateSchema, waitlistSchema } from "../utils/taskUpdateInput";
import { jobActivity } from "../utils/jobActivity";
import { listJobChecks, markCheckTest, readJobCheck } from "../utils/jobCheckArchive";
import { createJobEmailLinks, linkRequest } from "../utils/jobEmailLinks";
import { deleteLink, listLinks } from "../utils/linkActivity";

const router = Router();

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!demoUpdatesEnabled() && !productionUpdatesEnabled()) return res.sendStatus(404);
  next();
});
// Autosaves have their own budget. They must never spend the limits on
// signup, verification or deleting the request.
router.post("/estimate", rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: true, legacyHeaders: false }),
  handle(async (req, res) => {
    const { token, sequence, ...changes } = estimateSchema.parse(req.body);
    const saved = await editMatch(token, changes, sequence);
    res.status(saved ? 200 : 409).json({ ok: !!saved });
  }));
router.use(rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false }));

function handle(run: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try { await run(req, res); }
    catch (error) {
      if (!(error instanceof z.ZodError))
        logger.error({ err: error, path: loggedRequestPath(req.originalUrl) }, "Update request failed");
      res.status(error instanceof z.ZodError ? 400 : 503).json({ ok: false });
    }
  };
}
// Keep the challenge lifecycle out of both the public response and its ordinary timing.
async function padded<T>(action: Promise<T>) {
  const [result] = await Promise.all([action, new Promise(resolve => setTimeout(resolve, 500))]);
  return result;
}
const robotId = z.string().regex(/^[a-f0-9]{40}$/);
const robotRevision = z.number().int().safe().positive();

// Server-to-server only, outside browser authentication. A negative or unavailable
// answer freezes the corresponding V2 case. This route never returns customer data.
function privateOffice(req: Request, res: Response) {
  res.set("Cache-Control","no-store");
  const key=managedKey();
  const expected=Buffer.from("Bearer "+key), supplied=Buffer.from(req.get("Authorization")??"");
  return !!key && productionUpdatesEnabled() && supplied.length===expected.length && timingSafeEqual(supplied,expected);
}
export const managedDemand = handle(async (req,res)=>{
  if(!privateOffice(req,res)) return res.sendStatus(403);
  z.strictObject({version:z.literal(contractVersion)}).parse(req.body);
  res.json(await demandForOffice());
});
export const managedPermission = handle(async (req,res)=>{
  if(!privateOffice(req,res)) return res.sendStatus(403);
  const {reference,revision}=z.strictObject({reference:z.string().regex(/^FR-[a-f0-9]{40}$/),revision:robotRevision}).parse(req.body);
  res.json({active:await allowedReview(reference.slice(3),revision)});
});
// A release of the website alone cannot start collecting new review records or
// sending codes. Keep /saved and /stop available during a rollback.
router.use(["/robot", "/staff/robot-decision"], (_req, res, next) => {
  if (!managedIntakeEnabled()) return res.sendStatus(404);
  next();
});
router.post("/robot/check",handle(async(req,res)=>{
  const {work}=z.strictObject({work:robotWork}).parse(req.body);
  res.json((await checkSetups([work]))[0]);
}));
router.post("/robot/clip",handle(async(req,res)=>{
  const {work,id,poster}=z.strictObject({work:robotWork,id:clipId,poster:z.boolean().optional()}).parse(req.body);
  const {format,bytes}=await readClip(work,id,poster);
  res.set("Content-Type",format).set("X-Content-Type-Options","nosniff").send(bytes);
}));
router.post("/robot/code",handle(async(req,res)=>{
  const {request}=z.strictObject({request:firstRequest}).parse(req.body);
  await padded(askForCode(request,clientIpRateLimitKey(req),isQaRequest(req)));
  res.status(202).json({ok:true});
}));
router.post("/robot/confirm",handle(async(req,res)=>{
  const {request,code}=z.strictObject({request:firstRequest,code:z.string().regex(/^\d{6}$/)}).parse(req.body);
  const ok=await padded(confirmReview(request,code,isQaRequest(req)));
  res.status(ok?200:400).json({ok});
}));

const waitlist = z.strictObject({ request: waitlistSchema, reviewPermission: z.literal(REVIEW_PERMISSION).optional() });
router.post("/waitlist", handle(async (req, res) => {
  const { request, reviewPermission } = waitlist.parse(req.body);
  const result = await padded(joinWaitlist(request, clientIpRateLimitKey(req), isQaRequest(req)));
  if (result.limited) {
    res.set("Retry-After", String(result.retryAfterSeconds));
    return res.status(429).json({ ok: false, code: result.network ? "network_limit" : "daily_limit" });
  }
  const { joined, token } = result;
  if (joined && !demoUpdatesEnabled()) {
    recordOutcome(req, res, "waitlist_joined", joined.id, {
      cityProvided: !!request.city, reviewPermission, at: joined.at, internalTest: joined.internalTest,
    });
  }
  res.status(202).json({ ok: true, editToken: token, ...(taskMailPaused() ? { mailPaused: true } : {}) });
}));

// Old tabs can still finish a code they requested. The waitlist never enters this flow.
router.post("/request", handle(async (req, res) => {
  const input = requestSchema.parse(req.body);
  await padded(requestUpdate(input, clientIpRateLimitKey(req), isQaRequest(req)).then(id => {
    if (id && !demoUpdatesEnabled()) recordOutcome(req, res, "email_requested", id);
  }));
  // Same receipt for suppressed, duplicate, capped and new addresses.
  res.status(202).json({ ok: true });
}));

const verify = z.object({ request: requestSchema, reviewPermission: z.literal(REVIEW_PERMISSION).optional(), code: z.string().regex(/^\d{6}$/) }).strict();
router.post("/verify", handle(async (req, res) => {
  const { request, code, reviewPermission } = verify.parse(req.body);
  const editToken = await padded(verifyForEditing(request, code, (id, at, internalTest) => {
    if (!demoUpdatesEnabled()) recordOutcome(req, res, "email_verified", id, { cityProvided: !!request.city, reviewPermission, at, internalTest });
  }, isQaRequest(req)));
  res.status(editToken ? 200 : 400).json(editToken ? { ok: true, editToken } : { ok: false });
}));
router.post("/details", handle(async (req, res) => {
  const { token, ...changes } = editSchema.parse(req.body);
  const ok = await editMatch(token, changes);
  res.status(ok ? 200 : 409).json(ok ? { ok: true, changed: ok !== "unchanged" } : { ok: false });
}));
router.post("/destination", handle(async (req, res) => {
  const { token, destination } = destinationSchema.parse(req.body);
  const ok = await saveDestination(token, destination);
  res.status(ok ? 200 : 409).json({ ok });
}));
router.post("/match", handle(async (req, res) => {
  const { token } = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(req.body);
  const match = await readMatch(token);
  res.status(match ? 200 : 404).json(match);
}));
const stopToken = z.object({ token: z.string().regex(/^[a-f0-9]{40}\.[a-f0-9]{64}$/) }).strict();
router.post("/withdraw-new", handle(async (req, res) => {
  const { token } = stopToken.parse(req.body);
  const ok = await padded(withdrawNew(token));
  res.status(ok ? 200 : 409).json({ ok });
}));
router.post("/manage-link", handle(async (req, res) => {
  if (taskMailPaused()) return res.status(503).json({ ok: false, mailPaused: true });
  const { token } = stopToken.parse(req.body);
  const queued = await padded(requestEditLink(token, clientIpRateLimitKey(req)));
  res.status(queued ? 202 : 409).json({ ok: queued });
}));
router.post("/open-edit", handle(async (req, res) => {
  const { token } = stopToken.parse(req.body);
  const editor = await openEditLink(token);
  res.status(editor ? 200 : 404).json(editor ?? { ok: false });
}));
router.post("/saved", handle(async (req, res) => {
  const { token } = stopToken.parse(req.body);
  const saved = await savedUpdate(token) ?? await manageReview(token);
  res.status(saved ? 200 : 404).json(saved);
}));
const revision = z.string().regex(/^[a-f0-9]{64}$/);
router.post("/introduction", handle(async (req, res) => {
  const { token, version } = stopToken.extend({ version: revision, requestIntroduction: z.literal(true) }).parse(req.body);
  const ok = await requestIntro(token, version);
  res.status(ok ? 200 : 409).json({ok});
}));
router.post("/stop-progress", handle(async (req, res) => {
  const { token } = stopToken.parse(req.body);
  const ok = await stopProgress(token);
  res.status(ok ? 200 : 400).json({ok});
}));
router.post("/stop-roundup", handle(async (req, res) => {
  const { token } = stopToken.parse(req.body);
  const ok = await stopRoundup(token);
  res.status(ok ? 200 : 400).json({ ok });
}));
router.post("/stop", handle(async (req, res) => {
  const { token } = stopToken.parse(req.body);
  const ok = await stopUpdate(token) || !!await manageReview(token,true);
  res.status(ok ? 200 : 400).json({ ok });
}));

// Require a fresh Firebase staff role and verified email. No profile fallback.
router.use("/staff", verifyFirebaseToken, requireExecutionRole, (_req, res, next) => {
  const user = res.locals.firebaseUser;
  if (!user?.uid || user.localRouteProof || !user.email_verified) return res.sendStatus(403);
  next();
});
router.post("/staff/robot-reviews",handle(async(req,res)=>{
  const {cursor}=z.strictObject({cursor:robotId.optional()}).parse(req.body);
  res.json(await reviewQueue(cursor));
}));
router.post("/staff/robot-decision",handle(async(req,res)=>{
  const {id,revision,op,business}=z.strictObject({
    id:robotId,revision:robotRevision,op:z.enum(["transfer","notify","identify"]),reviewed:z.literal(true),
    business:z.union([z.literal("new"),z.literal("later"),robotId]).optional(),
  }).parse(req.body);
  const ok=await actOnReview(id,revision,op,res.locals.firebaseUser!.uid,business);
  res.status(ok?200:409).json({ok});
}));
const checkId = z.string().uuid();
router.post("/staff/check-links", handle(async (req, res) => {
  res.status(201).json(await createJobEmailLinks(linkRequest.parse(req.body)));
}));
router.post("/staff/links", handle(async (req, res) => {
  const { cursor } = z.strictObject({
    cursor: z.strictObject({ id: z.string().regex(/^[a-f0-9]{64}$/), createdAt: z.number().int().positive().safe() }).optional(),
  }).parse(req.body);
  res.json(await listLinks(cursor));
}));
router.post("/staff/link-delete", handle(async (req, res) => {
  const { id } = z.strictObject({ id: z.string().regex(/^[a-f0-9]{64}$/) }).parse(req.body);
  const ok = await deleteLink(id);
  res.status(ok ? 200 : 404).json({ ok });
}));
const period = z.union([z.literal(7), z.literal(14), z.literal(30)]);
router.post("/staff/demand", handle(async (req, res) => {
  const { days } = z.strictObject({ days: period }).parse(req.body);
  const end = Date.now(), start = end - days * DAY;
  const [waitlist, visits] = await Promise.all([
    waitlistDemand(start, end).catch(() => null),
    measurementEnabled() ? readMeasurementRange(start, end)
      .then(sample => visitConversions(sample, start, end)).catch(() => null) : null,
  ]);
  res.json({ waitlist, visits } satisfies DemandReport);
}));
router.post("/staff/activity", handle(async (req, res) => {
  const { days, includeAds } = z.strictObject({
    days: period, includeAds: z.boolean(),
  }).parse(req.body);
  res.json(await jobActivity(days, includeAds));
}));
router.post("/staff/checks", handle(async (req, res) => {
  const { cursor } = z.strictObject({
    cursor: z.strictObject({ id: checkId, startedAt: z.number().int().positive().safe() }).optional(),
  }).parse(req.body);
  res.json(await listJobChecks(cursor));
}));
router.post("/staff/check-test", handle(async (req, res) => {
  const { id, internalTest } = z.strictObject({ id: checkId, internalTest: z.boolean() }).parse(req.body);
  const ok = await markCheckTest(id, internalTest);
  res.status(ok ? 200 : 404).json({ ok });
}));
router.post("/staff/check", handle(async (req, res) => {
  const { id } = z.strictObject({ id: checkId }).parse(req.body);
  const check = await readJobCheck(id);
  res.status(check ? 200 : 404).json(check);
}));
const id = z.string().regex(/^[a-f0-9]{40}$/);
router.post("/staff/research", handle(async (req, res) => {
  z.strictObject({}).parse(req.body);
  res.json(await researchDesk());
}));
router.post("/staff/research-import", handle(async (req, res) => {
  const input = importSchema.safeParse(req.body);
  if (!input.success) {
    const [, row, field] = input.error.issues[0].path;
    return res.status(400).json({error:"invalid", row:typeof row === "number" ? row+1 : undefined,
      field:typeof field === "string" ? field : undefined});
  }
  const result = await addResearch(input.data);
  res.status("error" in result ? 409 : 200).json(result);
}));
router.post("/staff/ruling", handle(async (req, res) => {
  const ok = await reviewSignal(rulingSchema.parse(req.body));
  res.sendStatus(ok ? 204 : 409);
}));
router.post("/staff/milestone", handle(async (req, res) => {
  const item = z.strictObject({ id, version: revision, stage: z.enum(steps), confirmed: z.literal(true) }).parse(req.body);
  const ok = await recordStep(item.id, item.version, item.stage, res.locals.firebaseUser?.uid ?? "");
  res.sendStatus(ok ? 204 : 409);
}));
const report = z.strictObject({ id, choice: z.discriminatedUnion("channel", [
  z.strictObject({ channel: z.literal("progress"), finding: revision }),
  z.strictObject({ channel: z.literal("roundup"), month: z.string().regex(/^\d{4}-\d{2}$/) }),
]) });
router.post("/staff/research-preview", handle(async (req, res) => {
  const input = report.parse(req.body);
  const result = await reviewReport(input.id, input.choice);
  if (!result) return res.sendStatus(409);
  res.json(result);
}));
router.post("/staff/research-approve", handle(async (req, res) => {
  const input = report.extend({ preview: revision, reviewed: z.literal(true) }).parse(req.body);
  if (privateMailOff()) return res.status(503).json({ ok: false, error: "mail_off" });
  const result = await reviewReport(input.id, input.choice, { preview: input.preview, reviewer: res.locals.firebaseUser?.uid ?? "" });
  res.sendStatus(result ? 202 : 409);
}));
const filters = demandFilters.extend({
  kind: z.enum(PILOT_OFFER_JOB_TYPES).optional(), state: stateCode.optional(), cursor: id.optional(),
  barrier: z.string().refine(b => b === "unspecified" || Object.keys(BARRIERS).includes(b)).optional(),
}).strict();
router.post("/staff/roundup-count", handle(async (req, res) => {
  z.strictObject({}).parse(req.body);
  let count = 0;
  for await (const _reader of monthlyRoboticsReaders()) count++;
  res.json({ count });
}));
router.post("/staff/qualify", handle(async (req, res) => {
  const input = z.strictObject({ id, version: z.string().regex(/^[a-f0-9]{64}$/), decision: opportunityDecision }).parse(req.body);
  const result = await qualifyUpdate(input.id, input.version, input.decision);
  res.status(result ? 200 : 409).json(result ?? { ok: false });
}));
router.post("/staff/review", handle(async (req, res) => {
  res.json(await reviewUpdates(filters.parse(req.body)));
}));
// Finds requests one change fits. No email, preview text or subject; each email is still previewed and approved alone.
const fits = z.object({ change: changeSchema, cursor: id.optional() }).strict();
router.post("/staff/candidates", handle(async (req, res) => {
  const { change, cursor } = fits.parse(req.body);
  res.json(await candidatesFor(change, cursor));
}));
const candidate = z.object({ id, change: changeSchema }).strict();
router.post("/staff/preview", handle(async (req, res) => {
  const { id, change } = candidate.parse(req.body);
  const preview = await reviewChange(id, change);
  if (!preview) return res.sendStatus(409);
  res.json(preview);
}));
const approve = (test: boolean) => handle(async (req, res) => {
  if (demoUpdatesEnabled() !== test) return res.sendStatus(404);
  const { id, change, preview } = candidate.extend({
    preview: z.string().regex(/^[a-f0-9]{64}$/), comparableWork: z.literal(true),
  }).parse(req.body);
  if (privateMailOff()) return res.status(503).json({ ok: false, error: "mail_off" });
  const queued = await reviewChange(id, change, preview, res.locals.firebaseUser?.uid);
  res.sendStatus(queued ? (test ? 204 : 202) : 409);
});
router.post("/staff/send", approve(false));
router.post("/staff/send-test", approve(true));
export default router;
