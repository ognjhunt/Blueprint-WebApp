// Offline only. Input is one projected archive row or one application log per line.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const actions = new Map(Object.entries({
  credits: "Check the provider credit balance and confirm funding with the billing owner.",
  quota: "Check the provider project and organization spend and usage limits.",
  rate_limit: "Compare peak request and token demand with the provider limits and other workloads.",
  timeout: "Inspect provider latency and the assessment time budget.",
  disconnected: "Inspect request duration and client disconnects.",
  invalid_answer: "Inspect the response schema and recent model or prompt changes.",
  provider_http: "Check provider status and the HTTP status in service logs.",
  disabled: "Check the assessment feature setting and service configuration.",
  unavailable: "Check provider availability and assessment service configuration.",
  archive: "Check archive write errors and whether assessment outcomes are being retained.",
  other: "Inspect the assessment service logs for this window.",
}));

export async function summarize(lines, mode, peakChecks) {
  if (!["archive", "logs"].includes(mode)) throw Error("Choose archive or logs input.");
  if (peakChecks !== undefined && (!Number.isSafeInteger(peakChecks) || peakChecks < 1))
    throw Error("Expected peak checks per minute must be a positive integer.");
  const counts = { completed: 0, failed: 0, pending: 0 };
  const failures = new Map();
  let metered = 0, maxTokens = 0, ignored = 0, lineNumber = 0;
  for await (const line of lines) {
    lineNumber++;
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { throw Error("Invalid JSON at line " + lineNumber); }
    if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("Expected object at line " + lineNumber);
    let status = row.status;
    if (mode === "logs") {
      if (row.event === "job_review_completed") status = "completed";
      else if (row.event === "job_review_failed") status = "failed";
      else if (row.event === "job_check_archive_failed") {
        failures.set("archive", (failures.get("archive") ?? 0) + 1);
        continue;
      } else { ignored++; continue; }
    }
    if (!Object.hasOwn(counts, status)) throw Error("Unknown assessment status at line " + lineNumber);
    counts[status]++;
    if (status === "failed") {
      const reason = row.reason !== "archive" && actions.has(row.reason) ? row.reason : "other";
      failures.set(reason, (failures.get(reason) ?? 0) + 1);
    }
    if (mode === "archive" && Number.isSafeInteger(row.inputTokens) && row.inputTokens >= 0 &&
        Number.isSafeInteger(row.outputTokens) && row.outputTokens >= 0) {
      metered++;
      maxTokens = Math.max(maxTokens, row.inputTokens + row.outputTokens);
    }
  }
  return { counts, ignored, meteredAttempts: metered, maxObservedTokensPerAttempt: metered ? maxTokens : null,
    scenarioChecksPerMinute: peakChecks ?? null,
    scenarioObservedTokensPerMinute: peakChecks && metered ? peakChecks * maxTokens : null,
    signals: Array.from(failures, ([reason, count]) => ({ reason, count, action: actions.get(reason) })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , mode, peak] = process.argv;
    const summary = await summarize(createInterface({ input: process.stdin, crlfDelay: Infinity }), mode,
      peak === undefined ? undefined : Number(peak));
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
