// @vitest-environment node
/**
 * The follow-up picker when OpenAI is out of funds, through the real runtime
 * and both real adapters; only the two SDK clients, the store and the logger
 * are fakes. For a job started under Privacy 2026-11-13.1 the picker moves to
 * Anthropic once and keeps its bound there: one request, a 600-token ceiling,
 * no correction round, the small model, low effort, and no site text stored.
 * Any other job stays on the fixed list with nothing sent to Anthropic.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const created = vi.hoisted(() => vi.fn());
const anthropic = vi.hoisted(() => ({
  requests: [] as Array<Record<string, any>>,
  respond: (() => { throw new Error("no response queued"); }) as () => unknown,
}));
const logged = vi.hoisted(() => [] as string[]);
const store = vi.hoisted(() => new Map<string, Map<string, any>>());

vi.mock("openai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("openai")>();
  class FakeOpenAI { responses = { create: created }; embeddings = { create: vi.fn() }; }
  Object.assign(FakeOpenAI, { APIError: actual.default.APIError, APIConnectionError: actual.default.APIConnectionError,
    APIConnectionTimeoutError: actual.default.APIConnectionTimeoutError });
  return { ...actual, default: FakeOpenAI };
});
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const real = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class Anthropic {
    static APIError = real.default.APIError;
    beta = { messages: { stream: (params: Record<string, unknown>) => {
      anthropic.requests.push(structuredClone(params));
      return { finalMessage: async () => anthropic.respond() };
    } } };
  }
  return { ...real, default: Anthropic };
});
vi.mock("../../client/src/lib/firebaseAdmin", () => {
  const coll = (name: string) => { if (!store.has(name)) store.set(name, new Map()); return store.get(name)!; };
  const doc = (name: string, id: string): any => ({
    id, path: `${name}/${id}`,
    async get() { const d = coll(name).get(id); return { exists: d !== undefined, id, data: () => d }; },
    async set(value: any, options?: { merge?: boolean }) {
      coll(name).set(id, options?.merge ? { ...(coll(name).get(id) || {}), ...value } : value);
    },
    // A job's subcollections: the hold on its spending cap (`jobLaneSpend.ts`).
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
    doc: (path: string) => { const [name, id] = path.split("/"); return doc(name, id); },
    async runTransaction(fn: any) { return fn({ get: (ref: any) => ref.get(), set: (ref: any, v: any, o: any) => ref.set(v, o) }); },
    batch: () => ({ set() {}, delete() {}, async commit() {} }),
  };
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP" } } }, dbAdmin: db, storageAdmin: null };
});
vi.mock("../logger", () => {
  const capture = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
  const logger = { info: capture, warn: capture, error: capture, debug: capture, child: () => logger };
  return { logger, attachRequestMeta: (meta: unknown) => meta, default: logger };
});

const SITE_TEXT = "SITE-TEXT-MARKER-c41d";
const eligible = ["success_target", "item_photos", "item_weight", "item_make_model"] as const;
const fixedList = ["success_target", "item_photos", "item_weight"];
const input = (requestId: string) => ({ requestId, taskStatement: `${SITE_TEXT} move totes`,
  briefSummary: `${SITE_TEXT} brief`, itemLabels: [`${SITE_TEXT} tote`], eligible: [...eligible] });
const acceptance = (version: string) => ({ accepted_terms: true, terms_version: "2026-11-12.2", privacy_version: version,
  terms_url: "/terms", privacy_url: "/privacy", accepted_at: "2026-11-13T09:00:00.000Z", accepted_from_ip_hash: null });
const usage = { input_tokens: 20, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const message = (text: string) => ({ id: `msg_${anthropic.requests.length}`, model: "claude-haiku-5-5",
  content: [{ type: "text", text }], usage, stop_reason: "end_turn", stop_details: null });
const noFunds = async () => (await import("openai")).default.APIError.generate(429,
  { error: { type: "insufficient_quota", code: "insufficient_quota", message: "wording that can change" } }, undefined, new Headers());

beforeEach(async () => {
  created.mockReset(); anthropic.requests.length = 0; logged.length = 0; store.clear();
  vi.stubEnv("OPENAI_API_KEY", "offline-fixture"); vi.stubEnv("OPENAI_BASE_URL", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "offline-fixture"); vi.stubEnv("ANTHROPIC_BASE_URL", "");
  // The global settings point every lane at the large models and the most effort; the picker ignores them.
  vi.stubEnv("OPENAI_DEFAULT_MODEL", "gpt-6.1-sol"); vi.stubEnv("OPENAI_REASONING_EFFORT", "max");
  vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "claude-opus-5-5"); vi.stubEnv("ANTHROPIC_EFFORT", "max");
  vi.stubEnv("OPENAI_SITE_TASK_FOLLOW_UP_MODEL", ""); vi.stubEnv("OPENAI_SITE_TASK_FOLLOW_UP_REASONING_EFFORT", "");
  vi.stubEnv("ANTHROPIC_SITE_TASK_FOLLOW_UP_MODEL", ""); vi.stubEnv("ANTHROPIC_SITE_TASK_FOLLOW_UP_EFFORT", "");
  vi.stubEnv("BLUEPRINT_OPENAI_AGENT_MAX_OUTPUT_TOKENS", ""); vi.stubEnv("BLUEPRINT_ANTHROPIC_AGENT_MAX_OUTPUT_TOKENS", "");
  vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
  vi.resetModules();
  (await import("../agents/provider-funds")).resetProviderFundsStateForTests();
  created.mockRejectedValue(await noFunds());
  store.set("inboundRequests", new Map<string, any>([
    ["job-new", { privacy_version_at_submission: "2026-11-13.1", terms_acceptance: acceptance("2026-11-13.1") }],
    ["job-old", { privacy_version_at_submission: "2026-11-12.2", terms_acceptance: acceptance("2026-11-12.2") }],
    // Accepted later on its page under 2026-11-13.1, with no version at submission: older.
    ["job-accepted-later", { terms_acceptance: acceptance("2026-11-13.1") }],
    // A job whose record carries no Privacy version at all: the strictest table.
    ["job-unrecorded", { requestId: "job-unrecorded" }],
  ]));
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

const storedRuns = () => [...(store.get("agentRuns")?.values() ?? [])];

describe("follow-up picker: OpenAI out of funds", () => {
  it("moves a job under Privacy 2026-11-13.1 to Anthropic once, on the small model at low effort and 600 tokens", async () => {
    anthropic.respond = () => message('{"question_ids":["item_make_model"]}');
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input("job-new"))).toEqual(["success_target", "item_photos", "item_make_model"]);
    expect(created).toHaveBeenCalledTimes(1);
    expect(anthropic.requests).toHaveLength(1);
    expect(anthropic.requests[0]).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 600 });
    expect(JSON.stringify(anthropic.requests[0])).toContain('"effort":"low"');
    const [run] = storedRuns();
    expect(storedRuns()).toHaveLength(1);
    expect(run).toMatchObject({ task_kind: "site_task_follow_up", status: "completed", provider: "anthropic_agent_sdk",
      model: "claude-haiku-5-5", metadata: { request_id: "job-new" } });
    expect(run.artifacts.provider_failover).toMatchObject({ from_provider: "openai_responses",
      to_provider: "anthropic_agent_sdk", trigger: "no_funds" });
    expect(run.input.input).toMatchObject({ redacted: true });
    for (const [, docs] of store) for (const [, stored] of docs) expect(JSON.stringify(stored)).not.toContain(SITE_TEXT);
    expect(logged.filter((line) => line.includes(SITE_TEXT))).toEqual([]);
  });

  it("makes no correction round on Anthropic: an answer that is not JSON gives the fixed list after one request", async () => {
    anthropic.respond = () => message(`${SITE_TEXT} is what I would ask`);
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input("job-new"))).toEqual(fixedList);
    expect(created).toHaveBeenCalledTimes(1);
    expect(anthropic.requests).toHaveLength(1);
    const [run] = storedRuns();
    expect(run).toMatchObject({ status: "failed", provider: "anthropic_agent_sdk" });
    for (const [, docs] of store) for (const [, stored] of docs) expect(JSON.stringify(stored)).not.toContain(SITE_TEXT);
  });

  it.each(["job-old", "job-accepted-later", "job-unrecorded"])("keeps %s off Anthropic: the fixed list, nothing sent there", async (requestId) => {
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input(requestId))).toEqual(fixedList);
    expect(created).toHaveBeenCalledTimes(1);
    expect(anthropic.requests).toHaveLength(0);
  });

  // Money: each call is held against its job's spending cap (`jobLaneSpend.ts`), so an id with no job is sent nowhere.
  it("sends nothing to either provider for a request id with no job: the fixed list, nothing held", async () => {
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input("job-missing"))).toEqual(fixedList);
    expect(created).not.toHaveBeenCalled();
    expect(anthropic.requests).toHaveLength(0);
    expect(store.has("inboundRequests/job-missing/modelLaneReservations")).toBe(false);
  });

  it("holds a call at the most it may cost on either model it may reach, and settles a switched one at what Anthropic cost", async () => {
    anthropic.respond = () => message('{"question_ids":["item_make_model"]}');
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input("job-new"))).toEqual(["success_target", "item_photos", "item_make_model"]);
    const holds = () => [...(store.get("inboundRequests/job-new/modelLaneReservations")?.values() ?? [])];
    await vi.waitFor(() => expect(holds()[0]?.settlement).toBeDefined());
    const [row] = holds();
    const [run] = storedRuns();
    expect(row.lane).toBe("site_task_follow_up");
    // Priced on both: the lane starts on OpenAI and a switch may take it to Anthropic. Two requests: after a timeout
    // the first may have been charged as well as the switched one.
    const { laneCallMaximumUsd } = await import("../utils/jobLaneSpend");
    const { siteTaskFollowUpTask } = await import("../agents/tasks/site-task-follow-up");
    const { requestId: _id, ...sent } = input("job-new");
    const { getAgentMaxInputTokens } = await import("../agents/provider-config");
    expect(row.admission.maximum_cost_usd).toBe(Math.ceil(laneCallMaximumUsd({ outputTokenCeiling: 600, inputTokenCeiling: getAgentMaxInputTokens(),
      promptBytes: Buffer.byteLength(siteTaskFollowUpTask.build_prompt(sent), "utf8"),
      models: { openai_responses: "gpt-6-luna", anthropic_agent_sdk: "claude-haiku-5-5" } })! * 2 * 1e6) / 1e6);
    // What the run reported for its one Anthropic request (OpenAI's "no funds" answer charged nothing).
    expect(row.settlement).toMatchObject({ actual_cost_usd: run.artifacts.inference_reservation.reconciled_cost_usd,
      basis: "reported_usage" });
    expect(row.settlement.actual_cost_usd).toBeGreaterThan(0);
    expect(row.settlement.actual_cost_usd).toBeLessThan(row.admission.maximum_cost_usd);
  });

  it("lets only the picker lane ignore the global Anthropic model and effort", async () => {
    // Global settings that differ from what the OpenAI settings would map to, so a lane that follows them shows it.
    vi.stubEnv("ANTHROPIC_EFFORT", "high"); vi.stubEnv("OPENAI_REASONING_EFFORT", "low");
    vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "claude-opus-5-5"); vi.stubEnv("OPENAI_DEFAULT_MODEL", "gpt-6-luna");
    const config = await import("../agents/provider-config");
    expect(config.getAnthropicEffort("site_task_follow_up")).toBe("low");
    expect(config.getTaskModelByProvider("site_task_follow_up").anthropic_agent_sdk).toBe("claude-haiku-5-5");
    for (const kind of ["site_task_brief_reading", "inbound_qualification", "support_triage", "robot_fit_ranking"] as const) {
      expect(config.getAnthropicEffort(kind), kind).toBe("high");
      expect(config.getTaskModelByProvider(kind).anthropic_agent_sdk, kind).toBe("claude-opus-5-5");
    }
  });

  it("follows the lane's own Anthropic model and effort settings", async () => {
    vi.stubEnv("ANTHROPIC_SITE_TASK_FOLLOW_UP_MODEL", "claude-opus-5-5");
    vi.stubEnv("ANTHROPIC_SITE_TASK_FOLLOW_UP_EFFORT", "medium");
    const config = await import("../agents/provider-config");
    expect(config.getTaskModelByProvider("site_task_follow_up").anthropic_agent_sdk).toBe("claude-opus-5-5");
    expect(config.getAnthropicEffort("site_task_follow_up")).toBe("medium");
    // Other lanes still follow the global settings.
    expect(config.getTaskModelByProvider("site_task_brief_reading").anthropic_agent_sdk).toBe("claude-opus-5-5");
    expect(config.getAnthropicEffort("site_task_brief_reading")).toBe("max");
  });
});

describe("follow-up picker: OpenAI down (finding R3, 2026-12-02)", () => {
  const hold = () => [...(store.get("inboundRequests/job-new/modelLaneReservations")?.values() ?? [])][0];

  it("moves to Anthropic once when OpenAI times out, and the job's hold is settled at both requests", async () => {
    const OpenAI = (await import("openai")).default as unknown as { APIConnectionTimeoutError: new () => Error };
    created.mockReset();
    created.mockRejectedValue(new OpenAI.APIConnectionTimeoutError());
    anthropic.respond = () => message('{"question_ids":["item_make_model"]}');
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input("job-new"))).toEqual(["success_target", "item_photos", "item_make_model"]);
    expect(created).toHaveBeenCalledTimes(1);
    expect(anthropic.requests).toHaveLength(1);
    const [run] = storedRuns();
    const reservation = run.artifacts.inference_reservation;
    const firstRequest = run.artifacts.provider_failover.first_attempt_cost_usd;
    expect(run.artifacts.provider_failover).toMatchObject({ trigger: "provider_outage", outage: "timeout",
      to_provider: "anthropic_agent_sdk", second_attempt: { status: "completed" } });
    // The unanswered OpenAI request counts at its full reservation, with what Anthropic reported.
    expect(firstRequest).toBeGreaterThan(0);
    expect(reservation.reconciled_cost_usd).toBeCloseTo(firstRequest + reservation.known_reported_cost_usd, 12);
    expect(run.metadata.cost_telemetry).toMatchObject({ spend_accounting_status: "reserved_unknown" });
    expect(run.metadata.cost_telemetry.conservative_spend_usd).toBeCloseTo(reservation.reconciled_cost_usd, 12);
    await vi.waitFor(() => expect(hold()?.settlement).toBeDefined());
    expect(hold().settlement.actual_cost_usd).toBe(reservation.reconciled_cost_usd);
    // Inside what was held: the hold covers both requests.
    expect(hold().settlement.above_reservation).toBeUndefined();
    expect(hold().settlement.actual_cost_usd).toBeLessThanOrEqual(hold().admission.maximum_cost_usd);
    for (const [, docs] of store) for (const [, stored] of docs) expect(JSON.stringify(stored)).not.toContain(SITE_TEXT);
    expect(logged.filter((line) => line.includes(SITE_TEXT))).toEqual([]);
  });

  it("moves on a 503, which charged nothing, and the hold is settled at what Anthropic cost", async () => {
    const OpenAI = (await import("openai")).default as unknown as { APIError: { generate: (...args: unknown[]) => Error } };
    created.mockReset();
    created.mockRejectedValue(OpenAI.APIError.generate(503, { error: { type: "server_error", code: "server_is_overloaded",
      message: "x" } }, undefined, new Headers()));
    anthropic.respond = () => message('{"question_ids":[]}');
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    await selectFollowUps(input("job-new"));
    const [run] = storedRuns();
    expect(run.artifacts.provider_failover).toMatchObject({ trigger: "provider_outage", outage: "server_error", first_attempt_cost_usd: 0 });
    await vi.waitFor(() => expect(hold()?.settlement).toBeDefined());
    expect(hold().settlement.actual_cost_usd).toBe(run.artifacts.inference_reservation.reconciled_cost_usd);
    expect(run.artifacts.inference_reservation.reconciled_cost_status).toBe("reported_usage_pricing_estimate");
  });

  it("does not move on a 400: the fixed list, nothing sent to Anthropic, and nothing charged", async () => {
    const OpenAI = (await import("openai")).default as unknown as { APIError: { generate: (...args: unknown[]) => Error } };
    created.mockReset();
    created.mockRejectedValue(OpenAI.APIError.generate(400, { error: { type: "invalid_request_error", code: "invalid_value",
      message: "x" } }, undefined, new Headers()));
    const { selectFollowUps } = await import("../utils/siteTaskFollowUp");
    expect(await selectFollowUps(input("job-new"))).toEqual(fixedList);
    expect(anthropic.requests).toHaveLength(0);
    const [run] = storedRuns();
    expect(run).toMatchObject({ status: "failed", provider: "openai_responses" });
    expect(run.artifacts.provider_failover).toBeUndefined();
    expect(run.artifacts.provider_error).toMatchObject({ error_class: "bad_request", status: 400 });
    await vi.waitFor(() => expect(hold()?.settlement).toBeDefined());
    expect(hold().settlement).toMatchObject({ actual_cost_usd: 0, basis: "no_provider_request" });
  });
});

describe("the free-text pass after an OpenAI timeout", () => {
  it("is held at both requests, so an Anthropic answer without usage stays inside the hold", async () => {
    const OpenAI = (await import("openai")).default as unknown as { APIConnectionTimeoutError: new () => Error };
    created.mockReset();
    created.mockRejectedValue(new OpenAI.APIConnectionTimeoutError());
    anthropic.respond = () => ({ ...message('{"remove":[]}'), usage: {} });
    const { screenText } = await import("../utils/freeTextScreening");
    await screenText("job-new", "site", "Please ask Maria Gonzalez at the Riverside plant to open dock four for the robot.");
    const rows = () => [...(store.get("inboundRequests/job-new/modelLaneReservations")?.values() ?? [])];
    await vi.waitFor(() => expect(rows()[0]?.settlement).toBeDefined());
    const [row] = rows();
    expect(row.lane).toBe("free_text_redaction");
    expect(anthropic.requests.length).toBeGreaterThan(0);
    // The hold the other lanes that can switch take: two requests (`laneRunMaximumUsd`).
    const { laneCallMaximumUsd } = await import("../utils/jobLaneSpend");
    const { getAgentMaxInputTokens } = await import("../agents/provider-config");
    const one = laneCallMaximumUsd({ promptBytes: 0, outputTokenCeiling: 800, inputTokenCeiling: getAgentMaxInputTokens(),
      models: { openai_responses: "gpt-6-luna", anthropic_agent_sdk: "claude-haiku-5-5" } })!;
    expect(row.admission.maximum_cost_usd).toBeCloseTo(2 * one, 6);
    expect(row.settlement.actual_cost_usd).toBeGreaterThan(one);
    expect(row.settlement.above_reservation).toBeUndefined();
  });
});
