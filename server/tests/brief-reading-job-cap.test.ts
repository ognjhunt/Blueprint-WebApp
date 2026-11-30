// @vitest-environment node
/**
 * Finding K-08 (owner, 2026-11-29): the brief-reading pass (`site_task_brief_reading`, `siteTaskBriefReading.ts`) is a
 * paid model call on a job's words, so it is held against the job's one cap before it starts, as the name check and the
 * follow-up picker are (`jobLaneSpend.ts`): a job at its cap, or an id with no job, starts no call and holds nothing, and
 * a call that fits is held first and settled at the cost the run reports. OFFLINE: the runtime is a fake.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runAgentTask = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => new Map<string, Map<string, any>>());
vi.mock("../agents/runtime", () => ({ runAgentTask }));
vi.mock("../config/env", async (importOriginal) => ({
  ...await importOriginal<typeof import("../config/env")>(), isSiteTaskBriefReadingEnabled: () => true }));
vi.mock("../utils/siteTaskBrief", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/siteTaskBrief")>(), mergeBriefProposals: vi.fn(async () => undefined) }));
vi.mock("../../client/src/lib/firebaseAdmin", () => {
  const coll = (name: string) => { if (!store.has(name)) store.set(name, new Map()); return store.get(name)!; };
  const doc = (name: string, id: string): any => ({
    id, path: `${name}/${id}`,
    async get() { const d = coll(name).get(id); return { exists: d !== undefined, id, data: () => d }; },
    async set(value: any, options?: { merge?: boolean }) {
      coll(name).set(id, options?.merge ? { ...(coll(name).get(id) || {}), ...value } : value);
    },
    collection: (sub: string) => ({ doc: (subId: string) => doc(`${name}/${id}/${sub}`, subId), ...query(`${name}/${id}/${sub}`) }),
  });
  const query = (name: string): any => ({
    where: () => query(name), orderBy: () => query(name), limit: () => query(name), startAfter: () => query(name),
    async get() {
      const docs = [...coll(name).entries()].map(([id, d]) => ({ id, data: () => d, ref: doc(name, id) }));
      return { docs, size: docs.length, empty: !docs.length };
    },
  });
  const db = {
    collection: (name: string) => ({ doc: (id: string) => doc(name, id), ...query(name) }),
    async runTransaction(fn: any) { return fn({ get: (ref: any) => ref.get(), set: (ref: any, v: any, o: any) => ref.set(v, o) }); },
  };
  return { default: {}, dbAdmin: db, storageAdmin: null };
});

const holds = (id = "req-read") => [...(store.get(`inboundRequests/${id}/modelLaneReservations`)?.values() ?? [])];
const read = async (requestId = "req-read") => (await import("../utils/siteTaskBriefReading"))
  .readBriefFromDescription({ requestId, taskStatement: "Stack the cartons from the conveyor onto the pallet." });

// A provider that may receive the site's words is configured; without one no call is admitted.
beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "offline-fixture"); vi.stubEnv("OPENAI_BASE_URL", "");
  store.clear();
  store.set("inboundRequests", new Map([["req-read", { requestId: "req-read" }]]));
});
afterEach(() => { runAgentTask.mockReset(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("the brief-reading pass and the job's one cap", () => {
  it("makes no paid call for a job at its cap, or for an id with no job: nothing held", async () => {
    store.set("inboundRequests", new Map([["req-read", { requestId: "req-read",
      website_preparation_reservations: { a: { admission: { maximum_cost_usd: 40 } } } }]]));
    expect(await read()).toBe(false);
    expect(await read("req-unknown")).toBe(false);
    expect(runAgentTask).not.toHaveBeenCalled();
    expect(holds()).toEqual([]);
    expect(store.get("inboundRequests/req-unknown/modelLaneReservations")).toBeUndefined();
  });

  it("holds the call before it starts, settles it at the cost the run reports, and the job's spend counts it", async () => {
    let heldDuringCall: Array<Record<string, any>> = [];
    runAgentTask.mockImplementation(async () => {
      heldDuringCall = holds().map(row => ({ ...row }));
      return { status: "completed", output: { proposals: [] }, artifacts: { inference_reservation: { reconciled_cost_usd: 0.0009 } } };
    });
    expect(await read()).toBe(true);
    expect(runAgentTask).toHaveBeenCalledTimes(1);
    expect(runAgentTask.mock.calls[0][0]).toMatchObject({ kind: "site_task_brief_reading" });
    expect(heldDuringCall).toEqual([expect.objectContaining({ lane: "site_task_brief_reading", request_id: "req-read" })]);
    expect(heldDuringCall[0]).not.toHaveProperty("settlement");
    expect(heldDuringCall[0].admission.maximum_cost_usd).toBeGreaterThan(0);
    await vi.waitFor(() => expect(holds()[0].settlement).toMatchObject({ actual_cost_usd: 0.0009, basis: "reported_usage" }));
    const { dbAdmin } = await import("../../client/src/lib/firebaseAdmin");
    const { transactionJobLedgerReader, websiteJobSpend } = await import("../utils/websiteJobCeiling");
    const spend = await websiteJobSpend({ record: store.get("inboundRequests")!.get("req-read"),
      reader: transactionJobLedgerReader(dbAdmin!, { get: (ref: any) => ref.get() }, "req-read") });
    expect(spend).toMatchObject({ model_lane_micros: 900, total_micros: 900 });
  });

  it("keeps a failed or thrown run's hold settled: the reported cost, or the whole hold when it cannot be told", async () => {
    runAgentTask.mockResolvedValueOnce({ status: "failed", error: "fixture", artifacts: { inference_not_invoked: true } });
    expect(await read()).toBe(false);
    await vi.waitFor(() => expect(holds()[0]?.settlement).toMatchObject({ actual_cost_usd: 0, basis: "no_provider_request" }));
    runAgentTask.mockRejectedValueOnce(new Error("agent_run_check_unavailable"));
    await expect(read()).rejects.toThrow("agent_run_check_unavailable");
    await vi.waitFor(() => expect(holds()[1]?.settlement).toMatchObject({ basis: "unknown_counts_in_full" }));
  });
});
