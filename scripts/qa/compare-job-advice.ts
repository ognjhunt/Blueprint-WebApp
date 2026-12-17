// Paid, synthetic only. Preflight the entire set before contacting the provider.
// One routing attempt and one review per cell. No retries or production writes.
import { ZodError } from "zod";
import { getJobAdvice } from "../../server/utils/jobAdvice";
import { getUsableOpenAiApiKey, OPENAI_API_BASE_URL } from "../../server/utils/openaiApiHost";
import { casesFor } from "./job-advice-cases";
import { comparison, type Candidate, costUsd, prepare } from "./job-advice-benchmark";

const group = process.argv[3] ?? "low";
const { candidates, effort } = comparison(group);
const suite = process.argv[4] === "--long" ? "long" : "full";
if (process.argv.length > 5 || (process.argv[4] && suite === "full")) throw new Error("Expected optional --long");
const prepared = casesFor(suite).map(prepare);
const key = getUsableOpenAiApiKey();
if (process.argv[2] !== "--live" || !key) throw new Error("Requires --live and a configured OpenAI key.");

async function run(item: typeof prepared[number], model: Candidate) {
  const calls: { path: string; model: Candidate; usd: number | null; status?: number; ms?: number }[] = [];
  const started = performance.now();
  let outcome;
  try {
    const advice = await getJobAdvice(item.task, new AbortController().signal, async (path, body, signal) => {
      const selected = path === "decisions" ? "gpt-6-luna" : model;
      const call: typeof calls[number] = { path, model: selected, usd: null };
      calls.push(call);
      const start = performance.now();
      try {
        const response = await fetch(OPENAI_API_BASE_URL + "/" + path, {
          method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
          redirect: "error", signal, body: JSON.stringify(path === "decisions" ? body : { ...body, model: selected, reasoning: { effort } }),
        });
        call.status = response.status;
        if (!response.ok) throw new Error("HTTP");
        const data = await response.json();
        call.usd = costUsd(selected, path, data.usage);
        return data;
      } finally {
        call.ms = Math.round(performance.now() - start);
      }
    });
    outcome = { advice };
  } catch (err) {
    outcome = { error: err instanceof ZodError ? "schema" : err instanceof Error &&
      ["HTTP", "Unresponsive review"].includes(err.message) ? err.message :
      err instanceof Error && err.name === "TimeoutError" ? "timeout" : "invalid or unavailable" };
  }
  console.log(JSON.stringify({ id: item.id, suite, group, model, ms: Math.round(performance.now() - started), calls, ...outcome }));
  if (calls.some(c => c.status === 401 || c.status === 403)) throw new Error("Check model access.");
}

// Compare within the same time window and rotate launch order.
async function batch(offset: number, stride: number) {
  for (let i = offset; i < prepared.length; i += stride) {
    const item = prepared[i];
    await Promise.all(candidates.map((_, j) => run(item, candidates[(i + j) % candidates.length])));
  }
}
const lanes = candidates.length === 1 ? 3 : 1;
await Promise.all(Array.from({ length: lanes }, (_, offset) => batch(offset, lanes)));
