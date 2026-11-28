// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import express from "express";
import { createServer } from "node:http";
import { projectWebsiteTaskContext } from "../utils/websiteTaskContext";
import { projectWebsiteCaptureRights } from "../utils/websiteCaptureRights";
import type { SiteTaskBriefRecord } from "../utils/siteTaskBrief";
import vector from "./fixtures/website-context-vector.json";
import { ownerClosure } from "./fixtures/website-run-closure";

const state = vi.hoisted(() => ({ authorized: true, brief: null as SiteTaskBriefRecord | null, consent: null as Record<string, unknown> | null, persisted: [] as Record<string, unknown>[], closures: {} as Record<string, unknown>, workspaceTask: undefined as Record<string, unknown> | undefined, jobFacts: undefined as Record<string, unknown> | undefined }));
vi.mock("../utils/siteTaskBrief", () => ({ getBrief: async () => state.brief, TASK_BRIEFS_COLLECTION: "siteTaskBriefs" }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: { firestore: { FieldValue: { serverTimestamp: () => "server-time" } } }, dbAdmin: {
  runTransaction: async (callback: any) => callback({ get: (ref: any) => ref.get(), set: (ref: any, value: any) => ref.set(value) }),
  collection: (name: string) => ({ doc: () => ({ set: async (value: Record<string, unknown>) => { state.persisted.push(value); }, get: async () => ({ exists: name !== "siteTaskItemInventories", data: () => name === "siteTaskItemInventories" ? undefined : name === "siteTaskBriefs" ? state.brief : ({ request: { consent_attestation: state.consent }, notification_request_id: "req1", website_run_closures: state.closures, workspace_task: state.workspaceTask, job_facts: state.jobFacts }) }) }) }),
} }));
vi.mock("../utils/captureFootageReview", () => ({ buildCaptureFootageReviewer: vi.fn() }));
vi.mock("../utils/taskLifecycleNotifications", () => ({ enqueueTaskLifecycleNotification: vi.fn(), reconstructionIsViewable: vi.fn() }));
vi.mock("../utils/worldReconstruction", () => ({ startWorldReconstruction: vi.fn(), advanceWorldReconstruction: vi.fn() }));
vi.mock("../utils/pipelineSyncSecurity", () => ({
  createPipelineSyncRateLimiter: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  verifyPipelineSyncRequest: () => state.authorized ? { ok: true } : { ok: false, status: 401, code: "unauthorized" },
}));

function brief(confirmed: boolean): SiteTaskBriefRecord {
  return { requestId: "req1", summary: "Move the carton onto the pallet", proposed: [], unresolved: ["cycle"],
    captureMode: "site_walkthrough" as SiteTaskBriefRecord["captureMode"], draftedAtIso: "2026-09-19T00:00:00Z",
    draftedFrom: ["description"], confirmedAtIso: confirmed ? "2026-09-19T01:00:00Z" : null,
    confirmedBy: "private owner identity", operatorAnswers: confirmed ? { item_rigidity: "rigid" } : null,
    operatorUnknown: confirmed ? ["cycle"] : null };
}
afterEach(() => { state.authorized = true; state.brief = null; state.consent = null; state.persisted = []; state.closures = {}; state.workspaceTask = undefined; state.jobFacts = undefined; });

it("returns the terminal owner-close code to the worker without revoking source consent", async () => {
  state.brief = brief(false);
  state.closures = { "walkthrough-req1": ownerClosure() };
  const application = express(); application.use(express.json());
  application.use((await import("../routes/internal-capture-worlds")).default);
  const server = createServer(application);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address(); if (!address || typeof address === "string") throw new Error("bind");
    const post = () => fetch(`http://127.0.0.1:${address.port}/creator-captures/walkthrough-req1/task-context`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request_id: "req1", scene_id: "site-req1" }) });
    const stopped = await post(); expect(stopped.status).toBe(409);
    expect(await stopped.json()).toEqual({ code: "website_run_closed_by_owner" });
    state.closures = { "walkthrough-other": ownerClosure("other") };
    expect((await post()).status).toBe(200);
    expect(state.persisted).toEqual([]);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

it("serves a job its owner hid from partners with the same grant and context: hiding is not a processing stop", async () => {
  state.brief = brief(true); state.consent = grant;
  const application = express(); application.use(express.json());
  application.use((await import("../routes/internal-capture-worlds")).default);
  const server = createServer(application);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address(); if (!address || typeof address === "string") throw new Error("bind");
    const post = () => fetch(`http://127.0.0.1:${address.port}/creator-captures/walkthrough-req1/task-context`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request_id: "req1", scene_id: "site-req1" }) });
    const shown = await (await post()).json();
    state.workspaceTask = { archived: false, paused: true };
    const hidden = await post();
    expect(hidden.status).toBe(200);
    const context = await hidden.json();
    expect(context.capture_rights.derived_scene_generation_allowed).toBe(true);
    // The screening worker compares this digest before every launch; the card's visibility is not part of it.
    expect(context.context_digest).toBe(shown.context_digest);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

