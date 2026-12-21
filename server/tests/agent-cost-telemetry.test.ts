// @vitest-environment node
import { describe, expect, it } from "vitest";
import { projectAgentEvidence } from "../agents/private-evidence";

import {
  extractAgentCostTelemetry,
  summarizeAgentCostTelemetry,
  summarizeAgentCostWaste,
  summarizeRollingAgentSpend,
} from "../utils/agentCostTelemetry";

describe("agent cost telemetry", () => {
  it("prices GPT-5.6 writes and reads by cache family and detects orphan writes", () => {
    const cachePolicy = {
      status: "enabled",
      family: "task_aware_robot_placement_proposal",
      contract_version: "robot-placement-proposal-v2",
      stable_prefix_digest: `sha256:${"a".repeat(64)}`,
      privacy_scope: "task_evaluation_rights_admitted",
      processing_region: "default",
      decision_reason: "expected_cached_cost_lower",
      economics: { stable_prefix_tokens: 1_200 },
    };
    const runs = [
      {
        id: "sol-write",
        task_kind: "task_aware_robot_placement_proposal",
        provider: "openai",
        model: "gpt-5.6-sol",
        artifacts: {
          route: "pipeline_openai_responses",
          cache_family: cachePolicy.family,
          prompt_contract_version: cachePolicy.contract_version,
          cache_decision: "reusable",
          cache_key_digest: `sha256:${"b".repeat(64)}`,
          cache_policy: cachePolicy,
          usage: {
            input_tokens: 2_000,
            output_tokens: 20,
            input_tokens_details: { cached_tokens: 0, cache_write_tokens: 1_200 },
            output_tokens_details: { reasoning_tokens: 5 },
          },
        },
      },
      {
        id: "sol-read",
        task_kind: "task_aware_robot_placement_proposal",
        provider: "openai",
        model: "gpt-5.6-sol",
        artifacts: {
          route: "pipeline_openai_responses",
          cache_family: cachePolicy.family,
          prompt_contract_version: cachePolicy.contract_version,
          cache_decision: "reusable",
          cache_key_digest: `sha256:${"b".repeat(64)}`,
          cache_policy: cachePolicy,
          usage: {
            input_tokens: 2_000,
            output_tokens: 20,
            input_tokens_details: { cached_tokens: 1_200, cache_write_tokens: 0 },
            output_tokens_details: { reasoning_tokens: 5 },
          },
        },
      },
      {
        id: "orphan-write",
        task_kind: "orphan_family",
        provider: "openai",
        model: "gpt-5.6-sol",
        artifacts: {
          cache_family: "orphan_family",
          prompt_contract_version: "orphan-v1",
          cache_decision: "reusable",
          cache_key_digest: `sha256:${"c".repeat(64)}`,
          cache_policy: { ...cachePolicy, family: "orphan_family", contract_version: "orphan-v1" },
          usage: {
            input_tokens: 1_500,
            output_tokens: 10,
            input_tokens_details: { cached_tokens: 0, cache_write_tokens: 1_100 },
          },
        },
      },
    ];

    const first = extractAgentCostTelemetry(runs[0]);
    const second = extractAgentCostTelemetry(runs[1]);
    expect(first).toMatchObject({
      uncached_input_tokens: 800,
      cache_write_cost_usd: 0.006,
      cached_read_cost_usd: 0,
      cost_estimate_usd: 0.0096,
    });
    expect(second).toMatchObject({
      uncached_input_tokens: 800,
      cache_write_cost_usd: 0,
      cached_read_cost_usd: 0.00048,
      cost_estimate_usd: 0.00408,
    });
    const summary = summarizeAgentCostWaste(runs);
    expect(summary.totals).toMatchObject({
      cache_write_tokens: 2_300,
      cached_tokens: 1_200,
      cache_families: 2,
      cache_families_with_writes_without_reads: 1,
    });
    expect(summary.signals).toEqual(expect.arrayContaining([
      expect.objectContaining({ signal: "CACHE_WRITE_WITHOUT_REUSE" }),
    ]));
  });

  it("uses retained per-call cost components instead of re-tiering aggregate usage", () => {
    const telemetry = extractAgentCostTelemetry({
      id: "three-short-sol-calls",
      task_kind: "operator_thread",
      provider: "openai",
      model: "gpt-5.6-sol",
      artifacts: {
        usage: {
          input_tokens: 300_000,
          output_tokens: 0,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
          uncached_input_cost_usd: 1.2,
          cache_write_cost_usd: 0,
          cached_read_cost_usd: 0,
          output_cost_usd: 0,
          estimated_total_cost_usd: 1.2,
          estimated_cost_without_caching_usd: 1.2,
          estimated_savings_usd: 0,
          cost_status: "model_pricing_estimate_not_official_billing",
        },
      },
    });

    expect(telemetry.cost_estimate_usd).toBe(1.2);
    expect(telemetry.uncached_input_cost_usd).toBe(1.2);
  });


  // History: stored runs of removed providers (they cannot be called) keep their cost.
  it("summarizes cache ratio and cost across direct DeepSeek and OpenRouter usage schemas (history)", () => {
    const summary = summarizeAgentCostTelemetry([
      {
        task_kind: "support_triage",
        provider: "deepseek_chat",
        model: "deepseek-v4-flash",
        artifacts: {
          route: "deepseek_official_direct",
          prompt_tokens: 100,
          completion_tokens: 20,
          prompt_cache_hit_tokens: 70,
          prompt_cache_miss_tokens: 30,
        },
      },
      {
        task_kind: "support_triage",
        provider: "deepseek_chat",
        model: "deepseek/deepseek-v4-flash",
        artifacts: {
          route: "deepseek_via_openrouter",
          openrouter_provider: "DeepSeek",
          prompt_tokens: 200,
          completion_tokens: 50,
          cached_tokens: 120,
          cache_write_tokens: 40,
          reasoning_tokens: 9,
          cost_usd: 0.004,
        },
      },
    ]);

    expect(summary.rows).toEqual([
      expect.objectContaining({
        task_kind: "support_triage",
        provider: "deepseek_chat",
        route: "deepseek_official_direct",
        model: "deepseek-v4-flash",
        calls: 1,
        prompt_tokens: 100,
        cached_tokens: 70,
        cache_hit_ratio: 0.7,
        cost_usd: 0,
      }),
      expect.objectContaining({
        task_kind: "support_triage",
        provider: "deepseek_chat",
        route: "deepseek_via_openrouter",
        model: "deepseek/deepseek-v4-flash",
        provider_route: "DeepSeek",
        calls: 1,
        prompt_tokens: 200,
        cached_tokens: 120,
        cache_write_tokens: 40,
        reasoning_tokens: 9,
        cache_hit_ratio: 0.6,
        cost_usd: 0.004,
      }),
    ]);
  });

  it("parses raw nested provider usage and identifies local waste signals", () => {
    const runs = [
      {
        id: "run-nested-usage",
        task_kind: "operator_thread",
        provider: "openai_responses",
        // A different model from the other runs, so it is its own summary row.
        model: "gpt-6.1-sol",
        artifacts: {
          route: "openai_responses",
          usage: {
            prompt_tokens: 1_000,
            completion_tokens: 100,
            total_tokens: 1_120,
            prompt_tokens_details: {
              cached_tokens: 250,
              cache_write_tokens: 50,
            },
            completion_tokens_details: {
              reasoning_tokens: 20,
            },
            cost: 0.02,
          },
        },
      },
      {
        id: "run-no-change",
        task_kind: "operator_thread",
        provider: "openai_responses",
        model: "gpt-6-luna",
        output: {
          movement: "no_change",
          summary: "No material movement since the previous check.",
        },
        artifacts: {
          prompt_tokens: 2_000,
          completion_tokens: 90,
          cached_tokens: 100,
          cost_usd: 0.03,
        },
      },
      {
        id: "run-duplicate-suppressed",
        task_kind: "operator_thread",
        provider: "openai_responses",
        model: "gpt-6-luna",
        status: "cancelled",
        metadata: {
          runtime_suppression: {
            reason: "duplicate_active_run",
            active_run_id: "run-no-change",
          },
        },
      },
    ];

    const summary = summarizeAgentCostTelemetry(runs);
    expect(summary.rows.find((row) => row.model === "gpt-6.1-sol")).toMatchObject({
      task_kind: "operator_thread",
      route: "openai_responses",
      prompt_tokens: 1_000,
      cached_tokens: 250,
      cache_write_tokens: 50,
      reasoning_tokens: 20,
      cache_hit_ratio: 0.25,
      cost_usd: 0.02,
    });

    const waste = summarizeAgentCostWaste(runs);
    expect(waste.totals).toMatchObject({
      runs: 3,
      prompt_tokens: 3_000,
      cached_tokens: 350,
    });
    expect(waste.signals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          signal: "low_cache_high_prompt",
          runs: 2,
          prompt_tokens: 3_000,
        }),
        expect.objectContaining({
          signal: "no_change_completed",
          runs: 1,
          prompt_tokens: 2_000,
        }),
        expect.objectContaining({
          signal: "duplicate_suppressed",
          runs: 1,
          prompt_tokens: 0,
        }),
      ]),
    );
    expect(waste.recommendations.join("\n")).toContain("Preserve high-quality routing");
    expect(waste.recommendations.join("\n")).toContain("cache");
    expect(waste.recommendations.join("\n")).toContain("no-change");
  });

  it("extracts request-level cost telemetry with issue id, upstream provider, and estimates", () => {
    const telemetry = extractAgentCostTelemetry({
      id: "run-1",
      session_id: "session-1",
      task_kind: "operator_thread",
      provider: "anthropic_agent_sdk",
      model: "claude-opus-5-5",
      metadata: {
        issue_id: "BLU-123",
        managedRuntime: {
          profileSnapshot: {
            key: "blueprint-chief-of-staff",
          },
        },
      },
      artifacts: {
        route: "anthropic_agent_sdk",
        upstream_provider: "Anthropic",
        prompt_tokens: 32_000,
        completion_tokens: 500,
        cached_tokens: 24_000,
        cache_write_tokens: 6_000,
        reasoning_tokens: 200,
      },
      created_at: "2026-05-05T16:00:00.000Z",
    });

    expect(telemetry).toMatchObject({
      run_id: "run-1",
      session_id: "session-1",
      issue_id: "BLU-123",
      agent_key: "blueprint-chief-of-staff",
      task_kind: "operator_thread",
      provider: "anthropic_agent_sdk",
      route: "anthropic_agent_sdk",
      model: "claude-opus-5-5",
      upstream_provider: "Anthropic",
      prompt_tokens: 32_000,
      completion_tokens: 500,
      cached_tokens: 24_000,
      cache_write_tokens: 6_000,
      reasoning_tokens: 200,
      cache_hit_ratio: 0.75,
      cost_usd: 0,
    });
    expect(telemetry.cost_estimate_usd).toBeGreaterThan(0);
    // 2,000 uncached x $4 + 6,000 written x $5 + 24,000 read x $0.20 + 500 out x $20, per million.
    expect(telemetry.cost_estimate_usd).toBeCloseTo(0.0528, 9);
  });

  it("prices Claude runs from the published list rows instead of the flat estimate", () => {
    const base = { id: "run-claude", session_id: null, task_kind: "preview_diagnosis", provider: "anthropic_agent_sdk",
      metadata: {}, created_at: "2026-11-13T00:00:00.000Z" };
    const top = extractAgentCostTelemetry({ ...base, model: "claude-opus-5-5", artifacts: {
      prompt_tokens: 32_000, completion_tokens: 500, cached_tokens: 24_000, cache_write_tokens: 6_000 } } as never);
    // 2,000 uncached x $4 + 6,000 written x $5 + 24,000 read x $0.20 + 500 out x $20, per million.
    expect(top.cost_estimate_usd).toBeCloseTo(0.0528, 9);
    expect(top.cost_status).toBe("model_pricing_estimate_not_official_billing");
    // Above a 100,000-token prompt the small model's rates are five times higher.
    const small = extractAgentCostTelemetry({ ...base, model: "claude-haiku-5-5", artifacts: {
      prompt_tokens: 200_000, completion_tokens: 1_000 } } as never);
    expect(small.cost_estimate_usd).toBeCloseTo(0.1025, 9);
    // One id is a prefix of another; the match is exact.
    const unknown = extractAgentCostTelemetry({ ...base, model: "claude-opus-5-5-custom", artifacts: {
      prompt_tokens: 1_000, completion_tokens: 0 } } as never);
    expect(unknown.cost_status).toBe("model_pricing_unknown");
  });

  it("never records a made-up price as complete for a model with no price row", () => {
    const run = (provider: string, model: string, at: string) => extractAgentCostTelemetry({ id: "run", provider, model,
      created_at: at, artifacts: { prompt_tokens: 200_000, completion_tokens: 10_000 } } as never);
    expect(run("openai_responses", "gpt-unlisted", "2026-12-21T00:00:00Z"))
      .toMatchObject({ cost_estimate_usd: null, conservative_spend_usd: null, spend_accounting_status: "unresolved",
        cost_status: "model_pricing_unknown" });
    // gpt-5.4-mini keeps its own flat line.
    expect(run("codex_local", "gpt-5.4-mini", "2026-12-21T00:00:00Z")).toMatchObject({ cost_estimate_usd: 0.063 });
    // The Gemini video model has a price, by the day of the run.
    expect(run("gemini_video", "gemini-3.8-flash", "2026-12-31T23:59:00Z").cost_estimate_usd).toBe(0.1875);
    expect(run("gemini_video", "gemini-3.8-flash", "2027-01-01T00:00:00Z").cost_estimate_usd).toBe(0.375);
  });

  it("summarizes rolling 15m/hour/day spend and classifies warn/stop thresholds", () => {
    const summary = summarizeRollingAgentSpend(
      [
        {
          id: "run-new",
          task_kind: "operator_thread",
          provider: "openai_responses",
          model: "gpt-6-luna",
          artifacts: { cost_usd: 0.04, prompt_tokens: 1000 },
          created_at: "2026-05-05T16:00:00.000Z",
        },
        {
          id: "run-hour",
          task_kind: "operator_thread",
          provider: "openai_responses",
          model: "gpt-6-luna",
          artifacts: { cost_usd: 0.03, prompt_tokens: 1000 },
          created_at: "2026-05-05T15:30:00.000Z",
        },
        {
          id: "run-day",
          task_kind: "support_triage",
          provider: "openai_responses",
          model: "gpt-6-luna",
          artifacts: { cost_usd: 0.2, prompt_tokens: 1000 },
          created_at: "2026-05-05T08:00:00.000Z",
        },
      ],
      {
        nowMs: Date.parse("2026-05-05T16:05:00.000Z"),
        warnUsd: { last15m: 0.03, lastHour: 0.06, lastDay: 0.25 },
        stopUsd: { last15m: 0.05, lastHour: 0.1, lastDay: 0.3 },
      },
    );

    expect(summary.windows.last15m).toMatchObject({ runs: 1, cost_usd: 0.04, status: "warn" });
    expect(summary.windows.lastHour).toMatchObject({ runs: 2, cost_usd: 0.07, status: "warn" });
    expect(summary.windows.lastDay).toMatchObject({ runs: 3, cost_usd: 0.27, status: "warn" });
    expect(summary.by_agent["operator_thread"].lastHour).toMatchObject({
      runs: 2,
      cost_usd: 0.07,
      status: "warn",
    });
  });
});


