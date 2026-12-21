// @vitest-environment node
/**
 * The account's rolling spend stop reads counters, not runs (finding E1, 2026-12-02; `server/agents/spend-windows.ts`).
 *
 * Before, every model call read up to 1,000 run records whole (twice with a stop set), and one unreadable run refused
 * every lane. Now each run adds its spend once, to the minute it started in, and a check reads the same 25 hour
 * documents however many runs there are. The stop trips at the same thresholds as the read of the runs did, spend that
 * cannot be told still refuses, and a run whose cost cannot be told is counted at the per-run cap its adapters enforce.
 *
 * The store is the shared fake, counting every document it reads; the OpenAI adapter is a fake. Nothing is sent.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeFirestore, createFakeFirestoreState } from "./helpers/fake-firestore";

const runOpenAIResponsesTask = vi.hoisted(() => vi.fn());
// One store for the whole file: each test reloads the runtime's modules, never the store.
const state = createFakeFirestoreState();
const store = createFakeFirestore(state);
const fake = vi.hoisted(() => ({ store: null as unknown }));
fake.store = store;

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { FieldValue, Timestamp } = await import("firebase-admin/firestore");
  return { default: { firestore: { FieldValue, Timestamp } }, dbAdmin: fake.store, authAdmin: null, storageAdmin: null };
});
vi.mock("../agents/adapters/openai-responses", () => ({ runOpenAIResponsesTask }));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ranking = { kind: "robot_fit_ranking", input: { candidates: [], job: { summary: "move totes", instruction: null,
  rated: false, notRatedReason: null, needs: [], requirements: [], unknowns: [], forms: [], serviceArea: null } } };

/** One request with its usage priced at `costUsd`, as the OpenAI adapter reports it. */
const priced = (task: { provider: string; runtime: string; model: string }, costUsd: number) => ({
  status: "completed", provider: task.provider, runtime: task.runtime, model: task.model, tool_mode: "api",
  output: { ranked: [] }, raw_output_text: "{}", requires_human_review: false, requires_approval: false,
  artifacts: { usage_samples: [{ estimated_total_cost_usd: costUsd }], known_usage_subtotals: { estimated_total_cost_usd: costUsd },
    usage: { calls: 1, prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100, cached_tokens: 0, cache_write_tokens: 0,
      uncached_input_cost_usd: costUsd, cache_write_cost_usd: 0, cached_read_cost_usd: 0, output_cost_usd: 0,
      estimated_total_cost_usd: costUsd, estimated_cost_without_caching_usd: costUsd, estimated_savings_usd: 0 },
    inference_reservation: { reconciled_cost_usd: costUsd, known_reported_cost_usd: costUsd, unknown_usage_reserved_cost_usd: 0,
      projected_max_cost_per_call_usd: 0.0103, reconciled_cost_status: "reported_usage_pricing_estimate" } },
});
/** A request whose usage never came back, kept at its reservation (`reserved_unknown`). */
const reserved = (task: { provider: string; runtime: string; model: string }, reservationUsd: number) => ({
  ...priced(task, 0), status: "failed", error: "openai_provider_request_failed",
  artifacts: { usage_samples: [{ estimated_total_cost_usd: null }], known_usage_subtotals: {},
    usage: { calls: 1, prompt_tokens: null, completion_tokens: null, estimated_total_cost_usd: null },
    inference_reservation: { reconciled_cost_usd: reservationUsd, known_reported_cost_usd: null, unknown_usage_reserved_cost_usd: reservationUsd,
      projected_max_cost_per_call_usd: reservationUsd, reconciled_cost_status: "includes_worst_case_reservations" } },
});

const run = async () => (await import("../agents/runtime")).runAgentTask(ranking as never, { dispatchQueuedOnFinish: false });
const spendWindows = () => import("../agents/spend-windows");
/** Counting began long enough ago that the counters stand alone. */
const countedSince = (ms: number) => state.docs.set("agentSpendWindows/counting_since", { started_at_ms: ms });
/** A run saved by the runtime before the counters, priced, `minutesAgo` old. */
const storedRun = (id: string, minutesAgo: number, costUsd: number) => state.docs.set(`agentRuns/${id}`, {
  id, task_kind: "robot_fit_ranking", provider: "openai_responses", model: "gpt-6-luna", status: "completed",
  artifacts: { cost_usd: costUsd }, created_at: {},
  metadata: { cost_telemetry: { created_at_ms: Date.now() - minutesAgo * MINUTE, cost_estimate_usd: costUsd } } });