it("binds task content and confirmation without disclosing owner identity", () => {
  const draft = projectWebsiteTaskContext(brief(false));
  const confirmed = projectWebsiteTaskContext(brief(true));
  expect(draft.confirmed).toBe(false);
  expect(confirmed.context_digest).not.toBe(draft.context_digest);
  expect(confirmed.operator_answers).toEqual({ item_rigidity: "rigid" });
  expect(JSON.stringify(confirmed)).not.toContain("private owner identity");
});

it("exports the exact cross-runtime synthetic owner evidence vector", () => {
  expect(projectWebsiteTaskContext(vector.brief as unknown as SiteTaskBriefRecord, vector.rights as any,
    { inventory: vector.inventory as any })).toEqual(vector.context);
  expect(JSON.stringify(vector.context)).not.toContain("synthetic-private-owner");
});

it("retains verbatim owner item statements, units, unknown targets and their provenance", () => {
  const source = { ...brief(true), operatorTaskDetails: { item_weight: "about 5 lb (not weighed)", item_make_model: "ACME X2" },
    successCriteria: { successDefinition: "Carton arrives intact", successRate: 95, cycleTimeSeconds: null, unknown: false } };
  const projected = projectWebsiteTaskContext(source) as Record<string, any>;
  expect(projected.operator_task_details).toEqual(source.operatorTaskDetails);
  expect(projected.success_criteria).toEqual(source.successCriteria);
  expect(projected.task_evidence_provenance.item_details).toBe("owner_stated_unverified");
  expect(projected.task_evidence_provenance.success_rate_unit).toBe("percent");
  expect(projected.task_evidence_provenance.cycle_time_unit).toBe("seconds");
  expect(projected.context_digest).not.toBe(projectWebsiteTaskContext(brief(true)).context_digest);
  expect(projected).not.toHaveProperty("mass_kg");
});

it("reads confirmation after upload and rejects unsigned or mismatched capture requests", async () => {
  const { default: router } = await import("../routes/internal-capture-worlds");
  const app = express(); app.use(express.json()); app.use(router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  const post = (capture = "walkthrough-req1") => fetch(`http://127.0.0.1:${address.port}/creator-captures/${capture}/task-context`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request_id: "req1", scene_id: "site-req1" }),
  });
  try {
    expect((await post()).status).toBe(404);
    state.brief = brief(false);
    expect(await (await post()).json()).toMatchObject({ confirmed: false });
    state.brief = brief(true);
    const response = await post();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ confirmed: true, capture_id: "walkthrough-req1" });
    state.consent = grant;
    const allowed = await (await post()).json();
    expect(allowed.capture_rights.derived_scene_generation_allowed).toBe(true);
    state.consent = { ...grant, granted: false };
    const revoked = await (await post()).json();
    expect(revoked.capture_rights.derived_scene_generation_allowed).toBe(false);
    expect(revoked.context_digest).not.toBe(allowed.context_digest);
    expect((await post("walkthrough-other")).status).toBe(409);
    state.authorized = false;
    expect((await post()).status).toBe(401);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});

