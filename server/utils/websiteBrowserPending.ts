import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { websiteSessionSource } from "./websiteCaptureSource";
import { isWebsiteCaptureId } from "./websiteCaptureIdentity";
/** The exact browser write awaiting (or having passed) privacy admission. */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { createHash, randomUUID } from "node:crypto";
import { SITE_CAPTURE_SESSIONS_COLLECTION } from "./siteCaptureUploadIdentity";
import { crossRuntimeDigest } from "./crossRuntimeCanonical";
import type { ProbedVideoMetadata } from "./selfCaptureMediaMetadata";
import type { WrittenManifest, WrittenObject } from "./websiteCaptureDelivery";
import type { CapturePrivacyProducerSource } from "./capturePrivacyRecord";
import { websitePreparationUploadWatchFields } from "./websitePreparationWatch";
import { SCENE_SCREEN_GATE_ENDED_FIELD, sceneScreenGateEndedMarker } from "./sceneScreenGate";
import { earlierDue, JOB_WINDOW_SWEEP_DUE_FIELD, UNPUBLISHED_VIDEO_DUE_FIELD, UNPUBLISHED_VIDEO_SINCE_FIELD } from "./dueSweep";

export interface BrowserPending {
  schema_version: "website_browser_pending.v1";
  request_id: string;
  scene_id: string;
  capture_id: string;
  state: "held" | "published";
  completed_at_iso: string;
  video: WrittenObject;
  manifest: WrittenManifest;
}

export interface BrowserWriteReservation {
  schema_version: "website_browser_write_reservation.v1";
  request_id: string;
  scene_id: string;
  capture_id: string;
  id: string;
  expires_at_ms: number;
}

/** Original server-built manifest retained before its Storage write is attempted. */
export interface BrowserStoredUpload {
  schema_version: "website_browser_stored_upload.v1";
  request_id: string;
  scene_id: string;
  capture_id: string;
  completed_at_iso: string;
  video: WrittenObject;
  manifest_json: string;
  manifest_sha256: string;
  probe_failure?: "video_unreadable";
}

function validStoredUpload(value: unknown): value is BrowserStoredUpload {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<BrowserStoredUpload>;
  if (p.schema_version !== "website_browser_stored_upload.v1"
      || typeof p.request_id !== "string" || p.scene_id !== `site-${p.request_id}`
      || !isWebsiteCaptureId(p.request_id, String(p.scene_id), String(p.capture_id))
      || typeof p.completed_at_iso !== "string" || !Number.isFinite(Date.parse(p.completed_at_iso))
      || typeof p.manifest_json !== "string" || Buffer.byteLength(p.manifest_json) > 65_536
      || p.manifest_sha256 !== `sha256:${createHash("sha256").update(p.manifest_json).digest("hex")}`
      || !p.video || typeof p.video.object_name !== "string"
      || p.video.object_name !== `scenes/${p.scene_id}/captures/${p.capture_id}/raw/walkthrough.${p.video.object_name.endsWith(".mov") ? "mov" : "mp4"}`
      || typeof p.video.generation !== "string" || !/^[1-9][0-9]{0,19}$/.test(p.video.generation)
      || !Number.isSafeInteger(p.video.size_bytes) || p.video.size_bytes < 1
      || typeof p.video.crc32c !== "string" || !/^[A-Za-z0-9+/]{6}==$/.test(p.video.crc32c)) return false;
  try {
    const manifest = JSON.parse(p.manifest_json);
    return manifest.request_id === p.request_id && manifest.scene_id === p.scene_id
      && manifest.capture_id === p.capture_id && manifest.video_uri === p.video.object_name;
  } catch { return false; }
}

/** Everything the journal needs except the identity of the write, saved before the video is written. */
export interface BrowserUploadIntent {
  schema_version: "website_browser_upload_intent.v1";
  request_id: string;
  scene_id: string;
  capture_id: string;
  completed_at_iso: string;
  object_name: string;
  size_bytes: number;
  manifest_json: string;
  manifest_sha256: string;
}

