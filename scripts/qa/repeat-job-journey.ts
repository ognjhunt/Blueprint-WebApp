import { outreachSuites } from "./job-advice-outreach";
// Bounded paid experiment. Always collect two independent generations, even
// when one complete run is below target. Stop immediately on incomplete data.
import { spawnSync } from "node:child_process";
import { mkdirSync, openSync, closeSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getUsableOpenAiApiKey } from "../../server/utils/openaiApiHost";
import { bankSuites } from "./job-advice-bank";
import { casesFor } from "./job-advice-cases";
import { prepare, estimatedJourneyUsd } from "./job-advice-benchmark";

const [flag, suite, out, ...extra] = process.argv.slice(2);
const groups = [...bankSuites, ...outreachSuites, "reasoning", "diagnostic"];
if (flag === "--estimate" && !out && (!suite || groups.includes(suite))) {
  const plan = (suite ? [suite] : groups.filter(g => g !== "pilot" && g !== "diagnostic" && !outreachSuites.includes(g))).map(name => ({
    suite: name, jobs: casesFor(name).length,
  }));
  const attempts = 2 * plan.reduce((n, item) => n + item.jobs, 0);
  console.log(JSON.stringify({ plan, assessments: attempts, judgments: attempts,
    estimatedUsd: Number(estimatedJourneyUsd(attempts).toFixed(2)),
    basis: "Historical Sol low and Luna average. Actual usage and cache prices vary." }, null, 2));
  process.exit(0);
}
if (flag !== "--live" || !groups.includes(suite) || !out || extra.length || !getUsableOpenAiApiKey())
  throw Error("Requires --live business|business-new|outreach|outreach-new|pilot|diagnostic|development|paraphrases|reasoning|reserve <new-directory> and a configured key");
const jobs = casesFor(suite);
jobs.forEach(prepare);
// Optional launch limit for expensive paired runs. Recheck using the first
// pass before launching the second. This is a forecast, not a billing cap.
const limit = Number(process.env.JOB_EVAL_PLAN_USD ?? Infinity);
function preflight(projected: number) {
  console.error("Estimated paired spend $" + projected.toFixed(2));
  if (!(limit >= projected)) throw Error("Projected run exceeds JOB_EVAL_PLAN_USD");
}
preflight(estimatedJourneyUsd(jobs.length * 2));
mkdirSync(out);
function step(name: string, args: string[], file: string, allowMisses = false) {
  const fd = openSync(file, "wx", 0o600);
  try {
    const r = spawnSync(resolve("node_modules/.bin/tsx"), ["scripts/qa/" + name + ".ts", ...args],
      { stdio: ["ignore", fd, "inherit"], env: { ...process.env, NODE_ENV: "production" } });
    if (r.error || (r.status !== 0 && !(allowMisses && r.status === 1))) throw r.error ?? Error("Incomplete " + name);
    return r.status;
  } finally { closeSync(fd); }
}
console.error("Two runs of", jobs.length, "synthetic tasks with independent judgments.");
const paths = ["first", "second"].map(name => resolve(out, name));
for (const prefix of paths) {
  step("compare-job-advice", ["--live","sol-low","--" + suite], prefix + ".jsonl");
  step("assess-job-record", [prefix + ".jsonl"], prefix + ".ui", true);
  step("judge-job-advice", ["--live",prefix + ".ui"], prefix + ".grades");
  step("score-job-journey", [prefix], prefix + ".report", true);
  const { knownUsd, unknownCosts } = JSON.parse(readFileSync(prefix + ".report", "utf8"));
  console.error("Recorded spend for this pass $" + knownUsd.toFixed(4), "unknown costs", unknownCosts);
  if (prefix === paths[0] && limit !== Infinity) {
    if (unknownCosts) throw Error("Incomplete cost data. Stopped before second pass.");
    preflight(knownUsd + Math.max(knownUsd, estimatedJourneyUsd(jobs.length)));
  }
}
process.exitCode = step("score-job-journey", ["--repeat", ...paths], resolve(out, "repeat.report"), true);
