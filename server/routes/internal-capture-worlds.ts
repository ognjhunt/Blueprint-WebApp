import { recordWebsiteCompanyClip, websiteCompanyClipSchema } from "../utils/websiteCompanyClip";
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { companySimulationRefusal, recordWebsiteCompanySimulation, websiteCompanySimulationSchema } from "../utils/websiteCompanySimulation";
import { websitePreparationCaptureId } from "../utils/websitePreparationRevision";
import { isWebsiteCaptureId } from "../utils/websiteCaptureIdentity";
/**
 * The Pipeline's signed callbacks for a website capture's scene: task
 * context, scene sponsorship and spend, visual scene, previews and offers.
 *
 * Authentication is the Pipeline sync credential rather than an admin role,
 * because no session exists on this path.
 */

import { Router, type Request, type Response } from "express";
import { z } from "zod";

import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import {
  createPipelineSyncRateLimiter,
  verifyPipelineSyncRequest,
} from "../utils/pipelineSyncSecurity";
import { getBrief, TASK_BRIEFS_COLLECTION, type SiteTaskBriefRecord } from "../utils/siteTaskBrief";
import { TASK_ITEM_INVENTORY_COLLECTION, type TaskItemInventoryRecord } from "../utils/taskItemInventory";
import { countsTowardTask, loadWebsiteCaptureRights, loadWebsiteTaskInventory, preparationGrantContextDigest, projectWebsiteTaskContext,
  taskContextSiteIdentity } from "../utils/websiteTaskContext";
import { projectWebsiteCaptureRights } from "../utils/websiteCaptureRights";
import { assertWebsiteCaptureBindingInTransaction, resolveWebsiteCaptureBinding } from "../utils/websiteCaptureBinding";
import { assertWebsiteRunOpen } from "../utils/websiteRunClosure";
import {
  loadWebsiteSceneSponsorship,
  validateWebsiteSponsoredIntake,
  validateWebsiteSponsoredProviderTerms,
  preparationSpendRequest,
  reserveWebsitePreparationSpend,
  observeWebsitePreparationSpend,
  preparationSettlementRequest,
  settleWebsitePreparationSpend,
  currentWebsiteSceneContext,
  loadWebsiteAtlasConfiguration,
  WEBSITE_JOB_SPEND_CAP_REACHED,
  websiteJobSpendUnreadableAlert,
} from "../utils/websiteSceneSponsorship";
import { SCENE_INTAKE_COLLECTION, sceneDigest, sceneIntakeCommand, sponsoredSceneTask, websiteSceneExecution } from "../utils/taskEvaluationSceneIntake";
import { isNavigationStrategy, navigationIntakeTask } from "../utils/navigationSceneIntake";

import { isCaptureOwnerPath, type CaptureOwnerBody } from "../utils/captureOwnerRawBody";
import { isTeamEvaluationProfile, TEAM_EVALUATION_EPISODES, TEAM_EVALUATION_PROFILE } from "../utils/policyIntegration";
import { observeWebsiteCaptureOwner } from "../utils/websiteCaptureOwnerObservation";
import { withWebsiteOwnerDeps } from "../utils/websiteCaptureOwnerTransport";
import { recordWebsiteAtlasPreview, websiteAtlasPreviewDigestValid, websiteAtlasPreviewSchema } from "../utils/websiteAtlasPreview";
import { atlasPreviewReasonKnown } from "../utils/taskPreparationOutcome";
import { noteUnknownPipelineCode } from "../utils/unknownPipelineCode";
import { recordWebsiteScenePreview, websiteScenePreviewSchema } from "../utils/websiteScenePreview";
import { loadOwnedCaptureAtlasConfiguration, ownedAtlasConfigurationRequest,
  reserveOwnedCaptureAtlasSpend, settleOwnedCaptureAtlasSpend } from "../utils/ownedCaptureAtlasPreparation";
import { checkWebsiteJobCeiling, transactionJobLedgerReader } from "../utils/websiteJobCeiling";
import { recordJobThumbnailRender, websiteJobThumbnailSchema } from "../utils/jobThumbnail";

/**
 * The stored shape of `captureUploadSessions/*.world_reconstruction`, kept beside the
 * route that writes it. Fields match records written by the retired capture-app
 * reconstruction path, so older records stay readable.
 */
type WorldLabsPreviewStatus = "not_requested" | "queued" | "processing" | "ready" | "failed";

interface WorldLabsPreviewSummary {
  status: WorldLabsPreviewStatus;
  model?: string | null;
  operationId?: string | null;
  worldId?: string | null;
  launchUrl?: string | null;
  thumbnailUrl?: string | null;
  panoUrl?: string | null;
  caption?: string | null;
  spzUrls?: string[];
  /**
   * Splat downloads keyed by the detail level the API returns them under
   * ("100k", "500k", "full_res"). `spzUrls` stays a flat list for existing
   * consumers; this keeps the level, which is what a renderer actually needs.
   */
  spzUrlsByDetail?: Record<string, string>;
  colliderMeshUrl?: string | null;
  worldManifestUri?: string | null;
  operationManifestUri?: string | null;
  requestManifestUri?: string | null;
  lastUpdatedAt?: string | null;
  failureReason?: string | null;
  generationSourceType?: string | null;
}

