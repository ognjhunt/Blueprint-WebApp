# BUG-066: Declining changed terms also stops the site from marking the deployment it already agreed, while its page still offers the marks

- **Severity:** P3
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (server); code-reading (the marks still being drawn)
- **Found:** 2026-12-21, on commit `acc0f35`
- **Owner decision needed:** does "Not going ahead" on changed terms end the deployment already running?

## What happens

Version 1 is agreed. The company sends version 2 and the site answers it "Not going ahead". Version 1 stays `agreed` and the page still draws its marks, but every press by the site is refused with "You said you are not going ahead." The company's marks still work, so only one side can record how the deployment goes.

## What should happen

Not decided anywhere I found. "Not going ahead" may mean the whole deployment or only the change. Decision 2026-12-08 says "an agreed version stays on record", and the page behaves as if version 1 still runs. This needs an owner answer; the inconsistency between page and server is a bug either way.

## Cause

The decline of a version is recorded as the side's answer about the whole introduction.

Where: server/utils/finalTerms.ts:337 (`markDeployment`, `closed`) and the decline branch of `answerFinalTerms`; client/src/components/site/FinalTerms.tsx (`SiteFinalTermsCard`: `{agreed && !recordShown && <DeploymentMarks .../>}`)

## When it happens

A company sends an extension or a change during a running deployment and the site says no.

## Evidence

`repro/02-site-job-page/final-terms.repro.ts` (FT-B). Output: `FT-C mark on running v1 after declining v2: { ok: false, reason: 'closed' } [ '1:agreed', '2:declined' ]`

Existing guards and tests looked at: final-terms.test.ts:284 ("are closed to a side that said it is not going ahead") pins a company that recorded that answer after the agreement, not a declined later version.

## Proposed fix

If it means only the change, do not append the `not_going_ahead` outcome when an earlier version is agreed (keep the version's `declined` status), and word the button "Keep the current terms". If it means everything, hide the marks and say the deployment has ended. "Ask for a change" already exists as the softer answer.

## Acceptance checks

- [ ] After the decision, page and server agree: marks are offered exactly when they are accepted.
- [ ] A decline with no agreed version behaves as today.

## Related

- [BUG-015](BUG-015-agreeing-final-terms-again-after-a-decline-leaves-the-site.md): the same record read the other way
