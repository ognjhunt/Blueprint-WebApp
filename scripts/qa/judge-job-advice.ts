import { currentDemos } from "../../client/src/data/jobDemos";
import { relatedExample } from "../../client/src/data/companiesNotJoined";
import { businessQuestions, readBusiness } from "./job-business-value";
import { digest, type Replay } from "./job-advice-scorecard";
// Paid opt-in evaluation of synthetic browser replays only. No site requests,
// Firebase or real user traffic. One Decisions call per displayed assessment.
import { readFileSync } from "node:fs";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "../../server/utils/openaiApiHost";
import { casesFor } from "./job-advice-cases";
import { costUsd, prepare } from "./job-advice-benchmark";
import { dimensions, questionsFor, readGrades } from "./job-advice-rubric";

const key = getUsableOpenAiApiKey();
if (process.argv[2] !== "--live" || !key || process.argv.length !== 4) throw Error("Expected --live <synthetic-replay.jsonl> and a configured key");
const rows: Replay[] = readFileSync(process.argv[3], "utf8").trim().split("\n").map(line => JSON.parse(line));
const suite = rows[0].suite;
const fixtures = casesFor(suite);
const results = new Map(rows.map(row => [row.id, row]));
if (rows.length !== fixtures.length || rows.some(row => row.suite !== suite)) throw Error("Expected one complete synthetic replay");
const queue = fixtures.map(s => {
  const row = results.get(s.id);
  if (!row || !Array.isArray(row.missed) || !["reviewed", "clarification", "local fallback", "failed"].includes(row.mode))
    throw Error("Invalid replay");
  const visible = row.visible;
  if (row.mode === "reviewed" && (!visible?.answer || !("diagram" in visible))) throw Error("Missing displayed result");
  // The critic sees the evidence behind a displayed attribution. It must
  // still decide whether that evidence actually applies to the customer's job.
  const report = relatedExample(s.kind);
  const source = report.current && report.example && visible?.answer.includes(report.example.company)
    ? { company: report.example.company, claim: report.example.summary } : undefined;
  const clips = currentDemos().filter(d => visible?.answer.includes(d.title) && visible.answer.includes(d.source))
    .map(({ title, source, scope }) => ({ title, source, scope }));
  const reviewerContext = { decision: s.focus, source, clips, listedOffers: 0 };
  return { ...row, reviewerContext, outreach: s.outreach, replay: digest(row), task: prepare(s).task };
});
const model = "gpt-6-luna";
const count = Object.fromEntries(dimensions.map(d => [d, { passed: 0, graded: 0 }]));
let graded = 0, failed = 0, usd = 0, missingUsage = 0;
let stopped = false;
async function grade({ id, replay, mode, task, visible, missed, outreach, calculator, reviewerContext }: typeof queue[number]) {
  if (mode !== "reviewed" || !visible) {
    console.log(JSON.stringify({ id, replay, mode, missed, grades: null }));
    return;
  }
  const hasDiagram = !!visible.diagram;
  const start = Date.now();
  try {
    const response = await fetch(OPENAI_API_BASE_URL + "/decisions", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      redirect: "error", signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ model, input: JSON.stringify({ task, ...visible, calculator, reviewerContext }),
        questions: [...questionsFor(hasDiagram, outreach), ...businessQuestions] }),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    const data = await response.json();
    const cost = costUsd(model, "decisions", data.usage);
    if (cost === null) missingUsage++;
    else usd += cost;
    const business = readBusiness(data.answers);
    const grades = readGrades(data.answers.filter((a: { name: string }) => !a.name.startsWith("business_")), hasDiagram, outreach);
    for (const d of dimensions) {
      if (grades[d] === "absent") continue;
      count[d].graded++;
      if (grades[d] === "pass") count[d].passed++;
    }
    console.log(JSON.stringify({ id, replay, mode, missed, grades, business, usd: cost, ms: Date.now() - start }));
    graded++;
  } catch (err) {
    failed++;
    const error = err instanceof Error && err.message.startsWith("HTTP ") ? err.message : "unavailable or invalid grades";
    console.log(JSON.stringify({ id, replay, mode, missed, error }));
    process.exitCode = 1;
    if (error.startsWith("HTTP ")) stopped = true;
  }
}
// No retries and no silently dropped rows. Keep the original small runs serial.
await Promise.all(Array.from({ length: queue.length > 30 ? 6 : 1 }, async () => {
  while (!stopped && queue.length) await grade(queue.shift()!);
}));
console.error(JSON.stringify({ model, suite, total: rows.length, graded, failed, count, knownUsd: usd, missingUsage }));
