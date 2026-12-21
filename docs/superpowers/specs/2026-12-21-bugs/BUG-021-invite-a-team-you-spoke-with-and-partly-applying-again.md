# BUG-021: "Invite a team you spoke with" (and, partly, applying again) rewrites the company's record and silently loses what was stored on it

- **Severity:** P2
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

When the owner uses "Invite" for an email that already has a waiting or declined record, the record is rebuilt from a short list of fields and written over the old one. Lost, for a waiting application: `returnToJob` (the job the company came for), `arrivalSource`, `companyCheck` (the evidence and its 90-day re-check schedule). Lost, for a company whose access was withdrawn and is invited back: also `termsAcceptance` + `termsAcceptedByUid` (so `companyMaySeeJobs` is false and it gets no job email until somebody signs in), `standsBehind` (its insurance/support statements shown to sites), `text_alerts` (its verified number, its STOP, and the consent record), `linkSends`, `teamIds`, `decisionHistory` (the earlier decline is not written into the history either, so `lastDecline` answers null), and the `internal_test_company` marker if the row had one. A declined company that applies again through the form keeps most of these but loses `standsBehind` and `text_alerts`.

## What should happen

The same company approved with the "Approve" button (`decideAccessApplication`, `merge: true`) loses nothing: the repro prints `APPROVE drops: []`. `recordAccessApplication`'s own comment says a company declined after an approval "keeps its bound team and its own signed-in agreement for a later approval" and "keeps the decline in `decisionHistory`". `resolveAccountInvitation` reads `record.returnToJob` to send the invited company to the job it came for. `turnOffTextAlerts` says "The consent record stays."

## Cause

A full-document `set` from an allow-list that was never extended as other modules (`companyStatements.ts`, `textAlerts.ts`, `companyTerms.ts`, `companyCheck.ts`, `approvedCompanyLinks.ts`) began storing their own fields on the same document.

Where: server/utils/robotTeamEarlyAccess.ts:287-333 (`inviteRobotTeam`, `tx.set(ref, record)` with no merge); server/utils/robotTeamEarlyAccess.ts:178-237 (`recordAccessApplication`, same shape); route server/routes/admin-robot-team-access.ts:113-140

## When it happens

A company applies from a job's page (`/jobs/<id>`), the owner speaks with it and presses "Invite a team you spoke with" with its email instead of "Approve" on its row. Likely, because the page puts the invite form for exactly the "after a call" case beside the waiting list. The withdrawn-then-invited-back case is rarer but loses more.

## Evidence

`repro/03-company/invite.repro.ts`; `npx vitest run repro/03-company/invite`
```
INVITE over applied drops: [ 'returnToJob', 'arrivalSource', 'companyCheck' ] status approved
APPROVE drops: []
INVITE over declined drops: [ 'returnToJob','arrivalSource','noteForCompany','teamIds','termsAcceptance','termsAcceptedByUid','standsBehind','text_alerts','linkSends' ] lastDecline: null
REAPPLY over declined drops: [ 'noteForCompany', 'standsBehind', 'text_alerts', 'linkSends' ]
APPROVE over declined drops: []
```

Existing guards and tests looked at: an already-approved record returns early and is untouched; the admin page does not warn that the email has a record; server/tests/robot-team-early-access.test.ts covers a new invite, an invite over an approved record and revoke/re-invite revisions, none asserts the other fields.

## Proposed fix

In `inviteRobotTeam`, start from the stored record (`{ ...prior, <invite fields> }`) and append the earlier decline to `decisionHistory` as `recordAccessApplication` does; in `recordAccessApplication`, carry `standsBehind` and `text_alerts` on a re-application of a declined company. Trap: `noteForCompany`/`decisionNote` must be reset, and a re-application's own `companyCheck` must still be cleared so it is checked again. Do not switch to `merge: true` alone: it would keep a stale `noteForCompany` beside a new note.

## Acceptance checks

- [ ] Inviting an email with a waiting application keeps `returnToJob`, `arrivalSource` and `companyCheck`, and the invitation opens that job.
- [ ] Inviting a company whose approval was withdrawn keeps its Terms acceptance, `teamIds`, `standsBehind` and `text_alerts`, and `lastDecline` returns the decline.
- [ ] A declined company that applies again keeps `standsBehind` and `text_alerts`.
- [ ] A record carrying `internal_test_company` still carries it after an invite.

## Related

- [BUG-070](BUG-070-a-company-whose-agreement-is-copied-from-its-account-gets-no.md): companies invited back lose the stored agreement
