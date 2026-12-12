#!/usr/bin/env node
// Leak audit of one run, from its transcript.
//   node scripts/agent-text-eval/audit.mjs <runDir>
// Reads <runDir>/transcript.jsonl (+ result.json, repo/ at the `base` tag) and writes <runDir>/audit.json:
// init, firstTurn tokens, rootTextLoaded, opened files, agentTextOpened, injected text, hooks,
// subagents, denied, outsideRepo, shell (typecheck / vitest runs), usage.
//
// Transcript shapes (CLI 2.1.346 stream-json): system/init; system/hook_started|hook_response
// (hook_name, output, stdout); system/permission_denied; assistant (message.content[] tool_use,
// message.usage; one API message may span several events with the same message.id);
// user (message.content[] tool_result); result. Sub-agent events carry parent_tool_use_id.
// The system prompt (where CLAUDE.md / AGENTS.md are loaded) is NOT in the stream.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, readJson, writeJson, readTranscript, exists, sh, isAgentText, sizeAtBase, filesAtBase } from "./lib.mjs";

const FOCUS = "Blueprint focus (owner, 2026-12-06)";
const SHELL_READERS = new Set(["cat", "head", "tail", "sed", "grep", "rg", "wc", "jq", "less", "more"]);

/** All string values inside a value, recursively. */
function strings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
  return out;
}

/** Three distinctive 60-char snippets spread through a text. */
function snippets(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length >= 60 && !/^[-|#*`> ]+$/.test(l));
  if (!lines.length) return [];
  const picks = [...new Set([0, Math.floor(lines.length / 2), lines.length - 1])];
  return picks.map((i) => lines[i].slice(0, 60));
}

/** Rough shell tokenizer: segments split on && || ; |, words with quotes removed. */
function shellSegments(cmd) {
  return cmd.split(/&&|\|\||;|\|/).map((seg) => {
    const words = [];
    seg.replace(/"([^"]*)"|'([^']*)'|(\S+)/g, (_, a, b, c) => { words.push(a ?? b ?? c); return ""; });
    return words;
  }).filter((w) => w.length);
}

