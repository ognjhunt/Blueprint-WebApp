// Shared helpers for the agent-text ablation harness (scripts/agent-text-eval/*.mjs).
// Not a CLI. Imported by build-arm, run, collect, audit, probe, blind, judge, score, round.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const HARNESS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const MAIN_REPO = path.resolve(HARNESS_DIR, "../..");
export const DEFAULT_RUNS_ROOT = "/home/user/bp-text-eval/runs";

// ---------- args ----------
export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

export function die(msg) {
  process.stderr.write(`error: ${msg}\n`);
  process.exit(1);
}

// ---------- io ----------
export const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
export const writeJson = (p, v) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
};
export const exists = (p) => fs.existsSync(p);
export const randomHex = (bytes = 4) => crypto.randomBytes(bytes).toString("hex");

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- processes ----------
const SCRUB_EXACT = new Set([
  "FIREBASE_SERVICE_ACCOUNT_JSON", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY",
  "GH_TOKEN", "GITHUB_TOKEN", "CLOUDSDK_AUTH_ACCESS_TOKEN", "CLAUDE_EFFORT",
]);

/** The environment every child agent / probe / judge process gets. */
export function childEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (SCRUB_EXACT.has(k) || k.startsWith("BLUEPRINT_")) continue;
    env[k] = v;
  }
  env.CLAUDE_CODE_REMOTE = "false";
  return { ...env, ...extra };
}

/** Synchronous command; throws on non-zero unless allowFail. */
export function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: opts.encoding ?? "utf8",
    maxBuffer: 1024 * 1024 * 1024,
    cwd: opts.cwd,
    env: opts.env ?? process.env,
    input: opts.input,
    stdio: opts.stdio,
  });
  if (r.error) throw r.error;
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${args.join(" ")} exited ${r.status}: ${String(r.stderr ?? "").slice(-2000)}`);
  }
  return r;
}

export const git = (cwd, args, opts = {}) => sh("git", args, { cwd, ...opts }).stdout;

/**
 * Run a command in its own process group with a timeout; the whole group is
 * killed at the timeout and again (SIGKILL, for stragglers) after exit.
 * stdout/stderr go to file paths (streamed) or are captured (tail kept).
 */
export function runGroup(cmd, args, { cwd, env, timeoutMs, stdoutFile, stderrFile, input } = {}) {
  return new Promise((resolve) => {
    const outFd = stdoutFile ? fs.openSync(stdoutFile, "w") : "pipe";
    const errFd = stderrFile ? fs.openSync(stderrFile, "w") : "pipe";
    const started = Date.now();
    const child = spawn(cmd, args, {
      cwd, env, detached: true,
      stdio: [input === undefined ? "ignore" : "pipe", outFd, errFd],
    });
    let out = "", err = "";
    const cap = (s, d) => (s + d).slice(-4 * 1024 * 1024);
    child.stdout?.on("data", (d) => { out = cap(out, d); });
    child.stderr?.on("data", (d) => { err = cap(err, d); });
    if (input !== undefined) { child.stdin.on("error", () => {}); child.stdin.end(input); }
    let timedOut = false;
    const killGroup = (sig) => { try { process.kill(-child.pid, sig); } catch {} };
    const timer = timeoutMs ? setTimeout(() => {
      timedOut = true;
      killGroup("SIGTERM");
      setTimeout(() => killGroup("SIGKILL"), 10_000).unref();
    }, timeoutMs) : null;
    const finish = (code, signal, error) => {
      if (timer) clearTimeout(timer);
      killGroup("SIGKILL");
      for (const fd of [outFd, errFd]) if (typeof fd === "number") fs.closeSync(fd);
      resolve({ code, signal, error, timedOut, stdout: out, stderr: err, durationSec: (Date.now() - started) / 1000 });
    };
    child.on("error", (e) => finish(null, null, String(e)));
    child.on("close", (code, signal) => finish(code, signal, null));
  });
}

/** Run async tasks with at most `limit` in flight. */
export async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// ---------- files ----------
/** Repo-relative paths of all files under root, skipping node_modules and .git. */
export function walkFiles(root, rel = "") {
  const out = [];
  for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === ".git") continue;
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...walkFiles(root, r));
    else if (ent.isFile()) out.push(r);
  }
  return out;
}

export function copyDir(src, dest) {
  fs.cpSync(src, dest, { recursive: true });
}

// ---------- experiment definitions ----------
export const loadArms = () => readJson(path.join(HARNESS_DIR, "arms/arms.json"));
export const loadPrereg = () => readJson(path.join(HARNESS_DIR, "prereg.json"));
export const taskDir = (task) => path.join(HARNESS_DIR, "tasks", task);
export const loadRubric = (task) => readJson(path.join(taskDir(task), "rubric.json"));
export const taskPrompt = (task) => fs.readFileSync(path.join(taskDir(task), "prompt.txt"), "utf8");

/** Agent-facing text: *.md outside data/fixture dirs, and .claude/**. llms*.txt is product copy. */
const TEXT_EXCLUDE = ["client/public/", "scripts/claims/fixtures/", "e2e/fixtures/", "server/tests/fixtures/"];
export function isAgentText(rel) {
  if (rel.startsWith(".claude/")) return true;
  if (!rel.endsWith(".md")) return false;
  return !TEXT_EXCLUDE.some((p) => rel.startsWith(p));
}

/** Byte size of a file at the base tag of a run repo, or null. */
export function sizeAtBase(repo, rel) {
  const r = sh("git", ["cat-file", "-s", `base:${rel}`], { cwd: repo, allowFail: true });
  return r.status === 0 ? Number(r.stdout.trim()) : null;
}

export function filesAtBase(repo) {
  return git(repo, ["ls-tree", "-r", "--name-only", "base"]).split("\n").filter(Boolean);
}

/** Parse a stream-json transcript into events (bad lines skipped). */
export function readTranscript(file) {
  if (!exists(file)) return [];
  const out = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch {}
  }
  return out;
}

export const runDirs = (runsRoot) =>
  fs.readdirSync(runsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_") && exists(path.join(runsRoot, d.name, "meta.json")))
    .map((d) => path.join(runsRoot, d.name));

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
