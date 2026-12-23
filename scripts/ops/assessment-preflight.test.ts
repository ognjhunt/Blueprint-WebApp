import { expect, it } from "vitest";
import { summarize } from "./assessment-preflight.mjs";

it("uses only recorded input and output, counts missing meters and preserves unknown headroom", async () => {
  const rows = [{status:"completed", inputTokens:90, outputTokens:30, cachedTokens:60, reasoningTokens:20},
    {status:"pending"}, {status:"failed", reason:"credits"}];
  const result = await summarize(rows.map(row => JSON.stringify(row)), "archive", 5);
  expect(result).toMatchObject({counts:{completed:1, failed:1, pending:1}, meteredAttempts:1,
    maxObservedTokensPerAttempt:120, scenarioObservedTokensPerMinute:600, signals:[{reason:"credits",count:1}]});
  expect(await summarize([], "archive", 5)).toMatchObject({maxObservedTokensPerAttempt:null, scenarioObservedTokensPerMinute:null});
});

it("keeps private values out of logs and distinguishes archive warnings from check failures", async () => {
  const rows = [{event:"job_review_failed", reason:"private value"}, {event:"job_check_archive_failed"},
    {event:"other"}];
  const result = await summarize(rows.map(row => JSON.stringify(row)), "logs");
  expect(result).toMatchObject({counts:{failed:1}, ignored:1, signals:[{reason:"other"}, {reason:"archive"}]});
  expect(JSON.stringify(result)).not.toContain("private value");
  await expect(summarize(["private value"], "logs")).rejects.toThrow("Invalid JSON at line 1");
});
