// Opt-in provider smoke test. No production data, Firebase, staff tools or customer email.
// Each case makes one Responses request. No retries.
import { ZodError } from "zod";
import { getJobAdvice } from "../../server/utils/jobAdvice";
import { getUsableOpenAiApiKey } from "../../server/utils/openaiApiHost";
import { assessJob } from "../../client/src/lib/jobAssessment";

const cases = [
  { name: "order completion", kind: "packing_kitting", words: "We pack socks into mailers. We need 210 orders per shift without hiring.",
    answer: "Sealing and labeling", required: [/seal/i, /label/i], repeated: /which step|where.*pile/i },
  { name: "unattended recovery", kind: "other", words: "Our crew removes duvet covers from beds on weekend night shifts.",
    answer: "No one until morning", required: [/unattended|without help|without staff|overnight|without human|until morning/i, /stop|jam|recover|restart|snag|fault/i],
    repeated: /who (can|will|is)|anyone available/i },
  { name: "meal exception", kind: "food_portioning", words: "Scoop turkey onto trays. Never put meat on vegetarian trays. We need 400 meals an hour.",
    answer: "Label or barcode", required: [/label|barcode/i, /vegetarian|meat|turkey/i], repeated: /how.*identify|how.*marked/i },
] as const;

if (process.argv[2] !== "--live" || !getUsableOpenAiApiKey()) {
  throw new Error("Pass --live with a configured OpenAI key to run three synthetic reviews.");
}
for (const item of cases) {
  const { reviewTask, choice } = assessJob(item.words, item.kind, { priority: null, answer: item.answer });
  if (!choice) throw new Error("Invalid fixture");
  const start = Date.now();
  try {
    const result = await getJobAdvice(reviewTask, new AbortController().signal);
    const answer = [result.focus, result.approach, result.limitation, result.match].join(" ");
    const relevant = Boolean(result.focus && result.approach && result.limitation && result.match) && item.required.every(term => term.test(answer)) && !item.repeated.test(result.question ?? "");
    console.log(item.name, { relevant, elapsedMs: Date.now() - start, routedKind: result.kind ?? "unknown", goal: result.goal ?? "unknown" });
    if (!relevant) process.exitCode = 1;
  } catch (error) {
    const reason = error instanceof ZodError
      ? "Rejected fields " + error.issues.map(issue => issue.path.join(".") + " " + issue.code).join(", ")
      : error instanceof Error && ["Unavailable", "Invalid review"].includes(error.message)
      ? error.message : error instanceof TypeError ? "Provider connection failed" : "Timeout or invalid output";
    console.error(item.name, reason, Date.now() - start, "ms");
    process.exitCode = 1;
    if (reason === "Unavailable" || reason === "Provider connection failed") break;
  }
}