const readsOf = async <T>(work: () => Promise<T>) => {
  const before = state.reads ?? 0;
  const value = await work();
  return { value, reads: (state.reads ?? 0) - before };
};

beforeEach(async () => {
  for (const key of ["BLUEPRINT_STRUCTURED_AUTOMATION_PROVIDER", "BLUEPRINT_STRUCTURED_AUTOMATION_FALLBACK_PROVIDER",
    "BLUEPRINT_STRUCTURED_AUTOMATION_PROVIDERS", "BLUEPRINT_ROBOT_FIT_RANKING_PROVIDERS", "BLUEPRINT_ROBOT_FIT_RANKING_PROVIDER",
    "OPENAI_ROBOT_FIT_RANKING_MODEL", "OPENAI_DEFAULT_MODEL", "OPENAI_BASE_URL", "ANTHROPIC_API_KEY", "ACP_HARNESS_URL",
    "OPENCLAW_BASE_URL", "BLUEPRINT_OPENAI_AGENT_MAX_INFERENCE_COST_USD", "BLUEPRINT_AGENT_COST_WARN_15M_USD",
    "BLUEPRINT_AGENT_COST_WARN_HOUR_USD", "BLUEPRINT_AGENT_COST_WARN_DAY_USD", "BLUEPRINT_AGENT_COST_STOP_15M_USD",
    "BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "BLUEPRINT_AGENT_COST_STOP_DAY_USD"]) {
    vi.stubEnv(key, "");
  }
  vi.stubEnv("OPENAI_API_KEY", "offline-fixture");
  vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
  vi.resetModules();
  (await spendWindows()).resetSpendWindowsStateForTests();
  state.docs.clear();
  state.reads = 0;
  runOpenAIResponsesTask.mockImplementation(async (task) => priced(task, 0.0005));
});
afterEach(() => {
  runOpenAIResponsesTask.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("reads per model call", () => {
  it("are the same few documents with 1,500 runs stored as with none", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "1000");
    countedSince(Date.now() - 2 * DAY);
    await run();   // the first run of a process creates nothing more than the next does
    const empty = await readsOf(run);
    for (let index = 0; index < 1_500; index++) storedRun(`r-${index}`, index % 600, 0.0005);
    const full = await readsOf(run);
    expect(full.value.status).toBe("completed");
    expect(full.reads).toBe(empty.reads);
    // Two checks of 25 hour documents (before the call and for the run's record), and the run's own writes.
    expect(full.reads).toBeLessThan(80);
    console.info(`[E1] reads per model call, counters: ${full.reads} with 1,500 runs stored, ${empty.reads} with none`);
  });

  it("read the recent runs too during the change over, and stop once the counters cover a day and an hour", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "1000");
    for (let index = 0; index < 1_500; index++) storedRun(`r-${index}`, index % 600, 0.0005);
    const changeOver = await readsOf(run);
    expect(changeOver.reads).toBeGreaterThan(2_000);
    const { SPEND_CHANGE_OVER_MS } = await spendWindows();
    // Counting began with that run; once a day and an hour have passed the runs are no longer read.
    const since = state.docs.get("agentSpendWindows/counting_since") as { started_at_ms: number };
    expect(since.started_at_ms).toBeLessThanOrEqual(Date.now());
    countedSince(Date.now() - SPEND_CHANGE_OVER_MS - MINUTE);
    const after = await readsOf(run);
    expect(after.reads).toBeLessThan(80);
    console.info(`[E1] reads per model call with 1,500 runs stored: ${changeOver.reads} reading the runs, ${after.reads} from the counters`);
  });
});

