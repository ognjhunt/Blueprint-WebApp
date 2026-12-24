/**
 * A site uploading its own walkthrough, from a browser.
 *
 * The person on the other end of this route has no account. They
 * are a site employee who filmed one work area on their phone because the link
 * we emailed told them to. So the route is deliberately small: the link is the
 * credential, the video is the payload, and there is nothing to configure.
 *
 * The upload lands at the canonical capture path, which is what makes this
 * cheap rather than a second pipeline: `extractFrames` already watches that
 * prefix, so a browser upload produces frames, a World Labs world, and a
 * Pipeline handoff by exactly the same route an app capture does. Nothing
 * downstream knows or needs to know which way the video arrived.
 */

import { Router, type NextFunction, type Request, type Response } from "express";
import { createReadStream } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import os from "node:os";
import { open, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import multer from "multer";
import { MAX_CAPTURE_VIDEO_BYTES, videoTooLargeMessage } from "../../client/src/lib/captureVideoLimit";
import {
  composeParts,
  discardParts,
  discardRecordingParts,
  savePart,
  storedPartHead,
  storedPartIndices,
} from "../utils/captureParts";
import { isAcceptedVideoHeader, VIDEO_NOT_RECOGNIZED, VIDEO_SIGNATURE_BYTES } from "../utils/videoMagicBytes";
import { probeStoredCaptureVideo, VideoProbeError } from "../utils/selfCaptureMediaMetadata";
import { z } from "zod";

import { storageAdmin } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import {
  selfCaptureObjectPath,
  verifyCaptureUploadToken,
} from "../utils/captureUploadToken";
import {
  getItemInventory,
  presentInventory,
  recordItemImage,
  taskItemImagePath,
} from "../utils/taskItemInventory";
import { authorizeCaptureUpload } from "../utils/captureUploadAuthorization";
import { canGrantInitialRecordingConsent, jobOutsideApprovedRegion } from "../utils/descriptionAuthority";
import { CAPTURE_REGION_UNAPPROVED_DETAIL } from "../utils/captureDispatch";
import { hasCurrentRecordingConsent } from "../utils/recordingConsent";
import { RECORDING_RIGHTS_STATEMENT_VERSIONS, isSharingRecordingStatementVersion } from "../../client/src/lib/recordingRightsStatement";
import { recordingConsentWrite } from "../utils/jobSharedListing";
import { recheckCaptureInBackground } from "../utils/pipelineCompanyRecheck";
import { decryptFieldValue } from "../utils/field-encryption";
import { screenCaptureForPrivacy } from "../utils/capturePrivacyScreen";
import { resumeHeldPrivacyScreen } from "../utils/capturePrivacyResume";
import { enqueueCoverageReview } from "../utils/captureCoverageQueue";
import { claimCapturePrivacyScreen, recordCapturePrivacyScreen,
  releaseCapturePrivacyScreenClaim } from "../utils/capturePrivacyRecord";
import { getBrief, switchSiteToSelfCapture } from "../utils/siteTaskBrief";
import { loadWebsiteCaptureRights } from "../utils/websiteTaskContext";
import { projectWebsiteCaptureRights } from "../utils/websiteCaptureRights";
import { OWNER_WITHDRAWAL_CONFIRMATION, projectWebsiteCaptureWithdrawal,
  recordWebsiteCaptureWithdrawal } from "../utils/websiteCaptureWithdrawal";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { bundleLimitsFromEnv } from "../utils/siteCaptureBundle";
import {
  appBundlePrivacySource,
  describeBundleLink,
  finishClearedBundle,
  type BundleServiceDeps,
} from "../utils/siteCaptureBundleService";
import { resolveBundleStorage, type BundleStorage } from "../utils/siteCaptureBundleStorage";
import {
  claimSiteCaptureBundle,
  recordSiteCaptureUploadIdentity,
  siteCaptureBundleClaimed,
} from "../utils/siteCaptureUploadIdentity";
import { capturedWriteIdentity, type WrittenObject } from "../utils/websiteCaptureDelivery";
import { browserPendingDecisionKey, storedCapturePrivacyCleared, loadBrowserPending, prepareLegacyBrowserFinish,
  releaseBrowserUpload, reserveBrowserUpload, loadBrowserStoredUpload,
  reserveBrowserStoredUploadRetry, loadBrowserUploadIntent, adoptBrowserUploadIntent, BrowserUploadBusyError,
  type BrowserStoredUpload, type BrowserPending,
  type BrowserWriteReservation } from "../utils/websiteBrowserPending";

import { activateCaptureSupplement, issueCaptureSupplement, validateCaptureSupplement } from "../utils/captureSupplement";
import { admitUploadBytes, reserveUploadBytes, uploadRefusal } from "../utils/betaAbuseCaps";
import { requireAppCheck } from "../middleware/appCheck";

import { isInternalTestJob } from "../utils/internalTestJob";
import { ALLOWED_EXTENSIONS, resolveStoredObjectPath, verifiedStoredVideo,
  originalManifestConsent, verifiedPendingManifest, verifiedPendingMarker,
  belongsToLink, describeBrowserUpload, intendedStoredVideo } from "../utils/websiteBrowserUploadStatus";

import { currentObjectGeneration, finishStoredCapture, prepareBrowserUpload, processingPendingMessage,
  retainedProcessingFailure, supersededCapture, writeCompletionMarker } from "../utils/browserCaptureProcessing";
import { parseVideoMetadata, type BrowserVideoMetadata } from "../utils/browserCaptureManifest";
export { parseVideoMetadata, buildBrowserCaptureManifest } from "../utils/browserCaptureManifest";
export type { BrowserVideoMetadata } from "../utils/browserCaptureManifest";

const router = Router();
type CaptureIdentity = { requestId: string; sceneId: string; captureId: string };

/**
 * Container formats a phone actually produces **and the extractor recognises**.
 *
 * `m4v` used to be here and was silent data loss: the upload succeeded, the
 * object landed, and `captureObjectKind` in `cloud/extract-frames` matches only
 * `walkthrough.mov` and `walkthrough.mp4`, so the file was ignored forever
 * while the site was told we had it. This list is the extractor's list, and if
 * one grows the other has to.
 */
export { ALLOWED_EXTENSIONS } from "../utils/websiteBrowserUploadStatus";

const VIDEO_CONTENT_TYPES: Record<string, string> = { mov: "video/quicktime", mp4: "video/mp4" };

/**
 * The type the object is stored under. A browser that does not recognise the
 * file (Chromium for an uppercase `.MOV`, for one) sends a generic type, and
 * storage then serves the walkthrough as `application/octet-stream`, which the
 * footage reviewer rightly refuses to read as video. The extension has already
 * been checked against the allowed list, so it decides unless the browser
 * named a video type itself.
 */
export function storedVideoContentType(extension: string, declared: string | undefined): string {
  if (declared && /^video\//i.test(declared)) return declared;
  return VIDEO_CONTENT_TYPES[extension] ?? "video/quicktime";
}

/**
 * 1,000,000,000 bytes by default (owner, 2026-12-02): what frame extraction reads inline, and what the browser checks a
 * file against before sending it (`captureVideoLimit.ts`). `SELF_CAPTURE_MAX_UPLOAD_BYTES` still overrides it; the
 * refusal then names the limit set (`videoTooLargeMessage`).
 */
const DEFAULT_MAX_BYTES = MAX_CAPTURE_VIDEO_BYTES;
const configuredMaxUploadBytes = () => Number(process.env.SELF_CAPTURE_MAX_UPLOAD_BYTES ?? DEFAULT_MAX_BYTES);

/**
 * Whole-file uploads land on disk, not in memory.
 *
 * `memoryStorage` held the entire video in the process — up to the 2 GiB
 * limit of the time — so one warehouse Wi-Fi drop retrying a big file could take the
 * whole service with it. The parts route exists precisely because that
 * connection is unreliable, but the single-POST path was the memory spike it
 * was supposed to prevent. Disk-backed multer keeps the byte limit while
 * capping process memory at the stream buffer; the temp file is unlinked as
 * soon as the storage write finishes, success or not.
 */
const upload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (_req, _file, callback) => callback(null, `self-capture-${randomUUID()}`),
  }),
  limits: {
    fileSize: configuredMaxUploadBytes(),
  },
});

type UploadRequest = Request & {
  file?: { originalname: string; path: string; mimetype?: string; size: number };
};

/** The parts route keeps multer's memory storage — parts are capped at 32 MiB. */
type PartUploadRequest = Request & {
  file?: { originalname: string; buffer: Buffer; mimetype?: string; size: number };
};

/**
 * Write a disk-backed upload into Cloud Storage as a stream.
 *
 * Same object, same metadata, same result as the buffered `.save` it
 * replaces — the bytes just never sit whole in process memory.
 */
type StreamedFileOptions = {
  contentType?: string;
  metadata?: Record<string, string>;
  ifGenerationMatch?: number | string;
};

function saveStreamedFile(
  file: { path: string; mimetype?: string }, objectPath: string,
  options: StreamedFileOptions & { captureIdentity: true },
): Promise<WrittenObject>;
function saveStreamedFile(
  file: { path: string; mimetype?: string }, objectPath: string,
  options: StreamedFileOptions & { captureIdentity?: false },
): Promise<void>;
function saveStreamedFile(
  file: { path: string; mimetype?: string },
  objectPath: string,
  options: StreamedFileOptions & { captureIdentity?: boolean },
): Promise<WrittenObject | void> {
  const fileRef = storageAdmin!.bucket(storageBucketName()).file(objectPath);
  const stream = fileRef.createWriteStream({
      contentType: options.contentType,
      resumable: false,
      metadata: options.metadata ? { metadata: options.metadata } : undefined,
      preconditionOpts: options.ifGenerationMatch === undefined
        ? undefined : { ifGenerationMatch: options.ifGenerationMatch },
    });
  return pipeline(createReadStream(file.path), stream).then(() =>
    options.captureIdentity ? capturedWriteIdentity(objectPath, fileRef.metadata) : undefined);
}

