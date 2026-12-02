// @vitest-environment node
/**
 * What a model lane holds against the job's one $40 cap before its call (`server/utils/jobLaneSpend.ts`): the most the
 * call can cost on every model it may reach, a "no funds" switch and Anthropic's in-request fallback included; the
 * per-run cap for a lane that may send correction rounds; and a hold taken, refused at the cap, and settled.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});

const JOB = "job-lanes-1";
const lanes = () => [...state.docs.entries()].filter(([key]) => key.startsWith(`inboundRequests/${JOB}/modelLaneReservations/`))
  .map(([, value]) => value as Record<string, any>);

beforeEach(() => {
  state.docs.clear();
  vi.stubEnv("OPENAI_API_KEY", "offline-fixture"); vi.stubEnv("OPENAI_BASE_URL", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "offline-fixture"); vi.stubEnv("ANTHROPIC_BASE_URL", "");
  vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
  vi.stubEnv("BLUEPRINT_OPENAI_AGENT_MAX_INFERENCE_COST_USD", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("the most a lane's call can cost", () => {
  it("prices the provider a switch after \"no funds\" may go to for a job under a later Privacy version", async () => {
    const { laneModels } = await import("../utils/jobLaneSpend");
    const { getStructuredProviderOrder } = await import("../agents/provider-config");
    // The strictest table alone names OpenAI only; a job started under 2026-11-13.1 may switch to Anthropic.
    expect(getStructuredProviderOrder("site_task_follow_up")).toEqual(["openai_responses"]);
    expect(getStructuredProviderOrder("site_task_follow_up", "2026-11-13.1")).toContain("anthropic_agent_sdk");
    expect(await laneModels("site_task_follow_up")).toEqual({ openai_responses: "gpt-6-luna", anthropic_agent_sdk: "claude-haiku-5-5" });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await laneModels("site_task_follow_up")).toEqual({ openai_responses: "gpt-6-luna" });
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(await laneModels("site_task_follow_up")).toBeNull();
  });

  it("adds the fallback model Anthropic may move a request to, as the adapter reserves it", async () => {
    const { laneCallMaximumUsd } = await import("../utils/jobLaneSpend");
    const { anthropicWorstCaseRequestUsd } = await import("../utils/anthropicPricing");
    const tokens = 2_000 + 4_096;
    const opus = laneCallMaximumUsd({ promptBytes: 2_000, outputTokenCeiling: 600, inputTokenCeiling: 0,
      models: { anthropic_agent_sdk: "claude-opus-5-5" } });
    expect(opus).toBe(Math.ceil((anthropicWorstCaseRequestUsd("claude-opus-5-5", tokens, 600)!
      + anthropicWorstCaseRequestUsd("claude-opus-4-8", tokens, 600)!) * 1e6) / 1e6);
    // A model with no fallback is priced alone; one with no request shape is never sent.
    expect(laneCallMaximumUsd({ promptBytes: 2_000, outputTokenCeiling: 600, inputTokenCeiling: 0,
      models: { anthropic_agent_sdk: "claude-haiku-5-5" } }))
      .toBe(Math.ceil(anthropicWorstCaseRequestUsd("claude-haiku-5-5", tokens, 600)! * 1e6) / 1e6);
    expect(laneCallMaximumUsd({ promptBytes: 2_000, outputTokenCeiling: 600, inputTokenCeiling: 0,
      models: { anthropic_agent_sdk: "claude-unknown" } })).toBeNull();
  });

  it("holds at least what an adapter settles a request with no reported usage at: its input ceiling", async () => {
    // A review of PR #1438: a short prompt held $0.000875, and the OpenAI adapter settled the same request at its
    // input-ceiling reservation ($0.0103) when the answer carried no usage, so a job near $40 could end above it.
    const { laneCallMaximumUsd } = await import("../utils/jobLaneSpend");
    const { getAgentMaxInputTokens } = await import("../agents/provider-config");
    const { worstCaseOpenAIReservationUsd } = await import("../utils/openaiPromptCache");
    const { anthropicWorstCaseRequestUsd } = await import("../utils/anthropicPricing");
    for (const ceiling of [getAgentMaxInputTokens(), 300_000]) {   // the default, and one past OpenAI's long-context line
      const held = laneCallMaximumUsd({ promptBytes: 500, outputTokenCeiling: 600, inputTokenCeiling: ceiling,
        models: { openai_responses: "gpt-6-luna", anthropic_agent_sdk: "claude-haiku-5-5" } })!;
      for (const status of ["enabled", "disabled"] as const) {
        const policy = { status, economics: { stable_prefix_tokens: 2_048 } } as any;
        expect(held).toBeGreaterThanOrEqual(worstCaseOpenAIReservationUsd({ model: "gpt-6-luna", inputTokenCeiling: ceiling,
          maxOutputTokens: 600, policy }));
      }
      expect(held).toBeGreaterThanOrEqual(anthropicWorstCaseRequestUsd("claude-haiku-5-5", ceiling, 600)!);
    }
    // A prompt larger than the ceiling is held at its own size, as the Anthropic adapter reserves it.
    expect(laneCallMaximumUsd({ promptBytes: 200_000, outputTokenCeiling: 600, inputTokenCeiling: 100_000,
      models: { anthropic_agent_sdk: "claude-haiku-5-5" } }))
      .toBe(Math.ceil(anthropicWorstCaseRequestUsd("claude-haiku-5-5", 200_000 + 4_096, 600)! * 1e6) / 1e6);
  });

  // Owner, 2026-11-30: a job's description may run to 5,000 characters (`JOB_DESCRIPTION_MAX_LENGTH`). Every lane that
  // reads it holds a call at the adapters' input ceiling, which a 5,000-character description stays far below: the most a
  // pass is held at, and so each lane's limit per job under the $40 cap, is the same as for a one-line description. Only
  // what a pass is settled at grows with the text.
  it("holds a pass over a 5,000-character description at the same most as over one line", async () => {
    const { laneCallMaximumUsd } = await import("../utils/jobLaneSpend");
    const { getAgentMaxInputTokens, getTaskModelByProvider } = await import("../agents/provider-config");
    const { freeTextRedactionTask } = await import("../agents/tasks/free-text-redaction");
    const { jobSummaryLineTask } = await import("../agents/tasks/job-summary-line");
    const { JOB_DESCRIPTION_MAX_LENGTH } = await import("../../client/src/lib/jobDescriptionLimit");
    const long = "Stack each 12 kg carton onto the pallet, labels out. ".repeat(100).slice(0, JOB_DESCRIPTION_MAX_LENGTH);
    expect(long).toHaveLength(5000);
    const held = (prompt: string, outputTokenCeiling: number) => laneCallMaximumUsd({ promptBytes: Buffer.byteLength(prompt, "utf8"),
      outputTokenCeiling, inputTokenCeiling: getAgentMaxInputTokens(),
      models: { openai_responses: getTaskModelByProvider("free_text_redaction").openai_responses } });
    for (const text of ["Stack each carton onto the pallet.", long]) {
      // The name check, on the lane's default model: $0.0129 at most, whatever the description's length.
      expect(held(freeTextRedactionTask.build_prompt({ writer: "site", text }), 800)).toBe(0.0129);
      expect(held(jobSummaryLineTask.build_prompt({ text }), jobSummaryLineTask.max_output_tokens_ceiling ?? 800))
        .toBe(held(jobSummaryLineTask.build_prompt({ text: "Stack each carton onto the pallet." }), jobSummaryLineTask.max_output_tokens_ceiling ?? 800));
    }
    // Even a description whose every character is written out by the prompt's JSON (\u00XX) stays under the ceiling.
    expect(Buffer.byteLength(freeTextRedactionTask.build_prompt({ writer: "site", text: "\u0001".repeat(JOB_DESCRIPTION_MAX_LENGTH) }), "utf8") + 4_096)
      .toBeLessThan(getAgentMaxInputTokens());
  });

  it("holds a one-request lane at one request's bound, two when it can switch, and a lane with correction rounds at the per-run cap", async () => {
    const { laneCallMaximumUsd, laneModels, laneRunMaximumUsd } = await import("../utils/jobLaneSpend");
    const { getAgentMaxInputTokens } = await import("../agents/provider-config");
    const models = (await laneModels("site_task_follow_up"))!;
    const twoRequests = (call: number | null) => Math.ceil(call! * 2 * 1e6) / 1e6;
    // OpenAI and Anthropic both reachable: an outage may move the run after its first request was charged (a timeout),
    // so the hold covers that request and the switched one.
    expect(Object.keys(models)).toEqual(["openai_responses", "anthropic_agent_sdk"]);
    expect(await laneRunMaximumUsd("site_task_follow_up", 3_000))
      .toBe(twoRequests(laneCallMaximumUsd({ promptBytes: 3_000, outputTokenCeiling: 600, inputTokenCeiling: getAgentMaxInputTokens(), models })));
    expect(await laneRunMaximumUsd("site_task_follow_up", 3_000)).toBeLessThan(0.05);
    // A deployment's own input ceiling moves the hold with it, as it moves the adapters' reservation.
    vi.stubEnv("BLUEPRINT_OPENAI_AGENT_MAX_INPUT_TOKENS", "200000");
    expect(await laneRunMaximumUsd("site_task_follow_up", 3_000))
      .toBe(twoRequests(laneCallMaximumUsd({ promptBytes: 3_000, outputTokenCeiling: 600, inputTokenCeiling: 200_000, models })));
    vi.stubEnv("BLUEPRINT_OPENAI_AGENT_MAX_INPUT_TOKENS", "");
    // One provider only: nowhere to switch to, one request.
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await laneRunMaximumUsd("site_task_follow_up", 3_000)).toBe(laneCallMaximumUsd({ promptBytes: 3_000,
      outputTokenCeiling: 600, inputTokenCeiling: getAgentMaxInputTokens(), models: { openai_responses: models.openai_responses } }));
    vi.stubEnv("ANTHROPIC_API_KEY", "offline-fixture");
    // No own output ceiling and up to five corrections: every adapter it may reach refuses a request past $5 a run.
    expect(await laneRunMaximumUsd("robot_fit_ranking", 3_000)).toBe(5);
    // The brief reading (finding M1): its own ceiling and no correction round, so one call is held, not the $5 cap.
    const { siteTaskBriefReadingTask } = await import("../agents/tasks/site-task-brief-reading");
    expect(siteTaskBriefReadingTask).toMatchObject({ max_output_tokens_ceiling: 6_000, max_output_corrections: 0 });
    const briefModels = (await laneModels("site_task_brief_reading"))!;
    expect(await laneRunMaximumUsd("site_task_brief_reading", 3_000)).toBe(twoRequests(laneCallMaximumUsd({ promptBytes: 3_000,
      outputTokenCeiling: 6_000, inputTokenCeiling: getAgentMaxInputTokens(), models: briefModels })));
    expect(await laneRunMaximumUsd("site_task_brief_reading", 3_000)).toBeLessThan(0.1);
    vi.stubEnv("BLUEPRINT_OPENAI_AGENT_MAX_INFERENCE_COST_USD", "2.5");
    expect(await laneRunMaximumUsd("robot_fit_ranking", 3_000)).toBe(2.5);
    vi.stubEnv("OPENAI_API_KEY", ""); vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await laneRunMaximumUsd("robot_fit_ranking", 3_000)).toBeNull();
    expect(await laneRunMaximumUsd("robot_fit_ranking", 3_000, { scripted: true })).toBe(2.5);
  });
});

describe("a hold taken outside any other transaction", () => {
  it("holds a call that fits, refuses one the job's cap leaves no room for, and writes nothing then", async () => {
    const { holdJobLaneSpend } = await import("../utils/jobLaneSpend");
    expect(await holdJobLaneSpend(JOB, "site_task_follow_up", 0.002)).toEqual({ state: "no_job" });
    expect(await holdJobLaneSpend("a/b", "site_task_follow_up", 0.002)).toEqual({ state: "unavailable" });
    state.docs.set(`inboundRequests/${JOB}`, { requestId: JOB,
      website_preparation_reservations: { a: { admission: { maximum_cost_usd: 39.999 } } } });
    const held = await holdJobLaneSpend(JOB, "site_task_follow_up", 0.001);
    expect(held).toMatchObject({ state: "held", reservationId: expect.stringMatching(/^site_task_follow_up-/) });
    expect(lanes()).toEqual([expect.objectContaining({ lane: "site_task_follow_up", request_id: JOB,
      admission: expect.objectContaining({ maximum_cost_usd: 0.001 }) })]);
    // The job's every ledger counted, this hold included: nothing is left.
    expect(await holdJobLaneSpend(JOB, "robot_fit_ranking", 0.000001)).toEqual({ state: "cap" });
    expect(lanes()).toHaveLength(1);
  });

  it("settles at the cost the run reports, at 0 when no request was made, and whole when it cannot be told", async () => {
    const { holdJobLaneSpend, settleJobLaneRun } = await import("../utils/jobLaneSpend");
    state.docs.set(`inboundRequests/${JOB}`, { requestId: JOB });
    const row = async (artifacts: Record<string, unknown> | null) => {
      const held = await holdJobLaneSpend(JOB, "robot_fit_ranking", 5);
      if (held.state !== "held") throw new Error(held.state);
      await settleJobLaneRun(JOB, held.reservationId, artifacts === null ? null : { artifacts });
      return state.docs.get(`inboundRequests/${JOB}/modelLaneReservations/${held.reservationId}`) as Record<string, any>;
    };
    expect((await row({ inference_reservation: { reconciled_cost_usd: 0.0123 } })).settlement)
      .toMatchObject({ actual_cost_usd: 0.0123, basis: "reported_usage" });
    expect((await row({ inference_not_invoked: true })).settlement).toMatchObject({ actual_cost_usd: 0, basis: "no_provider_request" });
    expect((await row(null)).settlement).toMatchObject({ actual_cost_usd: 5, basis: "unknown_counts_in_full" });
    expect((await row({})).settlement).toMatchObject({ actual_cost_usd: 5, basis: "unknown_counts_in_full" });
  });
});
