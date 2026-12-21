# BUG-026: Every Gemini video run is priced at a flat $0.30 per million tokens in the run's cost record: about a third of the real cost now, a sixth from 2027-01-01

- **Severity:** P2
- **Area:** Agents and money
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The same reading is written to two books at two prices. The job's own ledger is right; the run record, the rolling spend counters and the account's monthly overhead take all tokens at $0.30 per million, output included.

## What should happen

One price. accountSpendOverhead.ts promises each run's cost is "its priced usage, else its conservative reservation"; a model with no price row has neither. The hourly/daily stop (`BLUEPRINT_AGENT_COST_STOP_*`) is meant to bound real spend.

## Cause

The fallback price for an unknown model is a constant that is treated as a complete, known cost.

Where: server/utils/agentCostTelemetry.ts:599 (`pricingForModel`, no Gemini row), :617-627 (`estimateCostPerMillionTokens`, last line `return 0.3`), :659-677 (`cost_status: "model_pricing_unknown"`) and :909 (yet `spend_accounting_status: "complete"`); readers: server/agents/runtime.ts:1048 (`countedRunSpendUsd`, the rolling warn/stop counters), server/utils/accountSpendOverhead.ts (`runCost`) and server/routes/internal-account-spend-overhead.ts (the account's month sent to the Pipeline). The right price is in server/agents/adapters/site-assessment-budget.ts (`priceSiteAssessmentUsage`: $0.75 in / $3.75 out until 2027-01-01, then $1.50 / $7.50)

## When it happens

Every walkthrough reading (`capture_coverage`). Any other task on the Gemini adapter is priced the same way, but the footage review and the privacy screen have no live caller today.

## Evidence

`repro/05-agents-money/gemini-telemetry.repro.ts`
`npx vitest run repro/05-agents-money/gemini-telemetry`
```
200,000 tokens in, 10,000 out (8,000 of them thoughts)
2026-12: job ledger cost_usd 0.1875   run record / rolling counter / account month 0.063
2027-01: job ledger cost_usd 0.375    run record / rolling counter / account month 0.063
```

Existing guards and tests looked at: server/tests/account-spend-overhead.test.ts:60-65 feeds ready-made telemetry; no test pins Gemini's price in telemetry. The $0.30 fallback also covers gpt-5.4-mini, which has its own line.

## Proposed fix

Price a Gemini run with `priceSiteAssessmentUsage` (it takes the date), or have the adapter return its priced cost in `artifacts` as the other two adapters do and let the telemetry use it. For any other model without a row, report `reserved_unknown` or `unresolved`, not `complete` at $0.30. Trap: an unresolved run counts as unknown in the rolling counters and blocks every lane while a STOP is set, so price Gemini first.

## Acceptance checks

- [ ] A run of 200,000 in / 10,000 out on the Gemini model records $0.1875 on 2026-12-31 and $0.375 on 2027-01-01.
- [ ] The job ledger's cost and the run record's cost of the same reading are equal.
- [ ] A model with no price row is never recorded as `complete` with a made-up price.

## Related

- [BUG-027](BUG-027-a-gemini-reading-that-timed-out-after-it-was-sent-is.md): the same cost record
