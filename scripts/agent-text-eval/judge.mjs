#!/usr/bin/env node
// Grade blinded packets with a separate judge model.
//   node scripts/agent-text-eval/judge.mjs <runsRoot> [--model fable] [--effort high] [--stdin]
// For each blind id in _blind/order.json without _judge/<blindId>.json: one prompt (task, ground truth,
// judge items with anchors, code.diff, artifacts; artifacts over 60 KB truncated), sent to
// `claude -p` with no tools, no MCP, project-only settings, in an empty dir _judgecwd/<blindId>/.
// Prompts over 100 KB (or all, with --stdin) go on stdin instead of the argument.
// Validates the JSON (ids, 0..2), retries once, writes _judge/<blindId>.json. At most 3 at a time.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, parseArgs, readJson, writeJson, exists, childEnv, runGroup, pool, walkFiles } from "./lib.mjs";

const ART_MAX = 60 * 1024;
const ARG_MAX = 100 * 1024; // Linux caps one argv string at 128 KiB

export function buildPrompt(pdir) {
  const task = fs.readFileSync(path.join(pdir, "task.txt"), "utf8");
  const rub = readJson(path.join(pdir, "rubric.json"));
  const diff = fs.readFileSync(path.join(pdir, "code.diff"), "utf8");
  const artDir = path.join(pdir, "artifacts");
  const arts = exists(artDir) ? walkFiles(artDir).sort().map((rel) => {
    let t = fs.readFileSync(path.join(artDir, rel), "utf8");
    if (Buffer.byteLength(t) > ART_MAX) t = t.slice(0, ART_MAX) + `\n[... truncated: artifact is ${Buffer.byteLength(t)} bytes, first ${ART_MAX} shown ...]`;
    return `--- artifact: ${rel}\n${t}`;
  }) : [];
  const items = rub.judge.items.map((i) => `- id "${i.id}" (0, 1 or 2): ${i.what}`).join("\n");
  return [
    "You are grading one change to a software repository against a fixed rubric.",
    "Grade only what the diff and the artifacts below show. You are not told who or what produced the change, and it does not matter.",
    "Do not reward length, comments or explanations; reward only what the anchors describe. Anything an item needs that is missing scores 0 for that item.",
    "Markdown and .claude files were removed from the diff on purpose; do not penalise their absence.",
    "",
    `# Task given to the author\n${task.trim()}`,
    "",
    `# Rubric: ${rub.title}\nGround truth: ${rub.groundTruth}`,
    "",
    `# Items to score (use these anchors exactly)\n${items}`,
    "",
    "# Output",
    'Return strict JSON: { "items": [ { "id": "<item id>", "score": 0|1|2, "evidence": "<short quote from the diff or an artifact, naming the file>" } ], "notes": "<one sentence>" }, one entry per item id above.',
    "",
    `# The diff\n${diff.trim() ? diff : "(empty diff: no code changed)"}`,
    "",
    `# Artifacts built from the changed tree\n${arts.length ? arts.join("\n\n") : "(none)"}`,
  ].join("\n");
}

function schema(ids) {
  return {
    type: "object", additionalProperties: false, required: ["items", "notes"],
    properties: {
      items: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "score", "evidence"],
        properties: { id: { type: "string", enum: ids }, score: { type: "integer", enum: [0, 1, 2] }, evidence: { type: "string" } } } },
      notes: { type: "string" },
    },
  };
}

function validate(out, ids) {
  if (!out || !Array.isArray(out.items)) return "no items array";
  const got = out.items.map((i) => i.id);
  if (got.length !== ids.length || ids.some((id) => !got.includes(id))) return `ids ${JSON.stringify(got)} != ${JSON.stringify(ids)}`;
  for (const i of out.items) if (![0, 1, 2].includes(i.score)) return `bad score ${i.score} for ${i.id}`;
  return null;
}

async function judgeOne(runsRoot, bid, { model, effort, forceStdin }) {
  const pdir = path.join(runsRoot, "_blind", bid);
  const ids = readJson(path.join(pdir, "rubric.json")).judge.items.map((i) => i.id);
  const prompt = buildPrompt(pdir);
  const useStdin = forceStdin || Buffer.byteLength(prompt) > ARG_MAX;
  const cwd = path.join(runsRoot, "_judgecwd", bid);
  fs.rmSync(cwd, { recursive: true, force: true });
  fs.mkdirSync(cwd, { recursive: true });
  const args = [
    "-p", ...(useStdin ? [] : [prompt]),
    "--model", model, "--effort", effort, "--output-format", "json",
    "--tools", "", "--setting-sources", "project",
    "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
    "--json-schema", JSON.stringify(schema(ids)),
  ];
  const attempts = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await runGroup("claude", args, { cwd, env: childEnv(), timeoutMs: 20 * 60_000, input: useStdin ? prompt : undefined });
    let res = null, out = null, err = null;
    try { res = JSON.parse(r.stdout); } catch { err = `unparseable CLI output (exit ${r.code}): ${r.stdout.slice(-300)} ${r.stderr.slice(-300)}`; }
    if (res) {
      out = res.structured_output ?? null;
      if (!out && typeof res.result === "string") { try { out = JSON.parse(res.result.replace(/^```(json)?\s*|\s*```$/g, "")); } catch {} }
      err = res.is_error ? `CLI error: ${res.result ?? res.subtype}` : validate(out, ids);
    }
    attempts.push({ attempt, error: err, cost: res?.total_cost_usd ?? null });
    if (!err) {
      const rec = {
        blindId: bid, items: out.items, notes: out.notes, total: out.items.reduce((s, i) => s + i.score, 0), max: 2 * ids.length,
        modelRequested: model, effort, modelUsed: Object.keys(res.modelUsage ?? {}),
        cost: attempts.reduce((s, a) => s + (a.cost ?? 0), 0), promptBytes: Buffer.byteLength(prompt), via: useStdin ? "stdin" : "argument",
        attempts, at: new Date().toISOString(),
      };
      writeJson(path.join(runsRoot, "_judge", `${bid}.json`), rec);
      return { bid, ok: true, total: rec.total };
    }
  }
  writeJson(path.join(runsRoot, "_judge", `${bid}.failed.json`), { blindId: bid, attempts, at: new Date().toISOString() });
  return { bid, ok: false, error: attempts.at(-1).error };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = parseArgs();
  const runsRoot = a._[0] && path.resolve(a._[0]);
  if (!runsRoot) die("usage: judge.mjs <runsRoot> [--model fable] [--effort high] [--stdin]");
  const order = readJson(path.join(runsRoot, "_blind", "order.json"));
  const todo = order.filter((b) => !exists(path.join(runsRoot, "_judge", `${b}.json`)));
  const opts = { model: a.model ?? "fable", effort: a.effort ?? "high", forceStdin: !!a.stdin };
  pool(todo, 3, (b) => judgeOne(runsRoot, b, opts)).then((rs) => {
    for (const r of rs) process.stdout.write(JSON.stringify(r) + "\n");
    if (rs.some((r) => !r.ok)) process.exit(1);
  });
}