async function discardUploadedFile(file: { path: string } | undefined): Promise<void> {
  if (!file?.path) return;
  await unlink(file.path).catch((error) =>
    { if (error.code !== "ENOENT") logger.warn({ error, path: file.path }, "Could not remove the upload temp file"); },
  );
}

/** The first bytes of a spooled upload, read without loading the file. */
async function spooledFileHead(path: string): Promise<Buffer> {
  const handle = await open(path, "r");
  try {
    const head = Buffer.alloc(VIDEO_SIGNATURE_BYTES);
    const { bytesRead } = await handle.read(head, 0, head.length, 0);
    return head.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function extensionOf(fileName: string) {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  return match ? match[1].toLowerCase() : "";
}

function storageBucketName() {
  return process.env.FIREBASE_STORAGE_BUCKET || "blueprint-8c1ca.appspot.com";
}

/**
 * What the link opens to: enough for the page to tell someone what to film, or
 * why they cannot yet.
 *
 * Returns nothing about the site or the buyer. A link that leaks who a customer
 * is to anyone who receives it forwarded is a worse problem than a link that is
 * slightly less helpful. The hold reasons below are the site's own answers read
 * back to it, which is not a leak: it already knows what it told us.
 *
 * `state` is read live rather than baked into the token, so the same URL is a
 * status page while something is in the way and an upload page the moment it
 * is not. Nobody has to send a second link.
 */
/** Retained legacy/app polling keeps its old contract under current and original grants. */
async function legacyStatusRecoveryAllowed(payload: CaptureIdentity, allowed: boolean): Promise<boolean> {
  if (!allowed || !storageAdmin) return false;
  const [pending, stored, rights] = await Promise.all([
    loadBrowserPending(payload.captureId), loadBrowserStoredUpload(payload.captureId),
    loadWebsiteCaptureRights(payload.requestId),
  ]);
  if (pending || stored || !rights.derived_scene_generation_allowed) return false;
  const video = await resolveStoredObjectPath(payload.sceneId, payload.captureId);
  if (!video) return false;
  const name = `${video.rawPrefix}/manifest.json`;
  const bucket = storageAdmin.bucket(storageBucketName());
  const [metadata] = await bucket.file(name).getMetadata();
  const selected = capturedWriteIdentity(name, metadata);
  if (selected.size_bytes > 65_536) return false;
  const [bytes] = await bucket.file(name, { generation: selected.generation }).download();
  return bytes.length === selected.size_bytes && originalManifestConsent(bytes.toString("utf8"));
}

async function beginBrowserCanonicalWrite(
  payload: { requestId: string; sceneId: string; captureId: string }, objectPath: string,
): Promise<{ reservation: BrowserWriteReservation; ifGenerationMatch: number | string }> {
  if (!storageAdmin) throw new Error("Storage is unavailable");
  const bucket = storageAdmin.bucket(storageBucketName());
  const rawPrefix = objectPath.slice(0, objectPath.lastIndexOf("/"));
  const assertNoRetainedSource = async () => {
    const generations = await Promise.all(["capture_upload_complete.json", "walkthrough.mov", "walkthrough.mp4"]
      .map(name => currentObjectGeneration(bucket, `${rawPrefix}/${name}`)));
    if (generations.some(generation => String(generation) !== "0")) throw new Error("browser_capture_finalized");
  };
  // Refuse legacy sources before a modern reservation could fence off their
  // existing receipt/privacy recovery path. Recheck after the transaction too.
  await assertNoRetainedSource();
  const reservation = await reserveBrowserUpload({ request_id: payload.requestId,
    scene_id: payload.sceneId, capture_id: payload.captureId, canonical_video_name: objectPath });
  try {
    // Legacy finalizations may have no typed Firestore receipt. A retained
    // video also survives interrupted receipt writes; neither may be replaced.
    await assertNoRetainedSource();
    // A writer whose reservation expires cannot overwrite a later accepted
    // video between the read above and its eventual storage response.
    return { reservation, ifGenerationMatch: 0 };
  } catch (error) {
    await releaseBrowserUpload(reservation);
    throw error;
  }
}

/** Says when to try again, when the claim in the way says when it lapses. */
function uploadBusyMessage(error: unknown, res: Response): string {
  const lead = "Another upload for this job is still in progress.";
  if (!(error instanceof BrowserUploadBusyError)) return `${lead} Wait a minute, then check this page.`;
  const seconds = Math.max(1, Math.ceil((error.freeAtMs - Date.now()) / 1000));
  const minutes = Math.ceil(seconds / 60);
  res.setHeader("Retry-After", String(seconds));
  return `${lead} Try again in about ${minutes === 1 ? "a minute" : `${minutes} minutes`}, then check this page.`;
}

/** The page's own control for a second video (`NEW_VIDEO_LABEL`): on the job page, or in Job settings under an answer. */
const NEW_VIDEO_STEP = "To send a complete new video, choose Send a new video on your job page.";
const NEW_CAPTURE_JOB_MESSAGE = `Your original video stays saved. ${NEW_VIDEO_STEP}`;

/** The write request carries no source identity; expose its retained receipt without claiming a replay. */
async function finalizedCaptureResponse(payload: CaptureIdentity, res: Response) {
  const authorization = await authorizeCaptureUpload(payload.requestId);
  const receipt = await describeBrowserUpload(payload, authorization.allowed);
  const message = `${receipt.captureReceived ? "Your original video is saved. " : "Keep your original file while we check it is saved. "}${NEW_VIDEO_STEP}`;
  return res.status(409).json({
    ...receipt, code: "capture_already_saved", retryable: false, repairAvailable: true,
    message, detail: message, error: message,
  });
}

/**
 * The marker that starts extraction.
 *
 * Extracted because two paths write it now: the upload itself, and a retry that
 * finally got an answer out of the privacy screen. One implementation, because
 * the extractor checks `raw_prefix` against the object's own path and a second
 * copy of that contract would be a second chance to get it wrong.
 */
/** Finish a pre-receipt held upload without granting it original-owner proof. */
async function writeLegacyHeldMarker(requestId: string, sceneId: string, captureId: string): Promise<boolean> {
  if (!storageAdmin) throw new Error("Storage is unavailable");
  if (await prepareLegacyBrowserFinish({ request_id: requestId, scene_id: sceneId,
    capture_id: captureId }) !== "legacy") return false;
  const stored = await resolveStoredObjectPath(sceneId, captureId);
  if (!stored) return false;
  const bucket = storageAdmin.bucket(storageBucketName());
  const [manifestExists] = await bucket.file(`${stored.rawPrefix}/manifest.json`).exists();
  if (!manifestExists) return false;
  const [authorization, rights] = await Promise.all([
    authorizeCaptureUpload(requestId), loadWebsiteCaptureRights(requestId),
  ]);
  if (!authorization.allowed || !rights.derived_scene_generation_allowed) return false;
  const marker = {
    schema_version: "v1", scene_id: sceneId, capture_id: captureId,
    raw_prefix: stored.rawPrefix, capture_source: "browser_self_capture",
    video_uri: stored.objectPath, completed_at_iso: new Date().toISOString(),
  };
  await bucket.file(`${stored.rawPrefix}/capture_upload_complete.json`).save(
    JSON.stringify(marker, null, 2), { contentType: "application/json", resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 } },
  );
  return true;
}

/* ------------------------------------------------------------ app bundles */

/**
 * The Fullshift app and App Clip upload a Raw Contract V3.2 bundle through the
 * same link. The sequence lives in `siteCaptureBundleService`; this wires it to
 * the real request, rights, brief, privacy screen and storage.
 */
export function bundleServiceDeps(storage: BundleStorage): BundleServiceDeps {
  return {
    storage,
    limits: bundleLimitsFromEnv(),
    async loadAuthority(requestId) {
      if (!dbAdmin) throw new Error("website_capture_rights_store_unavailable");
      const snapshot = await dbAdmin.collection("inboundRequests").doc(requestId).get();
      const record = snapshot.exists ? (snapshot.data() as Record<string, any>) : undefined;
      return {
        captureRights: projectWebsiteCaptureRights(record),
        consentAttestation: record?.request?.consent_attestation ?? null,
      };
    },
    async loadBrief(requestId) {
      const brief = await getBrief(requestId);
      return brief ? { summary: brief.summary ?? "", confirmedAtIso: brief.confirmedAtIso ?? null } : null;
    },
    screenForPrivacy: (params) => screenCaptureForPrivacy(params),
    claimPrivacyScreen: (params) => claimCapturePrivacyScreen(params),
    releasePrivacyClaim: (claim) => releaseCapturePrivacyScreenClaim(claim),
    recordPrivacy: (params) => recordCapturePrivacyScreen(params),
    async loadPrivacyState(requestId) {
      if (!dbAdmin) return null;
      const snapshot = await dbAdmin.collection("inboundRequests").doc(requestId).get();
      return (snapshot.exists
        ? snapshot.data()?.capture_privacy_source_bound_decision ?? snapshot.data()?.capture_privacy_screen
        : null) ?? null;
    },
    recordUploadIdentity: (params) => recordSiteCaptureUploadIdentity(params),
    claimBundle: (params) => claimSiteCaptureBundle(params),
    startCoverageReview: enqueueCoverageReview,
    async admitPlannedBytes({ requestId, captureId, planDigest, bytes }) {
      const decision = await admitUploadBytes({ jobId: requestId, bytes, idempotencyKey: `${captureId}:bundle:${planDigest}`,
        failClosed: process.env.NODE_ENV === "production" });
      return decision.allowed ? null : uploadRefusal(decision);
    },
    now: () => new Date(),
  };
}

/**
 * App bundles and accepted browser recordings keep their original identity.
 * Browser routes never write over a claimed app bundle.
 */
async function refuseIfAppBundle(
  payload: { requestId: string; sceneId: string; captureId: string; supplement?: unknown },
  res: Response,
): Promise<boolean> {
  if (payload.supplement) {
    try { await validateCaptureSupplement(payload as Parameters<typeof validateCaptureSupplement>[0]); }
    catch { res.status(409).json({ code: "capture_lineage_unverified", error: "We could not verify this video update. Reopen your job and try again." }); return true; }
  }
  let occupied = false;
  try {
    occupied = await siteCaptureBundleClaimed(payload.captureId);
  } catch (error) {
    logger.error({ error, captureId: payload.captureId }, "Could not check for an app bundle before a browser upload");
    res.status(503).json({ error: "Uploads are unavailable right now. Try again shortly." });
    return true;
  }
  if (!occupied) return false;
  res.status(409).json({
    error: NEW_CAPTURE_JOB_MESSAGE,
    code: "capture_recorded_in_app",
  });
  return true;
}

async function resumeStoredCapture(payload: NonNullable<ReturnType<typeof verifyCaptureUploadToken>>) {
  // The cheap half of the promise that nothing gets stranded. The screen holds
  // when it cannot get an answer, so something has to ask again -- and the
  // caller who cares is here, asking how their upload is doing. Recovery does
  // not wait on a scheduler being switched on in this deployment.
  let resumed: Awaited<ReturnType<typeof resumeHeldPrivacyScreen>> | null = null;
  try {
    const finishMode = await prepareLegacyBrowserFinish({ request_id: payload.requestId,
      capture_id: payload.captureId, scene_id: payload.sceneId });
    if (finishMode !== "blocked") {
      // Select the exact pending write before a fresh retry of the privacy
      // screen. A newer write must never inherit the older video's decision.
      const before = await loadBrowserPending(payload.captureId);
      if (before && (before.request_id !== payload.requestId
          || before.scene_id !== payload.sceneId || before.capture_id !== payload.captureId)) {
        throw new Error("browser_pending_changed");
      }
      const bundleStorage = before || finishMode === "legacy" ? null : resolveBundleStorage();
      const screenedSource = before
        ? { kind: "browser_pending" as const, key: browserPendingDecisionKey(before) }
        : finishMode === "legacy" || !bundleStorage ? null
          : await appBundlePrivacySource(payload, bundleStorage);
      if (screenedSource || finishMode === "legacy") {
        resumed = await resumeHeldPrivacyScreen({
          requestId: payload.requestId,
          captureId: payload.captureId,
          sceneId: payload.sceneId,
          producerSource: screenedSource,
        });
      }
      // Screening may have awaited an external result. Recording permission
      // and canonical future-processing rights must still hold for every
      // producer before its saved clearance can publish a processing signal.
      const [currentAuthorization, currentRights] = await Promise.all([
        authorizeCaptureUpload(payload.requestId), loadWebsiteCaptureRights(payload.requestId),
      ]);
      if (!currentAuthorization.allowed || !currentRights.derived_scene_generation_allowed) return;
      const freshlyCleared = resumed?.action === "cleared" && resumed.result.proceed;
      const pending = await loadBrowserPending(payload.captureId);
      if (pending) {
        if (pending.request_id !== payload.requestId || pending.scene_id !== payload.sceneId
            || pending.capture_id !== payload.captureId) throw new Error("browser_pending_changed");
        if (pending.state === "held") {
          const currentSource = { kind: "browser_pending" as const, key: browserPendingDecisionKey(pending) };
          if ((freshlyCleared && screenedSource?.kind === currentSource.kind
              && screenedSource.key === currentSource.key)
              || await storedCapturePrivacyCleared(payload.requestId, payload.captureId, currentSource)) {
            await writeCompletionMarker(pending);
          }
        }
      } else if (finishMode === "legacy") {
        if ((freshlyCleared && screenedSource === null)
            || await storedCapturePrivacyCleared(payload.requestId, payload.captureId, null)) {
          const finished = await writeLegacyHeldMarker(payload.requestId, payload.sceneId, payload.captureId);
          if (!finished) logger.error({ requestId: payload.requestId, captureId: payload.captureId },
            "Legacy held browser capture has no current video and manifest to finish");
        }
      } else if (bundleStorage) {
        const currentSource = await appBundlePrivacySource(payload, bundleStorage);
        if (currentSource && ((freshlyCleared && screenedSource?.kind === currentSource.kind
            && screenedSource.key === currentSource.key)
            || await storedCapturePrivacyCleared(payload.requestId, payload.captureId, currentSource))) {
          const finished = await finishClearedBundle(payload, bundleServiceDeps(bundleStorage), currentSource);
          if (finished === "finished") await activateCaptureSupplement(payload);
          if (finished === "conflict") {
            logger.error({ requestId: payload.requestId, captureId: payload.captureId },
              "A cleared app bundle could not be finished: its completion source changed");
          }
        }
      }
    }
  } catch (error) {
    // Never fail a status check over a retry. The site asked a question; the
    // answer is still available whether or not the retry worked.
    logger.warn(
      { error, requestId: payload.requestId, captureId: payload.captureId },
      "Could not resume a held privacy screen on status poll",
    );
  }

  return resumed;
}

async function respondCaptureUploadStatus(req: Request, res: Response, recoverLegacy: boolean) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const payload = verifyCaptureUploadToken(String(req.params.token || ""));
    if (!payload) {
      // Optional text alerts' way back in (owner, 2026-11-28): said only while the feature is on.
      const { textAlertsEnabled } = await import("../utils/textAlerts");
      return res.status(404).json({ error: "This job link is not valid or has expired.",
        ...(textAlertsEnabled() ? { textAlertsAvailable: true } : {}) });
    }

    const superseded = await supersededCapture(payload, { forStatus: true });
    if (superseded) return res.status(superseded.status).json(superseded.body);

    const authorization = await authorizeCaptureUpload(payload.requestId);
    // Existing app/legacy consumers still recover through their status polling
    // contract. Modern browser receipts use the explicit retry route below.
    if (recoverLegacy) {
      try {
        if (payload.supplement) await validateCaptureSupplement(payload);
        if (await legacyStatusRecoveryAllowed(payload, authorization.allowed)) await resumeStoredCapture(payload);
      } catch (error) {
        logger.warn({ error, captureId: payload.captureId }, "Legacy capture status recovery remains held");
      }
    }
    // A returning browser operator should reach the task questions after an
    // upload, even while the privacy review is holding scene processing.
    const uploadStatus = await describeBrowserUpload(payload, authorization.allowed);

    // What the Fullshift app needs to record a bundle for this link: the
    // server-issued ids, the rights binding, and whether something is already
    // stored. Additive; the browser page ignores it. Absent when storage cannot be
    // read, which the app treats as "try again", never as "nothing stored".
    let bundle: Awaited<ReturnType<typeof describeBundleLink>> | null = null;
    const bundleStorage = resolveBundleStorage();
    if (bundleStorage) {
      try {
        bundle = await describeBundleLink(payload, bundleServiceDeps(bundleStorage));
      } catch (error) {
        logger.warn({ error, captureId: payload.captureId }, "Could not describe the app bundle state for a link");
      }
    }

    return res.json({
      ok: true,
      captureId: payload.captureId,
      isVideoUpdate: Boolean(payload.supplement),
      expiresAt: new Date(payload.exp * 1000).toISOString(),
      accepts: [...ALLOWED_EXTENSIONS],
      ...(bundle ? { bundle } : {}),
      state: authorization.allowed && !uploadStatus.processingHold ? "ready" : "held",
      ...uploadStatus,
      holdReason: authorization.holdReason ?? uploadStatus.processingHold?.code ?? null,
      detail: authorization.detail ?? uploadStatus.processingHold?.detail ?? null,
      blockers: authorization.blockers,
      openQuestions: authorization.openQuestions,
      // Visits are retired (2026-11-11): every job films through this link.
      selfCaptureSwitchAvailable: false,
      recordingConsentAvailable: payload.scope === "owner" && authorization.recordingConsentAvailable === true,
    });
  } catch {
    // Express 4 does not observe a returned promise rejection. Keep unexpected
    // dependency/configuration failures on the status channel, not as missing
    // capture evidence or permission to retry processing.
    logger.warn("Could not read capture upload status");
    return res.status(503).json({
      error: "We could not check this upload right now. Keep your original video and try again shortly.",
      code: "capture_status_unavailable",
      retryAllowed: true,
      processingRetryAvailable: false,
    });
  }
}