type WorldReconstructionState =
  | "generating"
  | "processing"
  | "exporting"
  | "ready"
  | "failed";

/**
 * Everything downstream needs to configure a robot against this scene.
 *
 * Splats are what a human reviews; the collider mesh is what a physics engine
 * loads. Both are kept because the Pipeline needs the geometry and the buyer
 * needs the look, and re-deriving either later costs another export.
 */
interface WorldAssetPackage {
  worldId: string;
  model: string;
  launchUrl: string | null;
  thumbnailUrl: string | null;
  panoUrl: string | null;
  caption: string | null;
  /** Splat downloads keyed by detail level, straight from the world object. */
  spzUrlsByDetail: Record<string, string>;
  /** Coarse collision geometry that ships with every world. */
  colliderMeshUrl: string | null;
  /** Exported on demand by `advance`. */
  splatPlyUrl: string | null;
  meshGlbUrl: string | null;
  /** Set when an HQ mesh export is still running. */
  meshExportOperationId: string | null;
}

interface WorldReconstructionRecord {
  state: WorldReconstructionState;
  operationId: string | null;
  worldId: string | null;
  model: string | null;
  preview: WorldLabsPreviewSummary | null;
  assets: WorldAssetPackage | null;
  frameSelection: {
    submittedCount: number;
    consideredCount: number;
    droppedForModelCap: number;
    reconstructImages: boolean;
  } | null;
  blocker: string | null;
  failureReason: string | null;
  updatedAtIso: string;
}

const router = Router();



/**
 * Persist the reconstruction state onto the capture.
 *
 * Written under a single key so a reader never sees half a transition, and
 * always with the blocker, so a capture that stalled is distinguishable from
 * one still working.
 */
async function persistReconstruction(
  captureId: string,
  record: WorldReconstructionRecord,
  requestId?: string | null,
  contextEvidence?: { digest: string; captureBinding?: Record<string, any> },
) {
  if (!db) {
    return;
  }
  const ref = db.collection("captureUploadSessions").doc(captureId);
  const value = {
        world_reconstruction: {
          state: record.state,
          operation_id: record.operationId,
          world_id: record.worldId,
          model: record.model,
          assets: record.assets,
          frame_selection: record.frameSelection,
          blocker: record.blocker,
          failure_reason: record.failureReason,
          updated_at_iso: record.updatedAtIso,
        },
        ...(requestId ? { notification_request_id: requestId } : {}),
        updated_at_iso: record.updatedAtIso,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };
  if (requestId && contextEvidence) {
    await db.runTransaction(async tx => {
      const request = (await tx.get(db!.collection("inboundRequests").doc(requestId))).data();
      const brief = (await tx.get(db!.collection(TASK_BRIEFS_COLLECTION).doc(requestId))).data() as SiteTaskBriefRecord;
      const inventory = (await tx.get(db!.collection(TASK_ITEM_INVENTORY_COLLECTION).doc(requestId))).data() as TaskItemInventoryRecord | undefined;
      await assertWebsiteCaptureBindingInTransaction(tx, requestId, contextEvidence.captureBinding);
      if (!brief || !projectWebsiteCaptureRights(request).derived_scene_generation_allowed
        || currentWebsiteSceneContext({requestId, brief, record: request ?? {}, inventory, captureId,
          captureBinding: contextEvidence.captureBinding, siteIdentity: await taskContextSiteIdentity(request) }).context_digest !== contextEvidence.digest)
        throw new Error("website_visual_scene_context_changed");
      tx.set(ref, value, { merge: true });
    });
  } else await ref.set(value, { merge: true });
}

function guard(req: Request, res: Response, next: () => void) {
  const verified = verifyPipelineSyncRequest(req);
  if (!verified.ok) {
    return res.status(verified.status).json({ error: verified.message, code: verified.code });
  }
  next();
}

// The early 4 KiB parser owns admission for this one read. The ordinary
// Pipeline guard's optional legacy bearer setting is deliberately insufficient.
router.post("/creator-captures/:captureId/capture-owner", createPipelineSyncRateLimiter(),
  async (req: Request, res: Response) => {
    const admitted = req as Request & { captureOwnerBodyAdmitted?: boolean; rawBody?: string };
    if (!admitted.captureOwnerBodyAdmitted || typeof admitted.rawBody !== "string"
        || !isCaptureOwnerPath(req.originalUrl.split("?")[0])) {
      return res.status(400).json({ code: "website_capture_owner_body_invalid" });
    }
    if (!req.header("X-Blueprint-Pipeline-Timestamp") || !req.header("X-Blueprint-Pipeline-Signature")) {
      return res.status(401).json({ code: "website_capture_owner_signature_required" });
    }
    const verified = verifyPipelineSyncRequest(req);
    if (!verified.ok) return res.status(verified.status).json({ code: verified.code });
    const body = req.body as CaptureOwnerBody;
    if (!isWebsiteCaptureId(body.request_id, body.scene_id, req.params.captureId)
        || body.scene_id !== `site-${body.request_id}`) {
      return res.status(409).json({ code: "website_capture_owner_identity_mismatch" });
    }
    try {
      const result = await withWebsiteOwnerDeps(body.remaining_timeout_ms, deps =>
        observeWebsiteCaptureOwner({ ...body, capture_id: req.params.captureId }, deps),
      { disconnect: res });
      res.setHeader("Cache-Control", "no-store");
      return res.json(result);
    } catch (error) {
      logger.warn({ captureId: req.params.captureId },
        "Website original capture owner observation unavailable");
      if (res.destroyed) return;
      return res.status(503).json({ code: "website_capture_owner_unavailable" });
    }
  });

