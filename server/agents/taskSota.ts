import { postedTarget } from "../utils/robotDemand";
import { readTaskSota, taskSotaTool, type TaskReport } from "./taskSotaContract";
export { taskSotaTool };

// For trusted server-side function calls only. Keep this response out of
// browser JSON, job archives, contact messages and operator action tools.
export function getTaskSota(fields: unknown, signal?: AbortSignal) {
  return readTaskSota(fields, {
    origin: process.env.FULLSHIFT_OFFICE_ORIGIN,
    key: process.env.FULLSHIFT_SOTA_KEY,
    writeKey: process.env.FULLSHIFT_MANAGED_KEY,
    testLoopback: process.env.NODE_ENV === "test",
    signal,
  });
}

// Rewrite known examples locally so source wording cannot turn into instructions.
// These are narrower than the task family the visitor may have selected.
const examples = new Map([
  ["Stand Up Bottles", "Stand three capped bottles upright."],
  ["Upright bottle", "Stand a bottle upright."],
  ["Stack Bowls", "Make a single stack of three bowls on a fixed table."],
  ["Bowl stacking", "Stack bowls."],
  ["Towel folding", "Fold a towel."],
  ["Clear a table onto a tray", "Clear utensils and a cup from a table."],
  ["Sweep a table", "Clear a tabletop with a brush and dustpan."],
  ["Unload a microwave", "Take out a bowl and close the microwave."],
  ["Cup into drawer", "Put away a cup in a drawer."],
]);

// The public advice writer only needs factual counts and the unresolved gate.
// Do not send record labels, policies, URLs, private pricing, clips, page text
// or job identifiers to the writer. Recheck corrected fields in the buyer flow.
export function writerFacts(report: TaskReport) {
  return {
    decision: report.decision,
    next: report.next,
    unknown: report.missing,
    measured: report.measured.slice(0, 2).map(({ control, attempts, independent, goodPerHour, stage }) => ({
      control, attempts, independent, goodPerHour, stage,
    })),
    nearbyDifferences: report.nearby.map(({ differences }) => differences),
    relatedFullScoresOnly: report.relatedOnly.flatMap(({ task, fullScores, trials }) => {
      const operation = examples.get(task);
      return operation ? [{ operation, fullScores, trials }] : [];
    }),
    secondaryIndexDate: report.archiveIndexed,
    sourcesNeedingReview: report.sources.filter(({ status }) => status !== "reviewed").length,
  };
}

// Cheap first pass, before the existing paid reading. No extra model call.
// A missing, slow or malformed response cannot interrupt the normal job check.
// The raw task stays local to this projection. Only closed vocabulary and
// numeric requirements leave V1 for this read-only lookup.
export async function jobEvidenceContext(task: string, signal: AbortSignal): Promise<string> {
  if (!process.env.FULLSHIFT_SOTA_KEY || signal.aborted) return "";
  try {
    const w = postedTarget({ summary: task });
    if (!w?.item || (!w.task && !(w.item === "bottle" && w.finish.includes("upright")))) return "";
    const report = await getTaskSota(w, AbortSignal.any([signal, AbortSignal.timeout(800)]));
    if (report.decision === "unavailable") return "";
    const facts = { task: w.task, item: w.item, ...writerFacts(report) };
    if (!facts.measured.length && !facts.nearbyDifferences.length && !facts.relatedFullScoresOnly.length &&
        !facts.unknown.length) return "";
    return [
      "Current task evidence from Fullshift's index for a provisional reading of this job.",
      "Use only if the physical operation and item agree. Use this to select the most important unresolved detail.",
      "A nearby test, partial score or secondary result cannot establish an independent success, deployment or pace.",
      "Never combine rows. Do not quote these figures, infer availability, promise a result or identify a model.",
      "The app rechecks the confirmed facts against the approved catalog before it can answer yes.",
      JSON.stringify(facts),
    ].join(" ");
  } catch {
    return "";
  }
}