/** The journal entry an intent becomes once the write it described has an identity. */
export function storedUploadFromIntent(intent: BrowserUploadIntent, video: WrittenObject): BrowserStoredUpload {
  const { schema_version: _version, object_name, size_bytes, ...source } = intent;
  if (video.object_name !== object_name || video.size_bytes !== size_bytes) throw new Error("browser_pending_changed");
  return { ...source, schema_version: "website_browser_stored_upload.v1", video };
}

function validIntent(value: unknown): value is BrowserUploadIntent {
  if (!value || typeof value !== "object") return false;
  const p = value as BrowserUploadIntent;
  return p.schema_version === "website_browser_upload_intent.v1" && validStoredUpload({
    ...p, schema_version: "website_browser_stored_upload.v1",
    video: { object_name: p.object_name, size_bytes: p.size_bytes, generation: "1", crc32c: "AAAAAA==" },
  });
}

interface LegacyFinishClaim {
  schema_version: "website_browser_legacy_finish_claim.v1";
  request_id: string;
  scene_id: string;
  capture_id: string;
}

function validLegacyClaim(value: unknown): value is LegacyFinishClaim {
  if (!value || typeof value !== "object") return false;
  const claim = value as Partial<LegacyFinishClaim>;
  return claim.schema_version === "website_browser_legacy_finish_claim.v1"
    && typeof claim.request_id === "string" && claim.scene_id === `site-${claim.request_id}`
    && claim.capture_id === `walkthrough-${claim.request_id}`;
}

// A live writer renews its claim, so one left by a stopped server frees itself within minutes.
const LEASE_MS = 5 * 60 * 1000;
const RENEW_EVERY_MS = 60 * 1000;
// Renewal stops here: no storage write takes this long.
const LONGEST_WRITE_MS = 60 * 60 * 1000;
// How long past a lapsed claim a writer that never released may still be writing. It stopped renewing, so it is dead
// or badly stalled; storage writes take minutes, so this is generous.
const UNRELEASED_WRITER_MS = 60 * 60 * 1000;

/** Refused because a claim is held; `freeAtMs` is when it lapses if nothing renews it. */
export class BrowserUploadBusyError extends Error {
  constructor(readonly freeAtMs: number) { super("browser_pending_conflict"); }
}

const renewals = new Map<string, ReturnType<typeof setInterval>>();
function stopRenewing(reservationId: string) {
  clearInterval(renewals.get(reservationId));
  renewals.delete(reservationId);
}
function keepReserved(reservation: BrowserWriteReservation) {
  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (Date.now() - startedAt >= LONGEST_WRITE_MS) return stopRenewing(reservation.id);
    // A missed renewal is retried on the next tick; the claim has several ticks of slack.
    void renewBrowserUpload(reservation).then(held => { if (!held) stopRenewing(reservation.id); })
      .catch(() => undefined);
  }, RENEW_EVERY_MS);
  timer.unref?.();
  renewals.set(reservation.id, timer);
}

async function renewBrowserUpload(reservation: BrowserWriteReservation): Promise<boolean> {
  if (!db) return true;
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(reservation.capture_id);
  return db.runTransaction(async transaction => {
    const active = (await transaction.get(ref)).data()?.browser_upload_reservation;
    if (!validReservation(active) || active.id !== reservation.id) return false;
    transaction.set(ref, { browser_upload_reservation: { ...active, expires_at_ms: Date.now() + LEASE_MS } },
      { merge: true });
    return true;
  });
}

function validReservation(value: unknown): value is BrowserWriteReservation {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<BrowserWriteReservation>;
  return p.schema_version === "website_browser_write_reservation.v1"
    && typeof p.request_id === "string" && typeof p.scene_id === "string"
    && typeof p.capture_id === "string" && typeof p.id === "string"
    && Number.isSafeInteger(p.expires_at_ms) && (p.expires_at_ms ?? 0) > 0;
}

