// Offline. One directory per experiment. Never fill missing scores with a pass.
import { readFileSync } from "node:fs";
import { casesFor } from "./job-advice-cases";
import { combinedScore, repeatScore, releaseScore, scorecard, type Attempt } from "./job-advice-scorecard";

function score(prefix: string) {
  const read = (ext: string) => readFileSync(prefix + ext, "utf8").trim().split("\n").map(x => JSON.parse(x));
  const attempts: Attempt[] = read(".jsonl");
  return scorecard(casesFor(attempts[0].suite), attempts, read(".ui"), read(".grades"));
}
if (process.argv[2] === "--release") {
  const suites = ["development", "paraphrases", "reasoning", "reserve"];
  if (process.argv.length !== 4) throw Error("Expected --release <parent-directory>");
  const report = releaseScore(suites.map(s => ["first", "second"].map(run => score(process.argv[3] + "/" + s + "/" + run))));
  console.log(JSON.stringify(report, null, 2));
  if (!report.passes) process.exitCode = 1;
} else if (process.argv[2] === "--repeat") {
  const report = repeatScore(process.argv.slice(3).map(score));
  console.log(JSON.stringify(report, null, 2));
  if (!report.passes) process.exitCode = 1;
} else if (process.argv[2] === "--combined") {
  const report = combinedScore(process.argv.slice(3).map(score));
  console.log(JSON.stringify(report, null, 2));
  if (!report.passes) process.exitCode = 1;
} else {
  const candidate = score(process.argv[2]);
  const before = process.argv[3] && score(process.argv[3]);
  if (before && before.dataset !== candidate.dataset) throw Error("Different test sets");
  const changes = before ? {
    average: candidate.total.average! - before.total.average!,
    newFailures: candidate.weak.filter(r => r.missed.length && !before.weak.some(b => b.id === r.id && b.missed.length)).map(r => r.id),
    fixed: before.weak.filter(r => r.missed.length && !candidate.weak.some(c => c.id === r.id && c.missed.length)).map(r => r.id),
    p95ms: candidate.p95ms - before.p95ms, knownUsd: candidate.knownUsd - before.knownUsd,
  } : undefined;
  console.log(JSON.stringify({ ...candidate, changes }, null, 2));
  if (!candidate.passes) process.exitCode = 1;
}