const grant = { granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-09-19T00:00:00Z" };

// The site's quick answers on its job page stay on the website (2026-11-19): the company's job page shows them beside
// the Pipeline's own estimates, so no read of the task context carries them, and a tap never changes a digest.
it("never sends the site's quick answers to the Pipeline, whatever the site tapped", async () => {
  const { default: router } = await import("../routes/internal-capture-worlds");
  const app = express(); app.use(express.json()); app.use(router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  const post = (extra: Record<string, unknown> = {}) => fetch(`http://127.0.0.1:${address.port}/creator-captures/walkthrough-req1/task-context`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request_id: "req1", scene_id: "site-req1", purpose: "scene_preparation", ...extra }),
  });
  try {
    state.brief = brief(true); state.consent = grant;
    const before = await (await post()).text();
    state.jobFacts = { perHour: "60_300", hours: "two_shifts", weight: "unsure", updatedAtIso: "2026-11-19T10:00:00.000Z" };
    expect(await (await post()).text()).toBe(before);
    expect(before).not.toContain("site_job_facts");
    expect((await post({ include_site_job_facts: true })).status).toBe(400);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
// Owner, 2026-11-28: the three questions a company's first call asks are the site's own answers and nothing else.
it("keeps the task context and its digest byte for byte the same with the three first-call answers given", async () => {
  const { default: router } = await import("../routes/internal-capture-worlds");
  const app = express(); app.use(express.json()); app.use(router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  const post = () => fetch(`http://127.0.0.1:${address.port}/creator-captures/walkthrough-req1/task-context`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request_id: "req1", scene_id: "site-req1", purpose: "scene_preparation" }),
  });
  try {
    state.brief = brief(true); state.consent = grant;
    const before = await (await post()).text();
    expect(before).toContain("context_digest");
    state.jobFacts = { funding: "approved", deciderRole: "decide", peopleOnJob: "4_10", updatedAtIso: "2026-11-28T10:00:00.000Z" };
    const after = await (await post()).text();
    expect(after).toBe(before);
    expect(JSON.parse(after).context_digest ?? JSON.parse(after).task_context?.context_digest).toBeDefined();
    for (const word of ["funding", "deciderRole", "peopleOnJob", "approved", "4_10"]) expect(after).not.toContain(word);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
it("forwards only the recorded scene-building grant, never data resale or a revoked grant", () => {
  expect(projectWebsiteCaptureRights({ request: { consent_attestation: grant } })).toMatchObject({
    derived_scene_generation_allowed: true, data_licensing_allowed: false, consent_status: "granted",
  });
  for (const record of [undefined, { request: {} }, { request: { consent_attestation: { ...grant, granted: false } } },
    { request: { consent_attestation: { ...grant, statement_version: "unknown" } } },
    { request: { consent_attestation: grant }, consent_revoked: true },
    { request: { consent_attestation: grant }, future_processing_allowed: false }]) {
    expect(projectWebsiteCaptureRights(record).derived_scene_generation_allowed).toBe(false);
  }
});


it("publishes a first visual scene without claiming evaluation readiness and rejects stale consent", async () => {
  const { default: router } = await import("../routes/internal-capture-worlds");
  const app = express(); app.use(express.json()); app.use(router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  state.brief = brief(true); state.consent = grant;
  const context = projectWebsiteTaskContext(state.brief, projectWebsiteCaptureRights({ request: { consent_attestation: grant } }));
  const body = { request_id: "req1", scene_id: "site-req1", task_context_digest: context.context_digest,
    world_id: "world-1", operation_id: "operation-1", model: "marble-1.1-plus",
    launch_url: "https://marble.worldlabs.ai/world/world-1", thumbnail_url: "https://cdn.example.com/thumbnail.png", pano_url: null };
  const post = (changes = {}) => fetch(`http://127.0.0.1:${address.port}/creator-captures/walkthrough-req1/visual-scene`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...changes }),
  });
  try {
    expect((await post()).status).toBe(200);
    expect(state.persisted[0]).toMatchObject({ world_reconstruction: { state: "ready", world_id: "world-1",
      assets: { launchUrl: body.launch_url, thumbnailUrl: body.thumbnail_url } }, notification_request_id: "req1" });
    expect(JSON.stringify(state.persisted)).not.toContain("simulator_ready");
    state.persisted = [];
    expect((await post({ task_context_digest: `sha256:${"0".repeat(64)}` })).status).toBe(409);
    expect((await post({ launch_url: "javascript:alert(1)" })).status).toBe(400);
    state.consent = { ...grant, granted: false };
    expect((await post()).status).toBe(409);
    state.authorized = false;
    expect((await post()).status).toBe(401);
    expect(state.persisted).toEqual([]);
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});

it("stores the Pipeline's execution offer only for the signed, matching capture", async () => {
  const { default: router } = await import("../routes/internal-capture-worlds");
  const app = express(); app.use(express.json()); app.use(router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  const offer = (patch: Record<string, unknown> = {}) => ({
    schema_version: "blueprint.agent_execution_offer.v1", scene_id: "site-req1", capture_id: "walkthrough-req1",
    capture_root: "/srv/partition/scenes/site-req1/captures/walkthrough-req1", scenario_id: "capture_observed",
    episode_count: 50, episode_specs_sha256: `sha256:${"e".repeat(64)}`, ...patch,
  });
  const post = (body: unknown, capture = "walkthrough-req1") => fetch(`http://127.0.0.1:${address.port}/creator-captures/${capture}/agent-execution-offer`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  try {
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer() })).status).toBe(409);
    state.consent = grant;
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer() })).status).toBe(200);
    expect(state.persisted.at(-1)).toMatchObject({ agent_execution_offer: { scenario_id: "capture_observed", episode_count: 50 } });

    // Beta L5: the Pipeline lists a team evaluation with its contract, never beside another runtime;
    // the offer's own count is its 200 hidden cells.
    const listing = (profile: string, episodes: number) => ({ profile, episodes, available: true, reason: null });
    const team = { policy_execution_profiles: ["team_evaluation_scored_v1"], episode_count: 200,
      team_evaluation: { scored: listing("team_evaluation_scored_v1", 200),
        contract: { schema_version: "blueprint.team_evaluation_contract.v1", instruction: "Put the mug on the tray" } } };
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer(team) })).status).toBe(200);
    expect(state.persisted.at(-1)).toMatchObject({ agent_execution_offer: team });
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer({ ...team, episode_count: 50 }) })).status).toBe(400);
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer({ ...team,
      policy_execution_profiles: ["controlled_observation_v1", "team_evaluation_scored_v1"] }) })).status).toBe(400);
    const { team_evaluation: _contract, ...uncontracted } = team;
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer(uncontracted) })).status).toBe(400);

    // A root for another capture, or one that climbs out of the partition, is refused.
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer({ capture_root: "/srv/partition/scenes/site-req1/captures/other" }) })).status).toBe(409);
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer({ capture_root: "/srv/../etc/scenes/site-req1/captures/walkthrough-req1" }) })).status).toBe(409);
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer() }, "walkthrough-other")).status).toBe(409);
    state.authorized = false;
    expect((await post({ request_id: "req1", scene_id: "site-req1", offer: offer() })).status).toBe(401);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

