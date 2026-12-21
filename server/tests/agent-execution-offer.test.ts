// @vitest-environment node
import { createServer } from "node:http";
import express from "express";
import { expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const fake = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: fake.sharedFakeFirestore, storageAdmin: null, authAdmin: null };
});
vi.mock("../utils/pipelineSyncSecurity", () => ({
  createPipelineSyncRateLimiter: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  verifyPipelineSyncRequest: () => ({ ok: true }),
}));
vi.mock("../utils/websiteCaptureBinding", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/websiteCaptureBinding")>(),
  resolveWebsiteCaptureBinding: async () => null,
  assertWebsiteCaptureBindingInTransaction: async () => undefined,
}));

it("stores exactly the last offer the Pipeline sent, and leaves the rest of the job alone", async () => {
  const job = { request: { buyerType: "site_operator",
    consent_attestation: { granted: true, statement_version: "2026-09-18.v1", recorded_at_iso: "2026-09-19T00:00:00Z" } } };
  state.docs.set("inboundRequests/req1", structuredClone(job));
  const { default: router } = await import("../routes/internal-capture-worlds");
  const app = express(); app.use(express.json()); app.use(router);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("bind failed");
  const post = async (capture: string, patch: Record<string, unknown>) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/creator-captures/${capture}/agent-execution-offer`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ request_id: "req1", scene_id: "site-req1", offer: {
        schema_version: "blueprint.agent_execution_offer.v1", scene_id: "site-req1", capture_id: capture,
        capture_root: `/srv/scenes/site-req1/captures/${capture}`, scenario_id: "capture_observed",
        episode_count: 50, episode_specs_sha256: `sha256:${"e".repeat(64)}`, ...patch } }),
    });
    expect(response.status).toBe(200);
    return (state.docs.get("inboundRequests/req1") as Record<string, any>);
  };
  const team = (bounds: Record<string, number[]>) => ({ episode_count: 200,
    policy_execution_profiles: ["team_evaluation_scored_v1"],
    team_evaluation: { scored: { profile: "team_evaluation_scored_v1", episodes: 200, available: true, reason: null },
      contract: { instruction: "Put the mug on the tray", scored: { parameter_bounds: bounds } } } });
  try {
    await post("walkthrough-req1", team({ mass_kg: [0.1, 0.3], friction: [0.4, 0.6] }));
    let stored = await post("walkthrough-req1", team({ mass_kg: [0.1, 0.3] }));
    expect(stored.agent_execution_offer.team_evaluation.contract.scored.parameter_bounds).toEqual({ mass_kg: [0.1, 0.3] });
    stored = await post("walkthrough-req1-2", {});
    expect(stored.agent_execution_offer).toMatchObject({ capture_id: "walkthrough-req1-2", episode_count: 50 });
    expect(stored.agent_execution_offer).not.toHaveProperty("team_evaluation");
    expect(stored.agent_execution_offer).not.toHaveProperty("policy_execution_profiles");
    const { agent_execution_offer: _offer, ...rest } = stored;
    expect(rest).toEqual(job);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
