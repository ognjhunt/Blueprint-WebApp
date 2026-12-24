/**
 * "Download the simulation" for an approved deployment company (package E, E9 A), against the Pipeline's contract
 * `scratchpad/e2e/COMPANY_SIMULATION_CONTRACT.md` (`website_company_simulation.v1`).
 *
 * One zip per job: `scene.usda` (the file to open), the room, its collision mesh, the object, `success_rule.json` and a
 * README. The Pipeline names it to the website on the signed control channel; only its identity is stored, at
 * `captureUploadSessions/{captureId}.company_simulation`. The bytes stay with the Pipeline and reach a company through
 * `GET /api/company-media/jobs/:jobId/simulation.zip`, behind a 15-minute signed URL bound to the job, the capture and
 * the viewer. Every request (every range) re-reads `teamJobAccess`, the viewer's approval as a deployment company and
 * the stored reference, then proxies straight through: no copy on the website's disk, so a withdrawal or a hold stops
 * serving at once. Before a reference exists the page says "The simulation is not finished yet." and offers neither the
 * button nor the two tested answers.
 */
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { Readable } from "node:stream";
import { z } from "zod";

import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { crossRuntimeArtifactDigest } from "./crossRuntimeCanonical";
import { createSignedDownloadTicket, verifySignedDownloadTicket } from "./taskEvaluationResultDownloadTicket";
import { WEBSITE_ATLAS_CAPTURE_ID, WEBSITE_ATLAS_REQUEST_ID } from "./websiteAtlasPreview";
import { assertWebsiteCaptureBindingInTransaction, resolveWebsiteCaptureBinding } from "./websiteCaptureBinding";
import { signedWebsitePipelineRequest } from "./websitePipelineSignedRequest";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { RECORDING_VERSIONS_THAT_SHARE } from "./teamJobAccess";
import { forwardableRange, rangeCoversWholeFile, verifiedWholeFile } from "./websiteCompanyClip";
import { isInternalTestJob, isInternalTestRecordingGrant } from "./internalTestJob";
import { owedSimulationReadyNotice, SIMULATION_READY_NOTICE_FIELD, simulationWasOpenToCompanies } from "./simulationReadyNoticeMarker";

/**
 * Version 2 (owner, 2026-12-16; `docs/architecture/proxima-only-pipeline.md` in the Pipeline): the Pipeline builds the
 * simulation with SpAItial Proxima-1 and the package is `README.txt`, `success_rule.json`, `objects.json`, `mujoco/`,
 * `isaac_sim/`, `urdf/` and `glb/` (`website_company_simulation.v2`, format
 * `zip_spaitial_mujoco_isaac_urdf_glb_success_rule`). Its record also names the 3D view's file, `viewer` (the job's
 * `scene.glb`, read from the Pipeline's signed `scene.glb` route the way `simulation.zip` is and checked against its own
 * digest), or null when there is none, and `flags`: what a company should know that the files do not say. Records
 * already stored as version 1 are still read, and still served, as before.
 */
export const COMPANY_SIMULATION_FIELD = "company_simulation";
/** The contract's `MAX_PACKAGE_BYTES`. */
export const MAX_COMPANY_SIMULATION_BYTES = 536_870_912;
/** Version 2's `viewer.size_bytes` limit: 256 MiB. */
export const MAX_COMPANY_SIMULATION_VIEWER_BYTES = 268_435_456;
/** The flags a version 2 record may carry. */
export const COMPANY_SIMULATION_FLAGS = ["intrinsics_estimated", "job_object_not_identified", "isaac_sim_dropped_for_size",
  "urdf_dropped_for_size", "viewer_too_large"] as const;
export type CompanySimulationFlag = (typeof COMPANY_SIMULATION_FLAGS)[number];
/**
 * The name the company's browser saves it under: neutral, names nothing of the site, and carries the package's version,
 * the first 8 hex of its digest (owner, 2026-11-25), so an old and a new package of a job never share a name in a
 * Downloads folder: `simulation-1a2b3c4d.zip`. The job console saves it with the job's id before the version, for staff
 * who download many jobs' packages (`simulation-<job id>-1a2b3c4d.zip`); both routes send the first name.
 */
export function companySimulationFileName(reference: Pick<WebsiteCompanySimulation, "digest">, jobId?: string): string {
  const version = reference.digest.slice("sha256:".length, "sha256:".length + 8);
  const job = jobId ? `${jobId.replace(/[^A-Za-z0-9._-]/g, "-")}-` : "";
  return `simulation-${job}${version}.zip`;
}

