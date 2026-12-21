# BUG-002: A walkthrough reading that Gemini refused before generating keeps a $1.82 hold for ever: an outage of about nine hours blocks the job's $50 scan, about a day and a half ends the reading for good, and five waiting jobs close the daily review budget within an hour

- **Severity:** P1 (money ledger wrong and two main flows stop; nothing is overspent, the job is charged for nothing)
- **Area:** Agents and money
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The adapter reserves $1.818624 on the job's cap and on the $50 daily model review budget, and only then uploads the video. When the upload, the file processing or `generateContent` answers with an HTTP error, the run fails and the reservation stays `admitted` with no settlement. The queue sees a provider outage and tries again after 2, 4, 8, 16, 32, 60, 60... minutes, and each try adds another $1.818624. None of those requests can have been billed.

## What should happen

A request that was answered with an error status, or that was never sent, costs nothing and gives its hold back. The sibling adapter says so (`openai-responses.ts:337-343`: "an answered error status was not billed"), `runtime.ts` moves a run at cost 0 on the same ground, and `betaAbuseCaps.ts:303` already has `releaseModelReviewSpend` for "an unused reservation (the call was never dispatched)". The queue's own comment (captureCoverageQueue.ts:298) says the call "was never answered, so a retry pays for no answer twice". A request that timed out or lost its connection after `generateContent` was sent may have been billed, and keeps its full hold.

## Cause

The hold is taken before the upload instead of before the billable request, and the admission has no "not billed" end.

Where: server/agents/adapters/gemini-video.ts:606 (`await authorizeCoverage()` runs before the file is uploaded) and :679-681 (the catch settles the call only when the error carries a response's `evidence`); the refusals at :134, :150, :156, :167, :172 (upload and file processing), :251 (`gemini_video_provider_failed`, an answered HTTP error) and :634 (correction round); server/utils/captureCoverageInferenceBudget.ts:107-175 (the reservation returns `assertDispatchAllowed` and `record` only: there is no way to give a hold back); server/utils/websiteJobCeiling.ts:134-148 (every call that is not `recorded` counts at `reserved_usd`); server/utils/captureCoverageQueue.ts:296-308 (`outagePatch`: retries for as long as the outage lasts)

## When it happens

Any Gemini outage (5xx or 429 on upload or generateContent) while a walkthrough waits for its reading. Entry point: the coverage queue worker (`processCoverageReviewQueue`) for a normal site upload. No unusual input is needed; only the length of the outage matters.

## Evidence

`repro/05-agents-money/coverage-outage.repro.ts`:
`npx vitest run repro/05-agents-money/coverage-outage`
Real queue, review, runtime, adapter, budget and ledger code on the in-memory Firestore; Gemini's upload endpoint answers 503:
```
try 1   (minute 0)   job spend $1.82
try 6   (~1 h)       job spend $10.91
try 11  (~6 h)       job spend $20.00
try 16  (~11 h)      job spend $29.10   $50scanRefused=true   (true for any job over $25, so from about try 14, ~9 h)
try 41               job spend $74.56
try 42  (~38 h)      ENDED {"state":"ended","reason":"job_spend_cap_reached"}
only path ever called: /upload/v1beta/files
five waiting jobs, minute 62: {"available":false,"reason":"daily_usd_cap_reached","cap_usd":50,"reserved_usd":49.102848,"retry_after_seconds":61080}
   after 27 Gemini requests and 0 generateContent requests; Gemini back 10 h later the same UTC day: 0 readings started
```

Existing guards and tests looked at: `server/tests/capture-coverage-budget.test.ts` ~:207 pins "counts every earlier reading of the capture, answered or not, so retries stop at the cap" (it seeds a budget's running `exposure_usd`, not refused calls) and "retains unknown response costs while permitting a different authorized call" (an answered response without usage, which must keep its hold). `server/tests/coverage-provider-outage.test.ts` pins that an outage retries past three attempts, but mocks the review, so it never sees the holds. No entry in docs/decisions/owner-decisions.md about it. The reading does not switch provider (Gemini only).

## Proposed fix

Add `release()` to the admission in `reserveCaptureCoverageInference`: in one transaction mark the call `refused` with cost 0, clear `pending_token`, take the reservation off `exposure_usd`, then call `releaseModelReviewSpend`. Call it from the adapter for every failure before `generateContent` is sent and for every answered non-2xx status. Keep the full hold for a timeout or dropped connection after dispatch. `videoReadingMicros` must count a `refused` call at 0. Alternative: move `authorizeCoverage()` into `beforeGenerate` (already a parameter, :240), which fixes the upload failures but not an answered 5xx/429 from `generateContent`. Traps: `videoReadingMicros` checks `calls.length === budget.calls`, so a refused call must stay in the ledger or `calls` must go down with it; the abandoned-call recovery (`assertAbandonedCall`) accepts only `admitted`; moving the reservation later means an upload can happen for a job at its cap.

## Acceptance checks

- [ ] A reading whose upload answers 503 leaves the job's counted video spend and the day's reserved review spend where they were.
- [ ] A reading whose `generateContent` answers 429 or 5xx does the same; one that times out after it was sent stays counted at $1.818624.
- [ ] Forty outage retries on one job, then a normal reading: the reading runs, and a $50 scan on that job still fits under $75.
- [ ] An answered response with no usage still counts in full.

## Related

- [BUG-081](BUG-081-a-run-the-cost-stop-refused-before-any-provider-was-asked-is.md): holds and refusals that never reached a provider
- [BUG-027](BUG-027-a-gemini-reading-that-timed-out-after-it-was-sent-is.md): what a run records when the answer never comes