function sameDelivery(a: BrowserPending, b: BrowserPending): boolean {
  const withoutState = ({ state: _state, ...identity }: BrowserPending) => identity;
  return crossRuntimeDigest(withoutState(a)) === crossRuntimeDigest(withoutState(b));
}

/** Privacy clearance is scoped to the completed write, not the capture ID. */
export function browserPendingDecisionKey(pending: BrowserPending): string {
  if (!validPending(pending)) throw new Error("browser_pending_invalid");
  const { state: _state, ...identity } = pending;
  return crossRuntimeDigest(identity);
}

export function selectBrowserPending(
  existing: BrowserPending | null, incoming: BrowserPending,
): { action: "record" | "replay"; selected: BrowserPending } | { action: "conflict" } {
  if (!existing) return { action: "record", selected: incoming };
  if (sameDelivery(existing, incoming)) return { action: "replay", selected: existing };
  return { action: "conflict" };
}

function validPending(value: unknown): value is BrowserPending {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<BrowserPending>;
  return p.schema_version === "website_browser_pending.v1"
    && (p.state === "held" || p.state === "published")
    && typeof p.request_id === "string" && typeof p.scene_id === "string"
    && typeof p.capture_id === "string" && typeof p.completed_at_iso === "string"
    && typeof p.video?.generation === "string" && typeof p.manifest?.generation === "string";
}

/** Claim the capture before either canonical video or manifest can be written. */
export async function reserveBrowserUpload(input: { request_id: string; scene_id: string; capture_id: string;
  canonical_video_name?: string },
  nowMs = Date.now()): Promise<BrowserWriteReservation> {
  if (!db || !Number.isSafeInteger(nowMs) || nowMs < 1
      || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(input.request_id)
      || input.scene_id !== `site-${input.request_id}`
      || !isWebsiteCaptureId(input.request_id, input.scene_id, input.capture_id)
      || (input.canonical_video_name !== undefined && !["mov", "mp4"].some(extension =>
        input.canonical_video_name === `scenes/${input.scene_id}/captures/${input.capture_id}/raw/walkthrough.${extension}`)))
    throw new Error("browser_pending_unavailable");
  const reservation: BrowserWriteReservation = { schema_version: "website_browser_write_reservation.v1",
    ...input, id: randomUUID(), expires_at_ms: nowMs + LEASE_MS };
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(input.capture_id);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.site_capture_bundle_claim) throw new Error("browser_pending_bundle_conflict");
    // A legacy held status poll owns this prefix until it has published its
    // plain marker. A modern upload must not replace its unversioned source.
    if (snapshot.data()?.browser_legacy_finish_claim) throw new Error("browser_pending_conflict");
    const value = snapshot.data()?.browser_pending_delivery;
    if (value != null && !validPending(value)) throw new Error("browser_pending_invalid");
    // Pipeline binds this capture ID to its first admitted delivery. A later
    // recording needs a new job, even if its earlier processing has finished.
    if (value?.state === "published" || snapshot.data()?.immutable_upload_identity)
      throw new Error("browser_capture_finalized");
    if (value?.state === "held") throw new Error("browser_pending_conflict");
    // A completed video with an interrupted manifest write must be retried,
    // rather than overwritten by a second upload of the same footage.
    if (snapshot.data()?.browser_stored_upload != null) throw new Error("browser_pending_conflict");
    const active = snapshot.data()?.browser_upload_reservation;
    if (active != null && !validReservation(active)) throw new Error("browser_pending_invalid");
    if (active && active.expires_at_ms > nowMs) throw new BrowserUploadBusyError(active.expires_at_ms);
    // Every retry shares one create-only destination. Otherwise an expired
    // .mov writer and its .mp4 successor could each create a different video.
    // A writer that released stored nothing (the caller reads both names), so
    // only one that never released can still be writing under the other name.
    const unreleasedUntil = Math.max(Number(snapshot.data()?.browser_unreleased_writer_until_ms) || 0,
      active ? active.expires_at_ms + UNRELEASED_WRITER_MS : 0);
    const canonicalName = snapshot.data()?.browser_canonical_video_name;
    if (canonicalName != null && canonicalName !== input.canonical_video_name && unreleasedUntil > nowMs)
      throw new BrowserUploadBusyError(unreleasedUntil);
    transaction.set(ref, { browser_upload_reservation: reservation,
      browser_modern_attempt: true,
      // The first look is when a video stored by this attempt could be an hour unsent.
      [UNPUBLISHED_VIDEO_DUE_FIELD]: nowMs + 60 * 60 * 1000,
      [UNPUBLISHED_VIDEO_SINCE_FIELD]: nowMs,
      // Kept apart from the reservation: this writer's release says nothing about an earlier one.
      browser_unreleased_writer_until_ms: unreleasedUntil > nowMs ? unreleasedUntil : null,
      ...(input.canonical_video_name ? { browser_canonical_video_name: input.canonical_video_name } : {}) }, { merge: true });
    return reservation;
  });
  keepReserved(reservation);
  return reservation;
}

