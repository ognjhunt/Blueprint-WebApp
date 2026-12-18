import { digest } from "./job-advice-scorecard";
// Paid opt-in evaluation of synthetic browser replays only. No site requests,
// Firebase or real user traffic. One Decisions call per displayed assessment.
import { readFileSync } from "node:fs";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "../../server/utils/openaiApiHost";
import { casesFor } from "./job-advice-cases";
import { costUsd, prepare } from "./job-advice-benchmark";
import { dimensions, questionsFor, readGrades } from "./job-advice-rubric";

type View = { answer: string; diagram: object | null };
type Replay = { suite: string; id: string; mode: string; missed: string[]; visible?: View };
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
  return { ...row, replay: digest(row), task: prepare(s).task };
});
const model = "gpt-6-luna";
const count = Object.fromEntries(dimensions.map(d => [d, { passed: 0, graded: 0 }]));
let graded = 0, failed = 0, usd = 0, missingUsage = 0;
let stopped = false;
async function grade({ id, replay, mode, task, visible, missed }: typeof queue[number]) {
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
      body: JSON.stringify({ model, input: JSON.stringify({ task, ...visible }), questions: questionsFor(hasDiagram) }),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    const data = await response.json();
    const cost = costUsd(model, "decisions", data.usage);
    if (cost === null) missingUsage++;
    else usd += cost;
    const grades = readGrades(data.answers, hasDiagram);
    for (const d of dimensions) {
      if (grades[d] === "absent") continue;
      count[d].graded++;
      if (grades[d] === "pass") count[d].passed++;
    }
    console.log(JSON.stringify({ id, replay, mode, missed, grades, usd: cost, ms: Date.now() - start }));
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
