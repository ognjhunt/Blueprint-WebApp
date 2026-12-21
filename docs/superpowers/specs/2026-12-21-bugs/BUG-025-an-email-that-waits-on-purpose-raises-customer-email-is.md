# BUG-025: An email that waits on purpose raises "customer email is backing up" and turns /health/outbox to 503 for up to three days

- **Severity:** P2
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A company asks a question and its automatic name check does not succeed (model provider out, or the job's check budget spent). The site's email about it is held on purpose, re-checked each minute for up to `SITE_QUESTION_WAIT_MAX_MS` = 3 days. The health reader takes it as an undelivered email: 30 minutes on, Slack plus an ops email say the outbox is backing up and to check the pump and Resend; hourly Slack reminders follow; after 2 hours `GET /health/outbox` answers 503 `stalled`, which fails the external uptime probe every 10 minutes. While that lasts a real stall is hidden: the condition is already active, so no new alert or email goes.

## What should happen

`scanOutboxBacklog`'s comment and docs/runbooks/beta-monitoring.md:18: "either threshold means the pump or the provider has stalled". A deliberate wait is neither. The held "Meet {company}" rows already use their own status (`held`) and are not counted.

## Cause

A deliberate wait and a delivery owed share the status `pending`; the reader does not look at `lastError`/`nextAttemptAtMs`.

Where: server/utils/captureOutboxHealth.ts:41-61 (`readOutboxDeliveryHealth` counts every `pending` row by age); server/utils/betaOpsMonitor.ts:145-173 (`scanOutboxBacklog`); server/utils/captureOutbox.ts:670-677 (`waiting_for_question_check`)

## When it happens

One company question while the text check cannot run for 30 minutes. Ordinary during a model outage; certain when a job's check budget is spent.

## Evidence

`repro/04-outcomes-email-ops/held-question.repro.ts -t "REPRO"` (real answer route, real outbox, real monitor scan):
```
+31 min: row pending/waiting_for_question_check attempts=0; /health/outbox: moving; new alerts: [":rotating_light: Fullshift: customer email is backing up in the outbox: 1 waiting, the oldest for 31 min ... Check the web service logs for the outbox pump, and Resend.","EMAIL [ALERT] Customer email is backing up in the outbox"]
+121 min: ... /health/outbox: stalled; new alerts: [...]
+1440 min: ... /health/outbox: stalled; new alerts: [...]
```

Existing guards and tests looked at: server/tests/beta-ops-monitor.test.ts and health.test.ts have no such row; the answers digest (15 min) and offer notice (2 min) waits stay under the threshold.

## Proposed fix

Leave out of `waiting` the rows whose `lastError` is `waiting_for_question_check` (best: export one `deliberateWait(row)` from captureOutboxRetry.ts), and count them separately in the summary. Trap: rows backing off after a refusal must keep counting (documented and pinned), so do not filter on `nextAttemptAtMs > now` alone. If staff should know that a question's check has been stuck for hours, give that its own message.

## Acceptance checks

- [ ] A question held 3 hours leaves `/health/outbox` at 200 `moving` and raises no backlog alert
- [ ] A refused row 31 minutes old still alerts
- [ ] With a held question present, a second, really stuck row still raises the alert and the ops email.

## Related

- [BUG-077](BUG-077-a-failed-or-unknown-customer-email-is-marked-as-reported.md): the same alerts
