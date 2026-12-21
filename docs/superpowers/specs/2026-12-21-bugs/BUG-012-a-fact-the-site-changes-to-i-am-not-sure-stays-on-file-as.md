# BUG-012: A fact the site changes to "I am not sure" stays on file as stated by the site

- **Severity:** P2
- **Area:** Job intake and text rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site confirmed "scene: stable", then changes it to "I am not sure" and confirms again. The reply says the answer is gone, but the job still holds `siteTaskGates.sceneStability: "stable"` with source `operator_stated`, and the brief holds it in `operatorAnswers` while also listing it in `operatorUnknown`. Company fit, the match run, footage review and the task context keep using the withdrawn answer as the site's own statement. Because the stored brief never equals the submitted one, every later press with no change counts as a new confirmation (a new attestation, and "send the job to companies" is called again); once a pilot agreement is recorded, an unchanged press is refused with `BriefPilotScopeLockedError`.

## What should happen

The withdrawn answer is gone everywhere. `gateAnswersOnFile.ts`: "a gate the operator marked 'not sure' is deliberately absent from it" and "a gate the operator withdrew ('not sure') does not reappear". `reviseBriefTask` and `mergeBriefProposals` already write the whole brief without `merge`.

## Cause

Firestore's `set(..., { merge: true })` merges nested maps key by key, so a key left out of `siteTaskGates`, `site_task_gate_sources` or `operatorAnswers` is kept, not removed.

Where: server/utils/siteTaskBrief.ts:707 (`delete answers[fieldId]`), :807 and :811-820 (`tx.set(…, { merge: true })`), :324-378 (`projectConfirmationOntoJob`)

## When it happens

On the brief review page the site answers a fact, confirms, later picks "I am not sure" for it and confirms again (`TaskBriefReview.tsx`, `markUnknown`; POST `/api/site-task-brief/:token/confirm`, `unknown`).

## Evidence

`repro/01-intake/withdrawn-gate.repro.ts` — `npx vitest run repro/01-intake/withdrawn-gate` (the repo's fake Firestore, which merges as the real one does)
```
1st confirm, on file:            { sceneStability: 'stable', objectVariety: 'under_10' }
2nd confirm, operatorUnknown ["sceneStability"]:
  returned answers:              { objectVariety: 'under_10' }
  job siteTaskGates:             { sceneStability: 'stable', objectVariety: 'under_10' }
  site_task_gate_sources:        sceneStability: 'operator_stated'
  brief.operatorAnswers still has sceneStability; operatorUnknown: ['sceneStability']
3rd press, nothing changed:      reusedConfirmation: false
```

Existing guards and tests looked at: the readers take the job's `siteTaskGates` as they find it (`siteRobotFit.ts:153-160`, `:654`; `siteMatchRun.ts:57`; `siteAssessmentContext.ts`; `websiteTaskContext.ts`); none subtracts `operatorUnknown`.

## Proposed fix

Write the brief with `tx.set(briefRef, confirmed)` (no merge) and the job's `siteTaskGates` and `site_task_gate_sources` as whole fields (`mergeFields`, or `tx.update` with those keys). Trap: `site_task_triage.call_resolution` survives today only because of the merge; carry it over explicitly as the path at :1038-1067 does. Jobs already confirmed this way need a one-off repair: drop from `siteTaskGates` every id in the brief's `operatorUnknown`.

## Acceptance checks

- [ ] After the second confirm, neither the job nor the brief holds the withdrawn answer or its source.
- [ ] A third press with no change returns `reusedConfirmation: true` and writes no attestation.
- [ ] A triage `call_resolution` recorded earlier is still there after a confirm.
- [ ] With a pilot agreement recorded, an unchanged press is accepted.