it("retains an explicit native family hint without treating arbitrary work as pick-and-place",()=>{
  const source={...brief(true),summary:"Align the flexible membrane",taskFamily:"general_task" as const};
  const projected=projectWebsiteTaskContext(source);
  expect(projected.task_family).toBe("general_task");
  expect(projected.description).toBe(source.summary);
  expect(projected.context_digest).not.toBe(projectWebsiteTaskContext(brief(true)).context_digest);
  expect(projectWebsiteTaskContext(brief(true))).not.toHaveProperty("task_family");
});

it("binds unconfirmed novel proposals explicitly instead of invoking legacy pick-and-place",()=>{
  const projected=projectWebsiteTaskContext({...brief(false),summary:"Folding towels"});
  expect(projected).toMatchObject({confirmed:false,task_family:"general_task"});
});

it("rederives unconfirmed task hints after the footage reader changes the description",()=>{
  expect(projectWebsiteTaskContext({...brief(false),taskFamily:"rigid_pick_and_place",summary:"Folding towels"}))
    .toMatchObject({task_family:"general_task"});
  expect(projectWebsiteTaskContext({...brief(false),taskFamily:"general_task",summary:"Pick up each rigid carton and place it on the table"}))
    .toMatchObject({task_family:"rigid_pick_and_place"});
});

it("binds legacy confirmed novel tasks as general instead of invoking the absent-family default",()=>{
  expect(projectWebsiteTaskContext({...brief(true),summary:"Folding towels"}))
    .toMatchObject({confirmed:true,task_family:"general_task"});
});

// Owner direction 2026-11-23: no keyword match decides what a new job is; the Pipeline reads the whole job itself.
it("sends a brief the Pipeline's reading decides as general_task, whatever its sentence matches, and leaves older briefs alone",()=>{
  const cakeBatter="Scrape the cake batter from the mixing bowl into each baking pan on the counter.";
  const carton="Pick up each rigid carton and place it on the table";
  for(const summary of [cakeBatter,carton,"Move the water bottles from the pallet to the cooler","Open the cabinet door"]){
    for(const confirmed of [false,true]){
      expect(projectWebsiteTaskContext({...brief(confirmed),summary,taskFamily:"general_task",taskFamilyFromReading:true}),summary)
        .toMatchObject({task_family:"general_task"});
    }
  }
  // An older brief keeps the family (and so the digest) its preparation was sealed with.
  const older={...brief(false),taskFamily:"general_task" as const,summary:carton};
  expect(projectWebsiteTaskContext(older)).toMatchObject({task_family:"rigid_pick_and_place"});
  expect(projectWebsiteTaskContext({...brief(true),summary:carton})).not.toHaveProperty("task_family");
  // The marker itself never reaches the Pipeline.
  expect(projectWebsiteTaskContext({...older,taskFamilyFromReading:true})).not.toHaveProperty("taskFamilyFromReading");
  expect(projectWebsiteTaskContext({...older,taskFamilyFromReading:true}).context_digest)
    .not.toBe(projectWebsiteTaskContext(older).context_digest);
});