/** Safe diagnostic/status read even when an old app or browser upload is held. */
router.get("/:token/status", (req, res) => respondCaptureUploadStatus(req, res, false));
router.get("/:token", (req, res) => respondCaptureUploadStatus(req, res, true));

/**
 * An owner can authorize future footage after describing the job, and an older job can take the current statement.
 * Recording statement v4 (2026-11-12) says the job is shared with the deployment companies Fullshift approves, so
 * accepting it here writes the listing record (`server/utils/jobSharedListing.ts`): for a job started without a video,
 * and for a job under an older statement, whose older grant v4 replaces and keeps as a record. No upload, processing,
 * fee or old-receipt consent is authorized by this write.
 */
router.post("/:token/recording-consent", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "This job link is not valid or has expired." });
  if (payload.scope !== "owner") return res.status(403).json({ error: "Use the site owner's job link to confirm recording permission." });
  // A closed set: a job page opened before the v4 sentence still sends an older version.
  const parsed = z.object({ granted: z.literal(true), statementVersion: z.enum(RECORDING_RIGHTS_STATEMENT_VERSIONS) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Review the recording permission and explicitly confirm it." });
  // Recorded as the version of the sentence the owner actually confirmed.
  const statementVersion = parsed.data.statementVersion;
  if (!dbAdmin) return res.status(503).json({ error: "We could not save recording permission. Try again shortly." });
  try {
    let captureExists = false;
    const outcome = await dbAdmin.runTransaction(async tx => {
      const ref = dbAdmin!.collection("inboundRequests").doc(payload.requestId);
      const snap = await tx.get(ref), record = snap.data();
      if (!snap.exists || !record) return "missing";
      // An internal test job's grant is Fullshift's own (`internal_test.v1`); no statement on its page replaces it.
      if (isInternalTestJob(record)) return "internal_test_job";
      // Outside the approved region nothing is recorded: no grant, no listing record (finding A-02).
      if (jobOutsideApprovedRegion(record)) return "outside_region";
      // Whether the job already has a capture: then the Pipeline is told at once (below).
      captureExists = (await tx.get(dbAdmin!.collection("captureUploadSessions").doc(payload.captureId))).exists;
      let taskStatement: string | null = null;
      try { taskStatement = record.request?.taskStatement ? String(await decryptFieldValue(record.request.taskStatement as never)) : null; }
      catch { taskStatement = null; }
      const write = recordingConsentWrite({ record, statementVersion, atIso: new Date().toISOString(), taskStatement,
        hasCurrentGrant: hasCurrentRecordingConsent(record.request?.consent_attestation),
        canGrantInitial: canGrantInitialRecordingConsent(record), revoked: projectWebsiteCaptureRights(record).consent_revoked });
      if (write.outcome === "held") return "held";
      if (write.request) tx.set(ref, { request: write.request }, { merge: true });
      if (write.listing) tx.update(ref, write.listing as FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData>);
      if (write.unpause) tx.set(ref, { workspace_task: { paused: false, unpaused_by: "recording_statement" } }, { merge: true });
      return write.outcome;
    });
    // A statement that shares was just recorded on a job with a capture: the Pipeline rereads its permission now, not in
    // hours. Best effort, not awaited (`pipelineCompanyRecheck.ts`).
    if ((outcome === "granted" || outcome === "upgraded") && captureExists && isSharingRecordingStatementVersion(statementVersion))
      try { recheckCaptureInBackground(payload.requestId, payload.captureId); } catch { /* never the person's failure */ }
    // A job shared just now goes to the approved companies at once if it is already listed; the sweep catches the rest.
    if (outcome === "granted" || outcome === "upgraded" || outcome === "existing") {
      // Fire and forget, like the Pipeline call: the person never waits for the send (review S7).
      void import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId))
        .catch(() => undefined);
    }
    if (outcome === "internal_test_job") return res.status(409).json({ code: "internal_test_job" });
    if (outcome === "missing") return res.status(404).json({ error: "We can't find a job for this link." });
    if (outcome === "outside_region") return res.status(409).json({ code: "capture_region_unapproved", error: CAPTURE_REGION_UNAPPROVED_DETAIL });
    if (outcome === "held") return res.status(409).json({ error: "We can't take recording permission on this job. Email hello@tryblueprint.io with your job link." });
    // `granted` (a first grant), `upgraded` (v4 replaced an older grant, kept in `consent_attestation_earlier`) or `existing`.
    return res.json({ ok: true, outcome });
  } catch (error) {
    logger.warn({ requestId: payload.requestId }, "Could not save initial recording permission");
    return res.status(503).json({ error: "We could not save recording permission. Try again shortly." });
  }
});