describe("offloaded agent cost accounting", () => {
  const now = Date.parse("2026-10-02T14:00:00Z");
  const original = () => ({ id: "accounting-run", session_id: "accounting-session", task_kind: "support_triage",
    provider: "openai", model: "gpt-6-luna", created_at: new Date(now).toISOString(),
    artifacts: { route: "openai_responses", usage: { input_tokens: 100000, output_tokens: 1000, cost_usd: 2 } }, logs: [],
    output: { summary: "x".repeat(600000) } });
  const compact = () => {
    const run = original(), telemetry = extractAgentCostTelemetry(run), sha256 = "a".repeat(64);
    return { ...run, artifacts: null, logs: null, output: null,
      metadata: { cost_telemetry: telemetry }, agent_evidence_accounting_sha256: sha256,
      agent_evidence_accounting_identity: { sha256, run_id: run.id, session_id: run.session_id, task_kind: run.task_kind,
        provider: run.provider, requested_model: run.model, resolved_model: telemetry.model },
      agent_evidence_ref: { version: 1, collection: "agentRuns", id: run.id, sha256, fields: ["output", "artifacts", "logs", "metadata"] } };
  };
  it("retains the exact $2 cost and $1 hourly STOP through an actual private projection", async () => {
    const run = original(), telemetry = extractAgentCostTelemetry(run), objects = new Map<string, string>();
    const storage: any = { bucketName: "synthetic-private-bucket",
      createOnly: async (name: string, text: string) => { objects.set(name, text); return "created"; },
      readText: async (name: string) => objects.get(name) ?? null,
      info: async (name: string) => objects.has(name) ? { generation: "1", size: Buffer.byteLength(objects.get(name)!) } : null };
    const projected = await projectAgentEvidence({ ...run, metadata: { cost_telemetry: telemetry } }, { collection: "agentRuns", id: run.id }, storage);
    expect(projected.artifacts).toBeNull();
    expect(extractAgentCostTelemetry(projected)).toEqual(telemetry);
    expect(summarizeRollingAgentSpend([projected], { nowMs: now, stopUsd: { lastHour: 1 } }).windows.lastHour)
      .toMatchObject({ cost_usd: 2, prompt_tokens: 100000, status: "stop" });
  });
  // History: a stored run of a removed provider keeps its resolved model through projection.
  it("binds a legitimate resolved OpenRouter model separately from the requested alias (history)", async () => {
    const run = { ...original(), provider: "openrouter", model: "requested-provider-alias",
      artifacts: { ...original().artifacts, openrouter_model: "deepseek/deepseek-v4-pro" } };
    const telemetry = extractAgentCostTelemetry(run), objects = new Map<string, string>();
    const storage: any = { bucketName: "synthetic-private-bucket",
      createOnly: async (name: string, text: string) => { objects.set(name, text); return "created"; },
      readText: async (name: string) => objects.get(name) ?? null,
      info: async (name: string) => objects.has(name) ? { generation: "1", size: Buffer.byteLength(objects.get(name)!) } : null };
    const projected = await projectAgentEvidence({ ...run, metadata: { cost_telemetry: telemetry } }, { collection: "agentRuns", id: run.id }, storage);
    expect(extractAgentCostTelemetry(projected)).toEqual(telemetry);
    expect(extractAgentCostTelemetry(projected).model).toBe("deepseek/deepseek-v4-pro");
    expect(summarizeRollingAgentSpend([projected], { nowMs: now, stopUsd: { lastHour: 1 } }).windows.lastHour.status).toBe("stop");
  });
  it("refuses unresolved accounting after a failed evidence receipt", () => {
    expect(() => extractAgentCostTelemetry({ ...compact(), agent_accounting_incomplete: true })).toThrow("agent_accounting_incomplete;");
  });
  it("rejects a forged model identity stamp without accepting another model's spend", () => {
    const row = compact(); row.agent_evidence_accounting_identity.requested_model = "another-model";
    expect(() => extractAgentCostTelemetry(row)).toThrow("model_source_binding;");
  });
  it("preserves original cost/cache/usage states rather than re-pricing the retained record", () => {
    const row = compact();
    Object.assign(row.metadata.cost_telemetry, { cost_status: "provider_reported", usage_detail_status: "complete",
      cache_family: "existing-family", cache_decision: "reusable", estimated_savings_usd: -0.2 });
    expect(extractAgentCostTelemetry(row)).toMatchObject(row.metadata.cost_telemetry);
  });
  it.each(["run_id", "session_id", "task_kind", "provider", "model"])("rejects compact %s identity changes", field => {
    const row = compact(); (row.metadata.cost_telemetry as any)[field] = "another-source";
    expect(() => extractAgentCostTelemetry(row)).toThrow(` ${field};`);
  });
  it.each(["missing_telemetry", "missing_binding", "stale_binding", "wrong_collection", "wrong_document"])("keeps %s unknown instead of admitting zero spend", failure => {
    const row: any = compact();
    if (failure === "missing_telemetry") delete row.metadata.cost_telemetry;
    if (failure === "missing_binding") delete row.agent_evidence_accounting_sha256;
    if (failure === "stale_binding") row.agent_evidence_accounting_sha256 = "b".repeat(64);
    if (failure === "wrong_collection") row.agent_evidence_ref.collection = "agentSessions";
    if (failure === "wrong_document") row.agent_evidence_ref.id = "other";
    expect(() => summarizeRollingAgentSpend([row], { nowMs: now, stopUsd: { lastHour: 1 } })).toThrow("agent_cost_evidence_unavailable");
  });
  it.each([NaN, Infinity, -1, "2", undefined])("rejects noncanonical cost %s", value => {
    const row = compact(); (row.metadata.cost_telemetry as any).cost_estimate_usd = value;
    expect(() => extractAgentCostTelemetry(row)).toThrow("cost_estimate_usd;");
  });
  it("rejects impossible cache counters without dropping the whole source into zero", () => {
    const row = compact(); row.metadata.cost_telemetry.cached_tokens = 100001;
    expect(() => extractAgentCostTelemetry(row)).toThrow("token_partition;");
  });
  it("prefers hydrated raw provider receipts and ignores arbitrary inline task cost metadata", () => {
    const run = original(), raw = extractAgentCostTelemetry(run), projected: any = compact();
    projected.artifacts = run.artifacts;
    projected.metadata.cost_telemetry.cost_usd = 999;
    projected.agent_evidence_accounting_sha256 = "bad";
    expect(extractAgentCostTelemetry(projected)).toEqual(raw);
    expect(extractAgentCostTelemetry({ ...run, metadata: { cost_telemetry: { cost_usd: 999 } } })).toEqual(raw);
  });
});

