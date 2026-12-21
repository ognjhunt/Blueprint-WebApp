# BUG-086: A correctly signed and sealed Pipeline artifact is refused when any of its text ends in a space or a line break

- **Severity:** P3
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Zod's `.trim()` changes the value, and the digest is then checked on the changed value. A testbed publication whose `decision_question` (or a blocker, a rationale, a summary) ends with "\n" is answered 409 "Decision/Evidence Request binding mismatch", or 400 `maintained_testbed_digest_mismatch`, though the bytes and the digest agree. The Pipeline cannot repair it by sending it again: the same bytes fail each time.

## What should happen

The digest is over the producer's bytes. producerCanonicalArtifact.ts: "Verify original producer bytes without changing an existing scientific digest". Either the text is accepted as sent or refused as invalid text, not reported as tampering.

## Cause

Validation that rewrites its input, placed before an integrity check.

Where: server/utils/siteTaskTestbedContract.ts:8 (`nonEmpty = z.string().trim().min(1)`), checked in `parseVerifiedMaintainedSiteTaskTestbed` and server/routes/internal-capture-testbeds.ts:78-88; the same `nonEmpty` + digest-after-parse in server/utils/taskEvaluationRunContract.ts, taskCandidateContract.ts, taskEvaluationLaunchContract.ts, rigidTaskSuccessContract.ts, articulatedTaskSuccessContract.ts, policyCanaryWebappSyncContract.ts

## When it happens

Model-written or operator-typed text with a trailing line break in a sealed artifact. Occasional.

## Evidence

`npx tsx repro/07-task-evaluation/trim.ts` (the repo's v2 fixture; the question is extended by "\n" and the canonical bytes and digest re-sealed):
```
question as sent        | testbed ok: true | decision request digest verified after parse: true  | verified on the bytes received: true
question + trailing \n  | testbed ok: true | decision request digest verified after parse: false | verified on the bytes received: true
```

Existing guards and tests looked at: the canonical-bytes path compares the bytes with the parsed (trimmed) object, so it does not help; the HTTP signature covers the body and passes.

## Proposed fix

Replace `z.string().trim().min(1)` in the digest-checked contracts with a check that does not change the value: `z.string().refine(value => value.trim().length > 0)`. Consumers that show the text can trim for display.

## Acceptance checks

- [ ] The fixture with a trailing "\n" in `decision_question`, re-sealed, is accepted
- [ ] A string of spaces only is still refused
- [ ] A changed character is still refused as a digest mismatch.