const previewUrl = z.string().url().max(4000).refine(value => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
});

// A viewable reconstruction is an earlier milestone than a runnable testbed.
// The Pipeline owns website reconstruction; this callback never buys a world.
router.post("/creator-captures/:captureId/visual-scene", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({
      request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/), scene_id: z.string(),
      task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
      world_id: z.string().min(1).max(200), operation_id: z.string().min(1).max(200),
      model: z.string().min(1).max(120), launch_url: previewUrl,
      thumbnail_url: previewUrl.nullable(), pano_url: previewUrl.nullable(),
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "website_visual_scene_invalid" });
    const body = parsed.data;
    const captureId = String(req.params.captureId);
    try {
      const captureBinding = await resolveWebsiteCaptureBinding(body.request_id, body.scene_id, captureId);
      const brief = await getBrief(body.request_id);
      if (!brief) return res.status(404).json({ code: "task_brief_missing" });
      if (!db) return res.status(503).json({ code: "website_visual_scene_store_unavailable" });
      const current = (await db.collection("inboundRequests").doc(body.request_id).get()).data() ?? {};
      const context = currentWebsiteSceneContext({requestId: body.request_id, brief, record: current,
        inventory: await loadWebsiteTaskInventory(body.request_id), captureId, captureBinding,
        siteIdentity: await taskContextSiteIdentity(current) });
      if (context.context_digest !== body.task_context_digest
          || !context.capture_rights.derived_scene_generation_allowed)
        return res.status(409).json({ code: "website_visual_scene_context_changed" });
      const record: WorldReconstructionRecord = {
        state: "ready", operationId: body.operation_id, worldId: body.world_id, model: body.model,
        preview: null, frameSelection: null, blocker: null, failureReason: null, updatedAtIso: new Date().toISOString(),
        assets: { worldId: body.world_id, model: body.model, launchUrl: body.launch_url,
          thumbnailUrl: body.thumbnail_url, panoUrl: body.pano_url, caption: null, spzUrlsByDetail: {},
          colliderMeshUrl: null, splatPlyUrl: null, meshGlbUrl: null, meshExportOperationId: null },
      };
      await persistReconstruction(captureId, record, body.request_id, { digest: body.task_context_digest, captureBinding });
      res.setHeader("Cache-Control", "no-store");
      return res.json({ state: "ready", world_id: body.world_id, task_context_digest: body.task_context_digest });
    } catch (error) {
      if (error instanceof Error && /^(website_visual_scene_context_changed|website_scene_|website_task_context_|source_revoked|consent_expired|task_context_capture_mismatch|website_capture_binding_)/.test(error.message))
        return res.status(409).json({ code: error.message });
      return res.status(503).json({ code: "website_visual_scene_unavailable" });
    }
  });

// The site's web-sized scene preview (owner ask 2026-11-07), on the same channel as the
// visual scene above: the Pipeline names a private, digest-bound preview of the scene it
// built; the capture session keeps that identity beside `world_reconstruction`, and the job
// page's owner link opens it in the vendored viewer. Current rights are rechecked here.
router.post("/creator-captures/:captureId/scene-preview", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string().max(200), preview: websiteScenePreviewSchema }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "website_scene_preview_invalid" });
    const { request_id: requestId, scene_id: sceneId, preview } = parsed.data;
    try {
      const accepted = await recordWebsiteScenePreview(requestId, sceneId, String(req.params.captureId), preview);
      res.setHeader("Cache-Control", "no-store");
      return res.json(accepted);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (/^(source_revoked|idempotency_conflict|task_context_capture_mismatch|website_scene_preview_(stale|digest_invalid|capture_missing|request_missing)|website_capture_binding_)/.test(code))
        return res.status(409).json({ code });
      return res.status(503).json({ code: "website_scene_preview_unavailable" });
    }
  });

// The job's thumbnail as a render of its simulation (owner, 2026-11-23; `jobThumbnail.ts`): one small PNG of the scene
// preview from the viewer's start view. It takes the place of the frame of the company clip. Rights are rechecked here.
router.post("/creator-captures/:captureId/job-thumbnail", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string().max(200), thumbnail: websiteJobThumbnailSchema }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "website_job_thumbnail_invalid" });
    const { request_id: requestId, scene_id: sceneId, thumbnail } = parsed.data;
    try {
      const accepted = await recordJobThumbnailRender(requestId, sceneId, String(req.params.captureId), thumbnail);
      res.setHeader("Cache-Control", "no-store");
      return res.json(accepted);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (/^(source_revoked|task_context_capture_mismatch|website_job_thumbnail_(stale|invalid|digest_invalid|request_missing)|website_capture_binding_)/.test(code))
        return res.status(409).json({ code });
      return res.status(503).json({ code: "website_job_thumbnail_unavailable" });
    }
  });