/** Claim a pre-receipt held capture before screening can clear its old source. */
export async function prepareLegacyBrowserFinish(input: { request_id: string; scene_id: string; capture_id: string }):
  Promise<"legacy" | "modern" | "blocked"> {
  if (!db || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(input.request_id)
      || input.scene_id !== `site-${input.request_id}`
      || !isWebsiteCaptureId(input.request_id, input.scene_id, input.capture_id)) throw new Error("browser_pending_unavailable");
  const sessionRef = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(input.capture_id);
  const requestRef = db.collection("inboundRequests").doc(input.request_id);
  return db.runTransaction(async (transaction) => {
    const session = await transaction.get(sessionRef);
    const request = await transaction.get(requestRef);
    const data = session.data();
    // Typed browser and app deliveries use their own pinned completion paths.
    if (data?.browser_pending_delivery || data?.site_capture_bundle_claim) return "modern";
    if (data?.browser_modern_attempt != null || data?.browser_upload_reservation != null) return "blocked";
    const existing = data?.browser_legacy_finish_claim;
    if (existing != null) {
      if (!validLegacyClaim(existing) || existing.request_id !== input.request_id
          || existing.scene_id !== input.scene_id || existing.capture_id !== input.capture_id)
        return "blocked";
      return "legacy";
    }
    const privacy = request.data()?.capture_privacy_screen;
    if (!privacy || (privacy.eligibility !== "pending" && privacy.eligibility !== "rejected")
        || privacy.capture_id !== input.capture_id) return "modern";
    const claim: LegacyFinishClaim = { schema_version: "website_browser_legacy_finish_claim.v1", ...input };
    transaction.set(sessionRef, { browser_legacy_finish_claim: claim }, { merge: true });
    return "legacy";
  });
}

/** A crash after clearance may replay only this capture's recorded decision. */
export async function storedCapturePrivacyCleared(requestId: string, captureId: string,
  producerSource: CapturePrivacyProducerSource | null): Promise<boolean> {
  if (!db) throw new Error("browser_pending_unavailable");
  const snapshot = await db.collection("inboundRequests").doc(requestId).get();
  const privacy = producerSource === null
    ? snapshot.data()?.capture_privacy_screen
    : snapshot.data()?.capture_privacy_source_bound_decision;
  return privacy?.capture_id === captureId && privacy.proceeded === true
    && (privacy.eligibility === "approved" || privacy.eligibility === "unscreened")
    && (producerSource === null ? privacy.producer_source == null
      : privacy.producer_source?.kind === producerSource.kind
        && privacy.producer_source?.key === producerSource.key);
}

