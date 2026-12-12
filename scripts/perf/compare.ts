/**
 * Compare two labelled runs of the core flow, step by step: median against median, absolute and per cent, with a change
 * smaller than the first run's own min–max spread marked "within noise".
 *
 *   npx tsx scripts/perf/compare.ts baseline my-change [--profile desktop|phone|both] [--all] [--changed-only]
 *
 * Reads output/perf/results/<label>/summary.json (written by run-core-flow.mjs). By default the headline figures; `--all`
 * every figure recorded; `--changed-only` hides rows within noise.
 */
import fs from "node:fs";
import path from "node:path";
import { HEADLINE } from "./stats.mjs";

const args = process.argv.slice(2);
const [labelA, labelB] = args.filter(value => !value.startsWith("--") && !["desktop", "phone", "both"].includes(value));
if (!labelA || !labelB) { console.error("usage: npx tsx scripts/perf/compare.ts <baseline-label> <other-label> [--profile desktop|phone|both] [--all] [--changed-only]"); process.exit(2); }
const at = args.indexOf("--profile");
const profileArg = at >= 0 ? args[at + 1] : "both";
const profiles = profileArg === "both" ? ["desktop", "phone"] : [profileArg];
const all = args.includes("--all"), changedOnly = args.includes("--changed-only");

type Figure = { median: number; min: number; max: number; n: number } | null;
type Summary = { profiles: Record<string, { passes: number; steps: Array<{ id: string; figures: Record<string, Figure> }>;
  api: Array<{ call: string; medianMs: number | null; perPass: number }>; server: Record<string, Figure>; peakHeapBytes: Figure }> };
const load = (label: string): Summary => {
  const file = path.join("output/perf/results", label, "summary.json");
  if (!fs.existsSync(file)) { console.error(`No ${file}; run scripts/perf/run-core-flow.mjs --label ${label} first.`); process.exit(2); }
  return JSON.parse(fs.readFileSync(file, "utf8"));
};
const A = load(labelA), B = load(labelB);
const num = (value: number) => Math.abs(value) >= 1000 ? value.toFixed(0) : Math.abs(value) >= 10 ? value.toFixed(1) : value.toFixed(3).replace(/\.?0+$/, "") || "0";

type Row = [string, string, string, string, string, string, string];
function compareFigure(name: string, a: Figure, b: Figure): Row | null {
  if (!a || !b) return null;
  const delta = b.median - a.median;
  const spread = a.max - a.min;
  const percent = a.median ? (100 * delta) / Math.abs(a.median) : delta ? Infinity : 0;
  const verdict = delta === 0 ? "same" : Math.abs(delta) <= spread ? "within noise" : delta < 0 ? "LOWER" : "HIGHER";
  if (changedOnly && (verdict === "within noise" || verdict === "same")) return null;
  return ["", name, num(a.median), num(b.median), `${delta > 0 ? "+" : ""}${num(delta)}`,
    Number.isFinite(percent) ? `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%` : "n/a", `${verdict} (A spread ${num(spread)})`];
}

for (const profile of profiles) {
  const a = A.profiles[profile], b = B.profiles[profile];
  if (!a || !b) { console.log(`\n${profile}: missing in ${!a ? labelA : labelB}`); continue; }
  console.log(`\n=== ${profile}: ${labelA} (A, ${a.passes} passes) → ${labelB} (B, ${b.passes} passes). Lower is better for every figure. ===`);
  const rows: Row[] = [];
  const bSteps = new Map(b.steps.map(step => [step.id, step]));
  for (const step of a.steps) {
    const other = bSteps.get(step.id);
    if (!other) { rows.push([step.id, "(step missing in B)", "", "", "", "", ""]); continue; }
    const names = all ? Object.keys(step.figures) : HEADLINE.filter(name => name in step.figures);
    const stepRows = names.map(name => compareFigure(name, step.figures[name], other.figures[name])).filter(Boolean) as Row[];
    if (stepRows.length) { stepRows[0][0] = step.id; rows.push(...stepRows); }
  }
  for (const step of b.steps) if (!a.steps.some(s => s.id === step.id)) rows.push([step.id, "(new in B)", "", "", "", "", ""]);
  for (const name of Object.keys(a.server ?? {})) {
    const row = compareFigure(name, a.server[name], b.server?.[name]);
    if (row) { row[0] = "server"; rows.push(row); }
  }
  const heap = compareFigure("peakHeapBytes", a.peakHeapBytes, b.peakHeapBytes);
  if (heap) { heap[0] = "pass"; rows.push(heap); }
  const header: Row = ["step", "figure", "A median", "B median", "Δ", "Δ %", "verdict"];
  const widths = header.map((_, column) => Math.max(...[header, ...rows].map(row => row[column].length)));
  for (const row of [header, ...rows]) console.log(row.map((value, column) => column >= 2 && column <= 5 ? value.padStart(widths[column]) : value.padEnd(widths[column])).join("  "));
  console.log(`\nAPI calls (median ms, A → B):`);
  const bApi = new Map(b.api.map(row => [row.call, row]));
  for (const row of a.api) {
    const other = bApi.get(row.call);
    if (!other || row.medianMs === null || other.medianMs === null) continue;
    const delta = other.medianMs - row.medianMs;
    if (changedOnly && Math.abs(delta) < 5) continue;
    console.log(`  ${row.call.padEnd(60)} ${num(row.medianMs).padStart(8)} → ${num(other.medianMs).padStart(8)}  (${delta > 0 ? "+" : ""}${num(delta)})`);
  }
}
console.log("\n\"within noise\": |Δ| is no larger than A's own min–max spread across its passes. A real change should clear it on several related figures.");