/**
 * The signed owner link's withdrawal entry. A site that never made an account
 * holds only this link, so it carries the same withdrawal the account route
 * does (recordWebsiteCaptureWithdrawal): uploads stop, the task pauses, queued
 * runs are asked to cancel, and the durable record queues Pipeline handoff and
 * WebApp storage deletion. Only the owner's own link qualifies: the job's first
 * link, or one signed for a new video of it, which is the link "Send a new
 * video" leaves the owner on. A film link cannot withdraw. The signature and the
 * owner scope are the authority: the video's lineage is not re-read, so a store
 * fault never refuses a person withdrawing consent.
 */
function ownerWithdrawalLink(req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) { res.status(404).json({ error: "This job link is not valid or has expired." }); return null; }
  const ownVideo = payload.supplement ? payload.captureId.startsWith("supplement-")
    : payload.captureId === `walkthrough-${payload.requestId}`;
  if (payload.scope !== "owner" || !ownVideo || payload.sceneId !== `site-${payload.requestId}`) {
    res.status(403).json({ code: "withdrawal_not_authorized", error: "Use the site owner's job link to withdraw recording permission." });
    return null;
  }
  return payload;
}

router.get("/:token/withdrawal", async (req: Request, res: Response) => {
  const payload = ownerWithdrawalLink(req, res);
  if (!payload) return;
  if (!dbAdmin) return res.status(503).json({ error: "We could not check withdrawal status. Try again shortly." });
  try {
    const record = (await dbAdmin.collection("inboundRequests").doc(payload.requestId).get()).data();
    if (!record) return res.status(404).json({ error: "We can't find a job for this link." });
    return res.json({ ok: true, withdrawn: Boolean(record.capture_withdrawal),
      withdrawal: record.capture_withdrawal ? projectWebsiteCaptureWithdrawal(record.capture_withdrawal) : null });
  } catch {
    logger.warn({ requestId: payload.requestId }, "Could not read owner-link withdrawal status");
    return res.status(503).json({ error: "We could not check withdrawal status. Try again shortly." });
  }
});

router.post("/:token/withdrawal", async (req: Request, res: Response) => {
  const payload = ownerWithdrawalLink(req, res);
  if (!payload) return;
  const parsed = z.object({ confirm: z.literal(OWNER_WITHDRAWAL_CONFIRMATION) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ code: "withdrawal_confirmation_required",
    error: "Confirm that you want to withdraw recording permission." });
  try {
    const outcome = await recordWebsiteCaptureWithdrawal({ requestId: payload.requestId, requestedBy: "signed_owner_link",
      authorize: record => {
        if (!record) throw Object.assign(new Error("We can't find a job for this link."), { status: 404 });
      } });
    if (outcome.created) logger.info({ requestId: payload.requestId }, "Owner link withdrew recording permission");
    return res.status(202).json({ ok: true, created: outcome.created,
      withdrawal: projectWebsiteCaptureWithdrawal(outcome.withdrawal) });
  } catch (error) {
    if ((error as { status?: number }).status === 404) return res.status(404).json({ error: "We can't find a job for this link." });
    logger.warn({ requestId: payload.requestId }, "Could not record owner-link withdrawal");
    return res.status(503).json({ error: "We could not record your withdrawal. Nothing changed. Try again shortly." });
  }
});

/** Retired: the owner's "Try assessment again". */
router.post("/:token/advisory-retry", (_req: Request, res: Response) => {
  // The per-job site assessment ended (owner decision 2026-11-11), and its
  // retry with it. A page still showing the old button gets a typed answer.
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({ ok: false, code: "advisory_retry_retired" });
});

/** A canonical video with an intent and no journal: the journal write failed, or the server stopped before it. */
async function adoptUnjournaledUpload(payload: CaptureIdentity): Promise<BrowserStoredUpload | null> {
  const intent = await loadBrowserUploadIntent(payload.captureId);
  if (!intent || !belongsToLink(intent, payload)) return null;
  const video = await intendedStoredVideo(intent);
  return video ? adoptBrowserUploadIntent(intent, video) : null;
}

