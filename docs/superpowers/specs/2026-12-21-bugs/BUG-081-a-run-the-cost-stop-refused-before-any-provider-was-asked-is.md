# BUG-081: A run the cost stop refused before any provider was asked is charged to the job in full

- **Severity:** P3 ($0.013 to $0.031 for each refused run; it also uses up the lane's tries)
- **Area:** Agents and money
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the cost stop); code-reading (the adapter's early returns)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

With a cost stop set and reached, `runAgentTask` returns a failed result without asking a provider. The lane then settles its hold as "unknown, counts in full".

## What should happen

`runCostUsd` documents "0 when the runtime made no provider request (`inference_not_invoked`, or a run refused before the call)".

## Cause

The refusal does not say that no request was made.

Where: server/agents/runtime.ts:1593-1622 (the stopped result has only `cost_guardrail` in its artifacts; the branch just above it, :1588, does set `inference_not_invoked: true`); the same omission in server/agents/adapters/openai-responses.ts:178-191, :228-259, :272-303 (returns before the request); server/utils/jobLaneSpend.ts (`runCostUsd`)

## When it happens

Only where `BLUEPRINT_AGENT_COST_STOP_*` is set (optional, DEPLOYMENT.md:275; not in render.yaml) and the threshold is reached. Then every lane call of every job is charged until the window moves on.

## Evidence

`repro/05-agents-money/cost-stop.repro.ts`
`npx vitest run repro/05-agents-money/cost-stop`
```
BLUEPRINT_AGENT_COST_STOP_DAY_USD=10, $10.50 already counted; provider requests made: 0
run error: "Agent runtime cost stop threshold reached for lastDay: $10.5000."
follow-up 1  settlement 0.0256  basis "unknown_counts_in_full"
follow-up 2  settlement 0.0256  basis "unknown_counts_in_full"
free text    settlement 0.0129  basis "unknown_counts_in_full"
```

Existing guards and tests looked at: no test pins the settlement of a stopped run.

## Proposed fix

Add `inference_not_invoked: true` to the stopped result and to the adapter's returns that come before the first request. Trap: an adapter return after an earlier request in the same run (a correction round) must not say it.

## Acceptance checks

- [ ] A lane call refused by the cost stop settles at $0 with basis `no_provider_request`.
- [ ] A run refused after one answered request still settles at that request's cost.

## Related

- [BUG-002](BUG-002-a-walkthrough-reading-that-gemini-refused-before-generating.md): holds and refusals that never reached a provider