describe("the cost stop", () => {
  beforeEach(() => countedSince(Date.now() - 2 * DAY));

  it("trips at the same threshold as the read of the runs, and the read of the runs agrees", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "5");
    runOpenAIResponsesTask.mockImplementation(async (task) => priced(task, 3));
    expect((await run()).status).toBe("completed");
    expect((await run()).status).toBe("completed");   // $3 before it: under $5
    const third = await run();                          // $6 before it
    expect(third).toMatchObject({ status: "failed", error: "Agent runtime cost stop threshold reached for lastHour: $6.0000." });
    // No provider was asked, so a job's hold for this run is given back.
    expect(third.artifacts).toMatchObject({ inference_not_invoked: true });
    expect((await import("../utils/jobLaneSpend")).runCostUsd(third)).toBe(0);
    expect(runOpenAIResponsesTask).toHaveBeenCalledTimes(2);
    // The runs as stored, summarised the old way, reach the same verdict on the same spend.
    const { summarizeRollingAgentSpend } = await import("../utils/agentCostTelemetry");
    const runs = [...state.docs.entries()].filter(([key]) => key.startsWith("agentRuns/"))
      .map(([key, value]) => ({ ...(value as Record<string, unknown>), id: key.slice("agentRuns/".length) }));
    const old = summarizeRollingAgentSpend(runs as never, { stopUsd: { lastHour: 5 } }).windows.lastHour;
    expect(old).toMatchObject({ cost_usd: 6, status: "stop" });
    expect(third.artifacts?.cost_guardrail).toMatchObject({ stopped_window: "lastHour", stopped_cost_usd: 6,
      windows: { lastHour: { cost_usd: 6, runs: 2, status: "stop" } } });
  });

  it("counts a run in the windows its start falls in, as the read of the runs did", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_15M_USD", "5");
    const { recordRunSpend } = await spendWindows();
    const entry = (minutesAgo: number) => ({ startedAtMs: Date.now() - minutesAgo * MINUTE, spendUsd: 6, promptTokens: 1,
      completionTokens: 1, cachedTokens: 0 });
    await recordRunSpend(entry(20));
    expect((await run()).status).toBe("completed");   // 20 minutes ago: in the hour and the day, not the 15 minutes
    await recordRunSpend(entry(10));
    // $6 ten minutes ago and the $0.0005 run just made.
    expect(await run()).toMatchObject({ status: "failed", error: "Agent runtime cost stop threshold reached for last15m: $6.0005." });
    const { readSpendWindows } = await spendWindows();
    const { windows } = await readSpendWindows();
    expect(windows.last15m.cost_usd).toBe(6.0005);
    expect(windows.lastHour.cost_usd).toBeCloseTo(12.0005, 9);
    // A run older than the day is in no window.
    expect((await readSpendWindows(Date.now() + DAY + HOUR)).windows.lastDay.cost_usd).toBe(0);
  });

  it("warns at the WARN thresholds without stopping, as before", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_WARN_HOUR_USD", "1");
    runOpenAIResponsesTask.mockImplementation(async (task) => priced(task, 2));
    await run();
    const second = await run();
    expect(second.status).toBe("completed");
    const guardrails = [...state.docs.entries()].filter(([key]) => key.startsWith("agentRuns/"))
      .map(([, value]) => (value as { metadata?: { cost_guardrail?: { windows: { lastHour: { cost_usd: number } } } } }).metadata?.cost_guardrail)
      .sort((left, right) => (left?.windows.lastHour.cost_usd ?? 0) - (right?.windows.lastHour.cost_usd ?? 0));
    expect(guardrails.at(-1)).toMatchObject({ counted_from: "spend_counters",
      windows: { lastHour: { status: "warn", cost_usd: 4 } } });
  });

  it("counts a run whose usage never came back at its reservation, as its cost record does", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "1000");
    runOpenAIResponsesTask.mockImplementation(async (task) => reserved(task, 0.0103));
    await run();
    const { readSpendWindows } = await spendWindows();
    expect((await readSpendWindows()).windows.lastHour).toMatchObject({ cost_usd: 0.0103, runs: 1, unknown_runs: 0 });
  });

  it("counts a run that threw at the per-run cap, where the read of the runs refused every lane", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "4");
    runOpenAIResponsesTask.mockRejectedValueOnce(new Error("adapter fixture failure"));
    expect((await run()).status).toBe("failed");
    const { readSpendWindows } = await spendWindows();
    expect((await readSpendWindows()).windows.lastHour).toMatchObject({ cost_usd: 5, unknown_runs: 0 });
    expect(await run()).toMatchObject({ status: "failed", error: "Agent runtime cost stop threshold reached for lastHour: $5.0000." });
    expect(runOpenAIResponsesTask).toHaveBeenCalledTimes(1);
    // Under a higher stop the same record refuses nothing.
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "10");
    expect((await run()).status).toBe("completed");
  });
});

