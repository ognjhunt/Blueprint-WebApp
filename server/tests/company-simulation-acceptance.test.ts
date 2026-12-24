// @vitest-environment node
/**
 * The Pipeline's simulation package reference (`COMPANY_SIMULATION_CONTRACT.md` section 1): the signed callback
 * `POST /creator-captures/{captureId}/company-simulation` stores only the package's identity, once per revision, and only
 * while the site's grant stands and its recorded statement shares the job. Each refusal the contract lists is answered
 * with its code; the rights refusals are the ones the Pipeline treats as "delete the archived copy".
 */
// The simulation is switched off (owner, 2026-12-24); these tests are of the feature, so they run with it on.
import { setSimulationOnForTests } from "../../client/src/lib/simulationRequest";
import { beforeEach as turnSimulationOn } from "vitest";
turnSimulationOn(() => setSimulationOnForTests(true));
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { sharedRecordingGrant } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/captureFootageReview", () => ({ buildCaptureFootageReviewer: vi.fn() }));
vi.mock("../utils/taskLifecycleNotifications", () => ({ enqueueTaskLifecycleNotification: vi.fn(), reconstructionIsViewable: vi.fn() }));
vi.mock("../utils/pipelineSyncSecurity", () => ({
  createPipelineSyncRateLimiter: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  verifyPipelineSyncRequest: () => ({ ok: true }),
}));

const { crossRuntimeArtifactDigest } = await import("../utils/crossRuntimeCanonical");
const { MAX_COMPANY_SIMULATION_BYTES } = await import("../utils/websiteCompanySimulation");

const REQUEST = "inboundRequests/req1";
const CAPTURE = "walkthrough-req1";
const SESSION = `captureUploadSessions/${CAPTURE}`;
const realFetch = globalThis.fetch;

function sealed(patch: Record<string, unknown> = {}) {
  const value: Record<string, unknown> = { schema_version: "website_company_simulation.v1", capture_id: CAPTURE,
    simulation_revision: `sha256:${"1".repeat(64)}`, state: "ready", format: "zip_usd_scene_object_success_rule",
    content_type: "application/zip", digest: `sha256:${"2".repeat(64)}`, size_bytes: 221_000_000,
    files: ["README.txt", "object.usdz", "scene.usda", "scene/room.usdc", "scene/room_collision.usdc", "success_rule.json"],
    permission_basis: "site_sharing_statement", statement_version: "2026-11-12.v4", updated_at_epoch: 1_794_500_000, ...patch };
  delete value.simulation_digest;
  // A patch may name a field only to take it out.
  for (const key of Object.keys(value)) if (value[key] === undefined) delete value[key];
  return { ...value, simulation_digest: crossRuntimeArtifactDigest(value, "simulation_digest") };
}
function seed(request: Record<string, unknown> = {}) {
  state.docs.set(REQUEST, { request: { buyerType: "site_operator", consent_attestation: sharedRecordingGrant() }, ...request });
  state.docs.set(SESSION, { browser_stored_upload: { request_id: "req1" }, updated_at_iso: "2026-11-12T00:00:00.000Z" });
}

