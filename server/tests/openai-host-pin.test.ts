// @vitest-environment node
/**
 * Every OpenAI client in the web and worker process sends to OpenAI's own
 * host. A left-over OPENAI_BASE_URL naming another host makes OpenAI not
 * configured: no client is built and nothing is sent.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const constructed = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const created = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({
  default: class {
    constructor(options: Record<string, unknown>) { constructed.push(options); }
    responses = { create: created };
  },
}));

const OTHER = "https://compat.other-company.example/v1";

beforeEach(() => {
  constructed.length = 0;
  created.mockReset();
  created.mockResolvedValue({ output_text: "{\"question_ids\":[]}" });
  vi.stubEnv("OPENAI_API_KEY", "offline-fixture");
  vi.stubEnv("OPENAI_BASE_URL", "");
  vi.resetModules();
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("OpenAI host pin", () => {
  it("reports why OpenAI is not usable, never the value", async () => {
    const host = await import("../utils/openaiApiHost");
    expect(host.getOpenAiConfigurationIssue()).toBeNull();
    vi.stubEnv("OPENAI_BASE_URL", OTHER);
    expect(host.getOpenAiConfigurationIssue()).toBe("openai_base_url_names_another_host");
    expect(host.getUsableOpenAiApiKey()).toBeNull();
    vi.stubEnv("OPENAI_BASE_URL", "http://api.openai.com/v1");
    expect(host.getOpenAiConfigurationIssue()).toBe("openai_base_url_names_another_host");
    vi.stubEnv("OPENAI_BASE_URL", "https://api.openai.com/v1");
    expect(host.getOpenAiConfigurationIssue()).toBeNull();
  });

  it("the agent adapter builds no client and sends nothing under another host; pins OpenAI's host otherwise", async () => {
    vi.stubEnv("OPENAI_BASE_URL", OTHER);
    const elsewhere = await import("../agents/adapters/openai-responses");
    expect(constructed).toEqual([]);
    const result = await elsewhere.runOpenAIResponsesTask({ kind: "support_triage", provider: "openai_responses",
      runtime: "openai_responses", model: "gpt-6-luna", input: {}, tool_policy: { mode: "api" } } as never);
    expect(result.status).toBe("failed");
    expect(result.error).toContain("openai_base_url_names_another_host");
    expect(JSON.stringify(result)).not.toContain("other-company");
    expect(result.artifacts).toMatchObject({ inference_not_invoked: true });
    expect(created).not.toHaveBeenCalled();
    vi.stubEnv("OPENAI_BASE_URL", "");
    vi.resetModules();
    await import("../agents/adapters/openai-responses");
    expect(constructed.at(-1)).toMatchObject({ baseURL: "https://api.openai.com/v1" });
  });

  it.each([["BLUEPRINT_OPENAI_AGENT_MAX_INPUT_TOKENS", "input exceeds"],
    ["BLUEPRINT_OPENAI_AGENT_MAX_INFERENCE_COST_USD", "exceeds the configured cost cap"]])(
    "says no request was made when %s refuses the run before it", async (setting, error) => {
      vi.stubEnv(setting, "0.000001");
      const { runOpenAIResponsesTask } = await import("../agents/adapters/openai-responses");
      const { freeTextRedactionTask } = await import("../agents/tasks/free-text-redaction");
      const result = await runOpenAIResponsesTask({ kind: "free_text_redaction", provider: "openai_responses",
        runtime: "openai_responses", model: "gpt-6-luna", input: {}, tool_policy: { mode: "api" }, session_policy: {},
        definition: { ...freeTextRedactionTask, build_prompt: () => "Sort this." } } as never);
      expect(result.error).toContain(error);
      expect(result.artifacts).toMatchObject({ inference_not_invoked: true });
      expect(created).not.toHaveBeenCalled();
    });

  it("the follow-up picker builds no OpenAI client of its own", async () => {
    // It goes through the runtime's pinned adapter.
    const source = (await import("node:fs")).readFileSync(new URL("../utils/siteTaskFollowUp.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/new OpenAI\(/);
  });

});