/** Replay a retained producer, never upload bytes or grant a new paid run. */
router.post("/:token/processing-retry", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) return res.status(404).json({ error: "This job link is not valid or has expired." });
  if (payload.supplement) {
    try { await validateCaptureSupplement(payload); }
    catch { return res.status(409).json({ code: "capture_lineage_unverified", error: "Reopen your job to update its video." }); }
  }
  res.setHeader("Cache-Control", "no-store");
  const superseded = await supersededCapture(payload).catch(() => null);
  if (superseded) return res.status(superseded.status).json(superseded.body);
  const authorization = await authorizeCaptureUpload(payload.requestId);
  if (!authorization.allowed) return res.status(409).json({ state: "held", processingRetryAvailable: false,
    error: authorization.detail, code: authorization.holdReason });
  let source: BrowserStoredUpload | BrowserPending | null = null;
  let reservation: BrowserWriteReservation | null = null;
  try {
    const rights = await loadWebsiteCaptureRights(payload.requestId);
    if (!rights.derived_scene_generation_allowed) return res.status(409).json({ state: "held",
      processingRetryAvailable: false, code: "capture_processing_not_authorized",
      error: "Your video is saved, but we can't use it until its recording permission is confirmed. Email hello@tryblueprint.io if this doesn't change." });
    let stored = await loadBrowserStoredUpload(payload.captureId);
    const pending = stored ? null : await loadBrowserPending(payload.captureId);
    if (!stored && !pending) stored = await adoptUnjournaledUpload(payload);
    source = stored ?? pending;
    if (!source || !belongsToLink(source, payload) || !(await verifiedStoredVideo(source.video))) {
      return res.status(409).json({ code: "capture_source_unverified", processingRetryAvailable: false,
        error: "We could not verify the saved video for this link. Keep your original file while we check it." });
    }
    const manifest = stored?.manifest_json ?? (pending ? await verifiedPendingManifest(pending) : null);
    if (!manifest || !originalManifestConsent(manifest)) return res.status(409).json({ state: "held",
      code: "capture_processing_not_authorized", processingRetryAvailable: false,
      error: "Your video is saved, but we can't use it until its recording permission is confirmed. Email hello@tryblueprint.io if this doesn't change." });
    if (pending?.state === "published" && !(await verifiedPendingMarker(pending))) {
      return res.status(409).json({ state: "held", captureReceived: true, processingRetryAvailable: false,
        code: "capture_handoff_unverified",
        error: "Your video is saved. Its processing status needs to be checked before another attempt." });
    }
    if (stored) {
      reservation = await reserveBrowserStoredUploadRetry(stored);
      const original = JSON.parse(stored.manifest_json);
      const metadata = parseVideoMetadata({ widthPx: original.width, heightPx: original.height,
        fps: original.fps_source, durationSeconds: original.duration_seconds,
        recordedAtEpochMs: original.capture_start_epoch_ms });
      if (!metadata && original.media_probe_pending !== true) throw new Error("browser_pending_invalid");
      const outcome = await finishStoredCapture({ payload, objectPath: stored.video.object_name,
        rawPrefix: stored.video.object_name.slice(0, stored.video.object_name.lastIndexOf("/")),
        sizeBytes: stored.video.size_bytes, video: stored.video,
        reservation, storedUpload: stored });
      if (outcome.status === 201 || outcome.body.state === "held") await discardParts(
        storageAdmin!.bucket(storageBucketName()) as never,
        stored.video.object_name.slice(0, stored.video.object_name.lastIndexOf("/")));
      if (outcome.status >= 400 || outcome.body.state === "held") return res.status(outcome.status).json(outcome.body);
    } else if (pending?.state === "held") {
      await resumeStoredCapture(payload);
    }
    const currentAuthorization = await authorizeCaptureUpload(payload.requestId);
    const status = await describeBrowserUpload(payload, currentAuthorization.allowed);
    if (!currentAuthorization.allowed || status.processingHold) return res.status(409).json({
      ...status, state: "held", processingRetryAvailable: false,
      code: currentAuthorization.holdReason ?? status.processingHold?.code,
      error: currentAuthorization.detail ?? status.processingHold?.detail,
    });
    if (status.uploadState !== "processing_ready") return res.status(502).json({
      ...status, state: "processing_pending", error: processingPendingMessage, message: processingPendingMessage });
    return res.json({ ok: true, ...status, state: "processing_ready",
      message: "Your saved video is ready for processing. You do not need to send it again." });
  } catch (error) {
    if ((error as Error).message === "browser_pending_conflict") {
      const currentAuthorization = await authorizeCaptureUpload(payload.requestId);
      const status = await describeBrowserUpload(payload, currentAuthorization.allowed);
      if (currentAuthorization.allowed && !status.processingHold && status.uploadState === "processing_ready")
        return res.json({ ok: true, ...status, state: "processing_ready" });
      return res.status(409).json({ ...status,
        state: !currentAuthorization.allowed || status.processingHold ? "held" : status.uploadState,
        code: currentAuthorization.holdReason ?? status.processingHold?.code ?? "capture_retry_in_progress",
        error: currentAuthorization.detail ?? status.processingHold?.detail
          ?? (status.captureReceived ? "This saved video is already being retried. Check its status shortly."
            : "We could not confirm this video's status right now. Keep the original file and check again shortly."),
      });
    }
    logger.warn({ error, captureId: payload.captureId }, "Saved browser upload retry did not finish");
    if (source) {
      const outcome = await retainedProcessingFailure(source.video, true, payload);
      return res.status(outcome.status).json(outcome.body);
    }
    return res.status(503).json({ state: "status_unavailable", processingRetryAvailable: false,
      error: "We could not check this saved video right now. Keep the original file and try again shortly." });
  } finally {
    if (reservation) await releaseBrowserUpload(reservation).catch(() => undefined);
  }
});

/**
 * "I'll film it myself instead": a site that asked for a visit switches to its
 * own phone. Visits are scheduled by hand, so this is the path that does not
 * wait on anyone. Only the site owner's link may switch; a filmer's link
 * records, it does not change what the site asked for.
 */
router.post("/:token/self-capture", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This job link is not valid or has expired." });
  }
  if (payload.scope !== "owner") {
    return res.status(403).json({ error: "Only the site's own link can change how the task is recorded." });
  }
  let outcome: Awaited<ReturnType<typeof switchSiteToSelfCapture>>;
  try {
    outcome = await switchSiteToSelfCapture(payload.requestId);
  } catch (error) {
    logger.warn({ error, requestId: payload.requestId }, "Could not switch a site to self-capture");
    return res.status(503).json({ error: "We could not change this right now. Try again shortly." });
  }
  if (outcome === "not_found" || outcome === "not_a_site_task") {
    return res.status(404).json({ error: "We can't find a job for this link." });
  }
  const authorization = await authorizeCaptureUpload(payload.requestId);
  return res.json({
    ok: true,
    switched: outcome === "switched",
    captureId: payload.captureId,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
    accepts: [...ALLOWED_EXTENSIONS],
    state: authorization.allowed ? "ready" : "held",
    holdReason: authorization.holdReason,
    detail: authorization.detail,
    blockers: authorization.blockers,
    openQuestions: authorization.openQuestions,
    // Visits are retired (2026-11-11): every job films through this link.
    selfCaptureSwitchAvailable: false,
    recordingConsentAvailable: authorization.recordingConsentAvailable === true,
  });
});

/**
 * Hold a byte-carrying upload against the durable daily upload caps, before
 * any byte is read. The declared length is held (multipart framing included);
 * a request that declares none holds its route's ceiling. The hold is settled
 * to the bytes that arrived. A part pays for its bytes once per capture,
 * extension, recording and index, so resending a stored part is free.
 */
async function admitUploadRequest(req: Request, res: Response, kind: "walkthrough" | "part" | "item_image",
  payload: { requestId: string; captureId: string }): Promise<((kept: boolean, received: number) => Promise<void>) | null> {
  const ceiling = kind === "part" ? Number(process.env.SELF_CAPTURE_MAX_PART_BYTES ?? DEFAULT_MAX_PART_BYTES)
    : configuredMaxUploadBytes();
  const declared = Number(req.headers["content-length"]);
  const bytes = Number.isSafeInteger(declared) && declared > 0 ? Math.min(declared, ceiling + 1024 * 1024) : ceiling;
  const index = kind === "part" ? Number(req.params.index) : NaN;
  if (kind === "part" && (!Number.isInteger(index) || index < 0 || index > 100_000)) return async () => {}; // the route refuses it, uncharged
  const extension = String(req.query.extension || "mp4").toLowerCase();
  const hold = await reserveUploadBytes({ jobId: payload.requestId, bytes, failClosed: process.env.NODE_ENV === "production",
    // A second take is new bytes, so its parts are not the first take's parts.
    idempotencyKey: kind === "part"
      ? `${payload.captureId}:part:${extension}:${recordingOf(req.query.recording) ? `${req.query.recording}:` : ""}${index}` : null });
  if (hold.allowed) return (kept, received) => hold.settle({ used: received, kept });
  const refusal = uploadRefusal(hold);
  res.set("Retry-After", String(refusal.retryAfterSeconds));
  res.status(refusal.status).json(refusal.body);
  return null;
}

/** Check before multipart middleware receives or spools any bytes. */
function authorizeBeforeCaptureBody(kind: "walkthrough" | "part" | "item_image") {
  return async (req: Request, res: Response, next: (error?: unknown) => void) => {
    try {
      const payload = verifyCaptureUploadToken(String(req.params.token || ""));
      if (!payload) return res.status(404).json({ error: "This job link is not valid or has expired." });
      const authorization = await authorizeCaptureUpload(payload.requestId);
      if (!authorization.allowed) return res.status(409).json({ code: authorization.holdReason, error: authorization.detail });
      if (payload.supplement) {
        try { await validateCaptureSupplement(payload); }
        catch { return res.status(409).json({ code: "capture_lineage_unverified", error: "Reopen your job to update its video." }); }
      }
      const superseded = kind === "item_image" ? null : await supersededCapture(payload);
      if (superseded) return res.status(superseded.status).json(superseded.body);
      const settle = await admitUploadRequest(req, res, kind, payload);
      if (!settle) return;
      let received = 0;
      let settled: Promise<void> | undefined;
      const settleUpload = (kept: boolean) => (settled ??= settle(kept, received));
      // The part route settles itself, once it knows whether the part was kept and before it answers.
      res.locals.settleUpload = settleUpload;
      const close = () => { if (!res.locals.partBeingStored) void settleUpload(false); };
      if (res.closed) return close();
      res.once("close", close);
      res.once("finish", () => { void discardUploadedFile((req as UploadRequest).file); });
      // Attached in the same turn as the body parser, which reads the same stream.
      req.on("data", (chunk: Buffer) => { received += chunk.length; });
      next();
    } catch (error) { next(error); }
  };
}

/**
 * The walkthrough's file, with a video over the limit refused in words the site can act on (413, `video_too_large`)
 * rather than the app's generic 500: multer's own size error carries no status. The words name the limit the route
 * runs with (`videoTooLargeMessage`): 1 GB unless `SELF_CAPTURE_MAX_UPLOAD_BYTES` sets another.
 */
const sizeLimitedField = (uploader: Pick<multer.Multer, "single">, field: string, refusal: { error: string; code: string }) =>
  (req: Request, res: Response, next: NextFunction) => uploader.single(field)(req, res, (error?: unknown) => {
    if ((error as { code?: unknown } | undefined)?.code === "LIMIT_FILE_SIZE") {
      if (!res.headersSent) res.status(413).json(refusal);
      return;
    }
    next(error as never);
  });