// The job's sound-free company clip (package E, E3; `COMPANY_CLIP_CONTRACT.md`): the Pipeline names a private,
// digest-bound copy; the capture session keeps its identity beside `scene_preview`. Rights and the sharing statement are
// rechecked here; a company sees it only through `/api/company-media`, behind its own ticket.
router.post("/creator-captures/:captureId/company-clip", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string().max(200), clip: websiteCompanyClipSchema }).strict().safeParse(req.body);
    // A record that fails its schema is answered with one of the contract's answers (409 with a code of its own) rather
    // than a 400 outside the contract. It is not a rights refusal, so under the contract the Pipeline retries it on its
    // next pass; only the rights refusals make it delete its copy and stop.
    if (!parsed.success) return res.status(409).json({ code: "website_company_clip_invalid" });
    const { request_id: requestId, scene_id: sceneId, clip } = parsed.data;
    try {
      const accepted = await recordWebsiteCompanyClip(requestId, sceneId, String(req.params.captureId), clip);
      const sharedClip = clip.permission_basis !== "internal_test";
      if (sharedClip) void import("../utils/jobAutoSend")
        .then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(requestId)).catch(() => undefined);
      // A described job's video is in (owner, 2026-11-29): each company that asked for it is emailed once (`videoAsks.ts`).
      if (sharedClip) void import("../utils/videoAsks").then(({ notifyVideoAskersIfVideoIn }) => notifyVideoAskersIfVideoIn(requestId))
        .catch(() => undefined);
      // The job's thumbnail: a frame of this clip, for the job cards and the company job page (owner, 2026-11-23).
      if (sharedClip) void import("../utils/jobThumbnail").then(({ makeJobThumbnailSoon }) => makeJobThumbnailSoon(requestId))
        .catch(() => undefined);
      res.setHeader("Cache-Control", "no-store");
      return res.json(accepted);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (/^(source_revoked|idempotency_conflict|task_context_capture_mismatch|website_company_clip_(stale|digest_invalid|capture_missing|request_missing|not_permitted)|website_capture_binding_)/.test(code))
        return res.status(409).json({ code });
      return res.status(503).json({ code: "website_company_clip_unavailable" });
    }
  });

// The job's simulation package for deployment companies (package E, E9; `COMPANY_SIMULATION_CONTRACT.md`), signed and
// guarded like the company clip; rights and the sharing statement are rechecked here.
router.post("/creator-captures/:captureId/company-simulation", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string().max(200), simulation: websiteCompanySimulationSchema }).strict().safeParse(req.body);
    // As the clip's: a schema failure is a contract answer (409 with its own code), not a rights refusal, so the
    // Pipeline retries it next pass (COMPANY_SIMULATION_CONTRACT.md section 1).
    if (!parsed.success) return res.status(409).json({ code: "website_company_simulation_invalid" });
    const { request_id: requestId, scene_id: sceneId, simulation } = parsed.data;
    try {
      const accepted = await recordWebsiteCompanySimulation(requestId, sceneId, String(req.params.captureId), simulation);
      // The companies that already answered or opened the job hear once that its simulation is ready, at once rather
      // than at the next sweep (`simulationReadyNotice.ts`). Not awaited: the Pipeline never waits for an email.
      void import("../utils/simulationReadyNotice").then(({ queueSimulationReadyNoticesSoon }) => queueSimulationReadyNoticesSoon(requestId))
        .catch(() => undefined);
      res.setHeader("Cache-Control", "no-store");
      return res.json(accepted);
    } catch (error) {
      const refusal = companySimulationRefusal(error);
      return res.status(refusal.status).json({ code: refusal.code });
    }
  });

// The Pipeline's own intakes: the public command's tasks, or a navigation job's scene kept
// as filmed (navigationSceneIntake), which only a sponsored website job sends.
const sponsoredSceneRequest = z.object({
  schema_version: z.literal("task_evaluation_scene_intake_request.v1"),
  submission_id: z.string(), owner: z.object({ user_id: z.string(), organization_id: z.string() }).strict(),
  source: z.object({ kind: z.enum(["gaussian_splat", "mesh"]), binding_id: z.string(), content_digest: z.string() }).strict(),
  task: z.union([sponsoredSceneTask, navigationIntakeTask]), execution: websiteSceneExecution,
  consent: sceneIntakeCommand.shape.consent.extend({ task_confirmed: z.boolean(), rights_reference: z.string(),
    accepted_by: z.string(), accepted_at_epoch: z.number().finite().positive() }).strict(),
}).strict();

