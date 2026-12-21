# BUG-027: A Gemini reading that timed out after it was sent is recorded as a complete run that cost $0

- **Severity:** P2
- **Area:** Agents and money
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`generateContent` was sent and then timed out, so Google may have billed it. The job's ledger keeps the $1.818624 hold, but the run record says cost 0, accounting `complete`; the rolling counter adds nothing and counts no unknown run; the account's month shows one run, none unpriced, $0.

## What should happen

runtime.ts (~:1079) says "Spend that cannot be told is never taken as zero (money fails closed)", and accountSpendOverhead.ts says "A finished run with no recorded cost is counted as such, never as zero". The OpenAI and Anthropic adapters return an `inference_reservation` for the same case.

## Cause

Missing usage is turned into zero tokens, and zero tokens into a known $0.

Where: server/agents/adapters/gemini-video.ts:679-end of catch (the failed result carries no usage and no reservation); server/utils/agentCostTelemetry.ts:395 (`readUsageArtifacts` reads missing usage as zeros) and :909 (`complete`); server/agents/runtime.ts:1048-1064; server/utils/accountSpendOverhead.ts (`runCost`)

## When it happens

A slow Gemini answer or a dropped connection during a walkthrough reading.

## Evidence

`repro/05-agents-money/gemini-telemetry.repro.ts`, the script of BUG-026:
```
run: failed "gemini_video_failed: The operation was aborted due to timeout"
job ledger call: state admitted, reserved_usd 1.818624
run record: cost_estimate_usd 0, conservative_spend_usd 0, spend_accounting_status "complete"
rolling counter: nano_usd 0, unknown_runs 0
account month: runs 1, unpriced_runs 0, usd 0
```

Existing guards and tests looked at: the runtime's unknown-spend path works for a thrown error and for a result with an `inference_reservation`; this adapter returns neither.

## Proposed fix

Once `generateContent` has been sent and no usage came back, return `inference_reservation` with the coverage reservation as unknown spend (the receipt is already in `coverage_inference_reservations`). Trap: a run that failed before any billable request (video fetch, sound removal, upload) must stay a known $0, or one bad file blocks every lane while a STOP is set.

## Acceptance checks

- [ ] A timed-out reading records a conservative spend of $1.818624 and is not `complete`.
- [ ] A reading that failed while fetching the video records $0 and `complete`.
- [ ] The account's month counts the timed-out run as unpriced or at its reservation.

## Related

- [BUG-026](BUG-026-every-gemini-video-run-is-priced-at-a-flat-0-30-per-million.md): the same cost record