/** Only the original reservation may turn its actual write responses into a held delivery. */
export async function recordBrowserPending(incoming: BrowserPending,
  reservation: BrowserWriteReservation): Promise<BrowserPending> {
  if (!db || !validPending(incoming) || incoming.state !== "held" || !validReservation(reservation)
      || reservation.capture_id !== incoming.capture_id || reservation.request_id !== incoming.request_id
      || reservation.scene_id !== incoming.scene_id) throw new Error("browser_pending_unavailable");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(incoming.capture_id);
  const selected = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.site_capture_bundle_claim) throw new Error("browser_pending_bundle_conflict");
    const active = snapshot.data()?.browser_upload_reservation;
    if (!validReservation(active) || active.id !== reservation.id)
      throw new Error("browser_pending_changed");
    const value = snapshot.data()?.browser_pending_delivery;
    if (value != null && !validPending(value)) throw new Error("browser_pending_invalid");
    const outcome = selectBrowserPending(value ?? null, incoming);
    if (outcome.action === "conflict") throw new Error("browser_pending_conflict");
    transaction.set(ref, { browser_pending_delivery: outcome.selected, browser_upload_reservation: null,
      browser_stored_upload: null }, { merge: true });
    return outcome.selected;
  });
  stopRenewing(reservation.id);
  return selected;
}

/** Saved under the live claim before the canonical write, so no stored video is left with nothing to finish it from. */
export async function recordBrowserUploadIntent(intent: BrowserUploadIntent,
  reservation: BrowserWriteReservation): Promise<void> {
  if (!db || !validIntent(intent) || !validReservation(reservation)
      || intent.request_id !== reservation.request_id || intent.scene_id !== reservation.scene_id
      || intent.capture_id !== reservation.capture_id) throw new Error("browser_pending_invalid");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(intent.capture_id);
  await db.runTransaction(async transaction => {
    const data = (await transaction.get(ref)).data();
    if (data?.site_capture_bundle_claim || !validReservation(data?.browser_upload_reservation)
        || data.browser_upload_reservation.id !== reservation.id
        || data?.browser_pending_delivery || data?.browser_stored_upload)
      throw new Error("browser_pending_changed");
    transaction.set(ref, { browser_upload_intent: intent }, { merge: true });
  });
}

export async function loadBrowserUploadIntent(captureId: string): Promise<BrowserUploadIntent | null> {
  if (!db) throw new Error("browser_pending_unavailable");
  const value = (await db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(captureId).get())
    .data()?.browser_upload_intent;
  if (value == null) return null;
  if (!validIntent(value) || value.capture_id !== captureId) throw new Error("browser_pending_invalid");
  return value;
}

/** An intent holds the task text and consent snapshot: it goes when the video does. */
export async function clearBrowserUploadIntent(captureId: string): Promise<void> {
  if (!db) throw new Error("browser_pending_unavailable");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(captureId);
  await db.runTransaction(async transaction => {
    if ((await transaction.get(ref)).data()?.browser_upload_intent)
      transaction.set(ref, { browser_upload_intent: null }, { merge: true });
  });
}

/** Journal a video whose write was never journalled, by the exact generation the caller found. */
export async function adoptBrowserUploadIntent(intent: BrowserUploadIntent, video: WrittenObject,
  nowMs = Date.now()): Promise<BrowserStoredUpload> {
  if (!db || !validIntent(intent)) throw new Error("browser_pending_invalid");
  const stored = storedUploadFromIntent(intent, video);
  if (!validStoredUpload(stored)) throw new Error("browser_pending_invalid");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(intent.capture_id);
  return db.runTransaction(async transaction => {
    const data = (await transaction.get(ref)).data();
    const active = data?.browser_upload_reservation;
    if (active != null && (!validReservation(active) || active.expires_at_ms > nowMs))
      throw new Error("browser_pending_conflict");
    if (data?.site_capture_bundle_claim || data?.browser_legacy_finish_claim || data?.browser_pending_delivery
        || data?.browser_stored_upload || crossRuntimeDigest(data?.browser_upload_intent ?? null) !== crossRuntimeDigest(intent))
      throw new Error("browser_pending_changed");
    transaction.set(ref, { browser_stored_upload: stored, browser_upload_intent: null }, { merge: true });
    return stored;
  });
}