const TICKET_DOMAIN = "website_company_simulation_download";
const VIEWER_TICKET_DOMAIN = "website_company_simulation_viewer";

const sha = z.string().regex(/^sha256:[a-f0-9]{64}$/);
/** A zip member name: relative, neutral, no traversal. */
const memberName = z.string().min(1).max(200).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/);

const websiteCompanySimulationV1 = z.object({
  schema_version: z.literal("website_company_simulation.v1"),
  capture_id: z.string().regex(WEBSITE_ATLAS_CAPTURE_ID),
  simulation_revision: sha,
  state: z.literal("ready"),
  format: z.literal("zip_usd_scene_object_success_rule"),
  content_type: z.literal("application/zip"),
  digest: sha,
  size_bytes: z.number().int().min(1).max(MAX_COMPANY_SIMULATION_BYTES),
  files: z.array(memberName).min(1).max(10_000),
  // `internal_test`: an internal test job's own copy, built and stored privately; never served to a company.
  permission_basis: z.enum(["site_sharing_statement", "blueprint_owned_capture", "internal_test"]),
  statement_version: z.string().max(64).nullable(),
  updated_at_epoch: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  // Whether the package holds the job's object (round 2, 2026-11-24): false when the Pipeline ships the site's room
  // without it, flagged. Optional and sealed by `simulation_digest` when sent; a record without it reads as before.
  object_included: z.boolean().optional(),
  simulation_digest: sha,
}).strict();

/** A top-level entry of a version 2 package: a file, or a folder with its closing slash (`mujoco/`). */
const packageEntry = z.string().min(1).max(200).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*\/?$/);
const viewerSchema = z.object({
  format: z.literal("glb"),
  content_type: z.literal("model/gltf-binary"),
  digest: sha,
  size_bytes: z.number().int().min(1).max(MAX_COMPANY_SIMULATION_VIEWER_BYTES),
}).strict();
const websiteCompanySimulationV2 = z.object({
  schema_version: z.literal("website_company_simulation.v2"),
  capture_id: z.string().regex(WEBSITE_ATLAS_CAPTURE_ID),
  simulation_revision: sha,
  state: z.literal("ready"),
  format: z.literal("zip_spaitial_mujoco_isaac_urdf_glb_success_rule"),
  content_type: z.literal("application/zip"),
  digest: sha,
  size_bytes: z.number().int().min(1).max(MAX_COMPANY_SIMULATION_BYTES),
  files: z.array(packageEntry).min(1).max(100),
  permission_basis: z.enum(["site_sharing_statement", "blueprint_owned_capture", "internal_test"]),
  statement_version: z.string().max(64).nullable(),
  updated_at_epoch: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  // Proxima-1 separates every filmed object into its own body and names none, so the package never claims which body is
  // the job's object: always false here, with `job_object_not_identified` among the flags.
  object_included: z.literal(false),
  viewer: viewerSchema.nullable(),
  flags: z.array(z.enum(COMPANY_SIMULATION_FLAGS)).max(COMPANY_SIMULATION_FLAGS.length),
  simulation_digest: sha,
}).strict();

export const websiteCompanySimulationSchema = z.discriminatedUnion("schema_version", [websiteCompanySimulationV1, websiteCompanySimulationV2]);
export type WebsiteCompanySimulation = z.infer<typeof websiteCompanySimulationSchema>;
export type WebsiteCompanySimulationV2 = z.infer<typeof websiteCompanySimulationV2>;

/** The 3D view's file of a stored package: only a version 2 record names one. */
export function companySimulationViewer(reference: WebsiteCompanySimulation): WebsiteCompanySimulationV2["viewer"] {
  return reference.schema_version === "website_company_simulation.v2" ? reference.viewer : null;
}
/** The flags a stored package carries; none for a version 1 record. */
export function companySimulationFlags(reference: WebsiteCompanySimulation): readonly CompanySimulationFlag[] {
  return reference.schema_version === "website_company_simulation.v2" ? reference.flags : [];
}

export function websiteCompanySimulationDigestValid(record: WebsiteCompanySimulation): boolean {
  try { return crossRuntimeArtifactDigest(record, "simulation_digest") === record.simulation_digest; }
  catch { return false; }
}

