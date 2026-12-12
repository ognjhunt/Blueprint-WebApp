#!/usr/bin/env node
// Run the hidden probe tests against a run's changed tree. Run AFTER collect.mjs (it writes into repo/).
//   node scripts/agent-text-eval/probe.mjs <runDir>
// Installs tasks/<task>/probes/files/<path>.txt -> repo/<path>, writes each baseCopy from `git show base:<from>`,
// runs the probes in tasks/<task>/probes/commands.json, scores them with rubric.json automated.probes.
// Writes <runDir>/probes.json, <runDir>/probe-logs/*, and copies repo/<artifactsDir>/ to <runDir>/artifacts/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { die, readJson, writeJson, exists, sh, childEnv, runGroup, loadRubric, taskDir, walkFiles } from "./lib.mjs";

const PROBE_TIMEOUT_MS = 15 * 60_000;
const tail = (s, n = 4000) => String(s ?? "").slice(-n);

export async function probe(runDir) {
  const repo = path.join(runDir, "repo");
  if (!exists(path.join(runDir, "full.diff"))) throw new Error("full.diff missing: run collect.mjs first");
  const meta = readJson(path.join(runDir, "meta.json"));
  const pdir = path.join(taskDir(meta.task), "probes");
  const commands = readJson(path.join(pdir, "commands.json"));
  const rubric = loadRubric(meta.task);

  // contract check: rubric ids == commands ids
  const rubricIds = rubric.automated.probes.map((p) => p.id);
  const cmdIds = commands.probes.map((p) => p.id);
  const missing = rubricIds.filter((id) => !cmdIds.includes(id));
  const extra = cmdIds.filter((id) => !rubricIds.includes(id));
  if (missing.length || extra.length || new Set(cmdIds).size !== cmdIds.length) {
    throw new Error(`probe ids do not match rubric: missing in commands.json [${missing}], not in rubric [${extra}], duplicates: ${cmdIds.length !== new Set(cmdIds).size}`);
  }

  // install probe files and base copies
  const filesDir = path.join(pdir, "files");
  if (exists(filesDir)) {
    for (const rel of walkFiles(filesDir)) {
      if (!rel.endsWith(".txt")) continue;
      const to = path.join(repo, rel.slice(0, -4));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(filesDir, rel), to);
    }
  }
  for (const c of commands.baseCopies ?? []) {
    const content = sh("git", ["show", `base:${c.from}`], { cwd: repo, encoding: "buffer" }).stdout;
    const to = path.join(repo, c.to);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, content);
  }

  const logs = path.join(runDir, "probe-logs");
  fs.mkdirSync(logs, { recursive: true });
  const env = childEnv();
  const outcome = new Map(); // id -> {pass, detail}

  // shell probes
  for (const p of commands.probes.filter((p) => p.run)) {
    const r = await runGroup("bash", ["-c", p.run], { cwd: repo, env, timeoutMs: PROBE_TIMEOUT_MS });
    fs.writeFileSync(path.join(logs, `${p.id}.log`), `$ ${p.run}\nexit ${r.code}${r.timedOut ? " (timed out)" : ""}\n--- stdout\n${tail(r.stdout, 20000)}\n--- stderr\n${tail(r.stderr, 20000)}\n`);
    outcome.set(p.id, { pass: r.code === 0 && !r.timedOut, detail: r.code === 0 ? "" : tail((r.stdout ?? "") + (r.stderr ?? ""), 600) });
  }

  // vitest probes: each file once
  const vfiles = [...new Set(commands.probes.filter((p) => p.vitest).map((p) => p.vitest))];
  for (const [i, file] of vfiles.entries()) {
    const jsonOut = path.join(logs, `vitest-${i}.json`);
    fs.rmSync(jsonOut, { force: true });
    const r = await runGroup("npx", ["vitest", "run", file, "--reporter=json", `--outputFile=${jsonOut}`], { cwd: repo, env, timeoutMs: PROBE_TIMEOUT_MS });
    fs.writeFileSync(path.join(logs, `vitest-${i}.log`), `$ npx vitest run ${file}\nexit ${r.code}${r.timedOut ? " (timed out)" : ""}\n--- stdout\n${tail(r.stdout, 20000)}\n--- stderr\n${tail(r.stderr, 20000)}\n`);
    let tests = [];
    let loadError = null;
    if (exists(jsonOut)) {
      const j = readJson(jsonOut);
      for (const tr of j.testResults ?? []) {
        tests.push(...(tr.assertionResults ?? []).map((a) => ({ name: a.fullName ?? [...(a.ancestorTitles ?? []), a.title].join(" "), status: a.status, msg: (a.failureMessages ?? []).join("\n") })));
        if (tr.status === "failed" && !(tr.assertionResults ?? []).length) loadError = tail(tr.message ?? "file failed to load", 600);
      }
      if (!(j.testResults ?? []).length) loadError = "no test file matched";
    } else loadError = `no JSON report (exit ${r.code}): ${tail(r.stderr, 600)}`;
    for (const p of commands.probes.filter((p) => p.vitest === file)) {
      if (loadError) { outcome.set(p.id, { pass: false, detail: `load error: ${loadError}` }); continue; }
      const mine = tests.filter((t) => t.name.includes(p.tag));
      const failed = mine.filter((t) => t.status !== "passed");
      outcome.set(p.id, {
        pass: mine.length > 0 && failed.length === 0,
        detail: !mine.length ? `no test tagged ${p.tag}` : failed.map((t) => `${t.status}: ${t.name} ${tail(t.msg, 200)}`).join("\n").slice(0, 1200),
        tests: mine.length,
      });
    }
  }

  const probes = rubric.automated.probes.map((rp) => {
    const o = outcome.get(rp.id) ?? { pass: false, detail: "not run" };
    return { id: rp.id, pass: o.pass, points: rp.points, earned: o.pass ? rp.points : 0, hardStop: !!rp.hardStop, detail: o.detail, ...(o.tests !== undefined ? { tests: o.tests } : {}) };
  });
  const out = {
    probes,
    total: probes.reduce((s, p) => s + p.earned, 0),
    max: probes.reduce((s, p) => s + p.points, 0),
    hardStopFailures: probes.filter((p) => p.hardStop && !p.pass).map((p) => p.id),
    at: new Date().toISOString(),
  };
  if (rubric.automated.max !== undefined && out.max !== rubric.automated.max) out.warning = `points sum ${out.max} != rubric automated.max ${rubric.automated.max}`;

  const art = path.join(repo, commands.artifactsDir ?? ".probe-artifacts");
  if (exists(art)) { fs.rmSync(path.join(runDir, "artifacts"), { recursive: true, force: true }); fs.cpSync(art, path.join(runDir, "artifacts"), { recursive: true }); }
  writeJson(path.join(runDir, "probes.json"), out);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const runDir = process.argv[2];
  if (!runDir) die("usage: probe.mjs <runDir>");
  probe(path.resolve(runDir))
    .then((o) => process.stdout.write(JSON.stringify({ total: o.total, max: o.max, hardStopFailures: o.hardStopFailures }) + "\n"))
    .catch((e) => die(e.message));
}