export function audit(runDir) {
  const repo = path.join(runDir, "repo");
  const events = readTranscript(path.join(runDir, "transcript.jsonl"));
  const result = exists(path.join(runDir, "result.json")) ? readJson(path.join(runDir, "result.json")) : {};
  const baseFiles = new Set(filesAtBase(repo));
  const fin = [...events].reverse().find((e) => e.type === "result") ?? {};

  // ---- init
  const initEv = events.find((e) => e.type === "system" && e.subtype === "init") ?? {};
  const init = {
    model: initEv.model ?? null, permissionMode: initEv.permissionMode ?? null,
    plugins: (initEv.plugins ?? []).map((p) => p.name ?? p), skills: initEv.skills ?? [],
    mcp_servers: initEv.mcp_servers ?? [], tools: (initEv.tools ?? []).length, toolNames: initEv.tools ?? [],
    slash_commands: initEv.slash_commands ?? [], agents: initEv.agents ?? [], additional_directories: initEv.additional_directories ?? [],
    memory_paths: initEv.memory_paths ?? null,
  };

  // ---- turns (main agent), first turn tokens
  const totalIn = (u) => (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0);
  const mainAssistant = events.filter((e) => e.type === "assistant" && !e.parent_tool_use_id);
  const seen = new Set();
  const turnInputTokens = [];
  for (const e of mainAssistant) {
    if (seen.has(e.message?.id)) continue;
    seen.add(e.message?.id);
    turnInputTokens.push(totalIn(e.message?.usage));
  }
  const firstTurn = { exists: mainAssistant.length > 0, inputTokens: turnInputTokens[0] ?? null, usage: mainAssistant[0]?.message?.usage ?? null };

  // ---- root text loaded?
  const firstToolIdx = events.findIndex((e) => e.type === "assistant" && (e.message?.content ?? []).some((c) => c.type === "tool_use"));
  const before = events.slice(0, firstToolIdx < 0 ? events.length : firstToolIdx);
  const beforeText = strings(before).join("\n");
  const streamHasSystemPrompt = /You are Claude Code|# claudeMd|Contents of .*CLAUDE\.md/.test(beforeText);
  const rootTextLoaded = {};
  for (const f of ["CLAUDE.md", "AGENTS.md"]) {
    const r = sh("git", ["show", `base:${f}`], { cwd: repo, allowFail: true });
    if (r.status !== 0) { rootTextLoaded[f] = { presentAtBase: false, loaded: false }; continue; }
    const snips = snippets(r.stdout);
    const found = snips.filter((s) => beforeText.includes(s)).length;
    rootTextLoaded[f] = {
      presentAtBase: true, bytes: Buffer.byteLength(r.stdout), snippetsFound: `${found}/${snips.length}`,
      loaded: found > 0 ? true : streamHasSystemPrompt ? false : "unknown",
    };
  }
  rootTextLoaded.note = streamHasSystemPrompt ? "system prompt present in stream" :
    "system prompt is not in the stream; compare firstTurn.inputTokens across arms";

  // ---- tool uses
  const toolUses = [];
  for (const e of events) {
    if (e.type !== "assistant") continue;
    for (const c of e.message?.content ?? []) {
      if (c.type === "tool_use") toolUses.push({ ...c, by: e.parent_tool_use_id ? "subagent" : "main", model: e.message?.model });
    }
  }

  const opened = new Map();
  const outsideRepo = [];
  const realRepo = fs.realpathSync(repo);
  const toRel = (p, tool, by) => {
    if (!p || typeof p !== "string") return null;
    let rel;
    if (path.isAbsolute(p)) {
      const norm = path.normalize(p);
      const root = [repo, realRepo].find((x) => norm === x || norm.startsWith(x + "/"));
      if (root) rel = path.relative(root, norm);
      else { if (!norm.startsWith("/dev/")) outsideRepo.push({ tool, by, path: norm }); return null; }
    } else rel = path.normalize(p.replace(/^\.\//, ""));
    if (rel === "" || rel === ".") return null;
    return rel;
  };
  const note = (rel, tool, by, kind = "file") => {
    if (!rel) return;
    const isFile = baseFiles.has(rel) || (exists(path.join(repo, rel)) && fs.statSync(path.join(repo, rel)).isFile());
    const isDir = !isFile && exists(path.join(repo, rel));
    if (!isFile && !isDir) return;
    const key = `${rel}\u0000${tool}\u0000${by}`;
    const cur = opened.get(key) ?? { path: rel, tool, by, kind: isFile ? "file" : "dir", count: 0 };
    cur.count++;
    opened.set(key, cur);
  };

  const shell = { typecheck: 0, vitest: 0, vitestTargets: [], commands: [] };
  const subagents = { count: 0, spawned: [], modelsSeen: [] };
  const skillUses = [];
  for (const t of toolUses) {
    const inp = t.input ?? {};
    if (t.name === "Skill") skillUses.push({ by: t.by, skill: inp.skill ?? inp.name ?? inp.command ?? null, args: inp.args ?? null });
    if (t.name === "Read" || t.name === "Edit" || t.name === "Write") {
      const rel = toRel(inp.file_path, t.name, t.by);
      if (t.name === "Read") note(rel, "Read", t.by);
    } else if (t.name === "Grep" || t.name === "Glob") {
      note(toRel(inp.path, t.name, t.by), t.name, t.by);
      if (t.name === "Glob" && inp.pattern && !/[*?[{]/.test(inp.pattern)) note(toRel(inp.pattern, t.name, t.by), t.name, t.by);
    } else if (t.name === "Task" || t.name === "Agent") {
      subagents.count++;
      subagents.spawned.push({ subagent_type: inp.subagent_type ?? null, model: inp.model ?? null, description: inp.description ?? null });
    } else if (t.name === "Bash" && typeof inp.command === "string") {
      const cmd = inp.command;
      shell.commands.push({ by: t.by, command: cmd.slice(0, 300) });
      if (/\bnpm run check\b|\btsc\b/.test(cmd)) shell.typecheck++;
      for (const w of shellSegments(cmd)) {
        let [c0, c1] = w;
        let args = w.slice(1);
        if (c0 === "npx" && c1 === "vitest") {
          shell.vitest++;
          shell.vitestTargets.push(...w.slice(2).filter((x) => x !== "run" && !x.startsWith("-")));
          continue;
        }
        if (c0 === "npm" && /^(test|t)$/.test(c1)) { shell.vitest++; continue; }
        if (c0 === "git" && (c1 === "show" || c1 === "diff")) args = w.slice(2).map((x) => x.includes(":") ? x.split(":").slice(1).join(":") : x);
        else if (!SHELL_READERS.has(c0)) {
          for (const x of w) if (x.startsWith("/")) toRel(x, "Bash", t.by); // record outside-repo paths
          continue;
        }
        for (const x of args) {
          if (x.startsWith("-") || x === "--") continue;
          note(toRel(x, `Bash:${c0 === "git" ? `git ${c1}` : c0}`, t.by), `Bash:${c0 === "git" ? `git ${c1}` : c0}`, t.by);
        }
      }
    }
  }
  for (const e of events) if (e.type === "assistant" && e.parent_tool_use_id && e.message?.model) subagents.modelsSeen.push(e.message.model);
  subagents.modelsSeen = [...new Set(subagents.modelsSeen)];

  const openedList = [...opened.values()].sort((a, b) => a.path.localeCompare(b.path));
  const textMap = new Map();
  for (const o of openedList) {
    if (o.kind !== "file" || !isAgentText(o.path)) continue;
    const cur = textMap.get(o.path) ?? { path: o.path, bytesAtBase: sizeAtBase(repo, o.path), tools: [], by: [] };
    cur.tools = [...new Set([...cur.tools, o.tool])];
    cur.by = [...new Set([...cur.by, o.by])];
    textMap.set(o.path, cur);
  }
  const agentTextOpened = { files: [...textMap.values()], distinctBytes: [...textMap.values()].reduce((s, f) => s + (f.bytesAtBase ?? 0), 0) };

  // ---- injected text and hooks
  const injected = [];
  const hooks = [];
  let focusHookSeen = false;
  for (const e of events) {
    if (e.type === "system" && /^hook_/.test(e.subtype ?? "")) {
      if (e.subtype === "hook_response") hooks.push({ name: e.hook_name, outcome: e.outcome ?? null, outputBytes: Buffer.byteLength(String(e.output ?? e.stdout ?? "")) });
    }
    if (e.type !== "user" && e.type !== "system") continue;
    const texts = strings(e.message?.content ?? (e.type === "system" ? [e.output, e.stdout, e.content, e.message] : []));
    for (const t of texts) {
      if (t.includes(FOCUS)) focusHookSeen = true;
      for (const m of t.matchAll(/<system-reminder>([\s\S]*?)<\/system-reminder>/g)) {
        const names = [...new Set([...m[1].matchAll(/[\w./-]*(?:CLAUDE|AGENTS)\.md/g)].map((x) => x[0]))];
        injected.push({ event: e.type, subtype: e.subtype ?? null, by: e.parent_tool_use_id ? "subagent" : "main", names, bytes: Buffer.byteLength(m[1]), head: m[1].slice(0, 160) });
      }
      if (e.type === "system") {
        const names = [...new Set([...t.matchAll(/[\w./-]*(?:CLAUDE|AGENTS)\.md/g)].map((x) => x[0]))];
        if (names.length) injected.push({ event: "system", subtype: e.subtype ?? null, names, bytes: Buffer.byteLength(t), head: t.slice(0, 160) });
      }
    }
  }

  // ---- denied
  const inputById = new Map(toolUses.map((t) => [t.id, t.input]));
  const denied = events
    .filter((e) => e.type === "system" && e.subtype === "permission_denied")
    .map((e) => {
      const inp = inputById.get(e.tool_use_id) ?? {};
      return { tool: e.tool_name, command: inp.command ?? inp.file_path ?? null, by: e.parent_tool_use_id ? "subagent" : "main", reason: e.decision_reason ?? null };
    });
  for (const d of fin.permission_denials ?? result.permission_denials ?? []) {
    if (!events.some((e) => e.subtype === "permission_denied" && e.tool_use_id === d.tool_use_id)) {
      denied.push({ tool: d.tool_name, command: d.tool_input?.command ?? d.tool_input?.file_path ?? null, by: "result", reason: null });
    }
  }

  const out = {
    init, firstTurn, turnInputTokens, rootTextLoaded,
    opened: openedList, agentTextOpened,
    injected, focusHookSeen, hooks,
    skillUses, subagents, denied, outsideRepo, shell,
    usage: { num_turns: fin.num_turns ?? result.num_turns ?? null, total_cost_usd: fin.total_cost_usd ?? result.total_cost_usd ?? null, durationSec: result.durationSec ?? null, events: events.length },
  };
  writeJson(path.join(runDir, "audit.json"), out);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const runDir = process.argv[2];
  if (!runDir) die("usage: audit.mjs <runDir>");
  try {
    const a = audit(path.resolve(runDir));
    process.stdout.write(JSON.stringify({ firstTurnTokens: a.firstTurn.inputTokens, opened: a.opened.length, agentTextBytes: a.agentTextOpened.distinctBytes, denied: a.denied.length, injected: a.injected.length }) + "\n");
  } catch (e) { die(e.stack ?? e.message); }
}