// The Pipeline credential, current site consent and configured Fullshift cap
// authorize preparation. No robot-team payment or site account is required.
for (const operation of ["atlas-configuration", "preparation-spend", "preparation-settlement"] as const) router.post(
  `/owned-captures/:captureId/${operation}`, createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const schema = operation === "preparation-settlement"
      ? z.object({ settlement: preparationSettlementRequest }).strict()
      : ownedAtlasConfigurationRequest.extend(operation === "preparation-spend"
        ? { spend: preparationSpendRequest, create: z.literal(false).optional() }
        : { create: z.literal(false).optional() }).strict();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "owned_capture_atlas_command_invalid" });
    try {
      res.setHeader("Cache-Control", "no-store");
      if (operation === "preparation-settlement")
        return res.json(await settleOwnedCaptureAtlasSpend(req.params.captureId,
          preparationSettlementRequest.parse(req.body.settlement)));
      const binding = ownedAtlasConfigurationRequest.parse({ plan_id: req.body.plan_id,
        task_context_digest: req.body.task_context_digest, source_video_digest: req.body.source_video_digest });
      if (operation === "atlas-configuration")
        return res.json(await loadOwnedCaptureAtlasConfiguration(req.params.captureId, binding));
      return res.json(await reserveOwnedCaptureAtlasSpend(req.params.captureId, binding,
        preparationSpendRequest.parse(req.body.spend), req.body.create === false));
    } catch (error) {
      const code = error instanceof Error && /^(owned_capture_atlas_|website_atlas_|capture_revoked_or_expired$|provider_terms_not_configured_or_changed$|idempotency_conflict$)/.test(error.message)
        ? error.message : "owned_capture_atlas_control_unavailable";
      return res.status(409).json({ code });
    }
  });

for (const operation of ["scene-sponsorship", "prepared-scene", "preparation-spend", "preparation-settlement", "atlas-configuration"] as const) router.post(
  `/creator-captures/:captureId/${operation}`, createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string(),
      ...(operation === "scene-sponsorship" ? { purpose: z.literal("scene_preparation").optional(),
        expected_task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/).optional(), create: z.literal(false).optional() } : {}),
      ...(operation === "prepared-scene" ? { request: sponsoredSceneRequest } : {}),
      ...(operation === "preparation-spend" ? { spend: preparationSpendRequest, create: z.literal(false).optional() } : {}),
      ...(operation === "preparation-settlement" ? { settlement: preparationSettlementRequest } : {}),
      ...(operation === "atlas-configuration" ? {
        task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
        source_video_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/), create: z.literal(false).optional() } : {}) })
      .strict().safeParse(req.body);
    if (!parsed.success || operation === "scene-sponsorship" && req.body.create === false
      && (req.body.purpose !== "scene_preparation" || !req.body.expected_task_context_digest))
      return res.status(400).json({ code: "website_scene_request_invalid" });
    const { request_id: requestId, scene_id: sceneId } = parsed.data;
    if (sceneId !== `site-${requestId}`) return res.status(409).json({ code: "task_context_capture_mismatch" });
    try {
      res.setHeader("Cache-Control", "no-store");
      if (operation === "atlas-configuration") return res.json(await loadWebsiteAtlasConfiguration(requestId,
        req.params.captureId, { task_context_digest: req.body.task_context_digest, source_video_digest: req.body.source_video_digest,
          ...(req.body.create === false ? { create: false as const } : {}) }));
      // Accounting for an already admitted call must remain possible when
      // source authority ends. The settlement checks the original
      // allocation, provider, task digest, quote and exact idempotent receipt;
      // it grants no new processing or dispatch authority.
      if (operation === "preparation-settlement") return res.json(await settleWebsitePreparationSpend(requestId,
        preparationSettlementRequest.parse(req.body.settlement)));
      // The reservation transaction validates current source/task rights and
      // the provider's own authority. Atlas has a fresh source-bound allowance
      // that must not inherit an expired native/Marble sponsorship's expiry.
      if (operation === "preparation-spend") {
        const spend = preparationSpendRequest.parse(req.body.spend);
        return res.json(req.body.create === false
          ? await observeWebsitePreparationSpend(requestId, spend, req.params.captureId)
          // The Pipeline asks for this reservation after its own account-limit precheck
          // (require_paid_resource_budget); here the job's spending cap decides.
          : await reserveWebsitePreparationSpend(requestId, spend, req.params.captureId));
      }
      const authority = await loadWebsiteSceneSponsorship(requestId, operation === "scene-sponsorship" && req.body.create !== false, req.params.captureId,
        operation === "scene-sponsorship" ? { purpose: req.body.purpose, expected_task_context_digest: req.body.expected_task_context_digest,
          ...(req.body.create === false ? { honour_execution_window: true as const } : {}) } : undefined);
      res.setHeader("Cache-Control", "no-store");
      if (operation === "scene-sponsorship") return res.json(authority);
      const request = sponsoredSceneRequest.parse(req.body.request);
      validateWebsiteSponsoredIntake(request, authority);
      const { accepted_by: _acceptedBy, accepted_at_epoch: _acceptedAt, ...consent } = request.consent;
      const command = { submission_id: request.submission_id, source_session_id: websitePreparationCaptureId(request),
        task: request.task, execution: request.execution, consent };
      validateWebsiteSponsoredProviderTerms(command, authority);
      if (!db) throw new Error("website_capture_rights_store_unavailable");
      // One intake per owner and submission. A correction, renewal or navigation re-issue has its own
      // submission, so it is a new intake of the same capture (websitePreparationCaptureId names it as
      // source_session_id); the same submission with a changed request stays idempotency_conflict.
      const id = `scene-${sceneDigest({ owner: request.owner, submission_id: request.submission_id }).slice(7)}`;
      const ref = db.collection(SCENE_INTAKE_COLLECTION).doc(id);
      const preparedBinding = await resolveWebsiteCaptureBinding(requestId, sceneId, req.params.captureId);
      const spendCapReached = await db.runTransaction(async transaction => {
        const prior = await transaction.get(ref);
        const current = (await transaction.get(db!.collection("inboundRequests").doc(requestId))).data();
        const currentBrief = (await transaction.get(db!.collection(TASK_BRIEFS_COLLECTION).doc(requestId))).data() as SiteTaskBriefRecord;
        const currentInventory = (await transaction.get(db!.collection(TASK_ITEM_INVENTORY_COLLECTION).doc(requestId))).data() as TaskItemInventoryRecord | undefined;
        await assertWebsiteCaptureBindingInTransaction(transaction, requestId, preparedBinding);
        if (!projectWebsiteCaptureRights(current).derived_scene_generation_allowed) throw new Error("source_revoked");
        if (!currentBrief || currentWebsiteSceneContext({requestId, brief: currentBrief, record: current ?? {},
          inventory: currentInventory, captureId: req.params.captureId, captureBinding: preparedBinding,
          siteIdentity: await taskContextSiteIdentity(current) }).context_digest !== authority.task_context_digest)
          throw new Error("website_task_context_changed");
        if (prior.exists) {
          if (prior.data()?.request_digest !== sceneDigest(request)) throw new Error("idempotency_conflict");
          return false;
        }
        // Simulation is switched off (owner, 2026-12-24): a new intake would start one, so it is refused as the
        // cap refuses it. One already stored still answers above.
        if (!simulationOn()) return true;
        // One cap per job (owner, 2026-11-19): a new intake holds native construction's allowance in full,
        // while it can still start an attempt, only when what the job already spent or holds on every ledger
        // plus that allowance fits under the job's cap. Nothing passes it. A navigation intake keeps its
        // scene as filmed: it reserves $0 and grants no construction allowance (owner, 2026-11-07), so it
        // adds nothing to check. Every paid launch under the intake is still admitted on the host, which
        // also checks the account's monthly limit (require_paid_resource_admission).
        const navigation = isNavigationStrategy(request.task.strategy);
        const job = navigation ? null
          : await checkWebsiteJobCeiling({ record: current ?? {},
            reader: transactionJobLedgerReader(db!, transaction, requestId),
            additionalCostUsd: request.execution.max_total_spend_usd });
        // A record whose figure cannot be read is counted as unbounded and reported once per job.
        const recordUnreadable = job ? await websiteJobSpendUnreadableAlert(db!, transaction, requestId, job.spend,
          { stage: "scene_intake", scene_intake_id: id }) : () => {};
        recordUnreadable();
        if (job?.exceeded) return true;
        transaction.create(ref, {
          owner_user_id: request.owner.user_id, organization_id: request.owner.organization_id,
          source_session_id: websitePreparationCaptureId(request), website_request_id: requestId,
          sponsorship_digest: authority.authority_digest,
          root_sponsorship_digest: current!.website_scene_sponsorship.authority_digest,
          command, command_digest: sceneDigest(command),
          request, request_digest: sceneDigest(request), state: "forward_pending",
          forward_attempt_count: 0, next_forward_at_ms: 0, created_at_iso: new Date().toISOString(),
        });
        return false;
      });
      if (spendCapReached) throw new Error(WEBSITE_JOB_SPEND_CAP_REACHED);
      return res.status(202).json({ id, request_digest: sceneDigest(request), state: "forward_pending" });
    } catch (error) {
      const refusal = creatorCaptureControlRefusal(error instanceof Error ? error.message : "");
      return res.status(refusal.status).json({ code: refusal.code });
    }
  },
);

