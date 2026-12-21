# BUG-082: The name check on free text is held at one request but can pay for two: after an OpenAI timeout the job is charged above its hold

- **Severity:** P3 (about one cent a pass; the cap can be passed by that much)
- **Area:** Agents and money
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The free-text pass can start on OpenAI, time out, and move once to Anthropic. Both requests are then counted in the settlement, but only one was held against the job's cap.

## What should happen

jobLaneSpend.ts:55: "A switch to another provider is a second request: `laneRunMaximumUsd` holds it." runtime.ts:646: "a job lane that can switch is held at two requests". server/tests/site-task-follow-up-failover.test.ts:150-183 and :232 pin exactly this for the follow-up lane ("Inside what was held: the hold covers both requests").

## Cause

`passMaximumUsd` was not moved to `laneRunMaximumUsd` when the outage switch was added (finding R3, 2026-12-02).

Where: server/utils/freeTextScreening.ts:368-383 (`passMaximumUsd` uses `laneCallMaximumUsd`); server/utils/jobLaneSpend.ts:118-131 (`laneRunMaximumUsd`, which every other lane uses, doubles the hold when a second provider can be reached)

## When it happens

A job started under Privacy 2026-11-13.1 or later, both providers configured, OpenAI times out on a pass, and Anthropic's answer has no usage or a long one. With normal usage the sum stays inside the single hold by luck of the input ceiling.

## Evidence

`repro/05-agents-money/free-text-hold.repro.ts`
`npx vitest run repro/05-agents-money/free-text-hold`
```
openai calls 1 (timeout), anthropic calls 1
usage reported:     held 0.0129  settled 0.010407
usage not reported: held 0.0129  settled 0.0233  above_reservation: true
```

Existing guards and tests looked at: `planJobLaneReservation` checks only the held figure; the settlement above it is recorded, not refused.

## Proposed fix

Use `laneRunMaximumUsd("free_text_redaction", promptBytes, { scripted: Boolean(redactorOverride) })` in `passMaximumUsd`. Trap: tests that fill a job to just under its cap with free-text holds will need the doubled figure.

## Acceptance checks

- [ ] With both providers reachable, the pass's `admission.maximum_cost_usd` is twice one request's maximum.
- [ ] After a timeout and an Anthropic answer without usage, the settlement has no `above_reservation`.