/** Journal only an actual write response held by this upload's current claim. */
export async function recordBrowserStoredUpload(incoming: BrowserStoredUpload,
  reservation: BrowserWriteReservation): Promise<void> {
  if (!db || !validStoredUpload(incoming) || !validReservation(reservation)
      || incoming.request_id !== reservation.request_id || incoming.scene_id !== reservation.scene_id
      || incoming.capture_id !== reservation.capture_id) throw new Error("browser_pending_invalid");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(incoming.capture_id);
  await db.runTransaction(async transaction => {
    const data = (await transaction.get(ref)).data();
    if (data?.site_capture_bundle_claim || !validReservation(data?.browser_upload_reservation)
        || data.browser_upload_reservation.id !== reservation.id)
      throw new Error("browser_pending_changed");
    const prior = data?.browser_stored_upload;
    if (prior != null && (!validStoredUpload(prior) || crossRuntimeDigest(prior) !== crossRuntimeDigest(incoming)))
      throw new Error("browser_pending_changed");
    // The journal supersedes the intent.
    transaction.set(ref, { browser_stored_upload: incoming, browser_upload_intent: null }, { merge: true });
  });
}

export async function loadBrowserStoredUpload(captureId: string): Promise<BrowserStoredUpload | null> {
  if (!db) throw new Error("browser_pending_unavailable");
  const value = (await db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(captureId).get())
    .data()?.browser_stored_upload;
  if (value == null) return null;
  if (!validStoredUpload(value) || value.capture_id !== captureId) throw new Error("browser_pending_invalid");
  return value;
}

/** Enrich only the retained private draft. Original source, task and permission
 * snapshots stay fixed; publication still uses the normal privacy path. */
export async function completeBrowserStoredUploadProbe(selected: BrowserStoredUpload,
  metadata: ProbedVideoMetadata, reservation: BrowserWriteReservation): Promise<BrowserStoredUpload> {
  const { media_probe_pending: pending, ...original } = JSON.parse(selected.manifest_json);
  if (pending !== true) throw new Error("browser_pending_changed");
  const manifestJson = JSON.stringify({ ...original, fps_source: metadata.fps,
    width: metadata.widthPx, height: metadata.heightPx, duration_seconds: metadata.durationSeconds,
    capture_start_epoch_ms: metadata.recordedAtEpochMs,
    ...(metadata.probe ? { video_metadata_provenance: metadata.probe,
      capture_start_epoch_ms_basis: metadata.captureStartBasis, recording_time_known: false } : {}) }, null, 2);
  const completed = { ...selected, manifest_json: manifestJson,
    manifest_sha256: `sha256:${createHash("sha256").update(manifestJson).digest("hex")}` };
  await replaceBrowserProbeReceipt(selected, completed, reservation);
  return completed;
}

export async function recordBrowserVideoProbeFailure(selected: BrowserStoredUpload, reservation: BrowserWriteReservation) {
  await replaceBrowserProbeReceipt(selected, { ...selected, probe_failure: "video_unreadable" }, reservation);
}

async function replaceBrowserProbeReceipt(selected: BrowserStoredUpload, completed: BrowserStoredUpload,
  reservation: BrowserWriteReservation) {
  if (!db || !validStoredUpload(selected) || !validStoredUpload(completed) || !validReservation(reservation)
      || selected.request_id !== reservation.request_id || selected.capture_id !== reservation.capture_id
      || selected.scene_id !== reservation.scene_id) throw new Error("browser_pending_invalid");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(selected.capture_id);
  await db.runTransaction(async transaction => {
    const current = (await transaction.get(ref)).data();
    if (current?.site_capture_bundle_claim || current?.browser_pending_delivery
        || crossRuntimeDigest(current?.browser_stored_upload) !== crossRuntimeDigest(selected)
        || current?.browser_upload_reservation?.id !== reservation.id)
      throw new Error("browser_pending_changed");
    transaction.set(ref, { browser_stored_upload: completed }, { merge: true });
  });
}