export const walkthroughVideoField = (uploader: Pick<multer.Multer, "single">) =>
  sizeLimitedField(uploader, "video", { error: videoTooLargeMessage(configuredMaxUploadBytes()), code: "video_too_large" });
const walkthroughVideo = walkthroughVideoField(upload);

/**
 * A part of a recording sent in parts, over the part limit, refused the same way (finding D-11, owner 2026-11-29): 413
 * `part_too_large` with a sentence, never the app's generic 500. The recorder sends parts below the limit it is given.
 */
export const PART_TOO_LARGE = "This part of your video is too large to upload. Reload the page and try again.";
export const capturePartField = (uploader: Pick<multer.Multer, "single">) =>
  sizeLimitedField(uploader, "part", { error: PART_TOO_LARGE, code: "part_too_large" });

router.post("/:token", requireAppCheck("upload_walkthrough"), authorizeBeforeCaptureBody("walkthrough"), walkthroughVideo, async (req: UploadRequest, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This job link is not valid or has expired." });
  }

  // Before anything else about the file. A token now reaches sites that have
  // not cleared the screen -- that is what makes the link worth issuing at
  // submit -- so holding one is no longer the same as being allowed to use it.
  // Checking here rather than only in the page is the whole security boundary:
  // the page is a convenience, this is the rule.
  const authorization = await authorizeCaptureUpload(payload.requestId);
  if (!authorization.allowed) {
    return res.status(409).json({
      error: authorization.detail || "This job can't take a video yet.",
      code: authorization.holdReason || "capture_held",
      blockers: authorization.blockers,
    });
  }

  const file = req.file;
  if (!file || !file.size) {
    return res.status(400).json({ error: "No video was attached." });
  }

  if (await refuseIfAppBundle(payload, res)) {
    await discardUploadedFile(file);
    return;
  }

  const extension = extensionOf(file.originalname);
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return res.status(415).json({
      error: "Upload a video straight from your phone — .mov or .mp4.",
    });
  }
  // The bytes pass through this server, so they are checked here, before any
  // reach storage. The extension above is only the browser's claim.
  if (!isAcceptedVideoHeader(await spooledFileHead(file.path))) {
    return res.status(415).json(VIDEO_NOT_RECOGNIZED);
  }

  if (!storageAdmin) {
    logger.error({ captureId: payload.captureId }, "Self-capture upload attempted without storage");
    return res.status(503).json({ error: "Uploads are unavailable right now. Try again shortly." });
  }

  // The destination comes from the signed token, never from the request body,
  // so a caller cannot aim someone else's capture prefix at their own file.
  const objectPath = selfCaptureObjectPath({
    sceneId: payload.sceneId,
    captureId: payload.captureId,
    extension,
  });
  const rawPrefix = objectPath.slice(0, objectPath.lastIndexOf("/"));

  let write: Awaited<ReturnType<typeof beginBrowserCanonicalWrite>>;
  try {
    write = await beginBrowserCanonicalWrite(payload, objectPath);
  } catch (error) {
    await discardUploadedFile(file);
    if ((error as Error).message === "browser_capture_finalized") return finalizedCaptureResponse(payload, res);
    const conflict = (error as Error).message === "browser_pending_conflict";
    return res.status(conflict ? 409 : 503).json({
      error: conflict ? uploadBusyMessage(error, res) : "Uploads are unavailable right now.",
      code: conflict ? "capture_delivery_held" : "capture_delivery_unavailable",
    });
  }

  let writtenVideo: WrittenObject | null = null;
  try {
    let intent: Awaited<ReturnType<typeof prepareBrowserUpload>>;
    try {
      intent = await prepareBrowserUpload({ payload, objectPath, videoMetadata: null, sizeBytes: file.size,
        reservation: write.reservation });
    } catch {
      return res.status(503).json({ code: "capture_delivery_unavailable",
        error: "Uploads are unavailable right now. Keep the original file and try again shortly." });
    }
    writtenVideo = await saveStreamedFile(file, objectPath, {
      captureIdentity: true,
      contentType: storedVideoContentType(extension, file.mimetype),
      ifGenerationMatch: write.ifGenerationMatch,
      metadata: {
        capture_id: payload.captureId,
        scene_id: payload.sceneId,
        request_id: payload.requestId,
        capture_mode: "self_capture",
      },
    });
    logger.info({ captureId: payload.captureId, sceneId: payload.sceneId, bytes: file.size },
      "Self-capture walkthrough uploaded");

    // The video alone triggers nothing; the completion marker starts extraction.
    // The shared finish path writes the manifest before that marker and passes
    // both streamed and composed uploads through the same privacy gate.
    const outcome = await finishStoredCapture({ payload, objectPath, rawPrefix,
      probeFilePath: file.path, sizeBytes: file.size, video: writtenVideo, reservation: write.reservation, intent });
    if (outcome.status === 201 || outcome.body.state === "held")
      await discardParts(storageAdmin.bucket(storageBucketName()) as never, rawPrefix);
    // Do not offer an immediate retry while this write still owns its claim.
    await discardUploadedFile(file);
    // The outcome is already decided: a failed release is retried below, never reported as a failed upload.
    await releaseBrowserUpload(write.reservation).catch((error) => logger.warn(
      { error, captureId: payload.captureId }, "Could not release browser write reservation"));
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    logger.error({ error, captureId: payload.captureId }, "Self-capture canonical write failed");
    if (writtenVideo) {
      const outcome = await retainedProcessingFailure(writtenVideo, true, payload);
      return res.status(outcome.status).json(outcome.body);
    }
    return res.status(502).json({ state: "status_unavailable", processingRetryAvailable: false,
      error: "We could not confirm whether your video was saved. Keep the original file and check this upload link before sending it again." });
  } finally {
    await discardUploadedFile(file);
    await releaseBrowserUpload(write.reservation).catch((error) => logger.warn(
      { error, captureId: payload.captureId }, "Could not release failed browser write reservation"));
  }
});


/* ----------------------------------------------- resumable parts */

/**
 * The same upload, in pieces that survive a dropped connection.
 *
 * A site employee is standing in a warehouse on site wifi holding a recording
 * they cannot make again without walking back to the pallet. The single POST
 * loses all of a 200MB upload when the connection drops at 80%, and the second
 * attempt is a second favour asked of somebody who already did us one.
 *
 * Three calls: ask what is already stored, send what is missing, finish. The
 * finish goes through `finishStoredCapture`, so a composed capture gets the
 * same manifest, the same privacy screen and the same marker as a single POST.
 */

/** A part is bounded well below the whole-file limit; this is per part. */
const DEFAULT_MAX_PART_BYTES = 32 * 1024 * 1024;

const partUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Number(process.env.SELF_CAPTURE_MAX_PART_BYTES ?? DEFAULT_MAX_PART_BYTES),
  },
});

/**
 * The page's id for one press of "Start recording", which names the folder its parts go in. Null when none is sent
 * (a page opened before recordings had one), undefined when what is sent is not a lower-case uuid.
 */
const RECORDING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const recordingOf = (value: unknown): string | null | undefined =>
  value === undefined ? null : typeof value === "string" && RECORDING_ID.test(value) ? value : undefined;
const RECORDING_ID_INVALID = { error: "We could not read that upload's details." };

/** Resolve the destination for a token, without trusting the request body. */
function partsDestination(
  payload: { sceneId: string; captureId: string },
  extension: string,
): { objectPath: string; rawPrefix: string } {
  const objectPath = selfCaptureObjectPath({
    sceneId: payload.sceneId,
    captureId: payload.captureId,
    extension,
  });
  return { objectPath, rawPrefix: objectPath.slice(0, objectPath.lastIndexOf("/")) };
}

router.get("/:token/parts", async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This job link is not valid or has expired." });
  }
  if (!storageAdmin) {
    return res.status(503).json({ error: "Uploads are unavailable right now." });
  }

  const extension = String(req.query.extension || "mp4").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return res.status(415).json({ error: "Record as .mov or .mp4." });
  }

  const recording = recordingOf(req.query.recording);
  if (recording === undefined) return res.status(400).json(RECORDING_ID_INVALID);
  const { rawPrefix } = partsDestination(payload, extension);

  try {
    const stored = await storedPartIndices(
      storageAdmin.bucket(storageBucketName()) as never,
      rawPrefix,
      recording,
    );
    return res.json({
      ok: true,
      captureId: payload.captureId,
      stored,
      maxPartBytes: Number(process.env.SELF_CAPTURE_MAX_PART_BYTES ?? DEFAULT_MAX_PART_BYTES),
    });
  } catch (error) {
    logger.error({ error, captureId: payload.captureId }, "Could not list capture parts");
    return res.status(503).json({ error: "We could not check what has uploaded so far." });
  }
});