/** The stored package of this capture, verified on every read; anything else reads as "not finished yet". */
export function storedCompanySimulation(session: Record<string, any> | undefined, captureId: string): WebsiteCompanySimulation | null {
  const parsed = websiteCompanySimulationSchema.safeParse(session?.[COMPANY_SIMULATION_FIELD]);
  return parsed.success && parsed.data.capture_id === captureId && websiteCompanySimulationDigestValid(parsed.data) ? parsed.data : null;
}

/**
 * The package Fullshift's own staff may download from the admin job console: the stored reference of the job's current
 * capture, for any job that has one, internal test jobs included. Not the company rule (no listing, no approval), but
 * the site's withdrawal still closes it, as it closes every company read.
 */
export function adminCompanySimulation(record: Record<string, any> | undefined, session: Record<string, any> | undefined,
  captureId: string): WebsiteCompanySimulation | null {
  if (!record || projectWebsiteCaptureRights(record).consent_revoked || record.capture_withdrawal) return null;
  return storedCompanySimulation(session, captureId);
}

/**
 * Accept the Pipeline's reference (contract section 1), mirroring the company clip: ids and capture binding match, the
 * digest verifies, the site's grant stands and its recorded statement shares the job (the website keeps no record of
 * a Fullshift-owned capture, so that basis alone is not enough here); idempotent on revision and digest; never older.
 */
export async function recordWebsiteCompanySimulation(requestId: string, sceneId: string, captureId: string,
  record: WebsiteCompanySimulation) {
  if (!db) throw new Error("website_company_simulation_store_unavailable");
  const store = db;
  if (!WEBSITE_ATLAS_REQUEST_ID.test(requestId) || sceneId !== `site-${requestId}` || record.capture_id !== captureId)
    throw new Error("task_context_capture_mismatch");
  if (!websiteCompanySimulationDigestValid(record)) throw new Error("website_company_simulation_digest_invalid");
  const binding = await resolveWebsiteCaptureBinding(requestId, sceneId, captureId);
  return store.runTransaction(async transaction => {
    const requestRef = store.collection("inboundRequests").doc(requestId);
    const sessionRef = store.collection("captureUploadSessions").doc(captureId);
    const request = await transaction.get(requestRef);
    const session = await transaction.get(sessionRef);
    await assertWebsiteCaptureBindingInTransaction(transaction, requestId, binding);
    const job = request.data();
    if (!request.exists || !job) throw new Error("website_company_simulation_request_missing");
    const rights = projectWebsiteCaptureRights(job);
    if (rights.consent_revoked || job.capture_withdrawal || !rights.derived_scene_generation_allowed) throw new Error("source_revoked");
    // Stored for a job under a sharing statement, or, on the `internal_test` basis only, for an internal test job under
    // its own grant (`internalTestJob.ts`), so its own job page shows the real state. A test job is still shown to no
    // company: every company read goes through `teamJobAccess`, which refuses it first.
    const internalTest = isInternalTestJob(job) && isInternalTestRecordingGrant(job.request?.consent_attestation);
    if (record.permission_basis === "internal_test" ? !internalTest
      : !RECORDING_VERSIONS_THAT_SHARE.includes(String(rights.statement_version))) throw new Error("website_company_simulation_not_permitted");
    if (!session.exists) throw new Error("website_company_simulation_capture_missing");
    const prior = storedCompanySimulation(session.data(), captureId);
    if (prior && prior.simulation_revision === record.simulation_revision) {
      if (prior.simulation_digest !== record.simulation_digest) throw new Error("idempotency_conflict");
    } else if (prior && record.updated_at_epoch < prior.updated_at_epoch) {
      throw new Error("website_company_simulation_stale");
    } else {
      const atIso = new Date().toISOString();
      transaction.set(sessionRef, { [COMPANY_SIMULATION_FIELD]: record, updated_at_iso: atIso }, { merge: true });
      // The capture's first simulation: the companies that already answered or opened the job are owed one email saying
      // so (`simulationReadyNotice.ts`), queued by the acceptance route and the sweep. A newer revision owes nothing.
      // Switched off (owner, 2026-12-24): the marker is still written, as it records the capture that was built, but
      // closed, so no email is owed then or if the simulation is turned on again.
      if (!prior) {
        const owed = owedSimulationReadyNotice({ captureId, simulationRevision: record.simulation_revision, atIso });
        transaction.set(requestRef, { [SIMULATION_READY_NOTICE_FIELD]: simulationOn() ? owed
          : { ...owed, owed: false, closedAtIso: atIso, closedReason: "simulation_switched_off",
            ...(simulationWasOpenToCompanies(job[SIMULATION_READY_NOTICE_FIELD]) ? { earlierOpenToCompanies: true } : {}) } }, { merge: true });
      }
    }
    return { schema_version: "website_company_simulation_acceptance.v1", accepted: true as const,
      simulation_revision: record.simulation_revision, simulation_digest: record.simulation_digest };
  });
}

