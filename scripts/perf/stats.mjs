/**
 * Shared by the perf runner (`run-core-flow.mjs`) and `compare.ts`: flattening one pass's step records into named numbers,
 * medians with min and max across passes, and the summary tables.
 */
import fs from "node:fs";
import path from "node:path";

/** The figures shown in the tables, in order; `compare` reports these unless asked for all. */
export const HEADLINE = [
  "readyMs", "nav.ttfbMs", "nav.documentResponseEndMs", "nav.fcpMs", "nav.lcpMs", "nav.domContentLoadedMs", "nav.loadMs", "nav.cls",
  "cpu.taskMs", "cpu.scriptMs", "cpu.layoutMs", "cpu.styleMs",
  "longTasks.count", "longTasks.totalMs", "longTasks.longestMs", "loaf.count", "loaf.longestMs", "loaf.blockingMs",
  "frames.gapsOver50", "frames.longestGapMs", "interaction.maxEventMs", "interaction.p98EventMs",
  "typing.p50Ms", "typing.p95Ms", "typing.maxMs",
  "network.requests", "network.fromCache", "network.transferBytes", "network.decodedBytes", "network.jsTransferBytes", "network.jsDecodedBytes",
  "memory.heapUsedBytes", "memory.domNodes", "stepWallMs",
];
const SKIP = new Set(["api", "waterfall", "coverage", "note", "cpuProfileTop", "encodings", "url", "id", "actor", "kind", "lcpElement", "navType", "shifts",
  "transition", "cache"]);

/** Every numeric leaf of a step record, as "group.name" → number. */
export function flatten(record, prefix = "", out = {}) {
  for (const [key, value] of Object.entries(record)) {
    if (SKIP.has(key)) continue;
    const name = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "number" && Number.isFinite(value)) out[name] = value;
    else if (value && typeof value === "object" && !Array.isArray(value)) flatten(value, name, out);
  }
  return out;
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const stat = values => values.length ? { median: median(values), min: Math.min(...values), max: Math.max(...values), n: values.length } : null;

/** One profile's passes → per step, per figure: median, min, max; API patterns; server; peak heap. */
export function summarize(passes) {
  const steps = new Map();
  const api = new Map();
  for (const pass of passes) {
    for (const record of pass.steps) {
      const row = steps.get(record.id) ?? { id: record.id, actor: record.actor, kind: record.kind, url: record.url ?? null, values: {},
        transitions: new Set(), cache: record.cache ?? null };
      if (record.transition) row.transitions.add(record.transition);
      for (const [name, value] of Object.entries(flatten(record))) (row.values[name] ??= []).push(value);
      steps.set(record.id, row);
      for (const call of record.api ?? []) {
        const key = `${call.method} ${call.pattern}`;
        const entry = api.get(key) ?? { key, ms: [], statuses: {}, steps: new Set(), count: 0 };
        if (call.ms >= 0) entry.ms.push(call.ms);
        entry.count++;
        entry.statuses[call.status] = (entry.statuses[call.status] ?? 0) + 1;
        entry.steps.add(record.id);
        api.set(key, entry);
      }
    }
  }
  const server = {};
  for (const name of ["coldStartMs", "cpuSeconds", "rssMb"]) {
    const values = passes.map(pass => pass.server?.[name]).filter(value => typeof value === "number");
    if (values.length) server[name] = stat(values);
  }
  return {
    passes: passes.length,
    steps: [...steps.values()].map(row => ({ id: row.id, actor: row.actor, kind: row.kind, url: row.url,
      transition: row.transitions?.size ? [...row.transitions].join("/") : null, cache: row.cache,
      figures: Object.fromEntries(Object.entries(row.values).map(([name, values]) => [name, stat(values)])) })),
    api: [...api.values()].map(entry => ({ call: entry.key, perPass: entry.count / passes.length, medianMs: median(entry.ms),
      maxMs: entry.ms.length ? Math.max(...entry.ms) : null, statuses: entry.statuses, steps: [...entry.steps] }))
      .sort((a, b) => (b.medianMs ?? 0) - (a.medianMs ?? 0)),
    server,
    peakHeapBytes: stat(passes.map(pass => pass.peakHeapBytes).filter(Boolean)),
    passWallMs: stat(passes.map(pass => pass.meta?.passWallMs).filter(Boolean)),
    tapsAsked: [...new Set(passes.map(pass => JSON.stringify(pass.meta?.tapsAsked ?? [])))].map(text => JSON.parse(text)),
  };
}