router.put(
  "/:token/parts/:index",
  requireAppCheck("upload_part"),
  authorizeBeforeCaptureBody("part"),
  capturePartField(partUpload),
  async (req: PartUploadRequest, res: Response) => {
    const payload = verifyCaptureUploadToken(String(req.params.token || ""));
    if (!payload) {
      return res.status(404).json({ error: "This job link is not valid or has expired." });
    }

    // Re-read permission per part rather than once at the start. A submission
    // parked by a person mid-upload should stop accepting bytes, and a token
    // issued before that is not an argument for continuing.
    const authorization = await authorizeCaptureUpload(payload.requestId);
    if (!authorization.allowed) {
      return res.status(409).json({
        error: authorization.detail,
        code: authorization.holdReason,
      });
    }

    const index = Number(req.params.index);
    if (!Number.isInteger(index) || index < 0 || index > 100_000) {
      return res.status(400).json({ error: "That part number is not valid." });
    }

    const extension = String(req.query.extension || "mp4").toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      return res.status(415).json({ error: "Record as .mov or .mp4." });
    }

    const recording = recordingOf(req.query.recording);
    if (recording === undefined) return res.status(400).json(RECORDING_ID_INVALID);

    const part = req.file;
    if (!part || !part.size) {
      return res.status(400).json({ error: "That part was empty." });
    }
    if (await refuseIfAppBundle(payload, res)) return;
    if (!storageAdmin) {
      return res.status(503).json({ error: "Uploads are unavailable right now." });
    }
    // Part 0 opens the recording; refuse a non-video before storing it.
    if (index === 0 && !isAcceptedVideoHeader(part.buffer.subarray(0, VIDEO_SIGNATURE_BYTES))) {
      return res.status(415).json(VIDEO_NOT_RECOGNIZED);
    }

    const { rawPrefix } = partsDestination(payload, extension);

    // From here the answer to "was it kept?" comes from the write, even if the page has gone.
    const locals = res.locals ?? {};
    locals.partBeingStored = true;
    try {
      await savePart({
        bucket: storageAdmin.bucket(storageBucketName()) as never,
        rawPrefix,
        index,
        body: part.buffer,
        recording,
      });
      // Before the answer, so the same part sent again finds it already paid for.
      await locals.settleUpload?.(true);
    } catch (error) {
      await locals.settleUpload?.(false);
      if (error instanceof Error && error.message === "capture_part_conflict") {
        return res.status(409).json({ code: "capture_part_conflict", retryAllowed: false,
          error: "This recording differs from the upload already saved. Use the original video to resume. If you no longer have the original recording, contact hello@tryblueprint.io with your job link for help." });
      }
      logger.error(
        { error, captureId: payload.captureId, index },
        "Could not store a capture part",
      );
      // 503 rather than 400: the client should retry this part, not give up on
      // the recording.
      return res.status(503).json({ error: "That part did not save. It will be retried." });
    }

    return res.json({ ok: true, index, bytes: part.size });
  },
);

const completeSchema = z
  .object({
    parts: z.number().int().min(1).max(100_000),
    extension: z.string().trim().min(1).max(8),
    metadata: z.unknown().optional(),
    sizeBytes: z.number().int().min(1),
    recordingId: z.string().regex(RECORDING_ID).optional(),
  })
  .strict();

router.post("/:token/parts/complete", requireAppCheck("upload_parts_complete"), async (req: Request, res: Response) => {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    return res.status(404).json({ error: "This job link is not valid or has expired." });
  }

  const authorization = await authorizeCaptureUpload(payload.requestId);
  if (!authorization.allowed) {
    return res.status(409).json({ error: authorization.detail, code: authorization.holdReason });
  }

  const parsed = completeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "We could not read that upload's details." });
  }
  if (await refuseIfAppBundle(payload, res)) return;
  // A read that fails here is left to the finish's own check, which fails closed.
  const superseded = await supersededCapture(payload).catch(() => null);
  if (superseded) return res.status(superseded.status).json(superseded.body);

  const extension = parsed.data.extension.toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return res.status(415).json({ error: "Record as .mov or .mp4." });
  }

  // Metadata is measured from the completed bytes below, not supplied by the browser.
  if (!storageAdmin) {
    return res.status(503).json({ error: "Uploads are unavailable right now." });
  }

  // The single-file upload's limit, and its words. The parts stay where they are.
  const maxBytes = configuredMaxUploadBytes();
  const tooLarge = () => res.status(413).json({ error: videoTooLargeMessage(maxBytes), code: "video_too_large" });
  if (parsed.data.sizeBytes > maxBytes) return tooLarge();
  const { objectPath, rawPrefix } = partsDestination(payload, extension);
  const bucket = storageAdmin.bucket(storageBucketName()) as never;
  const recording = parsed.data.recordingId ?? null;

  // Checked again at completion, from storage, before anything is composed:
  // parts stored before this check existed, or by a client that skipped it,
  // must not become a walkthrough. A non-video's parts are discarded.
  try {
    const head = await storedPartHead(bucket, rawPrefix, VIDEO_SIGNATURE_BYTES, recording);
    if (head && !isAcceptedVideoHeader(head)) {
      await discardRecordingParts(bucket, rawPrefix, recording);
      return res.status(415).json(VIDEO_NOT_RECOGNIZED);
    }
  } catch (error) {
    logger.error({ error, captureId: payload.captureId }, "Could not read the first capture part");
    return res.status(503).json({ error: "We could not check your upload. Please retry." });
  }

  let write: Awaited<ReturnType<typeof beginBrowserCanonicalWrite>>;
  try {
    write = await beginBrowserCanonicalWrite(payload, objectPath);
  } catch (error) {
    if ((error as Error).message === "browser_capture_finalized") return finalizedCaptureResponse(payload, res);
    const conflict = (error as Error).message === "browser_pending_conflict";
    return res.status(conflict ? 409 : 503).json({
      error: conflict ? uploadBusyMessage(error, res) : "Uploads are unavailable right now.",
      code: conflict ? "capture_delivery_held" : "capture_delivery_unavailable",
    });
  }

  let writtenVideo: WrittenObject | null = null;
  let probeVideo: WrittenObject | null = null;
  try {
    const composition = await composeParts({
      bucket,
      rawPrefix,
      objectPath: `${rawPrefix}/parts/probe-${randomUUID()}.${extension}`,
      expectedParts: parsed.data.parts,
      recording,
      ifGenerationMatch: 0,
    });
    if (!composition.ok) {
      // Name the missing parts so the client can resend them before composition.
      return res.status(409).json({
        error: composition.reason === "no_parts"
          ? "We have none of your upload yet." : "Some of your upload is still missing.",
        code: composition.reason, missing: composition.missing,
      });
    }
    probeVideo = composition.video;
    if (composition.video.size_bytes > maxBytes) return tooLarge();
    if (composition.video.size_bytes !== parsed.data.sizeBytes) {
      return res.status(409).json({ code: "video_identity_mismatch", error: "Part of your video didn't arrive. Press Resume upload to send the rest." });
    }
    const videoMetadata = await probeStoredCaptureVideo(composition.video, () =>
      storageAdmin!.bucket(storageBucketName()).file(composition.video.object_name,
        { generation: composition.video.generation }).createReadStream());
    const intent = await prepareBrowserUpload({ payload, objectPath, videoMetadata,
      sizeBytes: parsed.data.sizeBytes, reservation: write.reservation });
    const composed = await storageAdmin.bucket(storageBucketName()).combine(
      [storageAdmin.bucket(storageBucketName()).file(composition.video.object_name,
        { generation: composition.video.generation })], objectPath,
      { ifGenerationMatch: write.ifGenerationMatch });
    writtenVideo = capturedWriteIdentity(objectPath, composed[1]);

    const outcome = await finishStoredCapture({ payload, objectPath, rawPrefix,
      sizeBytes: parsed.data.sizeBytes, video: writtenVideo, reservation: write.reservation, intent });

    // Keep parts after a failed finish so a retry can recover without reupload.
    if (outcome.status === 201 || outcome.body.state === "held") await discardParts(bucket, rawPrefix);
    return res.status(outcome.status).json(outcome.body);
  } catch (error) {
    if (error instanceof VideoProbeError) {
      const unreadable = error.code === "video_unreadable";
      if (unreadable) await discardRecordingParts(bucket, rawPrefix, recording);
      return res.status(unreadable ? 422 : 503).json({ code: error.code,
        error: unreadable ? "We could not read a complete video stream. Choose the original camera file; you do not need to film the job again."
          : "What you sent is saved. Press Resume upload in a minute to finish." });
    }
    logger.error({ error, captureId: payload.captureId },
      "Could not compose capture parts into the walkthrough");
    if (writtenVideo) {
      const outcome = await retainedProcessingFailure(writtenVideo, true, payload);
      return res.status(outcome.status).json(outcome.body);
    }
    return res.status(503).json({ error: "We couldn't finish saving your video. Press Resume upload to try again." });
  } finally {
    // This copy was created solely for local inspection. Original parts remain
    // available on failure, and the canonical video is never removed here.
    if (probeVideo) await storageAdmin.bucket(storageBucketName()).file(probeVideo.object_name,
      { generation: probeVideo.generation }).delete({ ifGenerationMatch: probeVideo.generation,
      ignoreNotFound: true }).catch(() => undefined);
    await releaseBrowserUpload(write.reservation).catch((error) => logger.warn(
      { error, captureId: payload.captureId }, "Could not release failed browser write reservation"));
  }
});

/* ------------------------------------------------------------ internal test footage */

/**
 * An internal test job's video (`internal-test-jobs.ts`): Fullshift's own test footage, already in the bucket under
 * `internal-test-footage/<id>/` (its size and header checked by the route first), copied on the server into the capture's canonical path and finished exactly as
 * composed parts are (`parts/complete` above): the live upload authorization, the same canonical-write reservation
 * and absence precondition, the same probe of the stored bytes, the same storage combine into
 * `walkthrough.<ext>`, then `finishStoredCapture` (manifest, privacy screen, completion marker and delivery record).
 * Nothing downstream knows how the bytes arrived. A capture already finished is reported, never written again.
 */
