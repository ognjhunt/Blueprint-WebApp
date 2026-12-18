import { outreachSuites } from "./job-advice-outreach";
import { bankSuites } from "./job-advice-bank";
// One bounded experiment. No background spend, automatic retries, production
// traffic or self-editing of benchmarks. The parent supplies a fresh directory.
import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { resolve } from "node:path";
import { getUsableOpenAiApiKey } from "../../server/utils/openaiApiHost";
import { casesFor } from "./job-advice-cases";
import { prepare } from "./job-advice-benchmark";

const [opt, suite, directory, prior, ...extra] = process.argv.slice(2);
if (opt !== "--live" || ![...outreachSuites,...bankSuites,"reasoning","practice","holdout","transfer"].includes(suite) || !directory || extra.length ||
    (["reserve","holdout","transfer","outreach-new","business-new"].includes(suite) && prior) || !getUsableOpenAiApiKey())
  throw Error("Requires a key and --live business|business-new|outreach|outreach-new|practice|holdout|transfer|reasoning|development|reserve|paraphrases|pilot <new-directory> [prior-practice-directory]");
const jobs = casesFor(suite);
jobs.forEach(prepare);
const prefix = resolve(directory, "results");
mkdirSync(directory);
function run(bin: string, args: string[], ext: string) {
  const fd = openSync(prefix + ext, "wx", 0o600);
  try {
    const result = spawnSync(resolve("node_modules/.bin", bin), args,
      { stdio: ["ignore", fd, "inherit"], env: process.env });
    if (result.error) throw result.error;
    if (result.status === null) throw Error("Interrupted " + bin);
    return result.status;
  } finally { closeSync(fd); }
}
const qa = (script: string, args: string[], ext: string) =>
  run("tsx", ["scripts/qa/" + script + ".ts", ...args], ext);
if (run("vite", ["build"], ".build.log")) throw Error("Build failed");
console.error("Running", jobs.length, "synthetic jobs once each.");
if (qa("compare-job-advice", ["--live","sol-low","--" + suite], ".jsonl")) throw Error("Incomplete assessment run");
// Replay exits nonzero on answer misses. Keep those jobs in the denominator.
const replay = qa("replay-job-advice", [prefix + ".jsonl"], ".ui");
if (qa("judge-job-advice", ["--live",prefix + ".ui"], ".grades")) throw Error("Incomplete review");
const status = qa("score-job-journey", [prefix, ...(prior ? [resolve(prior,"results")] : [])], ".report");
console.error("Report", prefix + ".report");
process.exitCode = status || replay;