let server: Server, base: string;
beforeEach(async () => {
  state.docs.clear();
  const app = express();
  app.use(express.json());
  app.use((await import("../routes/internal-capture-worlds")).default);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

async function publish(simulation: unknown, capture = CAPTURE, body: Record<string, unknown> = {}) {
  const response = await realFetch(`${base}/creator-captures/${capture}/company-simulation`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ request_id: "req1", scene_id: "site-req1", simulation, ...body }) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

describe("the Pipeline's company simulation callback", () => {
  it("accepts the contract's record, stores only its identity, and answers with the acceptance", async () => {
    seed();
    const first = sealed();
    expect(await publish(first)).toEqual({ status: 200, body: { schema_version: "website_company_simulation_acceptance.v1",
      accepted: true, simulation_revision: first.simulation_revision, simulation_digest: first.simulation_digest } });
    expect(state.docs.get(SESSION)).toMatchObject({ company_simulation: first, browser_stored_upload: { request_id: "req1" } });
    // A replay is accepted and changes nothing.
    const stored = structuredClone(state.docs.get(SESSION));
    expect((await publish(first)).status).toBe(200);
    expect((state.docs.get(SESSION) as Record<string, unknown>).company_simulation).toEqual((stored as Record<string, unknown>).company_simulation);
    // A new revision, later, replaces it.
    const next = sealed({ simulation_revision: `sha256:${"3".repeat(64)}`, digest: `sha256:${"4".repeat(64)}`, updated_at_epoch: 1_794_600_000 });
    expect((await publish(next)).status).toBe(200);
    expect((state.docs.get(SESSION) as Record<string, unknown>).company_simulation).toEqual(next);
  });

  it("refuses each case the contract lists, with its code", async () => {
    seed();
    const first = sealed();
    expect((await publish(first)).status).toBe(200);
    // Same revision, other digest.
    expect(await publish(sealed({ digest: `sha256:${"9".repeat(64)}` }))).toEqual({ status: 409, body: { code: "idempotency_conflict" } });
    // An older package than the stored one.
    expect(await publish(sealed({ simulation_revision: `sha256:${"5".repeat(64)}`, updated_at_epoch: 1_794_000_000 })))
      .toEqual({ status: 409, body: { code: "website_company_simulation_stale" } });
    // A record whose seal does not verify.
    expect(await publish({ ...first, size_bytes: 1 })).toEqual({ status: 409, body: { code: "website_company_simulation_digest_invalid" } });
    // The path's capture is not the record's, or the scene id does not match the request.
    expect(await publish(first, "walkthrough-other")).toEqual({ status: 409, body: { code: "task_context_capture_mismatch" } });
    expect(await publish(first, CAPTURE, { scene_id: "site-other" })).toEqual({ status: 409, body: { code: "task_context_capture_mismatch" } });
    // No capture session yet.
    state.docs.delete(SESSION);
    expect(await publish(sealed({ simulation_revision: `sha256:${"6".repeat(64)}`, updated_at_epoch: 1_794_900_000 })))
      .toEqual({ status: 409, body: { code: "website_company_simulation_capture_missing" } });
    // No job at all.
    state.docs.delete(REQUEST);
    expect(await publish(first)).toEqual({ status: 409, body: { code: "website_company_simulation_request_missing" } });
  });

  // A record that fails the schema gets one of the contract's answers (409 `website_company_simulation_invalid`), not a
  // 400 outside it. It is not a rights refusal, so the Pipeline retries it on its next pass.
  it("refuses a package over the contract's 512 MiB, a different format, and a member name outside the zip", async () => {
    seed();
    expect(MAX_COMPANY_SIMULATION_BYTES).toBe(536_870_912);
    const invalid = { status: 409, body: { code: "website_company_simulation_invalid" } };
    expect(await publish(sealed({ size_bytes: MAX_COMPANY_SIMULATION_BYTES + 1 }))).toEqual(invalid);
    expect((await publish(sealed({ size_bytes: MAX_COMPANY_SIMULATION_BYTES }))).status).toBe(200);
    expect(await publish(sealed({ format: "zip_other" }))).toEqual(invalid);
    expect(await publish(sealed({ files: ["../outside.usda"] }))).toEqual(invalid);
    expect(await publish(sealed({ files: ["/abs/scene.usda"] }))).toEqual(invalid);
  });

  it("gives the rights refusals: a job that may not be shared, and a withdrawn job", async () => {
    // An older recording statement: the job is not shared, so no package is kept for it.
    seed({ request: { buyerType: "site_operator", consent_attestation: { ...sharedRecordingGrant(), statement_version: "2026-11-11.v3" } } });
    expect(await publish(sealed())).toEqual({ status: 409, body: { code: "website_company_simulation_not_permitted" } });
    // Fullshift-owned is not a basis the website can check: the statement decides.
    expect(await publish(sealed({ permission_basis: "blueprint_owned_capture", statement_version: null })))
      .toEqual({ status: 409, body: { code: "website_company_simulation_not_permitted" } });
    // Withdrawn: by the grant, by the record's own flag, or by the withdrawal record alone.
    seed({ consent_revoked: true });
    expect(await publish(sealed())).toEqual({ status: 409, body: { code: "source_revoked" } });
    seed({ capture_withdrawal: { state: "requested" } });
    expect(await publish(sealed())).toEqual({ status: 409, body: { code: "source_revoked" } });
    seed({ request: { buyerType: "site_operator", consent_attestation: { ...sharedRecordingGrant(), granted: false, revoked_at_iso: "2026-11-12T12:00:00.000Z" } } });
    expect(await publish(sealed())).toEqual({ status: 409, body: { code: "source_revoked" } });
    expect((state.docs.get(SESSION) as Record<string, unknown>).company_simulation).toBeUndefined();
  });
});

describe("the simulation-ready notice (owner, 2026-11-25)", () => {
  it("is owed by the capture's first simulation only, and the route queues it at once for a company that answered", async () => {
    const { createHash } = await import("node:crypto");
    const { currentTermsAcceptance, sharedCompanyClip, sharedJobListing, passedPrivacyScreen } = await import("./helpers/sharedJob");
    const email = "contact@answered.example";
    const companyId = createHash("sha256").update(email).digest("hex");
    state.docs.set(`robotTeamAccess/${companyId}`, { status: "approved", partnerRole: "deployment", email, company: "Answered Robotics",
      termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-answered", decidedAtIso: "2026-11-02T00:00:00.000Z" });
    seed({ public_task_listing: sharedJobListing(), capture_privacy_screen: passedPrivacyScreen("req1") });
    state.docs.set(SESSION, { ...(state.docs.get(SESSION) as Record<string, unknown>), company_clip: sharedCompanyClip(CAPTURE) });
    state.docs.set("siteTaskBriefs/req1", { requestId: "req1", summary: "Stack cartons onto the pallet", confirmedAtIso: null });
    state.docs.set(`${REQUEST}/robotTeamInterest/${companyId}`, { state: "interested", email });
    expect((await publish(sealed())).status).toBe(200);
    const key = `captureOutbox/company_simulation_ready:req1:${companyId}`;
    for (let i = 0; i < 200 && !state.docs.has(key); i += 1) await new Promise(resolve => setTimeout(resolve, 10));
    expect(state.docs.get(key)).toMatchObject({ kind: "company_simulation_ready", to: email, status: "pending",
      subject: "The simulation of the site is ready" });
    expect((state.docs.get(REQUEST) as Record<string, any>).company_simulation_ready_notice).toMatchObject({ owed: false, queued: 1,
      captureId: CAPTURE, simulationRevision: sealed().simulation_revision });
    // A replay or a newer revision of the stored simulation owes nothing more.
    expect((await publish(sealed())).status).toBe(200);
    const next = sealed({ simulation_revision: `sha256:${"3".repeat(64)}`, digest: `sha256:${"4".repeat(64)}`, updated_at_epoch: 1_794_600_000 });
    expect((await publish(next)).status).toBe(200);
    expect((state.docs.get(REQUEST) as Record<string, any>).company_simulation_ready_notice).toMatchObject({ owed: false, queued: 1 });
  });
});

/** The wire contract's `website_company_simulation.v2` (SpAItial Proxima-1; owner, 2026-12-16), sealed. */
function sealedV2(patch: Record<string, unknown> = {}) {
  return sealed({ schema_version: "website_company_simulation.v2", format: "zip_spaitial_mujoco_isaac_urdf_glb_success_rule",
    files: ["README.txt", "success_rule.json", "objects.json", "mujoco/", "isaac_sim/", "urdf/", "glb/"], object_included: false,
    viewer: { format: "glb", content_type: "model/gltf-binary", digest: `sha256:${"7".repeat(64)}`, size_bytes: 41_000_000 },
    flags: ["job_object_not_identified"], ...patch });
}

describe("the Pipeline's company simulation callback: version 2 (SpAItial Proxima-1)", () => {
  const invalid = { status: 409, body: { code: "website_company_simulation_invalid" } };

  it("accepts the wire contract's v2 record, stores it whole, and still reads a stored v1 record", async () => {
    seed();
    const v1 = sealed();
    expect((await publish(v1)).status).toBe(200);
    const v2 = sealedV2({ simulation_revision: `sha256:${"3".repeat(64)}`, digest: `sha256:${"4".repeat(64)}`, updated_at_epoch: 1_794_600_000 });
    expect(await publish(v2)).toEqual({ status: 200, body: { schema_version: "website_company_simulation_acceptance.v1", accepted: true,
      simulation_revision: v2.simulation_revision, simulation_digest: v2.simulation_digest } });
    expect((state.docs.get(SESSION) as Record<string, unknown>).company_simulation).toEqual(v2);
    const { storedCompanySimulation, companySimulationViewer, companySimulationFlags } = await import("../utils/websiteCompanySimulation");
    const stored = storedCompanySimulation(state.docs.get(SESSION) as Record<string, any>, CAPTURE)!;
    expect(companySimulationViewer(stored)).toEqual(v2.viewer);
    expect(companySimulationFlags(stored)).toEqual(["job_object_not_identified"]);
    // A version 1 record has neither.
    const old = storedCompanySimulation({ company_simulation: v1 }, CAPTURE)!;
    expect(companySimulationViewer(old)).toBeNull();
    expect(companySimulationFlags(old)).toEqual([]);
  });

  it("accepts a package with no viewer and every flag the contract names", async () => {
    seed();
    const all = ["intrinsics_estimated", "job_object_not_identified", "isaac_sim_dropped_for_size", "urdf_dropped_for_size", "viewer_too_large"];
    expect((await publish(sealedV2({ viewer: null, flags: all }))).status).toBe(200);
    expect((await publish(sealedV2({ viewer: null, flags: [], simulation_revision: `sha256:${"8".repeat(64)}`, updated_at_epoch: 1_794_700_000 }))).status).toBe(200);
  });

  it("refuses a v2 record that is not the contract's: the object marked, an unknown flag, a viewer that is not a GLB, or too large", async () => {
    seed();
    expect(await publish(sealedV2({ object_included: true }))).toEqual(invalid);
    expect(await publish(sealedV2({ object_included: undefined }))).toEqual(invalid);
    expect(await publish(sealedV2({ flags: ["a_flag_nobody_named"] }))).toEqual(invalid);
    expect(await publish(sealedV2({ flags: undefined }))).toEqual(invalid);
    expect(await publish(sealedV2({ viewer: undefined }))).toEqual(invalid);
    const viewer = { format: "glb", content_type: "model/gltf-binary", digest: `sha256:${"7".repeat(64)}`, size_bytes: 41_000_000 };
    expect(await publish(sealedV2({ viewer: { ...viewer, format: "usdz" } }))).toEqual(invalid);
    expect(await publish(sealedV2({ viewer: { ...viewer, content_type: "application/octet-stream" } }))).toEqual(invalid);
    expect(await publish(sealedV2({ viewer: { ...viewer, size_bytes: 268_435_457 } }))).toEqual(invalid);
    expect(await publish(sealedV2({ viewer: { ...viewer, extra: true } }))).toEqual(invalid);
    expect((await publish(sealedV2({ viewer: { ...viewer, size_bytes: 268_435_456 } }))).status).toBe(200);
    // The v1 format on a v2 record, a package over 512 MiB, and an entry outside the package.
    expect(await publish(sealedV2({ format: "zip_usd_scene_object_success_rule" }))).toEqual(invalid);
    expect(await publish(sealedV2({ size_bytes: MAX_COMPANY_SIMULATION_BYTES + 1 }))).toEqual(invalid);
    expect(await publish(sealedV2({ files: ["../mujoco/"] }))).toEqual(invalid);
    expect(await publish(sealedV2({ files: ["mujoco//"] }))).toEqual(invalid);
    // A v1 record may not carry the v2 fields.
    expect(await publish(sealed({ viewer: null }))).toEqual(invalid);
  });

  it("gives v2 the same rights refusals as v1", async () => {
    seed({ request: { buyerType: "site_operator", consent_attestation: { ...sharedRecordingGrant(), statement_version: "2026-11-11.v3" } } });
    expect(await publish(sealedV2())).toEqual({ status: 409, body: { code: "website_company_simulation_not_permitted" } });
    seed({ consent_revoked: true });
    expect(await publish(sealedV2())).toEqual({ status: 409, body: { code: "source_revoked" } });
  });
});

describe("the Pipeline's company clip callback asks for the job's thumbnail (efficiency audit T1)", () => {
  it("sets the job's thumbnail due now when a new shared clip is stored, and not again for a replay", async () => {
    const { sharedCompanyClip } = await import("./helpers/sharedJob");
    seed({ thumbnail_due_at_ms: null });
    const post = async () => (await realFetch(`${base}/creator-captures/${CAPTURE}/company-clip`, { method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ request_id: "req1", scene_id: "site-req1", clip: sharedCompanyClip(CAPTURE) }) })).status;
    const before = Date.now();
    expect(await post()).toBe(200);
    const due = (state.docs.get(REQUEST) as Record<string, any>).thumbnail_due_at_ms;
    expect(due).toBeGreaterThanOrEqual(before);
    // The ops monitor's look clears it; a replay of the same clip asks nothing more.
    (state.docs.get(REQUEST) as Record<string, any>).thumbnail_due_at_ms = null;
    expect(await post()).toBe(200);
    expect((state.docs.get(REQUEST) as Record<string, any>).thumbnail_due_at_ms).toBeNull();
  });
});

describe("the Pipeline's company clip callback: a record that fails its schema is a named refusal", () => {
  it("answers 409 website_company_clip_invalid, one of the contract's answers, never a 400 outside it", async () => {
    seed();
    for (const clip of [{ schema_version: "website_company_clip.v1", capture_id: CAPTURE }, { fps: 60 }, null]) {
      const response = await realFetch(`${base}/creator-captures/${CAPTURE}/company-clip`, { method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ request_id: "req1", scene_id: "site-req1", clip }) });
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ code: "website_company_clip_invalid" });
    }
  });
});

