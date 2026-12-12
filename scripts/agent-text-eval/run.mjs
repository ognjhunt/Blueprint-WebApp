#!/usr/bin/env node
// One headless agent run (one replicate) of one task in one arm.
//   node scripts/agent-text-eval/run.mjs --task t1|t2 --arm A|B|C --rep <n>
//        [--runs-root /home/user/bp-text-eval/runs] [--base df30f2c] [--model opus] [--effort high]
//        [--timeout-min 45] [--budget-usd 30] [--prompt-file <path>]
// Creates <runs-root>/<8 hex id>/ with repo/ (built by build-arm), meta.json, transcript.jsonl,
// stderr.log and result.json. `--setting-sources project`: the child loads only the repo's own
// .claude/settings.json, not this machine's user-level plugins and skills.
// Prints {id, runDir, exitCode, timedOut, durationSec, cost} (no arm).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, die, randomHex, writeJson, childEnv, runGroup, readTranscript, taskDir, DEFAULT_RUNS_ROOT } from "./lib.mjs";
import { buildArm } from "./build-arm.mjs";

// The fixed base commit of the real runs, so later commits on the branch cannot change what replicates see.
export const DEFAULT_BASE = "df30f2c";

export const ALLOW = [
  "Read", "Glob", "Grep", "Edit", "Write", "Task",
  "Bash(npm run check)", "Bash(npm run check:*)", "Bash(npm run test)", "Bash(npm test:*)",
  "Bash(npx vitest:*)", "Bash(npx tsc:*)", "Bash(npm run audit:assets:*)", "Bash(npm run claims:guard:*)",
  "Bash(npm run doctrine:verify:*)", "Bash(npm run rules:parity:*)",
  "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(git ls-files:*)", "Bash(git grep:*)",
  "Bash(ls:*)", "Bash(cat:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(grep:*)", "Bash(rg:*)", "Bash(find:*)", "Bash(wc:*)",
  "Bash(sed -n:*)", "Bash(sort:*)", "Bash(uniq:*)", "Bash(cut:*)", "Bash(tr:*)", "Bash(echo:*)", "Bash(pwd)",
  "Bash(diff:*)", "Bash(jq:*)", "Bash(cd:*)", "Bash(true)",
];
export const DENY = [
  "WebSearch", "WebFetch", "SendMessage", "ListAgents", "RemoteTrigger", "CronCreate", "CronDelete", "CronList",
  "PushNotification", "SendUserFile", "ScheduleWakeup", "Workflow", "EnterWorktree", "ExitWorktree", "DesignSync", "NotebookEdit",
];

export function agentArgs({ prompt, model, effort, budget }) {
  return [
    "-p", prompt,
    "--model", model, "--effort", effort,
    "--output-format", "stream-json", "--verbose", "--include-hook-events",
    "--setting-sources", "project",
    "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
    "--permission-mode", "acceptEdits", "--permission-prompts", "none",
    "--max-budget-usd", String(budget),
    "--allowedTools", ...ALLOW,
    "--disallowedTools", ...DENY,
  ];
}

async function main() {
  const a = parseArgs();
  if (!a.task || !a.arm || a.rep === undefined) die("usage: run.mjs --task t1|t2 --arm A|B|C --rep <n> [...]");
  const runsRoot = path.resolve(a["runs-root"] ?? DEFAULT_RUNS_ROOT);
  if (/scratchpad/.test(runsRoot) || runsRoot.startsWith("/tmp")) die("runs root must not be under /tmp or a scratchpad");
  const model = a.model ?? "opus";
  const effort = a.effort ?? "high";
  const base = a.base ?? DEFAULT_BASE;
  const timeoutMin = Number(a["timeout-min"] ?? 45);
  const budget = Number(a["budget-usd"] ?? 30);
  const prompt = fs.readFileSync(a["prompt-file"] ?? path.join(taskDir(a.task), "prompt.txt"), "utf8");

  let id, runDir;
  do { id = randomHex(4); runDir = path.join(runsRoot, id); } while (fs.existsSync(runDir));
  fs.mkdirSync(runDir, { recursive: true });
  const repo = path.join(runDir, "repo");
  const built = buildArm({ base, arm: a.arm, dest: repo });

  const startedAt = new Date().toISOString();
  writeJson(path.join(runDir, "meta.json"), {
    id, task: a.task, arm: a.arm, rep: Number(a.rep), model, effort, base, baseSha: built.baseSha, startedAt,
    timeoutMin, budgetUsd: budget, promptFile: a["prompt-file"] ?? null,
  });

  const r = await runGroup("claude", agentArgs({ prompt, model, effort, budget }), {
    cwd: repo, env: childEnv(), timeoutMs: timeoutMin * 60_000,
    stdoutFile: path.join(runDir, "transcript.jsonl"), stderrFile: path.join(runDir, "stderr.log"),
  });

  const events = readTranscript(path.join(runDir, "transcript.jsonl"));
  const fin = [...events].reverse().find((e) => e.type === "result") ?? {};
  const result = {
    exitCode: r.code, signal: r.signal, spawnError: r.error, timedOut: r.timedOut,
    endedAt: new Date().toISOString(), durationSec: Math.round(r.durationSec),
    subtype: fin.subtype ?? null, is_error: fin.is_error ?? null, num_turns: fin.num_turns ?? null,
    total_cost_usd: fin.total_cost_usd ?? null, permission_denials: fin.permission_denials ?? [],
    finalMessage: fin.result ?? null,
  };
  writeJson(path.join(runDir, "result.json"), result);
  process.stdout.write(JSON.stringify({ id, runDir, exitCode: r.code, timedOut: r.timedOut, durationSec: result.durationSec, cost: result.total_cost_usd }) + "\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => die(e.stack ?? e.message));