export async function landInternalTestFootage(payload: CaptureIdentity,
  source: { objectName: string; generation: string; extension: "mp4" | "mov" }): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!storageAdmin) return { status: 503, body: { code: "capture_delivery_unavailable" } };
  const authorization = await authorizeCaptureUpload(payload.requestId);
  if (!authorization.allowed) return { status: 409, body: { code: authorization.holdReason, error: authorization.detail } };
  if (!ALLOWED_EXTENSIONS.has(source.extension)) return { status: 415, body: { code: "video_extension_not_accepted" } };
  const bucket = storageAdmin.bucket(storageBucketName());
  const sourceFile = bucket.file(source.objectName, { generation: source.generation });
  const sourceVideo = capturedWriteIdentity(source.objectName, (await sourceFile.getMetadata())[0]);

  const objectPath = selfCaptureObjectPath({ sceneId: payload.sceneId, captureId: payload.captureId, extension: source.extension });
  const rawPrefix = objectPath.slice(0, objectPath.lastIndexOf("/"));
  let write: Awaited<ReturnType<typeof beginBrowserCanonicalWrite>>;
  try {
    write = await beginBrowserCanonicalWrite(payload, objectPath);
  } catch (error) {
    if ((error as Error).message === "browser_capture_finalized")
      return { status: 200, body: { ...(await describeBrowserUpload(payload, authorization.allowed)), code: "capture_already_saved" } };
    const conflict = (error as Error).message === "browser_pending_conflict";
    return { status: conflict ? 409 : 503, body: { code: conflict ? "capture_delivery_held" : "capture_delivery_unavailable" } };
  }
  let writtenVideo: WrittenObject | null = null;
  try {
    const videoMetadata = await probeStoredCaptureVideo(sourceVideo, () =>
      bucket.file(sourceVideo.object_name, { generation: sourceVideo.generation }).createReadStream());
    const intent = await prepareBrowserUpload({ payload, objectPath, videoMetadata,
      sizeBytes: sourceVideo.size_bytes, reservation: write.reservation });
    const composed = await bucket.combine([sourceFile], objectPath, { ifGenerationMatch: write.ifGenerationMatch });
    writtenVideo = capturedWriteIdentity(objectPath, composed[1]);
    return await finishStoredCapture({ payload, objectPath, rawPrefix, sizeBytes: sourceVideo.size_bytes,
      video: writtenVideo, reservation: write.reservation, intent });
  } catch (error) {
    if (error instanceof VideoProbeError)
      return { status: error.code === "video_unreadable" ? 422 : 503, body: { code: error.code } };
    logger.error({ error, captureId: payload.captureId }, "Could not copy internal test footage into the walkthrough");
    if (writtenVideo) return retainedProcessingFailure(writtenVideo, true, payload);
    return { status: 503, body: { code: "capture_delivery_unavailable" } };
  } finally {
    await releaseBrowserUpload(write.reservation).catch((error) => logger.warn(
      { error, captureId: payload.captureId }, "Could not release internal test footage write reservation"));
  }
}

/* ------------------------------------------------------------ link gate (supplements; stored app bundles) */

/** Token → 404, live permission → 409, storage → 503, as every upload route. */
export async function bundleGate(req: Request, res: Response) {
  const payload = verifyCaptureUploadToken(String(req.params.token || ""));
  if (!payload) {
    res.status(404).json({ error: "This job link is not valid or has expired." });
    return null;
  }
  const authorization = await authorizeCaptureUpload(payload.requestId);
  if (payload.supplement) {
    try { await validateCaptureSupplement(payload); }
    catch { res.status(409).json({ code: "capture_lineage_unverified", error: "Reopen your job to update its video." }); return null; }
  }
  if (!authorization.allowed) {
    res.status(409).json({
      error: authorization.detail || "This job can't take a video yet.",
      code: authorization.holdReason || "capture_held",
      blockers: authorization.blockers,
    });
    return null;
  }
  const storage = resolveBundleStorage();
  if (!storage) {
    res.status(503).json({ error: "Uploads are unavailable right now. Try again shortly." });
    return null;
  }
  return { payload, deps: bundleServiceDeps(storage) };
}

router.post("/:token/supplement", async (req, res) => {
  const gate = await bundleGate(req, res);
  if (!gate) return;
  if (gate.payload.scope === "film") return res.status(403).json({ code: "supplement_owner_required", error: "Open the owner's job link to update the video." });
  const parsed = z.object({ mode: z.enum(["replacement", "additional_views"]), requestId: z.string().uuid() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ code: "supplement_request_invalid", error: "Choose how to update your video and try again." });
  try {
    const result = await issueCaptureSupplement(gate.payload, parsed.data);
    res.setHeader("Cache-Control", "no-store");
    return res.json({ ok: true, ...result, url: `/capture-upload/${result.token}`, originalRetained: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : "capture_update_unavailable";
    return res.status(409).json({ code, error: "Your original video is saved. We could not start this update. Refresh the job and try again." });
  }
});
// The app bundle routes (`/:token/bundle`, `/bundle/targets`, `/bundle/complete`)
// served only the BlueprintCapture phone app, retired 2026-11-11. They answer
// 410 capture_app_not_in_use from `retiredCapturerRoutes`. A bundle the app
// stored before then is still read and finished by the status recovery above.

/** Phone-camera image formats a site will actually send. */
const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "heic", "heif", "webp"]);

/**
 * An example photo of one task object.
 *
 * The walkthrough reconstructs the room; this gives the Pipeline the objects
 * the task turns on — a tote, a stack of cartons — so it can build a sim-ready
 * version of each and place it in the scene. This matters most when the work
 * area was filmed clear: the scene is real and the objects are simply not in
 * the shot, so we ask for them here instead.
 *
 * Photographing an item is capture, not attestation, so a film-only link may do
 * it; declaring which items exist is the owner's, and lives on the brief route.
 * The destination is built from the signed token's scene and the item id, never
 * from the request body, so one link cannot aim an image at another site's
 * prefix. And the item has to already be on the list: an image for an item
 * nobody declared has nowhere to belong, and is refused before any bytes are
 * stored rather than left orphaned.
 */
router.post(
  "/:token/items/:itemId/image",
  requireAppCheck("upload_item_image"),
  authorizeBeforeCaptureBody("item_image"),
  upload.single("image"),
  async (req: UploadRequest, res: Response) => {
    let storedBytes = false;
    let requestId: string | undefined;
    try {
      const payload = verifyCaptureUploadToken(String(req.params.token || ""));
      if (!payload) {
        return res.status(404).json({ error: "This job link is not valid or has expired." });
      }

      requestId = payload.requestId;

      // Same capture gate as the walkthrough: holding a link is not the same as
      // being cleared to use it (region, privacy holds).
      const authorization = await authorizeCaptureUpload(payload.requestId);
      if (!authorization.allowed) {
        return res.status(409).json({
          error: authorization.detail || "This job can't take a video yet.",
          code: authorization.holdReason || "capture_held",
          blockers: authorization.blockers,
        });
      }

      const file = req.file;
      if (!file || !file.size) {
        return res.status(400).json({ error: "No image was attached." });
      }

      const extension = extensionOf(file.originalname);
      if (!ALLOWED_IMAGE_EXTENSIONS.has(extension)) {
        return res.status(415).json({
          error: "Attach a photo from your phone — .jpg, .png, .heic, or .webp.",
          accepts: [...ALLOWED_IMAGE_EXTENSIONS],
        });
      }

      if (!storageAdmin) {
        logger.error({ requestId: payload.requestId }, "Item image upload attempted without storage");
        return res.status(503).json({ error: "Uploads are unavailable right now. Try again shortly." });
      }

      const itemId = String(req.params.itemId || "").trim();
      // The item has to exist before we store anything, so a stray image cannot be
      // written to storage with no inventory entry pointing at it.
      const inventory = await getItemInventory(payload.requestId);
      const declared = inventory?.items.some((entry) => entry.itemId === itemId);
      if (!declared) {
        return res.status(404).json({
          error: "That item is not on this task's item list. Add it first, then attach its photos.",
          code: "unknown_item",
        });
      }

      const imageId = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const objectPath = taskItemImagePath({
        sceneId: payload.sceneId,
        itemId,
        imageId,
        extension,
      });

      let imageSource: import("../utils/taskItemInventory").TaskItemImage["source"];
      try {
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(file.path)) hash.update(chunk);
        const written = await saveStreamedFile(file, objectPath, {
          captureIdentity: true, ifGenerationMatch: 0,
          contentType: file.mimetype || "image/jpeg",
          metadata: {
            request_id: payload.requestId,
            scene_id: payload.sceneId,
            item_id: itemId,
            kind: "task_item_example",
          },
        });
        storedBytes = true;
        imageSource = { generation: written.generation, size_bytes: written.size_bytes,
          crc32c: written.crc32c, sha256: `sha256:${hash.digest("hex")}` };
      } catch (error) {
        logger.error({ error, requestId: payload.requestId, itemId }, "Failed to store an item image");
        return res.status(502).json({ error: "We could not save that photo. Try again shortly." });
      } finally {
        await discardUploadedFile(file);
      }

      const record = await recordItemImage(payload.requestId, itemId, {
        imageId,
        storagePath: objectPath,
        uploadedAtIso: new Date().toISOString(),
        source: imageSource,
      });
      if (!record) {
        // Removed between the check and the write. The stored bytes remain a
        // cleanup obligation; the item is gone and no photo was attached.
        return res.status(404).json({ error: "That item is no longer on the list.", code: "unknown_item",
          uploaded_bytes_retained_for_cleanup: true, deletion_confirmed: false });
      }

      return res.status(201).json({ ok: true, scope: payload.scope, ...presentInventory(record) });
    } catch (error) {
      const revoked = error instanceof Error && error.message === "source_revoked";
      logger.error({ error, requestId, itemId: req.params.itemId }, "Item image could not be attached");
      return res.status(revoked ? 409 : 503).json({
        code: revoked ? "source_revoked" : "item_image_inventory_unavailable",
        error: revoked ? "Recording consent was withdrawn. The photo was not attached." : "The photo could not be attached right now.",
        uploaded_bytes_retained_for_cleanup: storedBytes, deletion_confirmed: false,
      });
    } finally {
      await discardUploadedFile(req.file);
    }
  },
);

export default router;
