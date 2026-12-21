# BUG-008: In the production build every Pipeline attachment sync and status read answers 500, so nothing the Pipeline sends there is stored, a "rights blocked" verdict included

- **Severity:** P1 (it silences the RIGHTS hold the Pipeline reports; P0 if the Pipeline is known to send `blocked` / `needs_review` verdicts today)
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

In the bundle `npm run build` makes and `node dist/index.js` runs, `POST /api/internal/pipeline/attachments` answers 500 "Failed to attach pipeline metadata" for every valid, signed payload, before the first write. The request record keeps no `pipeline`, `derived_assets`, `evaluation_readiness`, state or milestone. `GET /api/internal/pipeline/status/:requestId` answers 500 for every record. It works under `tsx` (development) and in vitest, so nothing shows it before deploy.

## What should happen

The sync is stored and answers 200. `teamJobAccess.ts` `rightsHold` ("The Pipeline reports its rights verdict on `evaluation_readiness`") closes a job to deployment companies on `blocked` / `needs_review`, and `pilotEvidence.ts:49` refuses the same; this route is the only writer of that field, so the hold can never take effect in production. AGENTS.md: rights fail closed.

## Cause

firebase-admin is CommonJS. In native Node ESM `import * as admin` gives a namespace whose only key is `default`, so `admin.firestore` is undefined. esbuild runs with `--packages=external --format=esm`, so the import stays as written. tsx's interop copies the CJS keys onto the namespace, which hides it. This is the only `import * as admin` in server code; every sibling uses the default import or `firebase-admin/firestore`.

Where: server/utils/pipelineStateMachine.ts:18 (`import * as admin from "firebase-admin"`) and `stampProofPathMilestones` in the same file (`admin.firestore.FieldValue.serverTimestamp()`); reached from server/routes/internal-pipeline.ts `POST /attachments` and `GET /status/:requestId` (both call `computePipelineStateTransition`)

## When it happens

Any attachment sync or status read in production. Certain, 100%.

## Evidence

`node repro/07-task-evaluation/build-route.mjs`, then `node repro/07-task-evaluation/bundle/route-entry.mjs` (bundles the REAL route with the production esbuild flags, only the database is the repo's in-memory one; the payload is the repo's fixture plus `rights_review_status: "blocked"`):
```
POST /attachments -> 500 {"error":"Failed to attach pipeline metadata"}
stored rights verdict: undefined | pipeline stored: false
GET /status/req-1 -> 500 {"error":"Failed to retrieve pipeline status"}
```
Control, same bundle with that one line changed to `import admin from "firebase-admin"` (`repro/07-task-evaluation/build-route-fixed.mjs`): `POST /attachments -> 200`, `stored rights verdict: blocked | pipeline stored: true`, `GET /status/req-1 -> 200`. The bare throw is in `bundle/bundle-entry.mjs`: `TypeError: Cannot read properties of undefined (reading 'FieldValue') at stampProofPathMilestones`.

Existing guards and tests looked at: server/tests/pipeline-state-machine.test.ts and pipeline-routes.test.ts mock `firebase-admin` / `firebaseAdmin`, so both pass; `npm run check` accepts the types (esModuleInterop); the route's catch turns the TypeError into a plain 500, and the log line reads `error: {}` (BUG-033), so the cause is invisible to an operator.

## Proposed fix

In pipelineStateMachine.ts use `import { FieldValue } from "firebase-admin/firestore"` (as simulationUse.ts does) and `FieldValue.serverTimestamp()`; or the default import. Trap: pipeline-state-machine.test.ts:5 mocks the `firebase-admin` module's shape and must move with the import. Worth adding: a small guard test that fails on `import * as x from` a CommonJS package in server/, since neither tsc nor vitest can see this. After the deploy, syncs lost so far must be sent again by the Pipeline (nothing was kept here).

## Acceptance checks

- [ ] The server bundle built with the production flags answers 200 to a signed fixture payload on `/attachments` and stores `pipeline` and `evaluation_readiness`
- [ ] A payload with `rights_review_status: "blocked"` closes the job in `teamJobAccess` (`rights_blocked`)
- [ ] `/status/:requestId` answers 200 in the same bundle
- [ ] No `import * as` of firebase-admin is left in server/.

## Related

- [BUG-029](BUG-029-a-site-whose-rights-review-is-blocked-is-reported-ready-for.md): visible only once this is fixed; ship together
- [BUG-030](BUG-030-two-pipeline-syncs-for-one-job-at-the-same-time-lose-one-of.md): visible only once this is fixed; ship together
- [BUG-031](BUG-031-a-later-sync-that-carries-rights-review-status-null-lifts-a.md): visible only once this is fixed; ship together
