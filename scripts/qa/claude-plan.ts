// Local, operator-started experiments through the official `claude -p` CLI
// under the operator's own Claude Code sign-in. QA only. Nothing in client/
// or server/ may import this file, and no customer text ever travels here.
// It never reads, prints or stores a credential. It refuses to run when the
// billing route is not the ordinary sign-in.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Any of these can move print mode onto separately billed inference.
const billingOverrides = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY", "ANTHROPIC_BEDROCK_BASE_URL", "ANTHROPIC_VERTEX_BASE_URL", "ANTHROPIC_FOUNDRY_BASE_URL",
  "CLAUDE_CODE_API_KEY_HELPER_TTL_MS", "ANTHROPIC_CUSTOM_HEADERS", "OPENAI_API_KEY"];

export type PlanGate = { ok: true; route: string; version: string } | { ok: false; reason: string };

// Decide from names and three non-sensitive status fields. Values stay unread.
export function planGate(env: NodeJS.ProcessEnv = process.env,
  run: (args: string[]) => { status: number | null; stdout: string } = args =>
    spawnSync("claude", args, { encoding: "utf8", env, shell: false, timeout: 30000 })): PlanGate {
  const set = billingOverrides.filter(name => env[name]);
  if (set.length) return { ok: false, reason: "billing override present: " + set.join(", ") };
  // A hosted Claude Code cloud session routes its own sign-in through a
  // host endpoint. Anywhere else a custom endpoint is a gateway.
  if (env.ANTHROPIC_BASE_URL && !(env.CLAUDE_CODE_REMOTE && env.CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST))
    return { ok: false, reason: "custom endpoint override present" };
  const version = run(["--version"]);
  if (version.status !== 0) return { ok: false, reason: "claude CLI unavailable" };
  const status = run(["auth", "status"]);
  let fields: { loggedIn?: unknown; authMethod?: unknown; apiProvider?: unknown; apiKeySource?: unknown };
  try { fields = JSON.parse(status.stdout); } catch { return { ok: false, reason: "unreadable sign-in status" }; }
  if (fields.loggedIn !== true) return { ok: false, reason: "not signed in" };
  if (fields.apiKeySource) return { ok: false, reason: "an API key source is active" };
  if (fields.apiProvider !== "firstParty") return { ok: false, reason: "not the first-party provider" };
  if (fields.authMethod !== "claude.ai" && fields.authMethod !== "oauth_token")
    return { ok: false, reason: "sign-in method is not the subscription login" };
  return { ok: true, route: String(fields.authMethod), version: version.stdout.trim().split(/\s/)[0] };
}

export type PlanReply = {
  outcome: "ok" | "timeout" | "limit" | "substituted" | "refusal" | "malformed" | "cli_error";
  structured?: unknown;
  // Safe metadata only. No account, session or environment fields.
  meta: { model: string; effort: string; served: string[]; turns?: number; wallMs: number; inputTokens?: number; outputTokens?: number; listUsd?: number };
};

// One fresh call. No tools, MCP servers, project memory, plugins or saved
// session. The system text is ours. Untrusted data goes on stdin only.
export async function askPlan(o: { model: string; effort: string; system: string; input: string; schema: object; timeoutMs?: number }): Promise<PlanReply> {
  const cwd = mkdtempSync(join(tmpdir(), "job-proxy-"));
  const started = Date.now();
  const meta: PlanReply["meta"] = { model: o.model, effort: o.effort, served: [], wallMs: 0 };
  try {
    writeFileSync(join(cwd, "mcp.json"), '{"mcpServers":{}}');
    const p = await new Promise<{ stdout: string; timedOut: boolean }>(done => {
      const child = spawn("claude", ["-p", "--model", o.model, "--effort", o.effort, "--tools", "", "--strict-mcp-config",
        "--mcp-config", "mcp.json", "--no-session-persistence", "--disable-slash-commands", "--setting-sources", "",
        "--system-prompt", o.system, "--output-format", "json", "--json-schema", JSON.stringify(o.schema)],
        { cwd, shell: false, stdio: ["pipe", "pipe", "ignore"] });
      let stdout = "", timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, o.timeoutMs ?? 180000);
      child.stdout.on("data", d => { if (stdout.length < 8e6) stdout += d; });
      child.on("error", () => { clearTimeout(timer); done({ stdout: "", timedOut }); });
      child.on("close", () => { clearTimeout(timer); done({ stdout, timedOut }); });
      child.stdin.on("error", () => {});
      child.stdin.end(o.input);
    });
    meta.wallMs = Date.now() - started;
    if (p.timedOut) return { outcome: "timeout", meta };
    let r: Record<string, any>;
    try { r = JSON.parse(p.stdout); } catch { return { outcome: "cli_error", meta }; }
    meta.served = Object.keys(r.modelUsage ?? {});
    meta.turns = r.num_turns;
    meta.inputTokens = (r.usage?.input_tokens ?? 0) + (r.usage?.cache_read_input_tokens ?? 0) + (r.usage?.cache_creation_input_tokens ?? 0);
    meta.outputTokens = r.usage?.output_tokens;
    meta.listUsd = r.total_cost_usd;
    const said = String(r.result ?? "");
    if (r.api_error_status === 429 || /usage limit|rate limit|limit reached|overloaded|credit balance/i.test(r.is_error ? said : ""))
      return { outcome: "limit", meta };
    if (meta.served.length !== 1 || meta.served[0] !== o.model) return { outcome: "substituted", meta };
    if (r.is_error) return { outcome: "cli_error", meta };
    if (r.stop_reason === "refusal") return { outcome: "refusal", meta };
    if (r.structured_output === undefined || r.structured_output === null) return { outcome: "malformed", meta };
    return { outcome: "ok", structured: r.structured_output, meta };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