/**
 * How the creator-capture control operations answer a refusal: a code the Pipeline acts on is said as itself (409),
 * anything else as unavailable (503). `website_run_*` (an owner's closing of the run, `assertWebsiteRunOpen`) is a
 * refusal to say, as the task-context route says it, never "unavailable" (round 2, 2026-11-24).
 */
export function creatorCaptureControlRefusal(code: string): { status: 409 | 503; code: string } {
  const known = /^(website_atlas_|website_scene_|website_task_context_|website_capture_binding_|website_run_|task_context_capture_mismatch$|source_revoked$|consent_expired$|task_brief_missing$|idempotency_conflict$|provider_terms_not_configured_or_changed$)/.test(code);
  return known ? { status: 409, code } : { status: 503, code: "website_scene_sponsorship_unavailable" };
}

// The Pipeline's development-only Atlas preview status for one capture. Storing it
// grants no processing; the owner download re-checks consent and readiness.
router.post("/creator-captures/:captureId/atlas-preview", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string(), preview: websiteAtlasPreviewSchema }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "website_atlas_preview_invalid" });
    const { request_id: requestId, scene_id: sceneId, preview } = parsed.data;
    const captureId = String(req.params.captureId);
    if (sceneId !== `site-${requestId}` || preview.capture_id !== captureId)
      return res.status(409).json({ code: "task_context_capture_mismatch" });
    if (!websiteAtlasPreviewDigestValid(preview)) return res.status(400).json({ code: "website_atlas_preview_digest_mismatch" });
    try {
      res.setHeader("Cache-Control", "no-store");
      const recorded = await recordWebsiteAtlasPreview(requestId, captureId, preview);
      // A reason that picks the site's card and has no words of its own here: the site sees the general card, and
      // staff hear once per job and code (round 2, 2026-11-24).
      if ((preview.state === "needs_input" || preview.state === "failed") && !atlasPreviewReasonKnown(preview.reason))
        void noteUnknownPipelineCode(requestId, "atlas_preview.reason", preview.reason!).catch(() => undefined);
      return res.json(recorded);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "website_atlas_preview_request_missing") return res.status(404).json({ code });
      if (/^(source_revoked|idempotency_conflict|website_atlas_preview_stale|task_context_capture_mismatch)$|^website_capture_binding_/.test(code))
        return res.status(409).json({ code });
      return res.status(503).json({ code: "website_atlas_preview_unavailable" });
    }
  });