/** Retry keeps the original receipt and never grants a canonical video write. */
export async function reserveBrowserStoredUploadRetry(selected: BrowserStoredUpload,
  nowMs = Date.now()): Promise<BrowserWriteReservation> {
  if (!db || !validStoredUpload(selected)) throw new Error("browser_pending_invalid");
  const reservation: BrowserWriteReservation = { schema_version: "website_browser_write_reservation.v1",
    request_id: selected.request_id, scene_id: selected.scene_id, capture_id: selected.capture_id,
    id: randomUUID(), expires_at_ms: nowMs + LEASE_MS };
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(selected.capture_id);
  await db.runTransaction(async transaction => {
    const data = (await transaction.get(ref)).data();
    if (data?.site_capture_bundle_claim || data?.browser_pending_delivery?.state === "held"
        || !validStoredUpload(data?.browser_stored_upload)
        || crossRuntimeDigest(data.browser_stored_upload) !== crossRuntimeDigest(selected))
      throw new Error("browser_pending_changed");
    const active = data?.browser_upload_reservation;
    if (active != null && !validReservation(active)) throw new Error("browser_pending_conflict");
    if (active && active.expires_at_ms > nowMs) throw new BrowserUploadBusyError(active.expires_at_ms);
    transaction.set(ref, { browser_upload_reservation: reservation }, { merge: true });
    return reservation;
  });
  keepReserved(reservation);
  return reservation;
}

/** A failed write frees only its own claim; a newer claim is never erased. */
export async function releaseBrowserUpload(reservation: BrowserWriteReservation): Promise<void> {
  // First: a writer that is done must not go on renewing a claim whose release failed.
  stopRenewing(reservation.id);
  if (!db || !validReservation(reservation)) throw new Error("browser_pending_unavailable");
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(reservation.capture_id);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const active = snapshot.data()?.browser_upload_reservation;
    if (active == null) return;
    if (!validReservation(active)) throw new Error("browser_pending_invalid");
    if (active.id === reservation.id)
      transaction.set(ref, { browser_upload_reservation: null }, { merge: true });
  });
}

export async function loadBrowserPending(captureId: string): Promise<BrowserPending | null> {
  if (!db) throw new Error("browser_pending_unavailable");
  const snapshot = await db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(captureId).get();
  const value = snapshot.data()?.browser_pending_delivery;
  if (value == null) return null;
  if (!validPending(value) || value.capture_id !== captureId) throw new Error("browser_pending_invalid");
  return value;
}

/** Stamp the screen-gate cutover marker (owner decision 2026-11-11) before the
 * completion marker reaches storage, which is what the Pipeline acts on, so a
 * grant request can never arrive first. Only for the original walkthrough the
 * same publication would accept: rights stand, it is not yet published, and no
 * newer capture of the job is active. A fresh re-upload of an old job's original
 * video gets it too, which is meant: the site sent a new video after the change.
 * Idempotent, and kept if publication later fails: that video is still new. */
export async function stampSceneScreenGateBeforeDelivery(selected: BrowserPending): Promise<boolean> {
  if (!db) throw new Error("browser_pending_unavailable");
  if (selected.capture_id !== `walkthrough-${selected.request_id}`) return false;
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(selected.capture_id);
  return db.runTransaction(async (transaction) => {
    const value = (await transaction.get(ref)).data()?.browser_pending_delivery;
    if (!validPending(value) || !sameDelivery(value, selected) || value.state === "published") return false;
    const requestRef = db!.collection("inboundRequests").doc(value.request_id);
    const request = (await transaction.get(requestRef)).data();
    if (!request || request[SCENE_SCREEN_GATE_ENDED_FIELD] || !projectWebsiteCaptureRights(request).derived_scene_generation_allowed
      || request.active_capture_id && request.active_capture_id !== value.capture_id) return false;
    transaction.set(requestRef, { [SCENE_SCREEN_GATE_ENDED_FIELD]: sceneScreenGateEndedMarker(value.request_id, new Date().toISOString()) },
      { merge: true });
    return true;
  });
}

