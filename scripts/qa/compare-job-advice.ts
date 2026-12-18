import { outreachSuites } from "./job-advice-outreach";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { bankSuites } from "./job-advice-bank";
// Paid, synthetic only. Preflight the entire set before contacting the provider.
// One review per cell. No retries or production writes.
import { digest } from "./job-advice-scorecard";
import { ZodError } from "zod";
import { getJobAdvice, reviewThrottle } from "../../server/utils/jobAdvice";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "../../server/utils/openaiApiHost";
import { casesFor } from "./job-advice-cases";
import { comparison, type Candidate, costUsd, prepare } from "./job-advice-benchmark";

const runId = randomUUID();
// Pin the actual working files, including uncommitted experiments.
const candidate = digest([
  "server/agents/job-advice-instructions.ts", "server/utils/jobAdvice.ts", "server/utils/jobCapacity.ts",
  "server/utils/jobEconomics.ts", "server/utils/jobMeasures.ts", "client/src/lib/jobAdvice.ts",
  "client/src/data/jobDemos.ts", "client/src/data/companiesNotJoined.ts",
  "scripts/qa/job-advice-benchmark.ts", "scripts/qa/job-advice-quality.ts", "scripts/qa/judge-job-advice.ts",
  "client/src/lib/jobAssessment.ts", "client/src/lib/jobCheck.ts", "client/src/lib/jobEstimate.ts",
  "client/src/components/site/JobAdvicePanel.tsx", "client/src/lib/jobMoney.ts", "client/src/components/site/PostEstimate.tsx",
  "client/src/components/site/JobVisual.tsx", "client/src/components/site/TaskEvidence.tsx",
  "client/src/lib/taskUpdates.ts", "client/src/components/site/TaskUpdates.tsx", "server/utils/taskUpdateInput.ts",
  "client/src/components/site/SiteCaptureStart.tsx", "scripts/qa/job-advice-rubric.ts", "scripts/qa/job-business-value.ts",
  "scripts/qa/assess-job-record.ts", "scripts/qa/replay-job-advice.ts", "scripts/qa/job-advice-scorecard.ts",
].map(path => readFileSync(path, "utf8")));
const group = process.argv[3] ?? "low";
const { candidates, effort } = comparison(group);
const suite = process.argv[4]?.slice(2) ?? "full";
if (process.argv.length > 5 || (process.argv[4] && ![...[...bankSuites,...outreachSuites].map(s => "--" + s),"--diagnostic","--reasoning","--transfer", "--holdout", "--practice", "--long", "--validation", "--stress", "--goals", "--demos"].includes(process.argv[4])))
  throw new Error("Expected optional --business, --business-new, --outreach, --outreach-new, --diagnostic, --reasoning, --transfer, --holdout, --practice, --long, --validation, --goals, --demos or --stress");
const prepared = casesFor(suite).map(s => ({ ...prepare(s), scenario: digest(s) }));
const key = getUsableOpenAiApiKey();
if (process.argv[2] !== "--live" || !key) throw new Error("Requires --live and a configured OpenAI key.");

// Slow all lanes on provider throttling. Count the failed request once
// and keep the wait outside the measured assessment latency.
let resumeAt = 0;
async function run(item: typeof prepared[number], model: Candidate) {
  const calls: { path: string; model: Candidate; usd: number | null; status?: number; ms?: number }[] = [];
  const started = performance.now();
  let quotaExhausted = false;
  let reason = "";
  let outcome;
  try {
    const advice = await getJobAdvice(item.task, new AbortController().signal, async (path, body, signal) => {
      const call: typeof calls[number] = { path, model, usd: null };
      calls.push(call);
      const start = performance.now();
      try {
        const response = await fetch(OPENAI_API_BASE_URL + "/" + path, {
          method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
          redirect: "error", signal, body: JSON.stringify({ ...body, model, reasoning: { effort } }),
        });
        call.status = response.status;
        if (response.status === 429) {
          const error = (await response.json().catch(() => null))?.error;
          reason = reviewThrottle(error);
          quotaExhausted = reason !== "rate_limit";
          const retry = response.headers.get("retry-after");
          const delay = Number(retry) * 1000 || Date.parse(retry ?? "") - Date.now();
          resumeAt = Math.max(resumeAt, Date.now() + (delay > 0 ? delay : 60000));
        }
        if (!response.ok) throw new Error("HTTP");
        const data = await response.json();
        call.usd = costUsd(model, path, data.usage);
        return data;
      } finally {
        call.ms = Math.round(performance.now() - start);
      }
    });
    outcome = { advice };
  } catch (err) {
    outcome = { error: quotaExhausted ? reason : err instanceof ZodError ? "schema" : err instanceof Error &&
      err.message === "HTTP" ? err.message :
      err instanceof Error && err.name === "TimeoutError" ? "timeout" : "invalid or unavailable" };
  }
  console.log(JSON.stringify({ runId, candidate, id: item.id, scenario: item.scenario, suite, group, model, ms: Math.round(performance.now() - started), calls, ...outcome }));
  if (quotaExhausted) throw new Error("Evaluation stopped due to exhausted " + reason + ". The run is incomplete.");
  if (calls.some(c => c.status === 401 || c.status === 403)) throw new Error("Check model access.");
}

// Compare within the same time window and rotate launch order.
async function batch(offset: number, stride: number) {
  for (let i = offset; i < prepared.length; i += stride) {
    while (Date.now() < resumeAt) await new Promise(resolve => setTimeout(resolve, resumeAt - Date.now()));
    const item = prepared[i];
    await Promise.all(candidates.map((_, j) => run(item, candidates[(i + j) % candidates.length])));
  }
}
const lanes = outreachSuites.includes(suite) ? 6 : bankSuites.includes(suite) ? 12 : candidates.length === 1 ? 3 : 1;
await Promise.all(Array.from({ length: lanes }, (_, offset) => batch(offset, lanes)));