/**
 * The Pipeline's execution offer for a website scene: where its capture lives
 * on the executor's partition, the one scenario it runs, and how many episodes.
 *
 * Published once the scene's episode specs exist. It is the last fact a
 * self-serve robot-team purchase needs (`selfServeAgentExecution`), and it is
 * only a fact: the executor re-checks the capture root and episode count
 * before it claims a run, so a stale or wrong offer blocks a run rather than
 * running the wrong thing.
 */
// Conservative owner feedback for photos that lack verified metric placement.
router.post("/creator-captures/:captureId/task-item-evidence", createPipelineSyncRateLimiter(), guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
      scene_id: z.string(), task_context_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
      evidence_digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
      items: z.array(z.object({ item_id: z.string().min(1).max(120), status: z.literal("unsupported"),
        blocker: z.enum(["website_item_geometry_and_placement_unverified", "website_item_original_generation_unknown"]) }).strict()).max(100),
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "website_item_evidence_invalid" });
    if (!db) return res.status(503).json({ code: "website_item_evidence_store_unavailable" });
    const body = parsed.data, captureId = String(req.params.captureId);
    try {
      const captureBinding = await resolveWebsiteCaptureBinding(body.request_id, body.scene_id, captureId);
      await db.runTransaction(async tx => {
        const request = (await tx.get(db!.collection("inboundRequests").doc(body.request_id))).data();
        const brief = (await tx.get(db!.collection(TASK_BRIEFS_COLLECTION).doc(body.request_id))).data() as SiteTaskBriefRecord;
        const inventoryRef = db!.collection(TASK_ITEM_INVENTORY_COLLECTION).doc(body.request_id);
        const inventory = (await tx.get(inventoryRef)).data() as TaskItemInventoryRecord | undefined;
        await assertWebsiteCaptureBindingInTransaction(tx, body.request_id, captureBinding);
        if (!brief || !inventory || !projectWebsiteCaptureRights(request).derived_scene_generation_allowed)
          throw new Error("source_revoked");
        const context = currentWebsiteSceneContext({requestId: body.request_id, brief, record: request ?? {}, inventory,
          captureId, captureBinding, siteIdentity: await taskContextSiteIdentity(request) });
        if (context.context_digest !== body.task_context_digest) throw new Error("website_item_evidence_context_changed");
        // Evidence covers exactly the items the task context carries.
        const counted = inventory.items.filter(countsTowardTask);
        if (new Set(body.items.map(row => row.item_id)).size !== body.items.length
          || body.items.length !== counted.length) throw new Error("website_item_evidence_items_changed");
        for (const row of body.items) {
          const item = counted.find(item => item.itemId === row.item_id);
          if (!item) throw new Error("website_item_evidence_items_changed");
          item.assetStatus = row.status;
          item.assetDetail = row.blocker === "website_item_original_generation_unknown"
            ? "The original photo version is unverified. Add new example photos before scene preparation."
            : "Photos are retained as observations. Object geometry, weight and placement still need verification.";
        }
        tx.set(inventoryRef, { ...inventory, pipelineEvidence: { captureId, taskContextDigest: body.task_context_digest,
          evidenceDigest: body.evidence_digest, receivedAtIso: new Date().toISOString() } });
      });
      return res.json({ ok: true, evidence_digest: body.evidence_digest });
    } catch (error) {
      const code = error instanceof Error ? error.message : "website_item_evidence_unavailable";
      return res.status(/^(source_revoked|consent_expired|website_scene_|website_task_context_|task_context_capture_mismatch|website_item_evidence_|website_capture_binding_)/.test(code) ? 409 : 503).json({ code });
    }
  });

const teamEvaluationListing = z.object({
  profile: z.string().max(100),
  episodes: z.number().int().min(1).max(1000),
  available: z.boolean(),
  reason: z.string().max(300).nullable(),
}).strict();