describe("unknown usage at the telemetry and rolling admission boundary", () => {
  const now = Date.parse("2026-10-02T14:00:00Z");
  const partial = () => ({ id: "partial-run", session_id: "partial-session", task_kind: "operator_thread",
    provider: "openai_responses", model: "gpt-5.6-sol", created_at: new Date(now).toISOString(),
    artifacts: {
      usage_detail_status: "partial", cost_status: "usage_partial",
      usage: { calls: 2, input_tokens: null, output_tokens: null, total_tokens: null,
        cached_tokens: null, cache_write_tokens: null, reasoning_tokens: null, uncached_input_tokens: null,
        estimated_total_cost_usd: null, uncached_input_cost_usd: null, cache_write_cost_usd: null,
        cached_read_cost_usd: null, output_cost_usd: null, estimated_cost_without_caching_usd: null, estimated_savings_usd: null },
      known_usage_subtotals: { input_tokens: 100, output_tokens: 20, estimated_total_cost_usd: 0.0008 },
      usage_samples: [{ estimated_total_cost_usd: 0.0008 }, { estimated_total_cost_usd: null }],
      inference_reservation: { reconciled_cost_status: "includes_worst_case_reservations", known_reported_cost_usd: 0.0008,
        unknown_usage_reserved_cost_usd: 0.72, projected_max_cost_per_call_usd: 0.72, reconciled_cost_usd: 0.7208 },
    },
    logs: [{ event_type: "provider.response.created", usage: { input_tokens: 100, output_tokens: 20,
      input_tokens_details: { cached_tokens: 0 }, estimated_total_cost_usd: 0.0008 } }],
    output: { summary: "Retained paid evidence." } });

  it("extracts partial evidence without converting authoritative nulls or earlier receipts to totals", () => {
    const run = partial(), record = extractAgentCostTelemetry(run);
    expect(record).toMatchObject({ prompt_tokens: null, completion_tokens: null, total_tokens: null,
      cached_tokens: null, cost_usd: null, cost_estimate_usd: null, uncached_input_cost_usd: null,
      usage_detail_status: "partial", cost_status: "usage_partial", conservative_spend_usd: 0.7208,
      spend_accounting_status: "reserved_unknown", known_usage_subtotals: run.artifacts.known_usage_subtotals });
    expect(summarizeAgentCostTelemetry([run]).rows[0]).toMatchObject({ prompt_tokens: null, cost_usd: null });
    expect(summarizeAgentCostWaste([run]).totals).toMatchObject({ prompt_tokens: null, cost_estimate_usd: null, cache_hit_ratio: null });
  });

  it("uses known receipt cost plus the unknown request reservation for the rolling STOP", () => {
    const summary = summarizeRollingAgentSpend([partial()], { nowMs: now, stopUsd: { lastHour: 0.5 } });
    expect(summary.windows.lastHour).toMatchObject({ cost_usd: 0.7208, prompt_tokens: null, completion_tokens: null, status: "stop" });
    expect(summary.by_agent.operator_thread.lastHour.status).toBe("stop");
  });

  it("does not infer a known total from null cost counters or a stale positive scalar", () => {
    const run = partial() as any;
    delete run.artifacts.usage.estimated_total_cost_usd;
    run.artifacts.cost_usd = 0.0008;
    expect(extractAgentCostTelemetry(run)).toMatchObject({ prompt_tokens: null, cost_usd: null,
      cost_estimate_usd: null, conservative_spend_usd: 0.7208 });
  });

  it("preserves explicit nested cache and reasoning unknowns over earlier response logs", () => {
    const run = partial() as any;
    run.artifacts.usage = { calls: 2, input_tokens: 200, output_tokens: 40,
      input_tokens_details: { cached_tokens: null }, output_tokens_details: { reasoning_tokens: null } };
    expect(extractAgentCostTelemetry(run)).toMatchObject({ prompt_tokens: 200, completion_tokens: 40,
      cached_tokens: null, reasoning_tokens: null, uncached_input_tokens: null, cost_estimate_usd: null,
      conservative_spend_usd: 0.7208 });
  });

  it("retains wholly missing usage with a valid full reservation", () => {
    const run = partial() as any;
    run.artifacts.usage_detail_status = "missing"; run.artifacts.cost_status = "usage_missing";
    run.artifacts.known_usage_subtotals = {}; run.artifacts.usage_samples = [{ estimated_total_cost_usd: null }, { estimated_total_cost_usd: null }];
    Object.assign(run.artifacts.inference_reservation, { known_reported_cost_usd: null, unknown_usage_reserved_cost_usd: 1.44, reconciled_cost_usd: 1.44 });
    expect(extractAgentCostTelemetry(run)).toMatchObject({ cost_estimate_usd: null, conservative_spend_usd: 1.44,
      usage_detail_status: "missing", known_usage_subtotals: {} });
    expect(summarizeRollingAgentSpend([run], { nowMs: now, stopUsd: { lastHour: 1 } }).windows.lastHour.status).toBe("stop");
  });

  it.each(["missing", "under_reserved", "wrong_known", "nonfinite"])("keeps %s reservation evidence persistable and refuses new admission", kind => {
    const run = partial() as any;
    if (kind === "missing") delete run.artifacts.inference_reservation;
    if (kind === "under_reserved") Object.assign(run.artifacts.inference_reservation, { unknown_usage_reserved_cost_usd: 0.01, reconciled_cost_usd: 0.0108 });
    if (kind === "wrong_known") Object.assign(run.artifacts.inference_reservation, { known_reported_cost_usd: 0, reconciled_cost_usd: 0.72 });
    if (kind === "nonfinite") run.artifacts.inference_reservation.reconciled_cost_usd = Infinity;
    expect(extractAgentCostTelemetry(run)).toMatchObject({ cost_estimate_usd: null, conservative_spend_usd: null, spend_accounting_status: "unresolved" });
    expect(() => summarizeRollingAgentSpend([run], { nowMs: now })).toThrow("unresolved_usage_reservation");
  });

  it("preserves nullable totals and conservative STOP through the actual source-bound private projection", async () => {
    const run = { ...partial(), output: { summary: "paid-proof".repeat(80000) } }, telemetry = extractAgentCostTelemetry(run);
    const objects = new Map<string, string>();
    const storage: any = { bucketName: "synthetic-private-bucket",
      createOnly: async (name: string, text: string) => { objects.set(name, text); return "created"; },
      readText: async (name: string) => objects.get(name) ?? null,
      info: async (name: string) => objects.has(name) ? { generation: "1", size: Buffer.byteLength(objects.get(name)!) } : null };
    const projected = await projectAgentEvidence({ ...run, metadata: { cost_telemetry: telemetry } }, { collection: "agentRuns", id: run.id }, storage);
    expect(projected.artifacts).toBeNull(); expect(extractAgentCostTelemetry(projected)).toEqual(telemetry);
    expect(summarizeRollingAgentSpend([projected], { nowMs: now, stopUsd: { lastHour: 0.5 } }).windows.lastHour)
      .toMatchObject({ cost_usd: 0.7208, prompt_tokens: null, status: "stop" });
    expect(() => extractAgentCostTelemetry({ ...projected, agent_evidence_accounting_sha256: "b".repeat(64) })).toThrow("source_binding");
    const forged = structuredClone(projected) as any;
    forged.metadata.cost_telemetry.conservative_spend_usd = 0;
    expect(() => summarizeRollingAgentSpend([forged], { nowMs: now })).toThrow("conservative_spend_usd");
    forged.metadata.cost_telemetry.conservative_spend_usd = 0.0108;
    expect(() => summarizeRollingAgentSpend([forged], { nowMs: now })).toThrow("spend_reservation");
  });
});
