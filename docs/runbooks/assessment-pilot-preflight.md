# Assessment capacity for the paid pilot

Use a recent, representative time window. Record the window, source and any excluded test traffic with the results. To estimate peak demand, include existing assessment traffic and user-initiated retries. The $250 media budget alone does not establish checks per minute.

From the repository root, run the offline report with an existing local NDJSON projection of privateJobChecks. Include one row per attempt with status, reason, inputTokens and outputTokens when recorded. The staff archive list omits token counters. Keep task text, sealed fields, contact details and record IDs out of the projection.

    node scripts/ops/assessment-preflight.mjs archive 5 < assessment-metadata.ndjson

Replace 5 with the planned peak checks per minute. The report multiplies that peak by the largest recorded input-plus-output token use in the sample. Cached and reasoning tokens are included in their respective totals. Missing telemetry reduces coverage. The result is a scenario, not the provider's rate-limit accounting or a guaranteed ceiling. Pending rows may still be running. Recheck older pending rows against the service logs.

Compare planned requests and token demand with current model-specific project/organization limits, other traffic and the provider's token reservation rules. Separately verify available credits and billing limits in the provider account. Without those readings, production headroom and cash runway remain unknown.

For failure triage, use a separate local export of the service's structured JSON logs from the pilot window, one application log object per line. Unwrap the application JSON if the hosting platform adds an envelope.

    node scripts/ops/assessment-preflight.mjs logs < assessment-service.ndjson

Review counts and the action for each observed signal. Archive warnings count storage events and can occur on successful checks. Compare with archive outcomes for the same window without adding the two totals. Unrelated events are counted as ignored. An empty sample gives no evidence of health. The report runs on demand and makes no network calls, schedules no alerts and changes no intake behavior.