/** The acceptance route's answer for a refusal: 409 with the code, or 503 for anything else (contract section 1). */
export function companySimulationRefusal(error: unknown): { status: 409 | 503; code: string } {
  const code = error instanceof Error ? error.message : "";
  return /^(source_revoked|idempotency_conflict|task_context_capture_mismatch|website_company_simulation_(stale|digest_invalid|capture_missing|request_missing|not_permitted)|website_capture_binding_)/.test(code)
    ? { status: 409, code } : { status: 503, code: "website_company_simulation_unavailable" };
}

export function companySimulationUrl(requestId: string, captureId: string, companyId: string, nowSeconds?: number): string | null {
  if (!WEBSITE_ATLAS_REQUEST_ID.test(requestId) || !WEBSITE_ATLAS_CAPTURE_ID.test(captureId) || !/^[a-f0-9]{64}$/.test(companyId)) return null;
  const ticket = createSignedDownloadTicket([TICKET_DOMAIN, requestId, captureId, companyId], nowSeconds);
  if (!ticket) return null;
  const query = new URLSearchParams({ capture: captureId, viewer: companyId, expires: String(ticket.expires), signature: ticket.signature });
  return `/api/company-media/jobs/${encodeURIComponent(requestId)}/simulation.zip?${query}`;
}

export function verifyCompanySimulationTicket(requestId: string, captureId: string, companyId: string, expires: unknown,
  signature: unknown, nowSeconds?: number): boolean {
  if (!WEBSITE_ATLAS_REQUEST_ID.test(requestId) || !WEBSITE_ATLAS_CAPTURE_ID.test(captureId) || !/^[a-f0-9]{64}$/.test(companyId)) return false;
  return Boolean(verifySignedDownloadTicket([TICKET_DOMAIN, requestId, captureId, companyId], expires, signature, nowSeconds));
}

/** The address of the job's 3D view for one company: the same ticket rule as the download, under its own domain. */
export function companySimulationViewerUrl(requestId: string, captureId: string, companyId: string, nowSeconds?: number): string | null {
  if (!WEBSITE_ATLAS_REQUEST_ID.test(requestId) || !WEBSITE_ATLAS_CAPTURE_ID.test(captureId) || !/^[a-f0-9]{64}$/.test(companyId)) return null;
  const ticket = createSignedDownloadTicket([VIEWER_TICKET_DOMAIN, requestId, captureId, companyId], nowSeconds);
  if (!ticket) return null;
  const query = new URLSearchParams({ capture: captureId, viewer: companyId, expires: String(ticket.expires), signature: ticket.signature });
  return `/api/company-media/jobs/${encodeURIComponent(requestId)}/scene.glb?${query}`;
}

export function verifyCompanySimulationViewerTicket(requestId: string, captureId: string, companyId: string, expires: unknown,
  signature: unknown, nowSeconds?: number): boolean {
  if (!WEBSITE_ATLAS_REQUEST_ID.test(requestId) || !WEBSITE_ATLAS_CAPTURE_ID.test(captureId) || !/^[a-f0-9]{64}$/.test(companyId)) return false;
  return Boolean(verifySignedDownloadTicket([VIEWER_TICKET_DOMAIN, requestId, captureId, companyId], expires, signature, nowSeconds));
}

export type CompanySimulationFetch =
  | { ok: true; status: 200 | 206; headers: Record<string, string>; body: Readable }
  | { ok: false; status: 404 | 416 | 503; contentRange?: string | null; issuerRefused?: boolean };

/**
 * One read through the signed Pipeline route (contract section 2), the browser's one range forwarded as is. The answer
 * must name the stored digest. A whole read must be the stored size, and its bytes are hashed on the way: when they do
 * not match the stored digest the stream errors before it ends, so the browser never gets a complete file. A range read
 * must state the stored size as its total.
 */