export async function publishBrowserPending(selected: BrowserPending): Promise<void> {
  if (!db) throw new Error("browser_pending_unavailable");
  const [{ simulationRequestForNewCapture }, { siteWalkthroughIdentity }] = await Promise.all([
    import("./simulationRequest"), import("./siteWalkthrough")]);
  const ref = db.collection(SITE_CAPTURE_SESSIONS_COLLECTION).doc(selected.capture_id);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const value = snapshot.data()?.browser_pending_delivery;
    if (!validPending(value) || !sameDelivery(value, selected)) throw new Error("browser_pending_changed");
    if (value.state !== "published") {
      // New source publication and its advisory intent share one commit. An
      // older already-published row is intentionally never backfilled.
      const requestRef = db!.collection("inboundRequests").doc(value.request_id);
      const request = (await transaction.get(requestRef)).data();
      if (!projectWebsiteCaptureRights(request).derived_scene_generation_allowed) throw new Error("capture_processing_not_authorized");
      if (value.capture_id === `walkthrough-${value.request_id}` && request?.active_capture_id
        && request.active_capture_id !== value.capture_id) throw new Error("capture_update_superseded");
      if (value.capture_id !== `walkthrough-${value.request_id}`) {
        const link = (await transaction.get(db!.collection("captureSupplements").doc(value.capture_id))).data();
        if (link?.requestId !== value.request_id || link.sceneId !== value.scene_id || link.captureId !== value.capture_id)
          throw new Error("capture_lineage_unverified");
        const parent = (await transaction.get(db!.collection("captureUploadSessions").doc(link.supplement?.parent_capture_id))).data();
        const source = websiteSessionSource(parent, value.request_id, value.scene_id, link.supplement.parent_capture_id);
        if (source.identity.raw_bundle_digest !== link.supplement.parent_bundle_digest
          || source.identity.raw_manifest_uri !== link.supplement.parent_manifest_uri)
          throw new Error("capture_lineage_unverified");
        if (request?.active_capture_id && ![link.supplement.parent_capture_id, value.capture_id].includes(request.active_capture_id))
          throw new Error("capture_update_superseded");
      }
      // A job's original video arriving now is past the screen's gate (owner
      // decision 2026-11-11). Stamped once, in this commit; a job published
      // before the change never gets it and stays held for the owner. A fresh
      // re-upload of an old job's original video gets it too, which is meant:
      // the site sent a new video after the change.
      const screenGateEnded = value.capture_id === `walkthrough-${value.request_id}` && !request?.[SCENE_SCREEN_GATE_ENDED_FIELD]
        ? { [SCENE_SCREEN_GATE_ENDED_FIELD]: sceneScreenGateEndedMarker(value.request_id, new Date().toISOString()) } : {};
      // The window sweep looks at once, and often for a while: a video too large to process is found by its look.
      const sweepDue = request?.request?.buyerType === "site_operator" ? { recording_published_at_iso: new Date().toISOString(),
        [JOB_WINDOW_SWEEP_DUE_FIELD]: earlierDue(request[JOB_WINDOW_SWEEP_DUE_FIELD], Date.now(), Date.now()) } : {};
      // A simulation a company asked for follows the new video (`simulationRequest.ts`).
      const previous = siteWalkthroughIdentity(value.request_id, request).captureId;
      const again = previous === value.capture_id ? {}
        : simulationRequestForNewCapture(request, value.request_id, value.capture_id, Date.now(), previous);
      transaction.set(requestRef, { active_capture_id: value.capture_id, ...screenGateEnded, ...sweepDue }, { merge: true });
      // Not merged: the push's earlier answer must not survive inside it.
      if (Object.keys(again).length) transaction.update(requestRef, again);
      // The preparation watch starts with the upload (beta L3/L6), so an upload
      // the Pipeline never reports on still reaches an operator.
      transaction.set(ref, { browser_pending_delivery: { ...value, state: "published" }, [UNPUBLISHED_VIDEO_DUE_FIELD]: null,
        ...websitePreparationUploadWatchFields(value.request_id, value.scene_id, value.capture_id) }, { merge: true });
      return true;
    }
    return false;
  });
  // Publication starts no site assessment: it ended for new jobs (owner
  // decision 2026-11-11). The video reading starts from the Pipeline.
}