// Simulation switched off (owner, 2026-12-24): a delivery already paid for is kept; nothing about it is emailed.
describe("switched off", () => {
  it("stores the delivered package, owes no email, and turning it on again queues none", async () => {
    seed();
    setSimulationOnForTests(false);
    const first = sealed();
    expect((await publish(first)).status).toBe(200);
    expect(state.docs.get(SESSION)).toMatchObject({ company_simulation: first });
    expect((state.docs.get(REQUEST) as Record<string, any>).company_simulation_ready_notice).toMatchObject({ owed: false,
      captureId: CAPTURE, closedReason: "simulation_switched_off" });
    setSimulationOnForTests(true);
    const { sweepSimulationReadyNotices } = await import("../utils/simulationReadyNotice");
    expect(await sweepSimulationReadyNotices()).toEqual({ examined: 0, queued: 0 });
    expect([...state.docs.keys()].filter(key => key.startsWith("captureOutbox/"))).toEqual([]);
  });

  // The withdrawal notice names a simulation a company may have saved (`withdrawalCompanyNotice.ts`).
  it.each([["remembers that companies could already open an earlier video's simulation", { owed: false, captureId: "earlier", closedReason: null }, true],
    ["does not claim so when the earlier one also came while off", { owed: false, captureId: "earlier", closedReason: "simulation_switched_off" }, undefined],
    ])("%s", async (_label, earlier, kept) => {
    seed({ company_simulation_ready_notice: earlier });
    setSimulationOnForTests(false);
    expect((await publish(sealed())).status).toBe(200);
    const marker = (state.docs.get(REQUEST) as Record<string, any>).company_simulation_ready_notice;
    expect(marker).toMatchObject({ captureId: CAPTURE, closedReason: "simulation_switched_off" });
    expect(marker.earlierOpenToCompanies).toBe(kept);
  });

  it("sends neither email: nothing is queued, and a row already queued is no longer current", async () => {
    const N = await import("../utils/simulationReadyNotice");
    setSimulationOnForTests(false);
    seed({ company_simulation_ready_notice: N.owedSimulationReadyNotice({ captureId: CAPTURE, simulationRevision: "r", atIso: "2026-12-01T00:00:00Z" }),
      simulation_request: { schema_version: "simulation_request.v1" } });
    const before = structuredClone([...state.docs.entries()]);
    expect(await N.sweepSimulationReadyNotices()).toEqual({ examined: 0, queued: 0 });
    expect(await N.queueSimulationReadyNotices("req1")).toMatchObject({ queued: 0, closed: false });
    expect(await N.queueSimulationReadyNoticesSoon("req1")).toBeNull();
    expect(await N.sweepSimulationNotBuiltNotices()).toEqual({ examined: 0, queued: 0 });
    expect(await N.queueSimulationNotBuiltNotices("req1")).toMatchObject({ queued: 0, closed: false });
    expect([...state.docs.entries()]).toEqual(before);
    const read = { get: () => { throw new Error("a switched-off check reads nothing"); } } as any;
    for (const kind of [N.SIMULATION_READY_NOTICE_KIND, N.SIMULATION_NOT_BUILT_NOTICE_KIND])
      expect(await N.simulationReadyNoticeIsCurrent({ kind, requestId: "req1", to: "a@b.co" }, read)).toBe(false);
    expect(await N.simulationReadyNoticeIsCurrent({ kind: "site_action_needed", requestId: "req1", to: "a@b.co" }, read)).toBe(true);
  });
});