const fmt = (value, name) => {
  if (value === null || value === undefined) return "–";
  if (/Bytes$/.test(name)) return value >= 1e6 ? `${(value / 1e6).toFixed(2)}M` : `${(value / 1e3).toFixed(1)}k`;
  if (name === "nav.cls") return value.toFixed(3);
  return Number.isInteger(value) ? String(value) : value >= 100 ? value.toFixed(0) : value.toFixed(1);
};
const cell = (figure, name) => !figure ? "–" : figure.n > 1 && figure.min !== figure.max
  ? `${fmt(figure.median, name)} (${fmt(figure.min, name)}–${fmt(figure.max, name)})` : fmt(figure.median, name);

/** The tables: navigation, interaction and CPU/stutter/memory, as Markdown. */
export function tables(profile, summary) {
  const lines = [];
  const table = (title, columns, rows) => {
    lines.push(`### ${profile}: ${title}`, "", `| step | ${columns.map(([label]) => label).join(" | ")} |`, `|---|${columns.map(() => "---").join("|")}|`);
    for (const row of rows) lines.push(`| ${row.id} | ${columns.map(([, name]) => name.startsWith("=") ? (row[name.slice(1)] ?? "–") : cell(row.figures[name], name)).join(" | ")} |`);
    lines.push("");
  };
  const nav = summary.steps.filter(row => row.kind === "navigation");
  const interaction = summary.steps.filter(row => row.kind === "interaction");
  const harness = summary.steps.filter(row => row.kind === "harness");
  table("navigation steps (ms unless noted; median (min–max)). how: document = a new document loaded, route = the app changed its page in place", [
    ["how", "=transition"], ["cache", "=cache"], ["ready", "readyMs"], ["TTFB", "nav.ttfbMs"], ["HTML end", "nav.documentResponseEndMs"], ["FCP", "nav.fcpMs"],
    ["LCP", "nav.lcpMs"], ["DCL", "nav.domContentLoadedMs"], ["load", "nav.loadMs"], ["CLS", "nav.cls"], ["req", "network.requests"], ["from cache", "network.fromCache"],
    ["wire", "network.transferBytes"], ["decoded", "network.decodedBytes"], ["JS wire", "network.jsTransferBytes"], ["JS decoded", "network.jsDecodedBytes"]], nav);
  table("interaction steps (ms; median (min–max))", [["ready", "readyMs"], ["max event", "interaction.maxEventMs"], ["p98 event", "interaction.p98EventMs"],
    ["key p50", "typing.p50Ms"], ["key p95", "typing.p95Ms"], ["key max", "typing.maxMs"], ["req", "network.requests"], ["wire", "network.transferBytes"]], interaction);
  table("CPU, stutter, memory, every browser step (main-thread ms; median (min–max))", [["task", "cpu.taskMs"], ["script", "cpu.scriptMs"],
    ["layout", "cpu.layoutMs"], ["style", "cpu.styleMs"], ["long tasks", "longTasks.count"], ["LT total", "longTasks.totalMs"], ["LT longest", "longTasks.longestMs"],
    ["LoAF", "loaf.count"], ["LoAF longest", "loaf.longestMs"], ["LoAF blocking", "loaf.blockingMs"], ["gaps>50", "frames.gapsOver50"],
    ["longest gap", "frames.longestGapMs"], ["heap", "memory.heapUsedBytes"], ["DOM nodes", "memory.domNodes"]], [...nav, ...interaction]);
  if (harness.length) table("harness calls between browser steps (wall ms)", [["wall", "stepWallMs"]], harness);
  lines.push(`### ${profile}: API calls made by the browser (all passes)`, "", "| call | per pass | median ms | max ms | statuses | steps |", "|---|---|---|---|---|---|");
  for (const row of summary.api) lines.push(`| ${row.call} | ${+row.perPass.toFixed(2)} | ${fmt(row.medianMs, "ms")} | ${fmt(row.maxMs, "ms")} | ${Object.entries(row.statuses).map(([status, count]) => `${status}×${count}`).join(" ")} | ${row.steps.slice(0, 4).join(", ")}${row.steps.length > 4 ? ", …" : ""} |`);
  lines.push("");
  const server = summary.server;
  lines.push(`### ${profile}: server and pass`, "", "| figure | median (min–max) |", "|---|---|",
    `| server cold start, process start → first healthy response (ms) | ${cell(server.coldStartMs, "ms")} |`,
    `| server CPU over the pass, utime+stime of the listening process and its children (s) | ${cell(server.cpuSeconds, "s")} |`,
    `| server RSS at the end of the pass (MB) | ${cell(server.rssMb, "MB")} |`,
    `| peak JS heap across the pass, after GC (bytes) | ${cell(summary.peakHeapBytes, "heapBytes")} |`,
    `| pass wall time (ms) | ${cell(summary.passWallMs, "ms")} |`, "");
  return lines.join("\n");
}

export function readPasses(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => /^iter-\d+\.json$/.test(name)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))
    .map(name => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"))).filter(pass => !pass.failed);
}