const agentExecutionOfferBody = z.object({
  request_id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
  scene_id: z.string().trim().min(1).max(220),
  offer: z.object({
    schema_version: z.literal("blueprint.agent_execution_offer.v1"),
    scene_id: z.string().trim().min(1).max(220),
    capture_id: z.string().trim().min(1).max(220),
    capture_root: z.string().trim().min(2).max(1000),
    scenario_id: z.string().trim().min(1).max(200),
    episode_count: z.number().int().min(1).max(100_000),
    episode_specs_sha256: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    policy_execution_profiles: z.array(z.enum(["controlled_observation_v1", "onnx_state_mlp_cpu_v1",
      TEAM_EVALUATION_PROFILE])).max(2).optional(),
    /** Beta L5: what a team is asked to do and how it is judged, shown on the job's opening page. */
    team_evaluation: z.object({
      scored: teamEvaluationListing,
      contract: z.record(z.string(), z.unknown()),
    }).strict().refine(value => JSON.stringify(value).length <= 64_000).optional(),
  }).strict().refine((offer) => !offer.policy_execution_profiles?.some(isTeamEvaluationProfile)
    // A team evaluation is listed only with its contract, never beside another runtime, and the
    // offer's own count is its 200 hidden cells.
    || (offer.team_evaluation !== undefined && offer.episode_count === TEAM_EVALUATION_EPISODES
      && offer.policy_execution_profiles.every(isTeamEvaluationProfile))),
}).strict();

router.post(
  "/creator-captures/:captureId/agent-execution-offer",
  createPipelineSyncRateLimiter(),
  guard,
  async (req: Request, res: Response) => {
    const parsed = agentExecutionOfferBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "agent_execution_offer_invalid" });
    const { request_id: requestId, scene_id: sceneId, offer } = parsed.data;
    const captureId = String(req.params.captureId || "");
    if (
      sceneId !== `site-${requestId}`
      || offer.capture_id !== captureId || offer.scene_id !== sceneId
      || !offer.capture_root.startsWith("/")
      || !offer.capture_root.endsWith(`/scenes/${sceneId}/captures/${captureId}`)
      || offer.capture_root.split("/").some((part) => part === "..")
    ) {
      return res.status(409).json({ code: "agent_execution_offer_binding_mismatch" });
    }
    if (!db) return res.status(503).json({ code: "agent_execution_offer_store_unavailable" });
    try {
      const captureBinding = await resolveWebsiteCaptureBinding(requestId, sceneId, captureId);
      const ref = db.collection("inboundRequests").doc(requestId);
      await db.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        await assertWebsiteCaptureBindingInTransaction(tx, requestId, captureBinding);
        if (!current) throw new Error("task_request_missing");
        if (!projectWebsiteCaptureRights(current).derived_scene_generation_allowed) throw new Error("source_revoked");
        // The offer replaces the last one whole: merged maps would keep what this one leaves out.
        tx.set(ref, { agent_execution_offer: { ...offer, received_at_iso: new Date().toISOString() } }, { mergeFields: ["agent_execution_offer"] });
      });
      return res.json({ ok: true });
    } catch (error) {
      if (error instanceof Error && /^(source_revoked|task_context_capture_mismatch|website_capture_binding_)/.test(error.message))
        return res.status(409).json({ code: error.message });
      return res.status(503).json({ code: "agent_execution_offer_store_unavailable" });
    }
  },
);

// Read at preparation time: the owner may have confirmed after uploading.
// The raw upload manifest remains immutable historical capture evidence.
router.post(
  "/creator-captures/:captureId/task-context",
  createPipelineSyncRateLimiter(),
  guard,
  async (req: Request, res: Response) => {
    const parsed = z.object({ request_id: z.string().trim().min(1).max(200),
      scene_id: z.string().trim().min(1).max(220), purpose: z.literal("scene_preparation").optional() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ code: "task_context_request_invalid" });
    const { request_id: requestId, scene_id: sceneId } = parsed.data;
    if (sceneId !== `site-${requestId}`) {
      return res.status(409).json({ code: "task_context_capture_mismatch" });
    }
    try {
      const captureBinding = await resolveWebsiteCaptureBinding(requestId, sceneId, req.params.captureId);
      if (!db) return res.status(503).json({ code: "task_context_unavailable" });
      const record = (await db.collection("inboundRequests").doc(requestId).get()).data();
      assertWebsiteRunOpen(record, requestId, req.params.captureId);
      const brief = await getBrief(requestId);
      if (!brief) return res.status(404).json({ code: "task_brief_missing" });
      res.setHeader("Cache-Control", "no-store");
      const inventory = await loadWebsiteTaskInventory(requestId);
      // A brief confirmed after its preparation names the parent that preparation sealed, read from its grant.
      // The site's identity is removed from its own words for a job created with that rule (`websiteTaskContext.ts`).
      return res.json(projectWebsiteTaskContext(brief, await loadWebsiteCaptureRights(requestId), {
        siteIdentity: await taskContextSiteIdentity(record), inventory, captureId: req.params.captureId, captureBinding,
        purpose: parsed.data.purpose,
        preparationGrantContextDigest: preparationGrantContextDigest(record) }));
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "task_context_capture_mismatch" || code.startsWith("website_capture_binding_") || code.startsWith("website_run_"))
        return res.status(409).json({ code });
      return res.status(503).json({ code: "task_context_unavailable" });
    }
  },
);

// `world/reconstruct` and `world/advance` were the capture app's direct world
// purchase, called by the capture trigger for app captures only (website
// captures were refused and are prepared by the Pipeline). They are retired
// with the capture app (owner, 2026-11-11) and answer 410 from
// `retiredCapturerRoutes`.

export default router;
