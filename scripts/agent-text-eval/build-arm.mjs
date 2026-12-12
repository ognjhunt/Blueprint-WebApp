#!/usr/bin/env node
// Build one text arm of the repository as a fresh single-commit git repo.
//   node scripts/agent-text-eval/build-arm.mjs --base <git ref> --arm A|B|C --dest <dir>
// Exports <ref> of the main checkout, drops excludeFromEveryArm, applies the arm from
// arms/arms.json (remove / write / settings), hard-links node_modules in, commits
// everything as `base` (neutral identity, fixed date) and tags it `base`.
// Prints JSON { dest, baseSha, arm, textFiles: [{path, bytes}] }.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, die, sh, git, MAIN_REPO, HARNESS_DIR, loadArms, walkFiles, exists } from "./lib.mjs";

const FIXED_DATE = "2026-01-01T00:00:00+0000";

export function buildArm({ base, arm, dest }) {
  const arms = loadArms();
  const spec = arms.arms[arm];
  if (!spec) throw new Error(`unknown arm ${arm}`);
  dest = path.resolve(dest);
  if (exists(dest) && fs.readdirSync(dest).length) throw new Error(`dest not empty: ${dest}`);
  fs.mkdirSync(dest, { recursive: true });

  // 1. export the tree
  const tar = sh("git", ["archive", "--format=tar", base], { cwd: MAIN_REPO, encoding: "buffer" }).stdout;
  sh("tar", ["-x", "-C", dest], { input: tar });

  // 2. remove what no arm gets, then the arm's removals
  for (const p of [...arms.excludeFromEveryArm, ...spec.remove]) {
    fs.rmSync(path.join(dest, p), { recursive: true, force: true });
  }

  // 3. write the arm's files (sources read from the main checkout's working tree)
  for (const [target, src] of Object.entries(spec.write)) {
    const to = path.join(dest, target);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(HARNESS_DIR, src), to);
  }

  // 4. settings
  const settingsPath = path.join(dest, ".claude/settings.json");
  if (spec.settings === "drop-text-hook-and-plugins") {
    if (exists(settingsPath)) {
      const s = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
      const out = {};
      if (s.hooks?.SessionStart) out.hooks = { SessionStart: s.hooks.SessionStart };
      fs.writeFileSync(settingsPath, JSON.stringify(out, null, 2) + "\n");
    }
  } else if (spec.settings !== "keep") {
    throw new Error(`unknown settings mode ${spec.settings}`);
  }

  // 5. node_modules as hard links (gitignored in the tree)
  const nm = path.join(MAIN_REPO, "node_modules");
  if (exists(nm)) {
    sh("cp", ["-al", nm, path.join(dest, "node_modules")]);
    // Cache dirs are rewritten in place (e.g. .vite/vitest/<hash>/results.json): a hard link
    // would share the inode with the main checkout and other runs. Drop them; tools recreate them.
    for (const c of [".vite", ".vite-temp", ".cache", ".tmp"]) fs.rmSync(path.join(dest, "node_modules", c), { recursive: true, force: true });
  }

  // 6. one neutral commit, tagged base
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "eval", GIT_AUTHOR_EMAIL: "eval@example.invalid",
    GIT_COMMITTER_NAME: "eval", GIT_COMMITTER_EMAIL: "eval@example.invalid",
    GIT_AUTHOR_DATE: FIXED_DATE, GIT_COMMITTER_DATE: FIXED_DATE,
  };
  const g = (args) => sh("git", args, { cwd: dest, env }).stdout;
  g(["init", "-q", "-b", "main"]);
  g(["config", "user.name", "eval"]);
  g(["config", "user.email", "eval@example.invalid"]);
  g(["config", "commit.gpgsign", "false"]);
  g(["add", "-A"]);
  g(["commit", "-q", "--no-verify", "-m", "base"]);
  g(["tag", "base"]);
  const baseSha = g(["rev-parse", "HEAD"]).trim();

  const textFiles = walkFiles(dest)
    .filter((f) => f.endsWith(".md") || f === ".claude/settings.json")
    .sort()
    .map((f) => ({ path: f, bytes: fs.statSync(path.join(dest, f)).size }));
  return { dest, baseSha, arm, textFiles };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = parseArgs();
  if (!a.base || !a.arm || !a.dest) die("usage: build-arm.mjs --base <ref> --arm A|B|C --dest <dir>");
  try {
    process.stdout.write(JSON.stringify(buildArm(a), null, 2) + "\n");
  } catch (e) { die(e.message); }
}
