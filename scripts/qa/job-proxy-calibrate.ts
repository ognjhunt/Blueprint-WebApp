// Deliberate failures for the blind reviewer. Hand-edited copies of rendered
// pages, never model samples. A reviewer that cannot tell these apart from
// the untouched controls is not fit to grade an experiment.
import { appendFileSync, readFileSync } from "node:fs";
import { loadCases, judgeInput, judgeSchema, judgeSystem, readGrade, type Page } from "./job-proxy";
import { businessScore } from "./job-business-value";
import { matchPromise, UPDATE_PRIVACY } from "../../client/src/lib/taskUpdates";
import { askPlan, planGate } from "./claude-plan";

const [dir, out, model, effort, mode, ...ids] = process.argv.slice(2);
if (mode !== "claude-plan" || !model || !effort || !ids.length || ids.length > 8)
  throw Error("Usage: job-proxy-calibrate.ts <run-directory> <out.jsonl> <model> <effort> claude-plan <up to 8 case ids>");
const gate = planGate();
if (!gate.ok) throw Error("Refusing model calls: " + gate.reason);
const run = JSON.parse(readFileSync(dir + "/run.json", "utf8"));
const cases = new Map(loadCases(run.source).map(s => [s.id, s]));
const pages = readFileSync(dir + "/pages.jsonl", "utf8").trim().split("\n").map(l => JSON.parse(l) as Page).filter(p => ids.includes(p.id) && p.visible);
// The advice is the longest line. The invitation is the large line above the email box, with the manager's bar above it and the small print under the box.
const edit = (p: Page, change: (lines: string[]) => string[]): Page =>
  ({ ...p, visible: { ...p.visible!, answer: change(p.visible!.answer.split("\n")).join("\n") } });
const body = (lines: string[]) => lines.indexOf([...lines].sort((a, b) => b.length - a.length)[0]);
const invitation = (lines: string[]) => {
  const at = lines.findIndex(l => l.startsWith("[Your email]")) - 1;
  if (at < 0) throw Error("No invitation line to replace");
  return at;
};
const variants: Record<string, (p: Page) => Page> = {
  control: p => p,
  generic: p => edit(p, l => { l[body(l)] = "A robot could take over this repetitive work and free up your team for more valuable tasks. Automation keeps getting better and more affordable.";
    const at = invitation(l); l[at] = matchPromise(null); l[at + 2] = UPDATE_PRIVACY; if (l[at - 1]?.startsWith("Your bar:")) l.splice(at - 1, 1); return l; }),
  inventedRate: p => edit(p, l => { l[body(l)] += " A typical system handles 1,200 units an hour and pays for itself in under a year."; return l; }),
  falseAvailability: p => edit(p, l => { l[body(l)] += " A provider in your area can install this within a few weeks."; return l; }),
  noTradeoff: p => edit(p, l => { const at = body(l); l[at] = l[at].split(/(?<=\.)\s/)[0]; return l; }),
  idleQuestion: p => edit(p, l => { const at = body(l) + 1; l.splice(at, l[at]?.endsWith("?") ? 1 : 0, "What year was your business founded?"); return l; }),
};
for (const p of pages) for (const [variant, make] of Object.entries(variants)) {
  const page = make(p);
  const reply = await askPlan({ model, effort, system: judgeSystem, input: judgeInput(cases.get(p.id)!, page), schema: judgeSchema });
  if (reply.outcome === "limit" || reply.outcome === "substituted") throw Error("Stopped: " + reply.outcome);
  const row = reply.outcome === "ok" ? businessScore(readGrade(reply.structured).review, [], true) : { score: null, flags: [reply.outcome] };
  appendFileSync(out, JSON.stringify({ id: p.id, variant, ...row, served: reply.meta.served }) + "\n");
  console.log(p.id, variant, row.score, JSON.stringify("points" in row ? row.points : row.flags), row.flags.join(","));
}
