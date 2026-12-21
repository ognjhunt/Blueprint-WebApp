# BUG-015: Agreeing final terms again after a decline leaves the site recorded as "not going ahead", and its marks are refused

- **Severity:** P2
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site agrees version 1, later declines version 2, then agrees version 3. The new "agreed" outcome is stored with the date of the FIRST agreement, because the progress mark keeps its first date and the outcome copies it. The decline is newer, so the site's latest answer stays `not_going_ahead`. The site's "Robots on site", "Doing the job" and "Stopped" are then refused with "You said you are not going ahead.", although version 3 is agreed. The stored latest outcome says the same wrong thing to anything that reads it.

## What should happen

`answerFinalTerms` passes `{ atIso, alwaysAnswer: true }` precisely so an agreement always records a fresh answer dated now. Owner decision 2026-12-08 (final terms): "an agreed version stays on record and a new one needs agreeing again"; "Either side marks ...". After agreeing, the site can mark.

## Cause

`progress[field]` keeps `prior[field]` when set (right for the progress mark), and line 331 uses `String(progress[field])` as the outcome's `atIso` even when `alwaysAnswer` asked for a new answer.

Where: server/utils/jobIntroductions.ts:325-331 (`siteProgressMark`), server/utils/finalTerms.ts:253 (`answerFinalTerms`, agree) and 337 (`markDeployment`, `closed`); server/utils/jobOutcomes.ts:69-80 (`latestOutcome`)

## When it happens

Site's final-terms card: Agree (v1); company sends v2; site presses "Not going ahead"; company sends v3; site presses "Agree". Also when the site pressed the "Deployment agreed" progress mark before declining. Uncommon but ordinary negotiation; no race needed, and nothing on the page undoes it.

## Evidence

`repro/02-site-job-page/final-terms.repro.ts` (test FT-B). Output:
`versions: 1:agreed 2:declined 3:agreed`
`outcomes: site:pilot_agreed@2026-12-10T11:00 , site:not_going_ahead@2026-12-13T10:00 , site:pilot_agreed@2026-12-10T11:00` (the last was pressed 2026-12-16)
`latest site: not_going_ahead@2026-12-13`; `site marks working: { ok: false, reason: 'closed' }`; `company marks working: { ok: true }`
Control FT-B2 (decline v1, then agree v2, no earlier agreement) works.

Existing guards and tests looked at: `storedVersionsOf`/`agreedDeploymentIn` accept the agreement; the refusal comes only from `latestOutcome(...).state === "not_going_ahead"`. The ">= wins a tie" rule in `latestOutcome` does not help because the times differ.

## Proposed fix

In `siteProgressMark`, date the outcome `options.alwaysAnswer ? (options.atIso ?? now) : progress[field]`; leave the progress mark's first date as it is. Records already stored wrong need either a one-off repair or `markDeployment` reading "agreed after the decline" from `finalTerms.versions` (agreedAtIso vs. the decline's atIso). Trap: `answerVisitHappened` calls the same function with `atIso: visit.start` and no `alwaysAnswer`; its dating must not change.

## Acceptance checks

- [ ] Agree v1, decline v2, agree v3: `latestOutcome(intro).site` is `pilot_agreed` dated by the v3 press.
- [ ] The site's "Doing the job" is then accepted.
- [ ] `progress.pilotAtIso` still holds the first agreement's date.
- [ ] A decline with no later agreement still closes the site's marks.

## Related

- [BUG-066](BUG-066-declining-changed-terms-also-stops-the-site-from-marking-the.md): the same record read the other way
