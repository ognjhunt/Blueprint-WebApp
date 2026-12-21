# BUG-077: A failed or unknown customer email is marked as reported before anyone is told, so a failed alert is never repeated

- **Severity:** P3
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the outbox case); code-reading (the other two)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The "already alerted" marker is written before Slack and email are tried, and `{ sent: false }` from either is dropped. If both refuse, that lost customer email is never reported again.

## What should happen

The sibling alerts say "an alert neither took goes out again on the next pass" (docs/runbooks/beta-monitoring.md, Withdrawal notice row; `withdrawalNoticeAlerts.ts`, `accountDeletionAgeAlerts.ts`, `websitePreparationOpsAlerts.ts` mark delivered only after one of the two took it). The runbook's first line: "the failure that matters most is a request (or a customer email) that nobody sees".

## Cause

The older alert was not moved to the claim-then-mark-delivered pattern.

Where: server/utils/betaOpsMonitor.ts:248-318 (`alertOutboxRowsOnce`: marker created first, both channels' results ignored); same order in server/utils/providerOutageAlerts.ts:14-31 (`open: true` before the send) and server/utils/unknownPipelineCode.ts:19-48

## When it happens

Customer emails fail for good mostly because Resend is refusing (key, domain, quota), and then the ops email fails too; Slack is the only channel left, and one webhook error or an unset `SLACK_WEBHOOK_URL` loses the alert. Needs both at once, so uncommon.

## Evidence

`repro/04-outcomes-email-ops/ops-alerts.repro.ts -t "C3"`:
```
pass 1, Slack and Resend both down: {"failed":1,"newlyAlerted":1} marker: true
pass 2, both working again: {"failed":1,"newlyAlerted":0}
told by Slack: 0 told by email: 0
```

Existing guards and tests looked at: the `error` log line is still written; no other reader of `failed` rows alerts.

## Proposed fix

Reuse the lease + `delivered` marker of `withdrawalNoticeAlerts.ts` here (and in the two others). Trap: the marker collection already holds documents with no `delivered` field; treat those as delivered or every old failure is alerted again. The in-memory `alertedOutboxKeys` set must be filled only after delivery.

## Acceptance checks

- [ ] Both channels refuse on pass 1, one works on pass 2: exactly one alert goes on pass 2
- [ ] One channel takes it: no repeat
- [ ] Existing marker documents cause no new alerts.

## Related

- [BUG-078](BUG-078-the-readiness-alert-misses-a-launch-store-outage-then-says.md): the same order of marking before sending
