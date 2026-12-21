# BUG-085: A newer execution offer keeps parts of the older one: a job goes on "offering" a team evaluation, with the old instruction, that its current recording does not have

- **Severity:** P3
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Firestore merges maps key by key. `policy_execution_profiles` and `team_evaluation` are optional, so an offer that leaves them out (a new recording, or a scene that no longer passes for team evaluation) inherits them from the offer before. The stored offer then names recording 2, 50 episodes, and still lists the team evaluation of recording 1 with its instruction, task kind and parameter bounds. The same happens inside `team_evaluation.contract`: a bound the new contract dropped stays.

## What should happen

The stored offer is exactly the last one the Pipeline signed. The schema insists "A team evaluation is listed only with its contract … and the offer's own count is its 200 hidden cells", a rule the stored mix breaks (50 beside a team evaluation). `scoredTaskKindFor` promises "Null when the two cannot be tied, so the card says 'not recorded' instead of guessing".

## Cause

`merge: true` was meant to keep the rest of the request record, and also applies inside the offer.

Where: server/routes/internal-capture-worlds.ts:687 (`tx.set(ref, { agent_execution_offer: { ...offer, … } }, { merge: true })`); readers server/utils/policyIntegration.ts:61-77 (`offersTeamEvaluation`, `jobEvaluationEpisodes`), server/utils/teamJobAccess.ts:410 (`teamEvaluationTerms`, read by server/utils/siteRobotFit.ts:570 as the robot fit's `instruction`), server/utils/pilotRecommendationEvidence.ts:433 (`scoredTaskKindFor`)

## When it happens

The site records again, or the Pipeline publishes a second offer without a team evaluation for the same job.

## Evidence

`npx vitest run repro/07-task-evaluation/offer` (real route; the capture binding and the signature are stubbed):
```
first offer (recording 1, team evaluation) -> 200
second offer (recording 2, 50 episodes, no team evaluation) -> 200
stored capture walkthrough-req1-2 | episode_count 50 | offersTeamEvaluation true | jobEvaluationEpisodes 200
instruction read by the robot fit: Put the mug on the tray | scored task kind for a run on recording 2: rigid_pick_place
```

Existing guards and tests looked at: `scoredTaskKindFor` compares the capture id, but the stored capture id is the new one, so the stale contract passes. Today only the robot fit reads it on a live path; the other readers have no caller yet.

## Proposed fix

`tx.update(ref, { agent_execution_offer: { … } })` (replaces the whole field; the record is known to exist two lines above), or `set` with `mergeFields: ["agent_execution_offer"]`. The same pattern is worth a look in the publication-recovery branch of internal-task-evaluation-launches.ts, where `terminal_receipt: receipt` is merged over the receipt it replaces.

## Acceptance checks

- [ ] After a second offer without `team_evaluation`, the stored offer has neither `team_evaluation` nor `policy_execution_profiles`
- [ ] Every other field of the request record is untouched
- [ ] A bound dropped from a new contract is gone from the stored one.