export async function fetchCompanySimulation(requestId: string, reference: WebsiteCompanySimulation, asked: string | null,
  fetcher: typeof fetch = fetch): Promise<CompanySimulationFetch> {
  // A range that covers the whole file is read whole, hashed and answered as a 200 (a resumed download's other pieces
  // pass through unchecked: a part cannot be checked against the whole file's digest without keeping a copy).
  const range = rangeCoversWholeFile(asked, reference.size_bytes) ? null : asked;
  const origin = signedWebsitePipelineRequest(
    `/api/live-pipeline/website-company-simulations/${encodeURIComponent(reference.capture_id)}/simulation.zip`, "",
    { request_id: requestId, digest: reference.digest });
  if (!origin) return { ok: false, status: 503 };
  const response = await fetcher(origin.url, { headers: { ...origin.headers, ...(range ? { Range: range } : {}) }, redirect: "error" });
  if (response.status === 416) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, status: 416, contentRange: response.headers.get("content-range") };
  }
  // A whole read must come back whole: a part answered to it is never passed on, since it would go out unchecked.
  if (!range && response.status === 206) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, status: 503 };
  }
  if ((response.status !== 200 && response.status !== 206) || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, status: response.status === 404 ? 404 : 503, issuerRefused: response.status === 403 };
  }
  const contentRange = response.headers.get("content-range");
  const total = response.status === 206 ? Number(/\/(\d+)$/.exec(contentRange ?? "")?.[1]) : Number(response.headers.get("content-length"));
  if (response.headers.get("x-blueprint-artifact-sha256") !== reference.digest || total !== reference.size_bytes
    || (response.status === 206 && !contentRange)) {
    await response.body.cancel().catch(() => undefined);
    return { ok: false, status: 503 };
  }
  const headers: Record<string, string> = { "Content-Type": "application/zip", "Accept-Ranges": "bytes",
    "Content-Disposition": `attachment; filename="${companySimulationFileName(reference)}"` };
  const length = response.headers.get("content-length");
  if (length) headers["Content-Length"] = length;
  if (response.status === 206) headers["Content-Range"] = contentRange!;
  const source = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>);
  const body = response.status === 200
    ? verifiedWholeFile(source, reference.size_bytes, reference.digest, "website_company_simulation_mismatch") : source;
  return { ok: true, status: response.status as 200 | 206, headers, body };
}

export type CompanySimulationViewerFetch =
  | { ok: true; status: 200; headers: Record<string, string>; body: Readable }
  | { ok: false; status: 404 | 503; issuerRefused?: boolean };

/**
 * The job's `scene.glb` through the Pipeline's signed route, read whole (a 3D view needs the whole file, so no range is
 * asked or passed). Checked as `simulation.zip` is: the answer must name the stored viewer digest in
 * `x-blueprint-artifact-sha256` and the stored size, and the bytes are hashed on the way, so a file that does not match
 * errors before it ends and the browser never gets a complete one. Null viewer, no read.
 */
export async function fetchCompanySimulationViewer(requestId: string, reference: WebsiteCompanySimulation,
  fetcher: typeof fetch = fetch): Promise<CompanySimulationViewerFetch> {
  const viewer = companySimulationViewer(reference);
  if (!viewer) return { ok: false, status: 404 };
  const origin = signedWebsitePipelineRequest(
    `/api/live-pipeline/website-company-simulations/${encodeURIComponent(reference.capture_id)}/scene.glb`, "",
    { request_id: requestId, digest: viewer.digest });
  if (!origin) return { ok: false, status: 503 };
  const response = await fetcher(origin.url, { headers: origin.headers, redirect: "error" });
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    return { ok: false, status: response.status === 404 ? 404 : 503, issuerRefused: response.status === 403 };
  }
  if (response.headers.get("x-blueprint-artifact-sha256") !== viewer.digest
    || Number(response.headers.get("content-length")) !== viewer.size_bytes) {
    await response.body.cancel().catch(() => undefined);
    return { ok: false, status: 503 };
  }
  const headers: Record<string, string> = { "Content-Type": viewer.content_type, "Content-Length": String(viewer.size_bytes) };
  const source = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>);
  return { ok: true, status: 200, headers,
    body: verifiedWholeFile(source, viewer.size_bytes, viewer.digest, "website_company_simulation_viewer_mismatch") };
}

export { forwardableRange };