describe("spend that cannot be told", () => {
  beforeEach(() => countedSince(Date.now() - 2 * DAY));

  it("refuses every window with a stop threshold that holds it, until the run is older than the window", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "1000");
    const { recordRunSpend } = await spendWindows();
    await recordRunSpend({ startedAtMs: Date.now() - 5 * MINUTE, spendUsd: null, promptTokens: null, completionTokens: null,
      cachedTokens: null });
    const refused = await run();
    expect(refused).toMatchObject({ status: "failed",
      error: "agent_spend_unknown: lastHour holds 1 run whose spend could not be told",
      artifacts: { inference_not_invoked: true, cost_evidence_unavailable: true } });
    expect(runOpenAIResponsesTask).not.toHaveBeenCalled();
    // Older than the hour: the hour's spend is known again.
    state.docs.clear();
    countedSince(Date.now() - 2 * DAY);
    await recordRunSpend({ startedAtMs: Date.now() - 2 * HOUR, spendUsd: null, promptTokens: null, completionTokens: null,
      cachedTokens: null });
    expect((await run()).status).toBe("completed");
    // But a day's stop still refuses while it is inside the day.
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_DAY_USD", "1000");
    expect((await run()).error).toBe("agent_spend_unknown: lastDay holds 1 run whose spend could not be told");
  });

  it("refuses when a counter cannot be read, or the counters cannot be read at all", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "1000");
    const hourId = new Date(Math.floor(Date.now() / HOUR) * HOUR).toISOString().slice(0, 13);
    state.docs.set(`agentSpendWindows/${hourId}`, { minutes: { "00": { nano_usd: "lots", runs: 1 } } });
    expect((await run()).error).toMatch(/^agent_spend_unknown: /);
    state.docs.delete(`agentSpendWindows/${hourId}`);
    const collection = store.collection.bind(store);
    vi.spyOn(store, "collection").mockImplementation((name: string) => name === "agentSpendWindows"
      ? { doc: () => ({ get: async () => { throw new Error("unavailable"); } }) } : collection(name));
    expect(await run()).toMatchObject({ status: "failed", error: "agent_spend_evidence_unavailable" });
    expect(runOpenAIResponsesTask).not.toHaveBeenCalled();
  });

  it("keeps a count it could not write on this instance, and writes it with the next run", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "5");
    runOpenAIResponsesTask.mockImplementation(async (task) => priced(task, 3));
    const collection = store.collection.bind(store);
    const spy = vi.spyOn(store, "collection").mockImplementation((name: string) => {
      const real = collection(name);
      return name !== "agentSpendWindows" ? real : { ...real, doc: (id: string) => ({ ...real.doc(id),
        set: async () => { throw new Error("unavailable"); } }) };
    });
    await run();
    const { readSpendWindows } = await spendWindows();
    expect((await readSpendWindows()).windows.lastHour.cost_usd).toBe(3);
    spy.mockRestore();
    await run();
    const counters = [...state.docs.entries()].filter(([key]) => key.startsWith("agentSpendWindows/20"));
    expect(counters).toHaveLength(1);
    const minutes = Object.values((counters[0][1] as { minutes: Record<string, { nano_usd: number }> }).minutes);
    expect(minutes.reduce((sum, minute) => sum + minute.nano_usd, 0)).toBe(6_000_000_000);
    expect((await readSpendWindows()).windows.lastHour.cost_usd).toBe(6);
  });
});

describe("the change over", () => {
  it("takes the larger of the counters and the recent runs until the counters cover a day and an hour", async () => {
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "5");
    // Spent before the counters existed.
    storedRun("before-counters", 10, 6);
    expect(await run()).toMatchObject({ status: "failed", error: "Agent runtime cost stop threshold reached for lastHour: $6.0000." });
    // An unreadable run still refuses while the runs are read.
    state.docs.set("agentRuns/incomplete", { task_kind: "robot_fit_ranking", status: "failed", agent_accounting_incomplete: true,
      created_at: {}, metadata: { cost_telemetry: { created_at_ms: Date.now() - MINUTE, cost_estimate_usd: 0 } } });
    vi.stubEnv("BLUEPRINT_AGENT_COST_STOP_HOUR_USD", "100");
    expect((await run()).error).toBe("agent_usage_evidence_unavailable: agentRuns/incomplete");
    // Once the counters cover a day and an hour, neither is read.
    countedSince(Date.now() - 2 * DAY);
    expect((await run()).status).toBe("completed");
  });
});
