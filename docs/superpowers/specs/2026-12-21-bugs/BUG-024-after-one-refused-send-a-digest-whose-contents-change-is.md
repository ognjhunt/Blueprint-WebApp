# BUG-024: After one refused send, a digest whose contents change is never sent (the site's answers email is stuck forever; the company's daily digest is cancelled whole)

- **Severity:** P2
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

(a) Site: the 15-minute answers digest is refused once (429, 5xx), so `attempts` is 1. If anything it says then changes (a company changes its answer, the site accepts one of the companies), the check says "changed, built again on the next pass", but the next pass ignores the rebuilt words because `attempts` is not 0. The row goes round once a minute for ever: never sent, never failed, never alerted as failed, and it also keeps the "email is backing up" alert and `/health/outbox` 503 active. The companies' answers in it are never told to the site. (b) Company: the daily new-jobs digest refused once, then one of its jobs withdrawn: the whole digest is cancelled, so the company never hears of the day's other jobs.

## What should happen

The branch's comment: "built again on the next pass when an answer changed". jobDigest.ts / supply-job-emails.test.ts (X2-1): "one job withdrawn after the digest was queued cancelled the whole digest... it is now built again from the jobs still listed". Every other wait in this file ends at `MAX_UNDELIVERED_AGE_MS`.

## Cause

The rebuild is allowed only for `attempts === 0`, while both checks assume a rebuild always happens on the next pass. The restriction is there because a provider key may already be bound to the old body, but a `pending` row's earlier tries were all definite refusals.

Where: server/utils/captureOutbox.ts `deliverRow`: the claim's `!current.attempts` condition (the rebuilt words are used only on a row never tried) and the `digest.check === "changed"` branch (`answers_changed_since_built`, `nextAttemptAtMs: Date.now()`, no count, no age limit); server/utils/siteAnswerDigest.ts:182-217 (`answersDigestCheck`); server/utils/newJobAlerts.ts:74-106 (`jobAlertIsCurrent`, `digest === true`); server/utils/jobDigest.ts `jobDigestNow`

## When it happens

One transient refusal of a digest, then a change before the retry. Resend rate-limits per second, so refusals are normal in a busy pass; the first retry waits minutes, and a site accepting a company right after its answers arrive is exactly what the emails ask for.

## Evidence

`repro/04-outcomes-email-ops/digest-stuck.repro.ts -t "REPRO"` and `repro/04-outcomes-email-ops/job-digest-cancelled.repro.ts -t "REPRO"` (copies of the repo's own test harness; real routes and outbox, only `sendEmail` faked):
```
+16 min, refused once: status=pending attempts=1 lastError=rate_limit_exceeded subject="2 more companies answered your job"
+0.5 h (3 passes):  status=pending attempts=1 deferrals=0 lastError=answers_changed_since_built
+48 h (24 passes):  status=pending attempts=1 deferrals=0 lastError=answers_changed_since_built
+720 h (30 passes): status=pending attempts=1 deferrals=0 lastError=answers_changed_since_built
sent after the refusal: ["A deployment company applied to your job"]      <- another row; the digest's 1st company is never told
---
refused once (429): status=pending attempts=1 jobs=["req-one","req-two"]
one hour later, Resend works, req-two withdrawn: status=cancelled attempts=1 jobs=["req-one","req-two"]
digest emails sent: 0
```

Existing guards and tests looked at: `retryLaterFields` age limit (not on this path); `combinedAnswerUntold` treats a `pending` digest as still telling its answers, so the same answer given again is not re-sent either; the failure alert reads only `failed`/`unknown` rows.

## Proposed fix

Allow the rebuild on any `pending` row (drop `&& !current.attempts` for the two digest kinds) and send it under a key that is not bound to the old body (for example the row's key plus the digest of the message, stored as `deliveryIdempotencyKey`). Trap: Resend refuses the same idempotency key with a different body, so removing the condition alone can turn the retry into a permanent 409-style failure; `task_received`'s `jobLinkBodyNow` should stay limited to untried rows. Also count the "changed" branch as a deferral so it ends at the age limit whatever happens.

## Acceptance checks

- [ ] Refused once, then an answer changed: the next due pass sends one email with the current answers
- [ ] Refused once, then one of two jobs withdrawn: the digest goes with the other job
- [ ] A row that is "changed" on every pass becomes `failed` by 36 hours and is alerted
- [ ] An `unknown` row is still re-sent with its original words and key.
